import { renderPaymentTable } from './payment-history.mjs';

const history = document.getElementById('sales-history');
const recent = document.getElementById('overview-recent-sales');

let previous;
document.addEventListener('iros:sales-history', ({ detail }) => {
  const snapshot = JSON.stringify(detail);
  if (snapshot === previous) return;
  previous = snapshot;
  renderPaymentTable(recent, detail.orders?.slice(0, 5), detail.message, true);
  renderPaymentTable(history, detail.orders, detail.message);
});
