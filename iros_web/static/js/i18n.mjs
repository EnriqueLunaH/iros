const document = globalThis.document;
export const language = document?.documentElement.lang === 'en' ? 'en' : 'es';
export const locale = language === 'en' ? 'en-US' : 'es-MX';
const catalog = document?.getElementById('iros-translations');
const messages = catalog ? JSON.parse(catalog.textContent) : {};

export function t(message, ...values) {
  const translation = Object.hasOwn(messages, message) ? messages[message] : message;
  return values.length ? translation.replace(/\{(\d+)\}/g, (placeholder, index) => values[index] ?? placeholder) : translation;
}
