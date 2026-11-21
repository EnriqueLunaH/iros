import { language, locale, t } from './i18n.mjs';
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut } from '@firebase/auth';
import { getFirebaseContext } from './firebase-client.js';
import { googleSignInError } from './google-sign-in-error.mjs';
import { paymentRequest, paymentMoney, renderPaymentHistory } from './payment-client.js';
import { createRoniToast } from './roni-toast.js';
import jsQR from 'jsqr';
import { paymentLink } from './payment-link.mjs';
import { BREAKPOINTS } from '../vendor/osbi-components/constants/breakpoints.js';

const $ = selector => document.querySelector(selector);
const toast = createRoniToast($('#payment-toast'), $('#payment-toast-message'), $('#payment-toast-close'));
const main = document.querySelector('main');
const section = main.dataset.personalSection;
const orderId = main.dataset.paymentOrder;
const isOverview = section === 'overview';
const isMethods = section === 'payment-methods';
const isConnect = section === 'connect';
const access = $('#personal-access');
const workspace = $('#personal-dashboard');
const oauth = new URLSearchParams(location.search);
let setupSessionId = oauth.get('stripe_setup');
if (isConnect) history.replaceState(null, '', location.pathname);
let auth, account = null, timer, stream, frame, lastPaid = false, refreshing = false, cameraGeneration = 0;
let sessionVersion = 0;
let focusSignIn = false, focusWorkspace = false;
let checkoutInFlight = false, orderPayable = false;
let savedCard = null, cardBusy = false, cardLoaded = false, useHostedCheckout = false;
let historySnapshot;
const loginButton = $('#buyer-login');
const logoutButton = $('#buyer-logout');
const payButton = $('#payment-pay');
const alternatePay = $('#payment-alternate');
const checkoutStatus = $('#payment-checkout-status');
const cardSetup = $('#buyer-card-setup');
const orderCardSetup = $('#payment-card-setup');
const cardRemove = $('#buyer-card-remove');
const cardStatus = $('#buyer-card-status');
const status = $('#payment-status');
const orderStatus = $('#payment-order-status');
const scanStatus = $('#scan-status');
const scanStart = $('#scan-start');
const scanStop = $('#scan-stop');
const scanVideo = $('#scan-video');
const purchaseHistory = $('#purchase-history');
const purchaseHistoryStatus = $('#purchase-history-status');
const historyBadge = $('#personal-history-badge');
const signInPrompt = isConnect ? t('Inicia sesión con tu cuenta de Business para continuar.')
  : orderId ? t('Accede a tu cuenta Personal para revisar y pagar la orden.')
  : t('Accede a tu perfil Personal para consultar tus compras y pagar con QR.');
const error = exception => { status.textContent = exception.message; };

const signInMedia = $('#personal-signin-media');
let syncSignInVideo;
if (signInMedia) {
  const video = signInMedia.querySelector('video');
  const toggle = $('#personal-video-toggle');
  const desktop = matchMedia(`(min-width: ${BREAKPOINTS.lg})`);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let playbackRequested;

  function updateVideoToggle() {
    toggle.querySelector('[data-video-play-icon]').hidden = !video.paused;
    toggle.querySelector('[data-video-pause-icon]').hidden = video.paused;
    toggle.querySelector('[data-video-action]').textContent = video.paused ? t('Reproducir video') : t('Pausar video');
  }

  syncSignInVideo = () => {
    const shouldPlay = playbackRequested ?? (desktop.matches && !reducedMotion.matches);
    if (shouldPlay && !access.hidden && !document.hidden) {
      // The poster remains available if the browser blocks autoplay.
      void video.play().catch(updateVideoToggle);
    } else {
      video.pause();
    }
  };
  for (const event of ['play', 'pause']) video.addEventListener(event, updateVideoToggle);
  toggle.addEventListener('click', () => { playbackRequested = video.paused; syncSignInVideo(); });
  desktop.addEventListener('change', syncSignInVideo);
  reducedMotion.addEventListener('change', () => { playbackRequested = undefined; syncSignInVideo(); });
  document.addEventListener('visibilitychange', syncSignInVideo);
  window.addEventListener('pagehide', () => video.pause());
  window.addEventListener('pageshow', syncSignInVideo);
  toggle.hidden = false;
  syncSignInVideo();
}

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
  if (!orderId) return;
  const payWithCard = savedCard && !useHostedCheckout;
  payButton.disabled = checkoutInFlight || cardBusy || !orderPayable;
  alternatePay.hidden = !payWithCard || !orderPayable;
  alternatePay.disabled = checkoutInFlight || cardBusy;
  orderCardSetup.hidden = !orderPayable || !cardLoaded || !!savedCard;
  orderCardSetup.disabled = checkoutInFlight || cardBusy;
  $('#payment-method-note').textContent = !orderPayable ? '' : payWithCard
    ? t('Pagarás con tu tarjeta de prueba {0} terminada en {1}.', savedCard.brand, savedCard.last4)
    : t('Continuarás en Stripe Checkout. Usa un método de pago de prueba.');
}

function renderBuyerCard(card) {
  savedCard = card;
  if (isMethods) {
    $('#buyer-card-current').textContent = card ? `${card.brand.toUpperCase()} •••• ${card.last4}`
      : cardLoaded ? t('Sin tarjeta vinculada') : t('Consultando tarjeta…');
    cardSetup.textContent = card ? t('Cambiar tarjeta en Stripe') : t('Vincular tarjeta en Stripe');
    cardSetup.disabled = cardBusy || !cardLoaded;
    cardRemove.hidden = !card;
    cardRemove.disabled = cardBusy;
  }
  updatePaymentControls();
}

async function loadBuyerCard(version) {
  try {
    const { card } = setupSessionId
      ? await paymentRequest('/buyer/card/complete', { sessionId: setupSessionId })
      : await readPayment('/buyer/card');
    if (version !== sessionVersion) return;
    cardLoaded = true;
    renderBuyerCard(card);
    if (setupSessionId) {
      setupSessionId = null;
      history.replaceState(null, '', location.pathname);
      (cardStatus || checkoutStatus).textContent = t('Stripe confirmó tu tarjeta de prueba.');
    }
  } catch (exception) {
    if (version !== sessionVersion) return;
    if (cardStatus || setupSessionId) (cardStatus || checkoutStatus).textContent = exception.message;
    cardLoaded = true;
    renderBuyerCard(null);
  }
}

async function refreshOrder(version) {
  try {
    const order = await readPayment('/orders/' + encodeURIComponent(orderId));
    if (version !== sessionVersion) return;
    if (lastPaid && order.status !== 'paid') return;
    if (order.hostedCheckout) useHostedCheckout = true;
    $('#payment-summary').hidden = false;
    $('#payment-items').replaceChildren();
    for (const line of order.items) {
      const item = document.createElement('li'); item.className = 'py-md border-b-1 border-b-solid border-subtle';
      item.textContent = `${line.quantity} × ${line.name} · ${t('{0} c/u', paymentMoney(line.unitAmount))} · ${paymentMoney(line.unitAmount * line.quantity)}`;
      $('#payment-items').append(item);
    }
    $('#payment-total').textContent = paymentMoney(order.total);
    orderPayable = ['open', 'checkout'].includes(order.status);
    updatePaymentControls();
    payButton.textContent = order.status === 'paid' ? t('Pago confirmado') : t('Realizar el pago');
    if (!orderPayable && checkoutStatus.textContent) checkoutStatus.textContent = '';
    const messages = {
      paid: t('Stripe confirmó el pago.'),
      expired: t('La orden expiró. Pide un nuevo QR al tendero.'),
      cancelled: t('La orden fue cancelada. Pide un nuevo QR al tendero.'),
    };
    const message = messages[order.status] || t('Revisa los productos antes de pagar. La confirmación puede tardar unos segundos al volver de Stripe.');
    if (orderStatus.textContent !== message) orderStatus.textContent = message;
    if (order.status === 'paid' && !lastPaid) { lastPaid = true; toast(t('¡Pago confirmado! Tu compra quedó registrada.')); }
  } catch (exception) {
    if (version !== sessionVersion) return;
    orderPayable = false;
    updatePaymentControls();
    if (orderStatus.textContent !== exception.message) orderStatus.textContent = exception.message;
  }
}

async function refreshHistory(version) {
  try {
    const { orders } = await readPayment('/history/purchases');
    if (version !== sessionVersion) return;
    if (purchaseHistoryStatus.textContent) purchaseHistoryStatus.textContent = '';
    const snapshot = JSON.stringify(orders);
    if (snapshot === historySnapshot) return;
    if (purchaseHistory) {
      renderPaymentHistory(purchaseHistory, orders);
      historyBadge.textContent = `${orders.length.toLocaleString(locale)} ${orders.length === 1 ? t('pago') : t('pagos')}`;
      historyBadge.hidden = false;
    } else {
      $('#personal-purchase-count').textContent = orders.length.toLocaleString(locale);
      $('#personal-purchase-total').textContent = paymentMoney(orders.reduce((total, order) => total + order.total, 0));
      const latest = orders[0];
      $('#personal-last-purchase').textContent = latest ? new Date(latest.paid * 1000).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' }) : t('Aún no tienes compras');
      $('#personal-last-detail').textContent = latest ? `${latest.items.length} ${latest.items.length === 1 ? t('producto') : t('productos')} · ${paymentMoney(latest.total)}` : t('Escanea un QR para comenzar');
    }
    historySnapshot = snapshot;
  } catch (exception) {
    if (version !== sessionVersion) return;
    if (purchaseHistoryStatus.textContent !== exception.message) purchaseHistoryStatus.textContent = exception.message;
    if (historySnapshot === undefined) {
      if (purchaseHistory) purchaseHistory.replaceChildren();
      else $('#personal-last-purchase').textContent = t('Historial no disponible');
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

function startRefresh() {
  void refresh();
  timer = setInterval(refresh, 3000);
}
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
(cardSetup || orderCardSetup)?.addEventListener('click', async () => {
  if (!account || cardBusy || (orderId && (!orderPayable || checkoutInFlight))) return;
  const version = sessionVersion;
  const setupStatus = cardStatus || checkoutStatus;
  cardBusy = true;
  renderBuyerCard(savedCard);
  setupStatus.textContent = t('Abriendo Stripe para guardar tu tarjeta…');
  try {
    const result = await paymentRequest('/buyer/card/setup', { orderId: orderId || null });
    if (version === sessionVersion) location.assign(result.url);
  } catch (exception) {
    if (version !== sessionVersion) return;
    cardBusy = false;
    renderBuyerCard(savedCard);
    setupStatus.textContent = exception.message;
  }
});

cardRemove?.addEventListener('click', async () => {
  if (!account || !savedCard || cardBusy) return;
  const version = sessionVersion;
  cardBusy = true;
  renderBuyerCard(savedCard);
  try {
    await paymentRequest('/buyer/card/remove', {});
    if (version !== sessionVersion) return;
    renderBuyerCard(null);
    cardStatus.textContent = t('Tarjeta quitada de IROS.');
  } catch (exception) {
    if (version === sessionVersion) cardStatus.textContent = exception.message;
  } finally {
    if (version === sessionVersion) {
      cardBusy = false;
      renderBuyerCard(savedCard);
    }
  }
});

async function startCheckout(payWithCard) {
  if (!account || !orderPayable || checkoutInFlight || cardBusy) return;
  const version = sessionVersion;
  checkoutInFlight = true;
  updatePaymentControls();
  checkoutStatus.textContent = payWithCard ? t('Confirmando tu pago de prueba…') : t('Abriendo Stripe Checkout…');
  let redirecting = false;
  try {
    const result = await paymentRequest('/orders/' + encodeURIComponent(orderId) + (payWithCard ? '/saved-payment' : '/checkout'), {});
    if (version !== sessionVersion) return;
    if (result.url) {
      location.assign(result.url);
      redirecting = true;
      return;
    }
    if (result.useCheckout) {
      useHostedCheckout = true;
      checkoutStatus.textContent = t('Stripe pidió otro paso para esta tarjeta. Continúa con Stripe Checkout para completar el pago.');
    } else {
      checkoutStatus.textContent = result.paid ? t('Stripe confirmó tu pago.') : t('Stripe está procesando tu pago.');
      await refreshOrder(version);
    }
  } catch (exception) {
    if (version !== sessionVersion) return;
    checkoutStatus.textContent = orderPayable ? exception.message : '';
  } finally {
    if (version === sessionVersion && !redirecting) {
      checkoutInFlight = false;
      updatePaymentControls();
    }
  }
}
payButton?.addEventListener('click', () => startCheckout(Boolean(savedCard && !useHostedCheckout)));
alternatePay?.addEventListener('click', () => startCheckout(false));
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
  if (!event.persisted || !account || isConnect) return;
  if (scanStatus) scanStatus.textContent = '';
  if (checkoutStatus) checkoutStatus.textContent = '';
  checkoutInFlight = cardBusy = false;
  renderBuyerCard(savedCard);
  if (isMethods || orderId) void loadBuyerCard(sessionVersion);
  if (orderId || purchaseHistoryStatus) startRefresh();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) stopCamera(); });
getFirebaseContext().then(({ app }) => {
  auth = getAuth(app);
  auth.languageCode = language;
  onAuthStateChanged(auth, async user => {
    const version = ++sessionVersion;
    stopCamera();
    clearInterval(timer); account = user?.uid || null; lastPaid = false;
    refreshing = false;
    historySnapshot = undefined;
    checkoutInFlight = orderPayable = false;
    cardBusy = cardLoaded = useHostedCheckout = false;
    if (cardStatus) cardStatus.textContent = '';
    renderBuyerCard(null);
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
    if (isOverview) {
      $('#personal-user-name').textContent = user?.displayName?.trim().split(/\s+/)[0] || t('bienvenido');
      $('#personal-purchase-count').textContent = '—';
      $('#personal-purchase-total').textContent = '—';
      $('#personal-last-purchase').textContent = t('Cargando…');
      $('#personal-last-detail').textContent = '';
    }
    if (purchaseHistoryStatus) purchaseHistoryStatus.textContent = '';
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
      $('#personal-page-title').focus();
    }
    if (isConnect) {
      try {
        if (oauth.get('error')) throw new Error(t('La conexión con Stripe fue cancelada.'));
        await paymentRequest('/connect/complete', { code: oauth.get('code'), state: oauth.get('state') });
        if (version === sessionVersion) location.replace('/business/settings#stripe-payments');
      } catch (exception) {
        if (version === sessionVersion) $('#personal-connect-status').textContent = exception.message;
      }
      return;
    }
    if (isMethods || orderId) void loadBuyerCard(version);
    if (orderId || purchaseHistoryStatus) startRefresh();
  });
}).catch(error);
