import { updateSidebarSession } from './sidebar-session.mjs';
import Drawer from '../vendor/osbi-components/modules/Drawer/Drawer.js';
import { BREAKPOINTS } from '../vendor/osbi-components/constants/breakpoints.js';

const [navigation] = new Drawer('#admin-open', { unlockCondition: BREAKPOINTS.xl }).init();
const trigger = document.querySelector('#admin-open');
const panel = document.querySelector('#admin-panel');
const content = document.querySelector('#business-content');

// Enhance wheel scrolling only; touch, keyboard and the scrollbar stay native.
if (window.gsap) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let scrollTween;
  let destination = panel.scrollTop;
  const stopScroll = () => {
    scrollTween?.kill();
    scrollTween = null;
    destination = panel.scrollTop;
  };
  panel.addEventListener('wheel', event => {
    if (reducedMotion.matches || event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const maximum = panel.scrollHeight - panel.clientHeight;
    if (maximum <= 0) return;
    const unit = event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? panel.clientHeight : 1;
    const next = Math.max(0, Math.min(maximum,
      (scrollTween?.isActive() ? destination : panel.scrollTop) + event.deltaY * unit));
    if (next === panel.scrollTop) return;
    event.preventDefault();
    destination = next;
    scrollTween = window.gsap.to(panel, {
      scrollTop: destination, duration: 0.3, ease: 'power2.out', overwrite: 'auto',
    });
  }, { passive: false });
  ['pointerdown', 'touchstart', 'keydown', 'focusin'].forEach(type => {
    panel.addEventListener(type, stopScroll, { passive: true });
  });
  reducedMotion.addEventListener('change', stopScroll);
  window.addEventListener('resize', stopScroll, { passive: true });
}

new MutationObserver(() => {
  const open = trigger.getAttribute('aria-expanded') === 'true';
  content.inert = open;
  if (open) { panel.setAttribute('role','dialog'); panel.setAttribute('aria-modal','true'); panel.setAttribute('aria-label','Navegación Business'); }
  else { panel.removeAttribute('role'); panel.removeAttribute('aria-modal'); panel.removeAttribute('aria-label'); }
}).observe(trigger,{attributes:true,attributeFilter:['aria-expanded']});
panel.querySelectorAll('a').forEach(link => link.addEventListener('click', () => navigation.close()));
panel.addEventListener('keydown', event => {
  if (event.key !== 'Tab' || trigger.getAttribute('aria-expanded') !== 'true') return;
  const items = [...panel.querySelectorAll('a[href],button')].filter(item => item.getClientRects().length);
  if (event.shiftKey && document.activeElement === items[0]) {event.preventDefault();items.at(-1).focus();}
  else if (!event.shiftKey && document.activeElement === items.at(-1)) {event.preventDefault();items[0].focus();}
});

// Firebase snapshots are the shared catalog source; templates provide the row design.
let products = JSON.parse(document.querySelector('#business-products').textContent);
const overview = document.querySelector('#overview-products');
const overviewTemplate = document.querySelector('#overview-product-template')?.content.querySelector('article')?.cloneNode(true);
const catalogBody = document.querySelector('#catalog-body');
const catalogTemplate = document.querySelector('#catalog-row-template')?.content.querySelector('[data-catalog-row]')?.cloneNode(true);
const catalogEmpty = document.querySelector('#catalog-empty');
let catalogReady = false;
function bindProductControls(element, product, index) {
  element.querySelectorAll('[data-product]').forEach(control => { control.dataset.product = index; });
  element.querySelectorAll('[data-stock]').forEach(label => { label.dataset.stock = index; label.textContent = product.stock; });
  element.querySelectorAll('[data-stock-delta]').forEach(control => {
    control.disabled = !catalogReady || product._pending || (control.dataset.stockDelta === '-1' && product.stock === 0) || (control.dataset.stockDelta === '1' && product.stock >= 1000000);
    control.setAttribute('aria-label', `${control.dataset.stockDelta === '1' ? 'Sumar' : 'Restar'} ${product.name}`);
  });
  element.querySelectorAll('[data-product-status]').forEach(badge => {
    badge.dataset.productStatus = index;
    const low = product.stock <= 5;
    badge.textContent = product._pending ? 'Pendiente' : low ? 'Reponer' : 'Disponible';
    badge.classList.toggle('tone-coral', low); badge.classList.toggle('tone-lime', !low);
  });
}
function renderCatalog() {
  if (overview && overviewTemplate) {
    overview.replaceChildren();
    products.forEach((product, index) => {
      const card = overviewTemplate.cloneNode(true);
      card.querySelector('.product-letter').textContent = product.name[0];
      const title = card.querySelector('h3'); title.textContent = product.name; title.title = product.name;
      card.querySelector('p').textContent = `$${product.price.toFixed(2)} · ${product.category}${product._pending ? ' · Pendiente' : ''}`;
      bindProductControls(card, product, index); overview.append(card);
    });
    if (!products.length) {
      const empty = document.createElement('p'); empty.textContent = 'Tu catálogo está vacío. Inicia sesión y crea tu primer producto con Nano.'; overview.append(empty);
    }
  }
  if (catalogBody && catalogTemplate) {
    catalogBody.replaceChildren();
    products.forEach((product, index) => {
      const row = catalogTemplate.cloneNode(true); row.dataset.product = index;
      row.querySelector('.product-letter').textContent = product.name[0];
      row.querySelector('th .fw-600').textContent = product.name;
      row.querySelector('th .business-mono').textContent = `SKU ${product.sku}`;
      row.children[1].querySelector('span').textContent = product.category;
      row.children[2].textContent = `$${product.price.toFixed(2)}`;
      bindProductControls(row, product, index);
      row.querySelectorAll('[data-catalog-action]').forEach(button => button.setAttribute('aria-label', `${button.dataset.catalogAction === 'edit' ? 'Editar' : 'Eliminar'} ${product.name}`));
      catalogBody.append(row);
    });
    catalogBody.append(catalogEmpty);
    filterCatalog();
  }
  for (const [id, value] of [['metric-products', products.length], ['metric-units', products.reduce((sum,p) => sum+p.stock,0)], ['metric-low',products.filter(p=>p.stock<=5).length]]) {
    const label = document.getElementById(id); if (label) label.textContent = value;
  }
}
function filterCatalog() {
  const search = document.querySelector('#catalog-search'); if (!search) return;
  const query = normalize(search.value); let count = 0;
  document.querySelectorAll('[data-catalog-row]').forEach(row => {
    const product = products[Number(row.dataset.product)];
    row.hidden = !normalize(`${product.name} ${product.category} ${product.sku}`).includes(query);
    if (!row.hidden) count++;
  });
  document.querySelector('#catalog-count').textContent = `${count} ${count === 1 ? 'PRODUCTO' : 'PRODUCTOS'}`;
  catalogEmpty.hidden = count !== 0;
}
const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').trim();
document.addEventListener('iros:catalog', event => {
  products = event.detail.products; catalogReady = event.detail.ready; renderCatalog();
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
const command=document.querySelector('#roni-command');
document.addEventListener('keydown',event=>{
  if ((event.ctrlKey||event.metaKey) && event.key.toLowerCase()==='k') {event.preventDefault();command.focus();}
});
const storeName=document.querySelector('#store-name');
if (storeName) {
  const save=document.querySelector('#save-store-name');
  function updateSave() {
    storeName.setCustomValidity('');
    save.disabled=!storeName.value.trim() || storeName.value.trim()===(document.body.dataset.configuredStoreName || '');
    save.classList.toggle('opacity-50',save.disabled);
    save.classList.toggle('cursor-not-allowed',save.disabled);
    save.classList.toggle('cursor-pointer',!save.disabled);
  }
  storeName.addEventListener('input',updateSave);
  document.querySelector('#store-name-form').addEventListener('submit',event=>{
    event.preventDefault();
    const name=storeName.value.trim();
    if (!name) {storeName.setCustomValidity('Escribe el nombre de la tienda.');storeName.reportValidity();return;}
    storeName.value=name;
    document.body.dataset.configuredStoreName=name;
    updateSidebarSession(document, document.body.dataset.authenticated === 'true');
    document.querySelector('.avatar').textContent=name.split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase();
    document.querySelector('#store-name-status').textContent='Nombre actualizado en esta vista previa. Se restablece al recargar.';
    updateSave();
  });
  document.querySelector('#create-with-roni').addEventListener('click',()=>{
    command.value='Crear un producto';command.focus();
  });

  // Action buttons prepare a written instruction; Nano still shows a confirmation.
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-catalog-action]'); if (!button) return;
    const action = button.dataset.catalogAction;
    const product = products[Number(button.dataset.product)];
    command.value = action === 'create' ? 'Crear un producto' :
      `${action === 'edit' ? 'Editar' : 'Eliminar'} el producto ${product.name} (SKU ${product.sku})`;
    command.focus();
    document.querySelector('#catalog-status').textContent = 'Completa y envía la instrucción. Revisa la propuesta antes de confirmar.';
  });
  document.querySelector('#catalog-search').addEventListener('input', filterCatalog);
}
