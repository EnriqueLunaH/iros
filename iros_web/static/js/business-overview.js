import { area, axisBottom, axisRight, line, scaleBand, scaleLinear, select } from 'd3';
import { locale, t } from './i18n.mjs';

const byId = id => document.getElementById(id);
const chart = byId('overview-chart');
const status = byId('overview-chart-status');
const details = byId('overview-chart-details');
const retry = byId('overview-sales-retry');
const peakLabel = byId('overview-sales-peak');
const buttons = document.querySelectorAll('[data-overview-period]');
const overview = chart.closest('[data-route-section]');
const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const hourFormat = new Intl.DateTimeFormat(locale, {
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC',
});
const countFormat = new Intl.NumberFormat(locale);
const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const pesos = new Intl.NumberFormat(locale, { style: 'currency', currency: 'MXN', currencyDisplay: 'narrowSymbol' });
const axisAmount = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 });
const amount = cents => pesos.format(cents / 100);
const date = key => new Date(key + 'T00:00:00Z');
const timeLabel = key => typeof key === 'number'
  ? hourFormat.format(Date.UTC(2000, 0, 1, key)) : dayFormat.format(date(key));

let period = 'today';
let summary, snapshot, request;
let account;
let message = t('Cargando ventas…');
let failed = false;

function drawChart(buckets) {
  const width = chart.clientWidth;
  if (!width) return;
  const height = 164;
  const left = 6;
  const right = (width < 400 ? 46 : 54);
  const bottom = height - 24;
  const keys = buckets.map(bucket => bucket.key);
  const peak = Math.max(...buckets.map(bucket => bucket.total));
  const x = scaleBand(keys, [left, width - right]).padding(0.25);
  const barWidth = Math.min(x.bandwidth(), 28);
  const center = bucket => x(bucket.key) + x.bandwidth() / 2;
  const y = scaleLinear([0, peak], [bottom, 10]).nice(4);
  const tickCount = Math.min(keys.length, Math.max(2, Math.floor((width - right - left) / 62)));
  const ticks = tickCount === 1 ? keys : Array.from({ length: tickCount }, (_, i) =>
    keys[Math.round(i * (keys.length - 1) / (tickCount - 1))]);
  const svg = select(chart).selectAll('svg').data([null]).join('svg')
    .attr('viewBox', `0 0 ${width} ${height}`).attr('height', height);
  svg.selectAll('*').remove();
  svg.append('g').attr('class', 'overview-chart-grid').attr('transform', `translate(${width - right},0)`)
    .call(axisRight(y).tickValues(y.ticks(4).filter(Number.isInteger))
      .tickSize(-(width - left - right)).tickPadding(7)
      .tickFormat(cents => axisAmount.format(cents / 100)));
  const dateAxis = svg.append('g').attr('transform', `translate(0,${bottom})`)
    .call(axisBottom(x).tickValues(ticks).tickSize(0).tickPadding(10).tickFormat(timeLabel));
  const firstTick = x(ticks[0]) + x.bandwidth() / 2;
  if (firstTick < 24) dateAxis.select('.tick text').attr('dx', left - firstTick).attr('text-anchor', 'start');
  const gradient = svg.append('defs').append('linearGradient').attr('id', 'overview-plot-fill')
    .attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
  gradient.append('stop').attr('offset', '0%').attr('stop-color', 'var(--dashboard-chart)').attr('stop-opacity', .45);
  gradient.append('stop').attr('offset', '100%').attr('stop-color', 'var(--dashboard-chart)').attr('stop-opacity', .035);
  const yValue = bucket => y(bucket.total);
  const amounts = selection => selection.append('title').text(bucket => `${timeLabel(bucket.key)} · ${amount(bucket.total)}`);
  if (period === 'today') {
    amounts(svg.append('g').selectAll('rect').data(buckets.filter(bucket => bucket.total > 0)).join('rect')
      .attr('class', bucket => bucket.total === peak ? 'overview-bar overview-bar-peak' : 'overview-bar')
      .attr('x', bucket => center(bucket) - barWidth / 2).attr('width', barWidth)
      .attr('y', yValue).attr('height', bucket => bottom - yValue(bucket)).attr('rx', Math.min(4, barWidth / 3)));
  } else {
    svg.append('path').attr('fill', 'url(#overview-plot-fill)').attr('d', area().x(center).y0(bottom).y1(yValue)(buckets));
    svg.append('path').attr('class', 'overview-chart-line').attr('d', line().x(center).y(yValue)(buckets));
    amounts(svg.append('g').selectAll('circle').data(buckets).join('circle')
      .attr('class', bucket => bucket.total === peak ? 'overview-chart-point is-peak' : 'overview-chart-point')
      .attr('cx', center).attr('cy', yValue).attr('r', bucket => bucket.total === peak ? 4 : 2.5));
  }
}

function render() {
  const today = period === 'today';
  const buckets = summary?.periods[period] || [];
  const revenue = buckets.reduce((sum, bucket) => sum + bucket.total, 0);
  const orders = buckets.reduce((sum, bucket) => sum + bucket.orders, 0);
  byId('overview-sales-total').textContent = summary ? amount(revenue) : '—';
  byId('overview-sales-orders').textContent = summary ? countFormat.format(orders) : '—';
  byId('overview-sales-average').textContent = orders ? amount(revenue / orders) : '—';
  const comparison = byId('overview-sales-comparison');
  const previous = summary?.comparison[period];
  comparison.dataset.trend = previous ? Math.sign(revenue - previous) : 0;
  comparison.hidden = !previous && !revenue;
  comparison.textContent = previous ? t('{0} frente al periodo anterior a la misma hora', percent.format((revenue - previous) / previous)) :
    revenue ? t('Sin ventas en el periodo anterior equivalente') : '';
  byId('overview-chart-unit').textContent = today ? t('Ingresos por hora · MXN') : t('Ingresos por día · MXN');
  byId('overview-date-range').textContent = !summary ? '' : today ? dateFormat.format(date(summary.date)) :
    dateFormat.formatRange(date(buckets[0].key), date(summary.date));
  const chartMessage = !summary ? message : !orders ? t('Todavía no hay ventas confirmadas en este periodo.') :
    !revenue ? t('Las ventas de este periodo suman {0}.', amount(0)) : '';
  if (status.textContent !== chartMessage) status.textContent = chartMessage;
  status.hidden = !chartMessage;
  status.dataset.state = failed ? 'error' : summary || !account ? 'empty' : 'loading';
  retry.hidden = !failed;
  chart.hidden = !revenue;
  peakLabel.hidden = !revenue;
  details.hidden = !orders;
  if (revenue) {
    const peak = buckets.reduce((best, bucket) => bucket.total > best.total ? bucket : best);
    peakLabel.textContent = t('Pico de ingresos · {0} · {1}', timeLabel(peak.key), amount(peak.total));
    drawChart(buckets);
  } else {
    chart.replaceChildren();
    peakLabel.textContent = '';
  }
  select(byId('overview-chart-rows')).selectAll('tr').data(orders ? buckets : []).join('tr')
    .selectAll('td').data(bucket => [timeLabel(bucket.key), amount(bucket.total), countFormat.format(bucket.orders)])
    .join('td').text(value => value);
}

async function refresh() {
  if (!account || request || overview.hidden || document.hidden) return;
  const current = new AbortController();
  request = current;
  const timeout = setTimeout(() => current.abort(), 10000);
  try {
    const result = await window.irosPayments.request('/sales-summary', undefined, current.signal);
    if (request !== current) return;
    const next = JSON.stringify(result);
    if (next === snapshot) return;
    summary = result;
    snapshot = next;
    failed = false;
    render();
  } catch {
    if (request !== current) return;
    summary = snapshot = undefined;
    failed = true;
    message = t('No se pudo cargar el resumen de ventas.');
    render();
  } finally {
    clearTimeout(timeout);
    if (request === current) request = undefined;
  }
}

for (const button of buttons) {
  button.addEventListener('click', () => {
    period = button.dataset.overviewPeriod;
    for (const option of buttons) {
      option.setAttribute('aria-pressed', String(option === button));
    }
    render();
  });
}

document.addEventListener('iros:auth', event => {
  if (account === event.detail.uid) return;
  request?.abort();
  request = undefined;
  account = event.detail.uid;
  summary = snapshot = undefined;
  failed = false;
  message = account ? t('Cargando ventas…') : t('Inicia sesión para consultar tus ventas.');
  render();
  void refresh();
});

retry.addEventListener('click', refresh);
document.addEventListener('iros:route', refresh);
document.addEventListener('iros:sale-confirmed', refresh);
document.addEventListener('visibilitychange', refresh);
window.addEventListener('online', refresh);
const resize = new ResizeObserver(() => {
  if (!chart.hidden && !overview.hidden) drawChart(summary.periods[period]);
});
resize.observe(chart);
const refreshTimer = setInterval(refresh, 30000);
window.addEventListener('pagehide', () => {
  clearInterval(refreshTimer);
  resize.disconnect();
  request?.abort();
  request = undefined;
});
