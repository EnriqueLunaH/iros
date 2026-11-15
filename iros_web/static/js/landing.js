import Drawer from '../vendor/osbi-components/modules/Drawer/Drawer.js';
import Tabs from '../vendor/osbi-components/modules/Tabs/Tabs.js';
import { BREAKPOINTS } from '../vendor/osbi-components/constants/breakpoints.js';
import Dropdown from '../vendor/osbi-dropdown.js';

// OSBI Dropdown uses Floating UI computePosition/autoUpdate/offset/flip/shift.
const [signinDropdown] = new Dropdown('#signin-open', {
  trigger: 'click', placement: 'bottom-end', offset: 8,
}).init();

// OSBI controllers own navigation, tabs and Accordion (Flask auto-initializes it).
const [navigation] = new Drawer('#site-nav-open', { unlockCondition: BREAKPOINTS.lg }).init();
const navTrigger = document.querySelector('#site-nav-open');
const navPanel = document.querySelector('#site-nav-panel');
navPanel.querySelectorAll('a[href^="#"]').forEach(link => link.addEventListener('click', () => navigation.close()));

// OSBI Drawer deliberately does not isolate focus. This page adapter supplies
// inert backgrounds and a keyboard loop while its mobile navigation is open.
const backgroundRegions = [...document.querySelectorAll('main, footer, #site-nav-inner > a, #signin-dropdown')];
function syncNavigation() {
  const open = navTrigger.getAttribute('aria-expanded') === 'true';
  if (open) signinDropdown.close();
  backgroundRegions.forEach(region => { region.inert = open; });
}
new MutationObserver(syncNavigation).observe(navTrigger, { attributes: true, attributeFilter: ['aria-expanded'] });
navPanel.addEventListener('keydown', event => {
  if (event.key !== 'Tab' || navTrigger.getAttribute('aria-expanded') !== 'true') return;
  const items = [...navPanel.querySelectorAll('button, a[href]')].filter(item => item.getClientRects().length);
  const first = items[0], last = items.at(-1);
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
});

const tabGroup = document.querySelector('#assistant-tabs');
const tabs = [...tabGroup.querySelectorAll('[role="tab"]')];
function syncTabStops() {
  tabs.forEach(tab => { tab.tabIndex = tab.getAttribute('aria-selected') === 'true' ? 0 : -1; });
}
new Tabs('#assistant-tabs', {
  ui: { tab: { active: ['bg-primary', 'text-inverse'], inactive: ['bg-base', 'text-main'] } },
  onTabChange: syncTabStops,
}).init();
syncTabStops();
tabGroup.addEventListener('keydown', event => {
  const index = tabs.indexOf(event.target);
  if (index < 0) return;
  let next;
  if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
  else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = tabs.length - 1;
  else return;
  event.preventDefault(); tabs[next].click(); tabs[next].focus();
});

const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const motionButton = document.querySelector('.motion-toggle');
function setMotion(paused) {
  document.body.classList.toggle('motion-paused', paused);
  motionButton.setAttribute('aria-pressed', String(paused));
  motionButton.querySelector('span').textContent = paused ? 'Activar movimiento' : 'Pausar movimiento';
  window.dispatchEvent(new CustomEvent('iros:motion', { detail: { paused } }));
}
motionButton.addEventListener('click', () => setMotion(motionButton.getAttribute('aria-pressed') !== 'true'));
motionPreference.addEventListener('change', event => setMotion(event.matches));
setMotion(motionPreference.matches);

// Illustrative application behavior. No account, payment SDK or network request.
const products = { coffee: { quantity: 1, price: 65 }, pastry: { quantity: 1, price: 60 } };
const money = value => '$' + value.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const createQr = document.querySelector('#create-qr');
const live = document.querySelector('.demo-live');
function updateTotal() {
  let total = 0;
  for (const [key, product] of Object.entries(products)) {
    total += product.price * product.quantity;
    document.querySelector(`#${key}-quantity`).textContent = product.quantity;
    document.querySelector(`[data-quantity="${key}"][data-delta="-1"]`).disabled = product.quantity === 0;
    document.querySelector(`[data-quantity="${key}"][data-delta="1"]`).disabled = product.quantity === 9;
    document.querySelectorAll(`[data-count="${key}"]`).forEach(item => { item.textContent = product.quantity; });
    document.querySelectorAll(`[data-line-total="${key}"]`).forEach(item => { item.textContent = money(product.price * product.quantity); });
    document.querySelectorAll(`[data-summary-row="${key}"]`).forEach(row => {
      row.classList.toggle('d-none', product.quantity === 0);
      row.classList.toggle('d-flex', product.quantity > 0);
    });
  }
  document.querySelectorAll('[data-total]').forEach(item => { item.textContent = money(total); });
  createQr.disabled = total === 0;
  createQr.classList.toggle('opacity-50', total === 0);
  createQr.classList.toggle('cursor-not-allowed', total === 0);
  createQr.classList.toggle('cursor-pointer', total > 0);
  document.querySelector('#cart-feedback').hidden = total > 0;
  return money(total);
}
document.querySelectorAll('[data-quantity]').forEach(control => {
  control.addEventListener('click', () => {
    const product = products[control.dataset.quantity];
    product.quantity = Math.max(0, Math.min(9, product.quantity + Number(control.dataset.delta)));
    live.textContent = `Compra de ejemplo actualizada. Total: ${updateTotal()} pesos mexicanos.`;
  });
});
const announcements = {
  cart: 'Vista del negocio. Ajusta los productos de la orden.',
  qr: 'QR ilustrativo creado. No sirve para pagar. Revisa la orden o cambia a la vista del cliente.',
  pay: 'Vista del cliente. Revisa el comercio, los productos y el total antes de simular la confirmación.',
  success: 'Simulación completada. No se realizó ningún cargo.',
};
function showView(name) {
  if (!Object.hasOwn(announcements, name)) return;
  document.querySelectorAll('.demo-view').forEach(view => { view.hidden = view.id !== `view-${name}`; });
  document.querySelectorAll('[data-stage]').forEach(step => {
    const active = step.dataset.stage === name;
    if (active) step.setAttribute('aria-current', 'step'); else step.removeAttribute('aria-current');
    step.classList.toggle('bg-base', active);
    step.classList.toggle('text-main', active);
    step.classList.toggle('text-muted', !active);
  });
  document.querySelector('#demo-perspective').textContent = name === 'pay' ? 'IROS · CLIENTE' : name === 'success' ? 'IROS · AMBOS CONECTADOS' : 'IROS BUSINESS';
  document.querySelector(`#view-${name} h3`).focus();
  live.textContent = announcements[name];
}
createQr.addEventListener('click', () => { if (!createQr.disabled) showView('qr'); });
document.querySelector('#view-customer').addEventListener('click', () => showView('pay'));
document.querySelector('#simulate-pay').addEventListener('click', () => showView('success'));
document.querySelectorAll('[data-view]').forEach(control => control.addEventListener('click', () => showView(control.dataset.view)));
updateTotal();
