import { createCatalog, catalogError } from './catalog-client.js';
import { prepareOperation } from './catalog-domain.mjs';
import { updateSidebarSession } from './sidebar-session.mjs';
import { profileView } from './store-profile.mjs';
import { initProductEditor } from './product-editor.mjs';

export function initCatalog({ showFeedback }) {
  const login = document.querySelector('#catalog-login');
  const logout = document.querySelector('#catalog-logout');
  const status = document.querySelector('#catalog-account-status');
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
  const profile = profileView(document, value => catalog.saveProfile(value), showFeedback);
  const report = (callback, result) => { try { callback?.(result); } catch { /* Voice may have disconnected; catalog results still stand. */ } };
  const catalog = createCatalog({
    onError: error => showFeedback(catalogError(error)),
    onChange(state) {
      editor?.update(state);
      if (accountId !== state.user?.uid) {
        clear();
        document.body.dataset.configuredStoreName = '';
        const name = document.querySelector('#store-name'); if (name) name.value = '';
      }
      accountId = state.user?.uid;
      profile.update(state);
      updateSidebarSession(document, !!state.user);
      document.dispatchEvent(new CustomEvent('iros:auth', { detail: { uid: state.user?.uid || null } }));
      updateLogout(state);
      status.textContent = !state.user ? 'Inicia sesión con Google para abrir tu catálogo. Los productos pertenecen a tu cuenta.' :
        state.error ? 'No se pudo abrir el catálogo. Revisa la configuración de Firestore.' :
        !state.ready ? 'Cargando tu catálogo…' : state.pending ? 'Cambios pendientes de confirmar en la nube.' :
        state.fromCache ? 'Mostrando la copia en memoria. Sin confirmación reciente de la nube.' : 'Catálogo sincronizado con Firestore.';
      confirm.disabled = !fresh(state) || inFlight;
      const products = state.records.filter(p => !p.deleted).map(p => ({ ...p, price: p.priceCents / 100 }));
      document.querySelector('#business-products').textContent = JSON.stringify(products);
      document.querySelector('#business-products').dataset.ready = String(state.ready);
      document.dispatchEvent(new CustomEvent('iros:catalog', { detail: { products, ready: state.ready, pending: state.pending } }));
      if (draft && !inFlight && !fresh(state)) {
        waiting = true;
        note.textContent = 'Propuesta conservada en esta pestaña. Al volver la conexión se revisará con el catálogo actual; deberás confirmar para guardar.';
      }
      if (draft && waiting && fresh(state)) {
        const held = draft; waiting = false;
        queueMicrotask(() => { if (draft === held && fresh(catalog.state)) api.review(held.proposal, { ...held.options, resumed: true }); });
      }
    },
  });
  editor = initProductEditor({ document, catalog, showFeedback, errorText: catalogError });
  login.addEventListener('click', () => { void catalog.login().catch(error => showFeedback(catalogError(error))); });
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
    if (notify) report(callback, { status: 'discarded', message: 'Propuesta descartada o reemplazada. No se guardó.' });
  }
  dismiss.addEventListener('click', () => {
    clear(); label.textContent = 'PROPUESTA DESCARTADA'; note.textContent = 'No se aplicó ningún cambio.';
  });
  confirm.addEventListener('click', () => {
    if (!operation || inFlight) return;
    if (!fresh(catalog.state)) { waiting = true; confirm.disabled = true; note.textContent = 'Espera a recuperar conexión y sincronizar el catálogo. La propuesta sigue sin aplicar.'; return; }
    const approved = operation;
    const callback = completion;
    try {
      const queued = catalog.enqueue(operation);
      inFlight = true;
      clear(false);
      updateLogout(catalog.state);
      label.textContent = 'CAMBIO ENVIADO · PENDIENTE';
      note.textContent = 'El cambio se verá en el catálogo mientras Firebase confirma. Si no hay internet, quedará pendiente en esta pestaña.';
      queued.ack.then(() => {
        if (!queued.isCurrent()) return;
        label.textContent = 'CAMBIO CONFIRMADO'; note.textContent = 'Firestore confirmó el cambio.';
        showFeedback('Cambio guardado en tu catálogo.');
        report(callback, { status: 'confirmed', action: approved.action, product: {
          name: approved.after.name, sku: approved.after.sku, price: approved.after.priceCents / 100,
          stock: approved.after.stock, archived: approved.after.deleted,
        }, message: 'Firestore confirmó el cambio aprobado en pantalla.' });
      }).catch(error => {
        if (!queued.isCurrent()) return;
        label.textContent = 'CAMBIO RECHAZADO';
        note.textContent = 'No se confirmó el cambio. El catálogo vuelve al estado autorizado; genera una nueva propuesta.';
        showFeedback(catalogError(error));
        report(callback, { status: 'rejected', message: 'Firestore rechazó el cambio. No se confirmó.' });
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
      if (!product) throw new Error('Espera a que cargue tu catálogo.');
      const op = prepareOperation({ action: 'update', product: { sku: product.sku, stock: product.stock + event.detail.delta }, message: '' }, catalog.state.records);
      const queued = catalog.enqueue(op);
      queued.ack.catch(error => { if (queued.isCurrent()) showFeedback(catalogError(error)); });
    } catch (error) { showFeedback(catalogError(error)); }
  });
  const money = cents => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(cents / 100);
  const describe = p => `${p.name} · SKU ${p.sku} · ${p.category} · ${money(p.priceCents)} · ${p.stock} unidades`;
  globalThis.window?.addEventListener('offline', () => {
    if (draft && !inFlight) { waiting = true; confirm.disabled = true; note.textContent = 'Sin conexión. Propuesta conservada en esta pestaña, sin guardar.'; }
  });
  globalThis.window?.addEventListener('online', () => {
    if (draft && waiting && fresh(catalog.state)) api.review(draft.proposal, { ...draft.options, resumed: true });
  });
  const api = {
    get busy() { return inFlight; },
    clear,
    cancelVoice() { if (completion) clear(); },
    review(proposal, { onResult, resumed = false } = {}) {
      if (inFlight) { report(onResult, { status: 'rejected', message: 'Espera a que Firestore confirme el cambio pendiente.' }); return; }
      clear(!resumed);
      draft = { proposal: structuredClone(proposal), options: { onResult } };
      completion = onResult || null;
      if (onResult) {
        document.querySelector('#roni-nano').open = true;
        document.querySelector('#nano-result').hidden = false;
        document.querySelector('#nano-proposal-title').textContent = 'Propuesta por voz';
        document.querySelector('#nano-proposal-fields').replaceChildren();
        document.querySelector('#nano-proposal-request').textContent = 'Solicitud de voz · revisa antes de confirmar';
      }
      label.textContent = 'PROPUESTA · SIN APLICAR';
      if (!fresh(catalog.state)) {
        waiting = true;
        note.textContent = catalog.state.user ? 'Propuesta conservada en esta pestaña. Espera a sincronizar el catálogo para revisarla; no se ha guardado.' : 'Inicia sesión y vuelve a enviar la instrucción. No se guardó ningún cambio.';
        dismiss.hidden = false;
        report(completion, { status: 'awaiting_connection', message: note.textContent });
        return;
      }
      try {
        if (onResult && !['create', 'update', 'delete'].includes(proposal?.action)) throw new Error('La voz solo puede proponer crear, editar o archivar un producto.');
        operation = prepareOperation(proposal, catalog.state.records);
        if (operation.action === 'read') {
          label.textContent = 'CONSULTA DEL CATÁLOGO';
          note.textContent = `${operation.products.length} producto(s) encontrados en tu catálogo.`;
          for (const product of operation.products) {
            const line = document.createElement('p'); line.textContent = describe(product); changes.append(line);
          }
          operation = null; return;
        }
        const line = document.createElement('p');
        line.textContent = operation.action === 'create' ? `Se creará: ${describe(operation.after)}` :
          operation.action === 'delete' ? `Se archivará: ${describe(operation.before)}. Dejará de aparecer en el catálogo y en Cobrar.` :
          `Antes: ${describe(operation.before)}. Después: ${describe(operation.after)}.`;
        changes.append(line);
        confirm.textContent = operation.action === 'delete' ? 'Confirmar eliminación' : operation.action === 'create' ? 'Crear producto' : 'Guardar cambios';
        confirm.hidden = dismiss.hidden = false;
        confirm.disabled = inFlight;
        note.textContent = 'Revisa los datos y confirma para guardar. Puedes descartar la propuesta.';
        report(completion, { status: 'awaiting_confirmation', message: line.textContent + ' Revisa y pulsa confirmar en pantalla; todavía no se guardó.' });
        if (onResult) confirm.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      } catch (error) {
        operation = null; note.textContent = error.message;
        report(completion, { status: 'rejected', message: error.message }); completion = null;
      }
    },
  };
  return api;
}
