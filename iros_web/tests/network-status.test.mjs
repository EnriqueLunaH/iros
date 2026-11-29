import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate as settle } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';
import { parseHTML } from 'linkedom';

const source = readFileSync(new URL('../static/js/network-status.mjs', import.meta.url), 'utf8')
  .replace(/^import .*;\r?\n/m, '');
const indicator = `<div data-network-status="checking" role="status">
  <span data-network-icon="checking"></span><span data-network-icon="online" hidden></span>
  <span data-network-icon="offline" hidden></span><span data-network-label>Verificando conexión…</span>
</div>`;

function fixture({ online = true, fetch } = {}) {
  const { document, window } = parseHTML(`<html><body><header>${indicator}</header><aside>${indicator}</aside>
    <script id="iros-network" data-worker-url="/offline-worker.js?lang=es"></script></body></html>`);
  const probes = [], registrations = [], states = [];
  document.addEventListener('iros:network', event => states.push(event.detail.state));
  let check;
  const navigator = { onLine: online, serviceWorker: { async register(url) { registrations.push(url); } } };
  runInNewContext(source, { document, window, navigator, CustomEvent: window.CustomEvent, AbortController, AbortSignal, t: text => text,
    async fetch(url, options) {
      probes.push(options.signal);
      if (fetch) return fetch(url, options);
      if (!navigator.onLine) throw new TypeError('Network unreachable');
      return { status: 200 };
    },
    setInterval(callback) { check = callback; },
  });
  return {
    probes, registrations, states, check,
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
