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

async function playbackFixture(t, onPlaybackChange) {
  const keys = ['AudioContext', 'AudioWorkletNode', 'navigator'];
  const originals = keys.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  const output = [], changes = [];
  let context, next;
  const track = { stop() {} };
  const node = () => ({ connect() {}, disconnect() {} });
  class Context {
    sampleRate = 16000; state = 'running'; currentTime = 0; destination = {};
    audioWorklet = { addModule: async () => {} };
    constructor() { context = this; }
    async resume() {}
    createMediaStreamSource() { return node(); }
    createGain() { return { ...node(), gain: {} }; }
    createBuffer(c, n, rate) { return { duration: n / rate, getChannelData: () => new Float32Array(n) }; }
    createBufferSource() {
      const source = { ...node(), start(time) { this.scheduledAt = time; },
        stop() { this.stopped = true; /* Real onended is asynchronous. */ } };
      output.push(source);
      return source;
    }
    async close() { this.state = 'closed'; this.onstatechange?.(); }
  }
  const session = { isClosed: false, sendAudioRealtime() {},
    receive: () => ({ next: () => new Promise(resolve => { next = resolve; }) }),
    close() { this.isClosed = true; next?.({ done: true }); },
  };
  const globals = { AudioContext: Context,
    AudioWorkletNode: class { constructor() { Object.assign(this, node(), { port: {} }); } },
    navigator: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [track] }) } },
  };
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, value });
  let controller;
  t.after(async () => {
    await controller?.stop();
    keys.forEach((key, i) => {
      if (originals[i]) Object.defineProperty(globalThis, key, originals[i]);
      else delete globalThis[key];
    });
  });
  controller = await startVoiceAudio(session, { onPlaybackChange: onPlaybackChange || (active => changes.push(active)) });
  const deliver = async value => {
    next({ value });
    await new Promise(resolve => setImmediate(resolve));
  };
  const chunk = { inlineData: { mimeType: 'audio/pcm;rate=24000', data: Buffer.alloc(4800).toString('base64') } };
  return { context, session, controller, track, output, changes, deliver,
    audio: () => deliver({ modelTurn: { parts: [chunk] } }) };
}

test('playback spans scheduled PCM chunks and ends only when the final source ends', async t => {
  const f = await playbackFixture(t);
  assert.deepEqual(f.changes, []);
  await f.audio();
  await f.audio();
  assert.deepEqual(f.output.map(node => node.scheduledAt), [0, .1]);
  assert.deepEqual(f.changes, [true]);
  await f.deliver({ turnComplete: true });
  assert.deepEqual(f.changes, [true], 'server turnComplete must not cut off buffered audio or its animation');
  f.output[0].onended();
  assert.deepEqual(f.changes, [true]);
  f.output[1].onended();
  assert.deepEqual(f.changes, [true, false]);
  await f.audio();
  assert.deepEqual(f.changes, [true, false, true]);
});

test('interruption cancels the whole queue; late ended events cannot stop a new response', async t => {
  const f = await playbackFixture(t);
  await f.audio();
  await f.audio();
  await f.deliver({ interrupted: true });
  assert.deepEqual(f.changes, [true, false]);
  assert.ok(f.output.every(node => node.stopped));
  await f.audio();
  f.output[0].onended();
  f.output[1].onended();
  assert.deepEqual(f.changes, [true, false, true]);
  await f.controller.stop();
  assert.deepEqual(f.changes, [true, false, true, false]);
});

test('suspended audio pauses the indicator and resumes only with pending playback', async t => {
  const f = await playbackFixture(t);
  await f.audio();
  f.context.state = 'suspended'; f.context.onstatechange();
  assert.deepEqual(f.changes, [true, false]);
  f.context.state = 'running'; f.context.onstatechange();
  assert.deepEqual(f.changes, [true, false, true]);
  f.output[0].onended();
  f.context.state = 'suspended'; f.context.onstatechange();
  f.context.state = 'running'; f.context.onstatechange();
  assert.deepEqual(f.changes, [true, false, true, false]);
});

test('socket closure releases output and clears the playback indicator', async t => {
  const f = await playbackFixture(t);
  await f.audio();
  f.session.close();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.changes, [true, false]);
  assert.equal(f.output[0].stopped, true);
  assert.equal(f.context.state, 'closed');
});

test('capture failure releases output and clears the playback indicator', async t => {
  const f = await playbackFixture(t);
  await f.audio();
  f.track.onended();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.changes, [true, false]);
  assert.equal(f.session.isClosed, true);
});

test('a broken visual callback does not prevent scheduling or cleanup of audible PCM', async t => {
  const f = await playbackFixture(t, () => { throw Error('Decoration failed'); });
  await f.audio();
  assert.equal(f.output.length, 1);
  assert.equal(f.session.audioStats.received, 1);
  assert.equal(f.session.isClosed, false);
  await f.controller.stop();
  assert.equal(f.context.state, 'closed');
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
