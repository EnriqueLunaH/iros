import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { storeName, profileView } from '../static/js/store-profile.mjs';

function fixture(inline = false) {
  const form = `<form id="store-name-form"><label id="store-name-label"></label><input id="store-name"><button id="save-store-name"></button>${inline ? '<button id="cancel-store-name" type="button"></button>' : ''}</form>`;
  const content = inline
    ? `<div id="store-name-summary"><span data-store-name></span><button id="edit-store-name"></button></div><div id="store-name-editor">${form}</div>`
    : `${form}<span data-store-name></span>`;
  const { document } = parseHTML(`<html><body>${content}<p id="store-name-status"></p></body></html>`);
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
  const f=fixture(); assert.equal(f.document.querySelector('[data-store-name]').hidden,true);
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

test('Mi tienda opens the first-name form and offers inline editing after the save', async () => {
  const f = fixture(true);
  const editor = f.document.querySelector('#store-name-editor');
  const summary = f.document.querySelector('#store-name-summary');
  const name = summary.querySelector('[data-store-name]');
  const rename = summary.querySelector('#edit-store-name');
  const cancel = editor.querySelector('#cancel-store-name');
  assert.equal(editor.hidden, false);
  assert.equal(summary.hidden, true);
  assert.equal(cancel.hidden, true);
  assert.equal(editor.querySelector('label').textContent, 'Ponle nombre a tu tienda');

  f.edit('Café Luna');
  f.submit();
  f.ui.update({ ...f.state, profile: { name: 'Café Luna', revision: 1 }, profilePending: true });
  assert.equal(summary.hidden, true);
  assert.equal(f.input.disabled, true);
  const named = { ...f.state, profile: { name: 'Café Luna', revision: 1 } };
  f.ui.update(named);
  f.resolve();
  await flush();
  assert.equal(editor.hidden, true);
  assert.equal(summary.hidden, false);
  assert.equal(name.textContent, 'Café Luna');

  rename.click();
  assert.equal(editor.hidden, false);
  assert.equal(rename.getAttribute('aria-expanded'), 'true');
  assert.equal(f.input.value, 'Café Luna');
  f.edit('Borrador');
  cancel.click();
  assert.equal(editor.hidden, true);
  assert.deepEqual(f.writes, ['Café Luna']);

  rename.click();
  f.edit('Luna Café');
  f.submit();
  f.ui.update({ ...named, profile: { name: 'Luna Café', revision: 2 } });
  f.resolve();
  await flush();
  assert.equal(editor.hidden, true);
  assert.equal(name.textContent, 'Luna Café');
  f.ui.update({ ...f.state, user: null });
  assert.equal(summary.hidden, true);
  assert.equal(name.textContent, '');
  assert.equal(f.input.value, '');
});
