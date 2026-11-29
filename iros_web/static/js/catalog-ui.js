import { t, locale } from './i18n.mjs';
import { createCatalog, catalogError } from './catalog-client.js';
import { catalogCategory, prepareOperation } from './catalog-domain.mjs';
import { updateSidebarSession } from './sidebar-session.mjs';
import { profileView, storeName } from './store-profile.mjs';
import { initProductEditor } from './product-editor.mjs';
import { parseProposal } from './product-proposal.mjs';

export function initCatalog({ showFeedback, onProposalStatus = () => {} }) {
  const logout = document.querySelector('#catalog-logout');
  const status = document.querySelector('#catalog-account-status');
  const result = document.querySelector('#nano-result');
  const confirm = document.querySelector('#nano-apply');
  const dismiss = document.querySelector('#nano-dismiss');
  const changes = document.querySelector('#nano-changes');
  const note = document.querySelector('#nano-proposal-note');
  const title = document.querySelector('#nano-proposal-title');
  const target = document.querySelector('#nano-proposal-product');
  const proposalSource = document.querySelector('#nano-source');
  let operation = null;
  let accountId = null;
  let inFlight = false;
  let signingOut = false;
  let completion = null;
  let draft = null, waiting = false;
  let editor;
  const online = () => globalThis.navigator?.onLine !== false && document.documentElement.dataset.internetState !== 'offline';
  const available = state => state.user && state.ready && !state.error;
  const fresh = state => available(state) && !state.fromCache && online();
  const busy = state => inFlight && fresh(state);
  function updateStatus(state) {
    if (!status) return;
    const message = state.error ? t('No se pudo abrir el catálogo. Revisa la configuración de Firestore.') :
      state.pending ? t('Cambios pendientes de confirmar en la nube.') :
      !online() && state.ready ? t('Sin conexión. Puedes confirmar cambios con Nano y se sincronizarán al volver internet.') :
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
    onSync: detail => document.dispatchEvent(new CustomEvent('iros:catalog-sync', { detail })),
    onChange(state) {
      editor?.update(state);
      if (accountId !== state.user?.uid) { inFlight = false; clear(); }
      accountId = state.user?.uid;
      profile.update(state);
      settingsProfile.update(state);
      updateSidebarSession(document, state.user);
      document.dispatchEvent(new CustomEvent('iros:auth', { detail: { uid: state.user?.uid || null } }));
      updateLogout(state);
      updateStatus(state);
      confirm.disabled = !operation || !available(state) || !!busy(state);
      const products = state.records.filter(p => !p.deleted).map(p => ({ ...p, price: p.priceCents / 100 }));
      document.querySelector('#business-products').textContent = JSON.stringify(products);
      document.querySelector('#business-products').dataset.ready = String(state.ready);
      document.dispatchEvent(new CustomEvent('iros:catalog', {
        detail: { products, ready: state.ready, pending: state.pending, fromCache: state.fromCache, error: state.error },
      }));
      if (draft && waiting && available(state)) {
        const held = draft; waiting = false;
        queueMicrotask(() => { if (draft === held) api.review(held.proposal, { ...held.options, resumed: true }); });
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
    const hadFocus = result.contains(document.activeElement);
    result.hidden = true;
    proposalSource.textContent = '';
    target.textContent = '';
    note.textContent = '';
    changes.replaceChildren();
    if (hadFocus) document.querySelector('#roni-chat-title')?.focus({ preventScroll: true });
    if (notify) report(callback, { status: 'discarded', message: t('Propuesta descartada o reemplazada. No se guardó.') });
  }
  dismiss.addEventListener('click', () => {
    if (!draft) return;
    const { onStatus } = draft.options;
    clear();
    onStatus(t('Descartaste la propuesta. No se guardó ningún cambio.'));
  });
  confirm.addEventListener('click', () => {
    if (!operation || !available(catalog.state) || busy(catalog.state)) return;
    const offline = !fresh(catalog.state);
    const approved = operation;
    const callback = completion;
    const { onStatus } = draft.options;
    try {
      const queued = catalog.enqueue(operation, { allowPending: offline || catalog.state.pending, offline });
      if (!offline) inFlight = true;
      clear(false);
      updateLogout(catalog.state);
      onStatus(offline ? t('Cambio aplicado en esta pestaña. Se sincronizará cuando vuelva la conexión.') :
        t('Cambio enviado. Esperando confirmación de Firestore…'));
      queued.ack.then(() => {
        if (!queued.isCurrent()) return;
        onStatus(t('Cambio guardado en tu catálogo.'));
        report(callback, { status: 'confirmed', action: approved.action, product: {
          name: approved.after.name, sku: approved.after.sku, price: approved.after.priceCents / 100,
          stock: approved.after.stock, archived: approved.after.deleted,
        }, message: t('Firestore confirmó el cambio aprobado en pantalla.') });
      }).catch(error => {
        if (!queued.isCurrent()) return;
        onStatus(t('No se guardó el cambio. {0}', catalogError(error)));
        report(callback, { status: 'rejected', message: t('Firestore rechazó el cambio. No se confirmó.') });
      }).finally(() => {
        if (!queued.isCurrent()) return;
        if (!offline) inFlight = false;
        updateConnection();
        updateLogout(catalog.state);
      });
    } catch (error) {
      clear(false);
      report(callback, { status: 'rejected', message: catalogError(error) });
      onStatus(t('No se guardó el cambio. {0}', catalogError(error)));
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
  const quantity = stock => new Intl.NumberFormat(locale).format(stock);
  const describe = p => t('{0} · SKU {1} · {2} · {3} · {4} unidades', p.name, p.sku, catalogCategory(p.category), money(p.priceCents), p.stock);

  function field(label, value, previous) {
    const row = document.createElement('div');
    const term = document.createElement('dt');
    term.textContent = label;
    const detail = document.createElement('dd');
    const current = document.createElement('strong');
    if (previous !== undefined) {
      const before = document.createElement('span');
      before.className = 'text-muted';
      const previousLabel = document.createElement('span');
      previousLabel.className = 'sr-only';
      previousLabel.textContent = `${t('Anterior')} `;
      before.append(previousLabel, previous);
      const arrow = document.createElement('span');
      arrow.textContent = ' → ';
      arrow.setAttribute('aria-hidden', 'true');
      const nextLabel = document.createElement('span');
      nextLabel.className = 'sr-only';
      nextLabel.textContent = `${t('Nuevo valor')} `;
      current.append(nextLabel);
      detail.append(before, arrow);
    }
    current.append(value);
    detail.append(current);
    row.append(term, detail);
    changes.append(row);
  }

  function showProposal(proposal, source, resumed) {
    const { action, product } = proposal;
    const { before, after } = operation || {};
    title.textContent = action === 'create' ? t('Crear producto') : action === 'delete' ? t('Archivar producto') : t('Editar producto');
    proposalSource.textContent = source;
    const name = before?.name || after?.name || product.name;
    const sku = before?.sku || after?.sku || product.sku;
    target.textContent = [name, sku && `SKU ${sku}`].filter(Boolean).join(' · ');
    if (action === 'update' && after) {
      for (const [key, text, format] of [
        ['name', t('Nombre'), String], ['category', t('Categoría'), catalogCategory],
        ['priceCents', t('Precio'), money], ['stock', t('Existencias'), quantity],
      ]) {
        if (before[key] !== after[key]) field(text, format(after[key]), format(before[key]));
      }
      if (!changes.childElementCount) note.textContent = t('Los datos coinciden con los valores actuales.');
    } else if (action !== 'delete') {
      const values = after || { ...product, priceCents: product.price === undefined ? undefined : Math.round(product.price * 100) };
      if (product.newName !== undefined) field(t('Nuevo nombre'), product.newName);
      if (values.category !== undefined) field(t('Categoría'), catalogCategory(values.category));
      if (values.priceCents !== undefined) field(t('Precio'), money(values.priceCents));
      if (values.stock !== undefined) field(t('Existencias'), quantity(values.stock));
    }
    result.hidden = false;
    if (!resumed) document.dispatchEvent(new CustomEvent('iros:roni-proposal'));
  }
  function updateConnection() {
    updateStatus(catalog.state);
    confirm.disabled = !operation || !available(catalog.state) || !!busy(catalog.state);
  }
  globalThis.window?.addEventListener('offline', updateConnection);
  globalThis.window?.addEventListener('online', updateConnection);
  document.addEventListener('iros:network', updateConnection);
  const api = {
    get busy() { return !!busy(catalog.state); },
    get pendingProposal() {
      if (!draft) return null;
      try {
        const { action, product, message } = draft.proposal;
        const checked = parseProposal(JSON.stringify({ action, product, message }));
        return { action: checked.action, product: checked.product };
      } catch { return null; }
    },
    async saveStoreName(value) {
      const name = storeName(value);
      if (catalog.state.profileReady && catalog.state.profile?.name === name) return name;
      const queued = saveProfile(name);
      try { await queued.ack; }
      catch (error) { throw new Error(catalogError(error)); }
      if (!queued.isCurrent()) throw new Error(t('La cuenta cambió.'));
      return name;
    },
    readLocal(proposal) {
      const state = catalog.state;
      if (!state.user || !state.ready || state.error) return { text: t('El catálogo aún no está disponible en esta pestaña.') };
      const { products } = prepareOperation(proposal, state.records);
      const entries = products.slice(0, proposal.product.limit ?? 5).map(({ name, sku, category, priceCents, stock }) => ({
        name, sku, category: catalogCategory(category), priceCents, stock,
      }));
      const text = products.length === 0 ? t('No encontré productos que coincidan con tu búsqueda.') :
        products.length === 1 ? t('Encontré un producto en tu catálogo.') :
        products.length > entries.length ? t('Encontré {0} productos. Muestro los primeros {1}.', products.length, entries.length) :
        t('Encontré {0} productos en tu catálogo.', products.length);
      return { text, catalog: { products: entries, cached: !fresh(state) || state.pending } };
    },
    review(proposal, { onResult, onStatus = onProposalStatus, resumed = false, source = t('En la nube') } = {}) {
      const reply = (status, message, relayMessage = message) => {
        report(onResult, { status, message: relayMessage });
        return { status, message };
      };
      if (busy(catalog.state)) return reply('rejected', t('Espera a que Firestore confirme el cambio pendiente.'));
      if (!resumed) clear();
      try {
        if (!['create', 'update', 'delete'].includes(proposal?.action)) throw new Error(t('La solicitud debe indicar si quieres crear, editar o archivar un producto.'));
        if (!catalog.state.user) throw new Error(t('Inicia sesión y vuelve a enviar la instrucción. No se guardó ningún cambio.'));
        draft = { proposal: structuredClone(proposal), options: { onResult, onStatus, source } };
        completion = onResult || null;
        confirm.textContent = proposal.action === 'delete' ? t('Archivar producto') : proposal.action === 'create' ? t('Crear producto') : t('Guardar cambios');
        if (!available(catalog.state)) {
          waiting = true;
          confirm.disabled = true;
          note.textContent = t('Espera a que el catálogo se sincronice para confirmar.');
          showProposal(proposal, source, resumed);
          return reply('awaiting_connection', t('Conservé la propuesta en esta pestaña. Podrás revisarla cuando se sincronice el catálogo.'));
        }
        operation = prepareOperation(proposal, catalog.state.records);
        waiting = false;
        const summary = operation.action === 'create' ? t('Se creará: {0}', describe(operation.after)) :
          operation.action === 'delete' ? t('Se archivará: {0}. Dejará de aparecer en el catálogo y en Cobrar.', describe(operation.before)) :
          t('Antes: {0}. Después: {1}.', describe(operation.before), describe(operation.after));
        confirm.disabled = false;
        changes.replaceChildren();
        note.textContent = operation.action === 'delete' ? t('Dejará de aparecer en el catálogo y en Cobrar.') : '';
        showProposal(proposal, source, resumed);
        const instruction = fresh(catalog.state) ? t('Preparé el cambio. Revísalo y confirma para guardarlo.') :
          t('Revisa y confirma el cambio local. Se sincronizará cuando vuelva la conexión.');
        return reply('awaiting_confirmation', instruction,
          summary + t(' Revisa y pulsa confirmar en pantalla; todavía no se guardó.'));
      } catch (error) {
        clear(false);
        if (resumed) onStatus(error.message);
        return reply('rejected', error.message);
      }
    },
  };
  return api;
}
