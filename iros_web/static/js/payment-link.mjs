import { t } from './i18n.mjs';
export function paymentLink(value, origin) {
  const url = new URL(value, origin);
  if (url.origin !== origin || !/^\/pay\/[A-Za-z0-9_-]{32}$/.test(url.pathname)) {
    throw new Error(t('Escanea un QR de pago de esta aplicación IROS.'));
  }
  return url.pathname;
}
