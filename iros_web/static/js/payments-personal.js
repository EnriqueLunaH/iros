import { language, locale, t } from './i18n.mjs';
import { getAuth, onAuthStateChanged, onIdTokenChanged, GoogleAuthProvider, signInWithPopup, signOut } from '@firebase/auth';
import { getFirebaseContext } from './firebase-client.js';
import { googleSignInError } from './google-sign-in-error.mjs';
import { syncBusinessSession } from './business-session.mjs';
import { paymentRequest, paymentMoney, renderPaymentHistory } from './payment-client.js';
import { createRoniToast } from './roni-toast.js';
import jsQR from 'jsqr';
import { paymentLink } from './payment-link.mjs';
import { initSignInVideo } from './signin-video.mjs';

const $ = selector => document.querySelector(selector);
const toast = createRoniToast($('#payment-toast'), $('#payment-toast-message'), $('#payment-toast-close'));
const main = document.querySelector('main');
let section = main.dataset.personalSection;
const orderId = main.dataset.paymentOrder;
const access = $('#personal-access');
const workspace = $('#personal-dashboard');
let returningFromPayPal = orderId && new URLSearchParams(location.search).get('checkout') === 'approved';
let checkedReturn = false;
if (orderId && new URLSearchParams(location.search).get('checkout') === 'cancelled') {
  history.replaceState(null, '', location.pathname);
}
let auth, account = null, timer, stream, frame, lastPaid = false, refreshing = false, cameraGeneration = 0;
let sessionVersion = 0;
let focusSignIn = false, focusWorkspace = false;
let checkoutInFlight = false, orderAction;
let historySnapshot;
const loginButton = $('#buyer-login');
const logoutButton = $('#buyer-logout');
const payButton = $('#payment-pay');
const checkoutStatus = $('#payment-checkout-status');
const status = $('#payment-status');
const orderStatus = $('#payment-order-status');
const scanStatus = $('#scan-status');
const scanStart = $('#scan-start');
const scanStop = $('#scan-stop');
const scanVideo = $('#scan-video');
const purchaseHistory = $('#purchase-history');
const historyStatuses = document.querySelectorAll('#purchase-history-status, #purchase-overview-status');
const historyBadge = $('#personal-history-badge');
const signInPrompt = orderId ? t('Accede a tu cuenta Personal para revisar y pagar la orden.')
  : t('Accede a tu perfil Personal para consultar tus compras y pagar con QR.');
const error = exception => { status.textContent = exception.message; };

const syncSignInVideo = initSignInVideo(access);

async function readPayment(path) {
  const controller = new AbortController();
  let timeout;
  try {
    return await Promise.race([
      paymentRequest(path, undefined, controller.signal),
      new Promise((_, reject) => {
        timeout = setTimeout(() => {
          reject(new Error(t('La consulta tardó demasiado. IROS volverá a intentarlo.')));
          controller.abort();
        }, 12000);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

function updatePaymentControls() {
  if (payButton) payButton.disabled = checkoutInFlight || !orderAction;
}

async function refreshOrder(version) {
  try {
    const order = await readPayment('/orders/' + encodeURIComponent(orderId));
    if (version !== sessionVersion) return;
    if (lastPaid && order.status !== 'paid') return;
    $('#payment-summary').hidden = false;
    $('#payment-items').replaceChildren();
    for (const line of order.items) {
      const item = document.createElement('li'); item.className = 'py-md border-b-1 border-b-solid border-subtle';
      item.textContent = `${line.quantity} × ${line.name} · ${t('{0} c/u', paymentMoney(line.unitAmount))} · ${paymentMoney(line.unitAmount * line.quantity)}`;
      $('#payment-items').append(item);
    }
    $('#payment-total').textContent = paymentMoney(order.total);
    const pending = order.status === 'processing' || (order.status === 'checkout' && returningFromPayPal);
    orderAction = pending ? 'capture' : ['open', 'checkout'].includes(order.status) ? 'checkout' : undefined;
    updatePaymentControls();
    payButton.textContent = order.status === 'paid' ? t('Pago confirmado') :
      pending ? t('Verificar pago en PayPal') : t('Continuar con PayPal');
    if (!orderAction) checkoutStatus.textContent = '';
    const messages = {
      paid: t('PayPal confirmó el pago.'),
      processing: t('PayPal está procesando tu pago de prueba.'),
      failed: t('PayPal no completó el pago. Pide un nuevo QR al tendero.'),
      expired: t('La orden expiró. Pide un nuevo QR al tendero.'),
      cancelled: t('La orden fue cancelada. Pide un nuevo QR al tendero.'),
    };
    const message = messages[order.status] || t('Revisa los productos antes de continuar con PayPal.');
    if (orderStatus.textContent !== message) orderStatus.textContent = message;
    if (order.status === 'paid' && !lastPaid) { lastPaid = true; toast(t('¡Pago confirmado! Tu compra quedó registrada.')); }
    if (returningFromPayPal && !checkedReturn && pending) {
      checkedReturn = true;
      void submitOrder('capture');
    }
  } catch (exception) {
    if (version !== sessionVersion) return;
    orderAction = undefined;
    updatePaymentControls();
    if (orderStatus.textContent !== exception.message) orderStatus.textContent = exception.message;
  }
}

async function refreshHistory(version) {
  try {
    const { orders } = await readPayment('/history/purchases');
    if (version !== sessionVersion) return;
    for (const status of historyStatuses) if (status.textContent) status.textContent = '';
    const snapshot = JSON.stringify(orders);
    if (snapshot === historySnapshot) return;
    if (purchaseHistory) {
      renderPaymentHistory(purchaseHistory, orders);
      historyBadge.textContent = `${orders.length.toLocaleString(locale)} ${orders.length === 1 ? t('pago') : t('pagos')}`;
      historyBadge.hidden = false;
    }
    if ($('#personal-purchase-count')) {
      $('#personal-purchase-count').textContent = orders.length.toLocaleString(locale);
      $('#personal-purchase-total').textContent = paymentMoney(orders.reduce((total, order) => total + order.total, 0));
      const latest = orders[0];
      $('#personal-last-purchase').textContent = latest ? new Date(latest.paid * 1000).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) : t('Aún no tienes compras');
      $('#personal-last-detail').textContent = latest ? `${latest.items.length} ${latest.items.length === 1 ? t('producto') : t('productos')} · ${paymentMoney(latest.total)}` : t('Escanea un QR para comenzar');
    }
    historySnapshot = snapshot;
  } catch (exception) {
    if (version !== sessionVersion) return;
    for (const status of historyStatuses) if (status.textContent !== exception.message) status.textContent = exception.message;
    if (historySnapshot === undefined) {
      if (purchaseHistory) purchaseHistory.replaceChildren();
      $('#personal-last-purchase').textContent = t('Historial no disponible');
    }
  }
}

async function refresh() {
  if (refreshing || !account) return;
  const version = sessionVersion;
  refreshing = true;
  try {
    if (orderId) await refreshOrder(version);
    else await refreshHistory(version);
  } finally {
    if (version === sessionVersion) refreshing = false;
  }
}

function syncSectionRequests() {
  clearInterval(timer);
  if (!account) return;
  if (orderId || section === 'overview' || section === 'purchases') {
    void refresh();
    timer = setInterval(refresh, 3000);
  }
}
document.addEventListener('iros:route', event => {
  section = event.detail.section;
  if (event.detail.previous === 'scan') stopCamera();
  const settings = section === 'settings';
  $('#personal-signin-title').textContent = settings ? t('Ajustes') : t('Inicia sesión');
  $('#personal-signin-settings').hidden = !settings;
  $('#personal-signin-settings-link').hidden = section !== 'overview';
  $('#personal-signin-media').hidden = settings;
  for (const name of ['lg-d-grid', 'lg-grid-cols-2']) access.classList.toggle(name, !settings);
  syncSignInVideo?.();
  syncSectionRequests();
});
loginButton.addEventListener('click', async () => {
  if (loginButton.disabled) return;
  loginButton.disabled = true;
  focusWorkspace = true;
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (exception) {
    focusWorkspace = false;
    status.textContent = googleSignInError(exception) || exception.message;
  } finally {
    loginButton.disabled = !!account;
  }
});
logoutButton?.addEventListener('click', async () => {
  if (!account || logoutButton.disabled) return;
  logoutButton.disabled = true;
  focusSignIn = true;
  try { await signOut(auth); }
  catch (exception) { focusSignIn = false; toast(exception.message); }
  finally { logoutButton.disabled = false; }
});
async function submitOrder(action) {
  if (!account || !action || checkoutInFlight) return;
  const version = sessionVersion;
  checkoutInFlight = true;
  updatePaymentControls();
  checkoutStatus.textContent = action === 'capture'
    ? t('Verificando el pago con PayPal…') : t('Abriendo PayPal Sandbox…');
  let redirecting = false;
  try {
    const result = await paymentRequest('/orders/' + encodeURIComponent(orderId) + '/' + action, {});
    if (version !== sessionVersion) return;
    if (action === 'checkout') {
      location.assign(result.url);
      redirecting = true;
      return;
    }
    if (returningFromPayPal) {
      returningFromPayPal = false;
      history.replaceState(null, '', location.pathname);
    }
    checkoutStatus.textContent = '';
    await refreshOrder(version);
  } catch (exception) {
    if (version === sessionVersion) checkoutStatus.textContent = exception.message;
  } finally {
    if (version === sessionVersion && !redirecting) {
      checkoutInFlight = false;
      updatePaymentControls();
    }
  }
}

payButton?.addEventListener('click', () => submitOrder(orderAction));
function openScanned(value) {
  const path = paymentLink(value, location.origin);
  stopCamera();
  scanStatus.textContent = t('QR reconocido. Abriendo la orden…');
  location.assign(path);
}
function stopCamera() {
  if (!scanStart) return;
  cameraGeneration++;
  cancelAnimationFrame(frame); stream?.getTracks().forEach(track => track.stop()); stream = null;
  scanVideo.srcObject = null; scanVideo.hidden = true; scanStop.hidden = true; scanStart.disabled = false;
}
$('#scan-form')?.addEventListener('submit', event => { event.preventDefault(); if (!account) return; try { openScanned($('#scan-link').value); } catch (exception) { scanStatus.textContent = exception.message; } });
scanStop?.addEventListener('click', () => { stopCamera(); scanStart.focus(); });
scanStart?.addEventListener('click', async () => {
  if (!account) return;
  scanStart.disabled = true;
  scanStatus.textContent = '';
  const generation = ++cameraGeneration;
  try {
    const acquired = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 640 } }, audio: false });
    if (generation !== cameraGeneration || document.hidden) { acquired.getTracks().forEach(track => track.stop()); return; }
    stream = acquired;
    scanVideo.srcObject = stream; scanVideo.hidden = false; scanStop.hidden = false;
    await scanVideo.play();
    if (generation !== cameraGeneration) return;
    const canvas = document.createElement('canvas'); const context = canvas.getContext('2d', { willReadFrequently: true });
    let last = 0;
    function scan(now) {
      if (!stream) return;
      if (now - last > 200 && scanVideo.readyState >= 2) {
        last = now; canvas.width = scanVideo.videoWidth; canvas.height = scanVideo.videoHeight;
        context.drawImage(scanVideo, 0, 0); const image = context.getImageData(0, 0, canvas.width, canvas.height);
        const result = jsQR(image.data, image.width, image.height);
        if (result) { try { openScanned(result.data); return; } catch (exception) { scanStatus.textContent = exception.message; } }
      }
      frame = requestAnimationFrame(scan);
    }
    frame = requestAnimationFrame(scan);
  } catch {
    if (generation !== cameraGeneration) return;
    stopCamera();
    scanStatus.textContent = t('No se pudo abrir la cámara. Permite el acceso y usa HTTPS; también puedes pegar el enlace del QR.');
  }
});
window.addEventListener('pagehide', () => { clearInterval(timer); stopCamera(); });
window.addEventListener('pageshow', event => {
  if (!event.persisted || !account) return;
  if (scanStatus) scanStatus.textContent = '';
  if (checkoutStatus) checkoutStatus.textContent = '';
  checkoutInFlight = false;
  updatePaymentControls();
  syncSectionRequests();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) stopCamera(); });
getFirebaseContext().then(({ app }) => {
  auth = getAuth(app);
  auth.languageCode = language;
  const syncSession = user => {
    void syncBusinessSession(auth, user).catch(() => { /* Business can restore its session on access. */ });
  };
  onIdTokenChanged(auth, syncSession);
  window.addEventListener('online', () => syncSession(auth.currentUser));
  onAuthStateChanged(auth, user => {
    sessionVersion++;
    stopCamera();
    clearInterval(timer); account = user?.uid || null; lastPaid = false;
    refreshing = false;
    historySnapshot = undefined;
    checkoutInFlight = checkedReturn = false;
    orderAction = undefined;
    updatePaymentControls();
    if (orderId) {
      checkoutStatus.textContent = '';
      orderStatus.textContent = t('Cargando la orden…');
      $('#payment-summary').hidden = true;
      $('#payment-items').replaceChildren();
      $('#payment-total').textContent = '';
    }
    if (purchaseHistory) {
      purchaseHistory.textContent = t('Cargando tus compras…');
      historyBadge.hidden = true;
      historyBadge.textContent = '';
    }
    if ($('#personal-user-name')) {
      $('#personal-user-name').textContent = user?.displayName?.trim().split(/\s+/)[0] || t('bienvenido');
      $('#personal-purchase-count').textContent = '—';
      $('#personal-purchase-total').textContent = '—';
      $('#personal-last-purchase').textContent = t('Cargando…');
      $('#personal-last-detail').textContent = '';
    }
    for (const status of historyStatuses) status.textContent = '';
    if (scanStatus) scanStatus.textContent = '';
    access.hidden = !!user;
    workspace.hidden = !user;
    loginButton.disabled = !!user;
    syncSignInVideo?.();
    if (!user) {
      status.textContent = signInPrompt;
      if (focusSignIn) { focusSignIn = false; loginButton.focus(); }
      return;
    }
    if (focusWorkspace) {
      focusWorkspace = false;
      ($('#personal-page-title') || $('[data-route-path]:not([hidden]) h1')).focus();
    }
    syncSectionRequests();
  });
}).catch(error);
