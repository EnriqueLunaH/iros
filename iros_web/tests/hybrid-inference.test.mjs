import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from '@firebase/app';
import { getAI, GoogleAIBackend, InferenceSource } from '@firebase/ai';
import { hybridInterpreter } from '../static/js/hybrid-inference.mjs';

const proposal = { action:'create',product:{name:'Americano',price:45,stock:20},message:'Propuesta' };
const demoCommand = 'Create a product named Americano, priced at 45 MXN, with 20 units in stock.';
async function fixture(run, {available='available', offline=false, createFails=false, modelProposal=proposal, onPrompt}={}) {
  const original = {fetch:globalThis.fetch, LanguageModel:globalThis.LanguageModel};
  let requests=0, prompts=0;
  if (available === null) delete globalThis.LanguageModel;
  else globalThis.LanguageModel={availability:async()=>available,create:async()=>{
    if(createFails)throw Error('device failed');
    return {prompt:async prompt=>{prompts++;onPrompt?.(prompt);return JSON.stringify(modelProposal);},destroy(){}};
  }};
  globalThis.fetch=async url=>{
    requests++; if(offline)throw Error('Network disabled');
    assert.match(String(url),/firebasevertexai\.googleapis\.com/);
    return new Response(JSON.stringify({candidates:[{content:{role:'model',parts:[{text:JSON.stringify(proposal)}]},finishReason:'STOP'}]}),{status:200,headers:{'Content-Type':'application/json'}});
  };
  const app=initializeApp({apiKey:'fake-public-api-key',projectId:'demo-hybrid',appId:'1:123:web:test'},'hybrid-test-'+Math.random());
  try{
    const engine=hybridInterpreter(getAI(app,{backend:new GoogleAIBackend()}),'gemini-3.5-flash-lite',{online:()=>!offline});
    await run(engine,()=>({requests,prompts}));
  }finally{await deleteApp(app);globalThis.fetch=original.fetch;if(original.LanguageModel)globalThis.LanguageModel=original.LanguageModel;else delete globalThis.LanguageModel;}
}

test('real Firebase SDK produces a local proposal with network disabled',async()=>{
  await fixture(async(engine,counts)=>{
    const result=await engine.interpret(demoCommand,'local');
    assert.equal(result.source,InferenceSource.ON_DEVICE);
    assert.deepEqual(result.proposal.product, proposal.product);
    assert.deepEqual(counts(),{requests:0,prompts:1});
  },{offline:true});
});

test('a voice follow-up passes the previous turn to the on-device model without a network request', async () => {
  let received;
  const context = JSON.stringify({ history: [{ role: 'user', text: 'Registra Americano.' }], pending: null });
  await fixture(async (engine, counts) => {
    const result = await engine.interpret('Cuesta 45 pesos y hay 20 en stock.', 'local', context);
    assert.equal(result.source, InferenceSource.ON_DEVICE);
    assert.deepEqual(result.proposal.product, proposal.product);
    assert.ok(JSON.stringify(received).includes('Registra Americano.'));
    assert.deepEqual(counts(), { requests: 0, prompts: 1 });
  }, { offline: true, onPrompt: prompt => { received = prompt; } });
});
test('offline creation recovers the explicit Coca-Cola price and stock when Nano omits them', async () => {
  const name = 'Refresco de Coca-Cola de un litro';
  const modelProposal = { action: 'create', product: { name }, message: 'Propuesta' };
  await fixture(async (engine, counts) => {
    const instruction = 'agrega cuatro refrescos de un litro de cocacola, el precio es de 20 PESOS y hay 10 en existencía';
    const result = await engine.interpret(instruction, 'auto');
    assert.equal(result.source, InferenceSource.ON_DEVICE);
    assert.deepEqual(result.proposal.product, { name, price: 20, stock: 10 });
    assert.deepEqual(result.proposal.missing, []);
    assert.deepEqual(counts(), { requests: 0, prompts: 1 });
  }, { offline: true, modelProposal });
});
test('automatic mode uses SDK cloud fallback with Nano unavailable or the Prompt API absent', async () => {
  for (const available of ['unavailable', null]) await fixture(async (engine, counts) => {
    const stages = [];
    const result = await engine.interpret(demoCommand, 'auto', '', source => stages.push({ source, ...counts() }));
    assert.deepEqual(stages, [{ source: InferenceSource.IN_CLOUD, requests: 0, prompts: 0 }]);
    assert.equal(result.source, InferenceSource.IN_CLOUD);
    assert.deepEqual(result.proposal.product, proposal.product);
    assert.deepEqual(counts(), { requests: 1, prompts: 0 });
  }, { available });
});
test('automatic mode prefers Nano and stays local offline',async()=>{
  for(const offline of [false,true])await fixture(async(engine,counts)=>{
    const stages = [];
    const result = await engine.interpret(demoCommand, 'auto', '', source => stages.push({ source, ...counts() }));
    assert.deepEqual(stages, [{ source: InferenceSource.ON_DEVICE, requests: 0, prompts: 0 }]);
    assert.equal(result.source,InferenceSource.ON_DEVICE);assert.equal(counts().requests,0);
  },{offline});
});
test('local failures never send prompts to the cloud',async()=>{
  await fixture(async(engine,counts)=>{await assert.rejects(engine.interpret('Crea un café','local'));assert.equal(counts().requests,0);},{createFails:true});
  await fixture(async(engine,counts)=>{await assert.rejects(engine.interpret('Crea un café','local'));assert.equal(counts().requests,0);},{available:'unavailable'});
});
test('an absent Chrome API is rejected before strict-local generation can reach the network',async()=>{
  await fixture(async(engine,counts)=>{
    delete globalThis.LanguageModel;
    await assert.rejects(engine.interpret('Crea un café','local'));
    assert.equal(counts().requests,0);
  });
});
test('offline without a prepared model and cloud-only offline fail without network attempts',async()=>{
  await fixture(async(engine,counts)=>{for(const mode of ['auto','local','cloud'])await assert.rejects(engine.interpret('Crea un café',mode));
    assert.equal(counts().requests,0);
  },{offline:true,available:'downloadable'});
});
