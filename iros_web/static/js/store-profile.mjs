import { t } from './i18n.mjs';
import { updateSidebarSession } from './sidebar-session.mjs';

export function storeName(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 80 || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error(t('Escribe un nombre de tienda de 1 a 80 caracteres, sin saltos de línea.'));
  }
  return value.trim();
}

export function profileView(document, save, feedback) {
  const input = document.querySelector('#store-name-form') ? document.querySelector('#store-name') : null;
  const button = document.querySelector('#save-store-name');
  const status = document.querySelector('#store-name-status');
  let state, owner, saved = '', dirty = false, saving = false, version = 0;
  function controls() {
    if (!input) return;
    input.disabled = !state?.user || !state.profileReady || saving || !!state.profilePending;
    button.disabled = input.disabled || !input.value.trim() || input.value.trim() === saved;
    button.classList.toggle('opacity-50', button.disabled);
    button.classList.toggle('cursor-not-allowed', button.disabled);
    button.classList.toggle('cursor-pointer', !button.disabled);
  }
  input?.addEventListener('input', () => { dirty = true; input.setCustomValidity(''); controls(); });
  document.querySelector('#store-name-form')?.addEventListener('submit', event => {
    event.preventDefault();
    if (input.disabled || saving) return;
    let queued;
    try { queued = save(storeName(input.value)); }
    catch (error) { status.textContent = error.message; input.setCustomValidity(error.message); input.reportValidity?.(); return; }
    const current = version;
    saving = true; status.textContent = t('Guardando el nombre… Pendiente de confirmar en Firestore.'); controls();
    queued.ack.then(() => {
      if (current !== version || !queued.isCurrent()) return;
      dirty = false; status.textContent = t('Nombre de la tienda guardado.'); feedback(t('Nombre de la tienda guardado.'));
    }).catch(() => {
      if (current !== version || !queued.isCurrent()) return;
      status.textContent = t('No se guardó el nombre. Revisa la conexión o vuelve a cargar si el perfil cambió en otra pestaña.');
      feedback(status.textContent);
    }).finally(() => { if (current === version) { saving = false; controls(); } });
  });
  return { update(next) {
    state = next;
    if (owner !== state.user?.uid) {
      owner = state.user?.uid; version++; dirty = false; saving = false; saved = '';
      if (input) { input.value = ''; input.setCustomValidity(''); }
    }
    // Never present a pending local write as an already persisted identity.
    if (!state.profilePending) {
      const name = state.user && state.profileReady ? state.profile?.name || '' : '';
      if (name !== saved || !dirty) { if (input && !dirty) input.value = name; saved = name; }
      document.body.dataset.configuredStoreName = name;
      const avatar = document.querySelector('.avatar');
      if (avatar) avatar.textContent = name.split(/\s+/).filter(Boolean).slice(0,2).map(word => word[0]).join('').toUpperCase();
    }
    updateSidebarSession(document, !!state.user);
    if (status && !saving) status.textContent = !state.user ? t('Inicia sesión para guardar el perfil de tu tienda.') :
      state.profileError ? t('No se pudo cargar el perfil de la tienda.') : !state.profileReady ? t('Cargando el perfil…') :
      state.profilePending ? t('Nombre pendiente de confirmar en Firestore.') : saved ? t('Perfil sincronizado con Firestore.') : t('Tu tienda aún no tiene nombre. Añádelo para guardar su perfil.');
    controls();
  } };
}
