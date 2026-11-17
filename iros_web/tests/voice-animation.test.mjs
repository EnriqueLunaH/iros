import test from 'node:test';
import assert from 'node:assert/strict';
import { createVoiceAnimation } from '../static/js/voice-animation.mjs';

test('cached templates without animation markup preserve voice controls', () => {
  const controller = createVoiceAnimation({ container: null, fallback: null, status: null,
    motion: {}, loadAnimation() { assert.fail('Missing markup must not initialize a renderer'); } });
  assert.doesNotThrow(() => controller.setSpeaking(true));
  assert.doesNotThrow(() => controller.setSpeaking(false));
  controller.destroy();
});

function fixture({ reduced = false, failLoading = false } = {}) {
  const motion = Object.assign(new EventTarget(), { matches: reduced });
  const document = Object.assign(new EventTarget(), { hidden: false });
  const container = { hidden: true, dataset: { animation: '/static/animations/bar-loader.json' } };
  const fallback = { hidden: false }, status = {};
  const events = {}, calls = [];
  const animation = {
    addEventListener: (name, callback) => { events[name] = callback; },
    play: () => calls.push('play'),
    goToAndStop: (frame, isFrame) => { assert.equal(frame, 0); assert.equal(isFrame, true); calls.push('stop'); },
    destroy: () => calls.push('destroy'),
  };
  const controller = createVoiceAnimation({ container, fallback, status, motion, document,
    loadAnimation(options) {
      assert.equal(options.autoplay, false);
      assert.equal(options.loop, true);
      assert.equal(options.path, container.dataset.animation);
      if (failLoading) throw Error('Renderer unavailable');
      return animation;
    },
  });
  return { controller, motion, document, container, fallback, status, events, calls };
}

test('idle stays still; a delayed load uses the latest playback state, including a completed turn', () => {
  const f = fixture();
  f.controller.setSpeaking(true);
  f.controller.setSpeaking(false);
  f.events.DOMLoaded();
  assert.deepEqual(f.calls, ['stop']);
  assert.equal(f.container.hidden, false);
  assert.equal(f.fallback.hidden, true);
  f.controller.setSpeaking(true);
  assert.equal(f.calls.at(-1), 'play');
  assert.equal(f.status.textContent, 'Roni está hablando.');
  f.controller.setSpeaking(false);
  assert.equal(f.calls.at(-1), 'stop');
  assert.equal(f.status.textContent, 'Roni en silencio.');
  f.controller.destroy();
});

test('an in-progress response starts when the JSON finishes loading', () => {
  const f = fixture();
  f.controller.setSpeaking(true);
  f.events.DOMLoaded();
  assert.deepEqual(f.calls, ['play']);
  f.controller.destroy();
});

test('reduced motion works on initial load and changes during playback, without hiding speaking text', () => {
  const f = fixture({ reduced: true });
  f.events.DOMLoaded();
  f.controller.setSpeaking(true);
  assert.ok(!f.calls.includes('play'));
  assert.equal(f.status.textContent, 'Roni está hablando.');
  f.motion.matches = false;
  f.motion.dispatchEvent(new Event('change'));
  assert.equal(f.calls.at(-1), 'play');
  f.motion.matches = true;
  f.motion.dispatchEvent(new Event('change'));
  assert.equal(f.calls.at(-1), 'stop');
  f.controller.destroy();
});

test('hidden documents stop and stale playback does not resume on return', () => {
  const f = fixture();
  f.events.DOMLoaded();
  f.controller.setSpeaking(true);
  f.document.hidden = true;
  f.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.calls.at(-1), 'stop');
  f.controller.setSpeaking(false);
  f.document.hidden = false;
  f.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.calls.at(-1), 'stop');
  f.controller.destroy();
  const before = f.calls.length;
  f.motion.dispatchEvent(new Event('change'));
  f.events.DOMLoaded();
  assert.equal(f.calls.length, before);
});

test('JSON and renderer failures keep a static fallback and do not throw into audio', () => {
  for (const failure of ['data_failed', 'error', 'throw']) {
    const f = fixture({ failLoading: failure === 'throw' });
    if (failure !== 'throw') f.events[failure]();
    assert.doesNotThrow(() => f.controller.setSpeaking(true));
    assert.equal(f.fallback.hidden, false);
    assert.equal(f.container.hidden, true);
    assert.equal(f.status.textContent, 'Roni está hablando.');
    f.controller.destroy();
  }
});
