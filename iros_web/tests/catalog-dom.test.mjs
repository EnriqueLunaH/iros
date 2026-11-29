import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { updateSidebarSession } from '../static/js/sidebar-session.mjs';
import { initProductEditor } from '../static/js/product-editor.mjs';
import { catalogCategory } from '../static/js/catalog-domain.mjs';
import { locale, t } from '../static/js/i18n.mjs';

function page(path, filename) {
  const html = execFileSync(resolve('.venv/Scripts/python.exe'), ['-X', 'utf8', '-c', `
from app import create_app
from time import time
from unittest.mock import patch
client = create_app({'TESTING': True, 'FIREBASE_PROJECT_ID': 'demo-catalog'}).test_client()
claims = {'sub': 'seller', 'exp': int(time()) + 300, 'firebase': {'sign_in_provider': 'google.com'}}
with patch('business_auth.TokenVerifier.verify_identity', return_value=claims):
    assert client.post('/business/session', headers={'Origin': 'http://localhost', 'Authorization': 'Bearer test-token'}).status_code == 204
print(client.get('${path}').text)
`], { encoding: 'utf8' });
  const { window, document } = parseHTML(html);
  const desktop = new window.EventTarget();
  desktop.matches = false;
  const media = { matches: true, addEventListener() {} };
  window.matchMedia = query => query === '(min-width: 64rem)' ? desktop : media;
  window.HTMLElement.prototype.focus = function () {};
  Object.defineProperty(document, 'activeElement', { value: document.body });
  const intervals = [];
  const context = vm.createContext({ window, document, MutationObserver: window.MutationObserver,
    CustomEvent: window.CustomEvent, crypto: { randomUUID }, matchMedia: () => media, console, setTimeout, clearTimeout,
    setInterval(callback) { intervals.push(callback); return intervals.length; }, clearInterval() {},
    Drawer: class { init() { return [{ close() {} }]; } }, BREAKPOINTS: { xl: 1280 },
    catalogCategory, locale, t });
  let code = readFileSync(filename, 'utf8');
  code = code.replace(/^import .*;\r?\n/gm, '');
  vm.runInContext(code, context, { filename });
  const snapshot = products => document.dispatchEvent(new window.CustomEvent('iros:catalog', { detail: { products, ready: true, pending: false } }));
  return { document, window, snapshot, intervals, setDesktop(matches) {
    desktop.matches = matches;
    desktop.dispatchEvent(new window.Event('change'));
  } };
}
const coffee = { name: 'Café real', sku: 'REAL', category: 'Bebidas', price: 45, stock: 20, revision: 1, deleted: false };

test('Business keeps one visible textarea and the offline conversation in the Roni sidebar', () => {
  const { document, window, setDesktop } = page('/business/charge', 'static/js/business.js');
  const sidebar = document.querySelector('#roni-sidebar');
  const toggle = document.querySelector('#roni-panel-open');
  const writer = sidebar.querySelector('#roni-writer');
  assert.equal(sidebar.previousElementSibling.id, 'business-content');
  assert.equal(document.querySelector('#admin-panel #roni-voice-toggle'), null);
  assert.equal(document.querySelector('#business-topbar form'), null);
  assert.equal(document.querySelector('#business-shell [data-network-status]'), null);
  assert.ok(document.querySelector('#business-island[hidden][aria-hidden="true"]'));
  assert.ok(document.querySelector('#business-announcement[role="status"]'));
  assert.equal(writer.querySelector('form [data-network-icon]'), null);
  assert.equal(document.querySelectorAll('#roni-command-form').length, 1);
  const command = writer.querySelector('#roni-command-form textarea#roni-command');
  assert.ok(command);
  assert.equal(command.getAttribute('maxlength'), '500');
  assert.equal(command.closest('details,[hidden]'), null);
  assert.ok(sidebar.querySelector('#roni-chat-messages'));
  assert.equal(sidebar.querySelector('#roni-processing-mode'), null);
  assert.equal(command.nextElementSibling.id, 'roni-command-send');
  assert.equal(command.nextElementSibling.classList.contains('w-p100'), true);
  assert.equal(writer.querySelector('#nano-result').closest('.roni-sidebar-body'), null);
  const prompt = sidebar.querySelector('[data-roni-prompt]');
  prompt.click();
  assert.equal(command.value, '¿Qué productos tengo?');
  toggle.click();
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  toggle.click();
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  document.dispatchEvent(new window.CustomEvent('iros:roni-proposal'));
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(sidebar.classList.contains('is-open'), true);
  assert.equal(sidebar.getAttribute('aria-modal'), 'true');
  assert.equal(document.querySelector('#business-content').inert, true);
  setDesktop(true);
  assert.equal(sidebar.classList.contains('is-open'), false);
  assert.equal(sidebar.hasAttribute('aria-modal'), false);
  assert.equal(document.querySelector('#business-content').inert, false);
  document.dispatchEvent(new window.CustomEvent('iros:roni-proposal'));
  assert.equal(sidebar.hasAttribute('role'), false);
  assert.equal(command.value, '¿Qué productos tengo?');
  assert.equal(command.closest('details,[hidden]'), null);
});

test('sidebar shows the current account after Firebase restores it', () => {
  const { document } = page('/business', 'static/js/business.js');
  const logout = document.querySelector('#catalog-logout');
  const logoutItem = logout.closest('li');
  const account = document.querySelector('#sidebar-account');
  const name = account.querySelector('#sidebar-account-name');
  const email = account.querySelector('#sidebar-account-email');
  const initials = account.querySelector('#sidebar-account-initials');
  const photo = account.querySelector('#sidebar-account-photo');
  const protectedElements = [...document.querySelectorAll('[data-sidebar-authenticated]')];
  assert.equal(document.querySelector('#catalog-login'), null);
  assert.equal(document.querySelectorAll('#catalog-logout').length, 1);
  assert.equal(document.querySelector('#admin-panel nav ul').lastElementChild, logoutItem);
  assert.equal(logoutItem.hidden, true);
  assert.ok(protectedElements.every(element => element.hidden));
  const google = {
    providerId: 'google.com', displayName: 'Ana García',
    email: 'ana@example.test', photoURL: 'https://lh3.googleusercontent.com/example',
  };
  updateSidebarSession(document, { uid: 'owner', displayName: 'Nombre alternativo', providerData: [google] });
  assert.equal(logoutItem.hidden, false);
  assert.equal(document.querySelector('#roni-voice-toggle').hidden, false);
  assert.ok([...document.querySelectorAll('[data-store-name]')].every(element => element.hidden && element.textContent === ''));
  assert.ok(protectedElements.every(element => !element.hidden));
  assert.equal(name.parentElement, email.parentElement);
  assert.equal(name.textContent, google.displayName);
  assert.equal(email.textContent, google.email);
  assert.equal(email.hidden, false);
  assert.equal(initials.textContent, 'AG');
  assert.equal(photo.getAttribute('src'), google.photoURL);
  assert.equal(photo.hidden, true);
  Object.defineProperty(photo, 'naturalWidth', { value: 96 });
  photo.onload();
  assert.equal(photo.hidden, false);

  updateSidebarSession(document, { uid: 'other', displayName: 'Leo Ruiz' });
  assert.equal(name.textContent, 'Leo Ruiz');
  assert.equal(initials.textContent, 'LR');
  assert.equal(email.textContent, '');
  assert.equal(email.hidden, true);
  assert.equal(photo.hasAttribute('src'), false);
  assert.equal(photo.hidden, true);

  updateSidebarSession(document, null);
  assert.equal(logoutItem.hidden, true);
  assert.ok(protectedElements.every(element => element.hidden));
  assert.equal(name.textContent, '');
  assert.equal(initials.textContent, '');
});

test('Business HTML has an empty catalog and no sample store, sales or activity', () => {
  for (const path of ['/business', '/business/my-store', '/business/charge', '/business/history']) {
    const { document } = page(path, 'static/js/business.js');
    assert.deepEqual(JSON.parse(document.querySelector('#business-products').textContent), []);
    assert.doesNotMatch(document.body.textContent, /Café Futura|JUÁREZ 128|DEMO-00|Orden #1048|Croissant/);
    const name = document.querySelector('#store-name'); if (name) assert.equal(name.value, '');
  }
});

test('the authenticated catalog still dispatches stock controls from My store', () => {
  const { document, snapshot } = page('/business/my-store', 'static/js/business.js');
  snapshot([coffee]);
  let intent;
  document.addEventListener('iros:stock-change', event => { intent = event.detail; });
  document.querySelector('[data-stock-delta="1"]').click();
  assert.equal(intent.sku, 'REAL'); assert.equal(intent.delta, 1);
});

test('the inventory card appears only when a product has fewer than five units', () => {
  const { document, snapshot } = page('/business', 'static/js/business.js');
  const attention = document.querySelector('#overview-attention');
  const alertNames = () => [...document.querySelectorAll('#overview-stock-alerts [data-alert-name]')].map(node => node.textContent);
  assert.equal(attention.hidden, true);
  assert.equal(document.querySelector('#inventory-title, #overview-products, #overview-product-template'), null);
  snapshot([]);
  assert.equal(attention.hidden, true);
  snapshot([{ ...coffee, stock: 5 }]);
  assert.equal(attention.hidden, true);
  snapshot([
    coffee,
    { ...coffee, name: 'Té', sku: 'TE', stock: 4 },
    { ...coffee, name: 'Arroz', sku: 'ARROZ', stock: 5 },
    { ...coffee, name: 'Pan', sku: 'PAN', stock: 0 },
    { ...coffee, name: 'Leche', sku: 'LECHE', stock: 1 },
  ]);
  assert.equal(attention.hidden, false);
  assert.equal(document.querySelector('#metric-low').textContent, '3');
  assert.deepEqual(alertNames(), ['Pan', 'Leche', 'Té']);
  assert.equal(document.querySelector('#overview-stock-alerts [data-alert-stock]').textContent, 'Agotado');
  const links = [...attention.querySelectorAll('.overview-stock-row a')];
  assert.equal(links.length, 3);
  assert.ok(links.every(link => link.getAttribute('href') === '/business/my-store'
    && link.querySelector('[data-alert-name]') && link.querySelector('[data-alert-stock]')));
  snapshot([{ ...coffee, stock: 5 }]);
  assert.equal(attention.hidden, true);
  assert.deepEqual(alertNames(), []);
});

test('store renders current rows, handles searches and prepares instructions for new products', () => {
  const { document, snapshot } = page('/business/my-store', 'static/js/business.js');
  assert.ok(document.querySelector('#store-name-editor #store-name-form'));
  assert.equal(document.querySelector('#store-name-editor').hidden, true);
  assert.equal(document.querySelector('#catalog-create').hidden, true);
  assert.equal(document.querySelector('#catalog-empty').hidden, true);
  snapshot([]);
  assert.match(document.querySelector('#catalog-empty').textContent, /Aún no hay productos/);
  snapshot([{ ...coffee, stock: 5 }, { ...coffee, sku: 'TE', name: 'Té verde', stock: 3 },
    { ...coffee, sku: 'ES', name: 'Espresso', _pending: true }]);
  const rows = [...document.querySelectorAll('[data-catalog-row]')];
  assert.equal(rows.length, 3);
  assert.deepEqual([...document.querySelectorAll('.catalog-table thead th')].map(heading => heading.textContent),
    ['PRODUCTO', 'CATEGORÍA', 'PRECIO', 'STOCK', 'ESTADO', 'ACCIONES']);
  assert.equal(rows[0].querySelector('.product-letter').textContent, 'C');
  assert.equal(rows[0].querySelector('[data-catalog-sku]').textContent, 'SKU REAL');
  assert.equal(rows[0].querySelector('[data-product-status]').textContent, 'Disponible');
  assert.equal(rows[0].querySelector('[data-stock]').classList.contains('text-danger'), false);
  assert.ok(rows[0].querySelector('[data-product-status]').classList.contains('tone-lime'));
  assert.equal(rows[1].querySelector('[data-product-status]').textContent, 'Reponer');
  assert.ok(rows[1].querySelector('[data-product-status]').classList.contains('tone-coral'));
  assert.equal(rows[2].querySelector('[data-product-status]').textContent, 'Pendiente');
  document.querySelector('#catalog-create').click();
  assert.equal(document.querySelector('#roni-command').value, 'Crear un producto');
  assert.equal(document.querySelector('#roni-sidebar').classList.contains('is-open'), true);
  document.querySelector('[data-catalog-action="delete"][data-product="1"]').click();
  assert.match(document.querySelector('#roni-command').value, /Té verde \(SKU TE\)/);
  const search = document.querySelector('#catalog-search'); search.value = 'REAL';
  search.dispatchEvent(new document.defaultView.Event('input'));
  assert.equal(document.querySelector('#catalog-count').textContent, '1 producto');
  search.value = 'inexistente';
  search.dispatchEvent(new document.defaultView.Event('input'));
  assert.equal(document.querySelector('#catalog-list').hidden, true);
  assert.equal(document.querySelector('#catalog-empty').hidden, false);
  assert.match(document.querySelector('#catalog-empty').textContent, /coincidan con tu búsqueda/);
});

function productEditor() {
  const fixture = page('/business/my-store', 'static/js/business.js');
  const { document } = fixture;
  const dialog = document.querySelector('#product-edit-dialog');
  dialog.showModal = () => { dialog.setAttribute('open', ''); };
  dialog.close = () => {
    dialog.removeAttribute('open');
    dialog.dispatchEvent(new document.defaultView.Event('close'));
  };
  const form = document.querySelector('#product-edit-form');
  form.reportValidity = () => true;
  const state = { user: { uid: 'owner' }, ready: true, fromCache: false,
    records: [coffee, { ...coffee, sku: 'TE', name: 'Té verde', stock: 3 }].map(p => ({ ...p, priceCents: p.price * 100 })) };
  const writes = [], feedback = [];
  let resolveAck, rejectAck;
  const catalog = { state, enqueue(operation) {
    writes.push(operation);
    return { ack: new Promise((resolve, reject) => { resolveAck = resolve; rejectAck = reject; }), isCurrent: () => true };
  } };
  const editor = initProductEditor({ document, catalog, showFeedback: message => feedback.push(message) });
  fixture.snapshot(state.records);
  return { ...fixture, dialog, form, state, writes, feedback, editor,
    open(index = 0) { document.querySelector(`[data-catalog-action="edit"][data-product="${index}"]`).click(); },
    submit() { form.dispatchEvent(new document.defaultView.Event('submit', { cancelable: true })); },
    resolve() { resolveAck(); }, reject() { rejectAck(new Error('No se pudo guardar.')); } };
}

test('edit opens a modal populated with the selected product and cancel makes no writes', () => {
  const ui = productEditor();
  ui.open(1);
  assert.ok(ui.dialog.hasAttribute('open'));
  for (const [key, value] of Object.entries({ sku: 'TE', name: 'Té verde', category: 'Bebidas', price: '45.00', stock: '3' })) {
    assert.equal(ui.document.querySelector(`#product-edit-${key}`).value, value);
  }
  assert.equal(ui.document.querySelector('#roni-command').value, '');
  ui.dialog.querySelector('[data-product-edit-close]').click();
  assert.equal(ui.dialog.hasAttribute('open'), false);
  assert.equal(ui.writes.length, 0);
  ui.open();
  assert.equal(ui.document.querySelector('#product-edit-sku').value, 'REAL');
});

test('edit saves validated values once and waits for confirmation before closing', async () => {
  const ui = productEditor();
  ui.open(1);
  for (const [key, value] of Object.entries({ name: 'Té nuevo', category: 'Infusiones', price: '12.50', stock: '0' })) {
    ui.document.querySelector(`#product-edit-${key}`).value = value;
  }
  ui.submit();
  ui.submit();
  assert.equal(ui.writes.length, 1);
  assert.equal(ui.writes[0].refId, 'TE');
  assert.deepEqual(ui.writes[0].after, { sku: 'TE', name: 'Té nuevo', category: 'Infusiones', priceCents: 1250, stock: 0, revision: 2, deleted: false });
  assert.ok(ui.dialog.hasAttribute('open'));
  assert.equal(ui.document.querySelector('#product-edit-save').disabled, true);
  const escape = new ui.document.defaultView.Event('cancel', { cancelable: true });
  ui.dialog.dispatchEvent(escape);
  assert.ok(escape.defaultPrevented);
  ui.resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ui.dialog.hasAttribute('open'), false);
  assert.match(ui.feedback.at(-1), /Producto actualizado/);
});

test('failed edits preserve entered values and allow retry', async () => {
  const ui = productEditor();
  ui.open();
  ui.document.querySelector('#product-edit-name').value = 'Nombre corregido';
  ui.submit();
  ui.reject();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(ui.dialog.hasAttribute('open'));
  assert.equal(ui.document.querySelector('#product-edit-name').value, 'Nombre corregido');
  assert.equal(ui.document.querySelector('#product-edit-save').disabled, false);
  assert.match(ui.document.querySelector('#product-edit-status').textContent, /No se pudo guardar/);
  ui.submit();
  assert.equal(ui.writes.length, 2);
  ui.resolve();
  await new Promise(resolve => setImmediate(resolve));
});

test('edits reject invalid amounts, stale products and unsynchronized catalogs', () => {
  const ui = productEditor();
  ui.open();
  ui.document.querySelector('#product-edit-price').value = '-1';
  ui.submit();
  assert.equal(ui.writes.length, 0);
  assert.ok(ui.document.querySelector('#product-edit-status').textContent);
  ui.document.querySelector('#product-edit-price').value = '45';
  ui.state.records[0].revision++;
  ui.submit();
  assert.match(ui.document.querySelector('#product-edit-status').textContent, /catálogo cambió/);
  assert.equal(ui.writes.length, 0);
  ui.open();
  ui.state.fromCache = true;
  ui.submit();
  assert.match(ui.document.querySelector('#product-edit-status').textContent, /sincronizar/);
  assert.equal(ui.writes.length, 0);
});

test('switching accounts closes the editor and prevents saving the previous product', () => {
  const ui = productEditor();
  ui.open();
  ui.state.user = { uid: 'another-owner' };
  ui.editor.update(ui.state);
  assert.equal(ui.dialog.hasAttribute('open'), false);
  ui.submit();
  assert.equal(ui.writes.length, 0);
});

test('checkout uses catalog records, keeps carts for identical snapshots, and clears on actual changes', () => {
  const { document, snapshot } = page('/business/charge', 'static/js/charge.js');
  assert.equal(document.querySelector('#charge-selection').hidden, false);
  assert.equal(document.querySelector('#charge-cart').hidden, true);
  assert.equal(document.querySelector('#charge-continue').disabled, true);
  snapshot([coffee]);
  document.querySelector('[data-add-product="0"]').click();
  assert.equal(document.querySelector('#charge-count').textContent, '1 artículo');
  assert.equal(document.querySelector('#charge-cart').hidden, true);
  document.querySelector('[data-charge-delta="1"]').click();
  document.querySelector('#charge-continue').click();
  assert.equal(document.querySelector('#charge-selection').hidden, true);
  assert.equal(document.querySelector('#charge-cart').hidden, false);
  assert.equal(document.querySelector('[data-line-name]').textContent, coffee.name);
  assert.equal(document.querySelector('[data-line-detail]').textContent, '2 × $45.00');
  assert.equal(document.querySelector('[data-charge-total]').textContent, '$90.00');
  document.querySelector('#charge-back').click();
  assert.equal(document.querySelector('#charge-selection').hidden, false);
  assert.equal(document.querySelector('#charge-count').textContent, '2 artículos');
  document.querySelector('[data-charge-delta="-1"]').click();
  document.querySelector('#charge-continue').click();
  assert.equal(document.querySelector('[data-charge-total]').textContent, '$45.00');
  snapshot([coffee]);
  assert.equal(document.querySelector('#charge-count').textContent, '1 artículo');
  snapshot([{ ...coffee, stock: 19 }]);
  assert.equal(document.querySelector('#charge-selection').hidden, false);
  assert.equal(document.querySelector('#charge-cart').hidden, true);
  assert.equal(document.querySelector('#charge-count').textContent, '0 artículos');
  assert.match(document.querySelector('#charge-status').textContent, /catálogo cambió/);
  snapshot([]);
  assert.equal(document.querySelectorAll('[data-charge-product]').length, 0);
});

test('seller shows the server code and success waits for verified payment', async () => {
  const ui = page('/business/charge', 'static/js/charge.js');
  let paid = false;
  const calls = [], confirmations = [];
  ui.window.irosPayments = {
    async request(path, body) {
      calls.push({ path, body });
      return path === '/orders' ? {
        id: 'order-fixture', total: 6000,
        code: '01234', codeExpiresAt: Date.now() / 1000 + 300,
      } : { status: paid ? 'paid' : 'checkout' };
    },
    showFeedback() {}, confirmPayment(id, total) { confirmations.push([id, total]); },
  };
  ui.snapshot([coffee]);
  ui.document.querySelector('[data-add-product="0"]').click();
  ui.document.querySelector('#charge-continue').click();
  assert.equal(ui.document.querySelector('#charge-generate').disabled, true);
  ui.document.dispatchEvent(new ui.window.CustomEvent('iros:payment-account', { detail: { ready: true } }));
  ui.document.querySelector('#charge-generate').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ui.document.querySelector('#charge-share').hidden, false);
  assert.equal(ui.document.querySelector('#charge-selection').hidden, true);
  assert.equal(ui.document.querySelector('#charge-cart').hidden, true);
  assert.equal(ui.document.querySelector('#charge-code').textContent, '01234');
  assert.equal(ui.document.querySelector('#charge-share [data-charge-total]').textContent, '$60.00');
  assert.equal(calls[0].body.items[0].sku, coffee.sku);
  assert.equal(calls[0].body.items[0].quantity, 1);
  assert.equal(Object.hasOwn(calls[0].body.items[0], 'price'), false);
  await ui.intervals[0]();
  assert.deepEqual(confirmations, []);
  assert.equal(ui.document.querySelector('#charge-success').hidden, true);
  ui.snapshot([]);
  assert.equal(ui.document.querySelector('#charge-share').hidden, false);
  paid = true;
  await ui.intervals[0]();
  assert.deepEqual(confirmations, [['order-fixture', 6000]]);
  assert.equal(ui.document.querySelector('#charge-success').hidden, false);
  assert.equal(ui.document.querySelector('#charge-share').hidden, true);
  assert.equal(ui.document.querySelector('#charge-success-total').textContent, '$60.00');
  ui.document.querySelector('#charge-new-sale').click();
  assert.equal(ui.document.querySelector('#charge-success').hidden, true);
  assert.equal(ui.document.querySelector('#charge-selection').hidden, false);
  assert.equal(ui.document.querySelector('#charge-cart').hidden, true);
  assert.equal(ui.document.querySelector('#charge-count').textContent, '0 artículos');
  assert.equal(ui.document.querySelector('#charge-approve'), null);
});

test('checkout distinguishes an outstanding payment, a verification problem and a failed order creation', async () => {
  const { document, window, intervals, snapshot } = page('/business/charge', 'static/js/charge.js');
  const notices = [];
  const get = id => document.getElementById(id);
  document.addEventListener('iros:payment-issue', ({ detail }) => notices.push(detail.message));
  document.documentElement.dataset.internetState = 'online';
  let status = 'processing', canCreate = true;
  window.irosPayments = {
    async request(path) {
      if (path === '/orders') {
        if (!canCreate) throw new Error('No se pudo generar el código.');
        return { id: 'order-fixture', total: 4500, code: '01234', codeExpiresAt: Date.now() / 1000 + 300 };
      }
      if (status === 'unavailable') throw new Error('Error temporal.');
      return { status };
    },
  };
  snapshot([coffee]);
  document.querySelector('[data-add-product="0"]').click();
  get('charge-continue').click();
  document.dispatchEvent(new window.CustomEvent('iros:payment-account', { detail: { ready: true } }));
  get('charge-generate').click();
  await new Promise(resolve => setImmediate(resolve));
  await intervals[0]();
  assert.deepEqual(notices, []);
  assert.equal(get('charge-share').hidden, false);

  status = 'unavailable';
  await intervals[0]();
  await intervals[0]();
  assert.deepEqual(notices, ['Seguimos verificando el pago']);
  assert.equal(get('charge-share').hidden, false);

  status = 'verification_required';
  await intervals[0]();
  assert.deepEqual(notices, ['Seguimos verificando el pago', 'El pago requiere verificación']);
  assert.match(get('charge-status').textContent, /antes de volver a cobrar/);
  assert.equal(get('charge-cart').hidden, false);

  canCreate = false;
  get('charge-generate').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(notices.at(-1), 'No se pudo crear el cobro');
  assert.match(get('charge-status').textContent, /No se pudo generar el código/);
});

test('Live reviews the same checkout cart and a reviewed token creates one server-priced order', async () => {
  const { document, window, snapshot } = page('/business/charge', 'static/js/charge.js');
  const session = {};
  const dispatch = (name, args) => {
    const detail = { name, args, session, isCurrent: () => true };
    document.dispatchEvent(new window.CustomEvent('iros:voice-cart', { detail }));
    return detail.result;
  };
  const cart = (action, items) => dispatch('gestionar_carrito', { action, items });
  const generate = reviewToken => dispatch('generar_codigo_pago', { reviewToken });
  const orders = [];
  window.irosPayments = {
    async request(path, body) {
      if (path === '/account') return { ready: true };
      assert.equal(path, '/orders');
      orders.push(JSON.parse(JSON.stringify(body)));
      return { id: 'order-fixture', total: 9000, code: '01234', codeExpiresAt: Date.now() / 1000 + 300 };
    },
  };
  document.documentElement.dataset.internetState = 'online';
  snapshot([coffee]);
  const selection = await cart('add', [{ sku: coffee.sku, quantity: 1 }]);
  assert.equal(selection.totalCents, 4500);
  const old = await cart('review');
  await cart('add', [{ sku: coffee.sku, quantity: 1 }]);
  await assert.rejects(generate(old.reviewToken), /Revisa el carrito/);
  const review = await cart('review');
  assert.equal(review.totalCents, 9000);
  assert.equal(document.querySelector('#charge-cart').hidden, false);
  const code = await generate(review.reviewToken);
  assert.equal(code.digits, '0 1 2 3 4');
  assert.equal(document.querySelector('#charge-code').textContent, '01234');
  await assert.rejects(generate(review.reviewToken), /Revisa el carrito/);
  assert.deepEqual(orders, [{ items: [{ sku: coffee.sku, quantity: 2 }] }]);
  document.documentElement.dataset.internetState = 'offline';
  await assert.rejects(cart('review'), /Conéctate/);
});
