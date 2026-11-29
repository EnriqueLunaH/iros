import { locale, t } from './i18n.mjs';

const prices = new Intl.NumberFormat(locale, { style: 'currency', currency: 'MXN', currencyDisplay: 'code' });
const quantities = new Intl.NumberFormat(locale);
const pesos = new Intl.NumberFormat(locale, { style: 'currency', currency: 'MXN', currencyDisplay: 'narrowSymbol' });
const share = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
const money = cents => pesos.format(cents / 100);
const date = value => new Date(value + 'T00:00:00Z');
const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' });

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function salesDetails(title) {
  const details = element('details');
  details.append(element('summary', title));
  return details;
}

function seriesTable(series, bucketKind) {
  const dateLabel = new Intl.DateTimeFormat(locale, bucketKind === 'month' ?
    { month: 'long', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const table = element('table');
  const head = element('thead');
  const header = element('tr');
  for (const label of [t('Periodo'), t('Ingresos'), t('Ventas')]) {
    const cell = element('th', label);
    cell.scope = 'col';
    header.append(cell);
  }
  head.append(header);
  const rows = element('tbody');
  for (const { key, totalCents, orders } of series) {
    const row = element('tr');
    const formattedKey = bucketKind === 'hour' ? `${String(key).padStart(2, '0')}:00` : dateLabel.format(date(key));
    const cell = element('th', formattedKey);
    cell.scope = 'row';
    row.append(cell, element('td', money(totalCents)), element('td', quantities.format(orders)));
    rows.append(row);
  }
  table.append(head, rows);
  return table;
}

function appendSalesReport(body, report) {
  const section = element('section');
  section.className = 'roni-sales-report';
  section.append(element('h3', t('Informe de ventas')));
  const range = report.from === report.through ? dates.format(date(report.from)) : dates.formatRange(date(report.from), date(report.through));
  section.append(element('p', report.partialToday ? t('{0} · Hoy hasta el momento de la consulta', range) : range));
  if (report.ticketCents !== null) section.append(element('p', t('Ticket promedio · {0} MXN', money(report.ticketCents))));

  const peak = Math.max(0, ...report.series.map(point => point.totalCents));
  if (peak) {
    const bars = element('div');
    bars.className = 'roni-sales-bars';
    bars.setAttribute('aria-hidden', 'true');
    for (const point of report.series) {
      const bar = element('span');
      bar.style.setProperty('--revenue', String(point.totalCents / peak));
      bars.append(bar);
    }
    section.append(bars);
  }
  const series = salesDetails(t('Ver ventas por periodo'));
  series.append(seriesTable(report.series, report.bucketKind));
  section.append(series);
  const actions = [];
  if (report.products.length) {
    const products = salesDetails(t('Productos por ingresos · ABC-XYZ'));
    const list = element('ul');
    for (const product of report.products) {
      const labels = [product.abc, product.xyz].filter(Boolean).join(' / ');
      const item = element('li');
      item.append(element('strong', product.name),
        element('span', [money(product.revenueCents), product.revenueShare === null ? '' : share.format(product.revenueShare), labels]
          .filter(Boolean).join(' · ')));
      list.append(item);
    }
    products.append(list, element('p', t('ABC mide el aporte a ingresos brutos. XYZ mide la variabilidad semanal de la cantidad vendida.')));
    if (report.mostQuantity?.sku !== report.leastQuantity?.sku) {
      const most = report.mostQuantity;
      const least = report.leastQuantity;
      products.append(
        element('p', t('Mayor cantidad registrada · {0} ({1}). Menor entre los vendidos · {2} ({3}).',
          most.name, quantities.format(most.quantity), least.name, quantities.format(least.quantity))),
        element('p', t('Compara cantidades solo entre productos con la misma unidad de venta.')),
      );
    }
    section.append(products);
    if (report.products[0].revenueCents > 0) actions.push(t('Revisa la disponibilidad de {0}, el producto que más ingresos aportó.', report.products[0].name));
  }
  if (report.pair) {
    const pair = report.pair;
    actions.push(t('Prueba exhibir {0} junto a {1}. Se vendieron juntos en {2} de {3} tickets ({4}).',
      ...pair.products, quantities.format(pair.orders), quantities.format(pair.sampleOrders), share.format(pair.support)));
  }
  const forecast = salesDetails(t('Pronóstico de ingresos · 7 días'));
  if (report.forecast) {
    const { method, days, dailyMaeCents, observedDays, validationDays } = report.forecast;
    const list = element('ul');
    for (const point of days) list.append(element('li', t('{0} · {1} MXN', dates.format(date(point.date)), money(point.totalCents))));
    const model = method === 'weekday_average' ? t('Promedio por día de la semana') : t('Promedio móvil de 28 días');
    forecast.append(element('p', t('{0} · {1} días de historial', model, quantities.format(observedDays))), list);
    forecast.append(element('p', t('Error absoluto medio de {0} MXN por día en {1} días de validación.',
      money(dailyMaeCents), quantities.format(validationDays))));
    const strongestDay = days.reduce((best, point) => point.totalCents > best.totalCents ? point : best);
    if (method === 'weekday_average' && strongestDay.totalCents > 0) {
      actions.push(t('Planifica inventario y personal para el {0}, el día de mayor ingreso estimado.', weekday.format(date(strongestDay.date))));
    }
  } else {
    forecast.append(element('p', t('Aún falta historial para validar un pronóstico. Se necesitan 56 días completos de observación y ventas en al menos 16.')));
  }
  section.append(forecast);
  if (actions.length) {
    const list = element('ul');
    for (const action of actions) list.append(element('li', action));
    section.append(element('h4', t('Qué puedes probar')), list);
  }
  section.append(element('p', t('Ventas de prueba confirmadas en IROS · MXN · Hora de Ciudad de México')));
  body.append(section);
}

function appendCatalog(body, { products, cached }) {
  if (cached) {
    const notice = document.createElement('p');
    notice.className = 'm-0 mt-xs fs-xs text-muted';
    notice.textContent = t('Última copia del catálogo en esta pestaña.');
    body.append(notice);
  }
  if (!products.length) return;
  const list = document.createElement('ul');
  list.className = 'roni-chat-products list-none m-0 mt-sm p-0';
  for (const product of products) {
    const item = document.createElement('li');
    item.className = 'roni-chat-product';
    const name = document.createElement('h3');
    name.textContent = product.name;
    const fields = document.createElement('dl');
    const stock = product.stock === 0 ? t('Agotado') :
      product.stock === 1 ? t('1 unidad') : t('{0} unidades', quantities.format(product.stock));
    for (const [label, value] of [
      [t('Precio'), prices.format(product.priceCents / 100)],
      [t('Existencias'), stock],
      [t('Categoría'), product.category],
      [t('Código de producto'), product.sku],
    ]) {
      const row = document.createElement('div');
      const term = document.createElement('dt');
      term.textContent = label;
      const detail = document.createElement('dd');
      detail.textContent = value;
      row.append(term, detail);
      fields.append(row);
    }
    item.append(name, fields);
    list.append(item);
  }
  body.append(list);
}

export function initRoniChat(context, onBusy = () => {}) {
  const panel = document.querySelector('#roni-chat');
  const list = document.querySelector('#roni-chat-messages');
  const pending = document.querySelector('#roni-chat-pending');
  const model = document.querySelector('#roni-chat-model');
  const welcome = document.querySelector('#roni-welcome');
  const scroller = panel.closest('.roni-sidebar-body');
  const rendered = new Map();
  const atEnd = () => scroller && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= 48;

  function render() {
    const messages = context.recent();
    const latest = messages.at(-1);
    const follow = latest && !rendered.has(latest) && (latest.role === 'user' || rendered.size === 0 || atEnd());
    if (welcome) welcome.hidden = messages.length > 0 || !pending.hidden;
    for (const [message, item] of rendered) {
      if (messages.includes(message)) continue;
      item.remove();
      rendered.delete(message);
    }
    for (const message of messages) {
      if (rendered.has(message)) continue;
      const { role, text, source, catalog, salesReport } = message;
      const item = document.createElement('li');
      item.className = 'roni-chat-bubble';
      item.dataset.role = role;
      const speaker = document.createElement('strong');
      speaker.textContent = role === 'user' ? t('Tú') : source === 'IROS' ? 'IROS' : 'Roni';
      if (role === 'assistant' && source && source !== speaker.textContent) {
        const engine = document.createElement('small');
        engine.textContent = ` · ${source}`;
        speaker.append(engine);
      }
      const body = document.createElement('div');
      body.className = 'roni-chat-message';
      body.dir = 'auto';
      body.textContent = text;
      if (catalog) appendCatalog(body, catalog);
      if (salesReport) appendSalesReport(body, salesReport);
      item.append(speaker, body);
      rendered.set(message, item);
      list.append(item);
    }
    if (scroller && follow) {
      if (latest.salesReport || latest.catalog?.products.length) list.lastElementChild.scrollIntoView?.({ block: 'start' });
      else scroller.scrollTop = scroller.scrollHeight;
    }
  }

  return {
    get busy() { return !pending.hidden; },
    render,
    setPending(source) {
      const follow = atEnd();
      const wasHidden = pending.hidden;
      model.textContent = source || '';
      pending.hidden = !source;
      onBusy(Boolean(source));
      if (wasHidden !== pending.hidden) render();
      if (follow && wasHidden && source) scroller.scrollTop = scroller.scrollHeight;
    },
  };
}
