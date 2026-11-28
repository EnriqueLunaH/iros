import { t, locale } from './i18n.mjs';
import { getAuth } from '@firebase/auth';
import { getToken } from '@firebase/app-check';
import { getFirebaseContext } from './firebase-client.js';
import { showDebugRegistration } from './app-check-debug.mjs';
import QRCode from 'qrcode';

export async function paymentRequest(path, body, signal) {
  const { app, appCheck, config } = await getFirebaseContext();
  const user = getAuth(app).currentUser;
  if (!user) throw new Error(t('Inicia sesión para continuar.'));
  const [token, attestation] = await Promise.all([user.getIdToken(), getToken(appCheck, false).catch(error => {
    if (signal?.aborted || !error?.code?.startsWith('appCheck/')) throw error;
    if (config.appCheckDebug && Number(error.customData?.httpStatus) === 403) {
      showDebugRegistration(config);
      const registrationLocation = document.getElementById('workspace') ? t('en Ajustes') : t('al inicio de esta página');
      throw new Error(t('Firebase App Check rechazó este navegador. Abre «Firebase App Check · registrar este navegador» {0} para ver los pasos.', registrationLocation));
    }
    throw new Error(t('No se pudo verificar este navegador con Firebase App Check. Recarga la página y vuelve a intentarlo.'));
  })]);
  if (getAuth(app).currentUser?.uid !== user.uid) throw new Error(t('La cuenta cambió. Intenta nuevamente.'));
  const response = await fetch('/api/payments' + path, {
    method: body === undefined ? 'GET' : 'POST', cache: 'no-store', signal,
    headers: { Authorization: 'Bearer ' + token, 'X-Firebase-AppCheck': attestation.token, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (getAuth(app).currentUser?.uid !== user.uid) throw new Error(t('La cuenta cambió.'));
  if (!response.ok) {
    const message = result.error || t('No se pudo completar la operación.');
    const reference = result.paymentReference;
    throw new Error(reference ? t('{0} Referencia de PayPal: {1}.', message, reference) : message);
  }
  return result;
}

export const paymentMoney = cents => new Intl.NumberFormat(locale, { style: 'currency', currency: 'MXN' }).format(cents / 100);

export function renderPaymentHistory(container, orders) {
  container.replaceChildren();
  if (!orders.length) { container.textContent = t('Todavía no hay pagos confirmados.'); return; }
  for (const order of orders) {
    const item = document.createElement('article');
    item.className = 'p-lg mb-lg rounded-xl border-2 border-solid border-subtle bg-white';
    const title = document.createElement('h3'); title.className = 'm-0 fs-xl';
    title.textContent = t('{0} · Pago confirmado · Prueba', paymentMoney(order.total));
    const detail = document.createElement('p'); detail.className = 'm-0 mt-sm';
    detail.textContent = order.items.map(line => `${line.quantity} × ${line.name} (${t('{0} c/u', paymentMoney(line.unitAmount))})`).join(' · ');
    const date = document.createElement('p'); date.className = 'm-0 mt-sm fs-sm text-muted';
    date.textContent = new Date(order.paid * 1000).toLocaleString(locale);
    item.append(title, detail, date); container.append(item);
  }
}

export function initBusinessPayments({ showFeedback }) {
  const notified = new Set();
  const confirmPayment = id => {
    if (notified.has(id)) return;
    notified.add(id); showFeedback(t('¡Pago confirmado! La venta quedó registrada en tu historial.'));
  };
  window.irosPayments = { request: paymentRequest, qr: url => QRCode.toDataURL(url, { width: 300, margin: 3, errorCorrectionLevel: 'M' }), showFeedback, confirmPayment };
  const status = document.querySelector('#paypal-account-status');
  const chargeStatus = document.querySelector('#charge-paypal-status');
  const shell = document.querySelector('#business-shell');
  const settingsLink = document.querySelector('#paypal-settings-link');
  const salesHistory = document.querySelector('#sales-history');
  const accountIdentity = document.querySelector('#paypal-merchant');
  const accountId = document.querySelector('#paypal-merchant-id');
  const connect = document.querySelector('#paypal-seller-link');
  const params = new URLSearchParams(location.search);
  let sellerReturn = params.has('paypal_link') ? { state: params.get('paypal_link'), merchantId: params.get('merchantIdInPayPal') } : null;
  let linkBusy = false, canLink = false, linkFeedback = '';
  function renderAccount(merchantId, message, available = false) {
    canLink = available;
    accountIdentity.hidden = !merchantId;
    accountId.textContent = merchantId || '';
    settingsLink.hidden = Boolean(merchantId);
    chargeStatus.textContent = message;
    status.textContent = linkFeedback || message;
    connect.hidden = Boolean(merchantId);
    connect.disabled = linkBusy || (!canLink && !sellerReturn);
    connect.textContent = sellerReturn ? t('Verificar vínculo de PayPal') : t('Vincular PayPal Business');
    document.dispatchEvent(new CustomEvent('iros:payment-account', { detail: { ready: Boolean(merchantId) } }));
  }
  let account = null, timer, seen = null, refreshing, accountVersion = 0;
  async function refresh() {
    const version = accountVersion;
    if (refreshing === version || !account) return;
    refreshing = version;
    const checkAccount = ['charge', 'settings'].includes(shell.dataset.activeSection);
    let accountVerified = false;
    try {
      if (checkAccount) {
        const result = await paymentRequest('/account');
        if (version !== accountVersion) return;
        accountVerified = true;
        renderAccount(result.ready ? result.merchantId : null, result.ready
          ? t('Cobros de prueba de PayPal habilitados.')
          : result.canLink ? t('Vincula tu cuenta PayPal Business para habilitar los cobros.')
            : t('El administrador debe habilitar PayPal Sandbox para esta cuenta de Business.'), result.canLink);
      }
      const { orders } = await paymentRequest('/history/sales');
      if (version !== accountVersion) return;
      if (seen) for (const order of orders) if (!seen.has(order.id)) confirmPayment(order.id);
      seen = new Set(orders.map(order => order.id));
      if (salesHistory) renderPaymentHistory(salesHistory, orders);
    } catch (error) {
      if (version !== accountVersion) return;
      if (checkAccount && !accountVerified) renderAccount(null, error.message);
      if (salesHistory) salesHistory.textContent = error.message;
    }
    finally { if (refreshing === version) refreshing = undefined; }
  }
  async function connectSeller() {
    if (!account || linkBusy) return;
    const version = accountVersion;
    linkBusy = connect.disabled = true;
    linkFeedback = status.textContent = t('Verificando vínculo de PayPal…');
    try {
      if (!sellerReturn) {
        const result = await paymentRequest('/account/link', {});
        if (version === accountVersion) { location.assign(result.url); return; }
      } else {
        if (sellerReturn.merchantId) await paymentRequest('/account/complete', sellerReturn);
        if (version !== accountVersion) return;
        linkFeedback = sellerReturn.merchantId ? '' : t('La vinculación de PayPal se canceló.');
        sellerReturn = null;
        history.replaceState(null, '', location.pathname + '#paypal-payments');
        void refresh();
      }
    } catch (error) {
      if (version === accountVersion) linkFeedback = status.textContent = error.message;
    } finally {
      if (version === accountVersion) {
        linkBusy = false;
        connect.disabled = !canLink && !sellerReturn;
      }
    }
  }
  connect.addEventListener('click', connectSeller);
  document.addEventListener('iros:auth', event => {
    if (account === event.detail.uid) return;
    clearInterval(timer); account = event.detail.uid;
    accountVersion++;
    linkBusy = false; linkFeedback = '';
    seen = null; notified.clear();
    if (salesHistory) salesHistory.replaceChildren();
    renderAccount(null, account ? t('Cargando…') : t('Inicia sesión para verificar la configuración de PayPal.'));
    if (!account) return;
    if (sellerReturn) void connectSeller();
    void refresh(); timer = setInterval(refresh, 5000);
  });
  document.addEventListener('iros:route', () => void refresh());
  window.addEventListener('pagehide', () => clearInterval(timer));
}
