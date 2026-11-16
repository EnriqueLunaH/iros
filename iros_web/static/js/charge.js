// Checkout simulation uses the live catalog; payment and stock deductions remain local.
let products = [];
const cardContainer = document.querySelector('#charge-products');
const cardTemplate = document.querySelector('#charge-product-template').content.querySelector('[data-charge-product]').cloneNode(true);
cardContainer.replaceChildren();
let quantities = [];
const $ = selector => document.querySelector(selector);
const money = cents => `$${(cents / 100).toFixed(2)}`;
const total = () => products.reduce((sum, p, i) => sum + Math.round(p.price * 100) * quantities[i], 0);
const count = () => quantities.reduce((a, b) => a + b, 0);
const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
let phase = 'cart';
let timer;
let outcome;
let suppressResultClose = false;
let catalogFingerprint;
let pulse;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function updatePulse() {
  pulse?.kill();
  window.gsap?.set($('#charge-pulse'), { clearProps: 'transform,opacity' });
  if (phase === 'qr' && !reducedMotion.matches && window.gsap) {
    pulse = window.gsap.to($('#charge-pulse'), { scale: 1.6, opacity: 0.35, duration: 0.8, repeat: -1, yoyo: true, ease: 'sine.inOut' });
  }
}
reducedMotion.addEventListener('change', updatePulse);

function render() {
  const amount = money(total());
  $('#charge-count').textContent = `${count()} ${count() === 1 ? 'artículo' : 'artículos'}`;
  document.querySelectorAll('[data-charge-total]').forEach(el => { el.textContent = amount; });
  $('#charge-empty').hidden = count() > 0;
  $('#charge-clear').hidden = phase !== 'cart';
  $('#charge-clear').disabled = count() === 0;
  $('#charge-continue').disabled = count() === 0;
  $('#charge-continue').classList.toggle('opacity-50', count() === 0);
  $('#charge-cart').hidden = phase !== 'cart';
  $('#charge-gateway').hidden = !['gateway', 'connecting'].includes(phase);
  $('#charge-qr').hidden = phase !== 'qr';
  $('#charge-generate').disabled = phase === 'connecting';
  $('#charge-generate').textContent = phase === 'connecting' ? 'Conectando con la pasarela...' : 'Generar QR';
  document.querySelectorAll('[name="charge-method"]').forEach(el => { el.disabled = phase === 'connecting'; });
  document.querySelectorAll('[data-charge-step]').forEach(el => {
    const current = phase === 'cart' ? 0 : phase === 'qr' ? 2 : 1;
    const step = Number(el.dataset.chargeStep);
    el.classList.toggle('tone-lime', step <= current);
    if (step === current) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current');
  });
  $('#charge-lines').replaceChildren();
  products.forEach((p, i) => {
    const card = document.querySelector(`[data-charge-product="${i}"]`);
    card.classList.toggle('charge-product-selected', quantities[i] > 0);
    card.querySelector('[data-charge-available]').textContent = `${p.stock - quantities[i]} disponibles`;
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
    line.querySelector('[data-line-price]').textContent = `${money(Math.round(p.price * 100))} c/u`;
    line.querySelector('[data-line-count]').textContent = quantities[i];
    line.querySelector('[data-line-total]').textContent = money(Math.round(p.price * 100) * quantities[i]);
    ['minus', 'plus'].forEach(kind => {
      const button = line.querySelector(`[data-line-${kind}]`);
      button.dataset.chargeDelta = kind === 'minus' ? '-1' : '1';
      button.dataset.index = i;
      button.setAttribute('aria-label', `${kind === 'minus' ? 'Restar' : 'Sumar'} ${p.name} en la orden`);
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
  $('#charge-status').textContent = `${count()} artículos. Total ${money(total())}.`;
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
$('#charge-clear').addEventListener('click', () => { quantities.fill(0); render(); $('#charge-status').textContent = 'Carrito vacío.'; });
$('#charge-continue').addEventListener('click', () => {
  if (!count()) return;
  phase = 'gateway'; render(); $('#gateway-title').focus({ preventScroll: true });
});
function returnToCart() {
  clearTimeout(timer); phase = 'cart'; updatePulse(); render();
  $('#charge-status').textContent = 'Cobro cancelado. Puedes editar el carrito.';
  $('#charge-continue').focus({ preventScroll: true });
}
$('#charge-back').addEventListener('click', returnToCart);
$('#charge-cancel').addEventListener('click', returnToCart);
$('#charge-generate').addEventListener('click', () => {
  if (phase !== 'gateway' || !count()) return;
  phase = 'connecting'; render();
  $('#charge-status').textContent = 'Simulando conexión con la pasarela.';
  timer = setTimeout(() => {
    phase = 'qr';
    $('#charge-method-label').textContent = document.querySelector('[name="charge-method"]:checked').value === 'qr' ? 'QR IROS PAY' : 'BILLETERA DIGITAL';
    $('#charge-reference').textContent = `Ref. DEMO-IROS-${crypto.getRandomValues(new Uint32Array(1))[0].toString().slice(0, 6)}`;
    render(); updatePulse(); $('#charge-approve').focus({ preventScroll: true });
    $('#charge-status').textContent = 'QR de simulación listo. Esperando el pago del cliente.';
  }, 1200);
});
function result(approved) {
  if (phase !== 'qr') return;
  const amount = total();
  const items = count();
  outcome = approved;
  phase = 'result'; updatePulse();
  if (approved) { products.forEach((p, i) => { p.stock -= quantities[i]; }); quantities.fill(0); }
  const dialog = $('#charge-result');
  dialog.classList.toggle('tone-lime', approved); dialog.classList.toggle('tone-coral', !approved);
  $('#charge-success-icon').hidden = !approved; $('#charge-failure-icon').hidden = approved;
  $('#charge-result-label').textContent = approved ? 'PAGO APROBADO' : 'PAGO RECHAZADO';
  $('#charge-result-title').textContent = approved ? '¡Listo, ya se cobró!' : 'El pago no pasó';
  $('#charge-result-total').textContent = money(amount);
  $('#charge-result-description').textContent = approved ? `${items} ${items === 1 ? 'artículo vendido' : 'artículos vendidos'}. Solo se descontó el stock de esta simulación; tu inventario en Firestore no cambió.` : 'El banco rechazó la operación simulada. Puedes intentar de nuevo con otro método.';
  $('#charge-result-next').textContent = approved ? 'Nuevo cobro' : 'Intentar otra vez';
  dialog.showModal();
}
$('#charge-approve').addEventListener('click', () => result(true));
$('#charge-reject').addEventListener('click', () => result(false));
$('#charge-result-next').addEventListener('click', () => $('#charge-result').close());
$('#charge-result').addEventListener('close', () => {
  if (suppressResultClose) { suppressResultClose = false; return; }
  phase = outcome ? 'cart' : 'gateway'; render();
  $('#charge-status').textContent = outcome ? 'Pago simulado aprobado. Carrito vacío, listo para un nuevo cobro.' : 'Pago simulado rechazado. Elige un método para reintentar.';
  (outcome ? document.querySelector('[data-add-product="0"]') || $('#charge-search') : $('#charge-generate')).focus({ preventScroll: true });
});
function refreshCatalog(next) {
  const fingerprint = JSON.stringify(next.map(({ sku, name, category, price, stock }) => ({ sku, name, category, price, stock })));
  if (fingerprint === catalogFingerprint) return;
  catalogFingerprint = fingerprint;
  clearTimeout(timer);
  const hadItems = count() > 0 || phase !== 'cart';
  if ($('#charge-result').open) { suppressResultClose = true; $('#charge-result').close(); }
  phase = 'cart'; updatePulse();
  products = next.map(product => ({ ...product }));
  quantities = products.map(() => 0);
  cardContainer.replaceChildren();
  products.forEach((product, index) => {
    const card = cardTemplate.cloneNode(true); card.dataset.chargeProduct = index;
    const add = card.querySelector('[data-add-product]'); add.dataset.addProduct = index;
    add.setAttribute('aria-label', `Agregar ${product.name}`);
    card.querySelector('.product-letter').textContent = product.name[0];
    add.querySelector('.fs-lg').textContent = product.name;
    card.querySelector('.mt-auto > .business-mono').textContent = money(Math.round(product.price * 100));
    card.querySelectorAll('[data-charge-delta]').forEach(button => {
      button.dataset.index = index;
      button.setAttribute('aria-label', `${button.dataset.chargeDelta === '1' ? 'Añadir' : 'Quitar'} ${product.name}`);
    });
    cardContainer.append(card);
  });
  render(); filterProducts();
  if (hadItems) $('#charge-status').textContent = 'El catálogo cambió. Revisa los productos y vuelve a preparar la orden simulada.';
}
document.addEventListener('iros:catalog', event => refreshCatalog(event.detail.ready ? event.detail.products.filter(p => !p._pending) : []));
if (document.querySelector('#business-products').dataset.ready === 'true') refreshCatalog(JSON.parse(document.querySelector('#business-products').textContent).filter(p => !p._pending));
window.addEventListener('pagehide', () => { clearTimeout(timer); pulse?.kill(); });
render();
