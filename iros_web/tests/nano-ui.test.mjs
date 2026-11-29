import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { deviceOptions } from '../static/js/hybrid-inference.mjs';
import { InferenceSource } from '@firebase/ai';

const browserMessages = JSON.parse(readFileSync('translations/en.json', 'utf8')).browser;
const i18n = readFileSync('static/js/i18n.mjs', 'utf8').replace(/^export /gm, '');

async function fixture(interpret, { settings = false, offline = true, availability = () => 'available', download = async () => ({ destroy() {} }), language = 'es' } = {}) {
  const ids=['roni-command-send'];
  if (settings) ids.push('nano-status');
  const {document,window}=parseHTML(`<html lang="${language}"><body>${ids.map(id=>`<div id="${id}"></div>`).join('')}
    ${settings ? '<button id="nano-prepare" hidden disabled>Download Nano</button>' : ''}
    <div data-network-status="checking"></div>
    <script id="iros-translations" type="application/json">${JSON.stringify(language === 'en' ? browserMessages : {})}</script></body></html>`);
  window.isSecureContext = true;
  window.LanguageModel = { availability: async () => availability(), create: download };
  const reviews = [], reads = [];
  const navigator = { onLine: !offline };
  const context=vm.createContext({document,window,navigator,deviceOptions,InferenceSource,Intl,CustomEvent:window.CustomEvent,
    getFirebaseContext:async()=>({ai:{},config:{textModel:'test'}}),
    hybridInterpreter:(_, __, { online }) => ({ interpret: (...args) => interpret(...args, online()) }),
    catalog:{busy:false,review(proposal, options) {
        reviews.push({ proposal, options });
        return { message: 'Revisa y confirma para guardar.' };
      },
      readLocal(value) {
        reads.push(value);
        return { text: 'Encontré un producto.', catalog: { cached: false, products: [{ name: 'Café' }] } };
      }}});
  Object.assign(context, vm.runInContext(`(() => { ${i18n}\nreturn { locale, t }; })()`, context));
  const code=readFileSync('static/js/roni-nano.js','utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
  vm.runInContext(code,context);const nano=vm.runInContext('initNano({catalog})',context);
  await new Promise(resolve=>setImmediate(resolve));
  const auth=uid=>document.dispatchEvent(new window.CustomEvent('iros:auth',{detail:{uid}}));auth('owner');
  function setOnline(online) {
    navigator.onLine = online;
    window.dispatchEvent(new window.Event(online ? 'online' : 'offline'));
  }
  function verifyNetwork(state) {
    document.querySelector('[data-network-status]').dataset.networkStatus = state;
    document.dispatchEvent(new window.CustomEvent('iros:network', { detail: { state } }));
  }
  return {nano,document,auth,reviews,reads,setOnline,verifyNetwork};
}
const result={label:'En este dispositivo',source:InferenceSource.ON_DEVICE,proposal:{action:'create',product:{name:'Café',price:45,stock:20},message:'Propuesta',missing:[]}};
test('offline interpretations use the shared proposal review with the SDK-derived label',async()=>{
  const f=await fixture(async()=>result);
  const answer = await f.nano.interpret('Crea un café a 45 pesos con 20 unidades');
  assert.equal(answer.source, 'Gemini Nano');
  assert.equal(answer.text, 'Revisa y confirma para guardar.');
  assert.equal(f.reviews.length,1);
  assert.equal(f.reviews[0].proposal, result.proposal);
  assert.equal(f.reviews[0].options.source, 'En este dispositivo');
});

test('hybrid cloud responses are attributed to cloud Gemini instead of Gemini Live', async () => {
  const f = await fixture(async () => ({ ...result, source: InferenceSource.IN_CLOUD }));
  assert.equal((await f.nano.interpret('Crea un café')).source, 'Gemini en la nube');
});

test('catalog reads return structured chat data without clearing the previous proposal', async () => {
  const proposal = { action: 'read', product: { sku: 'CAFE' }, missing: [] };
  const f = await fixture(async () => ({ ...result, proposal }));
  const answer = await f.nano.interpret('¿Hay café?');
  assert.equal(answer.source, 'Gemini Nano');
  assert.equal(answer.catalog.products[0].name, 'Café');
  assert.equal(f.reads[0], proposal);
  assert.equal(f.reviews.length, 0);
});

test('a missing price is handled as a chat reply without asking for confirmation', async () => {
  const proposal = { action: 'create', product: { name: 'Café', stock: 20 }, missing: ['price'] };
  const f = await fixture(async () => ({ ...result, proposal }));
  const answer = await f.nano.interpret('Crea un café con 20 unidades');
  assert.match(answer.text, /precio.*siguiente mensaje/);
  assert.equal(f.reviews.length, 0);
});

test('Nano setup is disabled while the browser is offline and restored on reconnect', async () => {
  const f = await fixture(async () => result, {
    offline: false, settings: true, availability: () => 'downloadable',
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
  assert.equal(f.reviews.length,0);
});

test('verified internet status controls inference even while the browser is connected to the LAN', async () => {
  const connections = [];
  const f = await fixture(async (_, __, ___, online) => { connections.push(online); return result; }, { offline: false });
  f.verifyNetwork('online');
  await f.nano.interpret('Crea un café');
  f.verifyNetwork('offline');
  await f.nano.interpret('Crea un té');
  f.verifyNetwork('online');
  await f.nano.interpret('Crea un pastel');
  assert.deepEqual(connections, [true, false, true]);
});

test('Nano setup offers a download only when needed and reports completion', async () => {
  let destroyed = false;
  const f = await fixture(async () => result, {
    settings: true,
    offline: false,
    language: 'en',
    availability: () => 'downloadable',
    download: async ({ monitor, expectedInputs }) => {
      assert.deepEqual(expectedInputs, deviceOptions.expectedInputs);
      monitor({ addEventListener() {} });
      return { destroy() { destroyed = true; } };
    },
  });
  const button = f.document.querySelector('#nano-prepare');
  assert.equal(button.hidden, false);
  assert.equal(button.textContent, 'Download Nano');
  button.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(button.hidden, true);
  assert.equal(destroyed, true);
  assert.equal(f.document.querySelector('#nano-status').textContent, 'Nano is installed.');
});
