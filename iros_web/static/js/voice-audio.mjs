import { t } from './i18n.mjs';
// Explicit browser audio graph and bounded 100 ms PCM packets for the relay.
export const captureProcessor = `
class IrosCapture extends AudioWorkletProcessor {
  constructor() { super(); this.samples = new Int16Array(1600); this.index = 0; }
  process(inputs) {
    const input = inputs[0]?.[0];
    if (input) for (const value of input) {
      const sample = Math.max(-1, Math.min(1, value));
      this.samples[this.index++] = sample < 0 ? sample * 32768 : sample * 32767;
      if (this.index === 1600) {
        this.port.postMessage(this.samples, [this.samples.buffer]);
        this.samples = new Int16Array(1600); this.index = 0;
      }
    }
    return true;
  }
}
registerProcessor('iros-capture', IrosCapture);`;

export async function startVoiceAudio(session, { onPlaybackChange = () => {} } = {}) {
  const context = new AudioContext({ sampleRate: 16000 });
  let stream, source, worklet, mute, url, stopped = false, reader;
  const playing = new Set();
  let nextTime = 0;
  let audible = false;
  const updatePlayback = () => {
    const active = !stopped && !session.isClosed && context.state === 'running' && playing.size > 0;
    if (active === audible) return;
    audible = active;
    // A decorative renderer must never interrupt the working audio graph.
    try { onPlaybackChange(active); } catch {}
  };
  const stats = session.audioStats = { captured: 0, received: 0, signal: false, context: context.state };
  const interrupt = () => {
    for (const node of playing) { try { node.stop(); } catch {} }
    playing.clear(); nextTime = context.currentTime;
    updatePlayback();
  };
  const cleanup = async () => {
    if (stopped) return;
    stopped = true; session.inConversation = false;
    interrupt();
    if (worklet) worklet.port.onmessage = null;
    source?.disconnect(); worklet?.disconnect(); mute?.disconnect();
    stream?.getTracks().forEach(track => { track.onended = null; track.stop(); });
    if (url) URL.revokeObjectURL(url);
    if (context.state !== 'closed') await context.close();
  };
  const fail = () => {
    session.close();
    session.lastError = { userMessage: t('Se interrumpió el audio del navegador. Revisa el micrófono y vuelve a conectar a Roni.') };
    void cleanup();
  };
  try {
    // Construct/resume synchronously from the start click, before permission awaits.
    await context.resume();
    if (context.sampleRate !== 16000) throw { userMessage: t('El navegador no pudo preparar audio a 16 kHz. Prueba Chrome actualizado y revisa tu dispositivo de audio.') };
    context.onstatechange = () => { stats.context = context.state; updatePlayback(); };
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (session.isClosed) { await cleanup(); return { stop: cleanup }; }
    if (context.state === 'suspended') await context.resume();
    url = URL.createObjectURL(new Blob([captureProcessor], { type: 'application/javascript' }));
    await context.audioWorklet.addModule(url);
    if (session.isClosed) { await cleanup(); return { stop: cleanup }; }
    source = context.createMediaStreamSource(stream);
    worklet = new AudioWorkletNode(context, 'iros-capture');
    mute = context.createGain(); mute.gain.value = 0;
    source.connect(worklet); worklet.connect(mute); mute.connect(context.destination);
    stream.getTracks().forEach(track => { track.onended = fail; });
    worklet.onprocessorerror = fail;
    worklet.port.onmessage = event => {
      if (stopped || session.isClosed) return;
      const pcm = event.data;
      let energy = 0;
      for (const value of pcm) energy += value * value;
      stats.captured++; stats.signal = Math.sqrt(energy / pcm.length) / 32768 > .005;
      stats.lastCapture = Date.now();
      stats.context = context.state;
      const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
      session.sendAudioRealtime({ mimeType: 'audio/pcm;rate=16000', data: btoa(String.fromCharCode(...bytes)) });
    };
    session.inConversation = true;
    reader = session.receive();
    let finish;
    const stopSignal = new Promise(resolve => { finish = resolve; });
    const receive = (async () => {
      try {
        while (!stopped) {
          const result = await Promise.race([reader.next(), stopSignal]);
          if (!result || result.done || stopped) break;
          const message = result.value;
          if (message.interrupted) interrupt();
          for (const part of message.modelTurn?.parts || []) {
            if (!part.inlineData?.mimeType?.startsWith('audio/')) continue;
            const bytes = Uint8Array.from(atob(part.inlineData.data), char => char.charCodeAt(0));
            if (!bytes.length || bytes.length % 2) throw Error('Invalid PCM');
            const samples = new Int16Array(bytes.buffer);
            const buffer = context.createBuffer(1, samples.length, 24000);
            const channel = buffer.getChannelData(0);
            samples.forEach((value, index) => { channel[index] = value / 32768; });
            const node = context.createBufferSource(); node.buffer = buffer;
            node.connect(context.destination); playing.add(node);
            node.onended = () => { playing.delete(node); updatePlayback(); };
            nextTime = Math.max(nextTime, context.currentTime);
            node.start(nextTime); nextTime += buffer.duration; stats.received++;
            updatePlayback();
          }
        }
      } catch { fail(); }
      finally { await cleanup(); }
    })();
    return { async stop() { finish(); await cleanup(); await receive; } };
  } catch (error) { await cleanup(); throw error; }
}
