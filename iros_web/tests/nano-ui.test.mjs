import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { deviceOptions } from '../static/js/hybrid-inference.mjs';
import { locale, t } from '../static/js/i18n.mjs';

async function fixture(interpret, { storage = new Map([['iros.roni.text-mode', 'local']]), settings = false, offline = true, availability = () => 'available', prepare = async () => {} } = {}) {
  const ids=['roni-command-form','nano-source','nano-result','roni-command-send','nano-proposal-label','nano-proposal-request','nano-proposal-title','nano-proposal-fields','nano-proposal-note','roni-mode-summary'];
  if (settings) ids.push('nano-prepare', 'nano-mode', 'nano-status');
  const {document,window}=parseHTML('<html><body>'+ids.map(id=>`<div id="${id}"></div>`).join('')+'</body></html>');
  window.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) };
  window.isSecureContext=true;window.LanguageModel={availability:async()=> availability()};
  let reviews=[], errors=[];
  const context=vm.createContext({document,window,navigator:{onLine:!offline},deviceOptions,Intl,locale,t,
    getFirebaseContext:async()=>({ai:{},config:{textModel:'test'}}),
    hybridInterpreter:()=>({interpret,prepare}),
    catalog:{busy:false,clear(){},review:value=>reviews.push(value)},showFeedback:error=>errors.push(error)});
  const code=readFileSync('static/js/roni-nano.js','utf8').replace(/^import .*;\r?\n/gm,'').replace('export function','function');
  vm.runInContext(code,context);const nano=vm.runInContext('initNano({catalog,showFeedback})',context);
  await new Promise(resolve=>setImmediate(resolve));
  const auth=uid=>document.dispatchEvent(new window.CustomEvent('iros:auth',{detail:{uid}}));auth('owner');
  return {nano,document,auth,reviews,errors};
}
const result={label:'En este dispositivo',proposal:{action:'create',product:{name:'Café',price:45,stock:20},message:'Propuesta',missing:[]}};
test('offline local results render a preview with SDK-derived label and no implicit save',async()=>{
  const f=await fixture(async()=>result);await f.nano.interpret('Crea un café a 45 pesos con 20 unidades');
  assert.equal(f.document.querySelector('#nano-source').textContent,'En este dispositivo');
  assert.match(f.document.querySelector('#roni-mode-summary').textContent,/Solo local.*Sin conexión/);
  assert.equal(f.document.querySelector('#nano-result').hidden,false);assert.equal(f.reviews.length,1);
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

  const calls = [];
  const section = await fixture(async (_, mode) => { calls.push(mode); return result; }, { storage });
  await section.nano.interpret('Crea un café');
  assert.deepEqual(calls, ['local']);
});

test('Nano setup offers a download only when needed and reports completion', async () => {
  let available = false;
  const f = await fixture(async () => result, {
    settings: true,
    offline: false,
    availability: () => available ? 'available' : 'downloadable',
    prepare: async () => { available = true; },
  });
  const button = f.document.querySelector('#nano-prepare');
  assert.equal(button.hidden, false);
  button.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(button.hidden, true);
  assert.match(f.document.querySelector('#nano-status').textContent, /listo/);
});
