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
  week: /\b(esta semana|semana actual|de la semana|semanales|this week)\b/,
  month: /\b(este mes|mes actual|del mes|mensuales|this month)\b/,
  year: /\b(este ano|ano actual|del ano|anuales|this year|year to date|ytd)\b/,
  last7: /\b(ultimos (7|siete) dias|ultima semana|last (7|seven) days)\b/,
  last30: /\b(ultimos (30|treinta) dias|last (30|thirty) days)\b/,
};
const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const salesWords = /\b(ventas?|vendi|vendio|vendimos|vendiste|vendido|vendieron|cobre|cobramos|cobros|ingresos|facture|sales?|sell|sold|revenue)\b/;
const analysisWords = /\b(analytics|analisis|analitic[ao]s?|pronostic\w*|proyecta|estacionalidad|productos? estrella|mas vendidos?|menos vendidos?|mas se venden?|menos se venden?|mas (?:ingresos|aporta|rotacion)|rentabilidad|abc xyz|ticket promedio|valor (?:del|por) ticket|venta cruzada|se venden? juntos?|productos juntos|combos?|recomiend\w*|recomendaciones|estrategias?|forecast|best sell\w*|worst sell\w*|average order|basket analysis|bundles?|business health|salud del negocio|crecer (?:mi|el) negocio|mejorar (?:mis|las) ventas)\b/;
const salesOverview = /\b(que (?:me )?(?:puedes )?(?:decir|contar|ves|dices|cuentas|opinas|notas)|como (?:van|andan|vamos|nos fue|me fue)|what (?:can you tell me|do you see|stands out)|how (?:are|did) (?:my|our) sales)\b/;
const visualRequest = /\b(abre|abrir|llevame|muestrame|muestra|mostrar|ensename|quiero ver|open|show|take me to)\b/;
const followUpQuestion = /^(?:(?:y|and) |entonces |so )?(?:por que|como (?:lo|las) (?:mejoro|mejoramos)|que (?:puedo hacer|me sugieres|sugieres|harias|significa)|cual (?:vendi|fue|dio)|why|what (?:would you do|should i do|does that mean)|how can i improve)\b/;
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

export function businessIntent(text, previousText = '', contextPeriod) {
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
  if (/^(?:crea|agrega|registra|edita|cambia|modifica|archiva|elimina|create|add|update|delete)\b/.test(phrase)) return null;
  const analysis = analysisWords.test(phrase);
  if (!analysis && /^(?:consulta|busca|muestra|lookup|find|show) (?:(?:el|un|the) )?(?:producto|product|sku)\b/.test(phrase)) return null;
  const sales = salesWords.test(phrase);
  const periods = Object.keys(salesPeriods).filter(period => salesPeriods[period].test(phrase));
  const previous = normalize(previousText);
  const followUp = (contextPeriod || salesWords.test(previous) || analysisWords.test(previous)) &&
    (followUpQuestion.test(phrase) || /^(?:y|and)\b/.test(phrase) && periods.length === 1);
  const showReport = visualRequest.test(phrase) && /\b(informe|reporte|grafica|grafico|chart|report|analytics|analisis|ventas|sales)\b/.test(phrase);
  const asksRevenue = /\b(mas (?:dinero|ingresos)|(?:mayor|mas) facturacion|top (?:by )?revenue|(?:most|highest) revenue)\b/.test(phrase);
  const asksLeast = /\b(menos vendidos?|(?:vendi|vendio|vendimos|se vende[n]?) menos|menos (?:vendi|vendio|se vende[n]?)|least sold|sold the least|worst sell\w*)\b/.test(phrase);
  const asksMost = /\b(mas vendidos?|producto estrella|(?:vendi|vendio|vendimos|se vende[n]?) mas|mas (?:vendi|vendio|se vende[n]?)|best sell\w*|most sold|(?:sell|sold) the most)\b/.test(phrase) &&
    (/\b(productos?|product|cual|cuales|which|que)\b/.test(phrase) || analysis) &&
    !/\b(para vender mas|como vender mas|como vender (?:aun )?mas|how to sell more)\b/.test(phrase);
  const productQuestion = /\b(productos?|products?|articulos?|items?)\b/.test(phrase);
  const topic = asksRevenue && (productQuestion || followUp) ? 'revenue' : asksLeast ? 'least' : asksMost ? 'most' : undefined;
  if (!analysis && !sales && !followUp && !showReport && !topic) return null;
  const overview = analysis || topic || showReport || salesOverview.test(phrase);
  const requestedForecast = /\b(proximos dias|proximos 7 dias|next (?:7|seven) days)\b/.test(phrase);
  if (periods.length > 1 || (!periods.length && !requestedForecast &&
      /\b(pasado|pasada|anteayer|lunes|martes|miercoles|jueves|viernes|sabado|domingo|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|trimestre|\d+|ago|last month|last week)\b/.test(phrase))) {
    return { kind: 'sales-help' };
  }
  const period = periods[0] || (contextPeriod !== 'latest' && contextPeriod) || (overview || followUp ? 'month' : 'today');
  return { kind: 'sales', period, showReport, topic };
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

const isOnline = () => navigator.onLine !== false && document.documentElement.dataset.internetState !== 'offline';

export async function loadBusinessSales(period, { online = isOnline } = {}) {
  if (!Object.hasOwn(salesPeriods, period)) return { message: t('Esa acción no está disponible.') };
  const owner = salesOwner;
  const cached = () => {
    const entry = salesCache.get(period);
    return entry && { sales: entry.sales, cachedAt: entry.savedAt };
  };
  if (!online()) return cached() ?? { message: t('Conéctate para consultar las ventas confirmadas de tu cuenta.') };
  let sales;
  try {
    sales = await paymentRequest('/sales-insights?period=' + encodeURIComponent(period), undefined, AbortSignal.timeout(8000));
  } catch {
    if (owner !== salesOwner) return { message: t('La cuenta cambió.') };
    return cached() ?? { message: t('No pude consultar tus ventas confirmadas. Comprueba la conexión e inténtalo nuevamente.') };
  }
  if (owner !== salesOwner) return { message: t('La cuenta cambió.') };
  rememberBusinessSales(period, sales);
  return { sales };
}

export function formatSalesSnapshot(cachedAt) {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City' }).format(cachedAt);
}

export async function runBusinessIntent(action, { onReport = () => {}, saveStoreName, online = isOnline } = {}) {
  if (action.kind === 'paypal-help') return t('Para vincular PayPal, abre Business → Ajustes → Cobros y pulsa Vincular PayPal Business. En PayPal inicia sesión con tu cuenta Business de Sandbox. Si no tienes una, créala en PayPal Developer → Testing Tools → Sandbox Accounts. Autoriza a IROS y vuelve a Ajustes para verificar el vínculo. IROS usa las credenciales de su propia app REST. Mantén tu Client Secret y tu contraseña fuera del chat. Así podrás hacer cobros de prueba.');
  if (action.kind === 'store-name-help') return t('¿Qué nombre quieres ponerle a tu tienda?');
  if (action.kind === 'store-name') return (await saveBusinessName(action.name, { online, saveStoreName })).message;
  if (action.kind === 'theme-help') return t('Puedes elegir Día, Noche o Sistema.');
  if (action.kind === 'sales-help') return t('Puedo consultar hoy, ayer, esta semana, este mes, este año, los últimos 7 o 30 días, o la última venta.');
  if (action.kind === 'theme') {
    if (!changeBusinessTheme(action.theme)) return t('No pude cambiar el tema en este dispositivo.');
    const labels = { day: t('Día'), night: t('Noche'), device: t('Sistema') };
    return t('El tema ahora es {0}.', labels[action.theme]);
  }
  if (action.kind !== 'sales') return t('Esa acción no está disponible.');
  const result = await loadBusinessSales(action.period, { online });
  if (!result.sales) return result.message;
  if (result.sales.report) onReport(result);
  const summary = describeSales(action.period, result.sales);
  return result.cachedAt ? t('Copia de la consulta del {0}, sin actualizar: {1}', formatSalesSnapshot(result.cachedAt), summary) : summary;
}

export function describeSales(period, sales) {
  const money = cents => `${paymentMoney(cents)} MXN`;
  if (period === 'latest') {
    if (!sales.latest) return t('Todavía no tienes ventas confirmadas en PayPal Sandbox.');
    const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: sales.timezone }).format(new Date(sales.latest.paidAt));
    const summary = t('Tu última venta de prueba fue por {0} el {1} (hora de Ciudad de México).', money(sales.latest.totalCents), date);
    const items = sales.latest.items.map(({ name, quantity }) => `${quantity} × ${name}`).join(', ');
    return items ? `${summary} ${items}.` : summary;
  }
  const labels = {
    today: t('Hoy'), yesterday: t('Ayer'), week: t('Esta semana'), month: t('Este mes'), year: t('Este año'),
    last7: t('Últimos 7 días'), last30: t('Últimos 30 días'),
  };
  const pattern = sales.count === 1 ? '{0} · {1} MXN en una venta de prueba confirmada.' : '{0} · {1} MXN en {2} ventas de prueba confirmadas.';
  return t(pattern, labels[period], paymentMoney(sales.totalCents), sales.count);
}
