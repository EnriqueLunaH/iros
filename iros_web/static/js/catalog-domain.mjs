import { t } from './i18n.mjs';
import { parseProposal } from './product-proposal.mjs';

const uncategorized = 'Sin categoría';
export const catalogCategory = category => category === uncategorized ? t(uncategorized) : category;

export const normalize = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
export function validateProduct(product) {
  if (!product || typeof product !== 'object') throw new Error(t('Producto inválido.'));
  if (!/^[A-Z0-9_-]{1,32}$/.test(product.sku)) throw new Error(t('El SKU debe tener de 1 a 32 letras mayúsculas, números, guiones o guiones bajos.'));
  for (const key of ['name', 'category']) {
    if (typeof product[key] !== 'string' || !product[key].trim() || product[key].length > 120) throw new Error(t('El campo {0} es inválido.', key));
  }
  if (!Number.isSafeInteger(product.priceCents) || product.priceCents < 0 || product.priceCents > 100000000) throw new Error(t('Precio inválido.'));
  if (!Number.isSafeInteger(product.stock) || product.stock < 0 || product.stock > 1000000) throw new Error(t('Existencias inválidas.'));
  if (!Number.isSafeInteger(product.revision) || product.revision < 1 || typeof product.deleted !== 'boolean') throw new Error(t('Versión de producto inválida.'));
  return product;
}

export function prepareOperation(raw, records, makeSku = () => `PRD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`) {
  const proposal = parseProposal(JSON.stringify({ action: raw.action, product: raw.product, message: raw.message }));
  if (proposal.action === 'clarify') throw new Error(t('Completa la instrucción antes de continuar.'));
  if (proposal.missing.length) throw new Error(t('Faltan datos en la propuesta.'));
  const active = records.filter(product => !product.deleted);
  const input = proposal.product;
  let matches = active;
  if (input.sku) matches = matches.filter(p => p.sku === input.sku.toUpperCase());
  if (proposal.action === 'read') {
    if (input.name) {
      const words = normalize(input.name).split(/\s+/);
      matches = matches.filter(p => words.every(word => normalize(p.name).includes(word)));
    }
    if (input.category) {
      const category = normalize(input.category);
      matches = matches.filter(p => normalize(p.category) === category || normalize(catalogCategory(p.category)) === category);
    }
    if (input.availability === 'available') matches = matches.filter(p => p.stock > 0);
    if (input.availability === 'out_of_stock') matches = matches.filter(p => p.stock === 0);
    return { action: 'read', products: structuredClone(matches) };
  }
  if (input.name) matches = matches.filter(p => normalize(p.name) === normalize(input.name));
  if (proposal.action === 'create') {
    if (input.newName) throw new Error(t('Usa nombre para crear y nuevo nombre solo para editar.'));
    const sku = input.sku ? input.sku.toUpperCase() : makeSku();
    if (records.some(p => p.sku === sku)) throw new Error(t('Ese SKU ya existe o está archivado. Elige otro.'));
    if (active.some(p => normalize(p.name) === normalize(input.name))) throw new Error(t('Ya existe un producto con ese nombre. Indica si quieres editarlo.'));
    const after = validateProduct({ name: input.name, sku, category: input.category || uncategorized,
      priceCents: Math.round(input.price * 100), stock: input.stock, revision: 1, deleted: false });
    return { action: 'create', refId: sku, before: null, after };
  }
  if (!matches.length) throw new Error(t('No encontré ese producto. Revisa el nombre o el SKU.'));
  if (matches.length !== 1) throw new Error(t('Hay más de un producto con ese nombre. Usa su SKU para identificarlo.'));
  const before = structuredClone(matches[0]);
  const after = { name: before.name, sku: before.sku, category: before.category, priceCents: before.priceCents,
    stock: before.stock, revision: before.revision + 1, deleted: proposal.action === 'delete' };
  if (proposal.action === 'update') {
    if (input.newName) after.name = input.newName;
    if (input.category) after.category = input.category;
    if (Object.hasOwn(input, 'price')) after.priceCents = Math.round(input.price * 100);
    if (Object.hasOwn(input, 'stock')) after.stock = input.stock;
  }
  validateProduct(after);
  return { action: proposal.action, refId: before.sku, before, after };
}

export function assertFresh(operation, records) {
  const current = records.find(p => p.sku === operation.refId);
  if (operation.action === 'create' ? !!current : !current || current.deleted || current.revision !== operation.before.revision) {
    throw new Error(t('El catálogo cambió desde la propuesta. Vuelve a enviar la instrucción antes de confirmar.'));
  }
}
