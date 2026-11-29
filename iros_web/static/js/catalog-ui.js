import { t, locale } from './i18n.mjs';
import { createCatalog, catalogError } from './catalog-client.js';
import { catalogCategory, prepareOperation } from './catalog-domain.mjs';
import { updateSidebarSession } from './sidebar-session.mjs';
import { profileView } from './store-profile.mjs';
import { initProductEditor } from './product-editor.mjs';
import { parseProposal } from './product-proposal.mjs';

export function initCatalog({ showFeedback }) {
  const logout = document.querySelector('#catalog-logout');
  const status = document.querySelector('#catalog-account-status');
  const result = document.querySelector('#nano-result');
  const confirm = document.querySelector('#nano-apply');
  const dismiss = document.querySelector('#nano-dismiss');
  const changes = document.querySelector('#nano-changes');
  const note = document.querySelector('#nano-proposal-note');
  const label = document.querySelector('#nano-proposal-label');
  let operation = null;
  let accountId = null;
  let inFlight = false;
  let signingOut = false;
  let completion = null;
  let draft = null, waiting = false;
  let editor;
  const online = () => globalThis.navigator?.onLine !== false;
  const fresh = state => state.user && state.ready && !state.error && !state.fromCache && online();
  function updateStatus(state) {
    if (!status) return;
    const message = state.error ? t('No se pudo abrir el catálogo. Revisa la configuración de Firestore.') :
      state.pending ? t('Cambios pendientes de confirmar en la nube.') :
      !online() ? t('Sin conexión. Vuelve a conectarte para sincronizar el catálogo.') :
      !state.ready ? t('Cargando tu catálogo…') :
      state.fromCache ? t('Mostrando la copia en memoria. Sin confirmación reciente de la nube.') : '';
    status.hidden = !message;
    if (status.textContent !== message) status.textContent = message;
  }
  const saveProfile = value => catalog.saveProfile(value);
  const profile = profileView(document, saveProfile, showFeedback);
  const settingsProfile = profileView(document, saveProfile, showFeedback, 'settings-');
  const report = (callback, result) => { try { callback?.(result); } catch { /* Voice may have disconnected; catalog results still stand. */ } };
  const catalog = createCatalog({
    onError: error => showFeedback(catalogError(error)),
    onChange(state) {
      editor?.update(state);
      if (accountId !== state.user?.uid) clear();
      accountId = state.user?.uid;
      profile.update(state);
      settingsProfile.update(state);
      updateSidebarSession(document, state.user);
      document.dispatchEvent(new CustomEvent('iros:auth', { detail: { uid: state.user?.uid || null } }));
      updateLogout(state);
      updateStatus(state);
      confirm.disabled = !fresh(state) || inFlight;
      const products = state.records.filter(p => !p.deleted).map(p => ({ ...p, price: p.priceCents / 100 }));
      document.querySelector('#business-products').textContent = JSON.stringify(products);
      document.querySelector('#business-products').dataset.ready = String(state.ready);
      document.dispatchEvent(new CustomEvent('iros:catalog', { detail: { products, ready: state.ready, pending: state.pending, error: state.error } }));
      if (draft && !inFlight && !fresh(state)) {
        waiting = true;
        note.textContent = t('Propuesta conservada en esta pestaña. Al volver la conexión se revisará con el catálogo actual; deberás confirmar para guardar.');
      }
      if (draft && waiting && fresh(state)) {
        const held = draft; waiting = false;
        queueMicrotask(() => { if (draft === held && fresh(catalog.state)) api.review(held.proposal, { ...held.options, resumed: true }); });
      }
    },
  });
  editor = initProductEditor({ document, catalog, showFeedback, errorText: catalogError });
  function updateLogout(state) {
    logout.disabled = signingOut || state.pending || state.profilePending || inFlight;
  }
  logout.addEventListener('click', async () => {
    if (logout.disabled || !catalog.state.user) return;
    signingOut = true;
    updateLogout(catalog.state);
    try { await catalog.logout(); }
    catch (error) { showFeedback(catalogError(error)); }
    finally { signingOut = false; updateLogout(catalog.state); }
  });
  function clear(notify = true) {
    const callback = completion;
    completion = null;
    operation = null;
    draft = null; waiting = false;
    confirm.hidden = dismiss.hidden = true;
    changes.replaceChildren();
    if (notify) report(callback, { status: 'discarded', message: t('Propuesta descartada o reemplazada. No se guardó.') });
  }
  dismiss.addEventListener('click', () => {
    clear(); label.textContent = t('PROPUESTA DESCARTADA'); note.textContent = t('No se aplicó ningún cambio.');
  });
  confirm.addEventListener('click', () => {
    if (!operation || inFlight) return;
    if (!fresh(catalog.state)) { waiting = true; confirm.disabled = true; note.textContent = t('Espera a recuperar conexión y sincronizar el catálogo. La propuesta sigue sin aplicar.'); return; }
    const approved = operation;
    const callback = completion;
    try {
      const queued = catalog.enqueue(operation);
      inFlight = true;
      clear(false);
      updateLogout(catalog.state);
      label.textContent = t('CAMBIO ENVIADO · PENDIENTE');
      note.textContent = t('El cambio se verá en el catálogo mientras Firebase confirma. Si no hay internet, quedará pendiente en esta pestaña.');
      queued.ack.then(() => {
        if (!queued.isCurrent()) return;
        label.textContent = t('CAMBIO CONFIRMADO'); note.textContent = t('Firestore confirmó el cambio.');
        showFeedback(t('Cambio guardado en tu catálogo.'));
        report(callback, { status: 'confirmed', action: approved.action, product: {
          name: approved.after.name, sku: approved.after.sku, price: approved.after.priceCents / 100,
          stock: approved.after.stock, archived: approved.after.deleted,
        }, message: t('Firestore confirmó el cambio aprobado en pantalla.') });
      }).catch(error => {
        if (!queued.isCurrent()) return;
        label.textContent = t('CAMBIO RECHAZADO');
        note.textContent = t('No se confirmó el cambio. El catálogo vuelve al estado autorizado; genera una nueva propuesta.');
        showFeedback(catalogError(error));
        report(callback, { status: 'rejected', message: t('Firestore rechazó el cambio. No se confirmó.') });
      }).finally(() => { inFlight = false; updateLogout(catalog.state); });
    } catch (error) {
      clear(false);
      note.textContent = catalogError(error);
      report(callback, { status: 'rejected', message: catalogError(error) });
      showFeedback(catalogError(error));
    }
  });
  document.addEventListener('iros:stock-change', event => {
    try {
      const product = catalog.state.records.find(p => p.sku === event.detail.sku && !p.deleted);
      if (!product) throw new Error(t('Espera a que cargue tu catálogo.'));
      const op = prepareOperation({ action: 'update', product: { sku: product.sku, stock: product.stock + event.detail.delta }, message: '' }, catalog.state.records);
      const queued = catalog.enqueue(op);
      queued.ack.catch(error => { if (queued.isCurrent()) showFeedback(catalogError(error)); });
    } catch (error) { showFeedback(catalogError(error)); }
  });
  const money = cents => new Intl.NumberFormat(locale, { style: 'currency', currency: 'MXN' }).format(cents / 100);
  const describe = p => t('{0} · SKU {1} · {2} · {3} · {4} unidades', p.name, p.sku, catalogCategory(p.category), money(p.priceCents), p.stock);
  globalThis.window?.addEventListener('offline', () => {
    updateStatus(catalog.state);
    if (draft && !inFlight) { waiting = true; confirm.disabled = true; note.textContent = t('Sin conexión. Propuesta conservada en esta pestaña, sin guardar.'); }
  });
  globalThis.window?.addEventListener('online', () => {
    updateStatus(catalog.state);
    if (draft && waiting && fresh(catalog.state)) api.review(draft.proposal, { ...draft.options, resumed: true });
  });
  const api = {
    get busy() { return inFlight; },
    get pendingProposal() {
      if (!draft) return null;
      try {
        const { action, product, message } = draft.proposal;
        const checked = parseProposal(JSON.stringify({ action, product, message }));
        return { action: checked.action, product: checked.product };
      } catch { return null; }
    },
    readLocal(proposal) {
      const state = catalog.state;
      if (!state.user || !state.ready || state.error) return t('El catálogo aún no está disponible en esta pestaña.');
      const { products } = prepareOperation(proposal, state.records.filter(product => !product._pending));
      const lines = [t('{0} producto(s) encontrados en tu catálogo.', products.length), ...products.slice(0, 5).map(describe)];
      if (products.length > 5) lines.push(t('Se muestran los primeros 5 resultados.'));
      if (!fresh(state)) lines.unshift(t('Última copia del catálogo en esta pestaña.'));
      return lines.join('\n');
    },
    clear,
    review(proposal, { onResult, resumed = false, source = t('En la nube') } = {}) {
      if (inFlight) { report(onResult, { status: 'rejected', message: t('Espera a que Firestore confirme el cambio pendiente.') }); return; }
      clear(!resumed);
      draft = { proposal: structuredClone(proposal), options: { onResult, source } };
      completion = onResult || null;
      if (onResult && !resumed) {
        document.querySelector('#nano-proposal-title').textContent = t('Propuesta por voz');
        document.querySelector('#nano-proposal-fields').replaceChildren();
        document.querySelector('#nano-proposal-request').textContent = t('Solicitud de voz · revisa antes de confirmar');
        document.querySelector('#nano-source').textContent = source;
        result.hidden = false;
        document.dispatchEvent(new CustomEvent('iros:roni-proposal'));
      }
      label.textContent = t('PROPUESTA · SIN APLICAR');
      if (!fresh(catalog.state)) {
        waiting = true;
        note.textContent = catalog.state.user ? t('Propuesta conservada en esta pestaña. Espera a sincronizar el catálogo para revisarla; no se ha guardado.') : t('Inicia sesión y vuelve a enviar la instrucción. No se guardó ningún cambio.');
        dismiss.hidden = false;
        report(completion, { status: 'awaiting_connection', message: note.textContent });
        return;
      }
      try {
        if (onResult && !['create', 'update', 'delete'].includes(proposal?.action)) throw new Error(t('La voz solo puede proponer crear, editar o archivar un producto.'));
        operation = prepareOperation(proposal, catalog.state.records);
        if (operation.action === 'read') {
          label.textContent = t('CONSULTA DEL CATÁLOGO');
          note.textContent = t('{0} producto(s) encontrados en tu catálogo.', operation.products.length);
          for (const product of operation.products) {
            const line = document.createElement('p'); line.textContent = describe(product); changes.append(line);
          }
          operation = null; return;
        }
        const line = document.createElement('p');
        line.textContent = operation.action === 'create' ? t('Se creará: {0}', describe(operation.after)) :
          operation.action === 'delete' ? t('Se archivará: {0}. Dejará de aparecer en el catálogo y en Cobrar.', describe(operation.before)) :
          t('Antes: {0}. Después: {1}.', describe(operation.before), describe(operation.after));
        changes.append(line);
        confirm.textContent = operation.action === 'delete' ? t('Confirmar eliminación') : operation.action === 'create' ? t('Crear producto') : t('Guardar cambios');
        confirm.hidden = dismiss.hidden = false;
        confirm.disabled = inFlight;
        note.textContent = t('Revisa los datos y confirma para guardar. Puedes descartar la propuesta.');
        report(completion, { status: 'awaiting_confirmation', message: line.textContent + t(' Revisa y pulsa confirmar en pantalla; todavía no se guardó.') });
      } catch (error) {
        operation = draft = null; note.textContent = error.message;
        report(completion, { status: 'rejected', message: error.message }); completion = null;
      }
    },
  };
  return api;
}
