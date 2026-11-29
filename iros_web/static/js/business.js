import { locale, t } from './i18n.mjs';
import { catalogCategory } from './catalog-domain.mjs';
import Drawer from '../vendor/osbi-components/modules/Drawer/Drawer.js';
import { BREAKPOINTS } from '../vendor/osbi-components/constants/breakpoints.js';

const [navigation] = new Drawer('#admin-open', { unlockCondition: BREAKPOINTS.xl }).init();
const trigger = document.querySelector('#admin-open');
const panel = document.querySelector('#admin-panel');
const content = document.querySelector('#business-content');
const assistant = document.querySelector('#roni-sidebar');
const assistantTrigger = document.querySelector('#roni-panel-open');
const writer = document.querySelector('#roni-writer');
const command = document.querySelector('#roni-command');
const localPanel = document.querySelector('#roni-local-panel');
const proposal = document.querySelector('#nano-result');

function setAssistantOpen(open) {
  assistant.classList.toggle('is-open', open);
  assistantTrigger.setAttribute('aria-expanded', String(open));
}

function openWriter() {
  setAssistantOpen(true);
  writer.setAttribute('open', '');
  command.focus();
}

assistantTrigger.addEventListener('click', () => setAssistantOpen(!assistant.classList.contains('is-open')));
assistant.addEventListener('click', event => {
  if (event.target.closest('a[href$="#roni-settings"]') && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    setAssistantOpen(false);
  }
});
assistant.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !assistantTrigger.getClientRects().length) return;
  setAssistantOpen(false);
  assistantTrigger.focus();
});
document.addEventListener('iros:roni-local', () => {
  setAssistantOpen(true);
  writer.setAttribute('open', '');
  localPanel.scrollIntoView?.({ block: 'nearest' });
});
document.addEventListener('iros:roni-proposal', () => {
  if (!localPanel.hidden) return;
  setAssistantOpen(true);
  proposal.scrollIntoView?.({ block: 'nearest' });
});

new MutationObserver(() => {
  const open = trigger.getAttribute('aria-expanded') === 'true';
  content.inert = open;
  assistant.inert = open;
  assistantTrigger.inert = open;
  if (open) { panel.setAttribute('role','dialog'); panel.setAttribute('aria-modal','true'); panel.setAttribute('aria-label',t('Navegación Business')); }
  else { panel.removeAttribute('role'); panel.removeAttribute('aria-modal'); panel.removeAttribute('aria-label'); }
}).observe(trigger,{attributes:true,attributeFilter:['aria-expanded']});
panel.querySelectorAll('a').forEach(link => link.addEventListener('click', () => navigation.close()));
panel.addEventListener('keydown', event => {
  if (event.key !== 'Tab' || trigger.getAttribute('aria-expanded') !== 'true') return;
  const items = [...panel.querySelectorAll('a[href],button')].filter(item => item.getClientRects().length);
  if (event.shiftKey && document.activeElement === items[0]) {event.preventDefault();items.at(-1).focus();}
  else if (!event.shiftKey && document.activeElement === items.at(-1)) {event.preventDefault();items[0].focus();}
});

const pageTitle = document.querySelector('#business-page-title');
const contentLayout = content.querySelector('.seller-content');
document.addEventListener('iros:route', event => {
  navigation.close();
  content.inert = false;
  if (event.detail.previous === 'store') document.querySelector('#product-edit-dialog[open]')?.close();
  const store = event.detail.section === 'store';
  pageTitle.textContent = content.querySelector('[data-route-path]:not([hidden]) h1').textContent;
  for (const [element, storeClasses, otherClasses] of [
    [content, ['py-xl', 'sm-py-2xl'], ['py-3xl']],
    [contentLayout, [], ['pt-xl', 'pb-lg']],
  ]) {
    storeClasses.forEach(name => element.classList.toggle(name, store));
    otherClasses.forEach(name => element.classList.toggle(name, !store));
  }
});

// Firebase snapshots are the shared catalog source; templates provide the row design.
let products = JSON.parse(document.querySelector('#business-products').textContent);
const overview = document.querySelector('#overview-products');
const overviewTemplate = document.querySelector('#overview-product-template')?.content.querySelector('article')?.cloneNode(true);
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
let catalogFailed = false;
function bindProductControls(element, product, index) {
  element.querySelectorAll('[data-product]').forEach(control => { control.dataset.product = index; });
  element.querySelectorAll('[data-stock]').forEach(label => { label.dataset.stock = index; label.textContent = stockFormat.format(product.stock); });
  element.querySelectorAll('[data-stock-delta]').forEach(control => {
    control.disabled = !catalogReady || product._pending || (control.dataset.stockDelta === '-1' && product.stock === 0) || (control.dataset.stockDelta === '1' && product.stock >= 1000000);
    control.setAttribute('aria-label', `${control.dataset.stockDelta === '1' ? t('Sumar') : t('Restar')} ${product.name}`);
  });
  element.querySelectorAll('[data-product-status]').forEach(status => {
    const low = product.stock <= 5;
    status.textContent = product._pending ? t('Pendiente') : low ? t('Reponer') : t('Disponible');
    status.classList.toggle('tone-coral', !product._pending && low);
    status.classList.toggle('tone-lime', !product._pending && !low);
  });
}
function renderCatalog() {
  if (overview && overviewTemplate) {
    overview.replaceChildren();
    products.slice(0, 4).forEach((product, index) => {
      const card = overviewTemplate.cloneNode(true);
      card.querySelector('.product-letter').textContent = product.name[0];
      const title = card.querySelector('h3'); title.textContent = product.name; title.title = product.name;
      card.querySelector('p').textContent = `$${product.price.toFixed(2)} · ${catalogCategory(product.category)}${product._pending ? t(' · Pendiente') : ''}`;
      bindProductControls(card, product, index); overview.append(card);
    });
    if (!products.length) {
      const empty = document.createElement('p');
      empty.textContent = catalogFailed ? t('No se pudo abrir el catálogo. Revisa la configuración de Firestore.') :
        catalogReady ? t('Tu catálogo está vacío. Inicia sesión y crea tu primer producto con Nano.') : t('Cargando tu catálogo…');
      overview.append(empty);
    }
  }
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
      row.querySelector('[data-stock]').classList.toggle('text-danger', product.stock <= 5);
      row.querySelectorAll('[data-catalog-action]').forEach(button => button.setAttribute('aria-label', `${button.dataset.catalogAction === 'edit' ? t('Editar') : t('Eliminar')} ${product.name}`));
      catalogBody.append(row);
    });
    catalogCreate.hidden = !catalogReady && document.body.dataset.authenticated !== 'true';
    catalogTools.hidden = !products.length;
    if (!products.length) catalogSearch.value = '';
    filterCatalog();
  }
  for (const [id, value] of [['metric-products', products.length], ['metric-units', products.reduce((sum, p) => sum + p.stock, 0)]]) {
    document.getElementById(id).textContent = catalogReady ? stockFormat.format(value) : '—';
  }
  renderStockAlerts();
}
const alertList = document.querySelector('#overview-stock-alerts');
const alertExtra = document.querySelector('#overview-stock-extra');
const alertMore = document.querySelector('#overview-stock-more');
const alertStatus = document.querySelector('#overview-stock-status');
const alertTemplate = document.querySelector('#overview-stock-template').content.querySelector('li');
function renderStockAlerts() {
  const low = catalogReady ? products.filter(product => product.stock <= 5)
    .sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name, locale)) : [];
  document.getElementById('metric-low').textContent = catalogReady ? stockFormat.format(low.length) : '—';
  const rows = low.map(product => {
    const row = alertTemplate.cloneNode(true);
    row.querySelector('[data-alert-name]').textContent = product.name;
    row.querySelector('[data-alert-sku]').textContent = `SKU ${product.sku}`;
    const badge = row.querySelector('[data-alert-stock]');
    const stock = product.stock === 0 ? t('Agotado') :
      product.stock === 1 ? t('1 unidad') : t('{0} unidades', stockFormat.format(product.stock));
    badge.textContent = stock + (product._pending ? t(' · Pendiente') : '');
    badge.classList.add(product.stock === 0 ? 'tone-coral' : 'tone-yellow');
    return row;
  });
  alertList.replaceChildren(...rows.slice(0, 5));
  alertExtra.replaceChildren(...rows.slice(5));
  alertList.hidden = !rows.length;
  alertMore.hidden = rows.length <= 5;
  if (alertMore.hidden) alertMore.open = false;
  alertStatus.hidden = Boolean(rows.length);
  if (!rows.length) {
    const message = catalogFailed ? t('No se pudo abrir el catálogo. Revisa la configuración de Firestore.') :
      !catalogReady ? t('Cargando tu catálogo…') : !products.length ? t('Aún no hay productos.') :
      t('Ningún producto requiere reposición.');
    if (message !== alertStatus.textContent) alertStatus.textContent = message;
  }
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
  catalogFailed = event.detail.error;
  renderCatalog();
});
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
