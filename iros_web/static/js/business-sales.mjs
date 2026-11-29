import { locale, t } from './i18n.mjs';

const tableTemplate = document.getElementById('business-sales-template');
const rowTemplate = document.getElementById('business-sale-row-template');
const history = document.getElementById('sales-history');
const recent = document.getElementById('overview-recent-sales');
const pesos = new Intl.NumberFormat(locale, { style: 'currency', currency: 'MXN', currencyDisplay: 'narrowSymbol' });
const paidDate = new Intl.DateTimeFormat(locale, {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City',
});

function renderSales(container, orders, message, preview = false) {
  if (!orders?.length) {
    const status = document.createElement('p');
    status.className = 'business-table-status';
    status.setAttribute('role', 'status');
    status.textContent = message || t('Todavía no hay pagos confirmados.');
    container.replaceChildren(status);
    return;
  }
  const table = tableTemplate.content.cloneNode(true);
  const body = table.querySelector('tbody');
  for (const order of orders) {
    const row = rowTemplate.content.cloneNode(true);
    const [first, ...others] = order.items;
    const date = new Date(order.paid * 1000);
    const time = row.querySelector('[data-sale-date]');
    time.dateTime = date.toISOString();
    time.textContent = paidDate.format(date);
    row.querySelector('[data-sale-name]').textContent = first ? `${first.quantity} × ${first.name}` : t('Pago confirmado');
    const detail = row.querySelector('[data-sale-detail]');
    const reference = '#' + order.id.slice(-8).toUpperCase();
    if (preview) {
      detail.textContent = others.length ? `${reference} · ${t('+{0} más', others.length)}` : reference;
    } else {
      const items = order.items.map(item => `${item.quantity} × ${item.name} (${t('{0} c/u', pesos.format(item.unitAmount / 100))})`);
      detail.textContent = [reference, ...items].join(' · ');
    }
    row.querySelector('[data-sale-total]').textContent = pesos.format(order.total / 100);
    body.append(row);
  }
  const active = container.contains(document.activeElement);
  container.replaceChildren(table);
  if (active) container.querySelector('.business-table-scroll').focus({ preventScroll: true });
}

let previous;
document.addEventListener('iros:sales-history', ({ detail }) => {
  const snapshot = JSON.stringify(detail);
  if (snapshot === previous) return;
  previous = snapshot;
  renderSales(recent, detail.orders?.slice(0, 5), detail.message, true);
  renderSales(history, detail.orders, detail.message);
});
