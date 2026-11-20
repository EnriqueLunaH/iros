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

const orderId = 'a'.repeat(32);
const orderPath = '/orders/' + orderId;
const origin = 'https://iros.example';
const order = { items: [{ name: 'Café', quantity: 2, unitAmount: 4500 }], total: 9000, status: 'open' };
const html = JSON.parse(execFileSync(resolve('.venv/Scripts/python.exe'), ['-X', 'utf8', '-c', `
import json
from app import create_app
from flask import render_template
app = create_app({'TESTING': True})
with app.test_request_context():
    print(json.dumps([render_template('personal.html', order_id=order_id, connect_return=False)
                      for order_id in ('', '${orderId}')]))
`], { encoding: 'utf8' }));
const source = readFileSync('static/js/payments-personal.js', 'utf8').replace(/^import .*;\r?\n/gm, '');

async function personalPage(paymentRequest, { showOrder = true, signedIn = true, signInWithPopup } = {}) {
  const { window, document } = parseHTML(html[Number(showOrder)]);
  const get = id => document.getElementById(id);
  const navigations = [];
  const timeouts = new Map();
  const stopped = [];
  let signIn, poll, scan;
  const video = get('scan-video');
  video.play = async () => {};
  video.readyState = 2;
  if (!showOrder) document.querySelector('#personal-signin-media video').pause = () => {};
  const createElement = document.createElement.bind(document);
  document.createElement = (...args) => {
    const element = createElement(...args);
    if (args[0] === 'canvas') element.getContext = () => ({ drawImage() {}, getImageData: () => ({}) });
    return element;
  };

  vm.runInNewContext(source, {
    window, document, AbortController, URLSearchParams, paymentLink, paymentRequest,
    paymentMoney: cents => `$${cents / 100}`, renderPaymentHistory() {}, createRoniToast: () => () => {},
    getFirebaseContext: async () => ({}), getAuth: () => ({}), onAuthStateChanged: (_, callback) => { signIn = callback; },
    GoogleAuthProvider: class {}, googleSignInError, signInWithPopup,
    location: { origin, search: '', assign: path => navigations.push(path) },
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
  return { get, navigations, stopped, scan: () => scan(250), poll, expireReads: () => timeouts.forEach(callback => callback()) };
}

test('Personal explains when Firebase rejects the host or the Google window closes', async () => {
  const authErrors = ['auth/unauthorized-domain', 'auth/popup-closed-by-user'];
  const { get } = await personalPage(async () => ({ orders: [] }), {
    showOrder: false,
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
  const scanner = await personalPage(async () => ({ orders: [] }), { showOrder: false });
  scanner.get('scan-start').click();
  await settle();
  scanner.scan();
  assert.equal(scanner.stopped.length, 1);
  assert.equal(scanner.get('scan-video').hidden, true);
  assert.match(scanner.get('scan-status').textContent, /QR reconocido/);
  assert.deepEqual(scanner.navigations, ['/pay/' + orderId]);

  const requests = [];
  const checkoutUrl = 'https://checkout.stripe.com/c/pay/test';
  const buyer = await personalPage(async (path, body) => {
    requests.push(path);
    if (body) return { url: checkoutUrl };
    if (path === orderPath) return order;
    throw new Error('No se pudo consultar el historial.');
  });
  assert.equal(buyer.get('payment-summary').hidden, false);
  assert.match(buyer.get('payment-items').textContent, /2 × Café/);
  assert.equal(buyer.get('payment-total').textContent, '$90');
  assert.match(buyer.get('purchase-history-status').textContent, /No se pudo consultar el historial/);
  assert.equal(buyer.get('personal-last-purchase').textContent, 'Historial no disponible');
  assert.equal(buyer.get('payment-pay').disabled, false);
  assert.deepEqual(buyer.navigations, []);
  buyer.get('payment-pay').click();
  await settle();
  assert.equal(requests.at(-1), orderPath + '/checkout');
  assert.deepEqual(buyer.navigations, [checkoutUrl]);
});

test('a saved test card pays the order in place after the buyer clicks', async () => {
  const requests = [];
  let paid = false;
  const page = await personalPage(async path => {
    requests.push(path);
    if (path === '/buyer/card') return { card: { brand: 'visa', last4: '4242' } };
    if (path === orderPath) return { ...order, status: paid ? 'paid' : 'open' };
    if (path === orderPath + '/saved-payment') {
      paid = true;
      return { paid: true };
    }
    return { orders: [] };
  });
  assert.match(page.get('payment-method-note').textContent, /4242/);
  assert.equal(page.get('payment-alternate').hidden, false);
  assert.ok(!requests.includes(orderPath + '/saved-payment'));
  page.get('payment-pay').click();
  await settle();
  assert.ok(requests.includes(orderPath + '/saved-payment'));
  assert.deepEqual(page.navigations, []);
  assert.equal(page.get('payment-pay').textContent, 'Pago confirmado');
  assert.equal(page.get('payment-pay').disabled, true);
});

test('a failed order shows its error and still loads the purchase history', async () => {
  const { get } = await personalPage(async path => {
    if (path === orderPath) throw new Error('No encontramos esta orden.');
    return { orders: [] };
  });
  assert.equal(get('payment-summary').hidden, true);
  assert.equal(get('payment-status').textContent, 'No encontramos esta orden.');
  assert.equal(get('personal-last-purchase').textContent, 'Aún no tienes compras');
  assert.equal(get('personal-purchase-count').textContent, '0');
});

test('a stalled order times out and can recover on the next refresh', async () => {
  let stalledSignal;
  const buyer = await personalPage(async (path, _, signal) => {
    if (path !== orderPath) return { orders: [] };
    if (stalledSignal) return order;
    stalledSignal = signal;
    return new Promise(() => {});
  });
  assert.equal(buyer.get('personal-last-purchase').textContent, 'Aún no tienes compras');
  assert.match(buyer.get('payment-status').textContent, /Cargando la orden/);
  buyer.expireReads();
  await settle();
  assert.equal(stalledSignal.aborted, true);
  assert.match(buyer.get('payment-status').textContent, /tardó demasiado/);
  await buyer.poll();
  assert.equal(buyer.get('payment-summary').hidden, false);
  assert.equal(buyer.get('payment-pay').disabled, false);
});
