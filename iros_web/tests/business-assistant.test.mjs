import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { parseHTML } from 'linkedom';
import { t } from '../static/js/i18n.mjs';
import { salesEvidence, salesProductFact } from '../static/js/sales-conversation.mjs';

const assistant = readFileSync('static/js/business-assistant.mjs', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
const theme = readFileSync('static/js/theme.js', 'utf8');

function fixture() {
  const { document, window } = parseHTML(`<html><head><meta name="theme-color"></head><body>
    <div class="theme-picker" hidden><select data-theme-select>
      <option value="day">Día</option><option value="night">Noche</option><option value="device">Sistema</option>
    </select></div></body></html>`);
  const device = new window.EventTarget();
  const picker = document.querySelector('[data-theme-select]');
  Object.defineProperty(picker, 'value', {
    get: () => picker.querySelector('[selected]')?.getAttribute('value'),
    set: value => picker.querySelectorAll('option').forEach(option => option.toggleAttribute('selected', option.getAttribute('value') === value)),
  });
  device.matches = false;
  window.matchMedia = () => device;
  const values = new Map(), requests = [];
  const navigator = { onLine: true };
  const globals = { document, window, Event: window.Event, navigator, t, AbortSignal, locale: 'es-MX',
    localStorage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) },
    paymentMoney: cents => `$${(cents / 100).toFixed(2)}`,
    async paymentRequest(path, body, signal) {
      assert.equal(body, undefined);
      assert.ok(signal);
      requests.push(path);
      return { period: path.split('=').at(-1), timezone: 'America/Mexico_City', count: 2, totalCents: 5550,
        report: path.endsWith('latest') ? undefined : { series: [{ totalCents: 5550 }] }, latest: {
        totalCents: 4500, items: [{ name: 'Café', quantity: 1 }], paidAt: '2026-11-28T11:00:00-06:00',
      } };
    },
  };
  const api = runInNewContext(`${theme}\n${assistant}\n;({businessIntent, runBusinessIntent, changeBusinessTheme, setBusinessOwner})`, globals);
  document.dispatchEvent(new window.Event('DOMContentLoaded'));
  return { ...api, document, window, device, values, requests, navigator };
}

test('Roni classifies supported sales periods and skips catalog instructions', () => {
  const f = fixture();
  assert.equal(f.businessIntent('¿Cuánto vendí hoy?').period, 'today');
  assert.equal(f.businessIntent('¿Y ayer?', '¿Cuánto vendí hoy?').period, 'yesterday');
  assert.equal(f.businessIntent('Ventas de esta semana').period, 'week');
  assert.equal(f.businessIntent('Muéstrame las ventas de este año').period, 'year');
  assert.equal(f.businessIntent('Qué productos se venden juntos este mes').period, 'month');
  assert.equal(f.businessIntent('Pronóstico de los próximos 7 días').period, 'month');
  assert.equal(f.businessIntent('¿Qué me recomiendas para vender más?').period, 'month');
  assert.equal(f.businessIntent('Ventas de los últimos 30 días').period, 'last30');
  assert.equal(f.businessIntent('Show my latest sale').period, 'latest');
  assert.equal(f.businessIntent('How much did I sell today?').period, 'today');
  assert.equal(f.businessIntent('Ventas del martes pasado').kind, 'sales-help');
  assert.equal(f.businessIntent('Crea un producto llamado Modo Noche'), null);
  assert.equal(f.businessIntent('Cambia el precio del producto Modo Noche'), null);
  assert.equal(f.businessIntent('Consulta el producto Ventas'), null);
});

test('analytics questions stay conversational and follow-ups reuse the selected period', () => {
  const f = fixture();
  for (const phrase of ['Oye, ¿qué me puedes decir de las analytics?', '¿Qué me puedes decir de mis ventas?']) {
    const action = f.businessIntent(phrase);
    assert.equal(action.kind, 'sales');
    assert.equal(action.period, 'month');
    assert.equal(action.showReport, false);
  }
  assert.equal(f.businessIntent('¿Qué producto vendí más?').topic, 'most');
  assert.equal(f.businessIntent('¿Qué producto me dejó más dinero?').topic, 'revenue');
  assert.equal(f.businessIntent('¿Qué me recomiendas para vender más?').topic, undefined);
  assert.equal(f.businessIntent('¿Y qué harías?', '¿Qué producto vendí más?', 'year').period, 'year');
  assert.equal(f.businessIntent('¿Y ayer?', '¿Qué producto vendí más?', 'year').period, 'yesterday');
  assert.equal(f.businessIntent('Abre el informe de esta semana').showReport, true);
  assert.equal(f.businessIntent('¿Y por qué?'), null);
});

test('sales answers distinguish quantity from gross revenue and send only the relevant report data', () => {
  const products = [
    { name: 'Pastel', quantity: 2, revenueCents: 10000, sku: 'CAKE' },
    { name: 'Pan', quantity: 8, revenueCents: 8000, sku: 'BREAD' },
  ];
  const report = { products, mostQuantity: products[1], leastQuantity: products[0],
    series: [{ key: '2026-11-03', orders: 3, totalCents: 18000 }, { key: '2026-11-04', orders: 0, totalCents: 0 }] };
  assert.match(salesProductFact('most', report), /Pan \(8\)/);
  assert.match(salesProductFact('revenue', report), /Pastel.*100\.00 MXN/);
  const evidence = salesEvidence({ sales: { period: 'month', count: 3, totalCents: 18000, report }, cachedAt: 1700000000000 });
  assert.equal(evidence.mostQuantity.name, 'Pan');
  assert.equal(evidence.byRevenue[0].name, 'Pastel');
  assert.equal(evidence.strongestBuckets.length, 1);
  assert.ok(evidence.cachedAt);
  assert.equal(JSON.stringify(evidence).includes('BREAD'), false);
});

test('theme requests use the saved picker preference and work offline', async () => {
  const f = fixture();
  f.navigator.onLine = false;
  const picker = f.document.querySelector('[data-theme-select]');
  const root = f.document.documentElement;
  assert.equal(f.changeBusinessTheme('invalid'), false);
  assert.equal(f.businessIntent('Cambia el tema a día o noche').kind, 'theme-help');
  assert.equal(f.businessIntent('Modo noche funciona aquí'), null);
  await f.runBusinessIntent(f.businessIntent('Cambia el tema a noche'));
  assert.equal(root.dataset.colorScheme, 'dark');
  assert.equal(f.values.get('iros.theme'), 'night');
  assert.equal(picker.value, 'night');
  await f.runBusinessIntent(f.businessIntent('Pon el tema de día'));
  assert.equal(root.dataset.colorScheme, 'light');
  await f.runBusinessIntent(f.businessIntent('Cambia al tema del sistema'));
  assert.equal(picker.value, 'device');
  f.device.matches = true;
  f.device.dispatchEvent(new f.window.Event('change'));
  assert.equal(root.dataset.colorScheme, 'dark');
  assert.equal(f.requests.length, 0);
});

test('sales use confirmed data from the authenticated application endpoint', async () => {
  const f = fixture();
  assert.match(await f.runBusinessIntent(f.businessIntent('Mis ventas de hoy')), /55\.50 MXN en 2 ventas/);
  assert.match(await f.runBusinessIntent(f.businessIntent('Mi última venta')), /45\.00 MXN.*1 × Café/);
  f.navigator.onLine = false;
  assert.match(await f.runBusinessIntent(f.businessIntent('Mis ventas')), /Conéctate/);
  assert.deepEqual(f.requests, ['/sales-insights?period=today', '/sales-insights?period=latest']);
});

test('offline reads use only a labeled snapshot for the current account and period', async () => {
  const f = fixture();
  f.setBusinessOwner('a');
  await f.runBusinessIntent({ kind: 'sales', period: 'today' });
  f.document.documentElement.dataset.internetState = 'offline';
  let snapshot;
  assert.match(await f.runBusinessIntent({ kind: 'sales', period: 'today' }, { onReport: report => { snapshot = report; } }),
    /Copia.*sin actualizar.*55\.50/);
  assert.equal(snapshot.sales.period, 'today');
  assert.equal(snapshot.sales.report.series[0].totalCents, 5550);
  assert.ok(snapshot.cachedAt);
  assert.match(await f.runBusinessIntent({ kind: 'sales', period: 'week' }), /Conéctate/);
  f.setBusinessOwner('b');
  assert.match(await f.runBusinessIntent({ kind: 'sales', period: 'today' }), /Conéctate/);
  assert.equal(f.requests.length, 1);
});

test('PayPal guidance works offline and a store name waits for a verified save', async () => {
  const f = fixture();
  const names = [];
  const saveStoreName = async name => { names.push(name); return name; };
  f.navigator.onLine = false;
  const guide = await f.runBusinessIntent(f.businessIntent('¿Cómo conecto PayPal?'));
  assert.match(guide, /Vincular PayPal Business.*cuenta Business de Sandbox.*propia app REST/);
  const rename = f.businessIntent('Cambia el nombre de mi tienda a Café Azul');
  assert.match(await f.runBusinessIntent(rename, { saveStoreName }), /Conéctate/);
  assert.deepEqual(names, []);
  f.navigator.onLine = true;
  assert.match(await f.runBusinessIntent(rename, { saveStoreName }), /guardado como Café Azul/);
  assert.deepEqual(names, ['Café Azul']);
});
