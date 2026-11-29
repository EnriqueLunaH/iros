import { locale, t } from './i18n.mjs';
import { paymentMoney, paymentRequest } from './payment-client.js';

const themes = {
  day: /\b(dia|claro|day|light)\b/,
  night: /\b(noche|oscuro|night|dark)\b/,
  device: /\b(sistema|dispositivo|system|device)\b/,
};
const salesPeriods = {
  latest: /\b(ultima venta|venta mas reciente|last sale|latest sale)\b/,
  yesterday: /\b(ayer|yesterday)\b/,
  today: /\b(hoy|today)\b/,
  week: /\b(esta semana|this week)\b/,
  month: /\b(este mes|this month)\b/,
  last7: /\b(ultimos (7|siete) dias|ultima semana|last (7|seven) days)\b/,
  last30: /\b(ultimos (30|treinta) dias|last (30|thirty) days)\b/,
};
const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const salesWords = /\b(ventas?|vendi|vendio|vendimos|vendiste|vendido|vendieron|cobre|cobramos|cobros|ingresos|facture|sales?|sell|sold|revenue)\b/;
const salesCache = new Map();
let salesOwner;

export function setBusinessOwner(uid) {
  if (uid === salesOwner) return;
  salesOwner = uid;
  salesCache.clear();
}

export function rememberBusinessSales(period, sales) {
  if (salesOwner && Object.hasOwn(salesPeriods, period) && Number.isSafeInteger(sales.count) && Number.isSafeInteger(sales.totalCents)) {
    salesCache.set(period, { sales, savedAt: Date.now() });
  }
}

export function businessIntent(text, previousText = '') {
  const phrase = normalize(text);
  if (/\bpaypal\b/.test(phrase) && /\b(vincul\w*|conect\w*|configur\w*|habilit\w*|activate|link|setup|set up|recibir pagos|accept payments)\b/.test(phrase)) {
    return { kind: 'paypal-help' };
  }
  const name = text.trim().match(/^(?:(?:roni|por favor|please)[, ]+)*(?:(?:cambia|asigna|pon(?:le)?|establece|actualiza)\s+(?:el\s+)?nombre\s+(?:de|a)\s+(?:mi|la)\s+tienda|(?:mi|la)\s+tienda\s+(?:se\s+)?llam(?:a|ará)|(?:llama|renombra)\s+(?:a\s+)?mi\s+tienda|(?:rename|call|name)\s+my\s+(?:store|shop)|(?:change|set|update)\s+(?:my\s+)?(?:store|shop)\s+name)(?:\s+(?:a|por|como|to|as))?\s*:?\s+(.+)$/iu);
  if (name) return { kind: 'store-name', name: name[1].trim().replace(/^["“«']|["”»']$/gu, '') };
  if (/\b(nombre (?:de|a) (?:mi|la) tienda|(?:store|shop) name)\b/.test(phrase)
    && /\b(cambia|cambiar|poner|pon|asigna|asignar|set|change|rename)\b/.test(phrase)) return { kind: 'store-name-help' };
  const themeCommand = /^(?:(?:por favor|please|roni) )*(?:cambia(?:me)?|activa|pon(?:me|lo)?|usa|ajusta|change|switch|set|use)\b/;
  const themeShortcut = /^(?:tema|modo|theme|mode) (?:(?:de|del) )?(?:dia|claro|noche|oscuro|sistema|dispositivo|day|light|night|dark|system|device)$/;
  if (!/\b(producto|precio|stock|existencias|sku|product|price|inventory)\b/.test(phrase)
        && /\b(tema|modo|apariencia|theme|mode|appearance)\b/.test(phrase)
        && (themeCommand.test(phrase) || themeShortcut.test(phrase))) {
    const matches = Object.keys(themes).filter(theme => themes[theme].test(phrase));
    return matches.length === 1 && !/\b(no|not)\b/.test(phrase) ? { kind: 'theme', theme: matches[0] } : { kind: 'theme-help' };
  }
  if (/^(?:crea|agrega|registra|edita|cambia|modifica|archiva|elimina|create|add|update|delete)\b/.test(phrase)
        || /^(?:consulta|busca|muestra|lookup|find|show) (?:(?:el|un|the) )?(?:producto|product|sku)\b/.test(phrase)) return null;
  if (!salesWords.test(phrase) && !(/^(y|and)\b/.test(phrase) && salesWords.test(normalize(previousText)))) return null;
  const periods = Object.keys(salesPeriods).filter(period => salesPeriods[period].test(phrase));
  if (periods.length === 1) return { kind: 'sales', period: periods[0] };
  if (periods.length > 1 || /\b(pasado|pasada|anteayer|lunes|martes|miercoles|jueves|viernes|sabado|domingo|\d+|ago|last month|last week)\b/.test(phrase)) {
    return { kind: 'sales-help' };
  }
  return { kind: 'sales', period: 'today' };
}

export function changeBusinessTheme(theme) {
  return Object.hasOwn(themes, theme) && window.irosTheme?.set?.(theme) === true;
}

export async function saveBusinessName(name, { online, saveStoreName }) {
  if (!online()) return { status: 'unavailable', message: t('Conéctate para guardar el nombre de tu tienda en Firestore.') };
  if (!saveStoreName) return { status: 'unavailable', message: t('Espera a que cargue el perfil de tu tienda.') };
  try {
    const saved = await saveStoreName(name);
    return { status: 'confirmed', message: t('El nombre de tu tienda quedó guardado como {0}.', saved) };
  } catch (error) { return { status: 'error', message: error.message }; }
}

export async function runBusinessIntent(action, { saveStoreName, online = () => navigator.onLine !== false &&
  document.documentElement.dataset.internetState !== 'offline' } = {}) {
  if (action.kind === 'paypal-help') return t('Para vincular PayPal, abre Business → Ajustes → Cobros y pulsa Vincular PayPal Business. En PayPal inicia sesión con tu cuenta Business de Sandbox. Si no tienes una, créala en PayPal Developer → Testing Tools → Sandbox Accounts. Autoriza a IROS y vuelve a Ajustes para verificar el vínculo. IROS usa las credenciales de su propia app REST. Mantén tu Client Secret y tu contraseña fuera del chat. Así podrás hacer cobros de prueba.');
  if (action.kind === 'store-name-help') return t('¿Qué nombre quieres ponerle a tu tienda?');
  if (action.kind === 'store-name') return (await saveBusinessName(action.name, { online, saveStoreName })).message;
  if (action.kind === 'theme-help') return t('Puedes elegir Día, Noche o Sistema.');
  if (action.kind === 'sales-help') return t('Puedo consultar hoy, ayer, esta semana, este mes, los últimos 7 o 30 días, o la última venta.');
  if (action.kind === 'theme') {
    if (!changeBusinessTheme(action.theme)) return t('No pude cambiar el tema en este dispositivo.');
    const labels = { day: t('Día'), night: t('Noche'), device: t('Sistema') };
    return t('El tema ahora es {0}.', labels[action.theme]);
  }
  if (action.kind !== 'sales' || !Object.hasOwn(salesPeriods, action.period)) return t('Esa acción no está disponible.');
  if (!online()) {
    const cached = salesCache.get(action.period);
    if (!cached) return t('Conéctate para consultar las ventas confirmadas de tu cuenta.');
    const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City' }).format(cached.savedAt);
    return t('Copia de la consulta del {0}, sin actualizar: {1}', date, describeSales(action.period, cached.sales));
  }
  const owner = salesOwner;
  let sales;
  try {
    sales = await paymentRequest('/sales-insights?period=' + encodeURIComponent(action.period), undefined, AbortSignal.timeout(8000));
  } catch {
    return t('No pude consultar tus ventas confirmadas. Comprueba la conexión e inténtalo nuevamente.');
  }
  if (owner !== salesOwner) return t('La cuenta cambió.');
  rememberBusinessSales(action.period, sales);
  return describeSales(action.period, sales);
}

function describeSales(period, sales) {
  const money = cents => `${paymentMoney(cents)} MXN`;
  if (period === 'latest') {
    if (!sales.latest) return t('Todavía no tienes ventas confirmadas en PayPal Sandbox.');
    const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: sales.timezone }).format(new Date(sales.latest.paidAt));
    const summary = t('Tu última venta de prueba fue por {0} el {1} (hora de Ciudad de México).', money(sales.latest.totalCents), date);
    const items = sales.latest.items.map(({ name, quantity }) => `${quantity} × ${name}`).join(', ');
    return items ? `${summary} ${items}.` : summary;
  }
  const labels = {
    today: t('Hoy'), yesterday: t('Ayer'), week: t('Esta semana'), month: t('Este mes'),
    last7: t('Últimos 7 días'), last30: t('Últimos 30 días'),
  };
  const pattern = sales.count === 1 ? '{0} · {1} MXN en una venta de prueba confirmada.' : '{0} · {1} MXN en {2} ventas de prueba confirmadas.';
  return t(pattern, labels[period], paymentMoney(sales.totalCents), sales.count);
}
