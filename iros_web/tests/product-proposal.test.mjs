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
test('creation recovers a leading quantity when the instruction gives no separate stock', () => {
  const name = 'Refresco Coca-Cola de un litro';
  const result = parseProposal(response({ name }), 'Agrega cuatro refrescos de un litro de Coca-Cola, el precio es de 20 PESOS');
  assert.deepEqual(result.product, { name, price: 20, stock: 4 });
  assert.deepEqual(result.missing, []);
});
test('explicit stock wins over the quantity in the opening phrase', () => {
  const name = 'Refresco Coca-Cola de un litro';
  const result = parseProposal(response({ name, stock: 4 }), 'Agrega cuatro refrescos de un litro de Coca-Cola, el precio es de 20 PESOS y hay 10 en existencía');
  assert.deepEqual(result.product, { name, price: 20, stock: 10 });
});
test('creation accepts a decimal price and explicit zero stock in English or Spanish', () => {
  for (const instruction of ['Crea refresco, precio: 19,50 MXN, stock: 0', 'Create soda, price $19.50 and zero units in stock']) {
    const result = parseProposal(response({ name: 'Soda' }), instruction);
    assert.deepEqual(result.product, { name: 'Soda', price: 19.5, stock: 0 });
  }
});
test('recovery leaves package size, conflicting amounts and invalid amounts unresolved', () => {
  for (const instruction of [
    'Agrega dos litros de jugo a 20 pesos',
    'Crea jugo a 20 pesos, hay 10 en existencia o hay 12 en existencia',
    'Crea jugo a 20 pesos, stock: 2,500',
    'Crea jugo a 20 pesos, no hay 10 en existencia',
  ]) {
    const result = parseProposal(response({ name: 'Jugo' }), instruction);
    assert.deepEqual(result.product, { name: 'Jugo', price: 20 });
    assert.deepEqual(result.missing, ['stock']);
  }
  const disputed = parseProposal(response({ name: 'Jugo' }), 'Crea jugo, precio de 20 pesos o 25 pesos, hay 10 en stock');
  assert.deepEqual(disputed.missing, ['price']);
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
