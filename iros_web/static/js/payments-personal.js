import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut } from '@firebase/auth';
import { getFirebaseContext } from './firebase-client.js';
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
if (main.dataset.connectReturn === 'true') history.replaceState(null, '', location.pathname);
let auth, account = null, timer, stream, frame, lastPaid = false, refreshing = false, cameraGeneration = 0;
let sessionVersion = 0;
let focusSignIn = false;
let checkoutInFlight = false, orderPayable = false;
const loginButton = $('#buyer-login');
const logoutButton = $('#buyer-logout');
const payButton = $('#payment-pay');
const checkoutStatus = $('#payment-checkout-status');
const status = $('#payment-status');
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

async function refresh() {
  if (refreshing || !account) return;
  const version = sessionVersion;
  let loadingOrder = !!orderId;
  refreshing = true;
  try {
    if (orderId) {
      const order = await paymentRequest('/orders/' + encodeURIComponent(orderId));
      if (version !== sessionVersion) return;
      $('#payment-summary').hidden = false;
      $('#payment-items').replaceChildren();
      for (const line of order.items) {
        const item = document.createElement('li'); item.className = 'py-md border-b-1 border-b-solid border-subtle';
        item.textContent = `${line.quantity} × ${line.name} · ${paymentMoney(line.unitAmount)} c/u · ${paymentMoney(line.unitAmount * line.quantity)}`;
        $('#payment-items').append(item);
      }
      $('#payment-total').textContent = paymentMoney(order.total);
      orderPayable = ['open', 'checkout'].includes(order.status);
      payButton.disabled = checkoutInFlight || !orderPayable;
      payButton.textContent = order.status === 'paid' ? 'Pago confirmado' : 'Realizar el pago';
      if (!orderPayable && checkoutStatus.textContent) checkoutStatus.textContent = '';
      $('#payment-status').textContent = order.status === 'paid' ? 'Stripe confirmó tu pago. Ya aparece en tus compras.' : order.status === 'expired' ? 'La orden expiró. Pide un nuevo QR al tendero.' : 'Revisa los productos antes de pagar. La confirmación puede tardar unos segundos al volver de Stripe.';
      if (order.status === 'paid' && !lastPaid) { lastPaid = true; toast('¡Pago confirmado! Tu compra quedó registrada.'); }
      loadingOrder = false;
    }
    const { orders } = await paymentRequest('/history/purchases');
    if (version !== sessionVersion) return;
    if (purchaseHistoryStatus.textContent) purchaseHistoryStatus.textContent = '';
    renderPaymentHistory($('#purchase-history'), orders);
    $('#personal-purchase-count').textContent = orders.length.toLocaleString('es-MX');
    $('#personal-purchase-total').textContent = paymentMoney(orders.reduce((total, order) => total + order.total, 0));
    $('#personal-history-badge').textContent = `${orders.length} ${orders.length === 1 ? 'PAGO' : 'PAGOS'}`;
    const latest = orders[0];
    $('#personal-last-purchase').textContent = latest ? new Date(latest.paid * 1000).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Aún no tienes compras';
    $('#personal-last-detail').textContent = latest ? `${latest.items.length} ${latest.items.length === 1 ? 'producto' : 'productos'} · ${paymentMoney(latest.total)}` : 'Escanea un QR para comenzar';
  } catch (exception) {
    if (version !== sessionVersion) return;
    const target = loadingOrder ? status : purchaseHistoryStatus;
    if (target.textContent !== exception.message) target.textContent = exception.message;
  } finally {
    if (version === sessionVersion) refreshing = false;
  }
}
loginButton.addEventListener('click', async () => { try { if (!auth) throw new Error('Espera a que cargue la sesión.'); await signInWithPopup(auth, new GoogleAuthProvider()); } catch (exception) { error(exception); } });
logoutButton.addEventListener('click', async () => {
  if (!account || logoutButton.disabled) return;
  logoutButton.disabled = true;
  focusSignIn = true;
  try { await signOut(auth); }
  catch (exception) { focusSignIn = false; error(exception); }
  finally { logoutButton.disabled = false; }
});
payButton.addEventListener('click', async () => {
  if (!account || !orderPayable || checkoutInFlight) return;
  const version = sessionVersion;
  checkoutInFlight = true;
  payButton.disabled = true;
  checkoutStatus.textContent = 'Abriendo Stripe Checkout…';
  try {
    const result = await paymentRequest('/orders/' + encodeURIComponent(orderId) + '/checkout', {});
    if (version === sessionVersion) location.assign(result.url);
  } catch (exception) {
    if (version !== sessionVersion) return;
    checkoutInFlight = false;
    payButton.disabled = !orderPayable;
    checkoutStatus.textContent = orderPayable ? exception.message : '';
  }
});
function openScanned(value) {
  const path = paymentLink(value, location.origin);
  stopCamera(); location.assign(path);
}
function stopCamera() {
  cameraGeneration++;
  cancelAnimationFrame(frame); stream?.getTracks().forEach(track => track.stop()); stream = null;
  $('#scan-video').srcObject = null; $('#scan-video').hidden = true; $('#scan-stop').hidden = true; $('#scan-start').disabled = false;
}
$('#scan-form').addEventListener('submit', event => { event.preventDefault(); try { openScanned($('#scan-link').value); } catch (exception) { error(exception); } });
$('#scan-stop').addEventListener('click', stopCamera);
$('#scan-start').addEventListener('click', async () => {
  $('#scan-start').disabled = true;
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
        if (result) { try { openScanned(result.data); return; } catch (exception) { error(exception); } }
      }
      frame = requestAnimationFrame(scan);
    }
    frame = requestAnimationFrame(scan);
  } catch { stopCamera(); error(new Error('No se pudo abrir la cámara. Permite el acceso y usa HTTPS; también puedes pegar el enlace del QR.')); }
});
window.addEventListener('pagehide', () => { clearInterval(timer); stopCamera(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) stopCamera(); });
getFirebaseContext().then(({ app }) => {
  auth = getAuth(app);
  onAuthStateChanged(auth, async user => {
    const version = ++sessionVersion;
    const wasSignedIn = !!account;
    clearInterval(timer); account = user?.uid || null; lastPaid = false;
    refreshing = false;
    checkoutInFlight = orderPayable = false;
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
    $('#purchase-history').replaceChildren();
    $('#personal-purchase-count').textContent = '—';
    $('#personal-purchase-total').textContent = '—';
    $('#personal-last-purchase').textContent = 'Cargando…';
    $('#personal-last-detail').textContent = '';
    $('#personal-history-badge').textContent = '…';
    purchaseHistoryStatus.textContent = '';
    status.textContent = user ? '' : signInPrompt;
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
    await refresh();
    if (version === sessionVersion) timer = setInterval(refresh, 3000);
  });
}).catch(error);
