import { t, locale } from './i18n.mjs';
import Drawer from '../vendor/osbi-components/modules/Drawer/Drawer.js';
import { BREAKPOINTS } from '../vendor/osbi-components/constants/breakpoints.js';
import { animate, emphasize, reveal } from './motion.mjs';
import './navigation-menus.mjs';

const hero = document.querySelector('.site-hero');
const gsap = window.gsap;
const scroll = window.ScrollTrigger;
if (gsap && scroll) {
  gsap.registerPlugin(scroll);
  const motion = gsap.matchMedia();
  motion.add('(prefers-reduced-motion: no-preference)', () => {
    const atTop = window.scrollY < 10 && (!location.hash || location.hash === '#inicio');
    if (atTop) {
      gsap.timeline({ defaults: { ease: 'power3.out', clearProps: 'opacity,transform' } })
        .from('[data-hero-line]', { yPercent: 110, duration: .67, stagger: .11 }, 0)
        .from('[data-hero-intro]', { opacity: 0, y: 12, duration: .45, stagger: .095 }, .2)
        .from('[data-hero-object]', {
          x: (_, tile) => Number(tile.dataset.heroObject) * 105,
          y: (_, tile) => Number(tile.dataset.heroObject) * -24,
          rotation: (_, tile) => Number(tile.dataset.heroObject) * 23,
          opacity: 0, scale: .88, duration: .83, stagger: .07, ease: 'back.out(1.4)',
        }, .12)
        .from('[data-hero-portrait]', { y: 100, scale: .94, duration: .78 }, .31)
        .from('[data-hero-detail]', { y: 28, opacity: 0, scale: .84, duration: .5, stagger: .09, ease: 'back.out(1.6)' }, .62)
        .fromTo('.hero-wave i', { scaleY: .42 }, { scaleY: 1, ease: 'sine.inOut', duration: .24, stagger: .045, repeat: 4, yoyo: true }, .99);
    }

    for (const section of document.querySelectorAll('.story-section, .site-hybrid, .site-demo, .closing-section, .site-faq')) {
      const copy = section.querySelectorAll('[data-site-reveal]');
      const details = section.querySelectorAll('[data-scene-detail], .site-stack-item');
      const scene = section.querySelector('.story-photo, .checkout-card');
      const enter = gsap.timeline({
        defaults: { ease: 'power3.out', clearProps: 'opacity,transform' },
        scrollTrigger: { trigger: section, start: 'top 80%', once: true },
      });
      if (copy.length) enter.from(copy, { opacity: 0, y: 23, duration: .55, stagger: .095 }, 0);
      if (scene) enter.from(scene, { opacity: .25, y: 37, scale: .97, duration: .72 }, .13);
      if (details.length) enter.from(details, { opacity: 0, y: 19, duration: .47, stagger: .105 }, .27);
    }

    gsap.timeline({
      defaults: { ease: 'power2.out', clearProps: 'opacity,transform' },
      scrollTrigger: { trigger: '.hybrid-graph', start: 'top 82%', once: true },
    })
      .from('.flow-request', { opacity: 0, x: -19, duration: .34 })
      .from('.flow-bridge:not(.flow-bridge--join) > span', { opacity: 0, duration: .24 }, '-=.08')
      .from('.flow-engine', { opacity: 0, y: 12, duration: .35, stagger: .07 }, '-=.12')
      .from('.flow-bridge--join > span', { opacity: 0, duration: .24 }, '-=.13')
      .from('.flow-result', { opacity: 0, x: 19, duration: .36 }, '-=.09');
  });
  motion.add('(min-width: 64rem) and (prefers-reduced-motion: no-preference)', () => {
    gsap.to('.hero-object', {
      x: (_, tile) => tile.matches('.hero-object--market, .hero-object--coffee') ? -48 : 48,
      y: index => index < 2 ? 54 : -31,
      ease: 'none',
      scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: .5 },
    });
    gsap.to('.hero-shopkeeper', {
      y: -33, ease: 'none',
      scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: .55 },
    });
  });
}

const desktop = window.matchMedia(`(min-width: ${BREAKPOINTS.lg})`);
const drawerTriggers = '#site-nav [data-drawer-trigger]';
const drawers = new Drawer(drawerTriggers, { unlockCondition: BREAKPOINTS.lg }).init();
const navigationPanels = [...document.querySelectorAll(drawerTriggers)].map((trigger, index) => ({
  trigger, drawer: drawers[index], panel: drawers[index].getDrawerElement(),
}));
let activeDrawer;
const inertRegions = new Set();

function drawerControls(panel) {
  return [...panel.querySelectorAll('button:not(:disabled), a[href]')]
    .filter(item => item.getClientRects().length && !item.closest('[inert]'));
}

function syncDrawers() {
  const previous = activeDrawer;
  const open = navigationPanels.filter(({ trigger }) => !desktop.matches && trigger.getAttribute('aria-expanded') === 'true');
  activeDrawer = open.find(({ panel }) => !open.some(other => panel !== other.panel && panel.contains(other.panel)));

  for (const region of inertRegions) region.inert = false;
  inertRegions.clear();
  for (const entry of navigationPanels) {
    entry.panel.inert = !desktop.matches && !open.includes(entry);
    if (activeDrawer === entry) {
      entry.panel.setAttribute('role', 'dialog');
      entry.panel.setAttribute('aria-modal', 'true');
    } else {
      entry.panel.removeAttribute('role');
      entry.panel.removeAttribute('aria-modal');
    }
  }

  // Keep the current drawer and its backdrop interactive, including when a submenu covers its parent.
  for (let branch = activeDrawer?.panel; branch && branch !== document.body; branch = branch.parentElement) {
    for (const sibling of branch.parentElement.children) {
      if (sibling === branch || sibling.inert) continue;
      sibling.inert = true;
      inertRegions.add(sibling);
    }
  }

  if (activeDrawer === previous) return;
  if (previous && (!activeDrawer || activeDrawer.panel.contains(previous.trigger))) {
    previous.trigger.focus({ preventScroll: true });
  } else if (activeDrawer) {
    drawerControls(activeDrawer.panel)[0]?.focus({ preventScroll: true });
  }
}

const drawerObserver = new MutationObserver(syncDrawers);
for (const { trigger, panel, drawer } of navigationPanels) {
  drawerObserver.observe(trigger, { attributes: true, attributeFilter: ['aria-expanded'] });
  panel.addEventListener('click', event => {
    const item = event.target.closest('.nav-menu-option, a[href^="#"]');
    if (item?.closest('[data-drawer]') === panel) drawer.close();
  });
}
desktop.addEventListener('change', syncDrawers);
window.addEventListener('pagehide', () => navigationPanels.forEach(({ drawer }) => drawer.reset()));
syncDrawers();

document.querySelector('#site-nav').addEventListener('keydown', event => {
  if (event.key !== 'Tab' || !activeDrawer) return;
  const items = drawerControls(activeDrawer.panel);
  const first = items[0], last = items.at(-1);
  if (!first) return;
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
});

const flow = document.querySelector('#hybrid-flow');
const scenarios = JSON.parse(document.querySelector('#hybrid-scenarios').textContent);
const flowModes = [...flow.querySelectorAll('[data-flow-mode]')];
const flowDescription = flow.querySelector('#flow-description');
const flowDelivery = flow.querySelector('#flow-delivery');
const confirmFlow = flow.querySelector('#confirm-flow');

function showScenario(mode) {
  const scenario = scenarios[mode];
  flow.dataset.mode = mode;
  flow.removeAttribute('data-confirmed');
  flowModes.forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.flowMode === mode));
  });
  flowDescription.textContent = scenario.description;
  flowDelivery.textContent = scenario.delivery;
  confirmFlow.disabled = mode === 'offline';
  const branches = flow.querySelectorAll(`[data-branch="${scenario.engine}"]`);
  animate(timeline => {
    timeline.fromTo(branches, { opacity: .15 }, { opacity: 1, duration: .38, stagger: .11, clearProps: 'opacity' })
      .fromTo(flow.querySelector('[data-engine="' + scenario.engine + '"]'), { y: 5 }, { y: 0, duration: .27, clearProps: 'transform' }, .12)
      .fromTo(flow.querySelector('.flow-result'), { y: 5 }, { y: 0, duration: .27, clearProps: 'transform' }, .24);
  });
}
flowModes.forEach(button => button.addEventListener('click', () => {
  if (button.dataset.flowMode !== flow.dataset.mode) showScenario(button.dataset.flowMode);
}));
confirmFlow.addEventListener('click', () => {
  if (confirmFlow.disabled) return;
  flow.setAttribute('data-confirmed', '');
  flowDelivery.textContent = confirmFlow.dataset.saved;
  flowDescription.textContent = t('En este ejemplo, la propuesta se guarda en Firestore después de tu confirmación.');
  confirmFlow.disabled = true;
  emphasize(flow.querySelector('.flow-delivery'));
});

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
  });
  document.querySelector('#demo-perspective').textContent = name === 'pay' ? t('Vista del cliente') : name === 'success' ? t('Compra confirmada') : t('Vista del vendedor');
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
