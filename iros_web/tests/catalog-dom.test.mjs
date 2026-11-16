import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { updateSidebarSession } from '../static/js/sidebar-session.mjs';

function page(path, filename) {
  const html = execFileSync(resolve('.venv/Scripts/python.exe'), ['-X', 'utf8', '-c',
    `from app import create_app; print(create_app({'TESTING':True}).test_client().get('${path}').text)`], { encoding: 'utf8' });
  const { window, document } = parseHTML(html);
  const media = { matches: true, addEventListener() {} };
  window.matchMedia = () => media;
  window.HTMLElement.prototype.focus = function () {};
  Object.defineProperty(document, 'activeElement', { value: document.body });
  const context = vm.createContext({ window, document, MutationObserver: window.MutationObserver,
    CustomEvent: window.CustomEvent, matchMedia: () => media, console, setTimeout, clearTimeout,
    Drawer: class { init() { return [{ close() {} }]; } }, BREAKPOINTS: { xl: 1280 }, updateSidebarSession });
  let code = readFileSync(filename, 'utf8');
  code = code.replace(/^import .*;\r?\n/gm, '');
  vm.runInContext(code, context, { filename });
  const snapshot = products => document.dispatchEvent(new window.CustomEvent('iros:catalog', { detail: { products, ready: true, pending: false } }));
  return { document, snapshot };
}
const coffee = { name: 'Café real', sku: 'REAL', category: 'Bebidas', price: 45, stock: 20, revision: 1, deleted: false };

test('sidebar starts with sign-in only and follows sign-in and sign-out', () => {
  const { document } = page('/business', 'static/js/business.js');
  const login = document.querySelector('#catalog-login');
  const protectedElements = [...document.querySelectorAll('[data-sidebar-authenticated]')];
  assert.equal(document.querySelectorAll('#catalog-login').length, 1);
  assert.ok(document.querySelector('#admin-panel').contains(login));
  assert.equal(protectedElements.length, 2);
  assert.equal(login.hidden, false);
  assert.ok(protectedElements.every(element => element.hidden));
  updateSidebarSession(document, true);
  assert.equal(login.hidden, true);
  assert.equal(document.querySelector('[data-sidebar-store]').hidden, true);
  assert.equal(document.querySelector('#roni-voice-toggle').hidden, false);
  assert.ok([...document.querySelectorAll('[data-store-name]')].every(element => element.hidden && element.textContent === ''));
  document.body.dataset.configuredStoreName = 'Mi tienda nueva';
  updateSidebarSession(document, true);
  assert.ok(protectedElements.every(element => !element.hidden));
  updateSidebarSession(document, false);
  assert.equal(login.hidden, false);
  assert.ok(protectedElements.every(element => element.hidden));
});

test('Business HTML has an empty catalog and no sample store, sales or activity', () => {
  for (const path of ['/business', '/business/my-store', '/business/charge', '/business/history']) {
    const { document } = page(path, 'static/js/business.js');
    assert.deepEqual(JSON.parse(document.querySelector('#business-products').textContent), []);
    assert.doesNotMatch(document.body.textContent, /Café Futura|JUÁREZ 128|DEMO-00|Orden #1048|Croissant/);
    const name = document.querySelector('#store-name'); if (name) assert.equal(name.value, '');
  }
});

test('overview replaces demo products and metrics with the authenticated snapshot', () => {
  const { document, snapshot } = page('/business', 'static/js/business.js');
  assert.equal(document.querySelectorAll('#overview-products article').length, 0);
  snapshot([coffee]);
  assert.equal(document.querySelectorAll('#overview-products article').length, 1);
  assert.equal(document.querySelector('#overview-products h3').textContent, coffee.name);
  assert.equal(document.querySelector('#metric-units').textContent, '20');
  let intent;
  document.addEventListener('iros:stock-change', event => { intent = event.detail; });
  document.querySelector('[data-stock-delta="1"]').click();
  assert.equal(intent.sku, 'REAL'); assert.equal(intent.delta, 1);
  snapshot([]);
  assert.equal(document.querySelector('#metric-products').textContent, '0');
});

test('store renders current rows, handles searches and prepares instructions for new products', () => {
  const { document, snapshot } = page('/business/my-store', 'static/js/business.js');
  snapshot([coffee, { ...coffee, sku: 'TE', name: 'Té verde', stock: 3 }]);
  assert.equal(document.querySelectorAll('[data-catalog-row]').length, 2);
  assert.match(document.querySelector('#catalog-body').textContent, /SKU REAL/);
  document.querySelector('[data-catalog-action="delete"][data-product="1"]').click();
  assert.match(document.querySelector('#roni-command').value, /Té verde \(SKU TE\)/);
  const search = document.querySelector('#catalog-search'); search.value = 'inexistente';
  search.dispatchEvent(new document.defaultView.Event('input'));
  assert.equal(document.querySelector('#catalog-count').textContent, '0 PRODUCTOS');
  assert.equal(document.querySelector('#catalog-empty').hidden, false);
});

test('checkout uses catalog records, keeps carts for identical snapshots, and clears on actual changes', () => {
  const { document, snapshot } = page('/business/charge', 'static/js/charge.js');
  snapshot([coffee]);
  document.querySelector('[data-add-product="0"]').click();
  assert.equal(document.querySelector('#charge-count').textContent, '1 artículo');
  assert.equal(document.querySelector('[data-charge-total]').textContent, '$45.00');
  snapshot([coffee]);
  assert.equal(document.querySelector('#charge-count').textContent, '1 artículo');
  snapshot([{ ...coffee, stock: 19 }]);
  assert.equal(document.querySelector('#charge-count').textContent, '0 artículos');
  assert.match(document.querySelector('#charge-status').textContent, /catálogo cambió/);
  snapshot([]);
  assert.equal(document.querySelectorAll('[data-charge-product]').length, 0);
});
