import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { storeName, profileView } from '../static/js/store-profile.mjs';

function fixture() {
  const { document } = parseHTML('<html><body><form id="store-name-form"><input id="store-name"><button id="save-store-name"></button></form><p id="store-name-status"></p><div class="avatar"></div><span data-store-name></span><div data-sidebar-authenticated data-sidebar-store></div><button id="catalog-login"></button></body></html>');
  const input=document.querySelector('input'); input.setCustomValidity=()=>{};
  let resolve,reject,writes=[];
  const ui=profileView(document,name=>{writes.push(name); return {ack:new Promise((yes,no)=>{resolve=yes;reject=no;}),isCurrent:()=>true};},()=>{});
  const state={user:{uid:'owner'},profileReady:true,profilePending:false,profile:null};
  ui.update(state);
  return {document,input,ui,state,writes,resolve:()=>resolve(),reject:()=>reject(Error()),
    edit(value){input.value=value;input.dispatchEvent(new document.defaultView.Event('input'));},
    submit(){document.querySelector('form').dispatchEvent(new document.defaultView.Event('submit',{cancelable:true}));}};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('validates and trims names and rejects empty, long and control-character values',()=>{
  assert.equal(storeName('  Mi tienda  '),'Mi tienda');
  for(const value of ['', '   ', 'x'.repeat(81), 'Tienda\nNueva', null]) assert.throws(()=>storeName(value));
});

test('missing profile stays empty, then only an acknowledged name becomes the store identity',async()=>{
  const f=fixture(); assert.equal(f.document.querySelector('[data-sidebar-store]').hidden,true);
  f.edit('Café Nuevo');f.submit();f.submit();assert.deepEqual(f.writes,['Café Nuevo']);
  f.ui.update({...f.state,profile:{name:'Café Nuevo',revision:1},profilePending:true});
  assert.equal(f.document.querySelector('[data-store-name]').textContent,'');
  f.ui.update({...f.state,profile:{name:'Café Nuevo',revision:1}});f.resolve();await flush();
  assert.equal(f.document.querySelector('[data-store-name]').textContent,'Café Nuevo');
  const reload=fixture();reload.ui.update({...reload.state,profile:{name:'Café Nuevo',revision:1}});
  assert.equal(reload.input.value,'Café Nuevo');
  reload.ui.update({...reload.state,user:{uid:'other'}});
  assert.equal(reload.input.value,'');assert.equal(reload.document.querySelector('[data-store-name]').textContent,'');
});

test('catalog updates preserve an unsaved draft and rejected saves do not rename the store',async()=>{
  const f=fixture();const state={...f.state,profile:{name:'Original',revision:1}};
  f.ui.update(state);f.edit('Draft');f.ui.update(state);assert.equal(f.input.value,'Draft');
  f.submit();f.reject();await flush();assert.equal(f.document.querySelector('[data-store-name]').textContent,'Original');
  assert.match(f.document.querySelector('#store-name-status').textContent,/No se guardó/);
});
