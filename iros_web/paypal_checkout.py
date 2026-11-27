"""Server-side PayPal Orders v2 client for the sandbox."""

import json
import re
import time
from base64 import urlsafe_b64encode
from threading import Lock
from urllib.parse import urlsplit
from uuid import NAMESPACE_URL, uuid5

import requests


SANDBOX_API = 'https://api-m.sandbox.paypal.com'
ORDER_API = '/v2/checkout/orders'
PAYPAL_ID = re.compile(r'[A-Z0-9]{1,36}')


class PaymentError(Exception):
    def __init__(self, message, status=400, reference=None):
        super().__init__(message)
        self.message, self.status, self.reference = message, status, reference


def request_id(order_id, operation):
    return str(uuid5(NAMESPACE_URL, f'iros-payments:{order_id}:{operation}'))


def approval_link(order, relations=('payer-action', 'approve')):
    for link in order.get('links', []):
        if link.get('rel') not in relations or link.get('method') != 'GET':
            continue
        url = link.get('href', '')
        try:
            parsed = urlsplit(url)
        except (TypeError, ValueError, AttributeError):
            continue
        hosts = ('www.sandbox.paypal.com', 'sandbox.paypal.com')
        referral = link.get('rel') == 'action_url' and parsed.netloc == 'api-m.sandbox.paypal.com' and parsed.path.startswith('/bizsignup/')
        if parsed.scheme == 'https' and (parsed.netloc in hosts or referral):
            return url
    raise PaymentError('PayPal no devolvió un enlace de aprobación válido.', 502)


class PayPalCheckout:
    def __init__(self, app):
        self.app = app
        self.lock = Lock()
        self.token = None
        self.expires = 0

    def _request(self, method, path, **options):
        try:
            response = requests.request(method, SANDBOX_API + path, timeout=(3, 8),
                                        allow_redirects=False, **options)
        except requests.RequestException as error:
            self.app.logger.warning('PayPal transport failed for %s: %s', method, type(error).__name__)
            raise PaymentError('No fue posible conectar con PayPal. Intenta nuevamente.', 502) from None
        try:
            result = response.json()
        except ValueError:
            result = None
        if not 200 <= response.status_code < 300 or not isinstance(result, dict):
            reference = response.headers.get('PayPal-Debug-Id', '')
            reference = reference if re.fullmatch(r'[A-Za-z0-9_-]{1,64}', reference) else None
            self.app.logger.warning('PayPal request failed: status=%s reference=%s', response.status_code, reference)
            if response.status_code == 403 and path == '/v3/vault/setup-tokens' and isinstance(result, dict):
                details = result.get('details')
                if isinstance(details, list) and any(isinstance(detail, dict)
                        and detail.get('issue') == 'NOT_ENABLED_TO_VAULT_PAYMENT_SOURCE' for detail in details):
                    raise PaymentError('PayPal Sandbox aún no habilitó Wallet Vault para IROS.', 503, reference)
            raise PaymentError('PayPal no pudo completar la operación. Intenta nuevamente.', 502, reference)
        return result

    def _access_token(self):
        with self.lock:
            if self.token and time.monotonic() < self.expires:
                return self.token
            result = self._request('POST', '/v1/oauth2/token',
                                   auth=(self.app.config['PAYPAL_CLIENT_ID'], self.app.config['PAYPAL_CLIENT_SECRET']),
                                   data={'grant_type': 'client_credentials'})
            token, duration = result.get('access_token'), result.get('expires_in')
            if not isinstance(token, str) or not token or type(duration) is not int or duration <= 0:
                raise PaymentError('PayPal no pudo completar la operación. Intenta nuevamente.', 502)
            self.token, self.expires = token, time.monotonic() + max(0, duration - 30)
            return self.token

    def request(self, method, path, payload=None, *, key=None, raw=None, merchant=None, metadata=None):
        headers = {'Authorization': 'Bearer ' + self._access_token(), 'Accept': 'application/json'}
        if self.app.config.get('PAYPAL_PARTNER_BN_CODE'):
            headers['PayPal-Partner-Attribution-Id'] = self.app.config['PAYPAL_PARTNER_BN_CODE']
        if merchant:
            def encode(value):
                return urlsafe_b64encode(json.dumps(value, separators=(',', ':')).encode()).decode().rstrip('=')
            claims = {'iss': self.app.config['PAYPAL_CLIENT_ID'], 'payer_id': merchant}
            headers['PayPal-Auth-Assertion'] = f"{encode({'alg': 'none'})}.{encode(claims)}."
        if metadata:
            headers['PayPal-Client-Metadata-Id'] = metadata
        if key:
            headers.update({'PayPal-Request-Id': key, 'Prefer': 'return=representation'})
        if raw is not None:
            headers['Content-Type'] = 'application/json'
            return self._request(method, path, headers=headers, data=raw)
        return self._request(method, path, headers=headers, json=payload)

    def verify_webhook(self, headers, raw, webhook_id):
        verification = {key: headers.get('PayPal-' + name) for key, name in (
            ('auth_algo', 'Auth-Algo'), ('cert_url', 'Cert-Url'), ('transmission_id', 'Transmission-Id'),
            ('transmission_sig', 'Transmission-Sig'), ('transmission_time', 'Transmission-Time'),
        )}
        if not all(verification.values()):
            return False
        verification['webhook_id'] = webhook_id
        # Forward the exact event bytes for PayPal's signature verification.
        payload = json.dumps(verification).encode()[:-1] + b',"webhook_event":' + raw + b'}'
        result = self.request('POST', '/v1/notifications/verify-webhook-signature', raw=payload)
        return result.get('verification_status') == 'SUCCESS'
