import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from '@firebase/app';
import { getAI, GoogleAIBackend, InferenceSource } from '@firebase/ai';
import { hybridInterpreter } from '../static/js/hybrid-inference.mjs';

const proposal = { action:'create',product:{name:'Americano',price:45,stock:20},message:'Propuesta' };
async function fixture(run, {available='available', offline=false, createFails=false}={}) {
  const original = {fetch:globalThis.fetch, LanguageModel:globalThis.LanguageModel};
  let requests=0, prompts=0;
  globalThis.LanguageModel={availability:async()=>available,create:async()=>{
    if(createFails)throw Error('device failed');
    return {prompt:async()=>{prompts++;return JSON.stringify(proposal);},destroy(){}};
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
    const result=await engine.interpret('Crea un americano a 45 pesos con 20 unidades','local');
    assert.equal(result.source,InferenceSource.ON_DEVICE);assert.equal(result.proposal.product.stock,20);
    assert.deepEqual(counts(),{requests:0,prompts:1});
  },{offline:true});
});
test('automatic mode uses SDK cloud fallback only when Nano is unavailable',async()=>{
  await fixture(async(engine,counts)=>{const result=await engine.interpret('Crea un café a 45 pesos con 20 unidades','auto');
    assert.equal(result.source,InferenceSource.IN_CLOUD);assert.deepEqual(counts(),{requests:1,prompts:0});
  },{available:'unavailable'});
});
test('automatic mode prefers Nano and stays local offline',async()=>{
  for(const offline of [false,true])await fixture(async(engine,counts)=>{
    const result=await engine.interpret('Crea un café a 45 pesos con 20 unidades','auto');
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
