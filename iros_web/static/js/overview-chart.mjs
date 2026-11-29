import { area, axisBottom, axisRight, line, scaleBand, scaleLinear, select } from 'd3';
import { locale } from './i18n.mjs';

export const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const hourFormat = new Intl.DateTimeFormat(locale, {
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC',
});
export const countFormat = new Intl.NumberFormat(locale);
export const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const pesos = new Intl.NumberFormat(locale, { style: 'currency', currency: 'MXN', currencyDisplay: 'narrowSymbol' });
const axisAmount = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 });
export const amount = cents => pesos.format(cents / 100);
export const date = key => new Date(key + 'T00:00:00Z');
export const timeLabel = key => typeof key === 'number'
  ? hourFormat.format(Date.UTC(2000, 0, 1, key)) : dayFormat.format(date(key));

export function drawOverviewChart(chart, buckets, hourly) {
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
  if (hourly) {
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

export function renderOverviewRows(body, buckets) {
  select(body).selectAll('tr').data(buckets).join('tr')
    .selectAll('td').data(bucket => [timeLabel(bucket.key), amount(bucket.total), countFormat.format(bucket.orders)])
    .join('td').text(value => value);
}
