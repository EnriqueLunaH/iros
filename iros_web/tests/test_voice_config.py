import unittest
from time import time
from unittest.mock import patch
from app import create_app


class VoiceConfigTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app({
            'TESTING': True,
            'FIREBASE_API_KEY': 'public-web-api-key',
            'FIREBASE_AUTH_DOMAIN': 'example.firebaseapp.com',
            'FIREBASE_PROJECT_ID': 'example',
            'FIREBASE_APP_ID': 'public-app-id',
            'FIREBASE_APP_CHECK_SITE_KEY': '',
            'FIREBASE_APP_CHECK_DEBUG': 'true',
            'FIREBASE_APP_CHECK_DEBUG_LAN_HOST': '',
            'GOOGLE_APPLICATION_CREDENTIALS': 'private-service-account.json',
            'SECRET_KEY': 'never-expose-this',
        })
        self.client = self.app.test_client()

    def sign_in(self):
        claims = {'sub': 'seller', 'exp': int(time()) + 300, 'firebase': {'sign_in_provider': 'google.com'}}
        with patch('business_auth.TokenVerifier.verify_identity', return_value=claims):
            response = self.client.post('/business/session', headers={
                'Origin': 'http://localhost', 'Authorization': 'Bearer test-token',
            })
        self.assertEqual(response.status_code, 204)

    def test_only_public_configuration_is_exposed(self):
        response = self.client.get('/business/voice-config')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers['Cache-Control'], 'no-store')
        self.assertEqual(response.json['missing'], [])
        self.assertTrue(response.json['appCheckDebug'])
        self.assertFalse(response.json['appCheckDebugLan'])
        self.assertEqual(response.json['textModel'], 'gemini-3.5-flash-lite')
        self.assertNotIn('never-expose-this', response.text)
        self.assertNotIn('private-service-account', response.text)
        self.assertEqual(set(response.json['firebase']), {'apiKey', 'authDomain', 'projectId', 'appId'})

    def test_debug_is_never_enabled_for_deployed_host(self):
        for host in ('iros.example', '8.8.8.8'):
            self.app.config['FIREBASE_APP_CHECK_DEBUG_LAN_HOST'] = host
            response = self.client.get('/business/voice-config', base_url=f'https://{host}')
            self.assertFalse(response.json['appCheckDebug'])
            self.assertFalse(response.json['appCheckDebugLan'])
            self.assertIn('FIREBASE_APP_CHECK_SITE_KEY', response.json['missing'])

    def test_lan_debug_requires_explicit_ip_and_respects_the_debug_switch(self):
        def config(host):
            return self.client.get('/business/voice-config', base_url=f'http://{host}:5001').json

        self.assertFalse(config('192.168.1.10')['appCheckDebug'])
        self.app.config['FIREBASE_APP_CHECK_DEBUG_LAN_HOST'] = '192.168.1.10'
        self.assertTrue(config('192.168.1.10')['appCheckDebug'])
        self.assertTrue(config('192.168.1.10')['appCheckDebugLan'])
        self.assertEqual(config('192.168.1.10')['missing'], [])
        self.assertFalse(config('192.168.1.11')['appCheckDebug'])
        self.app.config['FIREBASE_APP_CHECK_DEBUG'] = 'false'
        self.assertFalse(config('192.168.1.10')['appCheckDebugLan'])
        self.assertFalse(config('localhost')['appCheckDebug'])

    def test_business_settings_and_personal_render_the_copy_control(self):
        self.sign_in()
        for path in ('/business', '/business/settings', '/personal'):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200)
            self.assertIn('id="app-check-debug" hidden', response.text)
            self.assertIn('id="app-check-debug-token" type="text" readonly', response.text)
            self.assertIn('Copiar token', response.text)
            self.assertIn('href="https://console.firebase.google.com/"', response.text)
            self.assertNotIn('console.firebase.google.com/project/', response.text)

        overview = self.client.get('/business').text
        settings = overview.split('data-route-path="/business/settings"', 1)[1]
        self.assertTrue(settings.split('>', 1)[0].endswith('hidden'))
        self.assertIn('id="app-check-debug" hidden', settings)

    def test_business_and_personal_signin_render_the_copy_control(self):
        for path in ('/business/access', '/personal'):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200)
            panel = response.text.split('id="app-check-debug-signin" hidden open', 1)[1].split('</details>', 1)[0]
            self.assertIn('id="app-check-debug-signin-token" type="text" readonly', panel)
            self.assertIn('Copiar token', panel)
            self.assertIn('href="https://console.firebase.google.com/"', panel)
            self.assertNotIn('console.firebase.google.com/project/', panel)
            self.assertEqual(response.text.count('id="app-check-debug-signin-token"'), 1)

    def test_landing_omits_the_copy_control_on_the_configured_lan_address(self):
        self.app.config['FIREBASE_APP_CHECK_DEBUG_LAN_HOST'] = '192.168.1.10'
        lan = self.client.get('/', base_url='http://192.168.1.10:5001')
        self.assertNotIn('id="app-check-debug-token"', lan.text)
        self.assertNotIn('id="app-check-debug-token"', self.client.get('/').text)

    def test_missing_firebase_fields_are_reported(self):
        self.app.config['FIREBASE_APP_ID'] = ''
        self.assertIn('FIREBASE_APP_ID', self.client.get('/business/voice-config').json['missing'])

    def test_business_views_render_voice_controls(self):
        self.sign_in()
        for path in ('/business', '/business/my-store', '/business/charge',
                     '/business/history', '/business/privacy', '/business/settings'):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.text.count('id="roni-voice-toggle"'), 1)
            self.assertIn('id="roni-voice-animation"', response.text)
            self.assertIn('/static/animations/bar-loader.json', response.text)
            self.assertNotIn('class="voice-bars', response.text)
            self.assertIn('vendor/roni-voice.js', response.text)
            self.assertIn('id="nano-result" hidden', response.text)
            self.assertEqual(response.text.count('id="nano-prepare"'), 1)
            self.assertEqual(response.text.count('id="nano-download-progress"'), 1)
            self.assertIn('Descargar Nano', response.text)
            self.assertNotIn('id="nano-mode"', response.text)
            self.assertNotIn('id="roni-dictation-prepare"', response.text)
            self.assertEqual(response.text.count('id="catalog-account-status"'), 1)
            route = response.text.split(f'data-route-path="{path}"', 1)[1].split('>', 1)[0]
            self.assertFalse(route.endswith('hidden'))
            self.assertNotIn('id="roni-command-target"', response.text)


if __name__ == '__main__':
    unittest.main()
