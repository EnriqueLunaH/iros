import base64
import json
import os
import socket
import threading
import time
import unittest
from collections import deque
from types import SimpleNamespace
from unittest.mock import patch

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives import serialization
from werkzeug.serving import make_server, WSGIRequestHandler
from websockets.sync.client import connect
from websockets.exceptions import ConnectionClosedOK
from websockets.exceptions import ConnectionClosedError
from websockets.frames import Close

from app import create_app
from voice_relay import RelayError, TokenVerifier, client_message

CONFIG = {'TESTING': True, 'FIREBASE_PROJECT_ID': 'demo-voice', 'FIREBASE_API_KEY': 'fake-public-key',
          'FIREBASE_APP_ID': '1:123:web:example', 'FIREBASE_LIVE_MODEL': 'gemini-3.1-flash-live-preview'}


class TokenTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.key = rsa.generate_private_key(public_exponent=65537, key_size=2048)

    def token(self, **changes):
        claims = {'iss': 'https://firebaseappcheck.googleapis.com/123', 'aud': ['projects/123'],
                  'sub': CONFIG['FIREBASE_APP_ID'], 'iat': int(time.time()), 'exp': int(time.time()) + 300}
        claims.update(changes)
        return jwt.encode(claims, self.key, algorithm='RS256', headers={'typ': 'JWT'})

    def test_app_check_verifies_signature_expiry_app_issuer_and_project(self):
        verifier = TokenVerifier(CONFIG)
        identity = {'iss': 'https://securetoken.google.com/demo-voice', 'sub': 'seller', 'exp': int(time.time()) + 600}
        with patch('voice_relay.verify_firebase_token', return_value=identity), patch.object(
                verifier.keys, 'get_signing_key_from_jwt', return_value=SimpleNamespace(key=self.key.public_key())):
            uid, _ = verifier.verify('fake-auth', self.token())
            self.assertEqual(uid, 'seller')
            for claims in ({'sub': '1:123:web:foreign'}, {'aud': ['projects/999']},
                           {'iss': 'https://untrusted.example/123'}, {'exp': int(time.time()) - 1}):
                with self.assertRaises(RelayError) as failure:
                    verifier.verify('fake-auth', self.token(**claims))
                self.assertEqual(failure.exception.code, 'app-check-invalid')
            foreign_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
            with patch.object(verifier.keys, 'get_signing_key_from_jwt', return_value=SimpleNamespace(key=foreign_key.public_key())):
                with self.assertRaises(RelayError):
                    verifier.verify('fake-auth', self.token())

    def test_wrong_auth_issuer_is_rejected_before_app_check(self):
        verifier = TokenVerifier(CONFIG)
        with patch('voice_relay.verify_firebase_token', return_value={'iss': 'foreign', 'sub': 'seller'}):
            with self.assertRaises(RelayError) as failure:
                verifier.verify('fake-auth', self.token())
            self.assertEqual(failure.exception.code, 'auth-invalid')

    def test_auth_signature_expiry_and_audience_are_verified_with_public_certificates(self):
        verifier = TokenVerifier(CONFIG)
        public_key = self.key.public_key().public_bytes(
            serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo).decode()
        cert_response = SimpleNamespace(status=200, data=json.dumps({'test-key': public_key}).encode())
        identity = {'iss': 'https://securetoken.google.com/demo-voice', 'sub': 'seller',
                    'aud': 'demo-voice', 'iat': int(time.time()), 'exp': int(time.time()) + 300}
        with patch('voice_relay.Request') as transport, patch.object(verifier.keys,
                'get_signing_key_from_jwt', return_value=SimpleNamespace(key=self.key.public_key())):
            transport.return_value.return_value = cert_response
            for changes in ({}, {'aud': 'foreign-project'}, {'exp': int(time.time()) - 1}):
                token = jwt.encode({**identity, **changes}, self.key, algorithm='RS256', headers={'kid': 'test-key'})
                if not changes:
                    self.assertEqual(verifier.verify(token, self.token())[0], 'seller')
                else:
                    with self.assertRaises(RelayError) as failure:
                        verifier.verify(token, self.token())
                    self.assertEqual(failure.exception.code, 'auth-invalid')
            foreign_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
            forged = jwt.encode(identity, foreign_key, algorithm='RS256', headers={'kid': 'test-key'})
            with self.assertRaises(RelayError):
                verifier.verify(forged, self.token())

    def test_only_bounded_text_and_pcm_audio_are_forwarded(self):
        self.assertIn('clientContent', client_message(json.dumps({'text': 'hola'})))
        self.assertIn('realtimeInput', client_message(json.dumps({'audio': {'mimeType': 'audio/pcm', 'data': 'AAA='}})))
        for data in ({'setup': {}}, {'text': 'x', 'tools': []}, {'text': 'x' * 4001},
                     {'audio': {'mimeType': 'video/mp4', 'data': 'AAA='}},
                     {'audio': {'mimeType': 'audio/pcm', 'data': 'not-base64'}},
                     {'audio': {'mimeType': 'audio/pcm', 'data': 'AA=='}}, []):
            with self.assertRaises(RelayError):
                client_message(json.dumps(data))


class QuietHandler(WSGIRequestHandler):
    def log(self, *args, **kwargs):
        pass


class FakeUpstream:
    def __init__(self):
        self.messages = deque([json.dumps({'setupComplete': {}})])
        self.sent = []
        self.closed = False
    def __enter__(self):
        return self
    def __exit__(self, *args):
        self.closed = True
    def send(self, data):
        message = json.loads(data)
        self.sent.append(message)
        if 'clientContent' in message:
            self.messages.append(json.dumps({'serverContent': {'modelTurn': {'parts': [
                {'inlineData': {'mimeType': 'audio/pcm;rate=24000', 'data': 'AAA='}}]}}}))
    def recv(self, timeout=None):
        if self.messages:
            return self.messages.popleft()
        time.sleep(0.005)
        raise TimeoutError()


class RelayIntegrationTests(unittest.TestCase):
    def test_tiny_sdk_audio_packets_do_not_build_seconds_of_backlog(self):
        remote = FakeUpstream()
        with patch.object(TokenVerifier, 'verify', return_value=('seller', time.time()+300)), patch('voice_relay.connect', return_value=remote):
            with connect(self.url, origin=self.origin, close_timeout=1) as ws:
                self.hello(ws); ws.recv(timeout=3)
                begin = time.monotonic()
                # Two seconds of 48kHz/128-sample worklet callbacks.
                for _ in range(750):
                    ws.send(json.dumps({'audio': {'mimeType': 'audio/pcm', 'data': 'AAA='}}))
                ws.send(json.dumps({'text': 'marker'}))
                self.assertIn('serverContent', json.loads(ws.recv(timeout=2)))
                self.assertLess(time.monotonic()-begin, 2)

    def test_prepare_tool_only_forwards_a_proposal_and_never_writes(self):
        remote = FakeUpstream()
        call = {'id': 'prepare-1', 'name': 'preparar_cambio_producto', 'args': {
            'action': 'create', 'product': {'name': 'Americano', 'price': 45, 'stock': 20}, 'message': 'Propuesta'}}
        remote.messages.append(json.dumps({'toolCall': {'functionCalls': [call]}}))
        with patch.object(TokenVerifier, 'verify', return_value=('seller', time.time()+300)), patch(
                'voice_relay.connect', return_value=remote), patch('voice_catalog.requests.post') as database:
            with connect(self.url, origin=self.origin, close_timeout=1) as ws:
                self.hello(ws); ws.recv(timeout=3)
                proposal = json.loads(ws.recv(timeout=3))
                self.assertEqual(proposal['proposal']['data'], call['args'])
                self.assertIn('toolCall', json.loads(ws.recv(timeout=3)))
                response = next(m for m in remote.sent if 'toolResponse' in m)
                self.assertEqual(response['toolResponse']['functionResponses'][0]['response']['status'], 'pending_review')
                database.assert_not_called()

    def test_read_tool_round_trip_uses_verified_owner_and_returns_audio(self):
        remote = FakeUpstream()
        remote.messages.append(json.dumps({'toolCall': {'functionCalls': [
            {'id': 'lookup', 'name': 'consultar_productos', 'args': {'query': 'cafe'}}]}}).encode())
        original_send = remote.send
        def send(data):
            original_send(data)
            if 'toolResponse' in json.loads(data):
                remote.messages.append(json.dumps({'serverContent': {'turnComplete': True}}))
        result = {'status': 'ok', 'products': [{'name': 'Café', 'price': '45.00', 'stock': 20}]}
        with patch.object(TokenVerifier, 'verify', return_value=('verified-owner', time.time() + 300)), patch(
                'voice_relay.connect', return_value=remote), patch.object(remote, 'send', side_effect=send), patch(
                'voice_catalog.read_catalog', return_value=result) as read:
            with connect(self.url, origin=self.origin, close_timeout=1) as ws:
                self.hello(ws)
                self.assertEqual(json.loads(ws.recv(timeout=3)), {'ready': True})
                self.assertIn('toolCall', json.loads(ws.recv(timeout=3)))
                self.assertTrue(json.loads(ws.recv(timeout=3))['serverContent']['turnComplete'])
                read.assert_called_once()
                self.assertEqual(read.call_args.args[1], 'verified-owner')
                response = next(m for m in remote.sent if 'toolResponse' in m)
                self.assertEqual(response['toolResponse']['functionResponses'], [
                    {'id': 'lookup', 'name': 'consultar_productos', 'response': result}])

    def test_sales_uses_the_verified_uid_and_theme_waits_for_the_browser(self):
        remote = FakeUpstream()
        remote.messages.append(json.dumps({'toolCall': {'functionCalls': [
            {'id': 'sales', 'name': 'consultar_ventas', 'args': {'period': 'today'}},
            {'id': 'show-sales', 'name': 'consultar_ventas', 'args': {'period': 'week', 'showReport': True}},
            {'id': 'invalid-sales', 'name': 'consultar_ventas', 'args': {'period': 'today', 'uid': 'other'}},
            {'id': 'invalid-display', 'name': 'consultar_ventas', 'args': {'period': 'today', 'showReport': 'true'}},
            {'id': 'theme', 'name': 'cambiar_tema', 'args': {'theme': 'night'}},
        ]}}))
        original = remote.send
        def send(data):
            original(data)
            for response in json.loads(data).get('toolResponse', {}).get('functionResponses', []):
                remote.messages.append(json.dumps({'serverContent': {'responseId': response['id']}}))

        with patch.object(TokenVerifier, 'verify', return_value=('verified-owner', time.time()+300)), patch(
                'voice_relay.connect', return_value=remote), patch.object(remote, 'send', side_effect=send), patch(
                'app.read_seller_sales', return_value={'totalCents': 4500, 'currency': 'MXN',
                                                       'report': {'mostQuantity': {'name': 'Café', 'quantity': 3}}}) as read:
            with connect(self.url, origin=self.origin, close_timeout=1) as ws:
                self.hello(ws); self.assertEqual(json.loads(ws.recv(timeout=3)), {'ready': True})
                self.assertEqual(json.loads(ws.recv(timeout=3)), {'themeChange': {'id': 'theme', 'theme': 'night'}})
                self.assertIn('toolCall', json.loads(ws.recv(timeout=3)))
                self.assertNotIn('theme', [r['id'] for m in remote.sent for r in m.get('toolResponse', {}).get('functionResponses', [])])
                ws.send(json.dumps({'themeResult': {'id': 'unknown', 'applied': True}}))
                ws.send(json.dumps({'themeResult': {'id': 'theme', 'applied': True}}))
                frames = [json.loads(ws.recv(timeout=3)) for _ in range(7)]
                self.assertCountEqual([frame['salesSnapshot']['showReport'] for frame in frames if 'salesSnapshot' in frame],
                                      [True, False])
                replies = {frame['serverContent']['responseId'] for frame in frames if 'serverContent' in frame}
                self.assertEqual(replies, {'sales', 'show-sales', 'invalid-sales', 'invalid-display', 'theme'})
                self.assertCountEqual([entry.args for entry in read.call_args_list],
                                      [(self.app, 'verified-owner', 'today'), (self.app, 'verified-owner', 'week')])
                results = {r['id']: r['response'] for m in remote.sent for r in m.get('toolResponse', {}).get('functionResponses', [])}
                self.assertEqual(results['sales']['totalCents'], 4500)
                self.assertEqual(results['sales']['report']['mostQuantity']['name'], 'Café')
                self.assertEqual(results['invalid-sales']['code'], 'invalid-sales-period')
                self.assertEqual(results['invalid-display']['code'], 'invalid-sales-period')
                self.assertEqual(results['theme'], {'status': 'applied', 'theme': 'night'})

    def test_voice_cart_requires_a_reviewed_token_and_a_separate_turn(self):
        remote = FakeUpstream()

        def tool(id, name, args):
            remote.messages.append(json.dumps({'toolCall': {'functionCalls': [{'id': id, 'name': name, 'args': args}]}}))

        def replies():
            return {r['id']: r['response'] for frame in remote.sent
                    for r in frame.get('toolResponse', {}).get('functionResponses', [])}

        tool('review', 'gestionar_carrito', {'action': 'review'})
        with patch.object(TokenVerifier, 'verify', return_value=('seller', time.time()+300)), patch(
                'voice_relay.connect', return_value=remote):
            with connect(self.url, origin=self.origin, close_timeout=1) as ws:
                self.hello(ws)
                self.assertEqual(json.loads(ws.recv(timeout=3)), {'ready': True})
                self.assertEqual(json.loads(ws.recv(timeout=3))['actionRequest']['id'], 'review')
                self.assertIn('toolCall', json.loads(ws.recv(timeout=3)))
                ws.send(json.dumps({'actionResult': {'id': 'review', 'result': {
                    'status': 'review', 'reviewToken': 'cart-token', 'totalCents': 45000}}}))
                tool('too-early', 'generar_codigo_pago', {'reviewToken': 'cart-token'})
                self.assertIn('toolCall', json.loads(ws.recv(timeout=3)))
                self.assertEqual(replies()['too-early']['status'], 'review_required')
                remote.messages.append(json.dumps({'serverContent': {'turnComplete': True}}))
                self.assertTrue(json.loads(ws.recv(timeout=3))['serverContent']['turnComplete'])
                tool('confirmed', 'generar_codigo_pago', {'reviewToken': 'cart-token'})
                self.assertEqual(json.loads(ws.recv(timeout=3))['actionRequest']['id'], 'confirmed')
                self.assertIn('toolCall', json.loads(ws.recv(timeout=3)))
                ws.send(json.dumps({'actionResult': {'id': 'confirmed', 'result': {'status': 'code_ready', 'code': '01234'}}}))
                tool('repeat', 'generar_codigo_pago', {'reviewToken': 'cart-token'})
                self.assertIn('toolCall', json.loads(ws.recv(timeout=3)))
                self.assertEqual(replies()['confirmed']['code'], '01234')
                self.assertEqual(replies()['repeat']['status'], 'review_required')

    def setUp(self):
        self.app = create_app(CONFIG)
        self.server = make_server('127.0.0.1', 0, self.app, threaded=True, request_handler=QuietHandler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.origin = f'http://127.0.0.1:{self.server.server_port}'
        self.url = self.origin.replace('http:', 'ws:') + '/business/voice/live'
    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=3)
    def hello(self, ws):
        ws.send(json.dumps({'authToken': 'fake-auth', 'appCheckToken': 'fake-check'}))
    def test_cross_origin_and_tokens_in_url_never_open_upstream(self):
        with patch('voice_relay.connect') as upstream, patch.object(TokenVerifier, 'verify') as verifier:
            for origin, suffix in [('https://foreign.example', ''), (self.origin, '?token=forbidden')]:
                with connect(self.url + suffix, origin=origin) as ws:
                    self.assertEqual(json.loads(ws.recv(timeout=3))['error']['code'], 'origin-denied')
            upstream.assert_not_called()
            verifier.assert_not_called()
    def test_invalid_auth_or_app_check_never_open_upstream(self):
        with patch('voice_relay.connect') as upstream:
            for code in ['auth-invalid', 'app-check-invalid']:
                with patch.object(TokenVerifier, 'verify', side_effect=RelayError(code)):
                    with connect(self.url, origin=self.origin) as ws:
                        self.hello(ws)
                        self.assertEqual(json.loads(ws.recv(timeout=3))['error']['code'], code)
            upstream.assert_not_called()

    def test_raw_connection_has_no_http_response_after_websocket_close(self):
        # A WebSocket client library can ignore trailing HTTP after a close frame.
        # Chrome reports it as Invalid frame header; inspect the complete TCP tail.
        with patch.object(TokenVerifier, 'verify', side_effect=RelayError('auth-invalid')):
            with socket.create_connection(('127.0.0.1', self.server.server_port), timeout=3) as raw:
                key = base64.b64encode(os.urandom(16)).decode()
                raw.sendall((f'GET /business/voice/live HTTP/1.1\r\n'
                             f'Host: 127.0.0.1:{self.server.server_port}\r\nOrigin: {self.origin}\r\n'
                             'Upgrade: websocket\r\nConnection: Upgrade\r\n'
                             f'Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n').encode())
                headers = b''
                while b'\r\n\r\n' not in headers:
                    headers += raw.recv(4096)
                header, tail = headers.split(b'\r\n\r\n', 1)
                self.assertIn(b'101 Switching Protocols', header)
                payload = json.dumps({'authToken': 'fake-auth', 'appCheckToken': 'fake-check'}).encode()
                mask = os.urandom(4)
                raw.sendall(bytes([0x81, 0x80 | len(payload)]) + mask
                            + bytes(byte ^ mask[i % 4] for i, byte in enumerate(payload)))
                while True:
                    chunk = raw.recv(65536)
                    if not chunk:
                        break
                    tail += chunk
                self.assertIn(b'auth-invalid', tail)
                self.assertNotIn(b'HTTP/', tail)

    def test_server_closes_cleanly_and_allows_reconnect_after_error(self):
        with patch.object(TokenVerifier, 'verify', side_effect=RelayError('auth-invalid')):
            for _ in range(2):
                with connect(self.url, origin=self.origin, close_timeout=1) as ws:
                    self.hello(ws)
                    self.assertEqual(json.loads(ws.recv(timeout=3))['error']['code'], 'auth-invalid')
                    with self.assertRaises(ConnectionClosedOK):
                        ws.recv(timeout=3)

    def test_upstream_policy_close_is_classified_without_logging_tokens_or_reason(self):
        remote = FakeUpstream()
        error = ConnectionClosedError(Close(1008, 'private-upstream-detail'), None)
        with patch.object(TokenVerifier, 'verify', return_value=('seller', time.time() + 300)), patch(
                'voice_relay.connect', return_value=remote), patch.object(remote, 'recv', side_effect=[
                    json.dumps({'setupComplete': {}}), error]), self.assertLogs(self.app.logger, level='WARNING') as logs:
            with connect(self.url, origin=self.origin, close_timeout=1) as ws:
                self.hello(ws)
                self.assertEqual(json.loads(ws.recv(timeout=3)), {'ready': True})
                self.assertEqual(json.loads(ws.recv(timeout=3))['error']['code'], 'upstream-policy')
                with self.assertRaises(ConnectionClosedOK):
                    ws.recv(timeout=3)
        diagnostic = '\n'.join(logs.output)
        self.assertIn('code=1008 phase=streaming', diagnostic)
        for sensitive in ['fake-auth', 'fake-check', 'private-upstream-detail']:
            self.assertNotIn(sensitive, diagnostic)

    def test_large_audio_frames_remain_intact_during_bidirectional_streaming(self):
        remote = FakeUpstream()
        audio = base64.b64encode(os.urandom(90000)).decode()
        envelope = {'serverContent': {'modelTurn': {'parts': [
            {'inlineData': {'mimeType': 'audio/pcm;rate=24000', 'data': audio}}]}}}
        remote.messages.extend([json.dumps(envelope)] * 8)
        with patch.object(TokenVerifier, 'verify', return_value=('seller', time.time() + 300)), patch(
                'voice_relay.connect', return_value=remote):
            with connect(self.url, origin=self.origin, close_timeout=1) as ws:
                self.hello(ws)
                self.assertEqual(json.loads(ws.recv(timeout=3)), {'ready': True})
                for _ in range(8):
                    ws.send(json.dumps({'audio': {'mimeType': 'audio/pcm', 'data': base64.b64encode(os.urandom(3200)).decode()}}))
                    self.assertEqual(json.loads(ws.recv(timeout=3)), envelope)

    def test_realistic_firebase_binary_json_is_sent_to_browser_as_text(self):
        remote = FakeUpstream()
        audio = {'serverContent': {'modelTurn': {'parts': [
            {'inlineData': {'mimeType': 'audio/pcm;rate=24000', 'data': 'AAA='}}]}}}
        interruption = {'serverContent': {'interrupted': True}}
        remote.messages = deque(json.dumps(message).encode('utf-8') for message in [
            {'setupComplete': {}}, audio, interruption])
        with patch.object(TokenVerifier, 'verify', return_value=('seller', time.time() + 300)), patch(
                'voice_relay.connect', return_value=remote):
            with connect(self.url, origin=self.origin, close_timeout=1) as ws:
                self.hello(ws)
                self.assertEqual(json.loads(ws.recv(timeout=3)), {'ready': True})
                for expected in [audio, interruption]:
                    raw = ws.recv(timeout=3)
                    self.assertIsInstance(raw, str, 'Chrome must receive a JSON string, not a Blob')
                    self.assertEqual(json.loads(raw), expected)

    def test_invalid_binary_utf8_returns_a_specific_error(self):
        remote = FakeUpstream()
        remote.messages.append(b'\xff')
        with patch.object(TokenVerifier, 'verify', return_value=('seller', time.time() + 300)), patch(
                'voice_relay.connect', return_value=remote):
            with connect(self.url, origin=self.origin, close_timeout=1) as ws:
                self.hello(ws)
                self.assertEqual(json.loads(ws.recv(timeout=3)), {'ready': True})
                self.assertEqual(json.loads(ws.recv(timeout=3))['error']['code'], 'invalid-response')
    def test_verified_session_forwards_attestation_as_header_and_returns_audio(self):
        remote = FakeUpstream()
        with patch.object(TokenVerifier, 'verify', return_value=('seller', time.time() + 300)), patch(
                'voice_relay.connect', return_value=remote) as upstream:
            with connect(self.url, origin=self.origin) as ws:
                self.hello(ws)
                self.assertEqual(json.loads(ws.recv(timeout=3)), {'ready': True})
                with connect(self.url, origin=self.origin) as duplicate:
                    self.hello(duplicate)
                    self.assertEqual(json.loads(duplicate.recv(timeout=3))['error']['code'], 'busy')
                ws.send(json.dumps({'text': 'Hola'}))
                self.assertIn('serverContent', json.loads(ws.recv(timeout=3)))
                ws.send(json.dumps({'setup': {'tools': ['forbidden']}}))
                self.assertEqual(json.loads(ws.recv(timeout=3))['error']['code'], 'invalid-message')
            args, kwargs = upstream.call_args
            self.assertTrue(args[0].startswith('wss://firebasevertexai.googleapis.com/'))
            self.assertNotIn('fake-check', args[0])
            self.assertEqual(kwargs['additional_headers']['X-Firebase-AppCheck'], 'fake-check')
            self.assertEqual(remote.sent[0]['setup']['generationConfig']['responseModalities'], ['AUDIO'])
            self.assertNotIn('inputAudioTranscription', remote.sent[0]['setup'])
            self.assertNotIn('outputAudioTranscription', remote.sent[0]['setup'])
            self.assertEqual([f['name'] for f in remote.sent[0]['setup']['tools'][0]['functionDeclarations']],
                             ['consultar_productos', 'preparar_cambio_producto', 'consultar_ventas', 'cambiar_tema',
                              'explicar_paypal', 'nombrar_tienda', 'gestionar_carrito', 'generar_codigo_pago'])
            self.assertTrue(remote.closed)


if __name__ == '__main__':
    unittest.main()
