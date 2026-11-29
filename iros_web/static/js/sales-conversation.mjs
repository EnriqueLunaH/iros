import { locale, t } from './i18n.mjs';

const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'MXN', currencyDisplay: 'narrowSymbol' });
const quantities = new Intl.NumberFormat(locale);
const share = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
const weekdays = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' });
const pesos = cents => cents == null ? null : money.format(cents / 100);

export function salesRecommendations(report) {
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
      advice.push(t('Planifica inventario y personal para el {0}, el día de mayor ingreso estimado.',
        weekdays.format(new Date(strongest.date + 'T00:00:00Z'))));
    }
  }
  return advice;
}

export function salesProductFact(topic, report) {
  if (topic === 'revenue' && report.products[0]) {
    const leading = report.products[0];
    return t('El producto que más ingresos brutos aportó fue {0}, con {1} MXN.', leading.name, pesos(leading.revenueCents));
  }
  const product = topic === 'most' ? report.mostQuantity : report.leastQuantity;
  if (!product) return t('No hay productos vendidos registrados para este periodo.');
  const label = topic === 'most' ? 'La mayor cantidad registrada fue de {0} ({1}).' :
    'La menor cantidad entre los productos vendidos fue de {0} ({1}).';
  return t(label, product.name, quantities.format(product.quantity)) + ' ' +
    t('Compara cantidades solo entre productos con la misma unidad de venta.');
}

export function salesEvidence({ sales, cachedAt }) {
  const { report } = sales;
  const product = item => item && {
    name: item.name, quantity: item.quantity, grossRevenue: pesos(item.revenueCents),
    share: item.revenueShare == null ? null : share.format(item.revenueShare), abc: item.abc, xyz: item.xyz,
  };
  return {
    period: sales.period, from: report.from, through: report.through, partialToday: report.partialToday,
    timezone: sales.timezone, currency: sales.currency, confirmedSandboxOrders: sales.count,
    grossRevenue: pesos(sales.totalCents), averageOrder: pesos(report.ticketCents),
    cachedAt: cachedAt ? new Date(cachedAt).toISOString() : null,
    productCount: report.productCount, byRevenue: report.products.map(product),
    mostQuantity: product(report.mostQuantity), leastQuantity: product(report.leastQuantity),
    bucketKind: report.bucketKind,
    strongestBuckets: report.series.filter(point => point.orders > 0).sort((a, b) => b.totalCents - a.totalCents).slice(0, 3)
      .map(({ key, orders, totalCents }) => ({ key, orders, grossRevenue: pesos(totalCents) })),
    pair: report.pair, observedDays: report.observedDays,
    forecast: report.forecast && {
      method: report.forecast.method, validationDays: report.forecast.validationDays,
      meanDailyAbsoluteError: pesos(report.forecast.dailyMaeCents),
      days: report.forecast.days.map(({ date, totalCents }) => ({ date, estimatedGrossRevenue: pesos(totalCents) })),
    },
  };
}
