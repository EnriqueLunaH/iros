import { t } from './i18n.mjs';
const messages = {
  'auth/operation-not-allowed': t('Habilita el proveedor Google en Firebase Authentication.'),
  'auth/unauthorized-domain': t('Añade este dominio a los dominios autorizados de Firebase Authentication.'),
  'auth/popup-blocked': t('Permite la ventana de inicio de sesión del navegador y vuelve a intentarlo.'),
  'auth/popup-closed-by-user': t('La ventana de Google se cerró antes de completar el inicio de sesión. Vuelve a intentarlo.'),
  'auth/cancelled-popup-request': t('Inicio de sesión cancelado.'),
  'auth/network-request-failed': t('No se pudo conectar con Firebase. Revisa tu conexión a internet y vuelve a intentarlo.'),
};

export function googleSignInError(error) {
  return Object.hasOwn(messages, error?.code) ? messages[error.code] : undefined;
}
