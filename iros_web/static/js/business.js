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

// Local interaction only; no persistence, payment or microphone is activated.
const products = JSON.parse(document.querySelector('#business-products').textContent);
document.querySelectorAll('[data-stock-delta]').forEach(button => button.addEventListener('click', () => {
  const index = Number(button.dataset.product);
  products[index].stock = Math.max(0,Math.min(999,products[index].stock + Number(button.dataset.stockDelta)));
  document.querySelectorAll(`[data-stock="${index}"]`).forEach(label => {label.textContent=products[index].stock;});
  document.querySelectorAll(`[data-product="${index}"][data-stock-delta="-1"]`).forEach(control => {control.disabled=products[index].stock===0;});
  document.querySelectorAll(`[data-product-status="${index}"]`).forEach(badge => {
    const low=products[index].stock<=5;
    badge.textContent=low?'Reponer':'Disponible';
    badge.classList.toggle('tone-coral',low);badge.classList.toggle('tone-lime',!low);
    document.querySelectorAll(`[data-stock="${index}"]`).forEach(label=>label.classList.toggle('text-danger',low));
  });
  const units=document.querySelector('#metric-units');
  if (units) units.textContent=products.reduce((sum,product)=>sum+product.stock,0);
  const low=document.querySelector('#metric-low');
  if (low) low.textContent=products.filter(product=>product.stock<=5).length;
}));
const command=document.querySelector('#roni-command');
document.addEventListener('keydown',event=>{
  if ((event.ctrlKey||event.metaKey) && event.key.toLowerCase()==='k') {event.preventDefault();command.focus();}
});
document.querySelector('#roni-command-form').addEventListener('submit',event=>{
  event.preventDefault();
  if (!command.value.trim()) return;
  const feedback=document.querySelector('#command-feedback');
  feedback.textContent='La conexión con Roni se habilitará después. Esta pantalla es una demostración visual.';
  feedback.hidden=false;
});

const storeName=document.querySelector('#store-name');
if (storeName) {
  let savedName=storeName.value;
  const save=document.querySelector('#save-store-name');
  function updateSave() {
    storeName.setCustomValidity('');
    save.disabled=!storeName.value.trim() || storeName.value.trim()===savedName;
    save.classList.toggle('opacity-50',save.disabled);
    save.classList.toggle('cursor-not-allowed',save.disabled);
    save.classList.toggle('cursor-pointer',!save.disabled);
  }
  storeName.addEventListener('input',updateSave);
  document.querySelector('#store-name-form').addEventListener('submit',event=>{
    event.preventDefault();
    const name=storeName.value.trim();
    if (!name) {storeName.setCustomValidity('Escribe el nombre de la tienda.');storeName.reportValidity();return;}
    savedName=name;storeName.value=name;
    document.querySelectorAll('[data-store-name]').forEach(label=>{label.textContent=name;});
    document.querySelector('.avatar').textContent=name.split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase();
    document.querySelector('#store-name-status').textContent='Nombre actualizado en esta vista previa. Se restablece al recargar.';
    updateSave();
  });
  document.querySelector('#create-with-roni').addEventListener('click',()=>{
    command.value='Crear un producto';command.focus();
  });

  // Catalog actions prepare Roni's instruction; AI execution comes later.
  document.querySelectorAll('[data-catalog-action]').forEach(button=>{
    button.addEventListener('click',()=>{
      const action=button.dataset.catalogAction;
      const product=products[Number(button.dataset.product)];
      command.value=action==='create' ? 'Crear un producto' :
        `${action==='edit' ? 'Editar' : 'Eliminar'} el producto ${product.name} (SKU ${product.sku})`;
      command.focus();
      document.querySelector('#catalog-status').textContent='Instrucción preparada para Roni. La conexión con IA se habilitará después; el catálogo no se ha modificado.';
    });
  });
  const normalize=value=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').trim();
  document.querySelector('#catalog-search').addEventListener('input',event=>{
    const query=normalize(event.target.value);
    let count=0;
    document.querySelectorAll('[data-catalog-row]').forEach(row=>{
      const product=products[Number(row.dataset.product)];
      row.hidden=!normalize(`${product.name} ${product.category} ${product.sku}`).includes(query);
      if (!row.hidden) count++;
    });
    const label=`${count} ${count===1 ? 'PRODUCTO' : 'PRODUCTOS'}`;
    document.querySelector('#catalog-count').textContent=label;
    document.querySelector('#catalog-empty').hidden=count!==0;
    document.querySelector('#catalog-status').textContent=`${label.toLocaleLowerCase('es')} en el catálogo${query ? ' para esta búsqueda' : ''}.`;
  });
}
