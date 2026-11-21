import { t } from './i18n.mjs';
import { assertFresh, prepareOperation } from './catalog-domain.mjs';

export function initProductEditor({ document, catalog, showFeedback, errorText = error => error.message }) {
  const dialog = document.querySelector('#product-edit-dialog');
  if (!dialog) return { update() {} };
  const form = document.querySelector('#product-edit-form');
  const status = document.querySelector('#product-edit-status');
  const save = document.querySelector('#product-edit-save');
  const fields = Object.fromEntries(['sku', 'name', 'category', 'price', 'stock'].map(key =>
    [key, document.querySelector(`#product-edit-${key}`)]));
  let selected = null, owner = null, saving = false;
  const busy = value => {
    saving = value;
    form.setAttribute('aria-busy', String(value));
    dialog.querySelectorAll('button').forEach(button => { button.disabled = value; });
    Object.values(fields).forEach(field => { field.readOnly = value || field === fields.sku; });
    save.textContent = value ? t('Guardando…') : t('Guardar cambios');
  };
  const close = () => { if (!saving) dialog.close(); };
  dialog.querySelectorAll('[data-product-edit-close]').forEach(button => button.addEventListener('click', close));
  dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
  dialog.addEventListener('close', () => { selected = null; });
  document.addEventListener('iros:product-edit', event => {
    if (saving) return;
    const state = catalog.state;
    const product = state.records.find(item => item.sku === event.detail.sku && !item.deleted);
    if (!state.user || !state.ready || !product) {
      showFeedback(t('Inicia sesión y espera a que cargue el producto para editarlo.'));
      return;
    }
    selected = structuredClone(product);
    owner = state.user.uid;
    fields.sku.value = product.sku;
    fields.name.value = product.name;
    fields.category.value = product.category;
    fields.price.value = (product.priceCents / 100).toFixed(2);
    fields.stock.value = String(product.stock);
    status.textContent = '';
    busy(false);
    if (!dialog.open) dialog.showModal();
    fields.name.focus();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!selected || saving || !form.reportValidity()) return;
    const edited = selected;
    try {
      const state = catalog.state;
      if (state.user?.uid !== owner || !state.ready || state.error || state.fromCache || globalThis.navigator?.onLine === false) {
        throw new Error(t('Espera a tener conexión y sincronizar el catálogo antes de guardar.'));
      }
      assertFresh({ action: 'update', refId: edited.sku, before: edited }, state.records);
      const operation = prepareOperation({ action: 'update', message: '', product: {
        sku: edited.sku, newName: fields.name.value.trim(), category: fields.category.value.trim(),
        price: Number(fields.price.value), stock: Number(fields.stock.value),
      } }, state.records);
      const queued = catalog.enqueue(operation);
      busy(true);
      status.textContent = t('Guardando cambios…');
      await queued.ack;
      if (selected !== edited || !queued.isCurrent()) return;
      busy(false);
      dialog.close();
      showFeedback(t('Producto actualizado en tu catálogo.'));
    } catch (error) {
      if (selected !== edited) return;
      status.textContent = errorText(error);
    } finally {
      if (selected === edited || !selected) busy(false);
    }
  });
  return {
    update(state) {
      if (selected && state.user?.uid !== owner) {
        selected = null;
        busy(false);
        dialog.close();
      }
    },
  };
}
