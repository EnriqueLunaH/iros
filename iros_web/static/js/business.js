import { locale, t } from './i18n.mjs';
import { catalogCategory } from './catalog-domain.mjs';
import Drawer from '../vendor/osbi-components/modules/Drawer/Drawer.js';
import { BREAKPOINTS } from '../vendor/osbi-components/constants/breakpoints.js';

const [navigation] = new Drawer('#admin-open', { unlockCondition: BREAKPOINTS.xl }).init();
const trigger = document.querySelector('#admin-open');
const panel = document.querySelector('#admin-panel');
const content = document.querySelector('#business-content');
const topbar = document.querySelector('#business-topbar');
const assistant = document.querySelector('#roni-sidebar');
const assistantTrigger = document.querySelector('#roni-panel-open');
const assistantClose = document.querySelector('#roni-panel-close');
const assistantTitle = document.querySelector('#roni-chat-title');
const assistantOpeners = document.querySelectorAll('[data-open-roni]');
const assistantDesktop = window.matchMedia('(min-width: 64rem)');
const sidebar = panel.closest('.seller-sidebar');
const command = document.querySelector('#roni-command');
const chatScroller = document.querySelector('.roni-sidebar-body');
const send = document.querySelector('#roni-command-send');
const navigationOpen = () => trigger.getAttribute('aria-expanded') === 'true';
let assistantReturnFocus;

function syncAssistantLayout() {
  const modal = !assistantDesktop.matches && assistant.classList.contains('is-open');
  const drawerOpen = navigationOpen();
  content.inert = drawerOpen || modal;
  topbar.inert = modal;
  sidebar.inert = modal;
  assistant.inert = drawerOpen;
  for (const opener of assistantOpeners) opener.setAttribute('aria-expanded', String(modal));
  if (modal) {
    assistant.setAttribute('role', 'dialog');
    assistant.setAttribute('aria-modal', 'true');
  } else {
    assistant.removeAttribute('role');
    assistant.removeAttribute('aria-modal');
  }
}

function setAssistantOpen(open) {
  assistant.classList.toggle('is-open', open && !assistantDesktop.matches);
  syncAssistantLayout();
}

function openAssistant(target, opener = document.activeElement) {
  if (!assistant.classList.contains('is-open')) {
    if (!assistantDesktop.matches) assistantReturnFocus = opener;
    navigation.close();
  }
  setAssistantOpen(true);
  target.focus({ preventScroll: true });
}

const openWriter = () => openAssistant(command);
function closeAssistant() {
  setAssistantOpen(false);
  const target = assistantReturnFocus;
  (target?.isConnected && target !== document.body && !target.closest('[hidden]') ? target : assistantTrigger).focus({ preventScroll: true });
}

for (const opener of assistantOpeners) opener.addEventListener('click', () => {
  if (assistant.classList.contains('is-open')) closeAssistant();
  else openAssistant(assistantTitle, opener);
});
assistantClose.addEventListener('click', closeAssistant);
assistantDesktop.addEventListener('change', () => {
  const focused = document.activeElement;
  if (assistantDesktop.matches) {
    setAssistantOpen(false);
    if (focused === assistantClose) assistantTitle.focus({ preventScroll: true });
  } else if (assistant.contains(focused)) {
    assistantReturnFocus = assistantTrigger;
    setAssistantOpen(true);
  } else {
    syncAssistantLayout();
  }
});
assistant.addEventListener('keydown', event => {
  if (event.isComposing || assistantDesktop.matches) return;
  if (event.key === 'Escape') closeAssistant();
  if (event.key === 'Tab') keepFocus(event, assistant);
});
document.addEventListener('iros:roni-proposal', () => {
  if (!assistantDesktop.matches && !assistant.classList.contains('is-open')) openAssistant(assistantTitle);
  chatScroller.scrollTop = chatScroller.scrollHeight;
});
document.addEventListener('iros:roni-sales-report', () => {
  if (!assistantDesktop.matches && !assistant.classList.contains('is-open')) openAssistant(assistantTitle);
  chatScroller.querySelector('.roni-chat-bubble:last-child')?.scrollIntoView({ block: 'start' });
});
assistant.querySelectorAll('[data-roni-prompt]').forEach(button => button.addEventListener('click', () => {
  command.value = button.textContent.trim();
  command.focus();
}));
command.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  if (!send.disabled && command.value.trim()) command.form.requestSubmit(send);
});

new MutationObserver(() => {
  const open = navigationOpen();
  syncAssistantLayout();
  if (open) { panel.setAttribute('role','dialog'); panel.setAttribute('aria-modal','true'); panel.setAttribute('aria-label',t('Navegación Business')); }
  else { panel.removeAttribute('role'); panel.removeAttribute('aria-modal'); panel.removeAttribute('aria-label'); }
}).observe(trigger,{attributes:true,attributeFilter:['aria-expanded']});
panel.querySelectorAll('a').forEach(link => link.addEventListener('click', () => navigation.close()));
function keepFocus(event, container) {
  const items = [...container.querySelectorAll('a[href],button,input,textarea,select,summary,[tabindex="0"]')]
    .filter(item => !item.disabled && item.getClientRects().length);
  if (event.shiftKey && (!items.includes(document.activeElement) || document.activeElement === items[0])) {
    event.preventDefault();
    items.at(-1)?.focus();
  } else if (!event.shiftKey && document.activeElement === items.at(-1)) {
    event.preventDefault();
    items[0]?.focus();
  }
}
panel.addEventListener('keydown', event => {
  if (event.key !== 'Tab' || trigger.getAttribute('aria-expanded') !== 'true') return;
  keepFocus(event, panel);
});

const pageTitle = document.querySelector('#business-page-title');
document.addEventListener('iros:route', event => {
  navigation.close();
  setAssistantOpen(false);
  if (event.detail.previous === 'store') document.querySelector('#product-edit-dialog[open]')?.close();
  pageTitle.textContent = panel.querySelector('[aria-current="page"]').textContent.trim();
});

// Firebase snapshots are the shared catalog source; templates provide the row design.
let products = JSON.parse(document.querySelector('#business-products').textContent);
const catalogBody = document.querySelector('#catalog-body');
const catalogTemplate = document.querySelector('#catalog-row-template')?.content.querySelector('[data-catalog-row]')?.cloneNode(true);
const catalogEmpty = document.querySelector('#catalog-empty');
const catalogList = document.querySelector('#catalog-list');
const catalogCount = document.querySelector('#catalog-count');
const catalogSearch = document.querySelector('#catalog-search');
const catalogTools = document.querySelector('#catalog-tools');
const catalogCreate = document.querySelector('#catalog-create');
const catalogAccountStatus = document.querySelector('#catalog-account-status');
const priceFormat = new Intl.NumberFormat(locale, { style: 'currency', currency: 'MXN', currencyDisplay: 'narrowSymbol' });
const stockFormat = new Intl.NumberFormat(locale);
let catalogReady = false;
let catalogError = false;
let catalogNotice = '';
const isLowStock = product => product.stock < 5;
function bindProductControls(element, product, index) {
  element.querySelectorAll('[data-product]').forEach(control => { control.dataset.product = index; });
  element.querySelectorAll('[data-stock]').forEach(label => { label.dataset.stock = index; label.textContent = stockFormat.format(product.stock); });
  element.querySelectorAll('[data-stock-delta]').forEach(control => {
    control.disabled = !catalogReady || product._pending || (control.dataset.stockDelta === '-1' && product.stock === 0) || (control.dataset.stockDelta === '1' && product.stock >= 1000000);
    control.setAttribute('aria-label', `${control.dataset.stockDelta === '1' ? t('Sumar') : t('Restar')} ${product.name}`);
  });
  element.querySelectorAll('[data-product-status]').forEach(status => {
    const low = isLowStock(product);
    status.textContent = product._pending ? t('Pendiente') : low ? t('Reponer') : t('Disponible');
    status.classList.toggle('tone-coral', !product._pending && low);
    status.classList.toggle('tone-lime', !product._pending && !low);
  });
}
function renderCatalog() {
  if (catalogBody && catalogTemplate) {
    catalogBody.replaceChildren();
    products.forEach((product, index) => {
      const row = catalogTemplate.cloneNode(true); row.dataset.product = index;
      row.querySelector('.product-letter').textContent = Array.from(product.name)[0];
      row.querySelector('[data-catalog-name]').textContent = product.name;
      row.querySelector('[data-catalog-sku]').textContent = `SKU ${product.sku}`;
      row.querySelector('[data-catalog-category]').textContent = catalogCategory(product.category);
      row.querySelector('[data-catalog-price]').textContent = priceFormat.format(product.price);
      bindProductControls(row, product, index);
      row.querySelector('[data-stock]').classList.toggle('text-danger', isLowStock(product));
      row.querySelectorAll('[data-catalog-action]').forEach(button => button.setAttribute('aria-label', `${button.dataset.catalogAction === 'edit' ? t('Editar') : t('Eliminar')} ${product.name}`));
      catalogBody.append(row);
    });
    catalogCreate.hidden = !catalogReady && document.body.dataset.authenticated !== 'true';
    catalogTools.hidden = !catalogReady;
    if (!catalogReady) catalogSearch.value = '';
    filterCatalog();
  }
  renderStockAlerts();
}
const attention = document.querySelector('#overview-attention');
const alertList = document.querySelector('#overview-stock-alerts');
const alertExtra = document.querySelector('#overview-stock-extra');
const alertMore = document.querySelector('#overview-stock-more');
const alertStatus = document.querySelector('#overview-stock-status');
const alertTemplate = document.querySelector('#overview-stock-template').content.querySelector('li');
function renderStockAlerts() {
  const low = catalogReady ? products.filter(isLowStock)
    .sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name, locale)) : [];
  document.getElementById('overview-product-count').textContent = catalogReady ? stockFormat.format(products.length) : '—';
  document.getElementById('overview-stock-total').textContent = catalogReady ? stockFormat.format(products.reduce((total, product) => total + product.stock, 0)) : '—';
  document.getElementById('metric-low').textContent = stockFormat.format(low.length);
  const rows = low.map(product => {
    const row = alertTemplate.cloneNode(true);
    row.querySelector('[data-alert-name]').textContent = product.name;
    row.querySelector('[data-alert-sku]').textContent = `SKU ${product.sku}`;
    row.querySelector('a').dataset.catalogSku = product.sku;
    const badge = row.querySelector('[data-alert-stock]');
    const stock = product.stock === 0 ? t('Agotado') :
      product.stock === 1 ? t('1 unidad') : t('{0} unidades', stockFormat.format(product.stock));
    badge.textContent = stock + (product._pending ? t(' · Pendiente') : '');
    badge.dataset.tone = product.stock === 0 ? 'danger' : 'warning';
    return row;
  });
  alertList.replaceChildren(...rows.slice(0, 3));
  alertExtra.replaceChildren(...rows.slice(3));
  alertMore.hidden = rows.length <= 3;
  if (alertMore.hidden) alertMore.open = false;
  attention.hidden = rows.length === 0;
  const message = catalogError ? t('No se pudo cargar el inventario.') : catalogNotice;
  alertStatus.hidden = !message;
  if (alertStatus.textContent !== message) alertStatus.textContent = message;
}
function filterCatalog() {
  const query = normalize(catalogSearch.value); let count = 0;
  document.querySelectorAll('[data-catalog-row]').forEach(row => {
    const product = products[Number(row.dataset.product)];
    row.hidden = !normalize(`${product.name} ${product.category} ${product.sku}`).includes(query) &&
      !normalize(`${product.name} ${catalogCategory(product.category)} ${product.sku}`).includes(query);
    if (!row.hidden) count++;
  });
  const countMessage = !count ? '' : count === 1 ? t('1 producto') : t('{0} productos', count);
  if (catalogCount.textContent !== countMessage) catalogCount.textContent = countMessage;
  catalogCount.hidden = !countMessage;
  catalogList.hidden = !count;
  const emptyMessage = count ? '' : query ? t('No hay productos que coincidan con tu búsqueda.') :
    catalogReady && catalogAccountStatus.hidden ? t('Aún no hay productos.') : '';
  if (catalogEmpty.textContent !== emptyMessage) catalogEmpty.textContent = emptyMessage;
  catalogEmpty.hidden = !emptyMessage;
}
const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').trim();
document.addEventListener('iros:catalog', event => {
  products = event.detail.products;
  catalogReady = event.detail.ready;
  catalogError = Boolean(event.detail.error);
  catalogNotice = event.detail.pending ? t('Cambios pendientes de confirmar en la nube.') :
    event.detail.fromCache ? t('Mostrando la copia en memoria. Sin confirmación reciente de la nube.') : '';
  renderCatalog();
});
document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const alert = event.target.closest('[data-catalog-sku]');
  if (!alert) return;
  catalogSearch.value = alert.dataset.catalogSku;
  filterCatalog();
}, true);
document.addEventListener('click', event => {
  const control = event.target.closest('[data-stock-delta]'); if (!control) return;
  const product = products[Number(control.dataset.product)]; if (!product) return;
  document.dispatchEvent(new CustomEvent('iros:stock-change', { detail: { sku: product.sku, delta: Number(control.dataset.stockDelta) } }));
});
// Clear the illustrative rows while authentication and the first snapshot load.
catalogReady = document.querySelector('#business-products').dataset.ready === 'true';
if (!catalogReady) products = [];
renderCatalog();
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !assistant.inert) {
    event.preventDefault();
    openWriter();
  }
});
if (catalogBody) {
  // Editing opens the product form. Creation and deletion start in the Roni composer.
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-catalog-action]'); if (!button) return;
    const action = button.dataset.catalogAction;
    const product = products[Number(button.dataset.product)];
    if (action === 'edit') {
      if (product) document.dispatchEvent(new CustomEvent('iros:product-edit', { detail: { sku: product.sku } }));
      return;
    }
    command.value = action === 'create' ? t('Crear un producto') :
      t('{0} el producto {1} (SKU {2})', t('Eliminar'), product.name, product.sku);
    openWriter();
    document.querySelector('#catalog-status').textContent = t('Completa y envía la instrucción. Revisa la propuesta antes de confirmar.');
  });
  catalogSearch.addEventListener('input', filterCatalog);
}
