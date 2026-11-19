"""Deterministic Connect tests: no Stripe, Firebase, or live payments."""
import hashlib
import hmac
import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from app import create_app


class PaymentsTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.app = create_app({'TESTING': True, 'PAYMENT_DB': str(Path(self.temp.name) / 'payments.db'),
            'STRIPE_SECRET_KEY': 'sk_test_fixture', 'STRIPE_CONNECT_CLIENT_ID': 'ca_fixture',
            'STRIPE_WEBHOOK_SECRET': 'whsec_fixture', 'PAYMENT_PUBLIC_URL': 'http://localhost:5001'})
        self.client = self.app.test_client()
        self.identity = patch.object(self.app.extensions['payment_verifier'], 'verify', side_effect=lambda token, attestation: (token, int(time.time()) + 100))
        self.identity.start()
        self.api = patch('payments.requests.request', side_effect=self.stripe)
        self.api.start()
        self.catalog = patch('payments.read_catalog', return_value={'products': [{'sku': 'COFFEE', 'name': 'Café', 'priceCents': 4500, 'stock': 20}]})
        self.catalog.start()
        self.session = {'id': 'cs_test_fixture', 'url': 'https://checkout.stripe.com/c/pay/fixture', 'livemode': False,
                        'payment_status': 'paid', 'amount_total': 9000, 'currency': 'mxn', 'metadata': {}}
        self.calls = []
        self.charges_enabled = True
        self.connect('seller')

    def tearDown(self):
        self.identity.stop(); self.api.stop(); self.catalog.stop(); self.temp.cleanup()

    def stripe(self, method, url, **kwargs):
        self.calls.append((method, url, kwargs))
        class Result:
            ok = True
            def __init__(self, value): self.value = value
            def json(self): return self.value
        if url.endswith('/oauth/token'):
            return Result({'stripe_user_id': 'acct_fixture', 'livemode': False})
        if url.endswith('/v1/account_links'):
            return Result({'url': 'https://connect.stripe.com/setup/fixture'})
        if '/accounts/' in url:
            return Result({'id': 'acct_fixture', 'charges_enabled': self.charges_enabled})
        if method == 'POST':
            self.session['metadata'] = {'iros_order': kwargs['data']['metadata[iros_order]']}
        return Result(dict(self.session))

    def request(self, path, body=None, uid='seller'):
        return self.client.open('/api/payments' + path, method='GET' if body is None else 'POST', json=body,
                                headers={'Authorization': 'Bearer ' + uid, 'X-Firebase-AppCheck': 'fixture'})

    def connect(self, uid):
        from urllib.parse import parse_qs, urlparse
        response = self.request('/connect', {}, uid).json
        state = parse_qs(urlparse(response['url']).query)['state'][0]
        return self.request('/connect/complete', {'state': state, 'code': 'code_fixture'}, uid)

    def order(self):
        result = self.request('/orders', {'items': [{'sku': 'COFFEE', 'quantity': 2}]})
        self.assertEqual(result.status_code, 201, result.json)
        return result.json['id']

    def event(self, order, account='acct_fixture', signature=True, event_type='checkout.session.completed', age=0):
        event = {'id': 'evt_fixture', 'type': event_type, 'livemode': False, 'account': account, 'data': {'object': {'id': self.session['id']}}}
        raw = json.dumps(event).encode()
        timestamp = str(int(time.time()) - age)
        digest = hmac.new(b'whsec_fixture', timestamp.encode() + b'.' + raw, hashlib.sha256).hexdigest()
        return self.client.post('/api/payments/webhook', data=raw, content_type='application/json',
                                headers={'Stripe-Signature': f't={timestamp},v1={digest if signature else "invalid"}'})

    def test_order_uses_catalog_prices_and_rejects_browser_prices(self):
        order = self.order()
        self.assertEqual(self.request('/orders/' + order, uid='buyer').json['total'], 9000)
        bad = self.request('/orders', {'items': [{'sku': 'COFFEE', 'quantity': 2, 'price': 1}]})
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(self.request('/orders', {'items': [{'sku': 'COFFEE', 'quantity': 21}]}).status_code, 409)

    def test_activation_link_uses_only_the_authenticated_owners_linked_account(self):
        response = self.request('/account/onboarding', {'account': 'acct_intruder'})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json['url'].startswith('https://connect.stripe.com/'))
        call = self.calls[-1]
        self.assertEqual(call[2]['data']['account'], 'acct_fixture')
        self.assertEqual(call[2]['data']['type'], 'account_onboarding')
        self.assertEqual(call[2]['data']['return_url'], 'http://localhost:5001/business/settings#stripe-payments')
        self.assertIn('stripe_onboarding=refresh', call[2]['data']['refresh_url'])
        self.assertEqual(self.request('/account/onboarding', {}, 'another').status_code, 409)
        self.assertEqual(self.client.post('/api/payments/account/onboarding').status_code, 401)

    def test_account_id_is_owner_scoped_and_linking_is_separate_from_charge_readiness(self):
        account = self.request('/account')
        self.assertEqual(account.status_code, 200)
        self.assertEqual(account.json['accountId'], 'acct_fixture')
        self.assertTrue(account.json['connected'])
        self.assertTrue(account.json['ready'])
        self.charges_enabled = False
        pending = self.request('/account').json
        self.assertTrue(pending['connected'])
        self.assertEqual(pending['accountId'], 'acct_fixture')
        self.assertFalse(pending['ready'])
        another = self.request('/account', uid='another').json
        self.assertFalse(another['connected'])
        self.assertIsNone(another['accountId'])
        self.assertEqual(self.client.get('/api/payments/account').status_code, 401)

    def test_connect_is_user_bound_single_use_and_test_only(self):
        from urllib.parse import parse_qs, urlparse
        state = parse_qs(urlparse(self.request('/connect', {}).json['url']).query)['state'][0]
        payload = {'state': state, 'code': 'fixture'}
        self.assertEqual(self.request('/connect/complete', payload, 'another').status_code, 403)
        self.assertEqual(self.request('/connect/complete', payload).status_code, 200)
        self.assertEqual(self.request('/connect/complete', payload).status_code, 403)
        self.app.config['STRIPE_SECRET_KEY'] = 'sk_live_blocked'
        self.assertEqual(self.request('/account').status_code, 503)

    def test_checkout_locks_buyer_and_is_idempotent_on_connected_account(self):
        order = self.order()
        self.assertEqual(self.request('/orders/' + order + '/checkout', {}).status_code, 403)
        first = self.request('/orders/' + order + '/checkout', {}, 'buyer')
        self.assertEqual(first.status_code, 200)
        self.assertEqual(self.request('/orders/' + order + '/checkout', {}, 'buyer').json, first.json)
        self.assertEqual(self.request('/orders/' + order + '/checkout', {}, 'intruder').status_code, 403)
        self.assertEqual(self.request('/orders/' + order, uid='intruder').status_code, 403)
        calls = [call for call in self.calls if call[0] == 'POST' and call[1].endswith('/v1/checkout/sessions')]
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][2]['headers']['Stripe-Account'], 'acct_fixture')
        self.assertEqual(calls[0][2]['data']['line_items[0][price_data][unit_amount]'], 4500)
        self.assertEqual(self.request('/orders/' + order + '/cancel', {}).status_code, 409)

    def test_only_verified_payment_creates_both_histories_once(self):
        order = self.order()
        self.request('/orders/' + order + '/checkout', {}, 'buyer')
        self.assertEqual(self.request('/history/sales').json['orders'], [])
        self.assertEqual(self.event(order, signature=False).status_code, 400)
        self.assertEqual(self.event(order, age=400).status_code, 400)
        self.event(order, account='acct_another')
        self.session['amount_total'] = 1
        self.event(order)
        self.assertEqual(self.request('/history/sales').json['orders'], [])
        self.session['amount_total'] = 9000
        self.session['payment_status'] = 'unpaid'
        self.event(order)
        self.assertEqual(self.request('/history/sales').json['orders'], [])
        self.session['payment_status'] = 'paid'
        self.assertEqual(self.event(order).status_code, 200)
        self.event(order)
        self.event(order, event_type='checkout.session.async_payment_succeeded')
        sales = self.request('/history/sales').json['orders']
        purchases = self.request('/history/purchases', uid='buyer').json['orders']
        self.assertEqual(len(sales), 1)
        self.assertEqual(sales, purchases)
        self.assertEqual(self.request('/history/sales', uid='intruder').json['orders'], [])
        self.assertEqual(self.request('/orders/' + order + '/checkout', {}, 'buyer').status_code, 409)

    def test_cancel_expiration_and_session_expiration(self):
        order = self.order()
        self.assertEqual(self.request('/orders/' + order + '/cancel', {}, 'intruder').status_code, 403)
        self.assertEqual(self.request('/orders/' + order + '/cancel', {}).status_code, 200)
        self.assertEqual(self.request('/orders/' + order + '/checkout', {}, 'buyer').status_code, 409)
        order = self.order()
        self.request('/orders/' + order + '/checkout', {}, 'buyer')
        self.event(order, event_type='checkout.session.expired')
        self.assertEqual(self.request('/orders/' + order, uid='buyer').json['status'], 'expired')

    def test_checkout_rejection_exposes_reference_and_preserves_open_order(self):
        order = self.order()
        path = '/orders/' + order + '/checkout'
        rejected = type('StripeError', (), {
            'ok': False, 'status_code': 400, 'headers': {'Request-Id': 'req_checkoutFixture'},
            'json': lambda self: {'error': {'code': 'parameter_invalid_integer', 'param': 'expires_at',
                                            'message': 'unfiltered Stripe body'}},
        })()
        with patch('payments.requests.request', return_value=rejected), self.assertLogs(self.app.logger, 'WARNING') as logs:
            response = self.request(path, {}, 'buyer')
        self.assertEqual(response.status_code, 502)
        self.assertEqual(response.json['stripeRequestId'], 'req_checkoutFixture')
        self.assertIn('nuevo QR', response.json['error'])
        self.assertIn('req_checkoutFixture', logs.output[0])
        self.assertNotIn('unfiltered Stripe body', logs.output[0])
        self.assertNotIn('unfiltered Stripe body', response.get_data(as_text=True))
        self.assertEqual(self.request('/orders/' + order, uid='buyer').json['status'], 'open')
        self.assertEqual(self.request(path, {}, 'buyer').status_code, 200)

    def test_authentication_and_unconfigured_ui(self):
        self.assertEqual(self.client.get('/api/payments/history/sales').status_code, 401)
        self.app.config['STRIPE_SECRET_KEY'] = ''
        self.assertEqual(self.request('/orders', {'items': []}).status_code, 503)
        for path in ('/personal', '/personal/access', '/business/charge', '/business/history', '/payments/connect/return'):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200)
        self.assertNotIn(b'Simular aprobado', self.client.get('/business/charge').data)
        self.assertNotIn(b'sk_test_fixture', self.client.get('/business/voice-config').data)
        self.assertNotIn(b'whsec_fixture', self.client.get('/personal').data)

    def test_cannot_change_order_status_from_return_url_and_invalid_json_is_rejected(self):
        order = self.order()
        self.client.get('/pay/' + order + '?returned=1&status=paid')
        self.assertEqual(self.request('/orders/' + order, uid='buyer').json['status'], 'open')
        response = self.client.post('/api/payments/orders', json=['invalid'], headers={
            'Authorization': 'Bearer seller', 'X-Firebase-AppCheck': 'fixture'})
        self.assertEqual(response.status_code, 400)


if __name__ == '__main__':
    unittest.main()
