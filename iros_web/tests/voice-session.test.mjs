import test from 'node:test';
import assert from 'node:assert/strict';
import { VoiceSession } from '../static/js/voice-session.mjs';

function fixture(overrides = {}) {
  const calls = [];
  const session = {
    close: async () => { calls.push('close'); },
    send: async (...args) => { calls.push(['send', ...args]); },
  };
  const controller = { stop: async () => { calls.push('stopAudio'); } };
  const voice = new VoiceSession({
    connect: async () => session,
    startAudio: async () => { calls.push('startAudio'); return controller; },
    onChange: state => calls.push(state),
    ...overrides,
  });
  return { voice, calls, session, controller };
}

test('connection does not open the microphone; start greets and text uses the same session', async () => {
  const { voice, calls } = fixture();
  assert.equal(await voice.send('Hola'), false);
  await voice.connect();
  assert.equal(voice.state, 'ready');
  assert.ok(!calls.includes('startAudio'));
  await voice.start();
  assert.equal(voice.state, 'active');
  assert.match(calls.find(c => Array.isArray(c))[1], /Saluda brevemente/);
  assert.equal(await voice.send('Hola'), true);
  assert.deepEqual(calls.at(-1), ['send', 'Hola', true]);
  await voice.stop();
  assert.deepEqual(calls.slice(-4), ['stopping', 'stopAudio', 'close', 'idle']);
});

test('cancelled connection closes a late socket without reactivating', async () => {
  let finish;
  const { voice, calls, session } = fixture({ connect: () => new Promise(resolve => { finish = resolve; }) });
  const pending = voice.connect();
  await voice.stop();
  finish(session);
  await pending;
  assert.equal(voice.state, 'idle');
  assert.equal(calls.at(-1), 'close');
  assert.ok(!calls.includes('ready'));
});

test('cancelling while microphone permission is pending stops a late microphone', async () => {
  let finish;
  const { voice, calls, controller } = fixture({ startAudio: () => new Promise(resolve => { finish = resolve; }) });
  await voice.connect();
  const pending = voice.start();
  await voice.stop();
  finish(controller);
  await pending;
  assert.equal(voice.state, 'idle');
  assert.ok(calls.includes('stopAudio'));
  assert.ok(!calls.includes('active'));
});

test('microphone denial releases the socket and allows reconnecting', async () => {
  const { voice, calls } = fixture({ startAudio: async () => { throw new DOMException('Denied', 'NotAllowedError'); } });
  await voice.connect();
  await voice.start();
  assert.equal(voice.state, 'error');
  assert.ok(calls.includes('close'));
  await voice.connect();
  assert.equal(voice.state, 'ready');
});

test('send failure shuts down audio and connection', async () => {
  const { voice, calls, session } = fixture();
  await voice.connect();
  await voice.start();
  session.send = async () => { throw new Error('Disconnected'); };
  assert.equal(await voice.send('Hola'), false);
  assert.equal(voice.state, 'error');
  assert.ok(calls.includes('stopAudio'));
  assert.ok(calls.includes('close'));
});

test('audio cleanup failure still closes the socket', async () => {
  const { voice, calls, controller } = fixture();
  await voice.connect();
  await voice.start();
  controller.stop = async () => { throw new Error('Audio shutdown failed'); };
  await voice.stop();
  assert.ok(calls.includes('close'));
  assert.equal(voice.state, 'idle');
});

test('a new Live session uses the context supplied after local mode', async () => {
  const { voice, calls } = fixture({ opening: () => 'Recent local context: Café, 45 MXN' });
  await voice.connect();
  await voice.start();
  assert.ok(calls.some(call => Array.isArray(call) && call[1] === 'Recent local context: Café, 45 MXN'));
});
