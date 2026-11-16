"""Authenticated, same-origin voice relay to Firebase AI Logic.

Browser WebSockets cannot attach X-Firebase-AppCheck. Forward the verified
client attestation as an upstream header, without logging or persisting tokens.
"""
import base64
import json
import socket
import threading
import time
from urllib.parse import urlencode

import jwt
from flask import Response, request
from flask_sock import Sock
from google.auth.transport.requests import Request
from google.oauth2.id_token import verify_firebase_token
from simple_websocket import ConnectionClosed as ClientClosed
from websockets.exceptions import ConnectionClosed as UpstreamClosed
from websockets.sync.client import connect

SYSTEM_INSTRUCTION = (
    'Eres Roni, asistente de voz de IROS Business para vendedores. Habla en español '
    'de México, con tono cálido y respuestas breves. No tienes herramientas, acceso '
    'al inventario ni permisos para crear, consultar, editar o eliminar productos. '
    'No afirmes haber realizado operaciones ni inventes datos de la tienda. Si piden '
    'gestionar productos, explica que esa función llegará después. Puedes conversar '
    'y explicar cómo ayudarás a gestionar una tienda.'
)
MAX_FRAME = 131072


class UpgradedWebSocketResponse(Response):
    """Werkzeug must not append an HTTP response after a WebSocket upgrade."""
    def __call__(self, environ, start_response):
        # Werkzeug handles this as a dropped connection without writing headers.
        # The WebSocket close frame has already been sent by Flask-Sock.
        try:
            environ['werkzeug.socket'].shutdown(socket.SHUT_RDWR)
        except OSError:
            pass  # The peer or WebSocket reader may already have closed it.
        raise ConnectionAbortedError()


class RelayError(Exception):
    def __init__(self, code):
        self.code = code


class TokenVerifier:
    def __init__(self, config):
        self.project = config['FIREBASE_PROJECT_ID']
        self.app_id = config['FIREBASE_APP_ID']
        self.project_number = self.app_id.split(':')[1] if ':' in self.app_id else ''
        self.keys = jwt.PyJWKClient('https://firebaseappcheck.googleapis.com/v1/jwks',
                                  lifespan=21600, timeout=10)

    def verify(self, auth_token, app_check_token):
        try:
            # Public certificates only: no service-account key or admin privileges.
            transport = Request()
            def fetch(*args, **kwargs):
                return transport(*args, **{**kwargs, 'timeout': 10})
            identity = verify_firebase_token(auth_token, fetch, audience=self.project)
            uid = identity.get('sub')
            if (identity.get('iss') != f'https://securetoken.google.com/{self.project}'
                    or not isinstance(uid, str) or not 0 < len(uid) <= 128):
                raise ValueError('Invalid identity')
        except Exception:
            raise RelayError('auth-invalid') from None
        try:
            header = jwt.get_unverified_header(app_check_token)
            if header.get('typ') != 'JWT' or header.get('alg') != 'RS256':
                raise ValueError('Invalid attestation header')
            key = self.keys.get_signing_key_from_jwt(app_check_token).key
            attestation = jwt.decode(
                app_check_token, key, algorithms=['RS256'],
                audience=f'projects/{self.project_number}',
                issuer=f'https://firebaseappcheck.googleapis.com/{self.project_number}',
                options={'require': ['exp', 'iat', 'sub', 'aud', 'iss']})
            if attestation['sub'] != self.app_id:
                raise ValueError('Wrong app')
        except Exception:
            raise RelayError('app-check-invalid') from None
        return uid, min(identity['exp'], attestation['exp'])


def parse_frame(raw):
    if not isinstance(raw, str) or len(raw.encode('utf-8')) > MAX_FRAME:
        raise RelayError('invalid-message')
    try:
        message = json.loads(raw)
    except (ValueError, TypeError):
        raise RelayError('invalid-message') from None
    if not isinstance(message, dict):
        raise RelayError('invalid-message')
    return message


def client_message(raw):
    """Only text and PCM audio can cross the relay; setup/tools stay server-owned."""
    message = parse_frame(raw)
    if set(message) == {'text'}:
        text = message['text']
        if not isinstance(text, str) or not 0 < len(text.strip()) <= 4000:
            raise RelayError('invalid-message')
        return {'clientContent': {'turns': [{'role': 'user', 'parts': [{'text': text}]}],
                                  'turnComplete': True}}
    if set(message) == {'audio'}:
        audio = message['audio']
        if not isinstance(audio, dict) or set(audio) != {'data', 'mimeType'}:
            raise RelayError('invalid-message')
        if audio['mimeType'] not in {'audio/pcm', 'audio/pcm;rate=16000'}:
            raise RelayError('invalid-message')
        try:
            decoded = base64.b64decode(audio['data'], validate=True)
            if not decoded or len(decoded) % 2:
                raise ValueError('Invalid PCM')
        except (ValueError, TypeError):
            raise RelayError('invalid-message') from None
        return {'realtimeInput': {'audio': audio}}
    raise RelayError('invalid-message')


def setup_message(config):
    return {'setup': {
        'model': f"projects/{config['FIREBASE_PROJECT_ID']}/models/"
                 + (config['FIREBASE_LIVE_MODEL'] or 'gemini-3.1-flash-live-preview'),
        'systemInstruction': {'parts': [{'text': SYSTEM_INSTRUCTION}]},
        'generationConfig': {'responseModalities': ['AUDIO'], 'speechConfig': {
            'voiceConfig': {'prebuiltVoiceConfig': {'voiceName': 'Kore'}}}},
    }}


def upstream_error(error):
    # Classify privately. Never echo the upstream URL, response, or token.
    reason = error.rcvd.reason.lower() if error.rcvd else ''
    if 'app check' in reason:
        return 'app-check-invalid'
    if 'disabled' in reason or 'has not been used' in reason:
        return 'api-disabled'
    if 'quota' in reason or 'resource exhausted' in reason:
        return 'quota-exceeded'
    if error.rcvd and error.rcvd.code == 1008:
        return 'upstream-policy'
    if error.rcvd and error.rcvd.code == 1009:
        return 'message-too-large'
    return 'upstream-closed'


def register_voice_relay(app):
    app.config.setdefault('SOCK_SERVER_OPTIONS', {'ping_interval': 25, 'max_message_size': MAX_FRAME})
    sock = Sock(app)
    verifier = TokenVerifier(app.config)
    capacity = threading.BoundedSemaphore(8)
    owners = set()
    owner_lock = threading.Lock()

    @app.after_request
    def upgraded_response(response):
        if request.environ.get('iros.voice.upgraded') and 'werkzeug.socket' in request.environ:
            return UpgradedWebSocketResponse()
        return response

    @sock.route('/business/voice/live')
    def voice_live(ws):
        request.environ['iros.voice.upgraded'] = True
        uid = None
        acquired = False
        phase = 'authentication'
        try:
            if request.headers.get('Origin') != request.host_url.rstrip('/') or request.query_string:
                raise RelayError('origin-denied')
            acquired = capacity.acquire(blocking=False)
            if not acquired:
                raise RelayError('busy')
            hello = parse_frame(ws.receive(timeout=10))
            if (set(hello) != {'authToken', 'appCheckToken'}
                    or not all(isinstance(token, str) and 0 < len(token) <= 16384 for token in hello.values())):
                raise RelayError('auth-invalid')
            owner, expires = verifier.verify(hello['authToken'], hello['appCheckToken'])
            with owner_lock:
                if owner in owners:
                    raise RelayError('busy')
                owners.add(owner)
                uid = owner
            endpoint = ('wss://firebasevertexai.googleapis.com/ws/'
                        'google.firebase.vertexai.v1beta.GenerativeService/BidiGenerateContent?'
                        + urlencode({'key': app.config['FIREBASE_API_KEY']}))
            phase = 'upstream-handshake'
            with connect(endpoint, additional_headers={
                'X-Firebase-AppCheck': hello['appCheckToken'],
            }, open_timeout=10, close_timeout=2, max_size=1048576) as upstream:
                del hello
                upstream.send(json.dumps(setup_message(app.config)))
                first = json.loads(upstream.recv(timeout=15))
                if 'setupComplete' not in first:
                    raise RelayError('upstream-closed')
                ws.send(json.dumps({'ready': True}))
                phase = 'streaming'
                deadline = min(time.time() + 540, expires)
                while time.time() < deadline:
                    raw = ws.receive(timeout=0.01)
                    if raw is not None:
                        upstream.send(json.dumps(client_message(raw)))
                    try:
                        data = upstream.recv(timeout=0.01)
                    except TimeoutError:
                        continue
                    # Firebase returns JSON in binary WebSocket frames. Sending
                    # bytes here produces a browser Blob, not a JSON string.
                    # Keep our downstream protocol consistently UTF-8 text.
                    if isinstance(data, bytes):
                        try:
                            data = data.decode('utf-8')
                        except UnicodeDecodeError:
                            raise RelayError('invalid-response') from None
                    ws.send(data)
                raise RelayError('session-expired')
        except ClientClosed as error:
            if error.reason in {1002, 1007, 1009}:
                app.logger.warning('Roni client protocol close: code=%s phase=%s', error.reason, phase)
        except UpstreamClosed as error:
            code = upstream_error(error)
            app.logger.warning('Roni upstream close: category=%s code=%s phase=%s',
                               code, error.rcvd.code if error.rcvd else None, phase)
            send_error(ws, code)
        except RelayError as error:
            send_error(ws, error.code)
        except Exception as error:
            app.logger.warning('Roni relay failure: type=%s phase=%s', type(error).__name__, phase)
            send_error(ws, 'connection-failed')
        finally:
            if uid is not None:
                with owner_lock:
                    owners.discard(uid)
            if acquired:
                capacity.release()
            try:
                ws.close()
            except ClientClosed:
                pass


def send_error(ws, code):
    try:
        ws.send(json.dumps({'error': {'code': code}}))
    except ClientClosed:
        pass
