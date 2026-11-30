import { t } from './i18n.mjs';

let openedForRejection = false;

function createDebugToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function getBrowserDebugToken(appId, lan) {
  // Reuse the localhost token stored by the Firebase App Check SDK so it stays registered.
  const databaseName = lan ? 'iros-app-check-debug' : 'firebase-app-check-database';
  const storeName = lan ? 'tokens' : 'firebase-app-check-store';
  const key = lan ? appId : 'debug-token';
  const database = await new Promise((resolve, reject) => {
    const open = indexedDB.open(databaseName, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(storeName, lan ? undefined : { keyPath: 'compositeKey' });
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    // A single transaction gives simultaneous Business and Personal tabs the same token.
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(storeName, 'readwrite');
      const tokens = transaction.objectStore(storeName);
      const read = tokens.get(key);
      let token;
      read.onsuccess = () => {
        token = lan ? read.result : read.result?.value;
        if (!token) {
          token = createDebugToken();
          if (lan) tokens.put(token, key);
          else tokens.put({ compositeKey: key, value: token });
        }
      };
      transaction.oncomplete = () => resolve(token);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

async function copyToken(input) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(input.value);
      return true;
    } catch {
      // Clipboard API access can be denied, even on HTTPS.
    }
  }
  input.focus();
  input.select();
  input.setSelectionRange(0, input.value.length);
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  }
}

function showRegistration(panel, firebase) {
  const registration = panel?.querySelector('[data-app-check-registration]');
  if (!registration?.hidden) return;
  panel.querySelector('[data-app-check-console]').href =
    `https://console.firebase.google.com/project/${encodeURIComponent(firebase.projectId)}/appcheck/apps`;
  panel.querySelector('[data-app-check-app-id]').textContent = firebase.appId;
  registration.hidden = false;
  panel.hidden = false;
}

export function showDebugRegistration({ firebase }, { expand = true } = {}) {
  const panel = document.querySelector('#app-check-debug');
  if (!panel) return;
  showRegistration(panel, firebase);
  if (expand && !openedForRejection) {
    panel.open = true;
    openedForRejection = true;
  }
}

export async function prepareDebugToken({ firebase, appCheckDebug, appCheckDebugLan }) {
  if (!appCheckDebug || (!appCheckDebugLan && !['localhost', '127.0.0.1'].includes(location.hostname))) return;
  const panels = document.querySelectorAll('#app-check-debug-signin, #app-check-debug');
  for (const panel of panels) showRegistration(panel, firebase);
  let token;
  try {
    token = await getBrowserDebugToken(firebase.appId, appCheckDebugLan);
  } catch {
    const message = t('No se pudo guardar el token. Permite el almacenamiento de este sitio y recarga la página.');
    for (const panel of panels) {
      panel.querySelector('[role="status"]').textContent = message;
      panel.querySelector('[data-app-check-local]').hidden = appCheckDebugLan;
    }
    // Let the SDK report a localhost debug token in its console if storage is unavailable.
    if (appCheckDebugLan) throw new Error(message);
    return true;
  }
  for (const panel of panels) {
    const status = panel.querySelector('[role="status"]');
    const input = panel.querySelector('input');
    const button = panel.querySelector('button');
    status.textContent = '';
    panel.querySelector('[data-app-check-local]').hidden = true;
    panel.querySelector('[data-app-check-token]').hidden = false;
    input.value = token;
    button.disabled = false;
    button.onclick = async () => {
      status.textContent = await copyToken(input)
        ? t('Token copiado.')
        : t('Mantén presionado el token y elige Copiar.');
    };
  }
  return token;
}
