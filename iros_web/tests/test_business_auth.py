import json
import unittest
from time import time
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import urlencode

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

from app import create_app
from business_auth import COOKIE


PROJECT = 'demo-business'
ORIGIN = 'https://iros.example'
DASHBOARD = ('/business', '/business/my-store', '/business/history', '/business/analytics',
             '/business/charge', '/business/privacy', '/business/settings')


class BusinessAuthTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        public_key = cls.key.public_key().public_bytes(
            serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo).decode()
        cls.cert_response = SimpleNamespace(status=200, data=json.dumps({'test-key': public_key}).encode())

    def setUp(self):
        self.client = create_app({'TESTING': True, 'FIREBASE_PROJECT_ID': PROJECT}).test_client()
        self.now = int(time())

    def get(self, path, **options):
        return self.client.get(path, base_url=ORIGIN, **options)

    def exchange(self, token, origin=ORIGIN):
        return self.client.post('/business/session', base_url=ORIGIN,
                                headers={'Origin': origin, 'Authorization': f'Bearer {token}'})

    def token(self, **claims):
        identity = {'iss': f'https://securetoken.google.com/{PROJECT}', 'aud': PROJECT, 'sub': 'seller',
                    'iat': self.now - 10, 'exp': self.now + 300, 'firebase': {'sign_in_provider': 'google.com'}}
        return jwt.encode({**identity, **claims}, self.key, algorithm='RS256', headers={'kid': 'test-key'})

    def test_anonymous_dashboard_routes_open_sign_in_and_keep_the_requested_section(self):
        self.assertIn('href="/business"', self.get('/').text)
        for path in (*DASHBOARD, '/business/settings?origin=checkout&other=1'):
            with self.subTest(path=path):
                response = self.get(path)
                self.assertEqual(response.status_code, 302)
                self.assertEqual(response.headers['Cache-Control'], 'no-store')
                access = self.get(response.location)
                self.assertEqual(access.status_code, 200)
                self.assertIn('Iniciar sesión con Google', access.text)
                self.assertIn(f'data-target="{path.replace("&", "&amp;")}"', access.text)
                self.assertNotIn('id="workspace"', access.text)

    def test_the_offline_worker_is_public_and_localized(self):
        for language, heading in (('es', 'Sin conexi\\u00f3n con IROS'), ('en', 'IROS is offline')):
            with self.subTest(language=language):
                self.client.set_cookie('iros_language', language, domain='iros.example')
                worker = self.get(f'/offline-worker.js?lang={language}')
                self.assertEqual(worker.status_code, 200)
                self.assertEqual(worker.mimetype, 'text/javascript')
                self.assertEqual(worker.headers['Cache-Control'], 'no-store')
                self.assertIn(f'const language = "{language}"', worker.text)
                self.assertIn(heading, worker.text)
                self.assertNotIn('id=\\"workspace\\"', worker.text)
                self.assertIn(f'data-worker-url="/offline-worker.js?lang={language}"', self.get('/business/access').text)

    def test_verified_cookie_opens_every_dashboard_page_and_can_be_cleared(self):
        token = self.token()
        with patch('voice_relay.Request') as transport:
            transport.return_value.return_value = self.cert_response
            response = self.exchange(token)
            self.assertEqual(response.status_code, 204)
            cookie = response.headers['Set-Cookie']
            for attribute in ('Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/business'):
                self.assertIn(attribute, cookie)
            self.assertNotIn(token, cookie)
            self.assertEqual(self.exchange(token).status_code, 204)
            transport.assert_called_once()
        for path in DASHBOARD:
            with self.subTest(path=path):
                response = self.get(path)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.headers['Cache-Control'], 'no-store')
                self.assertIn('id="workspace"', response.text)
        self.assertEqual(self.get('/business/access?next=/business/settings').location, '/business/settings')
        self.assertEqual(self.client.delete('/business/session', base_url=ORIGIN,
                                           headers={'Origin': ORIGIN}).status_code, 204)
        self.assertEqual(self.get('/business').status_code, 302)

    def test_session_rejects_invalid_tokens_expired_cookies_and_cross_origin_requests(self):
        with patch('voice_relay.Request') as transport:
            transport.return_value.return_value = self.cert_response
            for token in ('invalid-token', self.token(aud='foreign-project'), self.token(iss='foreign'),
                          self.token(exp=self.now - 1), self.token(firebase={'sign_in_provider': 'password'})):
                self.assertEqual(self.exchange(token).status_code, 401)
            token = self.token()
            self.assertEqual(self.exchange(token, origin='https://outside.example').status_code, 403)
            self.assertEqual(self.get('/business').status_code, 302)
            self.assertEqual(self.exchange(token).status_code, 204)
        self.assertEqual(self.client.delete('/business/session', base_url=ORIGIN).status_code, 403)
        self.assertEqual(self.get('/business').status_code, 200)
        with patch('business_auth.time', return_value=self.now + 301):
            self.assertEqual(self.get('/business').status_code, 302)
        self.client.set_cookie(COOKIE, 'tampered-session', domain='iros.example', path='/business')
        self.assertEqual(self.get('/business').status_code, 302)

    def test_sign_in_destination_is_restricted_to_dashboard_pages(self):
        for target in ('https://outside.example', '//outside.example', '/\\outside.example',
                       '/personal', '/business/access', '/business/../personal'):
            response = self.get('/business/access?' + urlencode({'next': target}))
            self.assertIn('data-target="/business"', response.text)
