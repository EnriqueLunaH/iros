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
const orderId = main.dataset.paymentOrder;
const oauth = new URLSearchParams(location.search);
let setupSessionId = oauth.get('stripe_setup');
if (main.dataset.connectReturn === 'true') history.replaceState(null, '', location.pathname);
let auth, account = null, timer, stream, frame, lastPaid = false, refreshing = false, cameraGeneration = 0;
let sessionVersion = 0;
let focusSignIn = false;
let checkoutInFlight = false, orderPayable = false;
let savedCard = null, cardBusy = false, cardLoaded = false, useHostedCheckout = false;
let historyLoaded = false;
const loginButton = $('#buyer-login');
const logoutButton = $('#buyer-logout');
const payButton = $('#payment-pay');
const alternatePay = $('#payment-alternate');
const checkoutStatus = $('#payment-checkout-status');
const cardSetup = $('#buyer-card-setup');
const cardRemove = $('#buyer-card-remove');
const cardStatus = $('#buyer-card-status');
const status = $('#payment-status');
const scanStatus = $('#scan-status');
const purchaseHistoryStatus = $('#purchase-history-status');
const signInPrompt = status.textContent;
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
    toggle.querySelector('[data-video-action]').textContent = video.paused ? 'Reproducir video' : 'Pausar video';
  }

  syncSignInVideo = () => {
    const shouldPlay = playbackRequested ?? (desktop.matches && !reducedMotion.matches);
    if (shouldPlay && !signInMedia.hidden && !document.hidden) {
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
          reject(new Error('La consulta tardó demasiado. IROS volverá a intentarlo.'));
          controller.abort();
        }, 12000);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

function updatePaymentControls() {
  const payWithCard = savedCard && !useHostedCheckout;
  payButton.disabled = checkoutInFlight || !orderPayable;
  alternatePay.hidden = !payWithCard || !orderPayable;
  alternatePay.disabled = checkoutInFlight;
  $('#payment-method-note').textContent = !orderPayable ? '' : payWithCard
    ? `Pagarás con tu tarjeta de prueba ${savedCard.brand} terminada en ${savedCard.last4}.`
    : 'Continuarás en Stripe Checkout. Usa un método de pago de prueba.';
}

function renderBuyerCard(card) {
  savedCard = card;
  $('#buyer-card-current').textContent = card ? `${card.brand.toUpperCase()} •••• ${card.last4}` : 'Sin tarjeta vinculada';
  cardSetup.textContent = card ? 'Cambiar tarjeta en Stripe' : 'Vincular tarjeta en Stripe';
  cardSetup.disabled = cardBusy || !cardLoaded;
  cardRemove.hidden = !card;
  cardRemove.disabled = cardBusy;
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
      cardStatus.textContent = 'Stripe confirmó tu tarjeta de prueba.';
    }
  } catch (exception) {
    if (version !== sessionVersion) return;
    cardStatus.textContent = exception.message;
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
      item.textContent = `${line.quantity} × ${line.name} · ${paymentMoney(line.unitAmount)} c/u · ${paymentMoney(line.unitAmount * line.quantity)}`;
      $('#payment-items').append(item);
    }
    $('#payment-total').textContent = paymentMoney(order.total);
    orderPayable = ['open', 'checkout'].includes(order.status);
    updatePaymentControls();
    payButton.textContent = order.status === 'paid' ? 'Pago confirmado' : 'Realizar el pago';
    if (!orderPayable && checkoutStatus.textContent) checkoutStatus.textContent = '';
    const messages = {
      paid: 'Stripe confirmó el pago.',
      expired: 'La orden expiró. Pide un nuevo QR al tendero.',
      cancelled: 'La orden fue cancelada. Pide un nuevo QR al tendero.',
    };
    status.textContent = messages[order.status] || 'Revisa los productos antes de pagar. La confirmación puede tardar unos segundos al volver de Stripe.';
    if (order.status === 'paid' && !lastPaid) { lastPaid = true; toast('¡Pago confirmado! Tu compra quedó registrada.'); }
  } catch (exception) {
    if (version !== sessionVersion) return;
    orderPayable = false;
    updatePaymentControls();
    if (status.textContent !== exception.message) status.textContent = exception.message;
  }
}

async function refreshHistory(version) {
  try {
    const { orders } = await readPayment('/history/purchases');
    if (version !== sessionVersion) return;
    if (purchaseHistoryStatus.textContent) purchaseHistoryStatus.textContent = '';
    renderPaymentHistory($('#purchase-history'), orders);
    $('#personal-purchase-count').textContent = orders.length.toLocaleString('es-MX');
    $('#personal-purchase-total').textContent = paymentMoney(orders.reduce((total, order) => total + order.total, 0));
    $('#personal-history-badge').textContent = `${orders.length} ${orders.length === 1 ? 'PAGO' : 'PAGOS'}`;
    const latest = orders[0];
    $('#personal-last-purchase').textContent = latest ? new Date(latest.paid * 1000).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Aún no tienes compras';
    $('#personal-last-detail').textContent = latest ? `${latest.items.length} ${latest.items.length === 1 ? 'producto' : 'productos'} · ${paymentMoney(latest.total)}` : 'Escanea un QR para comenzar';
    historyLoaded = true;
  } catch (exception) {
    if (version !== sessionVersion) return;
    if (purchaseHistoryStatus.textContent !== exception.message) purchaseHistoryStatus.textContent = exception.message;
    if (!historyLoaded) {
      $('#purchase-history').replaceChildren();
      $('#personal-last-purchase').textContent = 'Historial no disponible';
      $('#personal-history-badge').textContent = '—';
    }
  }
}

async function refresh() {
  if (refreshing || !account) return;
  const version = sessionVersion;
  refreshing = true;
  try {
    await Promise.all([orderId ? refreshOrder(version) : undefined, refreshHistory(version)]);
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
  try {
    if (!auth) throw new Error('Espera a que cargue la sesión.');
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (exception) {
    status.textContent = googleSignInError(exception) || exception.message;
  } finally {
    loginButton.disabled = false;
  }
});
logoutButton.addEventListener('click', async () => {
  if (!account || logoutButton.disabled) return;
  logoutButton.disabled = true;
  focusSignIn = true;
  try { await signOut(auth); }
  catch (exception) { focusSignIn = false; error(exception); }
  finally { logoutButton.disabled = false; }
});
cardSetup.addEventListener('click', async () => {
  if (!account || cardBusy) return;
  const version = sessionVersion;
  cardBusy = true;
  renderBuyerCard(savedCard);
  cardStatus.textContent = 'Abriendo Stripe para guardar tu tarjeta…';
  try {
    const result = await paymentRequest('/buyer/card/setup', { orderId: orderId && orderPayable ? orderId : null });
    if (version === sessionVersion) location.assign(result.url);
  } catch (exception) {
    if (version !== sessionVersion) return;
    cardBusy = false;
    renderBuyerCard(savedCard);
    cardStatus.textContent = exception.message;
  }
});

cardRemove.addEventListener('click', async () => {
  if (!account || !savedCard || cardBusy) return;
  const version = sessionVersion;
  cardBusy = true;
  renderBuyerCard(savedCard);
  try {
    await paymentRequest('/buyer/card/remove', {});
    if (version !== sessionVersion) return;
    renderBuyerCard(null);
    cardStatus.textContent = 'Tarjeta quitada de IROS.';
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
  if (!account || !orderPayable || checkoutInFlight) return;
  const version = sessionVersion;
  checkoutInFlight = true;
  updatePaymentControls();
  checkoutStatus.textContent = payWithCard ? 'Confirmando tu pago de prueba…' : 'Abriendo Stripe Checkout…';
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
      checkoutStatus.textContent = 'Stripe pidió otro paso para esta tarjeta. Continúa con Stripe Checkout para completar el pago.';
    } else {
      checkoutStatus.textContent = result.paid ? 'Stripe confirmó tu pago.' : 'Stripe está procesando tu pago.';
      await refreshOrder(version);
      if (result.paid) await refreshHistory(version);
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
payButton.addEventListener('click', () => startCheckout(Boolean(savedCard && !useHostedCheckout)));
alternatePay.addEventListener('click', () => startCheckout(false));
function openScanned(value) {
  const path = paymentLink(value, location.origin);
  stopCamera();
  scanStatus.textContent = 'QR reconocido. Abriendo la orden…';
  location.assign(path);
}
function stopCamera() {
  cameraGeneration++;
  cancelAnimationFrame(frame); stream?.getTracks().forEach(track => track.stop()); stream = null;
  $('#scan-video').srcObject = null; $('#scan-video').hidden = true; $('#scan-stop').hidden = true; $('#scan-start').disabled = false;
}
$('#scan-form').addEventListener('submit', event => { event.preventDefault(); try { openScanned($('#scan-link').value); } catch (exception) { scanStatus.textContent = exception.message; } });
$('#scan-stop').addEventListener('click', stopCamera);
$('#scan-start').addEventListener('click', async () => {
  $('#scan-start').disabled = true;
  scanStatus.textContent = '';
  const generation = ++cameraGeneration;
  try {
    const acquired = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 640 } }, audio: false });
    if (generation !== cameraGeneration || document.hidden) { acquired.getTracks().forEach(track => track.stop()); return; }
    stream = acquired;
    const video = $('#scan-video'); video.srcObject = stream; video.hidden = false; $('#scan-stop').hidden = false; await video.play();
    const canvas = document.createElement('canvas'); const context = canvas.getContext('2d', { willReadFrequently: true });
    let last = 0;
    function scan(now) {
      if (!stream) return;
      if (now - last > 200 && video.readyState >= 2) {
        last = now; canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        context.drawImage(video, 0, 0); const image = context.getImageData(0, 0, canvas.width, canvas.height);
        const result = jsQR(image.data, image.width, image.height);
        if (result) { try { openScanned(result.data); return; } catch (exception) { scanStatus.textContent = exception.message; } }
      }
      frame = requestAnimationFrame(scan);
    }
    frame = requestAnimationFrame(scan);
  } catch { stopCamera(); scanStatus.textContent = 'No se pudo abrir la cámara. Permite el acceso y usa HTTPS; también puedes pegar el enlace del QR.'; }
});
window.addEventListener('pagehide', () => { clearInterval(timer); stopCamera(); });
window.addEventListener('pageshow', event => {
  if (event.persisted && account && main.dataset.connectReturn !== 'true') {
    scanStatus.textContent = '';
    checkoutInFlight = false;
    checkoutStatus.textContent = '';
    cardBusy = false;
    renderBuyerCard(savedCard);
    startRefresh();
  }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) stopCamera(); });
getFirebaseContext().then(({ app }) => {
  auth = getAuth(app);
  onAuthStateChanged(auth, async user => {
    const version = ++sessionVersion;
    const wasSignedIn = !!account;
    clearInterval(timer); account = user?.uid || null; lastPaid = false;
    refreshing = false;
    historyLoaded = false;
    checkoutInFlight = orderPayable = false;
    cardBusy = cardLoaded = useHostedCheckout = false;
    cardStatus.textContent = '';
    renderBuyerCard(null);
    checkoutStatus.textContent = '';
    loginButton.hidden = !!user; logoutButton.hidden = !user;
    $('#personal-signin-title').hidden = !!user;
    $('#personal-dashboard').hidden = !user;
    $('#personal-user-name').textContent = user?.displayName?.trim().split(/\s+/)[0] || 'bienvenido';
    if (signInMedia) {
      signInMedia.hidden = !!user;
      signInMedia.parentElement.classList.toggle('lg-d-grid', !user);
      syncSignInVideo();
    }
    $('#payment-summary').hidden = true;
    $('#payment-items').replaceChildren();
    $('#payment-total').textContent = '';
    $('#purchase-history').textContent = 'Cargando tus compras…';
    $('#personal-purchase-count').textContent = '—';
    $('#personal-purchase-total').textContent = '—';
    $('#personal-last-purchase').textContent = 'Cargando…';
    $('#personal-last-detail').textContent = '';
    $('#personal-history-badge').textContent = '…';
    purchaseHistoryStatus.textContent = '';
    scanStatus.textContent = '';
    status.textContent = user ? (orderId ? 'Cargando la orden…' : '') : signInPrompt;
    if (!user) {
      if (wasSignedIn) stopCamera();
      $('#purchase-history').textContent = 'Inicia sesión para consultar tus compras.';
      if (focusSignIn) { focusSignIn = false; loginButton.focus(); }
      return;
    }
    if (main.dataset.connectReturn === 'true') {
      try {
        if (oauth.get('error')) throw new Error('La conexión con Stripe fue cancelada.');
        await paymentRequest('/connect/complete', { code: oauth.get('code'), state: oauth.get('state') });
        if (version === sessionVersion) location.replace('/business/settings#stripe-payments');
      } catch (exception) { if (version === sessionVersion) error(exception); }
      return;
    }
    void loadBuyerCard(version);
    startRefresh();
  });
}).catch(error);
