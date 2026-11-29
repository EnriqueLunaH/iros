import { t } from './i18n.mjs';
import { createNetworkIsland } from './network-island.mjs';

const indicators = [...document.querySelectorAll('[data-network-status]')];
const island = document.getElementById('network-island');
const announce = island && createNetworkIsland(island, document.getElementById('network-announcement'));
const labels = {
  checking: t('Verificando conexión…'),
  online: t('Con conexión'),
  offline: t('Sin conexión'),
};
const probeUrls = [
  'https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js',
  'https://cdn.jsdelivr.net/npm/firebase@12.0.0/package.json',
];
let pending;
let displayed;

function display(state) {
  if (displayed === state) return;
  displayed = state;
  document.documentElement.dataset.internetState = state;
  for (const indicator of indicators) {
    if (indicator.dataset.networkStatus === state) continue;
    indicator.dataset.networkStatus = state;
    indicator.title = labels[state];
    indicator.querySelector('[data-network-label]').textContent = labels[state];
    for (const icon of indicator.querySelectorAll('[data-network-icon]')) {
      icon.hidden = icon.dataset.networkIcon !== state;
    }
  }
  announce?.(state);
  document.dispatchEvent(new CustomEvent('iros:network', { detail: { state } }));
}

async function reachesInternet(signal) {
  for (const url of probeUrls) {
    if (signal.aborted) return false;
    try {
      const response = await fetch(url, {
        method: 'HEAD', mode: 'cors', cache: 'no-store', credentials: 'omit', redirect: 'error',
        referrerPolicy: 'no-referrer', signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
      });
      if (response.status === 200) return true;
    } catch { /* Try the independently hosted fallback if this endpoint is unreachable. */ }
  }
  return false;
}

async function checkConnection() {
  if (document.hidden || pending || navigator.onLine === false) return;
  const probe = new AbortController();
  pending = probe;
  const reachable = await reachesInternet(probe.signal);
  if (pending !== probe) return;
  pending = undefined;
  display(reachable ? 'online' : 'offline');
}

function syncConnection() {
  pending?.abort();
  pending = undefined;
  display(navigator.onLine === false ? 'offline' : 'checking');
  void checkConnection();
}

if (indicators.length || island) {
  window.addEventListener('offline', syncConnection);
  window.addEventListener('online', syncConnection);
  window.addEventListener('pageshow', event => { if (event.persisted) syncConnection(); });
  document.addEventListener('visibilitychange', checkConnection);
  setInterval(checkConnection, 4000);
  syncConnection();
}

const workerUrl = document.getElementById('iros-network')?.dataset.workerUrl;
if (workerUrl && navigator.serviceWorker) {
  navigator.serviceWorker.register(workerUrl, { updateViaCache: 'none' }).catch(() => {
    // The connection indicator can still run if offline navigation is unavailable.
  });
}
