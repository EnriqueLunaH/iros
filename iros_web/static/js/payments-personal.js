import { language, locale, t } from './i18n.mjs';
import { getAuth, onAuthStateChanged, onIdTokenChanged, GoogleAuthProvider, signInWithPopup, signOut } from '@firebase/auth';
import { getFirebaseContext } from './firebase-client.js';
import { googleSignInError } from './google-sign-in-error.mjs';
import { syncBusinessSession } from './business-session.mjs';
import { paymentRequest, paymentMoney, renderPaymentHistory } from './payment-client.js';
import { createRoniToast } from './roni-toast.js';
import { initSignInVideo } from './signin-video.mjs';

const $ = selector => document.querySelector(selector);
const toast = createRoniToast($('#payment-toast'), $('#payment-toast-message'), $('#payment-toast-close'));
const main = document.querySelector('main');
let section = main.dataset.personalSection;
const orderId = main.dataset.paymentOrder;
const access = $('#personal-access');
const workspace = $('#personal-dashboard');
const params = new URLSearchParams(location.search);
let paypalReturn = orderId && params.get('paypal_checkout') === '1' ? params.get('token') : null;
const paypalCancelled = orderId && params.get('paypal_cancelled') === '1';
if (paypalCancelled) {
  history.replaceState(null, '', location.pathname);
}
let auth, account = null, timer, lastPaid = false, refreshing = false;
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
const orderCodeInput = $('#order-code');
const orderCodeSubmit = $('#order-code-submit');
const orderCodeStatus = $('#order-code-status');
const purchaseHistory = $('#purchase-history');
const historyStatuses = document.querySelectorAll('#purchase-history-status, #purchase-overview-status');
const historyBadge = $('#personal-history-badge');
const signInPrompt = orderId ? t('Accede a tu cuenta Personal para revisar y pagar la orden.')
  : t('Accede a tu perfil Personal para consultar tus compras y pagar con código.');
const error = exception => { status.textContent = exception.message; };

const syncSignInVideo = initSignInVideo(access);

async function requestWithTimeout(path, payload) {
  const controller = new AbortController();
  let timeout;
  try {
    return await Promise.race([
      paymentRequest(path, payload, controller.signal),
      new Promise((_, reject) => {
        timeout = setTimeout(() => {
          reject(new Error(payload ? t('La búsqueda tardó demasiado. Intenta nuevamente.')
            : t('La consulta tardó demasiado. IROS volverá a intentarlo.')));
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
    const order = await requestWithTimeout('/orders/' + encodeURIComponent(orderId));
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
    const awaitingApproval = order.status === 'awaiting_approval';
    const readyToConfirm = order.status === 'ready_to_confirm';
    const paid = order.status === 'paid';
    const mayPay = order.canPay && (awaitingApproval || ['open', 'checkout'].includes(order.status));
    const pending = order.status === 'processing';
    orderAction = mayPay ? 'checkout' : order.canPay && (pending || readyToConfirm) ? 'capture' : undefined;
    updatePaymentControls();
    payButton.textContent = paid ? t('Pago confirmado') : pending ? t('Verificar pago en PayPal') :
      readyToConfirm ? t('Confirmar pago en IROS') : awaitingApproval ? t('Continuar en PayPal') : t('Pagar con PayPal');
    payButton.hidden = paid;
    $('#personal-page-title').textContent = paid ? t('Pago confirmado') : t('Revisa tu compra');
    $('#payment-total-label').textContent = paid ? t('Total pagado (MXN)') : t('Total a pagar (MXN)');
    $('#payment-success').hidden = !paid;
    $('#payment-method-note').hidden = paid;
    if (!mayPay && !orderAction) checkoutStatus.textContent = '';
    const messages = {
      paid: t('PayPal confirmó el pago.'),
      processing: t('PayPal está procesando tu pago de prueba.'),
      awaiting_approval: t('Elige un método de pago en PayPal Sandbox y vuelve a IROS.'),
      ready_to_confirm: t('Tu método de pago está listo. Confirma la compra en IROS.'),
      failed: t('PayPal no completó el pago. Pide una nueva orden a la tienda.'),
      verification_required: t('PayPal pidió una verificación adicional. El pago sigue sin completarse.'),
      expired: t('La orden expiró. Pide una nueva orden a la tienda.'),
      cancelled: t('La orden fue cancelada. Pide una nueva orden a la tienda.'),
    };
    const message = messages[order.status] || (!order.canPay
      ? t('Esta orden debe pagarla el cliente autorizado.')
      : t('Revisa los productos y elige un método de pago en PayPal Sandbox.'));
    if (orderStatus.textContent !== message) orderStatus.textContent = message;
    if (paid && !lastPaid) {
      lastPaid = true;
      $('#personal-page-title').focus({ preventScroll: true });
      toast(t('¡Pago confirmado! Tu compra quedó registrada.'));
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
    const { orders } = await requestWithTimeout('/history/purchases');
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
      $('#personal-last-detail').textContent = latest ? `${latest.items.length} ${latest.items.length === 1 ? t('producto') : t('productos')} · ${paymentMoney(latest.total)}` : t('Usa un código para comenzar');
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
async function submitOrder(action, paypalOrder) {
  if (!account || !action || checkoutInFlight) return;
  const version = sessionVersion;
  checkoutInFlight = true;
  updatePaymentControls();
  checkoutStatus.textContent = action === 'capture'
    ? t('Verificando el pago con PayPal…') : t('Procesando tu pago con PayPal…');
  try {
    const result = await paymentRequest('/orders/' + encodeURIComponent(orderId) + '/' + action, paypalOrder ? { paypalOrder } : {});
    if (version !== sessionVersion) return;
    if (result.url) { location.assign(result.url); return; }
    if (paypalOrder) {
      paypalReturn = null;
      history.replaceState(null, '', location.pathname);
    }
    checkoutStatus.textContent = '';
    await refreshOrder(version);
  } catch (exception) {
    if (version === sessionVersion) checkoutStatus.textContent = exception.message;
  } finally {
    if (version === sessionVersion) {
      checkoutInFlight = false;
      updatePaymentControls();
    }
  }
}

payButton?.addEventListener('click', () => submitOrder(orderAction));
$('#order-code-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  if (!account || orderCodeSubmit.disabled) return;
  const code = orderCodeInput.value.trim();
  if (!/^[0-9]{5}$/.test(code)) {
    orderCodeStatus.textContent = t('Ingresa un código de cinco dígitos.');
    orderCodeInput.focus();
    return;
  }

  const version = sessionVersion;
  orderCodeSubmit.disabled = true;
  orderCodeStatus.textContent = t('Buscando el pedido…');
  try {
    const result = await requestWithTimeout('/orders/redeem-code', { code });
    if (version !== sessionVersion || section !== 'pay') return;
    if (typeof result.id !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(result.id)) {
      throw new Error(t('No se pudo abrir el pedido. Intenta nuevamente.'));
    }
    orderCodeInput.value = '';
    orderCodeStatus.textContent = t('Abriendo el pedido…');
    location.assign('/pay/' + result.id);
  } catch (exception) {
    if (version !== sessionVersion) return;
    orderCodeStatus.textContent = exception.message;
    if (section === 'pay') orderCodeInput.focus();
  } finally {
    if (version === sessionVersion) orderCodeSubmit.disabled = false;
  }
});
window.addEventListener('pagehide', () => clearInterval(timer));
window.addEventListener('pageshow', event => {
  if (!event.persisted || !account) return;
  if (orderCodeStatus) orderCodeStatus.textContent = '';
  if (checkoutStatus) checkoutStatus.textContent = '';
  checkoutInFlight = false;
  updatePaymentControls();
  syncSectionRequests();
});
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
    clearInterval(timer); account = user?.uid || null; lastPaid = false;
    refreshing = false;
    historySnapshot = undefined;
    checkoutInFlight = false;
    orderAction = undefined;
    updatePaymentControls();
    if (orderId) {
      checkoutStatus.textContent = paypalCancelled ? t('Cancelaste el pago en PayPal. Puedes volver a intentarlo.') : '';
      $('#personal-page-title').textContent = t('Revisa tu compra');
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
    if (orderCodeInput) {
      orderCodeInput.value = '';
      orderCodeStatus.textContent = '';
      orderCodeSubmit.disabled = false;
    }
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
    if (paypalReturn) void submitOrder('checkout', paypalReturn);
    syncSectionRequests();
  });
}).catch(error);
