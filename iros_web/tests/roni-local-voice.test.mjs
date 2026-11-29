import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate as settle } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';
import { Event, parseHTML } from 'linkedom';
import { createVoiceContext } from '../static/js/voice-context.mjs';
import { VoiceSession } from '../static/js/voice-session.mjs';
import { language, t } from '../static/js/i18n.mjs';

const source = readFileSync(new URL('../static/js/roni-local-voice.mjs', import.meta.url), 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace(/export (async )?function/g, '$1function');
const ids = ['notice', 'panel', 'status', 'mic', 'reconnect'];
const chatHTML = '<section id="roni-chat" hidden><ol id="roni-chat-messages"></ol><div id="roni-chat-pending" hidden><strong id="roni-chat-model"></strong></div></section>';
const chatSource = readFileSync(new URL('../static/js/roni-chat.mjs', import.meta.url), 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace('export function', 'function');
function mountChat(document, context, onBusy) {
  return runInNewContext(chatSource + '\n;initRoniChat', { document, t })(context, onBusy);
}
function fixture() {
  const { document, window } = parseHTML(`<body>${ids.map(id => `<div id="roni-local-${id}"></div>`).join('')}
    ${chatHTML}<button id="roni-dictation-prepare"></button><p id="roni-dictation-status"></p></body>`);
  const context = createVoiceContext({ onChange: () => chat.render() });
  const chat = mountChat(document, context);
  context.live({ inputTranscription: { text: 'Quiero registrar un café.' }, outputTranscription: { text: '¿Cuál es el precio?' }, turnComplete: true });
  const calls = [], reviews = [], recognizers = [];
  let owner = 'seller';
  class Recognition {
    static async available(options) { assert.equal(options.processLocally, true); return 'available'; }
    get processLocally() { return this.local; }
    set processLocally(value) { this.local = value; }
    start() { assert.equal(this.local, true); recognizers.push(this); }
    abort() { this.aborted = true; }
  }
  const catalog = {
    pendingProposal: { action: 'create', product: { name: 'Café', stock: 10 } },
    review(proposal, options) { reviews.push(proposal); options.onResult({ status: 'awaiting_confirmation', message: 'Revisa el precio antes de confirmar.' }); },
  };
  const nano = {
    localReady: async () => true,
    async interpretLocal(text, snapshot) {
      calls.push({ text, snapshot: JSON.parse(snapshot) });
      return { action: 'create', product: { name: 'Café', stock: 10, price: 45 }, message: '', missing: [] };
    },
  };
  const { initLocalVoice, localSpeechLanguage } = runInNewContext(source + '\n;({ initLocalVoice, localSpeechLanguage })', {
    language, t, document, window, navigator: { onLine: false }, missingLabels: {}, clearTimeout, setTimeout,
  });
  const voice = initLocalVoice({ nano, catalog, context, setPending: chat.setPending, account: () => owner, reconnect() {}, onState() {}, onCatalogResult() {}, recognition: () => Recognition });
  const get = id => document.getElementById('roni-chat-' + id);
  return { voice, calls, reviews, context, nano, get, recognizers, localSpeechLanguage, changeAccount() { owner = 'another'; } };
}

test('local speech checks capability strictly and installs only the selected local pack when requested', async () => {
  const { localSpeechLanguage } = fixture();
  class Recognition {
    static available({ langs, processLocally }) {
      assert.equal(processLocally, true);
      return langs[0] === 'es-ES' ? 'downloadable' : 'unavailable';
    }
    static install(options) { assert.equal(options.langs[0], 'es-ES'); assert.equal(options.processLocally, true); return true; }
    get processLocally() { return true; }
  }
  assert.equal(await localSpeechLanguage(undefined), null);
  assert.equal(await localSpeechLanguage(Recognition, { languages: ['es-MX', 'es-ES'] }), null);
  assert.equal(await localSpeechLanguage(Recognition, { languages: ['es-MX', 'es-ES'], install: true }), 'es-ES');
});

test('a final local transcript continues the cloud conversation with the same pending product', async () => {
  const f = fixture();
  f.voice.open({ autoListen: true, notice: 'Local' });
  await settle();
  const recognizer = f.recognizers[0];
  recognizer.onresult({ results: [Object.assign([{ transcript: 'cuaren' }], { isFinal: false })] });
  assert.equal(f.calls.length, 0);
  recognizer.onresult({ results: [Object.assign([{ transcript: 'Cuesta 45 pesos.' }], { isFinal: true })] });
  assert.equal(f.get('pending').hidden, false);
  assert.equal(f.get('model').textContent, 'Gemini Nano');
  await settle();
  assert.equal(f.calls[0].text, 'Cuesta 45 pesos.');
  assert.equal(f.calls[0].snapshot.history[0].text, 'Quiero registrar un café.');
  assert.equal(f.calls[0].snapshot.pending.product.name, 'Café');
  assert.equal(f.reviews[0].product.price, 45);
  assert.match(f.get('messages').textContent, /Revisa el precio antes de confirmar/);
  assert.match(f.get('messages').textContent, /Gemini Nano/);
  assert.equal(f.get('pending').hidden, true);
  f.voice.close();
  assert.equal(recognizer.aborted, true);
  assert.match(f.context.snapshot(null), /Cuesta 45 pesos/);
});

test('spoken agreement only points to the confirm button and stale answers cannot create a draft', async () => {
  const f = fixture();
  f.voice.open({ notice: 'Local' });
  await f.voice.submit('Sí, confirma.');
  assert.equal(f.calls.length, 0);
  assert.equal(f.reviews.length, 0);
  assert.match(f.get('messages').textContent, /botón de confirmación/);
  let finish;
  f.nano.interpretLocal = () => new Promise(resolve => { finish = resolve; });
  const pending = f.voice.submit('Actualiza el café.');
  f.changeAccount();
  f.voice.close();
  f.context.clear();
  finish({ action: 'delete', product: { sku: 'CAFE' }, missing: [] });
  await pending;
  assert.equal(f.reviews.length, 0);
  assert.equal(f.context.snapshot(null), '');
});

test('losing the network switches from an active Live mic to local mode and returning seeds the new Live session', async () => {
  const ui = ['roni-voice-toggle', 'roni-voice-animation', 'roni-voice-fallback', 'roni-output-status', 'roni-toast',
    'command-feedback', 'roni-toast-close', 'roni-command-form', 'roni-command', 'roni-voice-action',
    'roni-sidebar-status', 'roni-mic-status', 'business-shell'];
  const { document, window } = parseHTML(`<body>${chatHTML}${ui.map(id => `<div id="${id}"></div>`).join('')}</body>`);
  const user = { uid: 'seller', getIdToken: async () => 'token' };
  const navigator = { onLine: true, mediaDevices: { getUserMedia() {} } };
  window.isSecureContext = true;
  window.AudioWorkletNode = class {};
  const sessions = [], cleanups = [], reviews = [], written = [];
  let panelOpened = false;
  document.addEventListener('iros:roni-local', () => { panelOpened = true; });
  let local, localOptions, recording, propose;
  const toggle = document.querySelector('#roni-voice-toggle');
  const dependencies = {
    document, window, navigator, VoiceSession, createVoiceContext, t, setInterval() {}, clearTimeout, setTimeout,
    CustomEvent: window.CustomEvent,
    createVoiceAnimation: () => ({ setSpeaking() {} }), lottie: {}, createRoniToast: () => () => {}, initBusinessPayments() {},
    getToken: async () => ({ token: 'test' }), getFirebaseContext: async () => ({}), getAuth: () => ({ currentUser: user }),
    getFirebaseApp: () => new Promise(() => {}), initCatalog: () => ({ pendingProposal: { action: 'create', product: { name: 'Café' } }, review: proposal => reviews.push(proposal) }),
    initNano: () => ({ mode: 'auto' }),
    initRoniChat: (context, onBusy) => mountChat(document, context, onBusy),
    async connectVoiceRelay(options) {
      recording = options.onContent;
      propose = options.onProposal;
      const session = { sent: [], send(text) { this.sent.push(text); }, close() { this.isClosed = true; } };
      sessions.push(session);
      return session;
    },
    async startVoiceAudio() { return { stop() { cleanups.push('mic stopped'); } }; },
    initLocalVoice(options) {
      localOptions = options;
      local = {
        active: false,
        submit(text) { written.push(text); options.context.record('user', text); },
        open({ autoListen }) {
          assert.deepEqual(cleanups, ['mic stopped']);
          assert.equal(sessions[0].isClosed, true);
          assert.equal(autoListen, true);
          this.active = true;
          options.context.record('user', 'Cuesta 45 pesos');
          options.onState(true);
        },
        close() { this.active = false; options.onState(false); },
      };
      return local;
    },
  };
  const liveSource = readFileSync(new URL('../static/js/roni-voice.js', import.meta.url), 'utf8').replace(/^import .*;\r?\n/gm, '');
  runInNewContext(liveSource, dependencies);
  document.dispatchEvent(new window.CustomEvent('iros:auth', { detail: { uid: user.uid } }));
  toggle.click();
  await settle();
  toggle.click();
  await settle();
  assert.match(sessions[0].sent[0], /Café/);
  recording({ inputTranscription: { text: 'Registra un café' }, outputTranscription: { text: '¿A qué precio?' }, turnComplete: true }, sessions[0]);
  const command = document.querySelector('#roni-command');
  const submit = text => {
    command.value = text;
    document.querySelector('#roni-command-form').dispatchEvent(new Event('submit', { cancelable: true }));
  };
  submit('¿Cómo reviso la propuesta?');
  assert.equal(sessions[0].sent.at(-1), '¿Cómo reviso la propuesta?');
  assert.equal(document.querySelector('#roni-chat-model').textContent, 'Gemini Live');
  assert.equal(document.querySelector('#roni-chat-pending').hidden, false);
  assert.equal(recording({ outputTranscription: { text: 'Revisa la propuesta abajo.' }, turnComplete: true }, sessions[0]).suppressAudio, true);
  assert.match(document.querySelector('#roni-chat-messages').textContent, /Gemini LiveRevisa la propuesta abajo/);
  assert.equal(document.querySelector('#roni-chat-pending').hidden, true);
  submit('¿Y si hay que corregir el precio?');
  navigator.onLine = false;
  window.dispatchEvent(new window.Event('offline'));
  await settle();
  assert.equal(local.active, true);
  assert.equal(panelOpened, true);
  assert.equal(document.querySelector('#roni-chat-pending').hidden, true);
  assert.match(document.querySelector('#roni-chat-messages').textContent, /La respuesta de Gemini Live se interrumpió/);
  assert.match(localOptions.context.snapshot(null), /Registra un café/);
  submit('Son 10 unidades');
  assert.deepEqual(written, ['Son 10 unidades']);
  assert.equal(command.value, '');
  navigator.onLine = true;
  localOptions.reconnect();
  await settle();
  toggle.click();
  await settle();
  assert.match(sessions[1].sent[0], /Cuesta 45 pesos/);
  assert.match(sessions[1].sent[0], /Son 10 unidades/);
  propose({ action: 'delete' }, sessions[1], 'unexpected-replay');
  assert.deepEqual(reviews, []);
  document.dispatchEvent(new window.CustomEvent('iros:auth', { detail: { uid: null } }));
  await settle();
  assert.equal(localOptions.context.snapshot(null), '');
});
