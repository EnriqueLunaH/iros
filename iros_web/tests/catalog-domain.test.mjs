import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareOperation, assertFresh, validateProduct } from '../static/js/catalog-domain.mjs';
const coffee = { name: 'Café americano', sku: 'CAFE', category: 'Bebidas', priceCents: 4500, stock: 20, revision: 1, deleted: false };
const proposal = (action, product) => ({ action, product, message: '' });

test('create generates a stable SKU and stores integer cents, including zero stock', () => {
  const op = prepareOperation(proposal('create', { name: 'Té', price: 12.50, stock: 0 }), [], () => 'TE-1');
  assert.equal(op.after.sku, 'TE-1'); assert.equal(op.after.priceCents, 1250); assert.equal(op.after.stock, 0);
  assert.equal(op.after.category, 'Sin categoría'); assert.equal(op.after.revision, 1);
  assert.doesNotThrow(() => assertFresh(op, []));
  assert.throws(() => assertFresh(op, [op.after]), /cambió/);
});
test('read lists or matches products without returning archived products', () => {
  const archived = { ...coffee, sku: 'OLD', deleted: true };
  assert.equal(prepareOperation(proposal('read', {}), [coffee, archived]).products.length, 1);
  assert.equal(prepareOperation(proposal('read', { name: 'cafe americano' }), [coffee]).products[0].sku, 'CAFE');
  assert.equal(prepareOperation(proposal('read', { sku: 'OTHER' }), [coffee]).products.length, 0);
});
test('update preserves identity and changes only explicit attributes', () => {
  const op = prepareOperation(proposal('update', { sku: 'CAFE', price: 50, newName: 'Café grande' }), [coffee]);
  assert.equal(op.after.priceCents, 5000); assert.equal(op.after.stock, 20); assert.equal(op.after.revision, 2);
  assert.equal(op.after.name, 'Café grande'); assert.equal(op.after.sku, 'CAFE'); assert.equal(coffee.name, 'Café americano');
});
test('delete archives only the exact matched product', () => {
  const op = prepareOperation(proposal('delete', { sku: 'CAFE' }), [coffee]);
  assert.equal(op.after.deleted, true); assert.equal(op.before.deleted, false); assert.equal(op.after.revision, 2);
  assert.throws(() => prepareOperation(proposal('delete', { name: 'Café' }), [coffee]), /No encontré/);
  assert.throws(() => prepareOperation(proposal('delete', { name: coffee.name }), [coffee, { ...coffee, sku: 'CAFE2' }]), /más de un/);
});
test('conflicting name and SKU do not select a different product', () => {
  assert.throws(() => prepareOperation(proposal('update', { sku: 'CAFE', name: 'Otro', stock: 10 }), [coffee]), /No encontré/);
});
test('confirmation rejects stale, removed and duplicate records', () => {
  const op = prepareOperation(proposal('update', { sku: 'CAFE', stock: 8 }), [coffee]);
  assert.doesNotThrow(() => assertFresh(op, [coffee]));
  for (const records of [[], [{ ...coffee, revision: 2 }], [{ ...coffee, deleted: true }]]) assert.throws(() => assertFresh(op, records));
  assert.throws(() => prepareOperation(proposal('create', { name: 'Nuevo', sku: 'CAFE', price: 5, stock: 1 }), [coffee]), /SKU/);
});
test('missing data, malformed SKUs and invalid stock are rejected', () => {
  assert.throws(() => prepareOperation(proposal('create', { name: 'Té' }), []), /Faltan/);
  assert.throws(() => prepareOperation(proposal('create', { name: 'Té', sku: '../escape', price: 1, stock: 2 }), []), /SKU/);
  assert.throws(() => validateProduct({ ...coffee, stock: -1 }));
  assert.throws(() => validateProduct({ ...coffee, priceCents: 1.5 }));
});
