import { initializeApp } from '@firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider, getToken } from '@firebase/app-check';
import { getAI, getLiveGenerativeModel, GoogleAIBackend, ResponseModality, startAudioConversation } from '@firebase/ai';
import { VoiceSession } from './voice-session.mjs';

const toggle = document.querySelector('#roni-voice-toggle');
const cancel = document.querySelector('#roni-voice-cancel');
const status = document.querySelector('#roni-voice-status');
const feedback = document.querySelector('#command-feedback');
const form = document.querySelector('#roni-command-form');
const command = document.querySelector('#roni-command');
let model;
let firebaseApp;
let appCheck;
let voiceConfig;
let connectionTimer;
let readyTimer;

function showFeedback(message) {
  feedback.textContent = message;
  feedback.hidden = false;
}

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
  idle: ['Desconectada', 'Conectar a Roni'],
  connecting: ['Conectando…', 'Conectando…'],
  ready: ['Lista para hablar', 'Iniciar voz'],
  starting: ['Abriendo micrófono…', 'Abriendo micrófono…'],
  active: ['Voz conectada', 'Terminar voz'],
  stopping: ['Cerrando…', 'Cerrando…'],
  error: ['Sin conexión', 'Reconectar a Roni'],
};

const voice = new VoiceSession({
  async connect() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) {
      throw { userMessage: 'Abre Business en Chrome con HTTPS o localhost para utilizar la voz y el micrófono.' };
    }
    if (!model) {
      if (!voiceConfig) {
        const response = await fetch('/business/voice-config', { cache: 'no-store' });
        if (!response.ok) throw new Error('Voice configuration unavailable');
        voiceConfig = await response.json();
      }
      const config = voiceConfig;
      if (config.missing.length) {
        throw { userMessage: `Falta configurar ${config.missing.join(', ')} en el servidor para conectar a Roni.` };
      }
      if (!firebaseApp) {
        firebaseApp = initializeApp(config.firebase, 'iros-business-voice');
        if (config.appCheckDebug && ['localhost', '127.0.0.1'].includes(location.hostname)) {
          self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
        }
        appCheck = initializeAppCheck(firebaseApp, {
          provider: new ReCaptchaEnterpriseProvider(config.appCheckSiteKey || 'localhost-debug'),
          isTokenAutoRefreshEnabled: true,
        });
      }
      await getToken(appCheck);
      model = getLiveGenerativeModel(getAI(firebaseApp, { backend: new GoogleAIBackend() }), {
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
    toggle.textContent = action;
    toggle.disabled = ['connecting', 'starting', 'stopping'].includes(state);
    toggle.setAttribute('aria-pressed', String(state === 'active'));
    cancel.hidden = !['connecting', 'ready', 'starting'].includes(state);
    status.textContent = state === 'error' ? errorText(error) : description;
    document.querySelector('#roni-sidebar-status').textContent = description;
    document.querySelector('#roni-mic-status').textContent = state === 'active'
      ? 'Micrófono activo · Respuestas por voz'
      : 'El micrófono está apagado.';
    if (state === 'ready') {
      status.textContent = 'Pulsa Iniciar voz y permite el micrófono para escuchar el saludo de Roni.';
      readyTimer = setTimeout(() => void voice.stop(), 60000);
    }
    if (state === 'connecting') {
      const version = voice.version;
      connectionTimer = setTimeout(() => void voice.fail({ userMessage: 'La conexión tardó demasiado. Comprueba App Check y vuelve a intentarlo.' }, version), 30000);
    }
    if (state === 'active') showFeedback('Roni está conectada. Puedes hablarle o enviarle un mensaje; responderá con voz. Por ahora no modifica productos.');
    if (state === 'idle') showFeedback('Conversación terminada. Micrófono apagado.');
    if (state === 'error') showFeedback(errorText(error));
  },
});

toggle.addEventListener('click', () => {
  if (voice.state === 'ready') void voice.start();
  else if (voice.state === 'active') void voice.stop();
  else void voice.connect();
});
cancel.addEventListener('click', () => void voice.stop());
form.addEventListener('submit', async event => {
  event.preventDefault();
  const text = command.value.trim();
  if (!text) return;
  if (voice.state !== 'active') {
    showFeedback('Conecta a Roni e inicia la voz para enviar tu mensaje y escuchar su respuesta.');
    toggle.focus();
    return;
  }
  if (await voice.send(text)) {
    if (command.value.trim() === text) command.value = '';
    showFeedback('Mensaje enviado. Escucha la respuesta de Roni.');
  }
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
