import { t } from './i18n.mjs';

export function storeName(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 80 || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error(t('Escribe un nombre de tienda de 1 a 80 caracteres, sin saltos de línea.'));
  }
  return value.trim();
}

export function profileView(document, save, feedback, prefix = '') {
  const control = id => document.getElementById(prefix + id);
  const form = control('store-name-form');
  const input = form?.querySelector('#' + prefix + 'store-name');
  const button = control('save-store-name');
  const status = control('store-name-status');
  const summary = control('store-name-summary');
  const editor = control('store-name-editor');
  const editButton = control('edit-store-name');
  const cancel = control('cancel-store-name');
  const label = control('store-name-label');
  const storeLabels = prefix ? [] : document.querySelectorAll('[data-store-name]');
  let state, owner, saved = '', notice = '', version = 0;
  let known = false, dirty = false, saving = false, editing = false;

  function render() {
    for (const storeLabel of storeLabels) {
      storeLabel.textContent = saved;
      storeLabel.hidden = !saved;
    }
    if (!input) return;
    const enabled = !!state?.user && state.profileReady && !state.profilePending && !saving;
    if (editor) {
      const open = !!state?.user && (editing || saving || (known && !saved));
      summary.hidden = !saved;
      editor.hidden = !open;
      editButton.disabled = !enabled;
      editButton.setAttribute('aria-expanded', String(open));
      cancel.hidden = !saved;
      cancel.disabled = saving;
      label.textContent = saved ? t('Nombre de la tienda') : t('Ponle nombre a tu tienda');
    }
    input.disabled = !enabled;
    button.disabled = input.disabled || !input.value.trim() || input.value.trim() === saved;
    button.classList.toggle('opacity-50', button.disabled);
    button.classList.toggle('cursor-not-allowed', button.disabled);
    button.classList.toggle('cursor-pointer', !button.disabled);
    const message = notice || (saving || state?.profilePending ? t('Guardando el nombre…') :
      !state?.user ? (editor ? '' : t('Inicia sesión para guardar el perfil de tu tienda.')) :
      state.profileError ? t('No se pudo cargar el perfil de la tienda.') :
      !state.profileReady ? t('Cargando el nombre de la tienda…') : '');
    if (status.textContent !== message) status.textContent = message;
    status.hidden = !message;
  }
  function changeEditing(open) {
    editing = open;
    dirty = false;
    notice = '';
    input.value = saved;
    input.setCustomValidity('');
    render();
    (open ? input : editButton).focus();
  }
  editButton?.addEventListener('click', () => changeEditing(!editing));
  cancel?.addEventListener('click', () => changeEditing(false));
  input?.addEventListener('input', () => {
    dirty = true;
    notice = '';
    input.setCustomValidity('');
    render();
  });
  form?.addEventListener('submit', event => {
    event.preventDefault();
    if (button.disabled) return;
    let queued;
    try { queued = save(storeName(input.value)); }
    catch (error) {
      notice = error.message;
      render();
      return;
    }
    const current = version;
    const returnFocus = editor?.contains(document.activeElement);
    saving = true;
    notice = '';
    render();
    queued.ack.then(() => {
      if (current !== version || !queued.isCurrent()) return;
      editing = dirty = false;
      input.value = saved || input.value;
      feedback(t('Nombre de la tienda guardado.'));
    }).catch(() => {
      if (current !== version || !queued.isCurrent()) return;
      notice = t('No se guardó el nombre. Revisa la conexión o vuelve a cargar si el perfil cambió en otra pestaña.');
      if (editor) editing = true;
    }).finally(() => {
      if (current !== version) return;
      saving = false;
      render();
      if (returnFocus && editor.hidden && (document.activeElement === document.body || editor.contains(document.activeElement))) {
        editButton.focus();
      }
    });
  });
  return { update(next) {
    state = next;
    if (owner !== state.user?.uid) {
      owner = state.user?.uid;
      version++;
      known = dirty = saving = editing = false;
      saved = notice = '';
      if (input) { input.value = ''; input.setCustomValidity(''); }
    }
    if (state.user && state.profileReady && !state.profilePending) {
      known = true;
      saved = state.profile?.name || '';
      if (input && !dirty) input.value = saved;
    }
    render();
  } };
}
