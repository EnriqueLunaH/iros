import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate as settle } from 'node:timers/promises';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';
import { t, locale } from '../static/js/i18n.mjs';

const source = ['app-check-debug.mjs', 'payment-client.js'].map(file =>
  readFileSync(new URL(`../static/js/${file}`, import.meta.url), 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '')
).join('\n');

function businessPage({ search = '', attested = true, inventoryPending = false } = {}) {
  const { window, document } = parseHTML(`
    <main id="business-shell" data-active-section="settings">
      <div id="workspace">
        <details id="app-check-debug" hidden>
          <p data-app-check-local></p><div data-app-check-lan></div>
          <p data-app-check-registration hidden><a data-app-check-console></a><code data-app-check-app-id></code></p>
        </details>
        <p id="paypal-account-status"></p><p id="charge-paypal-status"></p>
        <a id="paypal-settings-link"></a><div id="sales-history"></div>
        <div id="paypal-merchant"><code id="paypal-merchant-id"></code></div>
        <button id="paypal-seller-link"></button>
      </div>
    </main>
  `);
  const config = { firebase: { appId: 'app-id', projectId: 'iros-test' }, appCheckDebug: true, appCheckDebugLan: true };
  const user = { uid: 'seller', getIdToken: async () => 'auth-token' };
  const paths = [], historyChanges = [], navigations = [], sales = [], confirmations = [];
  const order = { id: 'order-test', status: 'paid', paid: 1732800000, total: 1200, items: [] };
  const orders = [order];
  document.addEventListener('iros:sales-history', event => sales.push(event.detail));
  document.addEventListener('iros:sale-confirmed', event => confirmations.push(event.detail));
  const merchantId = 'TESTMERCHANT1';
  const paypal = 'https://www.sandbox.paypal.com/merchantonboarding';
  let linked = false, poll, inventoryRequests = 0;
  vm.runInNewContext(source + '\nshowDebugRegistration(config, { expand: false }); initBusinessPayments({ showFeedback() {} });', {
    window, document, t, locale, config, URLSearchParams, AbortSignal, CustomEvent: window.CustomEvent,
    getFirebaseContext: async () => ({ config }), getAuth: () => ({ currentUser: user }),
    async getToken() {
      if (!attested) throw Object.assign(new Error('App attestation failed.'), {
        code: 'appCheck/fetch-status-error', customData: { httpStatus: 403 },
      });
      return { token: 'app-check-token' };
    },
    async fetch(path, options) {
      assert.equal(options.headers['X-Firebase-AppCheck'], 'app-check-token');
      paths.push(path);
      let result;
      switch (path) {
        case '/api/payments/account/complete':
          assert.deepEqual(JSON.parse(options.body), { state: 'state', merchantId });
          linked = true;
          result = { ready: true, merchantId, canLink: false };
          break;
        case '/api/payments/account':
          result = { ready: linked, merchantId: linked ? merchantId : null, canLink: !linked };
          break;
        case '/api/payments/account/link': result = { url: paypal }; break;
        case '/api/payments/history/sales': result = { orders, inventoryPending }; break;
        case '/api/payments/inventory/sync':
          assert.equal(options.method, 'POST');
          assert.ok(options.signal);
          if (++inventoryRequests === 1) throw Error('Firestore unavailable');
          inventoryPending = false;
          result = { synced: true };
          break;
        default: assert.fail(`Unexpected payment request: ${path}`);
      }
      return { ok: true, json: async () => result };
    },
    location: { search, pathname: '/business/settings', assign: url => navigations.push(url) },
    history: { replaceState: (_, __, url) => historyChanges.push(url) },
    setInterval: callback => { poll = callback; }, clearInterval() {},
  });
  document.dispatchEvent(new window.CustomEvent('iros:auth', { detail: { uid: user.uid } }));
  return { get: id => document.getElementById(id), verify: () => { attested = true; }, poll, paths, historyChanges, navigations, merchantId, paypal, sales, order, orders, confirmations,
    confirm: window.irosPayments.confirmPayment };
}

test('App Check rejection opens registration once and the seller can link once Firebase accepts the browser', async () => {
  const page = businessPage({ attested: false });
  const panel = page.get('app-check-debug');
  const connect = page.get('paypal-seller-link');
  await settle();
  assert.equal(panel.open, true);
  assert.equal(connect.disabled, true);
  assert.deepEqual(page.paths, []);
  panel.open = false;
  await page.poll();
  assert.equal(panel.open, false);

  page.verify();
  await page.poll();
  assert.equal(connect.disabled, false);
  connect.click();
  await settle();
  assert.deepEqual(page.navigations, [page.paypal]);
});

test('a successful Sandbox seller return clears the URL and shows the linked merchant', async () => {
  const page = businessPage({ search: '?paypal_link=state&merchantIdInPayPal=TESTMERCHANT1' });
  await settle();
  await page.poll();

  assert.equal(page.paths.filter(path => path.endsWith('/account/complete')).length, 1);
  assert.deepEqual(page.historyChanges, ['/business/settings#paypal-payments']);
  assert.equal(page.get('paypal-merchant-id').textContent, page.merchantId);
  assert.equal(page.get('paypal-seller-link').hidden, true);
  assert.match(page.get('paypal-account-status').textContent, /Cobros de prueba de PayPal habilitados/);
  assert.equal(page.sales[0].message, 'Cargando ventas…');
  assert.equal(page.sales.at(-1).orders[0], page.order);
});

test('new payments report the confirmed amount once across history and the active checkout', async () => {
  const page = businessPage();
  await settle();
  assert.deepEqual(page.confirmations, []);
  page.orders.unshift({ ...page.order, id: 'new-from-history', total: 45000 });
  await page.poll();
  page.confirm('new-from-history', 45000);
  page.confirm('new-from-checkout', 7525);
  page.orders.unshift({ ...page.order, id: 'new-from-checkout', total: 7525 });
  await page.poll();
  assert.deepEqual(page.confirmations.map(({ id, total }) => [id, total]), [
    ['new-from-history', 45000],
    ['new-from-checkout', 7525],
  ]);
});

test('Business retries queued inventory adjustments even for sales paid before it opened', async () => {
  const page = businessPage({ inventoryPending: true });
  await settle();
  assert.equal(page.sales.at(-1).orders[0], page.order);
  await page.poll();
  await page.poll();
  assert.equal(page.paths.filter(path => path.endsWith('/inventory/sync')).length, 2);
  assert.deepEqual(page.confirmations, []);
});
