"""PayPal Sandbox orders and authenticated sales and purchase histories."""

import json
import logging
import re
import secrets
import sqlite3
import time
from contextlib import contextmanager
from datetime import datetime, time as datetime_time, timedelta
from pathlib import Path
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

import requests
from flask import abort, jsonify, render_template, request
from i18n import payment_message
from inventory import apply_sale
from paypal_checkout import ORDER_API, PAYPAL_ID, PaymentError, PayPalCheckout, approval_link, request_id
from paypal_links import PayPalLinks
from sales_analytics import HISTORY_DAYS, analyze_sales
from voice_catalog import read_catalog
from voice_relay import TokenVerifier


SALES_TIME_ZONE = ZoneInfo('America/Mexico_City')
SALES_PERIODS = ('today', 'yesterday', 'week', 'month', 'year', 'last7', 'last30', 'latest')
ORDER_CODE_LIFETIME = 300
ORDER_CODE_ATTEMPT_LIMIT = 5


class PaymentStore:
    def __init__(self, path):
        self.path = str(path)
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        with self.db() as db:
            db.executescript('''
                CREATE TABLE IF NOT EXISTS orders (
                  id TEXT PRIMARY KEY, seller TEXT NOT NULL, merchant TEXT NOT NULL,
                  buyer TEXT, status TEXT NOT NULL, items TEXT NOT NULL, total INTEGER NOT NULL,
                  created INTEGER NOT NULL, paid INTEGER, paypal_order TEXT UNIQUE,
                  checkout_wallet TEXT, checkout_cmid TEXT, capture_id TEXT UNIQUE);
                CREATE INDEX IF NOT EXISTS sales ON orders(seller, status, created);
                CREATE INDEX IF NOT EXISTS purchases ON orders(buyer, status, created);
                CREATE INDEX IF NOT EXISTS seller_paid_totals ON orders(seller, paid, total) WHERE status='paid';
                CREATE INDEX IF NOT EXISTS buyer_paid_totals ON orders(buyer, paid, total) WHERE status='paid';
                CREATE TABLE IF NOT EXISTS inventory_sales (
                  order_id TEXT PRIMARY KEY REFERENCES orders(id),
                  seller TEXT NOT NULL, applied INTEGER NOT NULL DEFAULT 0);
                CREATE INDEX IF NOT EXISTS inventory_sales_seller ON inventory_sales(seller, applied);
                CREATE TABLE IF NOT EXISTS order_codes (
                  code TEXT PRIMARY KEY, order_id TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL);
                CREATE INDEX IF NOT EXISTS order_codes_expiry ON order_codes(expires);
                CREATE TABLE IF NOT EXISTS order_code_attempts (
                  uid TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL);
                CREATE INDEX IF NOT EXISTS order_code_attempts_expiry ON order_code_attempts(expires);
                CREATE TABLE IF NOT EXISTS paypal_sellers (
                  uid TEXT PRIMARY KEY, merchant TEXT UNIQUE NOT NULL, client_id TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS paypal_wallets (
                  uid TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, client_id TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS paypal_link_attempts (
                  kind TEXT NOT NULL, uid TEXT NOT NULL, state TEXT UNIQUE NOT NULL,
                  provider_id TEXT NOT NULL, client_id TEXT NOT NULL, expires INTEGER NOT NULL,
                  PRIMARY KEY(kind, uid));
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


def payment_store(app):
    if 'payment_store' not in app.extensions:
        path = app.config.get('PAYMENT_DB') or Path(app.instance_path) / 'paypal-platform.sqlite3'
        app.extensions['payment_store'] = PaymentStore(path)
    return app.extensions['payment_store']


def read_seller_sales(app, uid, period):
    if period not in SALES_PERIODS:
        raise ValueError('invalid-sales-period')
    now = datetime.fromtimestamp(time.time(), SALES_TIME_ZONE)
    today = now.date()
    midnight = lambda day: int(datetime.combine(day, datetime_time.min, SALES_TIME_ZONE).timestamp())
    starts = {
        'today': today, 'yesterday': today - timedelta(days=1),
        'week': today - timedelta(days=today.weekday()), 'month': today.replace(day=1),
        'year': today.replace(month=1, day=1),
        'last7': today - timedelta(days=6), 'last30': today - timedelta(days=29),
    }
    start = midnight(starts[period]) if period != 'latest' else 0
    stop = midnight(today) if period == 'yesterday' else int(now.timestamp()) + 1
    where = "WHERE seller=? AND status='paid' AND paid>=? AND paid<?"
    with payment_store(app).db() as db:
        db.execute('BEGIN')
        params = (uid, start, stop)
        recent = db.execute(f'SELECT total, paid, items FROM orders {where} ORDER BY paid DESC, id DESC LIMIT 1', params).fetchone()
        if period == 'latest':
            count, total = (1, recent['total']) if recent else (0, 0)
        else:
            count, total = db.execute(f'SELECT COUNT(*), COALESCE(SUM(total), 0) FROM orders {where}', params).fetchone()
            history_start = min(start, midnight(today - timedelta(days=HISTORY_DAYS)))
            now_stop = int(now.timestamp()) + 1
            first_paid = db.execute(
                "SELECT MIN(paid) FROM orders WHERE seller=? AND status='paid' AND paid<?", (uid, now_stop)
            ).fetchone()[0]
            rows = db.execute(
                f'SELECT total, paid, items FROM orders {where} ORDER BY paid DESC, id DESC',
                (uid, history_start, now_stop),
            ).fetchall()
    latest = None if not recent else dict(
        totalCents=recent['total'], totalMXN=amount(recent['total'])['value'],
        paidAt=datetime.fromtimestamp(recent['paid'], SALES_TIME_ZONE).isoformat(timespec='seconds'),
        items=[dict(name=item['name'], quantity=item['quantity']) for item in json.loads(recent['items'])],
    )
    summary = dict(period=period, currency='MXN', timezone=SALES_TIME_ZONE.key, count=count,
                   totalCents=total, totalMXN=amount(total)['value'], latest=latest)
    if period != 'latest':
        end = today - timedelta(days=1) if period == 'yesterday' else today
        summary['report'] = analyze_sales(
            rows, period=period, start=starts[period], end=end, now=now, timezone=SALES_TIME_ZONE,
            first_paid_day=datetime.fromtimestamp(first_paid, SALES_TIME_ZONE).date() if first_paid is not None else None,
        )
        summary['report']['ticketCents'] = round(total / count) if count else None
    return summary


def view_order(order):
    status = order['status']
    if status in ('open', 'checkout', 'awaiting_approval') and not order['paypal_order'] and order['created'] + 1800 < time.time():
        status = 'expired'
    return dict(id=order['id'], status=status, items=json.loads(order['items']),
                total=order['total'], currency='mxn', created=order['created'], paid=order['paid'])


def payment_overview(db, uid, now, role='sales'):
    local_now = datetime.fromtimestamp(now, SALES_TIME_ZONE)
    today = local_now.date()
    dates = [(today - timedelta(days=offset)).isoformat() for offset in range(29, -1, -1)]
    days = {date: dict(key=date, total=0, orders=0) for date in dates}
    hours = [dict(key=hour, total=0, orders=0) for hour in range(local_now.hour + 1)]
    start = datetime.combine(today - timedelta(days=59), datetime_time.min, SALES_TIME_ZONE)
    previous = {
        period: (
            datetime.combine(today - timedelta(days=2 * size - 1), datetime_time.min, SALES_TIME_ZONE).timestamp(),
            (local_now - timedelta(days=size)).timestamp(),
        )
        for period, size in [('today', 1), ('week', 7), ('month', 30)]
    }
    comparison = dict.fromkeys(previous, 0)
    column = 'buyer' if role == 'purchases' else 'seller'
    rows = db.execute(
        f"SELECT paid, total FROM orders WHERE {column}=? AND status='paid' AND paid>=? AND paid<=?",
        (uid, int(start.timestamp()), int(now)),
    )
    for paid_at, total in rows:
        local_payment = datetime.fromtimestamp(paid_at, SALES_TIME_ZONE)
        day = local_payment.date()
        daily = days.get(day.isoformat())
        hourly = hours[local_payment.hour] if day == today else None
        for bucket in (daily, hourly):
            if bucket is not None:
                bucket['total'] += total
                bucket['orders'] += 1
                if role == 'purchases':
                    bucket['largest'] = max(bucket.get('largest', 0), total)
        for period, (first, last) in previous.items():
            if first <= paid_at <= last:
                comparison[period] += total
    month = list(days.values())
    return dict(date=today.isoformat(), periods=dict(today=hours, week=month[-7:], month=month),
                comparison=comparison)


def amount(cents):
    return {'currency_code': 'MXN', 'value': f'{cents // 100}.{cents % 100:02d}'}


def matches_amount(money, cents):
    if not isinstance(money, dict) or money.get('currency_code') != 'MXN':
        return False
    value = money.get('value')
    if not isinstance(value, str) or not re.fullmatch(r'[0-9]{1,12}(\.[0-9]{1,2})?', value):
        return False
    whole, _, fraction = value.partition('.')
    return int(whole) * 100 + int(fraction.ljust(2, '0')) == cents


class RedactPaymentReturn(logging.Filter):
    def filter(self, record):
        message = record.getMessage()
        if '/pay/' in message or '/business/settings?' in message:
            record.msg = re.sub(r'(/pay/[\w-]+|/business/settings)\?[^ ]+', r'\1?[redacted]', message)
            record.args = ()
        return True


def register_payments(app):
    logger = logging.getLogger('werkzeug')
    if not any(isinstance(item, RedactPaymentReturn) for item in logger.filters):
        logger.addFilter(RedactPaymentReturn())
    paypal = PayPalCheckout(app)
    verifier = TokenVerifier(app.config)

    def store():
        return payment_store(app)

    links = PayPalLinks(app.config, paypal, store)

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
        if not all(app.config.get(key) for key in ('PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'PAYMENT_PUBLIC_URL')):
            raise PaymentError('Falta configurar PayPal Sandbox en el servidor.', 503)
        origin = app.config['PAYMENT_PUBLIC_URL'].rstrip('/')
        try:
            parsed = urlsplit(origin)
            port = parsed.port
        except ValueError:
            raise PaymentError('Configura PAYMENT_PUBLIC_URL con un origen HTTPS válido.', 503) from None
        if (not parsed.hostname or port == 0 or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment
                or not (parsed.scheme == 'https' or
                        (parsed.scheme == 'http' and parsed.hostname in ('localhost', '127.0.0.1')))):
            raise PaymentError('Configura PAYMENT_PUBLIC_URL con un origen HTTPS válido.', 503)
        return origin

    def require_current_merchant(order):
        configured()
        links.require_platform()
        if order['merchant'] != links.seller(order['seller']):
            raise PaymentError('La configuración de PayPal cambió. Pide al negocio una nueva orden.', 409)

    def verify_paypal_order(order, remote):
        units = remote.get('purchase_units')
        if (remote.get('id') != order['paypal_order'] or remote.get('intent') != 'CAPTURE'
                or not isinstance(units, list) or len(units) != 1):
            raise PaymentError('PayPal devolvió datos que no coinciden con la orden.', 502)
        unit = units[0]
        if (unit.get('reference_id') != order['id'] or unit.get('custom_id') != order['id']
                or unit.get('payee', {}).get('merchant_id') != order['merchant']
                or not matches_amount(unit.get('amount'), order['total'])):
            raise PaymentError('PayPal devolvió datos que no coinciden con la orden.', 502)
        return unit.get('payments', {}).get('captures', [])

    def sync_capture(order, captures, *, event_capture=None):
        if not captures:
            return
        if len(captures) != 1:
            raise PaymentError('PayPal devolvió datos que no coinciden con la orden.', 502)
        capture = captures[0]
        capture_id = capture.get('id', '')
        if (not isinstance(capture_id, str) or not PAYPAL_ID.fullmatch(capture_id)
                or (event_capture and event_capture != capture_id)
                or capture.get('final_capture') is not True
                or not matches_amount(capture.get('amount'), order['total'])):
            raise PaymentError('PayPal devolvió datos que no coinciden con la orden.', 502)
        status = {
            'COMPLETED': 'paid', 'PENDING': 'processing', 'DECLINED': 'failed', 'FAILED': 'failed',
        }.get(capture.get('status'))
        if status is None:
            raise PaymentError('PayPal todavía no confirmó la captura.', 409)
        with store().db() as db:
            updated = db.execute("""
                UPDATE orders SET status=?, capture_id=?, paid=?
                WHERE id=? AND paypal_order=? AND status IN ('checkout', 'awaiting_approval', 'ready_to_confirm', 'processing')
                AND (capture_id IS NULL OR capture_id=?)
            """, (status, capture_id, int(time.time()) if status == 'paid' else None,
                  order['id'], order['paypal_order'], capture_id))
            if updated.rowcount and status == 'paid':
                db.execute('INSERT INTO inventory_sales(order_id, seller) VALUES (?,?)', (order['id'], order['seller']))

    def inventory_state(db, seller):
        return tuple(db.execute('SELECT COALESCE(MAX(rowid), 0), COALESCE(MIN(applied), 1) FROM inventory_sales WHERE seller=?',
                                (seller,)).fetchone())

    def sync_inventory(seller):
        with store().db() as db:
            sale = db.execute('''
                SELECT orders.id, orders.items FROM inventory_sales JOIN orders ON orders.id=inventory_sales.order_id
                WHERE inventory_sales.seller=? AND inventory_sales.applied=0 ORDER BY inventory_sales.rowid LIMIT 1
            ''', (seller,)).fetchone()
        if sale is None:
            return
        try:
            apply_sale(app.config, seller, sale['id'], json.loads(sale['items']), {
                'Authorization': request.headers['Authorization'],
                'X-Firebase-AppCheck': request.headers.get('X-Firebase-AppCheck', ''),
            })
        except (requests.RequestException, KeyError, ValueError, TypeError):
            app.logger.warning('Firestore inventory sync failed. The confirmed sale remains queued.')
            raise PaymentError('El inventario de tus ventas aún se está sincronizando. Intenta de nuevo.', 503) from None
        with store().db() as db:
            db.execute('UPDATE inventory_sales SET applied=1 WHERE order_id=?', (sale['id'],))

    @app.errorhandler(PaymentError)
    def payment_error(error):
        payload = {'error': payment_message(error.message)}
        if error.reference:
            payload['paymentReference'] = error.reference
        return jsonify(payload), error.status

    @app.after_request
    def payment_headers(response):
        if request.path.startswith(('/api/payments', '/pay/', '/personal', '/business/settings')):
            response.headers['Cache-Control'] = 'no-store'
            response.headers['Referrer-Policy'] = 'no-referrer'
        return response

    @app.get('/api/payments/account')
    def payment_account():
        uid = identity()
        try:
            configured()
        except PaymentError:
            return dict(ready=False, merchantId=None, canLink=False)
        merchant = links.seller(uid)
        return dict(ready=bool(merchant), merchantId=merchant, canLink=bool(links.platform and not merchant))

    @app.post('/api/payments/account/link')
    def payment_seller_link():
        return dict(url=links.start_seller(identity(), configured()))

    @app.post('/api/payments/account/complete')
    def payment_seller_complete():
        uid, payload = identity(), body()
        configured()
        merchant = links.finish_seller(uid, payload.get('state'), payload.get('merchantId'))
        return dict(ready=True, merchantId=merchant, canLink=False)

    @app.post('/api/payments/orders')
    def payment_order_create():
        uid = identity()
        configured()
        links.require_platform()
        merchant = links.seller(uid)
        if not merchant:
            raise PaymentError('Esta cuenta de Business no está habilitada para cobrar con PayPal.', 403)
        if not links.seller_ready(merchant, links.seller_status(merchant)):
            raise PaymentError('PayPal todavía no habilitó al comercio para recibir pagos.', 409)
        payload = body()
        lines = payload.get('items')
        if not isinstance(lines, list) or not 1 <= len(lines) <= 20:
            raise PaymentError('Selecciona entre 1 y 20 productos.')
        sync_inventory(uid)
        with store().db() as db:
            version, synced = inventory_state(db, uid)
        if not synced:
            raise PaymentError('El inventario de tus ventas aún se está sincronizando. Intenta de nuevo.', 409)
        items, seen = [], set()
        for line in lines:
            if not isinstance(line, dict) or set(line) != {'sku', 'quantity'}:
                raise PaymentError('Orden inválida.')
            sku, quantity = line['sku'], line['quantity']
            if not isinstance(sku, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,32}', sku) or type(quantity) is not int or not 1 <= quantity <= 999:
                raise PaymentError('Productos o cantidades inválidos.')
            sku = sku.upper()
            if sku in seen:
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
            db.execute('BEGIN IMMEDIATE')
            if inventory_state(db, uid) != (version, 1):
                raise PaymentError('El inventario de tus ventas aún se está sincronizando. Intenta de nuevo.', 409)
            now = int(time.time())
            expires = now + ORDER_CODE_LIFETIME
            db.execute('INSERT INTO orders (id,seller,merchant,status,items,total,created) VALUES (?,?,?,?,?,?,?)',
                       (order_id, uid, merchant, 'open', json.dumps(items), total, now))
            db.execute('DELETE FROM order_codes WHERE expires<=?', (now,))
            for _ in range(20):
                code = f'{secrets.randbelow(100000):05d}'
                if db.execute('INSERT INTO order_codes VALUES (?,?,?) ON CONFLICT(code) DO NOTHING',
                              (code, order_id, expires)).rowcount:
                    break
            else:
                raise PaymentError('No se pudo generar un código. Intenta nuevamente.', 503)
        return dict(id=order_id, total=total, items=items, code=code, codeExpiresAt=expires), 201

    @app.post('/api/payments/orders/redeem-code')
    def payment_order_redeem_code():
        uid = identity()
        code = body().get('code')
        if not isinstance(code, str) or not re.fullmatch(r'[0-9]{5}', code):
            raise PaymentError('Ingresa un código de cinco dígitos.')

        with store().db() as db:
            db.execute('BEGIN IMMEDIATE')
            now = int(time.time())
            db.execute('DELETE FROM order_code_attempts WHERE expires<=?', (now,))
            attempt = db.execute('''
                INSERT INTO order_code_attempts VALUES (?,1,?)
                ON CONFLICT(uid) DO UPDATE SET attempts=attempts+1 WHERE attempts<?
            ''', (uid, now + ORDER_CODE_LIFETIME, ORDER_CODE_ATTEMPT_LIMIT))
            if not attempt.rowcount:
                raise PaymentError('Demasiados intentos. Espera unos minutos e inténtalo de nuevo.', 429)

            order = db.execute('''
                SELECT orders.id FROM order_codes JOIN orders ON orders.id=order_codes.order_id
                WHERE code=? AND expires>? AND status='open' AND seller<>? AND (buyer IS NULL OR buyer=?)
            ''', (code, now, uid, uid)).fetchone()
            if order:
                db.execute('UPDATE orders SET buyer=? WHERE id=?', (uid, order['id']))

        if not order:
            raise PaymentError('El código no está disponible. Verifícalo o pide uno nuevo a la tienda.', 404)
        return dict(id=order['id'])

    @app.get('/pay/<order_id>')
    def payment_page(order_id):
        if not store().order(order_id)['buyer']:
            abort(404)
        return render_template('personal.html', section='order', order_id=order_id)

    @app.get('/api/payments/orders/<order_id>')
    def payment_order_get(order_id):
        uid = identity()
        order = store().order(order_id)
        if uid not in (order['seller'], order['buyer']):
            raise PaymentError('Esta orden solo está disponible para el cliente que la abrió con su código.', 403)
        can_pay = uid != order['seller']
        return dict(view_order(order), canPay=can_pay)

    @app.post('/api/payments/orders/<order_id>/checkout')
    def payment_checkout(order_id):
        uid = identity()
        payload = body()
        with store().db() as db:
            db.execute('BEGIN IMMEDIATE')
            order = db.execute('SELECT * FROM orders WHERE id=?', (order_id,)).fetchone()
            if not order:
                raise PaymentError('No encontramos esta orden.', 404)
            if order['buyer'] != uid or uid == order['seller']:
                raise PaymentError('Esta orden debe pagarla el cliente autorizado.', 403)
            if 'paypalOrder' in payload and (not order['paypal_order'] or payload['paypalOrder'] != order['paypal_order']):
                raise PaymentError('PayPal devolvió datos que no coinciden con la orden.', 409)
            if order['status'] in ('paid', 'failed', 'verification_required', 'processing', 'ready_to_confirm'):
                return view_order(order)
            if view_order(order)['status'] not in ('open', 'checkout', 'awaiting_approval'):
                raise PaymentError('La orden ya no está disponible para iniciar el pago.', 409)
            require_current_merchant(order)
            status = order['status']
            wallet = order['checkout_wallet']
            cmid = order['checkout_cmid']
            if status == 'open':
                status = 'awaiting_approval'
                db.execute('UPDATE orders SET status=? WHERE id=?', (status, order_id))

        if not order['paypal_order']:
            total = amount(order['total'])
            if status == 'awaiting_approval':
                return_url = f'{configured()}/pay/{order_id}'
                source = {'experience_context': {
                    'shipping_preference': 'NO_SHIPPING', 'user_action': 'CONTINUE',
                    'return_url': return_url + '?paypal_checkout=1',
                    'cancel_url': return_url + '?paypal_cancelled=1',
                }}
            else:
                source = {'vault_id': wallet}
            remote = paypal.request('POST', ORDER_API, {
                'intent': 'CAPTURE',
                'purchase_units': [{
                    'reference_id': order_id, 'custom_id': order_id,
                    'payee': {'merchant_id': order['merchant']},
                    'amount': {**total, 'breakdown': {'item_total': total}},
                    'items': [dict(name=line['name'][:127], quantity=str(line['quantity']),
                                   unit_amount=amount(line['unitAmount'])) for line in json.loads(order['items'])],
                }],
                'payment_source': {'paypal': source},
            }, key=request_id(order_id, 'create'), merchant=order['merchant'], metadata=cmid)
            paypal_id = remote.get('id', '')
            if not isinstance(paypal_id, str) or not PAYPAL_ID.fullmatch(paypal_id):
                raise PaymentError('PayPal devolvió datos que no coinciden con la orden.', 502)
            with store().db() as db:
                db.execute('UPDATE orders SET paypal_order=?, checkout_wallet=NULL WHERE id=? AND paypal_order IS NULL',
                           (paypal_id, order_id))

        stored = store().order(order_id)
        if stored['status'] not in ('checkout', 'awaiting_approval'):
            return view_order(stored)
        url = capture_approved_order(stored, resume='paypalOrder' not in payload)
        result = view_order(store().order(order_id))
        if url and result['status'] == 'awaiting_approval':
            result['url'] = url
        return result

    def capture_approved_order(order, *, resume=False):
        require_current_merchant(order)
        order_id = order['id']
        path = f"{ORDER_API}/{order['paypal_order']}"
        auth = {'merchant': order['merchant']}
        remote = paypal.request('GET', path, **auth)
        captures = verify_paypal_order(order, remote)
        if not captures and order['status'] == 'awaiting_approval' and remote.get('status') == 'APPROVED':
            with store().db() as db:
                db.execute("UPDATE orders SET status='ready_to_confirm' WHERE id=? AND status='awaiting_approval'", (order_id,))
            return
        if not captures and remote.get('status') == 'APPROVED':
            paypal.request('POST', path + '/capture', {}, key=request_id(order_id, 'capture'),
                           metadata=order['checkout_cmid'], **auth)
            remote = paypal.request('GET', path, **auth)
            captures = verify_paypal_order(order, remote)
        if captures:
            sync_capture(order, captures)
        elif remote.get('status') == 'VOIDED':
            with store().db() as db:
                db.execute("UPDATE orders SET status='expired' WHERE id=? AND status IN ('checkout', 'awaiting_approval', 'ready_to_confirm')", (order_id,))
        elif order['status'] == 'awaiting_approval' and remote.get('status') in ('CREATED', 'SAVED', 'PAYER_ACTION_REQUIRED'):
            if resume:
                return approval_link(remote)
        elif remote.get('status') == 'PAYER_ACTION_REQUIRED':
            with store().db() as db:
                db.execute("UPDATE orders SET status='verification_required' WHERE id=? AND status IN ('checkout', 'ready_to_confirm')", (order_id,))
        else:
            raise PaymentError('PayPal todavía no confirmó la captura.', 409)

    @app.post('/api/payments/orders/<order_id>/capture')
    def payment_capture(order_id):
        uid = identity()
        order = store().order(order_id)
        if order['buyer'] != uid:
            raise PaymentError('Esta orden debe pagarla el cliente autorizado.', 403)
        payload = request.get_json(silent=True)
        if isinstance(payload, dict) and 'paypalOrder' in payload and (
                not order['paypal_order'] or payload['paypalOrder'] != order['paypal_order']):
            raise PaymentError('PayPal devolvió datos que no coinciden con la orden.', 409)
        if order['status'] in ('paid', 'failed', 'expired', 'verification_required'):
            return view_order(order)
        if order['status'] == 'awaiting_approval':
            raise PaymentError('Primero vuelve de PayPal para confirmar la compra en IROS.', 409)
        if not order['paypal_order']:
            raise PaymentError('Primero inicia el pago en PayPal.', 409)
        capture_approved_order(order)
        return view_order(store().order(order_id))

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
            db.execute('BEGIN')
            rows = db.execute(f"SELECT * FROM orders WHERE {column}=? AND status='paid' ORDER BY paid DESC, id DESC LIMIT 100", (uid,)).fetchall()
            result = dict(orders=[view_order(dict(row)) for row in rows])
            if role == 'purchases':
                result['summary'] = payment_overview(db, uid, time.time(), role)
            elif not inventory_state(db, uid)[1]:
                result['inventoryPending'] = True
        return result

    @app.post('/api/payments/inventory/sync')
    def payment_inventory_sync():
        sync_inventory(identity())
        return dict(synced=True)

    @app.get('/api/payments/sales-summary')
    def payment_sales_summary():
        uid = identity()
        with store().db() as db:
            return payment_overview(db, uid, time.time())

    @app.get('/api/payments/sales-insights')
    def payment_sales_insights():
        uid = identity()
        period = request.args.get('period')
        if set(request.args) != {'period'} or len(request.args.getlist('period')) != 1 or period not in SALES_PERIODS:
            raise PaymentError('Elige un periodo de ventas válido.')
        return read_seller_sales(app, uid, period)

    @app.post('/api/payments/webhook')
    def payment_webhook():
        webhook_id = app.config['PAYPAL_WEBHOOK_ID']
        if not webhook_id:
            abort(404)
        configured()
        request.max_content_length = 128 * 1024
        raw = request.get_data()
        event = body()
        event_type = event.get('event_type')
        if not isinstance(event_type, str):
            raise PaymentError('Solicitud inválida.')
        capture_statuses = {
            'PAYMENT.CAPTURE.COMPLETED': ('COMPLETED',), 'PAYMENT.CAPTURE.DENIED': ('DECLINED', 'FAILED'),
        }
        resource = event.get('resource', {})
        if not isinstance(resource, dict):
            raise PaymentError('Solicitud inválida.')
        resource_id = resource.get('id')
        revocations = {
            'MERCHANT.PARTNER-CONSENT.REVOKED': ('paypal_sellers', 'merchant', resource.get('merchant_id')),
            'VAULT.PAYMENT-TOKEN.DELETED': ('paypal_wallets', 'token', resource_id),
        }
        if event_type in revocations:
            if not paypal.verify_webhook(request.headers, raw, webhook_id):
                raise PaymentError('PayPal no pudo verificar la firma del evento.')
            table, key, value = revocations[event_type]
            if isinstance(value, str):
                with store().db() as db:
                    db.execute(f'DELETE FROM {table} WHERE {key}=? AND client_id=?', (value, links.client_id))
            return dict(received=True)
        approved = event_type == 'CHECKOUT.ORDER.APPROVED'
        if not approved and event_type not in capture_statuses:
            return dict(received=True)
        paypal_id = resource_id
        if not approved:
            supplementary = resource.get('supplementary_data')
            related = supplementary.get('related_ids') if isinstance(supplementary, dict) else None
            paypal_id = related.get('order_id') if isinstance(related, dict) else None
        if not isinstance(paypal_id, str) or not isinstance(resource_id, str):
            return dict(received=True)
        with store().db() as db:
            row = db.execute("SELECT * FROM orders WHERE paypal_order=? AND status IN ('checkout','awaiting_approval','ready_to_confirm','processing')",
                             (paypal_id,)).fetchone()
        if row:
            if not paypal.verify_webhook(request.headers, raw, webhook_id):
                raise PaymentError('PayPal no pudo verificar la firma del evento.')
            order = dict(row)
            if approved:
                if order['status'] != 'ready_to_confirm':
                    capture_approved_order(order)
                return dict(received=True)
            require_current_merchant(order)
            remote = paypal.request('GET', f'{ORDER_API}/{paypal_id}', merchant=order['merchant'])
            captures = verify_paypal_order(order, remote)
            if not captures or captures[0].get('status') not in capture_statuses[event_type]:
                raise PaymentError('PayPal todavía no confirmó la captura.', 502)
            sync_capture(order, captures, event_capture=resource_id)
        return dict(received=True)

    app.extensions['payment_verifier'] = verifier
