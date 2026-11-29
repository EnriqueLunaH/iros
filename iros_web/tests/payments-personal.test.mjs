import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setImmediate as settle } from 'node:timers/promises';
import vm from 'node:vm';
import { Event, parseHTML } from 'linkedom';
import { googleSignInError } from '../static/js/google-sign-in-error.mjs';
import { language, locale, t } from '../static/js/i18n.mjs';

const orderId = 'a'.repeat(32);
const orderPath = '/orders/' + orderId;
const origin = 'https://iros.example';
const order = { id: orderId, items: [{ name: 'Café', quantity: 2, unitAmount: 4500 }], total: 9000, status: 'open', canPay: true };
const python = process.env.IROS_TEST_PYTHON || (process.platform === 'win32' ? resolve('.venv/Scripts/python.exe') : 'python3');
const html = JSON.parse(execFileSync(python, ['-X', 'utf8', '-c', `
import json
from app import create_app
from flask import render_template
app = create_app({'TESTING': True})
with app.test_request_context():
    print(json.dumps({section: render_template('personal.html', section=section, order_id='${orderId}' if section == 'order' else '')
                      for section in ('overview', 'pay', 'purchases', 'order')}))
`], { encoding: 'utf8' }));
const source = ['signin-video.mjs', 'sidebar-session.mjs', 'payment-history.mjs', 'personal-overview.mjs', 'payments-personal.js'].map(file =>
  readFileSync(`static/js/${file}`, 'utf8').replace(/^import .*;\r?\n/gm, '').replace('export function', 'function')
).join('\n');

test('Personal renders separate connection and payment capsules on the dashboard and payment return', () => {
  for (const section of ['overview', 'order']) {
    const { document } = parseHTML(html[section]);
    assert.equal(document.querySelectorAll('[data-workspace-island]').length, 2);
    assert.ok(document.querySelector('[data-workspace-island=connection] #personal-connection-island[hidden]'));
    assert.ok(document.querySelector('[data-workspace-island=payment] #personal-payment-island[hidden]'));
    assert.equal(document.querySelector('[data-network-status]'), null);
  }
});

async function personalPage(paymentRequest, { section = 'order', signedIn = true, signInWithPopup, search = '' } = {}) {
  const { window, document } = parseHTML(html[section]);
  const get = id => document.getElementById(id);
  const navigations = [];
  const historyChanges = [];
  const notices = [];
  document.addEventListener('iros:purchase-confirmed', event => notices.push(event.detail.total));
  document.addEventListener('iros:payment-issue', event => notices.push(event.detail.message));
  const timeouts = new Map();
  let signIn, poll;
  const welcomeVideo = document.querySelector('#personal-signin-media video');
  if (welcomeVideo) welcomeVideo.pause = () => {};
  vm.runInNewContext(source, {
    window, document, AbortController, URLSearchParams, language, locale, t, paymentRequest, CustomEvent: window.CustomEvent,
    paymentMoney: cents => `$${cents / 100}`, amount: cents => `$${cents / 100}`, createRoniToast: () => () => {},
    ResizeObserver: class { observe() {} }, drawOverviewChart() {}, renderOverviewRows() {},
    date: key => new Date(key + 'T00:00:00Z'), countFormat: new Intl.NumberFormat(locale),
    dateFormat: new Intl.DateTimeFormat(locale, { timeZone: 'UTC' }), percent: new Intl.NumberFormat(locale, { style: 'percent' }),
    timeLabel: String,
    getFirebaseContext: async () => ({}), getAuth: () => ({}), onAuthStateChanged: (_, callback) => { signIn = callback; },
    onIdTokenChanged() {},
    GoogleAuthProvider: class {}, googleSignInError, signInWithPopup,
    location: { origin, search, pathname: section === 'order' ? '/pay/' + orderId : '/personal/' + section, assign: path => navigations.push(path) },
    history: { replaceState: (...args) => historyChanges.push(args.at(-1)) },
    matchMedia: () => ({ matches: false, addEventListener() {} }), BREAKPOINTS: { lg: '64rem' },
    setTimeout(callback) { const key = Symbol(); timeouts.set(key, callback); return key; },
    clearTimeout: key => timeouts.delete(key), setInterval: callback => { poll = callback; }, clearInterval() {},
  });
  await settle();
  await signIn(signedIn ? { uid: 'test-buyer' } : null);
  await settle();
  return { get, navigations, historyChanges, notices, signIn, poll, expireReads: () => timeouts.forEach(callback => callback()) };
}

test('Personal explains when Firebase rejects the host or the Google window closes', async () => {
  const authErrors = ['auth/unauthorized-domain', 'auth/popup-closed-by-user'];
  const { get } = await personalPage(async () => ({ orders: [] }), {
    section: 'overview',
    signedIn: false,
    signInWithPopup: async () => { throw Object.assign(new Error('Firebase error'), { code: authErrors.shift() }); },
  });
  const login = get('buyer-login');
  login.click();
  await settle();
  assert.match(get('payment-status').textContent, /dominios autorizados de Firebase Authentication/);
  assert.equal(login.disabled, false);
  login.click();
  await settle();
  assert.match(get('payment-status').textContent, /La ventana de Google se cerró/);
  assert.equal(login.disabled, false);
});

test('Personal announces a confirmed payment or verification issue only when the order changes', async () => {
  let status = 'processing';
  const buyer = await personalPage(async () => ({ ...order, status }));
  assert.deepEqual(buyer.notices, []);
  status = 'verification_required';
  await buyer.poll();
  await buyer.poll();
  assert.deepEqual(buyer.notices, ['El pago requiere verificación']);
  status = 'paid';
  await buyer.poll();
  await buyer.poll();
  assert.deepEqual(buyer.notices, ['El pago requiere verificación', 9000]);
  const revisited = await personalPage(async () => ({ ...order, status: 'paid' }));
  assert.deepEqual(revisited.notices, []);
});

test('Personal selects purchase periods and clears dashboard and table data on sign-out', async () => {
  const today = { key: 9, orders: 2, total: 12000, largest: 9000 };
  const week = { ...today, key: '2026-11-29', orders: 3, total: 18500 };
  const result = {
    orders: [{ ...order, paid: 1795964400 }],
    summary: { date: week.key, periods: { today: [today], week: [week] }, comparison: { today: 10000, week: 0 } },
  };
  const { get, signIn } = await personalPage(async () => result, { section: 'overview' });
  assert.equal(get('personal-purchase-total').textContent, '$120');
  assert.equal(get('personal-purchase-count').textContent, '2');
  assert.equal(get('personal-purchase-average').textContent, '$60');
  assert.equal(get('personal-purchase-maximum').textContent, '$90');
  assert.match(get('purchase-recent').textContent, /2 × Café/);
  const period = get('personal-dashboard').querySelector('[data-overview-period="week"]');
  period.click();
  assert.equal(period.getAttribute('aria-pressed'), 'true');
  assert.equal(get('personal-purchase-total').textContent, '$185');
  assert.equal(get('personal-purchase-count').textContent, '3');
  await signIn(null);
  assert.equal(get('personal-purchase-total').textContent, '—');
  assert.doesNotMatch(get('purchase-history').textContent, /Café/);
});

test('a five-digit code opens the order for review without starting checkout', async () => {
  const requests = [];
  const { get, navigations } = await personalPage(async (path, body) => {
    requests.push([path, body.code]);
    if (body.code === '00000') throw new Error('El código no está disponible.');
    return { id: orderId };
  }, { section: 'pay' });
  const submit = () => get('order-code-form').dispatchEvent(new Event('submit', { cancelable: true }));
  get('order-code').value = '1234';
  submit();
  assert.deepEqual(requests, []);
  assert.match(get('order-code-status').textContent, /cinco dígitos/);
  get('order-code').value = '00000';
  submit();
  await settle();
  assert.match(get('order-code-status').textContent, /no está disponible/);
  assert.deepEqual(navigations, []);
  assert.equal(get('order-code-submit').disabled, false);
  get('order-code').value = '01234';
  submit();
  await settle();
  assert.deepEqual(requests, [['/orders/redeem-code', '00000'], ['/orders/redeem-code', '01234']]);
  assert.deepEqual(navigations, ['/pay/' + orderId]);
});

test('checkout waits for the buyer to review and click', async () => {
  const requests = [];
  let paid = false;
  const buyer = await personalPage(async (path, body) => {
    requests.push(path);
    if (body) {
      assert.deepEqual(JSON.parse(JSON.stringify(body)), {});
      paid = true;
      return { status: 'paid' };
    }
    return { ...order, status: paid ? 'paid' : 'open' };
  });
  assert.equal(buyer.get('payment-summary').hidden, false);
  assert.match(buyer.get('payment-items').textContent, /2 × Café/);
  assert.equal(buyer.get('payment-total').textContent, '$90');
  assert.equal(buyer.get('payment-pay').disabled, false);
  assert.deepEqual(requests, [orderPath]);
  buyer.get('payment-pay').click();
  await settle();
  assert.deepEqual(requests, [orderPath, orderPath + '/checkout', orderPath]);
  assert.equal(buyer.get('payment-pay').textContent, 'Pago confirmado');
  assert.deepEqual(buyer.navigations, []);
});

test('a pending PayPal capture can be checked within the order', async () => {
  const requests = [];
  let status = 'processing';
  const page = await personalPage(async path => {
    requests.push(path);
    if (path === orderPath) return { ...order, status };
    assert.equal(path, orderPath + '/capture');
    status = 'paid';
    return { status };
  });
  assert.match(page.get('payment-order-status').textContent, /PayPal está procesando/);
  assert.equal(page.get('payment-pay').textContent, 'Verificar pago en PayPal');
  page.get('payment-pay').click();
  await settle();
  assert.equal(requests.filter(path => path.endsWith('/capture')).length, 1);
  assert.deepEqual(page.navigations, []);
  assert.equal(page.get('payment-pay').textContent, 'Pago confirmado');
});

test('a failed order shows its error and keeps the purchase history link available', async () => {
  const { get } = await personalPage(async path => {
    if (path === orderPath) throw new Error('No encontramos esta orden.');
    assert.fail('Unexpected payment request: ' + path);
  });
  assert.equal(get('payment-summary').hidden, true);
  assert.equal(get('payment-order-status').textContent, 'No encontramos esta orden.');
  assert.ok(get('personal-dashboard').querySelector('a[href="/personal/purchases"]'));
});

test('a stalled order times out and can recover on the next refresh', async () => {
  let stalledSignal;
  const buyer = await personalPage(async (path, _, signal) => {
    if (path !== orderPath) assert.fail('Unexpected payment request: ' + path);
    if (stalledSignal) return order;
    stalledSignal = signal;
    return new Promise(() => {});
  });
  assert.match(buyer.get('payment-order-status').textContent, /Cargando la orden/);
  buyer.expireReads();
  await settle();
  assert.equal(stalledSignal.aborted, true);
  assert.match(buyer.get('payment-order-status').textContent, /tardó demasiado/);
  await buyer.poll();
  assert.equal(buyer.get('payment-summary').hidden, false);
  assert.equal(buyer.get('payment-pay').disabled, false);
});

test('a direct purchase-history visit waits for Firebase and clears data when the session ends', async () => {
  const requests = [];
  const buyer = await personalPage(async path => {
    requests.push(path);
    return { orders: [{ ...order, paid: 1795964400 }] };
  }, { section: 'purchases', signedIn: false });
  assert.equal(buyer.get('personal-dashboard').hidden, true);
  assert.equal(buyer.get('buyer-login').disabled, false);
  assert.deepEqual(requests, []);
  await buyer.signIn({ uid: 'test-buyer' });
  await settle();
  assert.equal(buyer.get('personal-dashboard').hidden, false);
  assert.equal(buyer.get('personal-access').hidden, true);
  assert.equal(buyer.get('personal-history-badge').textContent, '1 pago');
  assert.equal(buyer.get('personal-purchase-count').closest('[data-route-path]').hidden, true);
  assert.deepEqual(requests, ['/history/purchases']);
  await buyer.signIn(null);
  assert.equal(buyer.get('personal-dashboard').hidden, true);
  assert.equal(buyer.get('personal-history-badge').textContent, '');
});

test('an unlinked buyer can approve the order in Sandbox, including after cancellation', async () => {
  const approval = 'https://www.sandbox.paypal.com/checkoutnow?token=PAYPALORDER';
  const requests = [];
  const buyer = await personalPage(async (path, body) => {
    requests.push(path);
    if (path === orderPath) return { ...order, status: 'awaiting_approval' };
    assert.equal(path, orderPath + '/checkout');
    assert.deepEqual(JSON.parse(JSON.stringify(body)), {});
    return { status: 'awaiting_approval', url: approval };
  }, { search: '?paypal_cancelled=1&token=PAYPALORDER' });
  assert.deepEqual(buyer.historyChanges, ['/pay/' + orderId]);
  assert.deepEqual(requests, [orderPath]);
  assert.match(buyer.get('payment-checkout-status').textContent, /Cancelaste el pago/);
  assert.deepEqual(buyer.notices, ['Cancelaste el pago en PayPal']);
  buyer.get('payment-pay').click();
  await settle();
  assert.deepEqual(buyer.navigations, [approval]);
});

test('returning from PayPal waits for the signed-in buyer to confirm the payment in IROS', async () => {
  const requests = [];
  let ready = false;
  let paid = false;
  const buyer = await personalPage(async (path, body) => {
    requests.push(path);
    if (path === orderPath) return { ...order, status: paid ? 'paid' : ready ? 'ready_to_confirm' : 'awaiting_approval' };
    if (path === orderPath + '/checkout') {
      assert.deepEqual(JSON.parse(JSON.stringify(body)), { paypalOrder: 'PAYPALORDER' });
      ready = true;
      return { status: 'ready_to_confirm' };
    }
    assert.equal(path, orderPath + '/capture');
    assert.deepEqual(JSON.parse(JSON.stringify(body)), {});
    paid = true;
    return { status: 'paid' };
  }, { search: '?paypal_checkout=1&token=PAYPALORDER&PayerID=TEST', signedIn: false });
  assert.deepEqual(requests, []);
  await buyer.signIn({ uid: 'test-buyer' });
  await settle();
  assert.equal(requests.filter(path => path.endsWith('/checkout')).length, 1);
  assert.equal(requests.filter(path => path.endsWith('/capture')).length, 0);
  assert.deepEqual(buyer.historyChanges, ['/pay/' + orderId]);
  assert.equal(buyer.get('payment-pay').textContent, 'Confirmar pago en IROS');
  buyer.get('payment-pay').click();
  await settle();
  assert.equal(requests.filter(path => path.endsWith('/capture')).length, 1);
  assert.equal(buyer.get('personal-page-title').textContent, 'Pago confirmado');
  assert.deepEqual(buyer.notices, [9000]);
  assert.equal(buyer.get('payment-success').hidden, false);
  assert.equal(buyer.get('payment-pay').hidden, true);
});
