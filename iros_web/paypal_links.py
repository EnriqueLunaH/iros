"""Sandbox seller referrals for IROS accounts."""

import re
import secrets
import sqlite3
import time

from paypal_checkout import PAYPAL_ID, PaymentError, approval_link


LINK_STATE = re.compile(r'[0-9A-Za-z_-]{32}')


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
                db.execute('''INSERT INTO paypal_sellers (uid, merchant, client_id) VALUES (?, ?, ?)
                              ON CONFLICT(uid) DO UPDATE SET merchant=excluded.merchant, client_id=excluded.client_id''',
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
