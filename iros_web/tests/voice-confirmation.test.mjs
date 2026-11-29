import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { catalogCategory, prepareOperation, assertFresh, validateProduct } from '../static/js/catalog-domain.mjs';
import { locale, t } from '../static/js/i18n.mjs';
import { profileView } from '../static/js/store-profile.mjs';
import { initProductEditor } from '../static/js/product-editor.mjs';
import { parseProposal } from '../static/js/product-proposal.mjs';
import { updateSidebarSession } from '../static/js/sidebar-session.mjs';
import { webcrypto } from 'node:crypto';

const product = { name: 'Americano', sku: 'CAFE', category: 'Bebidas', priceCents: 4500, stock: 20, deleted: false, revision: 1 };
function fixture() {
  const ids = ['catalog-logout','catalog-account-status','nano-apply','nano-dismiss','nano-changes','nano-proposal-note','business-products','store-name','nano-source','nano-result','nano-proposal-title','nano-proposal-product'];
  const { document } = parseHTML('<html><body>' + ids.map(id => `<div id="${id}"></div>`).join('') + '</body></html>');
  let handlers, resolve, reject, writes = [];
  const client = { state: { user: { uid: 'owner' }, records: [structuredClone(product)], ready: true, pending: false },
    enqueue(op) { assertFresh(op, client.state.records); writes.push(op); return {
      ack: new Promise((yes, no) => { resolve = yes; reject = no; }), isCurrent: () => !!client.state.user,
    }; } };
  const context = vm.createContext({ document, CustomEvent: document.defaultView.CustomEvent, catalogCategory, prepareOperation, parseProposal, locale, t,
    updateSidebarSession, profileView, initProductEditor, structuredClone, crypto: webcrypto, queueMicrotask,
    catalogError: error => error.message, createCatalog(options) { handlers = options; return client; } });
  const code = readFileSync('static/js/catalog-ui.js','utf8').replace(/^import .*;\r?\n/gm,'').replace('export function','function');
  vm.runInContext(code, context);
  const messages = [];
  context.onProposalStatus = message => messages.push(message);
  const ui = vm.runInContext('initCatalog({showFeedback(){}, onProposalStatus})', context);
  handlers.onChange(client.state);
  const outcomes = [];
  return { ui, document, client, writes, outcomes, messages, review: proposal => ui.review(proposal, { onResult: result => outcomes.push(result) }),
    click: id => document.querySelector(id).click(), resolve: () => resolve(), reject: () => reject(Error('permission-denied')),
    notify: () => handlers.onChange(client.state) };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

async function firestoreFixture() {
  let onAuth;
  const listeners = new Map();
  const requests = [];
  const syncs = [];
  const auth = { currentUser: null };
  const write = (path, data) => new Promise((resolve, reject) => requests.push({ path, data, resolve, reject }));
  const source = readFileSync('static/js/catalog-client.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
  const context = vm.createContext({
    t, language: 'es', assertFresh, validateProduct, window: { addEventListener() {} },
    getFirebaseContext: async () => ({ app: {} }), getAuth: () => auth, getFirestore: () => ({}),
    onAuthStateChanged: (_, callback) => { onAuth = callback; },
    collection: (_, ...parts) => parts.join('/'), doc: (_, ...parts) => parts.join('/'),
    onSnapshot(path, _, callback) { listeners.set(path, callback); return () => listeners.delete(path); },
    serverTimestamp: () => 'timestamp', setDoc: write, updateDoc: write,
    onSync: status => syncs.push({ ...status }), onError: error => assert.fail(error),
  });
  const catalog = vm.runInContext(source + '\ncreateCatalog({ onChange() {}, onSync, onError })', context);
  await flush();
  const account = uid => { auth.currentUser = { uid }; onAuth(auth.currentUser); };
  account('owner');
  return { catalog, requests, syncs, account, snapshot(records, fromCache) {
    listeners.get(`stores/${auth.currentUser.uid}/products`)({ metadata: { fromCache, hasPendingWrites: false },
      docs: records.map(record => ({ data: () => record, metadata: { hasPendingWrites: false } })) });
  } };
}

test('an initialized empty catalog supports offline creation, sequential editing and archival', async () => {
  const f = await firestoreFixture();
  const offline = { offline: true, allowPending: true };
  f.snapshot([], true);
  assert.equal(f.catalog.state.ready, false);
  f.snapshot([], false);
  f.snapshot([], true);
  assert.equal(f.catalog.state.ready, true);
  const enqueue = (action, product) => f.catalog.enqueue(prepareOperation({ action, product, message: '' }, f.catalog.state.records), offline);
  const created = enqueue('create', { sku: 'CAFE', name: 'Americano', price: 45, stock: 20 });
  assert.equal(f.catalog.state.records[0]._pending, true);
  const edited = enqueue('update', { sku: 'CAFE', price: 50 });
  assert.equal(f.catalog.state.records[0].priceCents, 5000);
  const archived = enqueue('delete', { sku: 'CAFE' });
  assert.equal(f.catalog.state.records[0].deleted, true);
  for (const [index, queued] of [created, edited, archived].entries()) {
    await flush();
    assert.equal(f.requests.length, index + 1);
    assert.equal(f.requests[index].path, 'stores/owner/products/CAFE');
    assert.equal(f.requests[index].data.revision, index + 1);
    assert.deepEqual(f.syncs, []);
    f.requests[index].resolve();
    await queued.ack;
  }
  assert.deepEqual(f.syncs, [{ uid: 'owner', success: true }]);
  assert.equal(f.catalog.state.pending, false);
});

test('cloud rejection stops dependent writes and never announces a successful sync', async () => {
  const f = await firestoreFixture();
  f.snapshot([product], false);
  const options = { offline: true, allowPending: true };
  const edits = [10, 5].map(stock => f.catalog.enqueue(prepareOperation({
    action: 'update', product: { sku: 'CAFE', stock }, message: '',
  }, f.catalog.state.records), options));
  const outcomes = Promise.allSettled(edits.map(edit => edit.ack));
  await flush();
  f.requests[0].reject(new Error('permission-denied'));
  assert.deepEqual((await outcomes).map(outcome => outcome.status), ['rejected', 'rejected']);
  assert.equal(f.requests.length, 1);
  assert.equal(f.catalog.state.records[0].stock, 20);
  assert.deepEqual(f.syncs, [{ uid: 'owner', success: false }]);
});

test('an account change isolates queued edits and notifications from the next seller', async () => {
  const f = await firestoreFixture();
  f.snapshot([product], false);
  const operation = prepareOperation({ action: 'delete', product: { sku: 'CAFE' }, message: '' }, f.catalog.state.records);
  const queued = f.catalog.enqueue(operation, { offline: true });
  await flush();
  f.account('other');
  f.snapshot([], false);
  f.requests[0].resolve();
  await queued.ack;
  assert.equal(queued.isCurrent(), false);
  assert.equal(f.catalog.state.records.length, 0);
  assert.deepEqual(f.syncs, []);
});

test('a proposal waits for the initial catalog and then still requires explicit confirmation', async () => {
  const f=fixture(); f.client.state.ready=false; f.client.state.fromCache=true; f.notify();
  f.review({action:'create',product:{name:'Offline latte',price:45,stock:20},message:'Propuesta'});
  assert.equal(f.outcomes.at(-1).status,'awaiting_connection');
  assert.equal(f.writes.length,0);
  f.client.state.ready=true; f.client.state.fromCache=false; f.notify(); await flush();
  assert.equal(f.outcomes.at(-1).status,'awaiting_confirmation');assert.equal(f.writes.length,0);
  f.click('#nano-apply');f.resolve();await flush();assert.equal(f.outcomes.at(-1).status,'confirmed');
});

test('a reviewed revision is preserved across reconnection and cannot overwrite a newer product', () => {
  const f = fixture();
  f.client.state.fromCache = true;
  f.notify();
  f.review({ action: 'update', product: { sku: 'CAFE', price: 50 }, message: 'Propuesta' });
  f.client.state.records[0].revision = 2;
  f.client.state.fromCache = false;
  f.notify();
  f.click('#nano-apply');
  assert.equal(f.writes.length, 0);
  assert.equal(f.outcomes.at(-1).status, 'rejected');
});

test('account changes discard disconnected drafts instead of transferring them', async () => {
  const f=fixture();f.client.state.fromCache=true;f.notify();
  f.review({action:'delete',product:{sku:'CAFE'},message:'Propuesta'});
  f.client.state.user={uid:'other'};f.notify();
  f.client.state.fromCache=false;f.notify();await flush();f.click('#nano-apply');
  assert.equal(f.writes.length,0);assert.equal(f.outcomes.at(-1).status,'discarded');
});

test('voice creation previews, waits for a click and speaks success only after Firestore acknowledgement', async () => {
  const f = fixture();
  f.review({ action:'create', product:{name:'Latte',price:45,stock:20}, message:'Propuesta' });
  assert.equal(f.outcomes[0].status,'awaiting_confirmation');
  assert.equal(f.writes.length,0);
  assert.equal(f.document.querySelector('#nano-result').hidden,false);
  assert.equal(f.document.querySelector('#nano-source').textContent,'En la nube');
  f.click('#nano-apply'); f.click('#nano-apply');
  assert.equal(f.writes.length,1);
  assert.equal(f.document.querySelector('#nano-result').hidden, true);
  assert.match(f.messages.at(-1), /Esperando confirmación/);
  assert.ok(!f.outcomes.some(r => r.status==='confirmed'));
  f.resolve(); await flush();
  assert.equal(f.outcomes.at(-1).status,'confirmed');
  assert.equal(f.outcomes.at(-1).product.stock,20);
  assert.match(f.messages.at(-1), /Cambio guardado/);
});

test('voice edits and archives use the existing validated confirmation path', async () => {
  for(const action of ['update','delete']) {
    const f = fixture(); f.review({action,product:{sku:'CAFE',...(action==='update'?{price:50}:{})},message:'Propuesta'});
    assert.equal(f.writes.length,0); f.click('#nano-apply');
    assert.equal(f.writes[0].after.deleted,action==='delete');
    f.resolve(); await flush(); assert.equal(f.outcomes.at(-1).action,action);
  }
});

test('discarding and changing accounts never write', () => {
  for(const stop of ['discard','account']) {
    const f=fixture(); f.review({action:'delete',product:{sku:'CAFE'},message:'Propuesta'});
    if(stop==='discard') f.click('#nano-dismiss');
    else { f.client.state.user=null; f.notify(); }
    f.click('#nano-apply'); assert.equal(f.writes.length,0); assert.equal(f.outcomes.at(-1).status,'discarded');
  }
});

test('a cached read preserves the proposal, which can be approved offline', async () => {
  const f = fixture();
  f.review({ action: 'update', product: { sku: 'CAFE', price: 50 }, message: 'Propuesta' });
  f.client.state.fromCache = true;
  f.notify();
  const pending = f.ui.pendingProposal;
  assert.equal(pending.action, 'update');
  assert.equal(pending.product.sku, 'CAFE');
  const answer = f.ui.readLocal({ action: 'read', product: { sku: 'CAFE' }, message: '' });
  assert.match(answer.text, /Encontré un producto/);
  assert.equal(answer.catalog.cached, true);
  assert.equal(answer.catalog.products[0].name, 'Americano');
  assert.equal(answer.catalog.products[0].priceCents, 4500);
  assert.equal(answer.catalog.products[0].stock, 20);
  f.click('#nano-apply');
  assert.equal(f.writes.length, 1);
  assert.equal(f.ui.busy, false);
  assert.match(f.messages.at(-1), /aplicado en esta pestaña/);
  assert.equal(f.outcomes.at(-1).status, 'awaiting_confirmation');
  f.resolve();
  await flush();
  assert.equal(f.outcomes.at(-1).status, 'confirmed');
});

test('stale records, malformed proposals and denied writes cannot announce success', async () => {
  const f=fixture(); f.review({action:'update',product:{sku:'CAFE',stock:10},message:'Propuesta'});
  f.client.state.records[0].revision++; f.click('#nano-apply'); assert.equal(f.writes.length,0);
  assert.equal(f.outcomes.at(-1).status,'rejected');
  f.review({action:'delete',product:{sku:'CAFE'},message:'Propuesta'}); f.click('#nano-apply');
  f.reject(); await flush(); assert.equal(f.outcomes.at(-1).status,'rejected');
  f.review({action:'create',product:{name:'Incomplete'},message:'Propuesta'});
  assert.equal(f.outcomes.at(-1).status,'rejected');
  assert.ok(!f.outcomes.some(r => r.status==='confirmed'));
});
