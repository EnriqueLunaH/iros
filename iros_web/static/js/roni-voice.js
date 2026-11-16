import { getToken } from '@firebase/app-check';
import { getLiveGenerativeModel, ResponseModality, startAudioConversation } from '@firebase/ai';
import { getFirebaseContext } from './firebase-client.js';
import { initNano } from './roni-nano.js';
import { initCatalog } from './catalog-ui.js';
import { VoiceSession } from './voice-session.mjs';
import { createRoniToast } from './roni-toast.js';

const toggle = document.querySelector('#roni-voice-toggle');
const feedback = document.querySelector('#command-feedback');
const showFeedback = createRoniToast(document.querySelector('#roni-toast'), feedback, document.querySelector('#roni-toast-close'));
const form = document.querySelector('#roni-command-form');
const command = document.querySelector('#roni-command');
let model;
let connectionTimer;
let readyTimer;
let signedIn = false;

function errorText(error) {
  if (error?.name === 'NotAllowedError') return 'Permite el acceso al micrófono en tu navegador y vuelve a conectar a Roni.';
  if (error?.name === 'NotFoundError') return 'Conecta un micrófono y vuelve a intentarlo.';
  if (error?.name === 'NotReadableError') return 'No se puede usar el micrófono. Revisa si otra aplicación lo está ocupando.';
  if (error?.code?.startsWith('appCheck/')) return 'No se pudo validar App Check. En localhost, registra el token de depuración de la consola del navegador en Firebase y vuelve a intentarlo.';
  if (error?.code === 'ai/api-not-enabled') return 'Habilita Firebase AI Logic con Gemini Developer API en la consola de Firebase.';
  if (error?.userMessage) return error.userMessage;
  return 'No se pudo mantener la conexión con Roni. Revisa Firebase AI Logic, App Check y la conexión a internet; vuelve a conectar.';
}

const labels = {
  idle: ['Desconectada', 'Toca para conectar'],
  connecting: ['Conectando…', 'Toca para cancelar'],
  ready: ['Lista para hablar', 'Toca para iniciar voz'],
  starting: ['Abriendo micrófono…', 'Toca para cancelar'],
  active: ['Voz conectada', 'Toca para terminar'],
  stopping: ['Cerrando…', 'Cerrando…'],
  error: ['Sin conexión', 'Toca para reconectar'],
};

const voice = new VoiceSession({
  async connect() {
    if (!signedIn) throw { userMessage: 'Inicia sesión para hablar con Roni.' };
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) {
      throw { userMessage: 'Abre Business en Chrome con HTTPS o localhost para utilizar la voz y el micrófono.' };
    }
    if (!model) {
      const { ai, appCheck, config } = await getFirebaseContext();
      await getToken(appCheck);
      model = getLiveGenerativeModel(ai, {
        model: config.model,
        systemInstruction: 'Eres Roni, asistente de voz de IROS Business para vendedores. Habla en español de México, con tono cálido y respuestas breves. Esta es la primera prueba de conversación. No tienes herramientas, acceso al inventario ni permisos para crear, consultar, editar o eliminar productos. No afirmes haber realizado operaciones ni inventes datos de la tienda. Si piden gestionar productos, explica que esa función llegará después. Puedes conversar y explicar cómo ayudarás a gestionar una tienda.',
        generationConfig: {
          responseModalities: [ResponseModality.AUDIO],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
        },
      });
    }
    return model.connect();
  },
  startAudio: startAudioConversation,
  onChange(state, error) {
    clearTimeout(connectionTimer);
    clearTimeout(readyTimer);
    const [description, action] = labels[state];
    document.querySelector('#roni-voice-action').textContent = action;
    toggle.setAttribute('aria-label', `Roni: ${description}. ${action}`);
    toggle.disabled = state === 'stopping';
    toggle.setAttribute('aria-pressed', String(state === 'active'));
    document.querySelector('#roni-sidebar-status').textContent = description;
    document.querySelector('#roni-mic-status').textContent = state === 'active'
      ? 'Micrófono activo · Respuestas por voz'
      : 'El micrófono está apagado.';
    if (state === 'ready') {
      document.querySelector('#roni-mic-status').textContent = 'Inicia la voz y permite el micrófono para escuchar a Roni.';
      readyTimer = setTimeout(() => void voice.stop(), 60000);
    }
    if (state === 'connecting') {
      const version = voice.version;
      connectionTimer = setTimeout(() => void voice.fail({ userMessage: 'La conexión tardó demasiado. Comprueba App Check y vuelve a intentarlo.' }, version), 30000);
    }
    if (state === 'active') showFeedback('Roni está conectada. Puedes hablarle; responderá con voz. El campo superior interpreta productos con Nano. Por ahora no modifica productos.');
    if (state === 'error') showFeedback(errorText(error));
  },
});

toggle.addEventListener('click', () => {
  if (!signedIn) { document.querySelector('#catalog-login').focus(); return; }
  if (voice.state === 'ready') void voice.start();
  else if (['active', 'connecting', 'starting'].includes(voice.state)) void voice.stop();
  else void voice.connect();
});
let voiceAccount = null;
document.addEventListener('iros:auth', event => {
  signedIn = !!event.detail.uid;
  if (voiceAccount !== event.detail.uid && voice.state !== 'idle') void voice.stop();
  voiceAccount = event.detail.uid;
});
const catalog = initCatalog({ showFeedback });
const nano = initNano({ showFeedback, catalog });
form.addEventListener('submit', async event => {
  event.preventDefault();
  const text = command.value.trim();
  if (!text) return;
  await nano.interpret(text);
});

// The SDK consumes receive() exclusively. Watch its public lifetime flags instead.
setInterval(() => {
  if (voice.state === 'active' && (voice.session?.isClosed || !voice.session?.inConversation)) {
    void voice.fail({ userMessage: 'La sesión de voz terminó. Puedes volver a conectar a Roni.' }, voice.version);
  } else if (voice.state === 'ready' && voice.session?.isClosed) {
    void voice.stop();
  }
}, 1000);
window.addEventListener('pagehide', () => void voice.stop());
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !['idle', 'error'].includes(voice.state)) void voice.stop();
});
