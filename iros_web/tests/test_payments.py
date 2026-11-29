"""Exercise code-based orders with the PayPal and Firebase HTTP boundaries substituted."""

import json
import tempfile
import time
import unittest
import requests
from base64 import urlsafe_b64decode
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

from app import create_app
from payments import PaymentStore, SALES_TIME_ZONE
from paypal_checkout import ORDER_API, SANDBOX_API


MERCHANT = 'DEMOABCXYZ123'
PAYPAL_ORDER = 'PPLORD12345678900'
CAPTURE = 'CAPTURE1234567890'
PLATFORM = 'PLATFORM12345'
WALLET = 'VAULT-test_wallet'
CMID = 'a' * 32
REFERRAL = 'https://api-m.sandbox.paypal.com/bizsignup/partner/entry?referralToken=demo'
ORDER_APPROVAL = f'https://www.sandbox.paypal.com/checkoutnow?token={PAYPAL_ORDER}'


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
            'PAYPAL_PARTNER_MERCHANT_ID': PLATFORM, 'PAYPAL_PARTNER_BN_CODE': 'IROS_DEMO',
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
        self.order_status = 'APPROVED'
        self.signature_valid = True
        self.seller_tracking = None
        self.seller_ready = True
        self.app.extensions['payment_store'] = PaymentStore(self.app.config['PAYMENT_DB'])
        with self.app.extensions['payment_store'].db() as db:
            db.execute("INSERT INTO paypal_sellers VALUES ('seller', ?, 'fixture-client')", (MERCHANT,))
            db.execute("INSERT INTO paypal_wallets VALUES ('buyer', ?, 'fixture-client')", (WALLET,))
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
        if path == '/v2/customer/partner-referrals':
            self.seller_tracking = options['json']['tracking_id']
            return Reply({'links': [{'href': REFERRAL, 'method': 'GET', 'rel': 'action_url'}]}, 201)
        if path.startswith(f'/v1/customer/partners/{PLATFORM}/merchant-integrations/'):
            self.assertNotIn('PayPal-Auth-Assertion', options['headers'])
            return Reply({
                'merchant_id': path.rsplit('/', 1)[-1], 'tracking_id': self.seller_tracking,
                'payments_receivable': self.seller_ready, 'primary_email_confirmed': True,
                'oauth_integrations': [{'oauth_third_party': [{
                    'partner_client_id': 'fixture-client',
                    'scopes': ['https://uri.paypal.com/services/payments/payment/authcapture'],
                }]}],
            })
        if path == ORDER_API:
            if self.create_error:
                return Reply({}, 422, {'PayPal-Debug-Id': 'fixture-reference'})
            self.remote = {'id': PAYPAL_ORDER, 'intent': 'CAPTURE', 'status': self.order_status,
                           'purchase_units': options['json']['purchase_units']}
            if 'vault_id' not in options['json']['payment_source']['paypal']:
                self.remote['status'] = 'PAYER_ACTION_REQUIRED'
                self.remote['links'] = [{'href': ORDER_APPROVAL, 'method': 'GET', 'rel': 'payer-action'}]
            return Reply(self.remote, 201)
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

    def order(self, *, seller='seller', buyer='buyer'):
        result = self.request('/orders', {'items': [{'sku': 'COFFEE', 'quantity': 2}]}, seller)
        self.assertEqual(result.status_code, 201, result.json)
        self.assertNotIn('url', result.json)
        order_id = result.json['id']
        self.assertEqual(self.request('/orders/redeem-code', {'code': result.json['code']}, buyer).json, {'id': order_id})
        return '/orders/' + order_id

    def legacy_checkout(self):
        path = self.order()
        with self.app.extensions['payment_store'].db() as db:
            db.execute("UPDATE orders SET status='checkout', checkout_wallet=?, checkout_cmid=? WHERE id=?",
                       (WALLET, CMID, path.split('/')[-1]))
        return path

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
        self.assertEqual(self.request('/account').json, {'merchantId': MERCHANT, 'ready': True, 'canLink': False})
        self.assertEqual(self.request('/account', uid='stranger').json, {'merchantId': None, 'ready': False, 'canLink': True})
        self.assertEqual(self.request('/orders', payload, 'stranger').status_code, 403)
        self.assertEqual(self.request('/orders', {'items': [{'sku': 'COFFEE', 'quantity': 2, 'price': 1}]}).status_code, 400)
        self.assertEqual(self.request('/orders', {'items': [{'sku': 'COFFEE', 'quantity': 21}]}).status_code, 409)
        self.assertEqual(self.request(self.order(), uid='buyer').json['total'], 9000)
        self.assertEqual(self.calls_to(ORDER_API), [])

    def test_code_claim_preserves_leading_zeros_and_reuses_sandbox_checkout(self):
        with patch('payments.secrets.randbelow', return_value=72):
            order = self.request('/orders', {'items': [{'sku': 'COFFEE', 'quantity': 2}]}).json
        self.assertEqual(order['code'], '00072')
        claim = '/orders/redeem-code'
        body = {'code': order['code']}
        self.assertEqual(self.client.post('/api/payments' + claim, json=body).status_code, 401)
        self.assertEqual(self.request(claim, {'code': 72}, 'unlinked').status_code, 400)
        self.assertEqual(self.request(claim, body, 'seller').status_code, 404)
        page = '/pay/' + order['id']
        path = '/orders/' + order['id']
        self.assertEqual(self.client.get(page).status_code, 404)
        self.assertEqual(self.request(path, uid='unlinked').status_code, 403)
        self.assertEqual(self.request(path + '/checkout', {}, 'unlinked').status_code, 403)
        for _ in range(2):
            self.assertEqual(self.request(claim, body, 'unlinked').json, {'id': order['id']})
        self.assertEqual(self.request(claim, body, 'other').status_code, 404)
        self.assertEqual(self.client.get(page).status_code, 200)
        self.assertEqual(self.request(path + '/checkout', {}, 'other').status_code, 403)
        self.assertEqual(self.request(path, uid='unlinked').json['total'], 9000)
        self.assertFalse(self.calls_to(ORDER_API))
        self.assertEqual(self.request(path + '/checkout', {}, 'unlinked').json['url'], ORDER_APPROVAL)
        self.remote['status'] = 'APPROVED'
        self.assertEqual(self.request(path + '/checkout', {'paypalOrder': PAYPAL_ORDER}, 'unlinked').json['status'], 'ready_to_confirm')
        self.assertEqual(self.request(path + '/capture', {}, 'unlinked').json['status'], 'paid')
        self.assertEqual(self.request(path).json['status'], 'paid')

    def test_code_collision_expiry_and_attempt_limit_block_unclaimed_orders(self):
        payload = {'items': [{'sku': 'COFFEE', 'quantity': 2}]}
        with patch('payments.secrets.randbelow', side_effect=[1, 1, 2]):
            first = self.request('/orders', payload).json
            second = self.request('/orders', payload).json
        self.assertEqual((first['code'], second['code']), ('00001', '00002'))
        first_path = '/orders/' + first['id']
        self.assertEqual(first['codeExpiresAt'] - self.request(first_path).json['created'], 300)
        self.assertEqual(self.request(f"/orders/{second['id']}/cancel", {}).status_code, 200)
        with self.app.extensions['payment_store'].db() as db:
            db.execute('UPDATE order_codes SET expires=? WHERE order_id=?', (int(time.time()), first['id']))
        claim = '/orders/redeem-code'
        for code in (first['code'], second['code'], '00003', '00004', '00005'):
            self.assertEqual(self.request(claim, {'code': code}, 'unlinked').status_code, 404)
        self.assertEqual(self.request(claim, {'code': '00006'}, 'unlinked').status_code, 429)
        self.assertEqual(self.request(first_path).json['status'], 'open')
        self.assertEqual(self.request(first_path + '/checkout', {}, 'unlinked').status_code, 403)

    def test_account_links_are_verified_and_belong_to_the_initiating_uid(self):
        seller_id = 'SELLERSECOND123'
        self.assertEqual(self.request('/account/link', {}, 'second-seller').json, {'url': REFERRAL})
        seller_state = self.seller_tracking
        callback = {'state': seller_state, 'merchantId': seller_id}
        self.assertEqual(self.request('/account/complete', callback, 'intruder').status_code, 409)
        self.seller_ready = False
        self.assertEqual(self.request('/account/complete', callback, 'second-seller').status_code, 409)
        self.seller_ready = True
        self.assertEqual(self.request('/account/complete', callback, 'second-seller').json['merchantId'], seller_id)
        self.assertEqual(self.request('/account/complete', callback, 'second-seller').status_code, 409)

    def test_existing_checkout_can_resume_with_its_persisted_payment_source(self):
        path = self.legacy_checkout()
        self.assertEqual(self.request(path + '/checkout', {}, 'seller').status_code, 403)
        self.assertEqual(self.request(path, uid='buyer').json['status'], 'checkout')
        attempt = self.request(path + '/checkout', {'clientMetadataId': CMID, 'total': 1, 'vault_id': 'other'}, 'buyer')
        self.assertEqual(attempt.json['status'], 'paid')
        self.assertNotIn('url', attempt.json)
        self.assertEqual(self.request(path + '/checkout', {}, 'buyer').json, attempt.json)
        self.assertEqual(self.request(path + '/checkout', {}, 'other').status_code, 403)
        self.assertEqual(self.request(path, uid='other').status_code, 403)
        (request,) = self.calls_to(ORDER_API)
        self.assertIn('PayPal-Auth-Assertion', request['headers'])
        self.assertEqual(request['headers']['PayPal-Partner-Attribution-Id'], 'IROS_DEMO')
        self.assertEqual(request['headers']['PayPal-Client-Metadata-Id'], CMID)
        purchase = request['json']['purchase_units'][0]
        self.assertEqual(purchase['amount']['value'], '90.00')
        self.assertEqual(purchase['amount']['currency_code'], 'MXN')
        self.assertEqual(purchase['payee']['merchant_id'], MERCHANT)
        self.assertEqual(request['json']['payment_source'], {'paypal': {'vault_id': WALLET}})
        (capture,) = self.calls_to(f'{ORDER_API}/{PAYPAL_ORDER}/capture')
        self.assertNotEqual(capture['headers']['PayPal-Request-Id'], request['headers']['PayPal-Request-Id'])
        self.assertEqual(capture['headers']['PayPal-Client-Metadata-Id'], CMID)
        for role, user in [('sales', 'seller'), ('purchases', 'buyer')]:
            orders = self.request(f'/history/{role}', uid=user).json['orders']
            self.assertEqual([entry['id'] for entry in orders], [path.rsplit('/', 1)[-1]])
        self.assertEqual(self.request('/history/purchases', uid='other').json['orders'], [])

    def test_code_checkout_resumes_approval_and_captures_only_the_verified_order(self):
        path = self.order(buyer='unlinked')
        checkout, capture = path + '/checkout', path + '/capture'
        self.assertFalse(self.request(path).json['canPay'])
        self.assertTrue(self.request(path, uid='unlinked').json['canPay'])
        self.create_error = True
        self.assertEqual(self.request(checkout, {}, 'unlinked').status_code, 502)
        with self.app.extensions['payment_store'].db() as db:
            db.execute("INSERT INTO paypal_wallets VALUES ('unlinked', 'recently-linked-wallet', 'fixture-client')")
        self.create_error = False

        result = self.request(checkout, {}, 'unlinked').json
        self.assertEqual(result['status'], 'awaiting_approval')
        self.assertEqual(result['url'], ORDER_APPROVAL)
        self.assertEqual(self.request(checkout, {}, 'unlinked').json, result)
        first, retry = self.calls_to(ORDER_API)
        self.assertEqual(first['headers']['PayPal-Request-Id'], retry['headers']['PayPal-Request-Id'])
        self.assertEqual(first['json'], retry['json'])
        order_id = result['id']
        self.assertEqual(retry['json']['payment_source']['paypal'], {'experience_context': {
            'shipping_preference': 'NO_SHIPPING', 'user_action': 'CONTINUE',
            'return_url': f'https://iros.example:8443/pay/{order_id}?paypal_checkout=1',
            'cancel_url': f'https://iros.example:8443/pay/{order_id}?paypal_cancelled=1',
        }})
        self.assertEqual(retry['json']['purchase_units'][0]['payee']['merchant_id'], MERCHANT)
        self.assertEqual(self.request(capture, {'paypalOrder': PAYPAL_ORDER}, 'other').status_code, 403)
        self.assertEqual(self.request(capture, {'paypalOrder': 'OTHER'}, 'unlinked').status_code, 409)
        self.assertEqual(self.request(capture, {'paypalOrder': PAYPAL_ORDER}, 'unlinked').status_code, 409)
        self.assertFalse(self.calls_to(f'{ORDER_API}/{PAYPAL_ORDER}/capture'))

        self.remote['status'] = 'APPROVED'
        self.assertEqual(self.request(checkout, {'paypalOrder': 'OTHER'}, 'unlinked').status_code, 409)
        self.assertEqual(self.event('CHECKOUT.ORDER.APPROVED').status_code, 200)
        self.assertEqual(self.request(checkout, {'paypalOrder': PAYPAL_ORDER}, 'unlinked').json['status'], 'ready_to_confirm')
        self.assertEqual(self.event('CHECKOUT.ORDER.APPROVED').status_code, 200)
        self.assertFalse(self.calls_to(f'{ORDER_API}/{PAYPAL_ORDER}/capture'))
        self.assertEqual(self.request('/history/sales').json['orders'], [])
        self.assertEqual(self.request(capture, {}, 'unlinked').json['status'], 'paid')
        self.assertEqual(self.request(capture, {'paypalOrder': PAYPAL_ORDER}, 'unlinked').json['status'], 'paid')
        self.assertEqual(len(self.calls_to(f'{ORDER_API}/{PAYPAL_ORDER}/capture')), 1)
        self.assertEqual(self.request('/history/purchases', uid='unlinked').json['orders'][0]['id'], order_id)

    def test_provider_requiring_more_verification_does_not_redirect_or_capture(self):
        path = self.legacy_checkout()
        self.order_status = 'PAYER_ACTION_REQUIRED'
        response = self.request(path + '/checkout', {'clientMetadataId': CMID}, 'buyer')
        self.assertEqual(response.json['status'], 'verification_required')
        self.assertNotIn('url', response.json)
        self.assertEqual(self.calls_to(f'{ORDER_API}/{PAYPAL_ORDER}/capture'), [])

    def test_code_checkout_pays_the_linked_seller(self):
        merchant = 'SELLERSECOND123'
        self.request('/account/link', {}, 'second-seller')
        completed = self.request('/account/complete', {'state': self.seller_tracking, 'merchantId': merchant}, 'second-seller')
        self.assertEqual(completed.status_code, 200)
        path = self.order(seller='second-seller')
        self.assertEqual(self.request(path + '/checkout', {}, 'buyer').json['url'], ORDER_APPROVAL)
        (call,) = self.calls_to(ORDER_API)
        claims = call['headers']['PayPal-Auth-Assertion'].split('.')[1]
        claims = json.loads(urlsafe_b64decode(claims + '=' * (-len(claims) % 4)))
        self.assertEqual(claims['payer_id'], merchant)
        self.assertNotIn('vault_id', call['json']['payment_source']['paypal'])
        self.remote['status'] = 'APPROVED'
        self.request(path + '/checkout', {'paypalOrder': PAYPAL_ORDER}, 'buyer')
        self.assertEqual(self.request(path + '/capture', {}, 'buyer').json['status'], 'paid')
        self.assertEqual(self.request('/history/sales').json['orders'], [])
        self.assertEqual(len(self.request('/history/sales', uid='second-seller').json['orders']), 1)

    def test_remote_merchant_currency_reference_and_amount_must_match(self):
        path = self.order()
        self.order_status = 'CREATED'
        self.request(path + '/checkout', {}, 'buyer')
        self.remote['status'] = 'APPROVED'
        self.assertEqual(self.request(path + '/checkout', {'paypalOrder': PAYPAL_ORDER}, 'buyer').json['status'], 'ready_to_confirm')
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
        self.capture_result = 'PENDING'
        self.request(path + '/checkout', {}, 'buyer')
        self.remote['status'] = 'APPROVED'
        self.request(path + '/checkout', {'paypalOrder': PAYPAL_ORDER}, 'buyer')
        self.assertEqual(self.request(path + '/capture', {}, 'buyer').json['status'], 'processing')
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
        self.assertTrue(self.request('/history/sales').json['inventoryPending'])
        with patch('payments.apply_sale', side_effect=[requests.Timeout(), None]) as apply:
            self.assertEqual(self.request('/inventory/sync', {}, 'buyer').status_code, 200)
            apply.assert_not_called()
            self.assertEqual(self.request('/inventory/sync', {}).status_code, 503)
            self.assertTrue(self.request('/history/sales').json['inventoryPending'])
            self.assertEqual(self.request('/inventory/sync', {}).status_code, 200)
            self.assertNotIn('inventoryPending', self.request('/history/sales').json)
            self.assertEqual(self.request('/inventory/sync', {}).status_code, 200)
            self.assertEqual(apply.call_count, 2)
            _, seller, order_id, items, headers = apply.call_args.args
            self.assertEqual((seller, order_id, items[0]['sku'], items[0]['quantity']),
                             ('seller', path.rsplit('/', 1)[-1], 'COFFEE', 2))
            self.assertEqual(headers['Authorization'], 'Bearer seller')

    def test_signed_approval_can_reconcile_an_interrupted_legacy_checkout(self):
        path = self.legacy_checkout()
        self.order_status = 'CREATED'
        self.request(path + '/checkout', {'clientMetadataId': CMID}, 'buyer')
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
        response = self.request(path + '/checkout', {'clientMetadataId': CMID}, 'buyer')
        self.assertEqual(response.status_code, 502)
        self.assertIn('PayPal could not complete', response.json['error'])
        self.assertEqual(response.json['paymentReference'], 'fixture-reference')
        self.create_error = False
        self.assertEqual(self.request(path + '/checkout', {}, 'buyer').status_code, 200)
        keys = [call['headers']['PayPal-Request-Id'] for call in self.calls_to(ORDER_API)]
        self.assertEqual(len(keys), 2)
        self.assertEqual(keys[0], keys[1])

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
        self.assertEqual(self.request('/account').json, {'merchantId': None, 'ready': False, 'canLink': False})
        self.assertEqual(self.request('/orders', {'items': []}).status_code, 503)

    def test_assistant_sales_are_confirmed_owner_scoped_and_use_mexico_city_dates(self):
        now = datetime(2026, 11, 28, 1, 0, tzinfo=SALES_TIME_ZONE)
        rows = [
            ('ours-today', 'seller', 'paid', 4500, now - timedelta(minutes=20)),
            ('ours-yesterday', 'seller', 'paid', 3500, now - timedelta(hours=2)),
            ('ours-earlier', 'seller', 'paid', 1200, now - timedelta(days=10)),
            ('our-first-day', 'seller', 'paid', 2000, now.replace(month=1, day=1, hour=0)),
            ('previous-year', 'seller', 'paid', 6700, now.replace(month=1, day=1, hour=0) - timedelta(seconds=1)),
            ('future', 'seller', 'paid', 9900, now + timedelta(minutes=1)),
            ('unconfirmed', 'seller', 'awaiting_approval', 9000, now - timedelta(minutes=10)),
            ('other', 'other-seller', 'paid', 11000, now - timedelta(minutes=1)),
        ]
        with self.app.extensions['payment_store'].db() as db:
            db.executemany('''INSERT INTO orders(id, seller, merchant, buyer, status, items, total, created, paid)
                              VALUES (?,?, 'test-merchant', 'test-buyer', ?, ?, ?, 0, ?)''', [
                (order, seller, status, json.dumps([{'name': 'Café', 'quantity': 1}]), total, int(at.timestamp()))
                for order, seller, status, total, at in rows
            ])
        route = '/sales-insights?period='
        with patch('payments.time.time', return_value=now.timestamp()):
            for period, count, total in [('today', 1, 4500), ('yesterday', 1, 3500), ('week', 2, 8000),
                                         ('month', 3, 9200), ('last7', 2, 8000), ('last30', 3, 9200)]:
                result = self.request(route + period).json
                self.assertEqual((result['count'], result['totalCents']), (count, total))
            latest = self.request(route + 'latest').json
            self.assertEqual(latest['latest'], {'paidAt': '2026-11-28T00:40:00-06:00', 'totalCents': 4500,
                                                'totalMXN': '45.00', 'items': [{'name': 'Café', 'quantity': 1}]})
            self.assertNotIn('test-buyer', json.dumps(latest))
            year = self.request(route + 'year').json
            self.assertEqual((year['count'], year['totalCents']), (4, 11200))
            self.assertEqual(year['report']['from'], '2026-01-01')
            self.assertEqual(year['report']['through'], '2026-11-28')
            self.assertEqual(year['report']['bucketKind'], 'month')
            self.assertEqual(year['report']['series'][0], {'key': '2026-01-01', 'totalCents': 2000, 'orders': 1})
            self.assertEqual(year['report']['ticketCents'], 2800)
            self.assertNotIn('test-buyer', json.dumps(year))
            self.assertEqual(self.request(route + 'today', uid='unlinked').json['totalCents'], 0)
            self.assertEqual(self.request(route + 'today&seller=other-seller').status_code, 400)
            self.assertEqual(self.request(route + 'forever').status_code, 400)
            self.assertEqual(self.client.get('/api/payments' + route + 'today').status_code, 401)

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

    def test_purchase_summary_is_buyer_scoped_and_includes_orders_beyond_the_history_limit(self):
        self.order()
        now = datetime(2026, 11, 21, 10, 30, tzinfo=SALES_TIME_ZONE)
        with self.app.extensions['payment_store'].db() as db:
            purchases = [('other-shop', 'buyer', 'paid', 150, now)] * 105
            purchases.extend([
                ('seller', 'buyer', 'paid', 825, now - timedelta(days=2)),
                ('seller', 'another-buyer', 'paid', 90000, now),
                ('seller', 'buyer', 'cancelled', 90000, now),
                ('buyer', 'another-buyer', 'paid', 90000, now),
            ])
            db.executemany(
                """INSERT INTO orders(id, seller, merchant, buyer, status, items, total, created, paid)
                   VALUES (lower(hex(randomblob(16))), ?, 'DEMOABCXYZ123', ?, ?, '[]', ?, 0, ?)""",
                [(seller, buyer, status, total, int(paid.timestamp())) for seller, buyer, status, total, paid in purchases],
            )

        with patch('payments.time.time', return_value=now.timestamp()):
            response = self.request('/history/purchases', uid='buyer')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json['orders']), 100)
        periods = response.json['summary']['periods']
        self.assertEqual(periods['today'][-1], {'key': 10, 'total': 15750, 'orders': 105, 'largest': 150})
        self.assertEqual(sum(day['total'] for day in periods['week']), 16575)
        self.assertEqual(max(day.get('largest', 0) for day in periods['week']), 825)

    def test_personal_routes_select_their_panel_behind_the_sign_in_gate(self):
        sections = {
            '/personal': 'personal-purchase-count',
            '/personal/pay': 'order-code-form',
            '/personal/purchases': 'purchase-history',
            '/personal/settings': 'personal-theme',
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
