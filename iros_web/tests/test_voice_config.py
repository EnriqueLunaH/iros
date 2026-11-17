import unittest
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
            'GOOGLE_APPLICATION_CREDENTIALS': 'private-service-account.json',
            'SECRET_KEY': 'never-expose-this',
        })
        self.client = self.app.test_client()

    def test_only_public_configuration_is_exposed(self):
        response = self.client.get('/business/voice-config')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers['Cache-Control'], 'no-store')
        self.assertEqual(response.json['missing'], [])
        self.assertTrue(response.json['appCheckDebug'])
        self.assertEqual(response.json['textModel'], 'gemini-3.5-flash-lite')
        self.assertNotIn('never-expose-this', response.text)
        self.assertNotIn('private-service-account', response.text)
        self.assertEqual(set(response.json['firebase']), {'apiKey', 'authDomain', 'projectId', 'appId'})

    def test_debug_is_never_enabled_for_deployed_host(self):
        response = self.client.get('/business/voice-config', base_url='https://iros.example')
        self.assertFalse(response.json['appCheckDebug'])
        self.assertIn('FIREBASE_APP_CHECK_SITE_KEY', response.json['missing'])

    def test_missing_firebase_fields_are_reported(self):
        self.app.config['FIREBASE_APP_ID'] = ''
        self.assertIn('FIREBASE_APP_ID', self.client.get('/business/voice-config').json['missing'])

    def test_business_views_render_voice_controls(self):
        for path in ('/business', '/business/my-store', '/business/charge', '/business/settings'):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200)
            self.assertIn('id="roni-voice-toggle"', response.text)
            self.assertIn('id="roni-voice-animation"', response.text)
            self.assertIn('/static/animations/bar-loader.json', response.text)
            self.assertIn('Bar Loader de Lemon Studio', response.text)
            self.assertNotIn('class="voice-bars', response.text)
            self.assertIn('vendor/roni-voice.js', response.text)
            self.assertIn('id="nano-mode"', response.text)
            self.assertIn('id="nano-prepare"', response.text)
            self.assertNotIn('id="roni-command-target"', response.text)


if __name__ == '__main__':
    unittest.main()
