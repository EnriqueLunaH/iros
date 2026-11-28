"""Sandbox seller referrals and buyer Wallet authorizations for IROS accounts."""

import re
import secrets
import sqlite3
import time

from i18n import current_language
from paypal_checkout import PAYPAL_ID, PaymentError, approval_link, request_id


VAULT_ID = re.compile(r'[0-9A-Za-z_-]{1,255}')
LINK_STATE = re.compile(r'[0-9A-Za-z_-]{32}')
SETUP_TOKENS = '/v3/vault/setup-tokens'
PAYMENT_TOKENS = '/v3/vault/payment-tokens'


class PayPalLinks:
    def __init__(self, config, paypal, store):
        self.config, self.paypal, self.store = config, paypal, store

    @property
    def platform(self):
        return self.config['PAYPAL_PARTNER_MERCHANT_ID']

    @property
    def client_id(self):
        return self.config['PAYPAL_CLIENT_ID']

    def require_platform(self):
        if not PAYPAL_ID.fullmatch(self.platform):
            raise PaymentError('Configura PAYPAL_PARTNER_MERCHANT_ID para vincular cuentas de PayPal.', 503)
        return self.platform

    def seller(self, uid):
        with self.store().db() as db:
            row = db.execute('SELECT merchant FROM paypal_sellers WHERE uid=? AND client_id=?',
                             (uid, self.client_id)).fetchone()
        return row['merchant'] if row else None

    def wallet(self, uid):
        with self.store().db() as db:
            row = db.execute('SELECT token FROM paypal_wallets WHERE uid=? AND client_id=?',
                             (uid, self.client_id)).fetchone()
        return row['token'] if row else None

    def save_attempt(self, kind, uid, state, provider_id=''):
        with self.store().db() as db:
            db.execute('DELETE FROM paypal_link_attempts WHERE expires<?', (int(time.time()),))
            db.execute('''INSERT INTO paypal_link_attempts (kind, uid, state, provider_id, client_id, expires)
                          VALUES (?, ?, ?, ?, ?, ?)
                          ON CONFLICT(kind, uid) DO UPDATE SET state=excluded.state,
                          provider_id=excluded.provider_id, client_id=excluded.client_id, expires=excluded.expires''',
                       (kind, uid, state, provider_id, self.client_id, int(time.time()) + 1800))

    def attempt(self, kind, uid, state):
        if not isinstance(state, str) or not LINK_STATE.fullmatch(state):
            raise PaymentError('El enlace de vinculación de PayPal no es válido o expiró.', 409)
        with self.store().db() as db:
            row = db.execute('''SELECT provider_id FROM paypal_link_attempts
                                WHERE kind=? AND uid=? AND state=? AND client_id=? AND expires>=?''',
                             (kind, uid, state, self.client_id, int(time.time()))).fetchone()
        if not row:
            raise PaymentError('El enlace de vinculación de PayPal no es válido o expiró.', 409)
        return row['provider_id']

    def save_link(self, kind, uid, state, value):
        try:
            with self.store().db() as db:
                removed = db.execute('''DELETE FROM paypal_link_attempts
                                        WHERE kind=? AND uid=? AND state=? AND client_id=? AND expires>=?''',
                                     (kind, uid, state, self.client_id, int(time.time())))
                if removed.rowcount != 1:
                    raise PaymentError('El enlace de vinculación de PayPal no es válido o expiró.', 409)
                if kind == 'seller':
                    db.execute('''INSERT INTO paypal_sellers (uid, merchant, client_id) VALUES (?, ?, ?)
                                  ON CONFLICT(uid) DO UPDATE SET merchant=excluded.merchant, client_id=excluded.client_id''',
                               (uid, value, self.client_id))
                else:
                    db.execute('''INSERT INTO paypal_wallets (uid, token, client_id) VALUES (?, ?, ?)
                                  ON CONFLICT(uid) DO UPDATE SET token=excluded.token, client_id=excluded.client_id''',
                               (uid, value, self.client_id))
        except sqlite3.IntegrityError:
            raise PaymentError('Este vínculo de PayPal ya pertenece a otra cuenta de IROS.', 409) from None

    def start_seller(self, uid, origin):
        platform = self.require_platform()
        if self.seller(uid):
            raise PaymentError('Esta cuenta ya tiene PayPal vinculado.', 409)
        state = secrets.token_urlsafe(24)
        referral = self.paypal.request('POST', '/v2/customer/partner-referrals', {
            'tracking_id': state,
            'partner_config_override': {'return_url': f'{origin}/business/settings?paypal_link={state}'},
            'operations': [{'operation': 'API_INTEGRATION', 'api_integration_preference': {
                'rest_api_integration': {'integration_method': 'PAYPAL', 'integration_type': 'THIRD_PARTY',
                                         'third_party_details': {'features': ['PAYMENT']}},
            }}],
            'products': ['EXPRESS_CHECKOUT'],
            'legal_consents': [{'type': 'SHARE_DATA_CONSENT', 'granted': True}],
        })
        url = approval_link(referral, ('action_url',))
        self.save_attempt('seller', uid, state, platform)
        return url

    def seller_status(self, merchant):
        platform = self.require_platform()
        # PayPal verifies onboarding as the platform, using its own OAuth token.
        return self.paypal.request('GET', f'/v1/customer/partners/{platform}/merchant-integrations/{merchant}')

    def seller_ready(self, merchant, details):
        return (details.get('merchant_id') == merchant and details.get('payments_receivable') is True
                and details.get('primary_email_confirmed') is True and any(
                    grant.get('partner_client_id') == self.client_id and any(
                        scope.endswith(('/payments/realtimepayment', '/payments/payment/authcapture'))
                        for scope in grant.get('scopes', []))
                    for integration in details.get('oauth_integrations', [])
                    for grant in integration.get('oauth_third_party', [])
                ))

    def finish_seller(self, uid, state, merchant):
        platform = self.require_platform()
        if (platform != self.attempt('seller', uid, state) or not isinstance(merchant, str)
                or not PAYPAL_ID.fullmatch(merchant) or merchant == platform):
            raise PaymentError('El enlace de vinculación de PayPal no es válido o expiró.', 409)
        details = self.seller_status(merchant)
        if details.get('tracking_id') != state or not self.seller_ready(merchant, details):
            raise PaymentError('PayPal todavía no habilitó al comercio para recibir pagos.', 409)
        self.save_link('seller', uid, state, merchant)
        return merchant

    def start_buyer(self, uid, origin, path):
        platform = self.require_platform()
        if self.wallet(uid):
            raise PaymentError('Esta cuenta ya tiene PayPal vinculado.', 409)
        state = secrets.token_urlsafe(24)
        url = f'{origin}{path}?wallet_link={state}'
        setup = self.paypal.request('POST', SETUP_TOKENS, {'payment_source': {'paypal': {
            'description': 'IROS Sandbox', 'usage_type': 'PLATFORM', 'customer_type': 'CONSUMER', 'usage_pattern': 'IMMEDIATE',
            'experience_context': {'brand_name': 'IROS', 'shipping_preference': 'NO_SHIPPING',
                                   'locale': 'en-US' if current_language() == 'en' else 'es-MX',
                                   'return_url': url, 'cancel_url': url + '&cancelled=1'},
        }}}, key=request_id(state, 'wallet-setup'), merchant=platform)
        token = setup.get('id', '')
        if not isinstance(token, str) or not VAULT_ID.fullmatch(token):
            raise PaymentError('PayPal no devolvió una autorización válida.', 502)
        approval = approval_link(setup)
        self.save_attempt('buyer', uid, state, token)
        return approval

    def finish_buyer(self, uid, state):
        platform = self.require_platform()
        setup = self.attempt('buyer', uid, state)
        # PayPal validates that this setup token was approved before exchanging it.
        payment = self.paypal.request('POST', PAYMENT_TOKENS, {
            'payment_source': {'token': {'type': 'SETUP_TOKEN', 'id': setup}},
        }, key=request_id(state, 'wallet-complete'), merchant=platform)
        token = payment.get('id', '')
        if not isinstance(token, str) or not VAULT_ID.fullmatch(token) or 'paypal' not in payment.get('payment_source', {}):
            raise PaymentError('PayPal no devolvió una autorización válida.', 502)
        self.save_link('buyer', uid, state, token)
