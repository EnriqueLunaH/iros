import { t } from './i18n.mjs';

let openedForRejection = false;

function createDebugToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function getBrowserDebugToken(appId) {
  const database = await new Promise((resolve, reject) => {
    const open = indexedDB.open('iros-app-check-debug', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('tokens');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    // A single transaction gives simultaneous Business and Personal tabs the same token.
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction('tokens', 'readwrite');
      const tokens = transaction.objectStore('tokens');
      const read = tokens.get(appId);
      let token;
      read.onsuccess = () => {
        token = read.result;
        if (!token) {
          token = createDebugToken();
          tokens.add(token, appId);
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

export function showDebugRegistration({ firebase, appCheckDebugLan }, { expand = true } = {}) {
  const panel = document.querySelector('#app-check-debug');
  const registration = panel?.querySelector('[data-app-check-registration]');
  if (!registration) return;
  if (registration.hidden) {
    panel.querySelector('[data-app-check-local]').hidden = appCheckDebugLan;
    panel.querySelector('[data-app-check-lan]').hidden = !appCheckDebugLan;
    panel.querySelector('[data-app-check-console]').href =
      `https://console.firebase.google.com/project/${encodeURIComponent(firebase.projectId)}/appcheck/apps`;
    panel.querySelector('[data-app-check-app-id]').textContent = firebase.appId;
    registration.hidden = false;
    panel.hidden = false;
  }
  if (expand && !openedForRejection) {
    panel.open = true;
    openedForRejection = true;
  }
}

export async function showLanDebugToken(appId) {
  const panel = document.querySelector('#app-check-debug');
  if (panel) panel.hidden = false;
  try {
    const token = await getBrowserDebugToken(appId);
    if (!panel) return token;
    const status = panel.querySelector('[role="status"]');
    const input = panel.querySelector('input');
    const button = panel.querySelector('button');
    input.value = token;
    button.disabled = false;
    button.onclick = async () => {
      status.textContent = await copyToken(input)
        ? t('Token copiado.')
        : t('Mantén presionado el token y elige Copiar.');
    };
    return token;
  } catch {
    const message = t('No se pudo guardar el token. Permite el almacenamiento de este sitio y recarga la página.');
    if (panel) {
      panel.querySelector('[role="status"]').textContent = message;
      panel.open = true;
    }
    throw new Error(message);
  }
}
