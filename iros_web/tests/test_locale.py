import unittest
from time import time
from unittest.mock import patch

from app import create_app
from i18n import LANGUAGE_COOKIE
from payments import SALES_PERIODS
from voice_relay import setup_message


class LocaleTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app({'TESTING': True, 'FIREBASE_PROJECT_ID': 'demo-locale'})
        self.client = self.app.test_client()

    def test_language_switch_persists_across_web_views(self):
        routes = {
            '/': ('Cómo funciona', 'How it works'),
            '/business': ('Resumen del negocio', 'Business overview'),
            '/business/settings': ('Idioma de la plataforma y Roni', 'Language for the platform and Roni'),
            '/business/my-store': ('Buscar productos', 'Search products'),
            '/business/charge': ('Prepara una orden de prueba', 'Prepare a test order'),
            '/business/history': ('Ventas de prueba confirmadas', 'Confirmed test sales'),
            '/business/privacy': ('Los controles de privacidad están en desarrollo.', 'Privacy controls are in development.'),
            '/personal': ('Resumen de compras', 'Purchase summary'),
            '/personal/pay': ('Código de cinco dígitos', 'Five-digit code'),
            '/personal/purchases': ('Historial de pagos', 'Payment history'),
            '/personal/settings': ('Apariencia', 'Appearance'),
        }
        response = self.client.post('/language', data={
            'language': 'en', 'next': '/business/settings#language-title',
        })
        self.assertEqual(response.status_code, 303)
        self.assertEqual(response.location, '/business/settings#language-title')
        access = self.client.get('/business/access')
        self.assertEqual(access.headers['Content-Language'], 'en')
        self.assertIn('Sign in with Google', access.text)
        claims = {'sub': 'seller', 'exp': int(time()) + 300, 'firebase': {'sign_in_provider': 'google.com'}}
        with patch('business_auth.TokenVerifier.verify_identity', return_value=claims):
            response = self.client.post('/business/session', headers={
                'Origin': 'http://localhost', 'Authorization': 'Bearer test-token',
            })
        self.assertEqual(response.status_code, 204)
        for path, (_, english) in routes.items():
            with self.subTest(path=path):
                page = self.client.get(path)
                self.assertEqual(page.status_code, 200)
                self.assertIn('<html lang="en">', page.text)
                self.assertEqual(page.headers['Content-Language'], 'en')
                self.assertIn(english, page.text.split('<script id="iros-translations"')[0])
        settings = self.client.get('/business/settings').text
        self.assertIn('value="en" lang="en" aria-pressed="true"', settings)
        self.assertIn('value="es" lang="es" aria-pressed="false"', settings)
        self.assertNotIn('pt-BR', settings)

        self.client.post('/language', data={'language': 'es', 'next': '/'})
        for path, (spanish, _) in routes.items():
            with self.subTest(path=path):
                page = self.client.get(path)
                self.assertIn('<html lang="es">', page.text)
                self.assertIn(spanish, page.text)

    def test_rejects_unsupported_language_and_keeps_return_on_site(self):
        rejected = self.client.post('/language', data={'language': 'pt-BR', 'next': '/'})
        self.assertEqual(rejected.status_code, 400)
        self.client.set_cookie(LANGUAGE_COOKIE, 'pt-BR')
        self.assertEqual(self.client.get('/').headers['Content-Language'], 'es')
        for url in ('https://outside.example', '//outside.example', '/\\outside.example'):
            response = self.client.post('/language', data={'language': 'en', 'next': url})
            self.assertEqual(response.location, '/')
        valid = self.client.post('/language', data={'language': 'en', 'next': '/pay/demo?paid=1'})
        self.assertEqual(valid.location, '/pay/demo?paid=1')

    def test_access_and_landing_menus_show_the_active_language(self):
        for code, label in (('es', 'Idioma (ES)'), ('en', 'Language (EN)')):
            self.client.set_cookie(LANGUAGE_COOKIE, code)
            for path in ('/', '/business/access?next=/business/history', '/personal/access'):
                with self.subTest(code=code, path=path):
                    page = self.client.get(path).text
                    self.assertIn(label, page)
                    self.assertIn(f'value="{code}" lang="{code}" aria-pressed="true"', page)
                    other = 'en' if code == 'es' else 'es'
                    self.assertIn(f'value="{other}" lang="{other}" aria-pressed="false"', page)
                    self.assertIn(f'data-spa-return value="{path}"', page)

    def test_voice_instruction_uses_the_request_language(self):
        for language, instruction in (('es', 'Habla en español de México'),
                                      ('en', 'Habla en inglés de Estados Unidos')):
            with self.app.test_request_context(headers={'Cookie': f'{LANGUAGE_COOKIE}={language}'}):
                setup = setup_message(self.app.config, SALES_PERIODS)['setup']
                prompt = setup['systemInstruction']['parts'][0]['text']
                self.assertIn(instruction, prompt)
                self.assertIn('confirmación en pantalla', prompt)


if __name__ == '__main__':
    unittest.main()
