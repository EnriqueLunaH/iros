import { language, locale, t } from './i18n.mjs';
import { getAuth, onAuthStateChanged, onIdTokenChanged, GoogleAuthProvider, signInWithPopup, signOut } from '@firebase/auth';
import { getFirebaseContext } from './firebase-client.js';
import { googleSignInError } from './google-sign-in-error.mjs';
import { syncBusinessSession } from './business-session.mjs';
import { paymentRequest, paymentMoney } from './payment-client.js';
import { renderPaymentTable } from './payment-history.mjs';
import { createPurchaseOverview } from './personal-overview.mjs';
import { updateSidebarSession } from './sidebar-session.mjs';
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
let paypalCancelled = orderId && params.get('paypal_cancelled') === '1';
if (paypalCancelled) {
  history.replaceState(null, '', location.pathname);
}
let auth, account = null, timer, previousOrderStatus, reportedReadFailure, refreshing = false;
let sessionVersion = 0;
let focusSignIn = false, focusWorkspace = false;
let checkoutInFlight = false, attemptedPayment = false, orderAction;
let historySnapshot, historyData;
const loginButton = $('#buyer-login');
const logoutButtons = document.querySelectorAll('#buyer-logout, [data-personal-logout]');
const payButton = $('#payment-pay');
const checkoutStatus = $('#payment-checkout-status');
const status = $('#payment-status');
const orderStatus = $('#payment-order-status');
const orderCodeInput = $('#order-code');
const orderCodeSubmit = $('#order-code-submit');
const orderCodeStatus = $('#order-code-status');
const purchaseHistory = $('#purchase-history');
const recentPurchases = $('#purchase-recent');
const historyStatus = $('#purchase-history-status');
const overview = $('[data-route-section="overview"]');
const updateOverview = overview && createPurchaseOverview(overview);
const historyBadge = $('#personal-history-badge');
const signInPrompt = orderId ? t('Accede a tu cuenta Personal para revisar y pagar la orden.')
  : t('Accede a tu perfil Personal para consultar tus compras y pagar con código.');
const error = exception => { status.textContent = exception.message; };
const paymentIssue = message => document.dispatchEvent(new CustomEvent('iros:payment-issue', { detail: { message } }));
const orderIssues = {
  failed: 'PayPal no completó el pago',
  verification_required: 'El pago requiere verificación',
  expired: 'La orden expiró',
  cancelled: 'La orden fue cancelada',
};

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
    if (previousOrderStatus === 'paid' && order.status !== 'paid') return;
    reportedReadFailure = false;
    $('#payment-summary').hidden = false;
    $('#payment-items').replaceChildren();
    for (const line of order.items) {
      const item = document.createElement('li');
      item.className = 'charge-line';
      const description = document.createElement('div');
      description.textContent = `${line.quantity} × ${line.name}`;
      const unit = document.createElement('small');
      unit.textContent = t('{0} c/u', paymentMoney(line.unitAmount));
      description.append(unit);
      const total = document.createElement('strong');
      total.dataset.lineTotal = '';
      total.textContent = paymentMoney(line.unitAmount * line.quantity);
      item.append(description, total);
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
    $('#personal-page-title').textContent = $('[data-workspace-title]').textContent =
      paid ? t('Pago confirmado') : t('Revisa tu compra');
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
    if (order.status !== previousOrderStatus) {
      if (paid) {
        $('#personal-page-title').focus({ preventScroll: true });
        if (previousOrderStatus || attemptedPayment) {
          document.dispatchEvent(new CustomEvent('iros:purchase-confirmed', { detail: { total: order.total } }));
        }
      } else if (Object.hasOwn(orderIssues, order.status)) {
        paymentIssue(t(orderIssues[order.status]));
      }
      previousOrderStatus = order.status;
    }
  } catch (exception) {
    if (version !== sessionVersion || previousOrderStatus === 'paid') return;
    orderAction = undefined;
    updatePaymentControls();
    if (orderStatus.textContent !== exception.message) orderStatus.textContent = exception.message;
    if (!reportedReadFailure && document.documentElement.dataset.internetState !== 'offline') {
      reportedReadFailure = true;
      paymentIssue(t('No se pudo consultar el pedido'));
    }
  }
}

async function refreshHistory(version) {
  try {
    const result = await requestWithTimeout('/history/purchases');
    if (version !== sessionVersion) return;
    const snapshot = JSON.stringify(result);
    const hadError = !!historyStatus.textContent;
    if (hadError) historyStatus.textContent = '';
    if (snapshot === historySnapshot && !hadError) return;
    const { orders, summary } = result;
    updateOverview(summary, orders[0]);
    if (snapshot !== historySnapshot) {
      renderPaymentTable(recentPurchases, orders.slice(0, 5), '', true);
      renderPaymentTable(purchaseHistory, orders);
      historyBadge.textContent = `${orders.length.toLocaleString(locale)} ${orders.length === 1 ? t('pago') : t('pagos')}`;
      historyBadge.hidden = false;
    }
    historyData = result;
    historySnapshot = snapshot;
  } catch (exception) {
    if (version !== sessionVersion || historyStatus.textContent === exception.message) return;
    historyStatus.textContent = exception.message;
    updateOverview(historyData?.summary, historyData?.orders[0], exception.message);
    if (!historyData) {
      recentPurchases.replaceChildren();
      purchaseHistory.replaceChildren();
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
  $('[data-workspace-title]').textContent = $('[data-route-section]:not([hidden])').dataset.routeLabel;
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
async function logout(event) {
  if (!account || event.currentTarget.disabled) return;
  for (const button of logoutButtons) button.disabled = true;
  focusSignIn = true;
  try { await signOut(auth); }
  catch (exception) { focusSignIn = false; toast(exception.message); }
  finally { for (const button of logoutButtons) button.disabled = false; }
}
for (const button of logoutButtons) button.addEventListener('click', logout);
$('#overview-sales-retry')?.addEventListener('click', refresh);

async function submitOrder(action, paypalOrder) {
  if (!account || !action || checkoutInFlight) return;
  const version = sessionVersion;
  checkoutInFlight = true;
  attemptedPayment = true;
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
    if (version === sessionVersion && previousOrderStatus !== 'paid') {
      checkoutStatus.textContent = exception.message;
      paymentIssue(action === 'capture' ? t('No se pudo confirmar el pago') : t('No se pudo continuar con el pago'));
    }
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
    if (section === 'pay') {
      orderCodeInput.focus();
      paymentIssue(t('No se pudo abrir el pedido'));
    }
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
    clearInterval(timer); account = user?.uid || null;
    previousOrderStatus = undefined;
    reportedReadFailure = false;
    document.dispatchEvent(new CustomEvent('iros:auth', { detail: { uid: account } }));
    refreshing = false;
    historyData = historySnapshot = undefined;
    checkoutInFlight = false;
    attemptedPayment = false;
    orderAction = undefined;
    updatePaymentControls();
    updateSidebarSession(document, user);
    if (purchaseHistory) $('#personal-account-email').textContent = $('#sidebar-account-email').textContent;
    if (orderId) {
      checkoutStatus.textContent = paypalCancelled ? t('Cancelaste el pago en PayPal. Puedes volver a intentarlo.') : '';
      $('#personal-page-title').textContent = $('[data-workspace-title]').textContent = t('Revisa tu compra');
      orderStatus.textContent = t('Cargando la orden…');
      $('#payment-summary').hidden = true;
      $('#payment-items').replaceChildren();
      $('#payment-total').textContent = '';
    }
    if (purchaseHistory) {
      purchaseHistory.textContent = recentPurchases.textContent = t('Cargando tus compras…');
      historyBadge.hidden = true;
      historyBadge.textContent = historyStatus.textContent = '';
      updateOverview();
    }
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
    if (paypalCancelled) {
      paypalCancelled = false;
      paymentIssue(t('Cancelaste el pago en PayPal'));
    }
    if (paypalReturn) void submitOrder('checkout', paypalReturn);
    syncSectionRequests();
  });
}).catch(error);
