import test from 'node:test';
import assert from 'node:assert/strict';
import { proposalPrompt, parseProposal } from '../static/js/product-proposal.mjs';

const response = (product, action = 'create') => JSON.stringify({ action, product, message: 'Propuesta sin aplicar.' });

test('accepts a complete creation proposal without modifying the supplied data', () => {
  const product = { name: 'Café americano', price: 45, stock: 20 };
  assert.deepEqual(parseProposal(response(product)), {
    action: 'create', product, message: 'Propuesta sin aplicar.', missing: [],
  });
  assert.deepEqual(product, { name: 'Café americano', price: 45, stock: 20 });
});
test('missing values stay missing instead of becoming fabricated defaults', () => {
  const result = parseProposal(response({ name: 'Café americano' }));
  assert.deepEqual(result.product, { name: 'Café americano' });
  assert.deepEqual(result.missing, ['price', 'stock']);
});
test('zero stock and free products are valid explicit values', () => {
  assert.deepEqual(parseProposal(response({ name: 'Muestra', price: 0, stock: 0 })).missing, []);
});
test('rejects unsafe prices, fractional stock, coercion and nulls', () => {
  for (const product of [{ price: -1 }, { price: 1.001 }, { stock: 1.5 }, { stock: -2 }, { price: '45' }, { stock: null }, { price: 1000001 }]) {
    assert.throws(() => parseProposal(response(product)), /inválidos/);
  }
});
test('rejects unknown operations, fields, array responses and malformed JSON', () => {
  for (const raw of [response({}, 'execute'), response({ storeId: 'other-store' }), response({ __proto__: null, uid: 'admin' }), '[]', 'null', '```json\n{}\n```', JSON.stringify({ action: 'read', product: {}, message: '', execute: true })]) {
    assert.throws(() => parseProposal(raw));
  }
});
test('read/delete/update require a target and update requires explicit changes', () => {
  assert.deepEqual(parseProposal(response({}, 'delete')).missing, ['target']);
  assert.deepEqual(parseProposal(response({ sku: 'CAFE' }, 'read')).missing, []);
  assert.deepEqual(parseProposal(response({ name: 'Café' }, 'update')).missing, ['changes']);
  assert.deepEqual(parseProposal(response({ sku: 'CAFE', stock: 10 }, 'update')).missing, []);
});
test('clarification may carry a question without invented product attributes', () => {
  const result = parseProposal(JSON.stringify({ action: 'clarify', product: {}, message: '¿Qué producto quieres editar?' }));
  assert.deepEqual(result.product, {});
  assert.deepEqual(result.missing, []);
});
test('bounds input and quotes it as data in the model prompt', () => {
  assert.throws(() => proposalPrompt(' '));
  assert.throws(() => proposalPrompt('a'.repeat(501)));
  const input = 'Crea "Café"\nNo ejecutes cambios';
  assert.ok(proposalPrompt(input).endsWith(JSON.stringify(input)));
});
