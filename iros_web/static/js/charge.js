import { t } from './i18n.mjs';
// Server-priced orders and PayPal-confirmed payments use the authenticated catalog.
let products = [];
const cardContainer = document.querySelector('#charge-products');
const chargePanel = cardContainer.closest('[data-route-path]');
const cardTemplate = document.querySelector('#charge-product-template').content.querySelector('[data-charge-product]').cloneNode(true);
cardContainer.replaceChildren();
let quantities = [];
const $ = selector => document.querySelector(selector);
const money = cents => `$${(cents / 100).toFixed(2)}`;
const total = () => products.reduce((sum, p, i) => sum + Math.round(p.price * 100) * quantities[i], 0);
const count = () => quantities.reduce((a, b) => a + b, 0);
const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
let phase = 'cart';
let catalogFingerprint;
let pulse;
let activeOrder = null, activeOrderTotal = null, paymentTimer;
let account = null, accountVersion = 0;
let gatewayReady = false;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function updatePulse() {
  pulse?.kill();
  window.gsap?.set($('#charge-pulse'), { clearProps: 'transform,opacity' });
  if (!chargePanel.hidden && phase === 'code' && !reducedMotion.matches && window.gsap) {
    pulse = window.gsap.to($('#charge-pulse'), { scale: 1.6, opacity: 0.35, duration: 0.8, repeat: -1, yoyo: true, ease: 'sine.inOut' });
  }
}
reducedMotion.addEventListener('change', updatePulse);
document.addEventListener('iros:route', updatePulse);

function render() {
  const amount = money(phase === 'code' ? activeOrderTotal ?? total() : total());
  $('#charge-count').textContent = `${count()} ${count() === 1 ? t('artículo') : t('artículos')}`;
  document.querySelectorAll('[data-charge-total]').forEach(el => { el.textContent = amount; });
  $('#charge-empty').hidden = count() > 0;
  $('#charge-clear').hidden = phase !== 'cart';
  $('#charge-clear').disabled = count() === 0;
  $('#charge-continue').disabled = count() === 0;
  $('#charge-continue').classList.toggle('opacity-50', count() === 0);
  $('#charge-cart').hidden = phase !== 'cart';
  $('#charge-gateway').hidden = !['gateway', 'connecting'].includes(phase);
  $('#charge-share').hidden = phase !== 'code';
  $('#charge-order-heading').hidden = $('#charge-note').hidden = phase === 'paid';
  $('#charge-success').hidden = phase !== 'paid';
  $('#charge-generate').disabled = !gatewayReady || phase === 'connecting';
  $('#charge-generate').textContent = phase === 'connecting' ? t('Conectando con la pasarela...') : t('Generar código');
  document.querySelectorAll('[data-charge-step]').forEach(el => {
    const current = phase === 'cart' ? 0 : ['code', 'paid'].includes(phase) ? 2 : 1;
    const step = Number(el.dataset.chargeStep);
    el.classList.toggle('tone-lime', step <= current);
    if (step === current) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current');
  });
  $('#charge-lines').replaceChildren();
  products.forEach((p, i) => {
    const card = document.querySelector(`[data-charge-product="${i}"]`);
    card.classList.toggle('charge-product-selected', quantities[i] > 0);
    card.querySelector('[data-charge-available]').textContent = t('{0} disponibles', p.stock - quantities[i]);
    card.querySelector('[data-charge-badge]').hidden = !quantities[i];
    card.querySelector('[data-charge-badge]').textContent = quantities[i];
    card.querySelector('[data-card-quantity]').hidden = !quantities[i];
    card.querySelector('[data-card-count]').textContent = quantities[i];
    card.querySelector('[data-add-product]').disabled = phase !== 'cart' || quantities[i] >= p.stock;
    card.querySelectorAll('[data-charge-delta]').forEach(button => {
      button.disabled = phase !== 'cart' || (button.dataset.chargeDelta === '1' ? quantities[i] >= p.stock : quantities[i] === 0);
    });
    if (!quantities[i]) return;
    const line = $('#charge-line-template').content.cloneNode(true);
    line.querySelector('[data-line-name]').textContent = p.name;
    line.querySelector('[data-line-price]').textContent = t('{0} c/u', money(Math.round(p.price * 100)));
    line.querySelector('[data-line-count]').textContent = quantities[i];
    line.querySelector('[data-line-total]').textContent = money(Math.round(p.price * 100) * quantities[i]);
    ['minus', 'plus'].forEach(kind => {
      const button = line.querySelector(`[data-line-${kind}]`);
      button.dataset.chargeDelta = kind === 'minus' ? '-1' : '1';
      button.dataset.index = i;
      button.setAttribute('aria-label', t('{0} {1} en la orden', kind === 'minus' ? t('Restar') : t('Sumar'), p.name));
      button.disabled = phase !== 'cart' || (kind === 'plus' && quantities[i] >= p.stock);
    });
    $('#charge-lines').append(line);
  });
}

function changeQuantity(index, delta) {
  if (phase !== 'cart' || !products[index]) return;
  quantities[index] = Math.max(0, Math.min(products[index].stock, quantities[index] + delta));
  // Preserve keyboard focus when rebuilding an order line.
  const active = document.activeElement;
  const fromLine = active.closest('#charge-lines');
  const direction = active.dataset.chargeDelta;
  render();
  if (fromLine) {
    const replacement = $('#charge-lines').querySelector(`[data-index="${index}"][data-charge-delta="${direction}"]`);
    (replacement || document.querySelector(`[data-add-product="${index}"]`)).focus({ preventScroll: true });
  }
  $('#charge-status').textContent = t('{0} artículos. Total {1}.', count(), money(total()));
}
document.addEventListener('click', event => {
  const add = event.target.closest('[data-add-product]');
  const delta = event.target.closest('[data-charge-delta]');
  if (add) changeQuantity(Number(add.dataset.addProduct), 1);
  if (delta) changeQuantity(Number(delta.dataset.index), Number(delta.dataset.chargeDelta));
});
function filterProducts() {
  let visible = 0;
  products.forEach((p, i) => {
    const card = document.querySelector(`[data-charge-product="${i}"]`);
    card.hidden = !normalize(`${p.name} ${p.category}`).includes(normalize($('#charge-search').value));
    if (!card.hidden) visible++;
  });
  $('#charge-search-empty').hidden = visible > 0;
}
$('#charge-search').addEventListener('input', filterProducts);
$('#charge-clear').addEventListener('click', () => { quantities.fill(0); render(); $('#charge-status').textContent = t('Carrito vacío.'); });
$('#charge-continue').addEventListener('click', () => {
  if (!count()) return;
  phase = 'gateway'; render(); $('#gateway-title').focus({ preventScroll: true });
});
function returnToCart() {
  clearInterval(paymentTimer); activeOrder = null;
  phase = 'cart'; updatePulse(); render();
  $('#charge-status').textContent = t('Cobro cancelado. Puedes editar el carrito.');
  if (!chargePanel.hidden) $('#charge-continue').focus({ preventScroll: true });
}
$('#charge-back').addEventListener('click', returnToCart);
$('#charge-new-sale').addEventListener('click', () => {
  phase = 'cart';
  $('#charge-status').textContent = '';
  render();
  document.querySelector('[data-add-product]:not(:disabled)')?.focus({ preventScroll: true });
});
$('#charge-cancel').addEventListener('click', async () => {
  if (!activeOrder) returnToCart();
  else {
    const order = activeOrder;
    try {
      await window.irosPayments.request('/orders/' + order + '/cancel', {});
      if (activeOrder === order) returnToCart();
    } catch (error) {
      if (activeOrder === order) window.irosPayments.showFeedback(error.message);
    }
  }
});
$('#charge-generate').addEventListener('click', async () => {
  if (!gatewayReady || phase !== 'gateway' || !count()) return;
  const version = accountVersion;
  phase = 'connecting'; render();
  $('#charge-status').textContent = t('Creando orden de pago con precios verificados.');
  try {
    if (!window.irosPayments) throw new Error(t('Espera a que cargue la sesión de pagos.'));
    const order = await window.irosPayments.request('/orders', { items: products.flatMap((p, i) => quantities[i] ? [{ sku: p.sku, quantity: quantities[i] }] : []) });
    if (version !== accountVersion || phase !== 'connecting') return;
    activeOrder = order.id;
    activeOrderTotal = order.total;
    phase = 'code';
    const code = $('#charge-code');
    const codeNote = $('#charge-code-note');
    code.textContent = order.code;
    codeNote.textContent = t('Válido por 5 minutos. El cliente lo ingresa en Personal → Pagar un pedido.');
    render(); updatePulse();
    if (!chargePanel.hidden) $('#charge-code-title').focus({ preventScroll: true });
    $('#charge-status').textContent = '';
    const current = activeOrder;
    let checkingPayment = false;
    paymentTimer = setInterval(async () => {
      if (activeOrder !== current) return;
      if (code.textContent && Date.now() >= order.codeExpiresAt * 1000) {
        code.textContent = '';
        codeNote.textContent = t('El código venció. Si el cliente aún no abrió el pedido, crea una orden nueva.');
      }
      if (checkingPayment) return;
      checkingPayment = true;
      try {
        const result = await window.irosPayments.request('/orders/' + current);
        if (activeOrder !== current) return;
        if (result.status === 'paid') {
          clearInterval(paymentTimer); activeOrder = null; quantities.fill(0); phase = 'paid';
          $('#charge-success-total').textContent = money(result.total ?? activeOrderTotal);
          $('#charge-status').textContent = '';
          updatePulse(); render();
          if (!chargePanel.hidden) $('#charge-success-title').focus({ preventScroll: true });
          window.irosPayments.confirmPayment(current);
        } else if (['failed', 'verification_required'].includes(result.status)) {
          returnToCart(); window.irosPayments.showFeedback(t('PayPal no completó el pago. Genera una nueva orden.'));
        } else if (['expired', 'cancelled'].includes(result.status)) {
          returnToCart(); window.irosPayments.showFeedback(t('La orden expiró o fue cancelada. Genera una nueva orden.'));
        }
      } catch (error) {
        if (activeOrder === current) $('#charge-status').textContent = error.message + t(' Seguiremos verificando el pago.');
      }
      finally { checkingPayment = false; }
    }, 3000);
  } catch (error) {
    if (version !== accountVersion) return;
    phase = 'gateway'; render(); $('#charge-status').textContent = error.message;
    window.irosPayments?.showFeedback(error.message);
  }
});
function refreshCatalog(next) {
  if (activeOrder && next.length) return;
  if (!next.length) { clearInterval(paymentTimer); activeOrder = null; }
  const fingerprint = JSON.stringify(next.map(({ sku, name, category, price, stock }) => ({ sku, name, category, price, stock })));
  if (fingerprint === catalogFingerprint) return;
  catalogFingerprint = fingerprint;
  const hadItems = phase !== 'paid' && (count() > 0 || phase !== 'cart');
  if (phase !== 'paid') phase = 'cart';
  updatePulse();
  products = next.map(product => ({ ...product }));
  quantities = products.map(() => 0);
  cardContainer.replaceChildren();
  products.forEach((product, index) => {
    const card = cardTemplate.cloneNode(true); card.dataset.chargeProduct = index;
    const add = card.querySelector('[data-add-product]'); add.dataset.addProduct = index;
    add.setAttribute('aria-label', t('Agregar {0}', product.name));
    card.querySelector('.product-letter').textContent = product.name[0];
    add.querySelector('.fs-lg').textContent = product.name;
    card.querySelector('.mt-auto > .business-mono').textContent = money(Math.round(product.price * 100));
    card.querySelectorAll('[data-charge-delta]').forEach(button => {
      button.dataset.index = index;
      button.setAttribute('aria-label', `${button.dataset.chargeDelta === '1' ? t('Añadir') : t('Quitar')} ${product.name}`);
    });
    cardContainer.append(card);
  });
  render(); filterProducts();
  if (hadItems) $('#charge-status').textContent = t('El catálogo cambió. Revisa los productos y vuelve a preparar la orden.');
}
document.addEventListener('iros:payment-account', event => {
  gatewayReady = event.detail.ready;
  $('#charge-generate').disabled = !gatewayReady || phase === 'connecting';
});
document.addEventListener('iros:catalog', event => refreshCatalog(event.detail.ready ? event.detail.products.filter(p => !p._pending) : []));
document.addEventListener('iros:auth', event => {
  if (event.detail.uid === account) return;
  account = event.detail.uid;
  accountVersion++;
  phase = 'cart';
  refreshCatalog([]);
  render();
  $('#charge-status').textContent = '';
  $('#charge-code').textContent = '';
  $('#charge-code-note').textContent = '';
});
if (document.querySelector('#business-products').dataset.ready === 'true') refreshCatalog(JSON.parse(document.querySelector('#business-products').textContent).filter(p => !p._pending));
window.addEventListener('pagehide', () => { clearInterval(paymentTimer); pulse?.kill(); });
render();
