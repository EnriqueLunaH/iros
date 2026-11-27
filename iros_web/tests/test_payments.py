
"""Exercise QR orders with the PayPal and Firebase HTTP boundaries substituted."""

import json
import tempfile
import time
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

from app import create_app
from payments import SALES_TIME_ZONE
from paypal_checkout import ORDER_API, SANDBOX_API


MERCHANT = 'DEMOABCXYZ123'
PAYPAL_ORDER = 'PPLORD12345678900'
CAPTURE = 'CAPTURE1234567890'
APPROVAL = f'https://www.sandbox.paypal.com/checkoutnow?token={PAYPAL_ORDER}'


class Reply:
    def __init__(self, payload, status=200, headers=None):
        self.payload, self.status_code, self.headers = payload, status, headers or {}

    def json(self):
        return self.payload


class PaymentsTests(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        self.app = create_app({
            'TESTING': True, 'PAYMENT_DB': str(Path(directory) / 'payments.db'),
            'PAYPAL_CLIENT_ID': 'fixture-client', 'PAYPAL_CLIENT_SECRET': 'fixture-secret',
            'PAYPAL_MERCHANT_ID': MERCHANT, 'PAYPAL_SELLER_UID': 'seller',
            'PAYPAL_WEBHOOK_ID': 'fixture-hook', 'PAYMENT_PUBLIC_URL': 'https://iros.example:8443',
        })
        self.client = self.app.test_client()
        self.enterContext(patch.object(self.app.extensions['payment_verifier'], 'verify',
                                      side_effect=lambda token, _: (token, int(time.time()) + 100)))
        self.api = self.enterContext(patch('paypal_checkout.requests.request', side_effect=self.paypal))
        self.enterContext(patch('payments.read_catalog', return_value={
            'products': [{'sku': 'COFFEE', 'name': 'Café', 'priceCents': 4500, 'stock': 20}],
        }))
        self.remote = None
        self.capture_result = 'COMPLETED'
        self.approval_url = APPROVAL
        self.create_error = False
        self.signature_valid = True

    def paypal(self, method, url, **options):
        self.assertTrue(url.startswith(SANDBOX_API + '/'))
        self.assertFalse(options['allow_redirects'])
        path = urlsplit(url).path
        if path == '/v1/oauth2/token':
            self.assertEqual(options['auth'], ('fixture-client', 'fixture-secret'))
            self.assertEqual(options['data'], {'grant_type': 'client_credentials'})
            return Reply({'access_token': 'demo-token', 'expires_in': 300})
        self.assertEqual(options['headers']['Authorization'], 'Bearer demo-token')
        if path == ORDER_API:
            if self.create_error:
                return Reply({}, 422, {'PayPal-Debug-Id': 'fixture-reference'})
            self.remote = {'id': PAYPAL_ORDER, 'intent': 'CAPTURE', 'status': 'PAYER_ACTION_REQUIRED',
                           'purchase_units': options['json']['purchase_units']}
            return Reply({**self.remote, 'links': [{'rel': 'payer-action', 'method': 'GET', 'href': self.approval_url}]}, 201)
        if path == f'{ORDER_API}/{PAYPAL_ORDER}/capture':
            self.assertEqual(self.remote['status'], 'APPROVED')
            self.remote['status'] = 'COMPLETED'
            self.remote['purchase_units'][0]['payments'] = {'captures': [self.capture(self.capture_result)]}
            return Reply({'id': PAYPAL_ORDER, 'status': 'COMPLETED'}, 201)
        if path == f'{ORDER_API}/{PAYPAL_ORDER}':
            return Reply(self.remote)
        if path == '/v1/notifications/verify-webhook-signature':
            proof = json.loads(options['data'])
            self.assertEqual(proof['webhook_id'], 'fixture-hook')
            self.assertEqual(proof['transmission_sig'], 'test-signature')
            self.assertIn(b'"webhook_event":' + self.event_bytes, options['data'])
            return Reply({'verification_status': 'SUCCESS' if self.signature_valid else 'FAILURE'})
        self.fail((method, path))

    @staticmethod
    def capture(status):
        return {'id': CAPTURE, 'final_capture': True, 'status': status,
                'amount': {'value': '90.00', 'currency_code': 'MXN'}}

    def request(self, path, body=None, uid='seller'):
        return self.client.open('/api/payments' + path, method='GET' if body is None else 'POST', json=body,
                                headers={'Authorization': 'Bearer ' + uid, 'X-Firebase-AppCheck': 'fixture'})

    def order(self):
        result = self.request('/orders', {'items': [{'sku': 'COFFEE', 'quantity': 2}]})
        self.assertEqual(result.status_code, 201, result.json)
        self.assertEqual(result.json['url'], 'https://iros.example:8443/pay/' + result.json['id'])
        return '/orders/' + result.json['id']

    def calls_to(self, path):
        return [call.kwargs for call in self.api.call_args_list if call.args[1] == SANDBOX_API + path]

    def event(self, event_type='PAYMENT.CAPTURE.COMPLETED'):
        resource = {'id': CAPTURE, 'supplementary_data': {'related_ids': {'order_id': PAYPAL_ORDER}}}
        if event_type == 'CHECKOUT.ORDER.APPROVED':
            resource = {'id': PAYPAL_ORDER}
        event = {
            'event_type': event_type,
            'resource': resource,
        }
        self.event_bytes = json.dumps(event, indent=2).encode()
        headers = {
            'PayPal-Auth-Algo': 'SHA256withRSA', 'PayPal-Cert-Url': 'https://api-m.sandbox.paypal.com/cert',
            'PayPal-Transmission-Id': 'event', 'PayPal-Transmission-Sig': 'test-signature',
            'PayPal-Transmission-Time': '2026-11-26T10:00:00Z',
        }
        return self.client.post('/api/payments/webhook', data=self.event_bytes, headers=headers,
                                content_type='application/json')

    def test_orders_require_configured_seller_and_use_catalog_prices(self):
        payload = {'items': [{'sku': 'COFFEE', 'quantity': 2}]}
        self.assertEqual(self.request('/account').json, {'merchantId': MERCHANT, 'ready': True})
        self.assertEqual(self.request('/account', uid='stranger').json, {'merchantId': None, 'ready': False})
        self.assertEqual(self.request('/orders', payload, 'stranger').status_code, 403)
        self.assertEqual(self.request('/orders', {'items': [{'sku': 'COFFEE', 'quantity': 2, 'price': 1}]}).status_code, 400)
        self.assertEqual(self.request('/orders', {'items': [{'sku': 'COFFEE', 'quantity': 21}]}).status_code, 409)
        self.assertEqual(self.request(self.order(), uid='buyer').json['total'], 9000)
        self.api.assert_not_called()

    def test_checkout_binds_buyer_and_uses_trusted_order_and_redirects(self):
        path = self.order()
        self.client.set_cookie('iros_language', 'en')
        self.assertEqual(self.request(path + '/checkout', {}).status_code, 403)
        attempt = self.request(path + '/checkout', {'total': 1, 'return_url': 'https://example.net'}, 'buyer')
        self.assertEqual(attempt.json, {'url': APPROVAL})
        self.assertEqual(self.request(path + '/checkout', {}, 'buyer').json, attempt.json)
        self.assertEqual(self.request(path + '/checkout', {}, 'other').status_code, 403)
        self.assertEqual(self.request(path, uid='other').status_code, 403)
        (request,) = self.calls_to(ORDER_API)
        self.assertTrue(request['headers']['PayPal-Request-Id'])
        purchase = request['json']['purchase_units'][0]
        self.assertEqual(purchase['amount']['value'], '90.00')
        self.assertEqual(purchase['amount']['currency_code'], 'MXN')
        self.assertEqual(purchase['payee']['merchant_id'], MERCHANT)
        experience = request['json']['payment_source']['paypal']['experience_context']
        order = path.rsplit('/', 1)[-1]
        self.assertEqual(experience['return_url'], f'https://iros.example:8443/pay/{order}?checkout=approved')
        self.assertEqual(experience['cancel_url'], f'https://iros.example:8443/pay/{order}?checkout=cancelled')
        self.assertEqual(experience['locale'], 'en-US')
        self.assertEqual(experience['user_action'], 'PAY_NOW')

    def test_checkout_retry_reuses_key_and_rejects_external_approval_links(self):
        path = self.order()
        self.approval_url = 'https://www.sandbox.paypal.com.example.net/approve'
        self.assertEqual(self.request(path + '/checkout', {}, 'buyer').status_code, 502)
        self.approval_url = APPROVAL
        self.assertEqual(self.request(path + '/checkout', {}, 'buyer').json, {'url': APPROVAL})
        keys = [call['headers']['PayPal-Request-Id'] for call in self.calls_to(ORDER_API)]
        self.assertEqual(len(keys), 2)
        self.assertEqual(keys[0], keys[1])

    def test_only_firebase_buyer_and_paypal_approval_can_trigger_capture(self):
        path = self.order()
        self.request(path + '/checkout', {}, 'buyer')
        order_id = path.rsplit('/', 1)[-1]
        self.assertEqual(self.client.get(f'/pay/{order_id}?checkout=approved&status=paid').status_code, 200)
        self.assertEqual(self.request(path + '/capture', {}, 'seller').status_code, 403)
        self.assertEqual(self.request(path + '/capture', {}, 'other').status_code, 403)
        self.assertEqual(self.request(path + '/capture', {}, 'buyer').status_code, 409)
        self.assertEqual(self.calls_to(f'{ORDER_API}/{PAYPAL_ORDER}/capture'), [])
        self.assertEqual(self.request('/history/sales').json['orders'], [])
        self.remote['status'] = 'APPROVED'
        for _ in range(2):
            self.assertEqual(self.request(path + '/capture', {}, 'buyer').json['status'], 'paid')
        (capture,) = self.calls_to(f'{ORDER_API}/{PAYPAL_ORDER}/capture')
        self.assertNotEqual(capture['headers']['PayPal-Request-Id'], self.calls_to(ORDER_API)[0]['headers']['PayPal-Request-Id'])
        self.assertEqual(len(self.calls_to('/v1/oauth2/token')), 1)
        for role, user in [('sales', 'seller'), ('purchases', 'buyer')]:
            orders = self.request(f'/history/{role}', uid=user).json['orders']
            self.assertEqual([entry['id'] for entry in orders], [order_id])
        self.assertEqual(self.request('/history/purchases', uid='other').json['orders'], [])

    def test_remote_merchant_currency_reference_and_amount_must_match(self):
        path = self.order()
        self.request(path + '/checkout', {}, 'buyer')
        self.remote['status'] = 'APPROVED'
        unit = self.remote['purchase_units'][0]
        for section, key, value in [
            (unit, 'reference_id', 'different-order'), (unit, 'custom_id', 'different-order'),
            (unit['payee'], 'merchant_id', 'OTHER'), (unit['amount'], 'currency_code', 'USD'),
            (unit['amount'], 'value', '1.00'),
        ]:
            with self.subTest(key=key):
                original, section[key] = section[key], value
                self.assertEqual(self.request(path + '/capture', {}, 'buyer').status_code, 502)
                section[key] = original
        self.assertEqual(self.calls_to(f'{ORDER_API}/{PAYPAL_ORDER}/capture'), [])
        self.assertEqual(self.request('/history/sales').json['orders'], [])

    def test_pending_capture_and_signed_webhook_reconcile_once(self):
        path = self.order()
        self.request(path + '/checkout', {}, 'buyer')
        self.remote['status'] = 'APPROVED'
        self.capture_result = 'PENDING'
        self.assertEqual(self.request(path + '/capture', {}, 'buyer').json['status'], 'processing')
        self.assertEqual(self.request(path + '/capture', {}, 'buyer').json['status'], 'processing')
        self.assertEqual(len(self.calls_to(f'{ORDER_API}/{PAYPAL_ORDER}/capture')), 1)
        self.assertEqual(self.request('/history/sales').json['orders'], [])
        (capture,) = self.remote['purchase_units'][0]['payments']['captures']
        capture['status'] = 'COMPLETED'
        self.signature_valid = False
        self.assertEqual(self.event().status_code, 400)
        self.assertEqual(self.request('/history/sales').json['orders'], [])
        self.signature_valid = True
        capture['amount']['value'] = '45.00'
        self.assertEqual(self.event().status_code, 502)
        capture['amount']['value'] = '90.00'
        for _ in range(2):
            self.assertEqual(self.event().status_code, 200)
        self.assertEqual(len(self.request('/history/sales').json['orders']), 1)

    def test_signed_approval_captures_even_when_the_buyer_does_not_return(self):
        path = self.order()
        self.request(path + '/checkout', {}, 'buyer')
        self.remote['status'] = 'APPROVED'
        self.signature_valid = False
        self.assertEqual(self.event('CHECKOUT.ORDER.APPROVED').status_code, 400)
        self.assertEqual(self.calls_to(f'{ORDER_API}/{PAYPAL_ORDER}/capture'), [])
        self.signature_valid = True
        for _ in range(2):
            self.assertEqual(self.event('CHECKOUT.ORDER.APPROVED').status_code, 200)
        self.assertEqual(len(self.calls_to(f'{ORDER_API}/{PAYPAL_ORDER}/capture')), 1)
        self.assertEqual(self.request(path, uid='buyer').json['status'], 'paid')

    def test_webhook_configuration_and_upstream_errors(self):
        self.app.config['PAYPAL_WEBHOOK_ID'] = ''
        self.assertEqual(self.event().status_code, 404)
        path = self.order()
        self.client.set_cookie('iros_language', 'en')
        self.create_error = True
        response = self.request(path + '/checkout', {}, 'buyer')
        self.assertEqual(response.status_code, 502)
        self.assertIn('PayPal could not complete', response.json['error'])
        self.assertEqual(response.json['paymentReference'], 'fixture-reference')
        self.create_error = False
        self.assertEqual(self.request(path + '/checkout', {}, 'buyer').status_code, 200)

    def test_cancel_and_expire_before_checkout(self):
        path = self.order()
        self.assertEqual(self.request(path + '/cancel', {}, 'buyer').status_code, 403)
        self.assertEqual(self.request(path + '/cancel', {}).status_code, 200)
        self.assertEqual(self.request(path + '/checkout', {}, 'buyer').status_code, 409)
        path = self.order()
        with patch('payments.time.time', return_value=time.time() + 1801):
            self.assertEqual(self.request(path, uid='buyer').json['status'], 'expired')
            self.assertEqual(self.request(path + '/checkout', {}, 'buyer').status_code, 409)

    def test_missing_configuration_and_secrets_stay_server_side(self):
        self.assertEqual(self.client.get('/api/payments/history/sales').status_code, 401)
        self.assertNotIn(b'fixture-secret', self.client.get('/business/voice-config').data)
        self.assertNotIn(b'fixture-secret', self.client.get('/personal').data)
        self.app.config['PAYPAL_CLIENT_SECRET'] = ''
        self.assertEqual(self.request('/account').json, {'merchantId': None, 'ready': False})
        self.assertEqual(self.request('/orders', {'items': []}).status_code, 503)

    def test_sales_summary_uses_paid_time_and_all_confirmed_orders_for_the_seller(self):
        self.order()
        now = datetime(2026, 11, 21, 10, 30, tzinfo=SALES_TIME_ZONE)
        midnight = now.replace(hour=0, minute=0)
        with self.app.extensions['payment_store'].db() as db:
            def insert(seller, status, paid, total, count=1):
                db.executemany(
                    """INSERT INTO orders(id, seller, merchant, status, items, total, created, paid)
                       VALUES (lower(hex(randomblob(16))), ?, 'DEMOABCXYZ123', ?, '[]', ?, 0, ?)""",
                    [(seller, status, total, int(paid.timestamp()))] * count,
                )
            insert('seller', 'paid', midnight, 150, count=105)
            insert('seller', 'paid', now, 425)
            insert('seller', 'paid', midnight - timedelta(seconds=1), 750)
            insert('seller', 'paid', now - timedelta(days=1), 200)
            insert('seller', 'paid', now - timedelta(days=7), 300)
            insert('seller', 'paid', now - timedelta(days=30), 500)
            insert('seller', 'paid', now + timedelta(seconds=1), 90000)
            insert('seller', 'paid', now - timedelta(days=60), 90000)
            insert('seller', 'cancelled', now, 90000)
            insert('another-seller', 'paid', now, 90000)

        with patch('payments.time.time', return_value=now.timestamp()):
            response = self.request('/sales-summary')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers['Cache-Control'], 'no-store')
        self.assertEqual(response.json['date'], '2026-11-21')
        periods = response.json['periods']
        self.assertEqual(periods['today'][0], {'key': 0, 'total': 15750, 'orders': 105})
        self.assertEqual(periods['today'][-1], {'key': 10, 'total': 425, 'orders': 1})
        self.assertEqual(periods['week'][-2], {'key': '2026-11-20', 'total': 950, 'orders': 2})
        self.assertEqual(len(periods['week']), 7)
        self.assertEqual(len(periods['month']), 30)
        self.assertEqual(sum(day['total'] for day in periods['week']), 17125)
        self.assertEqual(sum(day['total'] for day in periods['month']), 17425)
        self.assertEqual(response.json['comparison'], {'today': 200, 'week': 300, 'month': 500})
        self.assertEqual(self.client.get('/api/payments/sales-summary').status_code, 401)
        self.assertEqual(self.request('/orders', {'items': [{'sku': 'COFFEE', 'quantity': 21}]}).status_code, 409)

    def test_personal_routes_select_their_panel_behind_the_sign_in_gate(self):
        sections = {
            '/personal': 'personal-purchase-count',
            '/personal/scan': 'scan-form',
            '/personal/purchases': 'purchase-history',
            '/personal/payment-methods': 'buyer-payment-title',
        }
        for path in sections:
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.headers['Cache-Control'], 'no-store')
                html = response.get_data(as_text=True)
                self.assertIn('id="personal-dashboard" hidden', html)
                self.assertIn(f'href="{path}" aria-current="page"', html)
                for candidate, control in sections.items():
                    self.assertIn(f'id="{control}"', html)
                    attributes = html.split(f'data-route-path="{candidate}"', 1)[1].split('>', 1)[0]
                    self.assertEqual(attributes.endswith('hidden'), candidate != path)
        self.assertEqual(self.client.get('/personal/unknown').status_code, 404)
        self.assertEqual(self.client.get('/api/payments/history/purchases').status_code, 401)


if __name__ == '__main__':
    unittest.main()
