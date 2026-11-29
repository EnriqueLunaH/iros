import { locale, t } from './i18n.mjs';
import { amount, countFormat, date, dateFormat, drawOverviewChart, percent, renderOverviewRows, timeLabel } from './overview-chart.mjs';

export function createPurchaseOverview(root) {
  const find = selector => root.querySelector(selector);
  const chart = find('#overview-chart');
  const chartStatus = find('#overview-chart-status');
  const comparison = find('#overview-sales-comparison');
  const details = find('#overview-chart-details');
  const retry = find('#overview-sales-retry');
  const buttons = root.querySelectorAll('[data-overview-period]');
  let period = 'today';
  let summary, latest, error;

  function draw() {
    if (!root.hidden && !chart.hidden) drawOverviewChart(chart, summary.periods[period], period === 'today');
  }

  function render() {
    const today = period === 'today';
    const buckets = summary?.periods[period] || [];
    const total = buckets.reduce((sum, bucket) => sum + bucket.total, 0);
    const count = buckets.reduce((sum, bucket) => sum + bucket.orders, 0);
    const largest = Math.max(0, ...buckets.map(bucket => bucket.largest || 0));
    const previous = summary?.comparison[period];

    find('#personal-purchase-total').textContent = summary ? amount(total) : '—';
    find('#personal-purchase-count').textContent = summary ? countFormat.format(count) : '—';
    find('#personal-purchase-average').textContent = count ? amount(total / count) : '—';
    find('#personal-purchase-maximum').textContent = count ? amount(largest) : '—';
    find('#personal-last-purchase').textContent = latest ? new Date(latest.paid * 1000).toLocaleDateString(locale,
      { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Mexico_City' }) : '—';

    comparison.dataset.trend = previous ? Math.sign(total - previous) : 0;
    comparison.hidden = !previous && !total;
    comparison.textContent = previous ? t('{0} frente al periodo anterior a la misma hora', percent.format((total - previous) / previous)) :
      total ? t('Sin compras en el periodo anterior equivalente') : '';
    find('#overview-chart-unit').textContent = today ? t('Gasto por hora · MXN') : t('Gasto por día · MXN');
    find('#overview-date-range').textContent = !summary ? '' : today ? dateFormat.format(date(summary.date)) :
      dateFormat.formatRange(date(buckets[0].key), date(summary.date));

    const message = error || (!summary ? t('Cargando tus compras…') : !count ?
      t('Todavía no hay compras confirmadas en este periodo.') : !total ? t('Las compras de este periodo suman {0}.', amount(0)) : '');
    chartStatus.textContent = message;
    chartStatus.hidden = !message;
    chartStatus.dataset.state = error ? 'error' : summary ? 'empty' : 'loading';
    retry.hidden = !error;
    chart.hidden = !total;
    details.hidden = !count;

    const peakLabel = find('#overview-sales-peak');
    peakLabel.hidden = !total;
    if (total) {
      const peak = buckets.reduce((best, bucket) => bucket.total > best.total ? bucket : best);
      peakLabel.textContent = t('Mayor gasto · {0} · {1}', timeLabel(peak.key), amount(peak.total));
      draw();
    } else {
      chart.replaceChildren();
      peakLabel.textContent = '';
    }
    renderOverviewRows(find('#overview-chart-rows'), count ? buckets : []);
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      period = button.dataset.overviewPeriod;
      for (const option of buttons) option.setAttribute('aria-pressed', String(option === button));
      render();
    });
  }
  new ResizeObserver(draw).observe(chart);

  return (data, purchase, failure) => {
    summary = data;
    latest = purchase;
    error = failure;
    render();
  };
}
