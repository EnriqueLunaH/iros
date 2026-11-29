import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate as settle } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';
import { parseHTML } from 'linkedom';
import { locale } from '../static/js/i18n.mjs';

const source = ['workspace-island.mjs', 'network-status.mjs'].map(file =>
  readFileSync(new URL('../static/js/' + file, import.meta.url), 'utf8')
    .replace(/^import .*;\r?\n/gm, '').replace(/^export /m, '')
).join('\n');
const indicator = `<div data-network-status="checking" role="status">
  <span data-network-icon="checking"></span><span data-network-icon="online" hidden></span>
  <span data-network-icon="offline" hidden></span><span data-network-label>Verificando conexión…</span>
</div>`;

const islandMarkup = (id, kind) => `<div data-workspace-island="${kind}"><div id="${id}-island" data-island-visual hidden>
  <div class="workspace-island-pill"><div class="workspace-island-content">
  <span data-island-icon="offline" hidden></span><span data-island-icon="online" hidden></span>
  <span data-island-icon="payment-received" hidden></span><span data-island-icon="payment-warning" hidden></span>
  <span data-island-icon="catalog-synced" hidden></span><span data-island-icon="catalog-sync-warning" hidden></span>
  <span data-island-label></span></div></div></div><p id="${id}-announcement" data-island-announcement role="status"></p></div>`;

function fixture({ online = true, fetch, island = false, personal = false } = {}) {
  const markup = personal ? islandMarkup('personal-connection', 'connection') + islandMarkup('personal-payment', 'payment') :
    island ? islandMarkup('business', 'combined') : `<header>${indicator}</header><aside>${indicator}</aside>`;
  const { document, window } = parseHTML(`<html><body>${markup}
    <script id="iros-network" data-worker-url="/offline-worker.js?lang=es"></script></body></html>`);
  const probes = [], registrations = [], states = [];
  let dismiss;
  window.matchMedia = () => ({ matches: true });
  document.addEventListener('iros:network', event => states.push(event.detail.state));
  let check;
  const navigator = { onLine: online, serviceWorker: { async register(url) { registrations.push(url); } } };
  runInNewContext(source, { document, window, navigator, CustomEvent: window.CustomEvent, AbortController, AbortSignal,
    locale, t: (text, value) => text.replace('{0}', value),
    async fetch(url, options) {
      probes.push(options.signal);
      if (fetch) return fetch(url, options);
      if (!navigator.onLine) throw new TypeError('Network unreachable');
      return { status: 200 };
    },
    setInterval(callback) { check = callback; },
    setTimeout(callback, delay) {
      assert.equal(delay, 3200);
      dismiss = callback;
      return 1;
    },
    clearTimeout() { dismiss = undefined; },
  });
  return {
    probes, registrations, states, check, document,
    dismiss() {
      assert.ok(dismiss);
      const complete = dismiss;
      dismiss = undefined;
      complete();
    },
    emit(name, detail) { document.dispatchEvent(new window.CustomEvent(name, { detail })); },
    setOnline(connected) {
      navigator.onLine = connected;
      window.dispatchEvent(new window.Event(connected ? 'online' : 'offline'));
    },
    expectStatus(state, visibleIcon, text) {
      for (const item of document.querySelectorAll('[data-network-status]')) {
        assert.equal(item.dataset.networkStatus, state);
        assert.equal(item.querySelector('[data-network-label]').textContent, text);
        assert.equal(item.title, text);
        assert.deepEqual([...item.querySelectorAll('[data-network-icon]:not([hidden])')]
          .map(icon => icon.dataset.networkIcon), [visibleIcon]);
      }
    },
  };
}

test('catalog sync uses the Business island and is cleared when the owner changes', async () => {
  const f = fixture({ island: true });
  await settle();
  const island = f.document.querySelector('#business-island');
  f.emit('iros:auth', { uid: 'owner' });
  f.emit('iros:catalog-sync', { uid: 'other', success: true });
  assert.equal(island.hidden, true);
  f.emit('iros:catalog-sync', { uid: 'owner', success: true });
  assert.equal(island.hidden, false);
  assert.equal(island.querySelector('[data-island-icon="catalog-synced"]').hidden, false);
  assert.match(f.document.querySelector('#business-announcement').textContent, /ya están en la nube/);
  f.emit('iros:auth', { uid: 'other' });
  assert.equal(island.hidden, true);
  f.emit('iros:catalog-sync', { uid: 'other', success: false });
  assert.equal(island.querySelector('[data-island-icon="catalog-sync-warning"]').hidden, false);
  assert.match(f.document.querySelector('#business-announcement').textContent, /no se sincronizaron/);
});

test('opening with no network immediately shows the offline icon, then verifies internet on reconnect', async () => {
  const f = fixture({ online: false });
  assert.deepEqual(f.registrations, ['/offline-worker.js?lang=es']);
  f.expectStatus('offline', 'offline', 'Sin conexión');
  f.setOnline(true);
  f.expectStatus('checking', 'checking', 'Verificando conexión…');
  await settle();
  f.expectStatus('online', 'online', 'Con conexión');
  f.setOnline(false);
  f.expectStatus('offline', 'offline', 'Sin conexión');
  await settle();
  f.expectStatus('offline', 'offline', 'Sin conexión');
});

test('Business announces only confirmed transitions and hides each notice after the hold', async () => {
  let reachable = true;
  const f = fixture({ island: true, fetch: async () => ({ status: reachable ? 200 : 503 }) });
  const island = f.document.getElementById('business-island');
  const announcement = f.document.getElementById('business-announcement');
  const internetState = () => f.document.documentElement.dataset.internetState;
  assert.equal(internetState(), 'checking');
  await settle();
  assert.equal(internetState(), 'online');
  assert.equal(island.hidden, true);
  assert.equal(announcement.textContent, '');

  reachable = false;
  await f.check();
  assert.equal(internetState(), 'offline');
  assert.equal(island.hidden, false);
  assert.equal(announcement.textContent, 'Sin conexión a internet');
  assert.ok(island.querySelector('[data-island-icon="offline"]:not([hidden])'));
  f.dismiss();
  await f.check();
  f.setOnline(true);
  await settle();
  assert.equal(internetState(), 'offline');
  assert.equal(island.hidden, true);

  reachable = true;
  await f.check();
  assert.equal(internetState(), 'online');
  assert.equal(announcement.textContent, 'Vuelves a tener conexión a internet');
  assert.ok(island.querySelector('[data-island-icon="online"]:not([hidden])'));
  f.dismiss();
  await f.check();
  assert.equal(island.hidden, true);
});

test('Business opened offline shows one notice without an initial successful probe', async () => {
  const f = fixture({ island: true, online: false });
  const island = f.document.getElementById('business-island');
  assert.equal(island.hidden, false);
  assert.equal(f.probes.length, 0);
  f.dismiss();
  f.setOnline(false);
  await settle();
  assert.equal(island.hidden, true);
});

test('Business delivers payment and network notices separately and drops payment notices when the account changes', async () => {
  const f = fixture({ island: true });
  const message = () => f.document.getElementById('business-announcement').textContent;
  const icon = () => f.document.querySelector('[data-island-icon]:not([hidden])')?.dataset.islandIcon;
  await settle();
  f.emit('iros:auth', { uid: 'seller' });
  f.emit('iros:sale-confirmed', { total: 45000 });
  f.emit('iros:sale-confirmed', { total: 7525 });
  f.setOnline(false);
  f.emit('iros:payment-issue', { message: 'El pago requiere verificación' });
  assert.equal(message(), '¡Recibiste $450!');
  assert.equal(icon(), 'payment-received');
  f.dismiss();
  assert.equal(message(), '¡Recibiste $75.25!');
  f.dismiss();
  assert.equal(message(), 'Sin conexión a internet');
  f.dismiss();
  assert.equal(message(), 'El pago requiere verificación');
  assert.equal(icon(), 'payment-warning');
  f.emit('iros:sale-confirmed', { total: 12000 });
  f.emit('iros:auth', { uid: 'another-seller' });
  assert.equal(message(), '');
  assert.equal(f.document.getElementById('business-island').hidden, true);
});

test('Personal uses two separate capsules without overlapping or mixing their messages', async () => {
  const f = fixture({ personal: true });
  const get = id => f.document.getElementById(id);
  await settle();
  f.setOnline(false);
  f.emit('iros:purchase-confirmed', { total: 45050 });
  assert.equal(get('personal-connection-island').hidden, false);
  assert.equal(get('personal-payment-island').hidden, true);
  f.dismiss();
  assert.equal(get('personal-connection-island').hidden, true);
  assert.equal(get('personal-payment-announcement').textContent, '¡Pagaste $450.50!');
  f.dismiss();
  assert.equal(get('personal-payment-island').hidden, true);
});

test('an earlier probe cannot overwrite the offline state when the browser loses its connection', async () => {
  let complete;
  const first = new Promise(resolve => { complete = resolve; });
  let firstRequest = true;
  const f = fixture({ fetch() {
    if (!firstRequest) throw new TypeError('Network unreachable');
    firstRequest = false;
    return first;
  } });
  f.setOnline(false);
  assert.equal(f.probes[0].aborted, true);
  complete({ status: 200 });
  await settle();
  f.expectStatus('offline', 'offline', 'Sin conexión');
});

test('a later probe detects internet loss and recovery while the browser still reports a network', async () => {
  let reachable = true;
  const f = fixture({ fetch: async () => {
    if (!reachable) throw new TypeError('Network unreachable');
    return { status: 200 };
  } });
  await settle();
  f.expectStatus('online', 'online', 'Con conexión');
  reachable = false;
  await f.check();
  f.expectStatus('offline', 'offline', 'Sin conexión');
  reachable = true;
  await f.check();
  f.expectStatus('online', 'online', 'Con conexión');
  assert.deepEqual(f.states, ['checking', 'online', 'offline', 'online']);
});
