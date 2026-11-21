import { t } from './i18n.mjs';

let previous = Promise.resolve();

export function syncBusinessSession(auth, user) {
  // Keep token refresh and sign-out in order if both happen on the same page.
  const sync = previous.catch(() => {}).then(async () => {
    if (auth.currentUser !== user) return false;
    const token = user ? await user.getIdToken() : null;
    if (auth.currentUser !== user) return false;
    const response = await fetch('/business/session', {
      method: user ? 'POST' : 'DELETE',
      headers: user ? { Authorization: `Bearer ${token}` } : {},
      cache: 'no-store',
    });
    if (!response.ok) {
      const error = new Error(t('No se pudo actualizar la sesión de Business. Vuelve a intentarlo.'));
      error.status = response.status;
      throw error;
    }
    return auth.currentUser === user;
  });
  previous = sync;
  return sync;
}
