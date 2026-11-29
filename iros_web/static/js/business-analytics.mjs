import { locale, t } from './i18n.mjs';
import { formatSalesSnapshot, loadBusinessSales } from './business-assistant.mjs';

const pesos = new Intl.NumberFormat(locale, { style: 'currency', currency: 'MXN', currencyDisplay: 'narrowSymbol' });
const compactPesos = new Intl.NumberFormat(locale, { style: 'currency', currency: 'MXN', currencyDisplay: 'narrowSymbol', notation: 'compact' });
const quantities = new Intl.NumberFormat(locale);
const share = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
const weekdays = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' });
const money = cents => pesos.format(cents / 100);
const date = key => new Date(key + 'T00:00:00Z');
const element = (tag, text) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
};

function table(labels, rows) {
  const node = element('table');
  node.className = 'business-table';
  const heading = element('tr');
  for (const label of labels) {
    const cell = element('th', label);
    cell.scope = 'col';
    heading.append(cell);
  }
  const head = element('thead');
  head.append(heading);
  const body = element('tbody');
  for (const [label, ...values] of rows) {
    const row = element('tr');
    const cell = element('th', label);
    cell.scope = 'row';
    row.append(cell, ...values.map(value => element('td', value)));
    body.append(row);
  }
  node.append(head, body);
  return node;
}

function renderChart(chart, readout, series, label) {
  const peak = Math.max(0, ...series.map(point => point.totalCents));
  chart.replaceChildren();
  if (!peak) {
    readout.textContent = '';
    chart.append(element('p', t('Todavía no hay ingresos en este periodo.')));
    return;
  }
  const axis = element('div');
  axis.className = 'sales-axis';
  axis.setAttribute('aria-hidden', 'true');
  for (const ratio of [1, 0.75, 0.5, 0.25, 0]) axis.append(element('span', compactPesos.format(peak * ratio / 100)));
  const figure = element('div');
  figure.className = 'sales-chart-figure';
  const bars = element('div');
  bars.className = 'sales-bars';
  bars.setAttribute('role', 'group');
  bars.setAttribute('aria-label', t('Gráfica de ingresos'));
  const ticks = element('div');
  ticks.className = 'sales-chart-labels';
  ticks.setAttribute('aria-hidden', 'true');
  const step = Math.max(1, Math.ceil((series.length - 1) / 5));
  series.forEach((point, index) => {
    const last = series.length - 1;
    if (index !== last && (index % step !== 0 || index > last - step)) return;
    const tick = element('span', label(point.key, true));
    tick.style.setProperty('--position', `${last ? 100 * index / last : 0}%`);
    ticks.append(tick);
  });
  let selected = -1;
  const buttons = series.map(point => {
    const button = element('button');
    button.type = 'button';
    button.className = 'sales-chart-bar';
    button.style.setProperty('--height', `${100 * point.totalCents / peak}%`);
    const value = `${label(point.key)} · ${money(point.totalCents)}`;
    button.setAttribute('aria-label', value);
    button.title = value;
    button.tabIndex = -1;
    button.setAttribute('aria-pressed', 'false');
    bars.append(button);
    return button;
  });
  function select(index, focus = false) {
    if (selected >= 0) {
      buttons[selected].tabIndex = -1;
      buttons[selected].setAttribute('aria-pressed', 'false');
    }
    selected = index;
    const button = buttons[index];
    button.tabIndex = 0;
    button.setAttribute('aria-pressed', 'true');
    readout.textContent = button.title;
    if (focus) button.focus();
  }
  buttons.forEach((button, index) => {
    button.addEventListener('click', () => select(index));
    button.addEventListener('keydown', event => {
      const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: buttons.length - 1 }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      select(Math.max(0, Math.min(target, buttons.length - 1)), true);
    });
  });
  select(series.findIndex(point => point.totalCents === peak));
  figure.append(bars, ticks);
  chart.append(axis, figure);
}

function productDetails(target, report) {
  if (!report.products.length) {
    target.replaceChildren(element('p', t('Todavía no hay productos vendidos en este periodo.')));
    return;
  }
  const scroll = element('div');
  scroll.className = 'business-table-scroll';
  scroll.append(table([t('Producto'), t('Ingresos'), t('Aporte'), 'ABC / XYZ'],
    report.products.map(product => [
      product.name, money(product.revenueCents), product.revenueShare === null ? '—' : share.format(product.revenueShare),
      [product.abc ?? '—', product.xyz ?? '—'].join(' / '),
    ])));
  target.replaceChildren(scroll);
  const { mostQuantity: most, leastQuantity: least } = report;
  if (most && least && most.sku !== least.sku) {
    target.append(element('p', t('Mayor cantidad registrada · {0} ({1}). Menor entre los vendidos · {2} ({3}).',
      most.name, quantities.format(most.quantity), least.name, quantities.format(least.quantity))));
    target.append(element('p', t('Compara cantidades solo entre productos con la misma unidad de venta.')));
  }
  target.append(element('p', t('ABC mide el aporte a ingresos brutos. XYZ mide la variabilidad semanal de la cantidad vendida.')));
}

function forecastDetails(target, forecast) {
  if (!forecast) {
    target.replaceChildren(element('p', t('Aún falta historial para validar un pronóstico. Se necesitan 56 días completos de observación y ventas en al menos 16.')));
    return;
  }
  const { method, days, dailyMaeCents, observedDays, validationDays } = forecast;
  const model = method === 'weekday_average' ? t('Promedio por día de la semana') : t('Promedio móvil de 28 días');
  target.replaceChildren(
    element('p', t('{0} · {1} días de historial', model, quantities.format(observedDays))),
    table([t('Fecha'), t('Ingresos estimados')], days.map(point => [dates.format(date(point.date)), money(point.totalCents)])),
    element('p', t('Error absoluto medio de {0} MXN por día en {1} días de validación.', money(dailyMaeCents), quantities.format(validationDays))),
  );
}

function recommendations(report) {
  const advice = [];
  const leading = report.products[0];
  if (leading?.revenueCents > 0) advice.push(t('Revisa la disponibilidad de {0}, el producto que más ingresos aportó.', leading.name));
  if (report.pair) {
    const pair = report.pair;
    advice.push(t('Prueba exhibir {0} junto a {1}. Se vendieron juntos en {2} de {3} tickets ({4}).',
      ...pair.products, quantities.format(pair.orders), quantities.format(pair.sampleOrders), share.format(pair.support)));
  }
  if (report.forecast?.method === 'weekday_average') {
    const strongest = report.forecast.days.reduce((best, point) => point.totalCents > best.totalCents ? point : best);
    if (strongest.totalCents > 0) {
      advice.push(t('Planifica inventario y personal para el {0}, el día de mayor ingreso estimado.', weekdays.format(date(strongest.date))));
    }
  }
  return advice;
}

export function initBusinessAnalytics(root) {
  const controls = root.closest('[data-route-section]');
  const route = document.querySelector(`[data-spa-link][href="${CSS.escape(controls.dataset.routePath)}"]`);
  const period = root.querySelector('#sales-analytics-period');
  const defaultPeriod = period.value;
  const refresh = root.querySelector('#sales-analytics-refresh');
  const status = root.querySelector('#sales-analytics-status');
  const layout = root.querySelector('#sales-analytics-report');
  const pick = name => layout.querySelector(`[data-sales-${name}]`);
  let request = 0, selectedAccount, loaded = false;

  function announce(message, tone = '') {
    status.textContent = message;
    status.hidden = !message;
    status.dataset.tone = tone;
  }

  function show({ sales, cachedAt, message }) {
    const report = sales?.report;
    loaded = Boolean(report);
    layout.hidden = !loaded;
    if (!report) {
      announce(message || t('No pude consultar tus ventas confirmadas. Comprueba la conexión e inténtalo nuevamente.'), 'error');
      return;
    }
    period.value = sales.period;
    announce(cachedAt ? t('Copia guardada el {0}. Los datos podrían haber cambiado.', formatSalesSnapshot(cachedAt)) : '', 'cache');
    pick('total').textContent = money(sales.totalCents);
    pick('count').textContent = quantities.format(sales.count);
    pick('ticket').textContent = report.ticketCents === null ? '—' : money(report.ticketCents);
    const range = report.from === report.through ? dates.format(date(report.from)) : dates.formatRange(date(report.from), date(report.through));
    pick('range').textContent = report.partialToday ? t('{0} · Hoy hasta el momento de la consulta', range) : range;
    const kinds = { hour: t('Ventas por hora'), day: t('Ventas por día'), month: t('Ventas por mes') };
    pick('trend-title').textContent = kinds[report.bucketKind];
    const monthDate = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' });
    const monthShort = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
    const shortDate = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const label = (key, short) => report.bucketKind === 'hour' ? `${String(key).padStart(2, '0')}:00` :
      (report.bucketKind === 'month' ? (short ? monthShort : monthDate) : shortDate).format(date(key));
    renderChart(pick('chart'), pick('selection'), report.series, label);
    pick('series').replaceChildren(table([t('Periodo'), t('Ingresos'), t('Ventas')],
      report.series.map(point => [label(point.key), money(point.totalCents), quantities.format(point.orders)])));
    productDetails(pick('products'), report);
    forecastDetails(pick('forecast'), report.forecast);
    const advice = recommendations(report);
    pick('actions').replaceChildren(...advice.map(message => element('li', message)));
    pick('actions').closest('section').hidden = !advice.length;
  }

  async function load() {
    if (!selectedAccount) return;
    const version = ++request;
    loaded = false;
    layout.hidden = true;
    refresh.disabled = true;
    root.setAttribute('aria-busy', 'true');
    announce(t('Cargando análisis…'));
    const result = await loadBusinessSales(period.value);
    if (version !== request) return;
    root.removeAttribute('aria-busy');
    refresh.disabled = false;
    show(result);
  }

  period.addEventListener('change', load);
  refresh.addEventListener('click', load);
  document.addEventListener('iros:route', () => { if (!controls.hidden && !loaded) void load(); });
  document.addEventListener('iros:auth', ({ detail: { uid } }) => {
    if (uid === selectedAccount) return;
    selectedAccount = uid;
    request++;
    loaded = false;
    layout.hidden = true;
    for (const name of ['total', 'count', 'ticket', 'range', 'selection', 'chart', 'series', 'products', 'forecast', 'actions']) {
      pick(name).replaceChildren();
    }
    refresh.disabled = period.disabled = !uid;
    period.value = defaultPeriod;
    root.removeAttribute('aria-busy');
    announce('');
    if (!controls.hidden) void load();
  });
  refresh.disabled = period.disabled = true;

  return {
    open(result) {
      if (!selectedAccount || !result.sales?.report) return false;
      request++;
      root.removeAttribute('aria-busy');
      refresh.disabled = false;
      show(result);
      if (controls.hidden) route.click();
      else document.dispatchEvent(new CustomEvent('iros:analytics-opened'));
      return true;
    },
  };
}
