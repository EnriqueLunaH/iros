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
    const reference = result.stripeRequestId;
    throw new Error(reference ? t('{0} Referencia de Stripe: {1}.', message, reference) : message);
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
  const connect = document.querySelector('#stripe-connect');
  const onboarding = document.querySelector('#stripe-onboarding');
  let resumeOnboarding = new URLSearchParams(location.search).get('stripe_onboarding') === 'refresh';
  const status = document.querySelector('#stripe-account-status');
  const chargeStatus = document.querySelector('#charge-stripe-status');
  const shell = document.querySelector('#business-shell');
  const linkedBadge = document.querySelector('#stripe-linked-badge');
  const accountIdentity = document.querySelector('#stripe-account-identity');
  const accountId = document.querySelector('#stripe-account-id');
  function clearAccountIdentity() {
    if (linkedBadge) linkedBadge.hidden = true;
    if (accountIdentity) accountIdentity.hidden = true;
    if (accountId) accountId.textContent = '';
    if (onboarding) onboarding.hidden = true;
  }
  const settingsLink = document.querySelector('#stripe-settings-link');
  const history = document.querySelector('#sales-history');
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
        const commonStatus = result.ready ? t('Pagos de prueba habilitados.') : result.connected
          ? t('Cuenta vinculada. Stripe todavía no habilita los cobros; completa la activación de tu cuenta.') : '';
        status.textContent = commonStatus || t('Tu tienda todavía no tiene una cuenta Stripe vinculada.');
        chargeStatus.textContent = commonStatus || t('Vincula tu cuenta Stripe desde Ajustes para generar un QR de pago.');
        if (linkedBadge) linkedBadge.hidden = !result.connected;
        if (accountIdentity) accountIdentity.hidden = !result.connected || !result.accountId;
        if (accountId) accountId.textContent = result.connected ? result.accountId || '' : '';
        if (onboarding) onboarding.hidden = !result.connected || result.ready;
        if (connect) {
          connect.hidden = result.ready;
          connect.textContent = result.connected ? t('Volver a vincular Stripe') : t('Vincular mi cuenta Stripe');
        }
        if (settingsLink) {
          settingsLink.hidden = result.ready;
          settingsLink.textContent = result.connected ? t('Revisar Stripe en Ajustes') : t('Vincular Stripe en Ajustes');
        }
      }
      const { orders } = await paymentRequest('/history/sales');
      if (version !== accountVersion) return;
      if (seen) for (const order of orders) if (!seen.has(order.id)) confirmPayment(order.id);
      seen = new Set(orders.map(order => order.id));
      if (history) renderPaymentHistory(history, orders);
    } catch (error) {
      if (version !== accountVersion) return;
      if (checkAccount && !accountVerified) {
        clearAccountIdentity();
        status.textContent = chargeStatus.textContent = error.message;
      }
      if (history) history.textContent = error.message;
    }
    finally { if (refreshing === version) refreshing = undefined; }
  }
  document.addEventListener('iros:auth', event => {
    if (account === event.detail.uid) return;
    clearInterval(timer); account = event.detail.uid;
    accountVersion++;
    clearAccountIdentity();
    seen = null; notified.clear();
    if (history) history.replaceChildren();
    if (connect) { connect.disabled = !account; connect.hidden = false; }
    if (onboarding) onboarding.disabled = !account;
    if (settingsLink) settingsLink.hidden = false;
    status.textContent = account ? t('Cargando…') : t('Inicia sesión para vincular tu cuenta de Stripe.');
    chargeStatus.textContent = account ? t('Cargando…') : t('Inicia sesión para comprobar tu cuenta de Stripe.');
    if (!account) return;
    void refresh(); timer = setInterval(refresh, 5000);
    if (resumeOnboarding && onboarding) {
      resumeOnboarding = false;
      window.history.replaceState(null, '', '/business/settings#stripe-payments');
      void startOnboarding();
    }
  });
  document.addEventListener('iros:route', () => void refresh());
  connect?.addEventListener('click', async () => {
    connect.disabled = true;
    try { const result = await paymentRequest('/connect', {}); location.assign(result.url); }
    catch (error) { showFeedback(error.message); connect.disabled = false; }
  });
  async function startOnboarding() {
    if (!account) return;
    onboarding.disabled = true;
    try {
      const result = await paymentRequest('/account/onboarding', {});
      location.assign(result.url);
    } catch (error) { showFeedback(error.message); onboarding.disabled = !account; }
  }
  onboarding?.addEventListener('click', startOnboarding);
  window.addEventListener('pagehide', () => clearInterval(timer));
}
