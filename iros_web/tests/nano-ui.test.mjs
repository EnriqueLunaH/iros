import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { deviceOptions } from '../static/js/hybrid-inference.mjs';

const browserMessages = JSON.parse(readFileSync('translations/en.json', 'utf8')).browser;
const i18n = readFileSync('static/js/i18n.mjs', 'utf8').replace(/^export /gm, '');

async function fixture(interpret, { storage = new Map([['iros.roni.text-mode', 'local']]), settings = false, offline = true, availability = () => 'available', prepare = async () => {}, language = 'es' } = {}) {
  const ids=['roni-command-form','roni-current-mode','nano-source','nano-result','roni-command-send','nano-proposal-label','nano-proposal-request','nano-proposal-title','nano-proposal-fields','nano-proposal-note'];
  if (settings) ids.push('nano-prepare', 'nano-mode', 'nano-status');
  const {document,window}=parseHTML(`<html lang="${language}"><body>${ids.map(id=>`<div id="${id}"></div>`).join('')}
    <script id="iros-translations" type="application/json">${JSON.stringify(language === 'en' ? browserMessages : {})}</script>
    <span id="roni-connection">
      <span data-connection="online" hidden></span><span data-connection="offline" hidden></span>
      <span id="roni-connection-label"></span>
    </span></body></html>`);
  window.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  window.isSecureContext=true;window.LanguageModel={availability:async()=> availability()};
  let reviews=[], errors=[];
  const navigator = { onLine: !offline };
  let internetReachable = true;
  let checkConnection;
  let getConnectionState;
  const context=vm.createContext({document,window,navigator,deviceOptions,Intl,CustomEvent:window.CustomEvent,
    AbortController,AbortSignal,
    setInterval: callback => { checkConnection = callback; },
    fetch: async () => {
      if (!internetReachable) throw new TypeError('Network unreachable');
      return { type: 'opaque', status: 0 };
    },
    getFirebaseContext:async()=>({ai:{},config:{textModel:'test'}}),
    hybridInterpreter:(_, __, { online })=>{ getConnectionState = online; return {interpret,prepare}; },
    catalog:{busy:false,clear(){},review:value=>reviews.push(value)},showFeedback:error=>errors.push(error)});
  Object.assign(context, vm.runInContext(`(() => { ${i18n}\nreturn { locale, t }; })()`, context));
  const code=readFileSync('static/js/roni-nano.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
  vm.runInContext(code,context);const nano=vm.runInContext('initNano({catalog,showFeedback})',context);
  await new Promise(resolve=>setImmediate(resolve));
  const auth=uid=>document.dispatchEvent(new window.CustomEvent('iros:auth',{detail:{uid}}));auth('owner');
  function setOnline(online) {
    navigator.onLine = online;
    window.dispatchEvent(new window.Event(online ? 'online' : 'offline'));
  }
  async function setInternetReachable(reachable) {
    internetReachable = reachable;
    await checkConnection();
  }
  return {nano,document,auth,reviews,errors,setOnline,setInternetReachable,getConnectionState: () => getConnectionState()};
}
const result={label:'En este dispositivo',proposal:{action:'create',product:{name:'Café',price:45,stock:20},message:'Propuesta',missing:[]}};
test('offline local results render a preview with SDK-derived label and no implicit save',async()=>{
  const f=await fixture(async()=>result);await f.nano.interpret('Crea un café a 45 pesos con 20 unidades');
  assert.equal(f.document.querySelector('#nano-source').textContent,'En este dispositivo');
  assert.equal(f.document.querySelector('#nano-result').hidden,false);assert.equal(f.reviews.length,1);
});

test('the Roni sidebar switches connection icons when the browser goes offline and online', async () => {
  const f = await fixture(async () => result, { offline: false });
  const onlineIcon = f.document.querySelector('[data-connection="online"]');
  const offlineIcon = f.document.querySelector('[data-connection="offline"]');
  const label = f.document.querySelector('#roni-connection-label');
  assert.equal(onlineIcon.hidden, false);
  assert.equal(offlineIcon.hidden, true);
  assert.equal(label.textContent, 'Con conexión');

  f.setOnline(false);
  assert.equal(onlineIcon.hidden, true);
  assert.equal(offlineIcon.hidden, false);
  assert.equal(label.textContent, 'Sin conexión');

  f.setOnline(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(onlineIcon.hidden, false);
  assert.equal(offlineIcon.hidden, true);
  assert.equal(label.textContent, 'Con conexión');
});

test('an unreachable probe marks connectivity unverified without blocking automatic inference', async () => {
  const calls = [];
  const f = await fixture(async (_, mode) => { calls.push(mode); return result; }, {
    offline: false, storage: new Map(), settings: true, availability: () => 'downloadable',
  });
  const label = f.document.querySelector('#roni-connection-label');
  await f.setInternetReachable(false);
  await f.nano.interpret('Crea un café');
  assert.equal(f.getConnectionState(), true);
  assert.deepEqual(calls, ['auto']);
  assert.equal(label.textContent, 'Conexión a internet sin verificar');
  assert.equal(f.document.querySelector('[data-connection="offline"]').hidden, false);
  assert.equal(f.document.querySelector('#nano-prepare').disabled, false);

  await f.setInternetReachable(true);
  assert.equal(f.getConnectionState(), true);
  assert.equal(label.textContent, 'Con conexión');
});

test('sending toggles the loading state of the button until inference settles', async () => {
  let finish;
  const f = await fixture(() => new Promise(resolve => { finish = resolve; }));
  const send = f.document.querySelector('#roni-command-send');
  const pending = f.nano.interpret('Crea un café');
  assert.equal(send.getAttribute('aria-busy'), 'true');
  assert.equal(send.disabled, true);
  await new Promise(resolve => setImmediate(resolve));
  finish(result);
  await pending;
  assert.equal(send.getAttribute('aria-busy'), 'false');
  assert.equal(send.disabled, false);
  f.nano.setLocalBusy(true);
  f.setOnline(false);
  assert.equal(send.getAttribute('aria-busy'), 'true');
  assert.equal(send.disabled, true);
  f.nano.setLocalBusy(false);
  assert.equal(send.disabled, false);
});

test('an account change while inference is running suppresses late proposals',async()=>{
  let complete;const f=await fixture(()=>new Promise(resolve=>{complete=resolve;}));
  const pending=f.nano.interpret('Crea un café a 45 pesos con 20 unidades');
  await new Promise(resolve=>setImmediate(resolve));
  f.auth('other');complete(result);await pending;
  assert.equal(f.reviews.length,0);assert.equal(f.document.querySelector('#nano-result').hidden,true);
  assert.equal(f.document.querySelector('#nano-source').textContent,'');
});

test('changing the mode in settings takes effect on a section without setup controls', async () => {
  const storage = new Map();
  const settings = await fixture(async () => result, { storage, settings: true });
  const picker = settings.document.querySelector('#nano-mode');
  const modeLabel = settings.document.querySelector('#roni-current-mode');
  assert.equal(picker.value, 'auto');
  assert.equal(modeLabel.textContent, 'Automático');
  picker.value = 'local';
  picker.dispatchEvent(new settings.document.defaultView.Event('change'));
  assert.equal(modeLabel.textContent, 'Solo local');

  const calls = [];
  const section = await fixture(async (_, mode) => { calls.push(mode); return result; }, { storage });
  await section.nano.interpret('Crea un café');
  assert.equal(section.document.querySelector('#roni-current-mode').textContent, 'Solo local');
  assert.deepEqual(calls, ['local']);
});

test('Nano setup offers a download only when needed and reports completion', async () => {
  let available = false;
  const f = await fixture(async () => result, {
    settings: true,
    offline: false,
    language: 'en',
    availability: () => available ? 'available' : 'downloadable',
    prepare: async () => { available = true; },
  });
  const button = f.document.querySelector('#nano-prepare');
  assert.equal(button.hidden, false);
  assert.equal(button.textContent, 'Set up Nano');
  assert.equal(f.document.querySelector('#roni-current-mode').textContent, 'On-device only');
  button.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(button.hidden, true);
  assert.equal(f.document.querySelector('#nano-status').textContent, 'Nano is ready on this device.');
});
