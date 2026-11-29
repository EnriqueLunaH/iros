import { locale, t } from './i18n.mjs';

// Server-priced orders and PayPal-confirmed payments use the authenticated catalog.
const $ = selector => document.querySelector(selector);
const cardContainer = $('#charge-products');
const chargePanel = cardContainer.closest('[data-route-path]');
const cardTemplate = $('#charge-product-template').content.querySelector('[data-charge-product]').cloneNode(true);
const lineTemplate = $('#charge-line-template').content;
const lines = $('#charge-lines');
const status = $('#charge-status');
const search = $('#charge-search');
const generate = $('#charge-generate');
const cancel = $('#charge-cancel');
cardContainer.replaceChildren();

const paymentIssues = {
  failed: ['PayPal no completó el pago', 'PayPal no completó el pago. Genera una nueva orden.'],
  verification_required: ['El pago requiere verificación', 'Revisa el estado del pago en PayPal antes de volver a cobrar.'],
  expired: ['La orden expiró', 'La orden expiró. Genera una nueva orden.'],
  cancelled: ['La orden fue cancelada', 'La orden fue cancelada. Genera una nueva orden.'],
};

const pesos = new Intl.NumberFormat(locale, { style: 'currency', currency: 'MXN', currencyDisplay: 'narrowSymbol' });
const money = cents => pesos.format(cents / 100);
const unitPrice = product => Math.round(product.price * 100);
const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
let products = [], quantities = [];
const count = () => quantities.reduce((a, b) => a + b, 0);
const total = () => products.reduce((sum, product, index) => sum + unitPrice(product) * quantities[index], 0);
let phase = 'products';
let catalogFingerprint, deferredCatalog;
let catalogMessage = t('Cargando tu catálogo…');
let pulse, paymentTimer;
let activeOrder = null, activeOrderTotal = null;
let account = null, accountVersion = 0;
let gatewayReady = false;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function updatePulse() {
  pulse?.kill();
  window.gsap?.set($('#charge-pulse'), { clearProps: 'transform,opacity' });
  if (!chargePanel.hidden && phase === 'waiting' && !reducedMotion.matches && window.gsap) {
    pulse = window.gsap.to($('#charge-pulse'), { scale: 1.6, opacity: 0.35, duration: 0.8, repeat: -1, yoyo: true, ease: 'sine.inOut' });
  }
}
reducedMotion.addEventListener('change', updatePulse);
document.addEventListener('iros:route', updatePulse);

function focusHeading(selector) {
  const scroller = chargePanel.closest('[data-spa-scroll]');
  if (chargePanel.hidden || scroller.inert) return;
  scroller.scrollTop = 0;
  $(selector).focus({ preventScroll: true });
}

function render() {
  const selecting = phase === 'products';
  const reviewing = phase === 'review' || phase === 'creating';
  const itemCount = count();
  const current = selecting ? 0 : reviewing ? 1 : 2;
  $('#charge-selection').hidden = !selecting;
  $('#charge-cart').hidden = !reviewing;
  $('#charge-share').hidden = phase !== 'waiting';
  $('#charge-success').hidden = phase !== 'paid';
  $('#charge-count').textContent = itemCount === 1 ? t('1 artículo') : t('{0} artículos', itemCount);
  $('#charge-count').hidden = itemCount === 0;
  $('#charge-continue').disabled = !itemCount;
  $('#charge-clear').disabled = $('#charge-back').disabled = phase === 'creating';
  generate.disabled = !gatewayReady || phase !== 'review' || !itemCount;
  generate.textContent = phase === 'creating' ? t('Creando orden de pago…') : t('Generar código de pago');
  document.querySelectorAll('[data-charge-step]').forEach(step => {
    if (Number(step.dataset.chargeStep) === current) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
  });

  if (phase === 'waiting') $('#charge-share [data-charge-total]').textContent = money(activeOrderTotal);

  const reviewLines = [];
  products.forEach((product, index) => {
    const quantity = quantities[index];
    const card = cardContainer.querySelector(`[data-charge-product="${index}"]`);
    const add = card.querySelector('[data-add-product]');
    card.classList.toggle('charge-product-selected', quantity > 0);
    const available = product.stock - quantity;
    card.querySelector('[data-charge-available]').textContent =
      product.stock === 0 ? t('Agotado') : available === 1 ? t('1 disponible') : t('{0} disponibles', available);
    add.hidden = quantity > 0;
    add.disabled = product.stock === 0;
    card.querySelector('[data-card-quantity]').hidden = quantity === 0;
    card.querySelector('[data-card-count]').textContent = quantity;
    card.querySelector('[data-charge-delta="-1"]').disabled = quantity === 0;
    card.querySelector('[data-charge-delta="1"]').disabled = quantity >= product.stock;

    if (!reviewing || !quantity) return;
    const line = lineTemplate.cloneNode(true);
    line.querySelector('[data-line-name]').textContent = product.name;
    line.querySelector('[data-line-detail]').textContent = `${quantity} × ${money(unitPrice(product))}`;
    line.querySelector('[data-line-total]').textContent = money(unitPrice(product) * quantity);
    reviewLines.push(line);
  });
  lines.replaceChildren(...reviewLines);
  if (reviewing) $('#charge-cart [data-charge-total]').textContent = money(total());
}

cardContainer.addEventListener('click', event => {
  const control = event.target.closest('[data-add-product], [data-charge-delta]');
  if (!control || control.disabled || phase !== 'products') return;
  const index = Number(control.closest('[data-charge-product]').dataset.chargeProduct);
  const delta = Number(control.dataset.chargeDelta ?? 1);
  const focused = document.activeElement === control;
  quantities[index] = Math.max(0, Math.min(products[index].stock, quantities[index] + delta));
  render();
  if (focused && (control.disabled || control.closest('[hidden]'))) {
    const card = control.closest('[data-charge-product]');
    const add = card.querySelector('[data-add-product]:not([hidden])');
    const plus = card.querySelector('[data-charge-delta="1"]:not(:disabled)');
    (add || plus || card.querySelector('[data-charge-delta="-1"]')).focus({ preventScroll: true });
  }
});

function filterProducts() {
  const query = normalize(search.value);
  let visible = 0;
  products.forEach((product, index) => {
    const card = cardContainer.querySelector(`[data-charge-product="${index}"]`);
    card.hidden = !normalize(`${product.name} ${product.category} ${product.sku}`).includes(query);
    if (!card.hidden) visible++;
  });
  const empty = $('#charge-search-empty');
  const message = visible ? '' : catalogMessage || (products.length ? t('No hay productos que coincidan con tu búsqueda.') : t('Aún no hay productos.'));
  if (empty.textContent !== message) empty.textContent = message;
  empty.hidden = !message;
}
search.addEventListener('input', filterProducts);

function showProducts(message = '') {
  phase = 'products';
  status.textContent = message;
  render();
  focusHeading('#charge-products-title');
}
$('#charge-clear').addEventListener('click', () => {
  if (phase !== 'review') return;
  quantities.fill(0);
  showProducts(t('Carrito vacío.'));
});
$('#charge-continue').addEventListener('click', () => {
  if (phase !== 'products' || !count()) return;
  phase = 'review';
  status.textContent = '';
  render();
  focusHeading('#charge-review-title');
});
$('#charge-back').addEventListener('click', () => { if (phase === 'review') showProducts(); });
$('#charge-new-sale').addEventListener('click', () => {
  if (phase !== 'paid') return;
  search.value = '';
  filterProducts();
  showProducts();
});

function applyDeferredCatalog() {
  const next = deferredCatalog;
  deferredCatalog = undefined;
  if (next) refreshCatalog(next);
}

function returnToReview(message) {
  clearInterval(paymentTimer);
  activeOrder = null;
  activeOrderTotal = null;
  phase = 'review';
  status.textContent = '';
  applyDeferredCatalog();
  status.textContent = [message, status.textContent].filter(Boolean).join(' ');
  render();
  updatePulse();
  focusHeading(phase === 'review' ? '#charge-review-title' : '#charge-products-title');
}

function notifyPaymentIssue(message) {
  document.dispatchEvent(new CustomEvent('iros:payment-issue', { detail: { message } }));
}

cancel.addEventListener('click', async () => {
  const order = activeOrder;
  if (!order || cancel.disabled) return;
  cancel.disabled = true;
  try {
    await window.irosPayments.request('/orders/' + order + '/cancel', {});
    if (activeOrder === order) returnToReview(t('Cobro cancelado. Puedes editar el carrito.'));
  } catch (error) {
    if (activeOrder === order) window.irosPayments.showFeedback(error.message);
  } finally {
    if (activeOrder === order) cancel.disabled = false;
  }
});

generate.addEventListener('click', async () => {
  if (!gatewayReady || phase !== 'review' || !count()) return;
  const version = accountVersion;
  const items = products.flatMap((product, index) => quantities[index] ? [{ sku: product.sku, quantity: quantities[index] }] : []);
  phase = 'creating';
  render();
  status.textContent = t('Creando orden de pago con precios verificados.');
  try {
    if (!window.irosPayments) throw new Error(t('Espera a que cargue la sesión de pagos.'));
    const order = await window.irosPayments.request('/orders', { items });
    if (version !== accountVersion) return;
    activeOrder = order.id;
    activeOrderTotal = order.total;
    phase = 'waiting';
    cancel.disabled = false;
    const code = $('#charge-code');
    const codeNote = $('#charge-code-note');
    code.textContent = order.code;
    codeNote.textContent = t('Válido por 5 minutos. El cliente lo ingresa en Personal → Pagar un pedido.');
    status.textContent = '';
    render();
    updatePulse();
    focusHeading('#charge-code-title');
    let checkingPayment = false, reportedCheckFailure = false;
    paymentTimer = setInterval(async () => {
      if (activeOrder !== order.id) return;
      if (code.textContent && Date.now() >= order.codeExpiresAt * 1000) {
        code.textContent = '';
        codeNote.textContent = t('El código venció. Si el cliente aún no abrió el pedido, crea una orden nueva.');
      }
      if (checkingPayment) return;
      checkingPayment = true;
      try {
        const result = await window.irosPayments.request('/orders/' + order.id);
        if (activeOrder !== order.id) return;
        status.textContent = '';
        if (result.status === 'paid') {
          clearInterval(paymentTimer);
          activeOrder = null;
          activeOrderTotal = null;
          quantities.fill(0);
          phase = 'paid';
          applyDeferredCatalog();
          const paidTotal = result.total ?? order.total;
          $('#charge-success-total').textContent = money(paidTotal);
          render();
          updatePulse();
          focusHeading('#charge-success-title');
          window.irosPayments.confirmPayment(order.id, paidTotal);
        } else if (Object.hasOwn(paymentIssues, result.status)) {
          const [notice, guidance] = paymentIssues[result.status];
          returnToReview(t(guidance));
          notifyPaymentIssue(t(notice));
        }
      } catch (error) {
        if (activeOrder !== order.id) return;
        status.textContent = error.message + t(' Seguiremos verificando el pago.');
        if (!reportedCheckFailure && document.documentElement.dataset.internetState === 'online') {
          reportedCheckFailure = true;
          notifyPaymentIssue(t('Seguimos verificando el pago'));
        }
      } finally { checkingPayment = false; }
    }, 3000);
  } catch (error) {
    if (version !== accountVersion) return;
    returnToReview(error.message);
    notifyPaymentIssue(t('No se pudo crear el cobro'));
  }
});

function refreshCatalog(next) {
  if (phase === 'creating' || phase === 'waiting') {
    deferredCatalog = next;
    return;
  }
  const fingerprint = JSON.stringify(next.map(({ sku, name, category, price, stock }) => ({ sku, name, category, price, stock })));
  if (fingerprint === catalogFingerprint) {
    filterProducts();
    return;
  }
  catalogFingerprint = fingerprint;
  const hadItems = count() > 0 && phase !== 'paid';
  const reviewFocused = $('#charge-cart').contains(document.activeElement);
  if (phase !== 'paid') phase = 'products';
  products = next;
  quantities = products.map(() => 0);
  cardContainer.replaceChildren();
  products.forEach((product, index) => {
    const card = cardTemplate.cloneNode(true);
    card.dataset.chargeProduct = index;
    const add = card.querySelector('[data-add-product]');
    add.dataset.addProduct = index;
    add.setAttribute('aria-label', t('Agregar {0}', product.name));
    card.querySelector('.product-letter').textContent = Array.from(product.name)[0];
    card.querySelector('[data-charge-name]').textContent = product.name;
    card.querySelector('[data-charge-price]').textContent = money(unitPrice(product));
    card.querySelectorAll('[data-charge-delta]').forEach(button => {
      button.setAttribute('aria-label', `${button.dataset.chargeDelta === '1' ? t('Añadir') : t('Quitar')} ${product.name}`);
    });
    cardContainer.append(card);
  });
  render();
  filterProducts();
  if (hadItems) {
    status.textContent = t('El catálogo cambió. Revisa los productos y vuelve a preparar la orden.');
    if (reviewFocused) focusHeading('#charge-products-title');
  }
}
document.addEventListener('iros:payment-account', event => {
  gatewayReady = event.detail.ready;
  generate.disabled = !gatewayReady || phase !== 'review' || !count();
});
document.addEventListener('iros:catalog', ({ detail }) => {
  catalogMessage = detail.error ? t('No se pudo cargar el inventario.') : detail.ready ? '' : t('Cargando tu catálogo…');
  refreshCatalog(detail.ready ? detail.products.filter(product => !product._pending) : []);
});
document.addEventListener('iros:auth', ({ detail }) => {
  if (detail.uid === account) return;
  account = detail.uid;
  accountVersion++;
  clearInterval(paymentTimer);
  activeOrder = activeOrderTotal = null;
  deferredCatalog = undefined;
  gatewayReady = false;
  phase = 'products';
  catalogMessage = t('Cargando tu catálogo…');
  search.value = '';
  quantities.fill(0);
  refreshCatalog([]);
  status.textContent = '';
  $('#charge-code').textContent = '';
  $('#charge-code-note').textContent = '';
  render();
  updatePulse();
});
const initialCatalog = $('#business-products');
if (initialCatalog.dataset.ready === 'true') {
  catalogMessage = '';
  refreshCatalog(JSON.parse(initialCatalog.textContent).filter(product => !product._pending));
}
window.addEventListener('pagehide', () => { clearInterval(paymentTimer); pulse?.kill(); });
render();
