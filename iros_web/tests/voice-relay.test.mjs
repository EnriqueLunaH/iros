import test from 'node:test';
import assert from 'node:assert/strict';
import { connectVoiceRelay } from '../static/js/voice-relay.mjs';
import { createVoiceContext } from '../static/js/voice-context.mjs';
import { startAudioConversation } from '@firebase/ai';

class Socket {
  static latest;
  constructor(url) { this.url = url; this.sent = []; this.readyState = 0; this.bufferedAmount = 0; Socket.latest = this; }
  send(raw) { this.sent.push(JSON.parse(raw)); }
  open() { this.readyState = 1; this.onopen(); }
  message(value) { return this.onmessage({ data: JSON.stringify(value) }); }
  binary(value) { return this.onmessage({ data: new Blob([JSON.stringify(value)], { type: 'application/json' }) }); }
  close() { this.readyState = 3; this.onclose?.(); }
}
function fixture(options = {}) {
  const pending = connectVoiceRelay({ authToken: 'fake-auth', appCheckToken: 'fake-check',
    location: new URL('https://iros.example/business'), WebSocketClass: Socket, ...options });
  const socket = Socket.latest;
  socket.open();
  return { pending, socket };
}

test('completed cloud turns survive a socket interruption in the shared context', async () => {
  const context = createVoiceContext();
  const { pending, socket } = fixture({ onContent: content => context.live(content) });
  await socket.message({ ready: true });
  const session = await pending;
  await socket.binary({ serverContent: { inputTranscription: { text: 'Quiero preparar ' } } });
  await socket.message({ serverContent: { inputTranscription: { text: 'un café.' }, outputTranscription: { text: '¿A qué precio?' }, turnComplete: true } });
  await socket.message({ serverContent: { inputTranscription: { text: 'A cuaren' } } });
  await socket.message({ error: { code: 'session-expired' } });
  assert.equal(session.isClosed, true);
  context.discardPartial();
  assert.deepEqual(JSON.parse(context.snapshot(null)).history, [
    { role: 'user', text: 'Quiero preparar un café.' }, { role: 'assistant', text: '¿A qué precio?' },
  ]);
});

test('proposal events reach the review callback once and never write or acknowledge success', async () => {
  const received=[];
  const {pending,socket}=fixture({onProposal:(data,session,id)=>received.push({data,session,id})});
  await socket.message({ready:true}); const session=await pending;
  const proposal={id:'call-1',data:{action:'delete',product:{sku:'CAFE'},message:'Propuesta'}};
  await socket.message({proposal}); await socket.message({proposal});
  assert.equal(received.length,1); assert.equal(received[0].session,session);
  assert.equal(socket.sent.length,1); // Credentials only; no implicit confirmation.
  session.close();
});

test('credentials use only the first frame; audio and text use the same-origin socket', async () => {
  const { pending, socket } = fixture();
  assert.equal(socket.url, 'wss://iros.example/business/voice/live');
  assert.deepEqual(socket.sent, [{ authToken: 'fake-auth', appCheckToken: 'fake-check' }]);
  socket.message({ ready: true });
  const session = await pending;
  session.send('Hola', true);
  session.sendAudioRealtime({ mimeType: 'audio/pcm', data: 'AAA=' });
  assert.deepEqual(socket.sent.slice(1), [{ text: 'Hola' }, { audio: { mimeType: 'audio/pcm', data: 'AAA=' } }]);
  session.close();
});

test('theme calls return a correlated acknowledgement for the active browser', async () => {
  const { pending, socket } = fixture({ onTheme: theme => theme === 'night' });
  await socket.message({ ready: true });
  const session = await pending;
  await socket.message({ themeChange: { id: 'theme-a', theme: 'night' } });
  await socket.message({ themeChange: { id: 'theme-b', theme: 'invalid' } });
  assert.deepEqual(socket.sent.slice(1), [
    { themeResult: { id: 'theme-a', applied: true } }, { themeResult: { id: 'theme-b', applied: false } },
  ]);
  session.close();
});

test('normalizes audio and interruptions for the Firebase audio helper and wakes on close', async () => {
  const { pending, socket } = fixture();
  socket.message({ ready: true });
  const session = await pending;
  const received = session.receive();
  const first = received.next();
  socket.message({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAA=' } }] } } });
  assert.equal((await first).value.modelTurn.parts[0].type, 'inlineData');
  socket.message({ serverContent: { interrupted: true } });
  assert.equal((await received.next()).value.interrupted, true);
  const next = received.next();
  session.close();
  assert.equal((await next).done, true);
  assert.equal(session.isClosed, true);
  assert.equal(socket.readyState, 3);
});

test('Firebase binary JSON plays as browser Blob data without closing the session', async () => {
  const { pending, socket } = fixture();
  await socket.binary({ ready: true });
  const session = await pending;
  const received = session.receive();
  const next = received.next();
  await socket.binary({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAA=' } }] } } });
  assert.equal((await next).value.modelTurn.parts[0].inlineData.data, 'AAA=');
  assert.equal(session.isClosed, false);
  assert.equal(session.lastError, undefined);
  session.close();
});

test('written Live replies keep their transcript and skip audio playback', async () => {
  const { pending, socket } = fixture({ onContent: () => ({ suppressAudio: true }) });
  await socket.message({ ready: true });
  const session = await pending;
  const outputTranscription = { text: 'Hola.' };
  await socket.message({ serverContent: { outputTranscription,
    modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAA=' } }] },
    turnComplete: true } });
  const { value } = await session.receive().next();
  assert.deepEqual(value.outputTranscription, outputTranscription);
  assert.deepEqual(value.modelTurn.parts, []);
  assert.equal(value.turnComplete, true);
  session.close();
});

test('slow Blob decoding preserves audio/interruption order across a socket close', async () => {
  const { pending, socket } = fixture();
  await socket.message({ ready: true });
  const session = await pending;
  const received = session.receive();
  const next = received.next();
  let finish;
  const blob = new Blob([]);
  blob.text = () => new Promise(resolve => { finish = resolve; });
  const first = socket.onmessage({ data: blob });
  const second = socket.message({ serverContent: { interrupted: true } });
  // Allow the first message to enter its asynchronous Blob decoder.
  await Promise.resolve();
  finish(JSON.stringify({ serverContent: { modelTurn: { parts: [{ text: 'hola' }] } } }));
  await first;
  assert.equal((await next).value.modelTurn.parts[0].text, 'hola');
  await second;
  assert.equal((await received.next()).value.interrupted, true);
  const last = received.next();
  const error = socket.binary({ error: { code: 'session-expired' } });
  socket.close();
  await error;
  assert.equal((await last).done, true);
  assert.equal(session.lastError.code, 'voice/session-expired');
});

test('ArrayBuffer JSON is decoded, and malformed binary data has a specific error', async () => {
  const { pending, socket } = fixture();
  await socket.message({ ready: true });
  const session = await pending;
  const received = session.receive();
  const next = received.next();
  await socket.onmessage({ data: new TextEncoder().encode(JSON.stringify({ serverContent: { turnComplete: true } })).buffer });
  assert.equal((await next).value.turnComplete, true);
  await socket.onmessage({ data: new Uint8Array([255]).buffer });
  assert.equal(session.lastError.code, 'voice/invalid-response');
  assert.equal(session.isClosed, true);
});

test('App Check and auth failures reject connection with an actionable toast message', async () => {
  for (const code of ['app-check-invalid', 'auth-invalid']) {
    const { pending, socket } = fixture();
    const rejected = assert.rejects(pending, error => error.code === `voice/${code}` && !!error.userMessage);
    socket.message({ error: { code } });
    await rejected;
    assert.equal(socket.readyState, 3);
  }
});

test('remote closure ends the receive iterator without rejected audio promises', async () => {
  const { pending, socket } = fixture();
  socket.message({ ready: true });
  const session = await pending;
  const next = session.receive().next();
  await socket.message({ error: { code: 'session-expired' } });
  assert.equal((await next).done, true);
  assert.equal(session.lastError.code, 'voice/session-expired');
  assert.doesNotThrow(() => session.sendAudioRealtime({}));
  assert.throws(() => session.send('hola'));
});

test('slow consumers and upload backpressure close bounded queues', async () => {
  for (const upload of [false, true]) {
    const { pending, socket } = fixture();
    socket.message({ ready: true });
    const session = await pending;
    if (upload) {
      socket.bufferedAmount = 1048577;
      session.sendAudioRealtime({});
    } else {
      for (let i = 0; i < 129; i++) await socket.message({ serverContent: { turnComplete: true } });
    }
    assert.equal(session.isClosed, true);
  }
});

test('the real Firebase audio helper captures, plays, interrupts and releases the relay session', async () => {
  const originals = Object.fromEntries(['AudioContext', 'AudioWorkletNode', 'navigator'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  let worklet;
  let trackStopped = false;
  let played = 0;
  let interrupted = 0;
  let contextClosed = false;
  let controller;
  class Context {
    state = 'running'; currentTime = 0; destination = {};
    audioWorklet = { addModule: async () => {} };
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    createBuffer(channels, length, rate) { return { duration: length / rate, getChannelData: () => new Float32Array(length) }; }
    createBufferSource() { return { connect() {}, start() { played++; }, stop() { interrupted++; this.onended?.(); } }; }
    async close() { this.state = 'closed'; contextClosed = true; }
  }
  const values = {
    AudioContext: Context,
    AudioWorkletNode: class { constructor() { this.port = {}; worklet = this; } disconnect() {} },
    navigator: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() { trackStopped = true; } }] }) } },
  };
  for (const [key, value] of Object.entries(values)) Object.defineProperty(globalThis, key, { configurable: true, value });
  const { pending, socket } = fixture();
  socket.message({ ready: true });
  const session = await pending;
  try {
    controller = await startAudioConversation(session);
    assert.equal(session.inConversation, true);
    worklet.port.onmessage({ data: new Int16Array([0, 1]) });
    assert.equal(socket.sent.at(-1).audio.mimeType, 'audio/pcm');
    await socket.binary({ serverContent: { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAAAA==' } }] } } });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(played, 1);
    socket.message({ serverContent: { interrupted: true } });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(interrupted, 1);
    session.close();
    await controller.stop();
    assert.equal(session.inConversation, false);
    assert.equal(trackStopped, true);
    assert.equal(contextClosed, true);
  } finally {
    session.close();
    await controller?.stop();
    for (const [key, descriptor] of Object.entries(originals)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});
