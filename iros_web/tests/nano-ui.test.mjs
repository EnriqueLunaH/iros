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
  const {document,window}=parseHTML(`<html lang="${language}" data-internet-state="checking"><body>${ids.map(id=>`<div id="${id}"></div>`).join('')}
    ${settings ? `<button id="nano-prepare" hidden disabled>Download Nano</button>
      <div id="nano-progress" hidden><progress id="nano-download-progress" max="100"></progress><span id="nano-download-percent" hidden></span></div>
      <div id="nano-download-help" hidden></div><button id="nano-stop-waiting" hidden>Stop waiting</button>` : ''}
    <script id="iros-translations" type="application/json">${JSON.stringify(language === 'en' ? browserMessages : {})}</script></body></html>`);
  window.isSecureContext = true;
  window.LanguageModel = { availability: async () => availability(), create: download };
  const reviews = [], reads = [];
  const timers = new Set();
  const navigator = { onLine: !offline };
  const context=vm.createContext({document,window,navigator,deviceOptions,InferenceSource,Intl,AbortController,CustomEvent:window.CustomEvent,
    setTimeout(callback) { timers.add(callback); return callback; }, clearTimeout: callback => timers.delete(callback),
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
    document.documentElement.dataset.internetState = state;
    document.dispatchEvent(new window.CustomEvent('iros:network', { detail: { state } }));
  }
  function waitForTimeout() {
    for (const callback of [...timers]) {
      timers.delete(callback);
      callback();
    }
  }
  return {nano,document,auth,reviews,reads,setOnline,verifyNetwork,waitForTimeout};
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

test('Nano shows measured progress, then preparation, and only reports ready after the session opens', async () => {
  let destroyed = false;
  let reportProgress, finishDownload;
  const f = await fixture(async () => result, {
    settings: true,
    offline: false,
    language: 'en',
    availability: () => 'downloadable',
    download: ({ monitor, expectedInputs }) => {
      assert.deepEqual(expectedInputs, deviceOptions.expectedInputs);
      monitor({ addEventListener(event, callback) {
        assert.equal(event, 'downloadprogress');
        reportProgress = loaded => callback({ loaded });
      } });
      return new Promise(resolve => {
        finishDownload = () => resolve({ destroy() { destroyed = true; } });
      });
    },
  });
  const button = f.document.querySelector('#nano-prepare');
  const progress = f.document.querySelector('#nano-progress');
  const bar = f.document.querySelector('#nano-download-progress');
  const percent = f.document.querySelector('#nano-download-percent');
  const status = f.document.querySelector('#nano-status');
  assert.equal(button.hidden, false);
  assert.equal(button.textContent, 'Download Nano');
  assert.equal(progress.hidden, true);
  button.click();
  assert.equal(button.disabled, true);
  assert.equal(progress.hidden, false);
  assert.equal(bar.hasAttribute('value'), false);
  assert.match(status.textContent, /Waiting for Chrome to download Nano/);
  reportProgress(0.42);
  assert.equal(bar.getAttribute('value'), '42');
  assert.equal(percent.hidden, false);
  assert.equal(percent.textContent, '42%');
  f.setOnline(false);
  assert.match(status.textContent, /Reconnect/);
  assert.equal(bar.getAttribute('value'), '42');
  f.setOnline(true);
  reportProgress(1);
  assert.equal(bar.hasAttribute('value'), false);
  assert.equal(percent.hidden, true);
  assert.match(status.textContent, /getting Nano ready/);
  assert.equal(status.hasAttribute('data-ready'), false);
  finishDownload();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(button.hidden, true);
  assert.equal(progress.hidden, true);
  assert.equal(destroyed, true);
  assert.equal(status.textContent, 'Nano is ready to use offline.');
});

test('Nano can follow an existing Chrome download and retry after a failure without progress events', async () => {
  let rejectDownload;
  const f = await fixture(async () => result, {
    settings: true, offline: false, availability: () => 'downloading',
    download: () => new Promise((_, reject) => { rejectDownload = reject; }),
  });
  const button = f.document.querySelector('#nano-prepare');
  const progress = f.document.querySelector('#nano-progress');
  const status = f.document.querySelector('#nano-status');
  assert.equal(button.textContent, 'Ver progreso');
  assert.equal(progress.hidden, false);
  button.click();
  assert.equal(f.document.querySelector('#nano-download-progress').hasAttribute('value'), false);
  rejectDownload(new Error('Failed to download'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(progress.hidden, true);
  assert.equal(button.disabled, false);
  assert.equal(button.textContent, 'Reintentar descarga');
  assert.match(status.textContent, /No se pudo descargar Nano/);
});

test('Nano explains a stall and lets the seller stop waiting and follow a new attempt', async () => {
  const attempts = [];
  const f = await fixture(async () => result, {
    settings: true, offline: false, availability: () => 'downloading',
    download: ({ monitor, signal }) => new Promise(resolve => {
      monitor({ addEventListener(_, callback) {
        attempts.push({ signal, report: loaded => callback({ loaded }), resolve });
      } });
    }),
  });
  const button = f.document.querySelector('#nano-prepare');
  const stop = f.document.querySelector('#nano-stop-waiting');
  const help = f.document.querySelector('#nano-download-help');
  const status = f.document.querySelector('#nano-status');
  button.click();
  assert.equal(help.hidden, true);
  f.waitForTimeout();
  assert.match(status.textContent, /no reporta nuevos avances/);
  assert.equal(help.hidden, false);
  assert.equal(stop.hidden, false);
  attempts[0].report(0.4);
  assert.equal(help.hidden, true);
  assert.equal(stop.hidden, true);
  attempts[0].report(1);
  f.waitForTimeout();
  assert.match(status.textContent, /aún no confirma que Nano esté listo/);
  stop.click();
  assert.equal(attempts[0].signal.aborted, true);
  assert.equal(button.disabled, false);
  button.click();
  attempts[0].resolve({ destroy() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(status.hasAttribute('data-ready'), false);
  attempts[1].resolve({ destroy() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(status.hasAttribute('data-ready'), true);
});
