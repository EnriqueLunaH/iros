import { locale, t } from './i18n.mjs';

const prices = new Intl.NumberFormat(locale, { style: 'currency', currency: 'MXN', currencyDisplay: 'code' });
const quantities = new Intl.NumberFormat(locale);

function appendCatalog(body, { products, cached }) {
  if (cached) {
    const notice = document.createElement('p');
    notice.className = 'm-0 mt-xs fs-xs text-muted';
    notice.textContent = t('Última copia del catálogo en esta pestaña.');
    body.append(notice);
  }
  if (!products.length) return;
  const list = document.createElement('ul');
  list.className = 'roni-chat-products list-none m-0 mt-sm p-0';
  for (const product of products) {
    const item = document.createElement('li');
    item.className = 'roni-chat-product';
    const name = document.createElement('h3');
    name.textContent = product.name;
    const fields = document.createElement('dl');
    const stock = product.stock === 0 ? t('Agotado') :
      product.stock === 1 ? t('1 unidad') : t('{0} unidades', quantities.format(product.stock));
    for (const [label, value] of [
      [t('Precio'), prices.format(product.priceCents / 100)],
      [t('Existencias'), stock],
      [t('Categoría'), product.category],
      [t('Código de producto'), product.sku],
    ]) {
      const row = document.createElement('div');
      const term = document.createElement('dt');
      term.textContent = label;
      const detail = document.createElement('dd');
      detail.textContent = value;
      row.append(term, detail);
      fields.append(row);
    }
    item.append(name, fields);
    list.append(item);
  }
  body.append(list);
}

export function initRoniChat(context, onBusy = () => {}) {
  const panel = document.querySelector('#roni-chat');
  const list = document.querySelector('#roni-chat-messages');
  const pending = document.querySelector('#roni-chat-pending');
  const model = document.querySelector('#roni-chat-model');
  const welcome = document.querySelector('#roni-welcome');
  const scroller = panel.closest('.roni-sidebar-body');
  const rendered = new Map();
  const atEnd = () => scroller && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= 48;

  function render() {
    const messages = context.recent();
    const latest = messages.at(-1);
    const follow = latest && !rendered.has(latest) && (latest.role === 'user' || rendered.size === 0 || atEnd());
    if (welcome) welcome.hidden = messages.length > 0 || !pending.hidden;
    for (const [message, item] of rendered) {
      if (messages.includes(message)) continue;
      item.remove();
      rendered.delete(message);
    }
    for (const message of messages) {
      if (rendered.has(message)) continue;
      const { role, text, source, catalog } = message;
      const item = document.createElement('li');
      item.className = 'roni-chat-bubble';
      item.dataset.role = role;
      const speaker = document.createElement('strong');
      speaker.textContent = role === 'user' ? t('Tú') : source === 'IROS' ? 'IROS' : 'Roni';
      if (role === 'assistant' && source && source !== speaker.textContent) {
        const engine = document.createElement('small');
        engine.textContent = ` · ${source}`;
        speaker.append(engine);
      }
      const body = document.createElement('div');
      body.className = 'roni-chat-message';
      body.dir = 'auto';
      body.textContent = text;
      if (catalog) appendCatalog(body, catalog);
      item.append(speaker, body);
      rendered.set(message, item);
      list.append(item);
    }
    if (scroller && follow) {
      if (latest.catalog?.products.length) list.lastElementChild.scrollIntoView?.({ block: 'start' });
      else scroller.scrollTop = scroller.scrollHeight;
    }
  }

  return {
    get busy() { return !pending.hidden; },
    render,
    setPending(source) {
      const follow = atEnd();
      const wasHidden = pending.hidden;
      model.textContent = source || '';
      pending.hidden = !source;
      onBusy(Boolean(source));
      if (wasHidden !== pending.hidden) render();
      if (follow && wasHidden && source) scroller.scrollTop = scroller.scrollHeight;
    },
  };
}
