import { t } from './i18n.mjs';
import { amount, countFormat, date, dateFormat, drawOverviewChart, percent, renderOverviewRows, timeLabel } from './overview-chart.mjs';

const byId = id => document.getElementById(id);
const chart = byId('overview-chart');
const status = byId('overview-chart-status');
const details = byId('overview-chart-details');
const retry = byId('overview-sales-retry');
const peakLabel = byId('overview-sales-peak');
const buttons = document.querySelectorAll('[data-overview-period]');
const overview = chart.closest('[data-route-section]');
let period = 'today';
let summary, snapshot, request;
let account;
let message = t('Cargando ventas…');
let failed = false;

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
    drawOverviewChart(chart, buckets, today);
  } else {
    chart.replaceChildren();
    peakLabel.textContent = '';
  }
  renderOverviewRows(byId('overview-chart-rows'), orders ? buckets : []);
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
  if (!chart.hidden && !overview.hidden) drawOverviewChart(chart, summary.periods[period], period === 'today');
});
resize.observe(chart);
const refreshTimer = setInterval(refresh, 30000);
window.addEventListener('pagehide', () => {
  clearInterval(refreshTimer);
  resize.disconnect();
  request?.abort();
  request = undefined;
});
