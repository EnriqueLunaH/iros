"""Test-mode Connect direct charges. Never trust browser prices or return URLs."""
import hashlib
import hmac
import json
import logging
import re
import secrets
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlencode, urlparse

import requests
from flask import abort, jsonify, redirect, render_template, request
from voice_catalog import read_catalog
from voice_relay import TokenVerifier


class PaymentError(Exception):
    def __init__(self, message, status=400, stripe_request_id=None):
        self.message, self.status = message, status
        self.stripe_request_id = stripe_request_id


class PaymentStore:
    def __init__(self, path):
        self.path = str(path)
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        with self.db() as db:
            db.executescript('''
                CREATE TABLE IF NOT EXISTS accounts (uid TEXT PRIMARY KEY, account TEXT UNIQUE NOT NULL);
                CREATE TABLE IF NOT EXISTS oauth (state TEXT PRIMARY KEY, uid TEXT, expires INTEGER);
                CREATE TABLE IF NOT EXISTS orders (
                  id TEXT PRIMARY KEY, seller TEXT NOT NULL, account TEXT NOT NULL,
                  buyer TEXT, status TEXT NOT NULL, items TEXT NOT NULL, total INTEGER NOT NULL,
                  created INTEGER NOT NULL, paid INTEGER, session TEXT UNIQUE, checkout_url TEXT);
                CREATE INDEX IF NOT EXISTS sales ON orders(seller, status, created);
                CREATE INDEX IF NOT EXISTS purchases ON orders(buyer, status, created);
            ''')

    @contextmanager
    def db(self):
        db = sqlite3.connect(self.path, timeout=15)
        db.row_factory = sqlite3.Row
        try:
            with db:
                yield db
        finally:
            db.close()

    def order(self, order_id):
        with self.db() as db:
            row = db.execute('SELECT * FROM orders WHERE id=?', (order_id,)).fetchone()
        if not row:
            raise PaymentError('No encontramos esta orden.', 404)
        return dict(row)


def view_order(order):
    status = order['status']
    if status == 'open' and order['created'] + 1800 < time.time():
        status = 'expired'
    return dict(id=order['id'], status=status, items=json.loads(order['items']),
                total=order['total'], currency='mxn', created=order['created'], paid=order['paid'])


def register_payments(app):
    class RedactOAuth(logging.Filter):
        def filter(self, record):
            message = record.getMessage()
            if '/payments/connect/return?' in message:
                record.msg = re.sub(r'(/payments/connect/return)\?[^ ]+', r'\1?[redacted]', message)
                record.args = ()
            return True
    logger = logging.getLogger('werkzeug')
    if not any(type(f).__name__ == 'RedactOAuth' for f in logger.filters):
        logger.addFilter(RedactOAuth())
    # Lazy initialization avoids creating a payment DB during unrelated tests.
    def store():
        if 'payment_store' not in app.extensions:
            app.extensions['payment_store'] = PaymentStore(app.config.get('PAYMENT_DB') or Path(app.instance_path) / 'payments.sqlite3')
        return app.extensions['payment_store']

    verifier = TokenVerifier(app.config)

    def identity():
        try:
            token = request.headers.get('Authorization', '')
            if not token.startswith('Bearer '):
                raise ValueError()
            uid, _ = verifier.verify(token[7:], request.headers.get('X-Firebase-AppCheck', ''))
            return uid
        except Exception:
            raise PaymentError('Inicia sesión para continuar.', 401) from None

    def body():
        payload = request.get_json(silent=True)
        if not isinstance(payload, dict):
            raise PaymentError('Solicitud inválida.')
        return payload

    def configured():
        if not all(app.config.get(k) for k in ('STRIPE_SECRET_KEY', 'STRIPE_CONNECT_CLIENT_ID', 'STRIPE_WEBHOOK_SECRET', 'PAYMENT_PUBLIC_URL')):
            raise PaymentError('Falta configurar Stripe Connect en modo de prueba en el servidor.', 503)
        if not app.config['STRIPE_SECRET_KEY'].startswith('sk_test_'):
            raise PaymentError('Esta primera integración solo admite claves de prueba de Stripe.', 503)
        origin = app.config['PAYMENT_PUBLIC_URL'].rstrip('/')
        parsed = urlparse(origin)
        if parsed.path not in ('', '/') or parsed.query or parsed.fragment or (parsed.scheme != 'https' and parsed.hostname not in ('localhost', '127.0.0.1')):
            raise PaymentError('Configura PAYMENT_PUBLIC_URL con un origen HTTPS válido.', 503)
        return origin

    def stripe_api(method, path, data=None, account=None, key=None):
        configured()
        headers = {'Authorization': 'Bearer ' + app.config['STRIPE_SECRET_KEY']}
        if account:
            headers['Stripe-Account'] = account
        if key:
            headers['Idempotency-Key'] = key
        try:
            host = 'https://connect.stripe.com' if path == '/oauth/token' else 'https://api.stripe.com'
            if path == '/oauth/token':
                data = {**(data or {}), 'client_secret': app.config['STRIPE_SECRET_KEY']}
            response = requests.request(method, host + path, data=data, headers=headers, timeout=(5, 25))
            if not response.ok:
                request_id = response.headers.get('Request-Id', '')
                if not re.fullmatch(r'req_[a-zA-Z0-9]{1,64}', request_id):
                    request_id = None
                try:
                    details = response.json().get('error', {})
                except (ValueError, AttributeError):
                    details = {}
                if not isinstance(details, dict):
                    details = {}
                code = details.get('code')
                if not isinstance(code, str) or not re.fullmatch(r'[a-z][a-z0-9_]{0,63}', code):
                    code = None
                app.logger.warning('Stripe rejected %s: status=%s code=%s request_id=%s',
                                   request.endpoint, response.status_code, code, request_id)
                message = 'Stripe no pudo completar la operación. Revisa la cuenta conectada e intenta nuevamente.'
                if path == '/v1/checkout/sessions':
                    message = 'Stripe no pudo abrir la página de pago. Intenta nuevamente.'
                    if code in ('account_invalid', 'capability_not_active') or response.status_code in (401, 403):
                        message = 'Stripe no permitió abrir el pago. Pide al negocio que revise su cuenta conectada de prueba.'
                    elif details.get('param') == 'expires_at':
                        message = 'Stripe no pudo usar el vencimiento de esta orden. Pide al negocio que genere un nuevo QR.'
                raise PaymentError(message, 502, request_id)
            return response.json()
        except requests.RequestException as error:
            app.logger.warning('Stripe request failed for %s: %s', request.endpoint, type(error).__name__)
            raise PaymentError('No fue posible conectar con Stripe. Intenta nuevamente.', 502) from None

    def account_for(uid):
        with store().db() as db:
            row = db.execute('SELECT account FROM accounts WHERE uid=?', (uid,)).fetchone()
        if not row:
            raise PaymentError('Primero conecta tu cuenta de Stripe.', 409)
        return row['account']

    @app.errorhandler(PaymentError)
    def payment_error(error):
        payload = {'error': error.message}
        if error.stripe_request_id:
            payload['stripeRequestId'] = error.stripe_request_id
        return jsonify(payload), error.status

    @app.after_request
    def payment_headers(response):
        if request.path.startswith(('/api/payments', '/pay/', '/personal', '/payments/')):
            response.headers['Cache-Control'] = 'no-store'
            response.headers['Referrer-Policy'] = 'no-referrer'
        return response

    @app.get('/api/payments/account')
    def payment_account():
        uid = identity()
        configured()
        try:
            account_id = account_for(uid)
            account = stripe_api('GET', '/v1/accounts/' + account_id)
        except PaymentError as error:
            if error.status == 409:
                return dict(connected=False, accountId=None, ready=False, testMode=True)
            raise
        return dict(connected=True, accountId=account_id,
                    ready=bool(account.get('charges_enabled')), testMode=True)

    @app.post('/api/payments/account/onboarding')
    def payment_account_onboarding():
        uid, origin = identity(), configured()
        account_id = account_for(uid)
        link = stripe_api('POST', '/v1/account_links', {
            'account': account_id, 'type': 'account_onboarding',
            'return_url': origin + '/business/settings#stripe-payments',
            'refresh_url': origin + '/business/settings?stripe_onboarding=refresh#stripe-payments',
        })
        url = link.get('url', '')
        if not url.startswith('https://connect.stripe.com/'):
            raise PaymentError('Stripe no devolvió un enlace de activación válido.', 502)
        return dict(url=url)

    @app.post('/api/payments/connect')
    def payment_connect():
        uid, origin = identity(), configured()
        state = secrets.token_urlsafe(32)
        with store().db() as db:
            db.execute('DELETE FROM oauth WHERE expires < ?', (int(time.time()),))
            db.execute('INSERT INTO oauth VALUES (?,?,?)', (hashlib.sha256(state.encode()).hexdigest(), uid, int(time.time()) + 600))
        return dict(url='https://connect.stripe.com/oauth/authorize?' + urlencode(dict(
            response_type='code', client_id=app.config['STRIPE_CONNECT_CLIENT_ID'], scope='read_write',
            redirect_uri=origin + '/payments/connect/return', state=state)))

    @app.get('/payments/connect/return')
    def payment_connect_return():
        # OAuth parameters are consumed in an authenticated POST, never a GET mutation.
        return render_template('personal.html', connect_return=True, order_id='')

    @app.post('/api/payments/connect/complete')
    def payment_connect_complete():
        uid = identity()
        configured()
        payload = body()
        state, code = payload.get('state'), payload.get('code')
        if not isinstance(state, str) or not isinstance(code, str) or len(code) > 512:
            raise PaymentError('La autorización de Stripe no es válida.')
        with store().db() as db:
            row = db.execute('SELECT * FROM oauth WHERE state=?', (hashlib.sha256(state.encode()).hexdigest(),)).fetchone()
            if not row or row['uid'] != uid or row['expires'] < time.time():
                raise PaymentError('La autorización expiró o pertenece a otra cuenta. Vuelve a conectar.', 403)
            db.execute('DELETE FROM oauth WHERE state=?', (row['state'],))
        # Access/refresh tokens in this response are deliberately never persisted.
        result = stripe_api('POST', '/oauth/token', {'grant_type': 'authorization_code', 'code': code})
        account = result.get('stripe_user_id', '')
        if not account.startswith('acct_') or result.get('livemode') is not False:
            raise PaymentError('Conecta una cuenta en modo de prueba.')
        with store().db() as db:
            try:
                db.execute('INSERT INTO accounts VALUES (?,?) ON CONFLICT(uid) DO UPDATE SET account=excluded.account', (uid, account))
            except sqlite3.IntegrityError:
                raise PaymentError('Esta cuenta de Stripe ya está vinculada a otro tendero.', 409) from None
        return dict(connected=True)

    @app.post('/api/payments/orders')
    def payment_order_create():
        uid, origin = identity(), configured()
        account_id = account_for(uid)
        if not stripe_api('GET', '/v1/accounts/' + account_id).get('charges_enabled'):
            raise PaymentError('Completa la activación de tu cuenta Stripe.', 409)
        payload = body()
        lines = payload.get('items')
        if not isinstance(lines, list) or not 1 <= len(lines) <= 20:
            raise PaymentError('Selecciona entre 1 y 20 productos.')
        items, seen = [], set()
        for line in lines:
            if not isinstance(line, dict) or set(line) != {'sku', 'quantity'}:
                raise PaymentError('Orden inválida.')
            sku, quantity = line['sku'], line['quantity']
            if not isinstance(sku, str) or sku in seen or type(quantity) is not int or not 1 <= quantity <= 999:
                raise PaymentError('Productos o cantidades inválidos.')
            seen.add(sku)
            try:
                result = read_catalog(app.config, uid, request.headers['Authorization'][7:], request.headers['X-Firebase-AppCheck'], {'sku': sku})
            except (ValueError, requests.RequestException):
                raise PaymentError('No se pudo verificar el catálogo actual.', 409) from None
            if len(result['products']) != 1 or result['products'][0]['stock'] < quantity:
                raise PaymentError('El producto cambió o no tiene suficientes existencias.', 409)
            product = result['products'][0]
            items.append(dict(sku=product['sku'], name=product['name'], unitAmount=product['priceCents'], quantity=quantity))
        total = sum(i['unitAmount'] * i['quantity'] for i in items)
        if not 1000 <= total <= 100000000:
            raise PaymentError('El total debe estar entre $10 y $1,000,000 MXN.')
        order_id = secrets.token_urlsafe(24)
        with store().db() as db:
            db.execute('INSERT INTO orders (id,seller,account,status,items,total,created) VALUES (?,?,?,?,?,?,?)',
                       (order_id, uid, account_id, 'open', json.dumps(items), total, int(time.time())))
        return dict(id=order_id, url=origin + '/pay/' + order_id, total=total, items=items), 201

    @app.get('/pay/<order_id>')
    def payment_page(order_id):
        store().order(order_id)
        return render_template('personal.html', order_id=order_id, connect_return=False)

    @app.get('/api/payments/orders/<order_id>')
    def payment_order_get(order_id):
        uid = identity()
        order = store().order(order_id)
        if order['buyer'] and uid not in (order['seller'], order['buyer']):
            raise PaymentError('Esta orden ya está siendo pagada por otro cliente.', 403)
        return view_order(order)

    @app.post('/api/payments/orders/<order_id>/checkout')
    def payment_checkout(order_id):
        uid, origin = identity(), configured()
        # Serialize claims and creation; the Stripe idempotency key survives retries/timeouts.
        with store().db() as db:
            db.execute('BEGIN IMMEDIATE')
            order = dict(db.execute('SELECT * FROM orders WHERE id=?', (order_id,)).fetchone() or {})
            if not order:
                raise PaymentError('Orden no encontrada.', 404)
            if uid == order['seller'] or (order['buyer'] and order['buyer'] != uid):
                raise PaymentError('Esta orden debe pagarla el cliente autorizado.', 403)
            if order['status'] not in ('open', 'checkout') or (order['status'] == 'open' and order['created'] + 1800 < time.time()):
                raise PaymentError('La orden ya fue pagada, cancelada o expiró.', 409)
            if order['checkout_url']:
                return dict(url=order['checkout_url'])
            data = {'mode': 'payment', 'payment_method_types[0]': 'card', 'client_reference_id': order_id,
                    'expires_at': order['created'] + 3600,
                    'metadata[iros_order]': order_id, 'success_url': origin + '/pay/' + order_id + '?returned=1',
                    'cancel_url': origin + '/pay/' + order_id, 'locale': 'es'}
            for index, item in enumerate(json.loads(order['items'])):
                prefix = f'line_items[{index}]'
                data.update({prefix + '[price_data][currency]': 'mxn', prefix + '[price_data][unit_amount]': item['unitAmount'],
                             prefix + '[price_data][product_data][name]': item['name'], prefix + '[quantity]': item['quantity']})
            session = stripe_api('POST', '/v1/checkout/sessions', data, order['account'], 'iros-checkout-' + order_id)
            if not session.get('url', '').startswith('https://checkout.stripe.com/'):
                raise PaymentError('Stripe no devolvió una página de pago válida.', 502)
            db.execute('UPDATE orders SET buyer=?,status=?,session=?,checkout_url=? WHERE id=?', (uid, 'checkout', session['id'], session['url'], order_id))
        return dict(url=session['url'])

    @app.post('/api/payments/orders/<order_id>/cancel')
    def payment_order_cancel(order_id):
        uid = identity()
        with store().db() as db:
            db.execute('BEGIN IMMEDIATE')
            order = db.execute('SELECT * FROM orders WHERE id=?', (order_id,)).fetchone()
            if not order or order['seller'] != uid:
                raise PaymentError('No puedes cancelar esta orden.', 403)
            if order['status'] != 'open':
                raise PaymentError('El cliente ya inició el pago o la orden terminó. Espera la confirmación.', 409)
            db.execute("UPDATE orders SET status='cancelled' WHERE id=?", (order_id,))
        return dict(cancelled=True)

    @app.get('/api/payments/history/<role>')
    def payment_history(role):
        uid = identity()
        if role not in ('sales', 'purchases'):
            abort(404)
        column = 'seller' if role == 'sales' else 'buyer'
        with store().db() as db:
            rows = db.execute(f"SELECT * FROM orders WHERE {column}=? AND status='paid' ORDER BY paid DESC LIMIT 100", (uid,)).fetchall()
        return dict(orders=[view_order(dict(row)) for row in rows])

    @app.post('/api/payments/webhook')
    def payment_webhook():
        configured()
        raw = request.get_data(cache=False)
        if len(raw) > 1048576:
            abort(413)
        try:
            parts = request.headers.get('Stripe-Signature', '').split(',')
            timestamp = int(next(p[2:] for p in parts if p.startswith('t=')))
            expected = hmac.new(app.config['STRIPE_WEBHOOK_SECRET'].encode(), str(timestamp).encode() + b'.' + raw, hashlib.sha256).hexdigest()
            if abs(time.time() - timestamp) > 300 or not any(hmac.compare_digest(p[3:], expected) for p in parts if p.startswith('v1=')):
                raise ValueError()
            event = json.loads(raw)
        except (ValueError, StopIteration):
            raise PaymentError('Firma de Stripe inválida.', 400) from None
        if event.get('livemode') is not False:
            raise PaymentError('Solo se aceptan eventos de prueba.')
        if event.get('type') not in ('checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.expired'):
            return dict(received=True)
        session = event.get('data', {}).get('object', {})
        with store().db() as db:
            row = db.execute('SELECT * FROM orders WHERE session=? AND account=?', (session.get('id'), event.get('account'))).fetchone()
            if not row:
                return dict(received=True)
            order = dict(row)
        if event['type'] == 'checkout.session.expired':
            with store().db() as db:
                db.execute("UPDATE orders SET status='expired' WHERE id=? AND status='checkout'", (order['id'],))
            return dict(received=True)
        verified = stripe_api('GET', '/v1/checkout/sessions/' + order['session'], account=order['account'])
        if (verified.get('payment_status') == 'paid' and verified.get('amount_total') == order['total']
                and verified.get('currency') == 'mxn' and verified.get('metadata', {}).get('iros_order') == order['id']
                and verified.get('livemode') is False):
            with store().db() as db:
                db.execute("UPDATE orders SET status='paid',paid=? WHERE id=? AND status='checkout'", (int(time.time()), order['id']))
        return dict(received=True)

    app.extensions['payment_identity'] = identity
    app.extensions['payment_stripe_api'] = stripe_api
    app.extensions['payment_verifier'] = verifier
