import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { deviceOptions } from '../static/js/hybrid-inference.mjs';
import { locale, t } from '../static/js/i18n.mjs';

async function fixture(interpret) {
  const ids=['roni-nano','nano-prepare','nano-mode','nano-status','nano-source','nano-result','roni-command-send','nano-proposal-label','nano-proposal-request','nano-proposal-title','nano-proposal-fields','nano-proposal-note','nano-network'];
  const {document,window}=parseHTML('<html><body>'+ids.map(id=>`<div id="${id}"></div>`).join('')+'</body></html>');
  document.querySelector('#nano-mode').value='local';
  window.isSecureContext=true;window.LanguageModel={availability:async()=> 'available'};
  let reviews=[], errors=[];
  const context=vm.createContext({document,window,navigator:{onLine:false},deviceOptions,Intl,locale,t,
    getFirebaseContext:async()=>({ai:{},config:{textModel:'test'}}),
    hybridInterpreter:()=>({interpret,prepare:async()=>{}}),
    catalog:{busy:false,clear(){},review:value=>reviews.push(value)},showFeedback:error=>errors.push(error)});
  const code=readFileSync('static/js/roni-nano.js','utf8').replace(/^import .*;\r?\n/gm,'').replace('export function','function');
  vm.runInContext(code,context);const nano=vm.runInContext('initNano({catalog,showFeedback})',context);
  await new Promise(resolve=>setImmediate(resolve));
  const auth=uid=>document.dispatchEvent(new window.CustomEvent('iros:auth',{detail:{uid}}));auth('owner');
  return {nano,document,auth,reviews,errors};
}
const result={label:'Respondió Nano · Local',proposal:{action:'create',product:{name:'Café',price:45,stock:20},message:'Propuesta',missing:[]}};
test('offline local results render a preview with SDK-derived label and no implicit save',async()=>{
  const f=await fixture(async()=>result);await f.nano.interpret('Crea un café a 45 pesos con 20 unidades');
  assert.equal(f.document.querySelector('#nano-source').textContent,'Respondió Nano · Local');
  assert.match(f.document.querySelector('#nano-network').textContent,/Sin conexión/);
  assert.equal(f.document.querySelector('#nano-result').hidden,false);assert.equal(f.reviews.length,1);
});
test('an account change while inference is running suppresses late proposals',async()=>{
  let complete;const f=await fixture(()=>new Promise(resolve=>{complete=resolve;}));
  const pending=f.nano.interpret('Crea un café a 45 pesos con 20 unidades');f.auth('other');complete(result);await pending;
  assert.equal(f.reviews.length,0);assert.equal(f.document.querySelector('#nano-result').hidden,true);
  assert.equal(f.document.querySelector('#nano-source').textContent,'Sin consultas');
});
