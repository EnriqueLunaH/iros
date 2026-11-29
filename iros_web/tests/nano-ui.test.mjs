import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { deviceOptions } from '../static/js/hybrid-inference.mjs';
import { InferenceSource } from '@firebase/ai';

const browserMessages = JSON.parse(readFileSync('translations/en.json', 'utf8')).browser;
const i18n = readFileSync('static/js/i18n.mjs', 'utf8').replace(/^export /gm, '');

async function fixture(interpret, { storage = new Map([['iros.roni.text-mode', 'local']]), settings = false, offline = true, availability = () => 'available', prepare = async () => {}, language = 'es' } = {}) {
  const ids=['nano-source','nano-result','roni-command-send','nano-proposal-label','nano-proposal-request','nano-proposal-title','nano-proposal-fields','nano-proposal-note'];
  if (settings) ids.push('nano-prepare', 'nano-mode', 'nano-status');
  const {document,window}=parseHTML(`<html lang="${language}"><body>${ids.map(id=>`<div id="${id}"></div>`).join('')}
    <script id="iros-translations" type="application/json">${JSON.stringify(language === 'en' ? browserMessages : {})}</script></body></html>`);
  window.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  window.isSecureContext=true;window.LanguageModel={availability:async()=> availability()};
  let reviews=[], errors=[];
  const navigator = { onLine: !offline };
  const context=vm.createContext({document,window,navigator,deviceOptions,InferenceSource,Intl,CustomEvent:window.CustomEvent,
    getFirebaseContext:async()=>({ai:{},config:{textModel:'test'}}),
    hybridInterpreter:()=>({interpret,prepare}),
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
  return {nano,document,auth,reviews,errors,setOnline};
}
const result={label:'En este dispositivo',source:InferenceSource.ON_DEVICE,proposal:{action:'create',product:{name:'Café',price:45,stock:20},message:'Propuesta',missing:[]}};
test('offline local results render a preview with SDK-derived label and no implicit save',async()=>{
  const f=await fixture(async()=>result);
  const answer = await f.nano.interpret('Crea un café a 45 pesos con 20 unidades');
  assert.equal(answer.source, 'Gemini Nano');
  assert.equal(f.document.querySelector('#nano-source').textContent,'En este dispositivo');
  assert.equal(f.document.querySelector('#nano-result').hidden,false);assert.equal(f.reviews.length,1);
});

test('hybrid cloud responses are attributed to cloud Gemini instead of Gemini Live', async () => {
  const f = await fixture(async () => ({ ...result, source: InferenceSource.IN_CLOUD }));
  assert.equal((await f.nano.interpret('Crea un café')).source, 'Gemini en la nube');
});

test('Nano setup is disabled while the browser is offline and restored on reconnect', async () => {
  const f = await fixture(async () => result, {
    offline: false, storage: new Map(), settings: true, availability: () => 'downloadable',
  });
  const prepare = f.document.querySelector('#nano-prepare');
  assert.equal(prepare.disabled, false);
  f.setOnline(false);
  assert.equal(prepare.disabled, true);
  f.setOnline(true);
  assert.equal(prepare.disabled, false);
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
  f.nano.setComposerBusy(true);
  f.setOnline(false);
  assert.equal(send.getAttribute('aria-busy'), 'true');
  assert.equal(send.disabled, true);
  f.nano.setComposerBusy(false);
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
  assert.equal(picker.value, 'auto');
  picker.value = 'local';
  picker.dispatchEvent(new settings.document.defaultView.Event('change'));
  assert.equal(settings.nano.mode, 'local');

  const calls = [];
  const section = await fixture(async (_, mode) => { calls.push(mode); return result; }, { storage });
  await section.nano.interpret('Crea un café');
  assert.equal(section.nano.mode, 'local');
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
  assert.equal(f.nano.mode, 'local');
  button.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(button.hidden, true);
  assert.equal(f.document.querySelector('#nano-status').textContent, 'Nano is ready on this device.');
});
