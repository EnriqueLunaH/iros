import { t, locale } from './i18n.mjs';
import Drawer from '../vendor/osbi-components/modules/Drawer/Drawer.js';
import Tabs from '../vendor/osbi-components/modules/Tabs/Tabs.js';
import { BREAKPOINTS } from '../vendor/osbi-components/constants/breakpoints.js';
import Dropdown from '../vendor/osbi-dropdown.js';
import { animate, emphasize, reveal, revealOnScroll } from './motion.mjs';
import { showLanDebugToken } from './app-check-debug.mjs';

const lanAppCheck = document.querySelector('[data-landing-app-check]');
if (lanAppCheck) void showLanDebugToken(lanAppCheck.dataset.landingAppCheck).catch(() => {});

if (window.scrollY === 0 && (!location.hash || location.hash === '#inicio')) {
  animate(timeline => {
    timeline.fromTo('[data-hero-line]', { opacity: .68, y: 12 }, {
      opacity: 1, y: 0, stagger: .055, duration: .34, clearProps: 'opacity,transform',
    }).fromTo('#hero-code-title', { scale: .96, rotation: -3 }, {
      scale: 1, rotation: 0, duration: .32, clearProps: 'transform',
    }, .09).fromTo('#hero-preview', { opacity: .72, y: 10 }, {
      opacity: 1, y: 0, duration: .33, clearProps: 'opacity,transform',
    }, .09);
  });
}

const steps = document.querySelector('#experiencia ol');
revealOnScroll([
  ...Array.from(document.querySelectorAll('[data-scroll-heading] h2'), heading => ({ trigger: heading, targets: [heading] })),
  { trigger: steps, targets: steps.children, stagger: .06 },
], { layout: document.querySelector('#contenido') });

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
const backgroundRegions = [...document.querySelectorAll('main, footer, #site-nav-inner > a, #site-nav-inner > form, #signin-dropdown')];
function syncNavigation() {
  const open = navTrigger.getAttribute('aria-expanded') === 'true';
  if (open) signinDropdown.close();
  backgroundRegions.forEach(region => { region.inert = open; });
}
new MutationObserver(syncNavigation).observe(navTrigger, { attributes: true, attributeFilter: ['aria-expanded'] });
navPanel.addEventListener('keydown', event => {
  if (event.key !== 'Tab' || navTrigger.getAttribute('aria-expanded') !== 'true') return;
  const items = [...navPanel.querySelectorAll('button, a[href], select')].filter(item => item.getClientRects().length);
  const first = items[0], last = items.at(-1);
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
});

const tabGroup = document.querySelector('#assistant-tabs');
const tabs = [...tabGroup.querySelectorAll('[role="tab"]')];
let selectedTab = tabs.findIndex(tab => tab.getAttribute('aria-selected') === 'true');
function syncTabStops() {
  tabs.forEach(tab => { tab.tabIndex = tab.getAttribute('aria-selected') === 'true' ? 0 : -1; });
}
new Tabs('#assistant-tabs', {
  ui: { tab: { active: ['tone-lime'], inactive: ['bg-base'] } },
  onTabChange(tab, panel) {
    syncTabStops();
    const next = tabs.indexOf(tab);
    reveal(panel?.querySelector('[data-assistant-content]'), { x: next > selectedTab ? 12 : -12, y: 0, duration: .22 });
    selectedTab = next;
  },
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
  motionButton.setAttribute('aria-label', paused ? t('Reanudar animación') : t('Pausar animación'));
  motionButton.querySelector('[data-motion-pause]').hidden = paused;
  motionButton.querySelector('[data-motion-play]').hidden = !paused;
  window.dispatchEvent(new CustomEvent('iros:motion', { detail: { paused } }));
}
motionButton.addEventListener('click', () => setMotion(motionButton.getAttribute('aria-pressed') !== 'true'));
motionPreference.addEventListener('change', event => setMotion(event.matches));
setMotion(motionPreference.matches);

// Illustrative application behavior. No account, payment SDK or network request.
const products = { coffee: { quantity: 1, price: 65 }, pastry: { quantity: 1, price: 60 } };
const money = value => '$' + value.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const createCode = document.querySelector('#create-code');
const live = document.querySelector('.demo-live');
const codeForm = document.querySelector('#demo-code-form');
const codeInput = document.querySelector('#demo-code-input');
const codeFeedback = document.querySelector('#demo-code-feedback');
const orderReview = document.querySelector('#demo-order-review');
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
  createCode.disabled = total === 0;
  createCode.classList.toggle('opacity-50', total === 0);
  createCode.classList.toggle('cursor-not-allowed', total === 0);
  createCode.classList.toggle('cursor-pointer', total > 0);
  document.querySelector('#cart-feedback').hidden = total > 0;
  return money(total);
}
document.querySelectorAll('[data-quantity]').forEach(control => {
  control.addEventListener('click', () => {
    const product = products[control.dataset.quantity];
    product.quantity = Math.max(0, Math.min(9, product.quantity + Number(control.dataset.delta)));
    live.textContent = t('Compra de ejemplo actualizada. Total: {0} pesos mexicanos.', updateTotal());
    emphasize(document.querySelector('#view-cart [data-total]'));
  });
});
const announcements = {
  cart: t('Vista del negocio. Ajusta los productos de la orden.'),
  code: t('Código de ejemplo listo. Abre la vista del cliente para ingresarlo.'),
  pay: t('Vista del cliente. Revisa el comercio, los productos y el total antes de simular la confirmación.'),
  success: t('Simulación completada. No se realizó ningún cargo.'),
};
const stages = [...document.querySelectorAll('[data-stage]')];
let currentStage = stages.findIndex(step => step.hasAttribute('aria-current'));
function showView(name) {
  if (!Object.hasOwn(announcements, name)) return;
  const next = stages.findIndex(step => step.dataset.stage === name);
  const view = document.querySelector(`#view-${name}`);
  document.querySelectorAll('.demo-view').forEach(panel => { panel.hidden = panel !== view; });
  stages.forEach(step => {
    const active = step.dataset.stage === name;
    if (active) step.setAttribute('aria-current', 'step'); else step.removeAttribute('aria-current');
    step.classList.toggle('tone-lime', active);
    step.classList.toggle('bg-base', !active);
  });
  document.querySelector('#demo-perspective').textContent = name === 'pay' ? t('IROS · CLIENTE') : name === 'success' ? t('IROS · AMBOS CONECTADOS') : 'IROS BUSINESS';
  if (name === 'pay') {
    codeForm.reset();
    codeForm.hidden = false;
    codeFeedback.textContent = '';
    codeFeedback.hidden = true;
    orderReview.hidden = true;
  }
  view.querySelector('h3').focus();
  live.textContent = announcements[name];
  if (currentStage !== next) {
    reveal(view, { x: next > currentStage ? 14 : -14, y: 0 });
    emphasize(stages[next]);
    currentStage = next;
  }
}
createCode.addEventListener('click', () => { if (!createCode.disabled) showView('code'); });
document.querySelector('#view-customer').addEventListener('click', () => showView('pay'));
codeForm.addEventListener('submit', event => {
  event.preventDefault();
  if (codeInput.value !== document.querySelector('#demo-code').textContent.trim()) {
    codeFeedback.textContent = t('Ingresa el código de ejemplo que te mostró la tienda.');
    codeFeedback.hidden = false;
    codeInput.focus();
    return;
  }
  codeForm.hidden = true;
  orderReview.hidden = false;
  live.textContent = announcements.pay;
  document.querySelector('#view-pay h3').focus();
});
document.querySelector('#simulate-pay').addEventListener('click', () => showView('success'));
document.querySelectorAll('[data-view]').forEach(control => control.addEventListener('click', () => showView(control.dataset.view)));
updateTotal();
