import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setImmediate as settle } from 'node:timers/promises';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';
import { paymentLink } from '../static/js/payment-link.mjs';
import { googleSignInError } from '../static/js/google-sign-in-error.mjs';
import { language, locale, t } from '../static/js/i18n.mjs';

const orderId = 'a'.repeat(32);
const orderPath = '/orders/' + orderId;
const origin = 'https://iros.example';
const order = { items: [{ name: 'Café', quantity: 2, unitAmount: 4500 }], total: 9000, status: 'open', walletLinked: true, canPay: true };
const python = process.env.IROS_TEST_PYTHON || (process.platform === 'win32' ? resolve('.venv/Scripts/python.exe') : 'python3');
const html = JSON.parse(execFileSync(python, ['-X', 'utf8', '-c', `
import json
from app import create_app
from flask import render_template
app = create_app({'TESTING': True})
with app.test_request_context():
    print(json.dumps({section: render_template('personal.html', section=section, order_id='${orderId}' if section == 'order' else '')
                      for section in ('overview', 'scan', 'purchases', 'payment-methods', 'order')}))
`], { encoding: 'utf8' }));
const source = ['signin-video.mjs', 'payments-personal.js'].map(file =>
  readFileSync(`static/js/${file}`, 'utf8').replace(/^import .*;\r?\n/gm, '').replace('export function', 'function')
).join('\n');

async function personalPage(paymentRequest, { section = 'order', signedIn = true, signInWithPopup, search = '' } = {}) {
  const { window, document } = parseHTML(html[section]);
  const get = id => document.getElementById(id);
  const navigations = [];
  const historyChanges = [];
  const timeouts = new Map();
  const stopped = [];
  let signIn, poll, scan;
  const video = get('scan-video');
  if (video) {
    video.play = async () => {};
    video.readyState = 2;
  }
  const welcomeVideo = document.querySelector('#personal-signin-media video');
  if (welcomeVideo) welcomeVideo.pause = () => {};
  const createElement = document.createElement.bind(document);
  document.createElement = (...args) => {
    const element = createElement(...args);
    if (args[0] === 'canvas') element.getContext = () => ({ drawImage() {}, getImageData: () => ({}) });
    return element;
  };

  vm.runInNewContext(source, {
    window, document, AbortController, URLSearchParams, collectCheckoutMetadata: async () => 'a'.repeat(32), language, locale, t, paymentLink, paymentRequest,
    paymentMoney: cents => `$${cents / 100}`, renderPaymentHistory() {}, createRoniToast: () => () => {},
    getFirebaseContext: async () => ({}), getAuth: () => ({}), onAuthStateChanged: (_, callback) => { signIn = callback; },
    onIdTokenChanged() {},
    GoogleAuthProvider: class {}, googleSignInError, signInWithPopup,
    location: { origin, search, pathname: section === 'order' ? '/pay/' + orderId : '/personal/' + section, assign: path => navigations.push(path) },
    history: { replaceState: (...args) => historyChanges.push(args.at(-1)) },
    matchMedia: () => ({ matches: false, addEventListener() {} }), BREAKPOINTS: { lg: '64rem' },
    setTimeout(callback) { const key = Symbol(); timeouts.set(key, callback); return key; },
    clearTimeout: key => timeouts.delete(key), setInterval: callback => { poll = callback; }, clearInterval() {},
    requestAnimationFrame: callback => { scan = callback; }, cancelAnimationFrame() {},
    navigator: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => stopped.push(true) }] }) } },
    jsQR: () => ({ data: origin + '/pay/' + orderId }),
  });
  await settle();
  await signIn(signedIn ? { uid: 'test-buyer' } : null);
  await settle();
  return { get, navigations, historyChanges, stopped, signIn, scan: () => scan(250), poll, expireReads: () => timeouts.forEach(callback => callback()) };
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

test('a recognized QR stops the camera and opens the order; checkout waits for a click', async () => {
  const scanner = await personalPage(async () => assert.fail('The scanner does not need payment data'), { section: 'scan' });
  scanner.get('scan-start').click();
  await settle();
  scanner.scan();
  assert.equal(scanner.stopped.length, 1);
  assert.equal(scanner.get('scan-video').hidden, true);
  assert.match(scanner.get('scan-status').textContent, /QR reconocido/);
  assert.deepEqual(scanner.navigations, ['/pay/' + orderId]);

  const requests = [];
  let paid = false;
  const buyer = await personalPage(async (path, body) => {
    requests.push(path);
    if (body) {
      assert.deepEqual(JSON.parse(JSON.stringify(body)), { clientMetadataId: 'a'.repeat(32) });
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

test('a Wallet return links the current account without submitting the purchase', async () => {
  const requests = [];
  let linked = false;
  const page = await personalPage(async (path, body) => {
    requests.push(path);
    if (path === orderPath) return { ...order, walletLinked: linked };
    assert.equal(path, '/wallet/complete');
    assert.deepEqual(JSON.parse(JSON.stringify(body)), { state: 'application-state' });
    linked = true;
    return { linked };
  }, { search: '?wallet_link=application-state&token=DEMO', signedIn: false });

  assert.deepEqual(requests, []);
  await page.signIn({ uid: 'test-buyer' });
  await settle();
  assert.ok(linked);
  assert.ok(requests.includes('/wallet/complete'));
  assert.ok(!requests.includes(orderPath + '/checkout'));
  assert.deepEqual(page.historyChanges, ['/pay/' + orderId + '?wallet_link=application-state', '/pay/' + orderId]);
  assert.equal(page.get('payment-pay').disabled, false);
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
    return { orders: [order] };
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

test('an unlinked buyer can still choose to link a Wallet from the QR', async () => {
  const requests = [];
  const url = 'https://www.sandbox.paypal.com/agreements/approve?ba_token=wallet';
  const buyer = await personalPage(async (path, body) => {
    requests.push(path);
    if (path === orderPath) return { ...order, walletLinked: false };
    assert.equal(path, '/wallet/link');
    assert.equal(body.orderId, orderId);
    return { url };
  }, { search: '?wallet_link=application-state&cancelled=1' });
  assert.deepEqual(requests, [orderPath]);
  assert.deepEqual(buyer.historyChanges, ['/pay/' + orderId]);
  assert.equal(buyer.get('payment-pay').disabled, false);
  assert.equal(buyer.get('order-wallet-link').hidden, false);
  buyer.get('order-wallet-link').click();
  await settle();
  assert.deepEqual(buyer.navigations, [url]);
});

test('an unlinked buyer can approve the order in Sandbox, including after cancellation', async () => {
  const approval = 'https://www.sandbox.paypal.com/checkoutnow?token=PAYPALORDER';
  const requests = [];
  const buyer = await personalPage(async (path, body) => {
    requests.push(path);
    if (path === orderPath) return { ...order, walletLinked: false, status: 'awaiting_approval' };
    assert.equal(path, orderPath + '/checkout');
    assert.deepEqual(JSON.parse(JSON.stringify(body)), {});
    return { status: 'awaiting_approval', url: approval };
  }, { search: '?paypal_cancelled=1&token=PAYPALORDER' });
  assert.deepEqual(buyer.historyChanges, ['/pay/' + orderId]);
  assert.deepEqual(requests, [orderPath]);
  assert.match(buyer.get('payment-checkout-status').textContent, /Cancelaste el pago/);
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
    if (path === orderPath) return { ...order, walletLinked: false, status: paid ? 'paid' : ready ? 'ready_to_confirm' : 'awaiting_approval' };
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
  assert.equal(buyer.get('payment-success').hidden, false);
  assert.equal(buyer.get('payment-pay').hidden, true);
});

test('the payment method view shows the linkage for the signed-in buyer', async () => {
  const page = await personalPage(async path => {
    assert.equal(path, '/wallet');
    return { linked: true, canLink: true };
  }, { section: 'payment-methods' });
  assert.match(page.get('buyer-payment-title').textContent, /PayPal Sandbox/);
  assert.match(page.get('paypal-wallet-status').textContent, /Wallet de PayPal está vinculada/);
  assert.equal(page.get('paypal-wallet-link').hidden, true);
});
