import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { captureProcessor, startVoiceAudio } from '../static/js/voice-audio.mjs';

test('the actual capture worklet aggregates one second into ten 16kHz PCM packets', () => {
  let Processor;
  const packets=[];
  vm.runInNewContext(captureProcessor, { AudioWorkletProcessor: class { port={postMessage:packet=>packets.push(packet)}; },
    registerProcessor(name,klass){ Processor=klass; } });
  const worklet=new Processor();
  for(let i=0;i<125;i++) worklet.process([[new Float32Array(128).fill(.25)]]);
  assert.equal(packets.length,10);
  assert.ok(packets.every(packet=>packet.length===1600 && packet[0]>8000));
});

test('capture graph is pulled through a muted destination and audio is played and released', async () => {
  const keys=['AudioContext','AudioWorkletNode','navigator'];
  const originals=Object.fromEntries(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  let worklet, closed=false, trackStopped=false, played=0, context;
  const edges=[];
  const node=name=>({connect(target){edges.push([name,target.name]);},disconnect(){}});
  class Context {
    sampleRate=16000; state='running'; currentTime=0; destination={name:'destination'};
    audioWorklet={addModule:async()=>{}};
    constructor(options){assert.equal(options.sampleRate,16000);context=this;}
    async resume(){}
    createMediaStreamSource(){return node('source');}
    createGain(){return {...node('mute'),name:'mute',gain:{value:1}};}
    createBuffer(c,n,rate){assert.equal(rate,24000);return{duration:n/rate,getChannelData:()=>new Float32Array(n)};}
    createBufferSource(){return{...node('playback'),start(){played++;},stop(){this.onended?.();}};}
    async close(){closed=true;this.state='closed';}
  }
  const values={AudioContext:Context,AudioWorkletNode:class{constructor(){Object.assign(this,node('worklet'));this.name='worklet';this.port={};worklet=this;}},
    navigator:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[{stop(){trackStopped=true;}}]})}}};
  for(const [key,value]of Object.entries(values))Object.defineProperty(globalThis,key,{configurable:true,value});
  let deliver;
  const chunks=[];
  const session={isClosed:false,async *receive(){yield await new Promise(resolve=>{deliver=resolve;});await new Promise(()=>{});},sendAudioRealtime:chunk=>chunks.push(chunk),close(){this.isClosed=true;}};
  let controller;
  try{
    controller=await startVoiceAudio(session);
    assert.deepEqual(edges.slice(0,3),[['source','worklet'],['worklet','mute'],['mute','destination']]);
    worklet.port.onmessage({data:new Int16Array(1600).fill(16000)});
    assert.equal(chunks[0].mimeType,'audio/pcm;rate=16000');
    assert.equal(Buffer.from(chunks[0].data,'base64').length,3200);
    assert.equal(session.audioStats.signal,true);
    deliver({modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm;rate=24000',data:'AAAAAA=='}}]}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(played,1);assert.equal(session.audioStats.received,1);
    await controller.stop();assert.equal(trackStopped,true);assert.equal(closed,true);assert.equal(session.inConversation,false);
  }finally{
    await controller?.stop();
    for(const [key,value]of Object.entries(originals)){if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}
  }
});
