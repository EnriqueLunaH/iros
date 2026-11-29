import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate as settle } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';
import { Event, parseHTML } from 'linkedom';
import { createRoniContext } from '../static/js/roni-context.mjs';
import { VoiceSession } from '../static/js/voice-session.mjs';
import { locale, t } from '../static/js/i18n.mjs';

const source = filename => readFileSync(new URL(`../static/js/${filename}`, import.meta.url), 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
const chatHTML = `<div class="roni-sidebar-body"><div id="roni-welcome"></div><div id="roni-chat">
  <ol id="roni-chat-messages"></ol></div><div id="roni-chat-pending" hidden><span id="roni-chat-model"></span></div></div>`;
const mountChat = (document, context, onBusy) =>
  runInNewContext(`${source('roni-chat.mjs')}\ninitRoniChat`, { document, t, locale })(context, onBusy);

test('a written catalog reply displays product details and keeps them in the chat context', () => {
  const { document } = parseHTML(chatHTML);
  const context = createRoniContext({ onChange: () => chat.render() });
  const chat = mountChat(document, context);
  context.record('user', '¿Hay café?');
  context.record('assistant', 'Encontré un producto.', 'Gemini Nano', { cached: true,
    products: [{ name: 'Café', sku: 'PRD-CAFE', category: 'Bebidas', priceCents: 4500, stock: 15 }] });
  const card = document.querySelector('.roni-chat-product');
  assert.equal(card.querySelector('h3').textContent, 'Café');
  assert.deepEqual([...card.querySelectorAll('dt')].map(node => node.textContent), ['Precio', 'Existencias', 'Categoría', 'Código de producto']);
  const [price, stock, category, code] = [...card.querySelectorAll('dd')].map(node => node.textContent);
  assert.match(price, /MXN\s*45\.00/);
  assert.deepEqual([stock, category, code], ['15 unidades', 'Bebidas', 'PRD-CAFE']);
  assert.match(document.querySelector('#roni-chat-messages').textContent, /Última copia del catálogo/);
  assert.match(context.snapshot(null), /PRD-CAFE/);
});

test('the shared sales report shows period totals, product evidence and a history requirement', () => {
  const { document } = parseHTML(chatHTML);
  const context = createRoniContext({ onChange: () => chat.render() });
  const chat = mountChat(document, context);
  const product = { sku: 'PAN', name: 'Pan', revenueCents: 4500, revenueShare: 1, abc: 'A', xyz: null };
  const report = {
    from: '2026-11-27', through: '2026-11-28', partialToday: true, bucketKind: 'day', ticketCents: 4500,
    series: [{ key: '2026-11-28', totalCents: 4500, orders: 1 }],
    products: [product], mostQuantity: product, leastQuantity: product, pair: null, forecast: null,
  };
  context.record('assistant', 'Tu informe', 'Gemini Live', undefined, report);
  const card = document.querySelector('.roni-sales-report');
  assert.equal(card.querySelector('h3').textContent, 'Informe de ventas');
  assert.equal(card.querySelector('table tbody tr td:last-child').textContent, '1');
  assert.match(card.textContent, /Revisa la disponibilidad de Pan/);
  assert.match(card.textContent, /56 días completos/);
});

test('voice stays separate from written messages and hides when internet is unavailable', async () => {
  const ids = ['roni-voice-toggle', 'roni-voice-status', 'roni-voice-animation', 'roni-voice-fallback',
    'roni-output-status', 'roni-toast', 'command-feedback', 'roni-toast-close', 'roni-command-form',
    'roni-command', 'roni-voice-action', 'roni-sidebar-status', 'roni-mic-status', 'business-shell'];
  const { document, window } = parseHTML(`<html data-internet-state="online"><body>${chatHTML}${ids.map(id => `<div id="${id}"></div>`).join('')}</body></html>`);
  const get = id => document.getElementById(id);
  const user = { uid: 'seller', getIdToken: async () => 'token' };
  const navigator = { onLine: true, mediaDevices: { getUserMedia() {} } };
  window.isSecureContext = true;
  window.AudioWorkletNode = class {};
  const sessions = [], cleanups = [], written = [];
  let relayOptions;
  const dependencies = {
    document, window, navigator, VoiceSession, createRoniContext, t, setInterval() {}, clearTimeout, setTimeout,
    createVoiceAnimation: () => ({ setSpeaking() {} }), lottie: {}, createRoniToast: () => () => {}, initBusinessPayments() {},
    getToken: async () => ({ token: 'test' }), getFirebaseContext: async () => ({}), getAuth: () => ({ currentUser: user }),
    getFirebaseApp: () => new Promise(() => {}), initCatalog: () => ({ pendingProposal: null }),
    initNano: () => ({
      get online() { return navigator.onLine && document.documentElement.dataset.internetState !== 'offline'; },
      async interpret(text, context) {
        written.push({ text, context });
        return { text: 'Respuesta escrita.', source: this.online ? 'Gemini en la nube' : 'Gemini Nano' };
      },
    }),
    initRoniChat: (context, onBusy) => mountChat(document, context, onBusy),
    businessIntent: () => null, setBusinessOwner() {},
    async connectVoiceRelay(options) {
      relayOptions = options;
      const session = { sent: [], send(text) { this.sent.push(text); }, close() { this.isClosed = true; } };
      sessions.push(session);
      return session;
    },
    async startVoiceAudio() { return { stop() { cleanups.push('mic stopped'); } }; },
  };
  runInNewContext(source('roni-voice.js'), dependencies);
  const auth = () => document.dispatchEvent(new window.CustomEvent('iros:auth', { detail: { uid: user.uid } }));
  const setInternet = state => {
    document.documentElement.dataset.internetState = state;
    document.dispatchEvent(new window.CustomEvent('iros:network', { detail: { state } }));
  };
  auth();
  const toggle = get('roni-voice-toggle');
  assert.equal(toggle.hidden, false);
  toggle.click();
  await settle();
  toggle.click();
  await settle();
  assert.equal(relayOptions.onContent, undefined);
  assert.match(sessions[0].sent[0], /Saluda/);
  assert.equal(get('roni-chat-messages').children.length, 0);
  document.dispatchEvent(new window.CustomEvent('iros:receipt-visible', { detail: { total: 45000 } }));
  await settle();
  assert.match(sessions[0].sent[1], /AVISO_PAGO_IROS.*"totalMXN":"450\.00"/);

  async function submit(text) {
    get('roni-command').value = text;
    get('roni-command-form').dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
  }
  await submit('¿Hay café?');
  assert.equal(sessions[0].sent.length, 2);
  assert.match(get('roni-chat-messages').textContent, /Gemini en la nube.*Respuesta escrita/);

  setInternet('offline');
  await settle();
  auth();
  assert.equal(navigator.onLine, true);
  assert.equal(toggle.hidden, true);
  assert.equal(get('roni-voice-status').hidden, true);
  assert.equal(sessions[0].isClosed, true);
  assert.deepEqual(cleanups, ['mic stopped']);
  await submit('¿Y té?');
  assert.match(get('roni-chat-messages').textContent, /Gemini Nano.*Respuesta escrita/);
  assert.match(written[1].context, /¿Hay café\?/);

  setInternet('checking');
  assert.equal(toggle.hidden, true);
  setInternet('online');
  assert.equal(toggle.hidden, false);
  assert.equal(sessions.length, 1);
  await submit('Busca pan.');
  assert.match(get('roni-chat-messages').lastElementChild.textContent, /Gemini en la nube/);
});
