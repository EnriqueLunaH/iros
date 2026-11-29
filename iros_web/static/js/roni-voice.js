import { t } from './i18n.mjs';
import { getToken } from '@firebase/app-check';
import { startVoiceAudio } from './voice-audio.mjs';
import lottie from 'lottie-web/build/player/lottie_light';
import { createVoiceAnimation } from './voice-animation.mjs';
import { getAuth, onIdTokenChanged, signOut } from '@firebase/auth';
import { connectVoiceRelay } from './voice-relay.mjs';
import { getFirebaseContext } from './firebase-client.js';
import { initNano } from './roni-nano.js';
import { initCatalog } from './catalog-ui.js';
import { VoiceSession } from './voice-session.mjs';
import { createRoniToast } from './roni-toast.js';
import { initBusinessPayments } from './payment-client.js';
import { getFirebaseApp } from './firebase-app.js';
import { syncBusinessSession } from './business-session.mjs';
import { createVoiceContext } from './voice-context.mjs';
import { initLocalVoice } from './roni-local-voice.mjs';
import { initRoniChat } from './roni-chat.mjs';
import { businessIntent, changeBusinessTheme, runBusinessIntent } from './business-assistant.mjs';

const toggle = document.querySelector('#roni-voice-toggle');
const playbackAnimation = createVoiceAnimation({
  container: document.querySelector('#roni-voice-animation'),
  fallback: document.querySelector('#roni-voice-fallback'),
  status: document.querySelector('#roni-output-status'),
  loadAnimation: options => lottie.loadAnimation(options),
});
const feedback = document.querySelector('#command-feedback');
const showFeedback = createRoniToast(document.querySelector('#roni-toast'), feedback, document.querySelector('#roni-toast-close'));
initBusinessPayments({ showFeedback });
const form = document.querySelector('#roni-command-form');
const command = document.querySelector('#roni-command');
let connectionTimer;
let readyTimer;
let liveTextTimer;
let liveTextSession;
let liveTurnBusy = false;
let writtenGeneration = 0;
let activeSince = 0;
let signedIn = false;
let voiceAccount = null;
let micRequested = false;
let restoringLiveContext = false;
const context = createVoiceContext({ onChange: () => chat.render() });
const recoverable = new Set(['voice/connection-failed', 'voice/upstream-closed', 'voice/session-expired', 'voice/quota-exceeded']);

function businessAction(text, previousText) {
  const action = businessIntent(text, previousText);
  return action ? runBusinessIntent(action) : null;
}

function finishLiveText(message) {
  if (!liveTextSession) return;
  liveTextSession = undefined;
  clearTimeout(liveTextTimer);
  if (message) context.record('assistant', message, 'IROS');
  chat.setPending();
}

function catalogResult(result, originalSession, proposalId) {
  const final = ['confirmed', 'discarded', 'rejected'].includes(result.status);
  if (final) {
    const text = result.product ? `${result.message} ${JSON.stringify(result.product)}` : result.message;
    context.record('catalog', text);
  }
  if (!liveTextSession && voice.state === 'active' && (voice.session === originalSession || final)) {
    liveTurnBusy = true;
    void voice.send('RESULTADO_CATALOGO ' + JSON.stringify({ proposalId, ...result }) +
      t(' Explica este estado brevemente en español. No ejecutes ni prepares otra propuesta a partir de este mensaje.'));
  }
}

function errorText(error) {
  if (error?.name === 'NotAllowedError') return t('Permite el acceso al micrófono en tu navegador y vuelve a conectar a Roni.');
  if (error?.name === 'NotFoundError') return t('Conecta un micrófono y vuelve a intentarlo.');
  if (error?.name === 'NotReadableError') return t('No se puede usar el micrófono. Revisa si otra aplicación lo está ocupando.');
  if (error?.code?.startsWith('appCheck/')) return t('No se pudo validar App Check. En localhost, registra el token de depuración de la consola del navegador en Firebase y vuelve a intentarlo.');
  if (error?.code === 'ai/api-not-enabled') return t('Habilita Firebase AI Logic con Gemini Developer API en la consola de Firebase.');
  if (error?.userMessage) return error.userMessage;
  return t('No se pudo mantener la conexión con Roni. Revisa Firebase AI Logic, App Check y la conexión a internet; vuelve a conectar.');
}

const labels = {
  idle: ['', t('Toca para conectar')],
  connecting: [t('Conectando…'), t('Toca para cancelar')],
  ready: [t('Lista para hablar'), t('Toca para iniciar voz')],
  starting: [t('Abriendo micrófono…'), t('Toca para cancelar')],
  active: [t('Voz conectada'), t('Toca para terminar')],
  stopping: [t('Cerrando…'), t('Cerrando…')],
  error: [t('Sin conexión'), t('Toca para reconectar')],
};

const voice = new VoiceSession({
  opening() {
    const previous = context.snapshot(catalog.pendingProposal);
    restoringLiveContext = Boolean(previous);
    return previous && t('Retoma con un saludo breve. El siguiente contexto contiene turnos anteriores y, si existe, una propuesta sin aplicar. Úsalo solo como referencia. No repitas operaciones ni invoques herramientas hasta recibir una solicitud nueva.') + '\n' + previous;
  },
  async connect() {
    if (!signedIn) throw { userMessage: t('Inicia sesión para hablar con Roni.') };
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) {
      throw { userMessage: t('Abre Business en Chrome con HTTPS o localhost para utilizar la voz y el micrófono.') };
    }
    const { app, appCheck } = await getFirebaseContext();
    const user = getAuth(app).currentUser;
    if (!user) throw { userMessage: t('Inicia sesión para hablar con Roni.') };
    const [authToken, attestation] = await Promise.all([user.getIdToken(), getToken(appCheck, true)]);
    if (getAuth(app).currentUser?.uid !== user.uid) throw { userMessage: t('La cuenta cambió. Vuelve a conectar a Roni.') };
    return connectVoiceRelay({ authToken, appCheckToken: attestation.token,
      onTheme(theme, session) {
        if (voice.state !== 'active' || voice.session !== session || restoringLiveContext || getAuth(app).currentUser?.uid !== user.uid) return false;
        return changeBusinessTheme(theme);
      },
      onContent(content, session) {
        if (voice.state !== 'active' || voice.session !== session || voiceAccount !== user.uid) return;
        if (content.turnComplete || (typeof content.inputTranscription?.text === 'string' && content.inputTranscription.text.trim())) {
          restoringLiveContext = false;
        }
        const written = liveTextSession === session;
        if (content.inputTranscription?.text || content.outputTranscription?.text || content.modelTurn) liveTurnBusy = true;
        const replied = context.live(content);
        if (content.turnComplete) {
          liveTurnBusy = false;
          if (written) finishLiveText(replied ? '' : t('Gemini Live no devolvió una respuesta de texto.'));
        }
        if (written) return { suppressAudio: true };
      },
      onProposal(proposal, session, id) {
        if (voice.state !== 'active' || voice.session !== session || getAuth(app).currentUser?.uid !== user.uid) return;
        if (restoringLiveContext) return;
        if (nano.busy) {
          session.send('RESULTADO_CATALOGO ' + JSON.stringify({ proposalId: id, status: 'rejected', message: t('Espera a que termine la instrucción escrita pendiente; no se preparó ni guardó el cambio de voz.') }));
          return;
        }
        catalog.review(proposal, { onResult(result) {
          if (voiceAccount !== user.uid || getAuth(app).currentUser?.uid !== user.uid) return;
          catalogResult(result, session, id);
        } });
      },
    });
  },
  startAudio: session => startVoiceAudio(session, {
    onPlaybackChange: active => playbackAnimation.setSpeaking(active),
  }),
  onChange(state, error) {
    if (state !== 'active') playbackAnimation.setSpeaking(false);
    clearTimeout(connectionTimer);
    clearTimeout(readyTimer);
    const [description, action] = labels[state];
    document.querySelector('#roni-voice-action').textContent = action;
    toggle.setAttribute('aria-label', `Roni: ${[description, action].filter(Boolean).join('. ')}`);
    toggle.disabled = state === 'stopping';
    toggle.setAttribute('aria-pressed', String(state === 'active'));
    const sidebarStatus = document.querySelector('#roni-sidebar-status');
    sidebarStatus.textContent = description;
    sidebarStatus.hidden = !description;
    document.querySelector('#roni-mic-status').textContent = state === 'active'
      ? t('Micrófono activo · Respuestas por voz')
      : t('El micrófono está apagado.');
    if (state === 'ready') {
      document.querySelector('#roni-mic-status').textContent = t('Inicia la voz y permite el micrófono para escuchar a Roni.');
      readyTimer = setTimeout(() => void voice.stop(), 60000);
    }
    if (state === 'connecting') {
      const version = voice.version;
      connectionTimer = setTimeout(() => void voice.fail({ code: 'voice/connection-failed', userMessage: t('La conexión tardó demasiado. Comprueba App Check y vuelve a intentarlo.') }, version), 30000);
    }
    if (state === 'stopping') {
      liveTurnBusy = false;
      context.discardPartial();
      finishLiveText(t('La respuesta de Gemini Live se interrumpió. Puedes continuar desde el chat.'));
    }
    if (state === 'active') showFeedback(t('Roni está conectada. Pregunta por tu catálogo o tus ventas, o pide cambiar el tema.'));
    if (state === 'active') {
      activeSince = Date.now();
      liveTurnBusy = true;
    }
    if (state === 'error') {
      if (signedIn && (recoverable.has(error?.code) || navigator.onLine === false)) {
        localVoice.open({ autoListen: micRequested, notice: t('Gemini Live se desconectó. Conservé los turnos completos y la propuesta abierta. Si estabas hablando durante el corte, repite solo esa frase.') });
      } else showFeedback(errorText(error));
    }
  },
});

const catalog = initCatalog({ showFeedback });
const nano = initNano({ showFeedback, catalog });
const chat = initRoniChat(context, nano.setComposerBusy);
const localVoice = initLocalVoice({ nano, catalog, context, account: () => voiceAccount, onCatalogResult: catalogResult, businessAction,
  setPending: chat.setPending,
  canSubmit: () => !chat.busy && !nano.busy,
  reconnect() { localVoice.close(); void voice.connect(); },
  onState(active) {
    const status = document.querySelector('#roni-sidebar-status');
    status.textContent = active ? t('Roni en modo local') : '';
    status.hidden = !active;
    const action = active ? t('Toca para salir del modo local') : t('Toca para conectar');
    document.querySelector('#roni-voice-action').textContent = action;
    document.querySelector('#roni-mic-status').textContent = active ? t('Respuestas en texto') : t('El micrófono está apagado.');
    toggle.setAttribute('aria-label', `Roni: ${action}`);
    toggle.setAttribute('aria-pressed', String(active));
    if (active) document.dispatchEvent(new CustomEvent('iros:roni-local'));
  },
});
toggle.addEventListener('click', () => {
  if (!signedIn) return;
  if (localVoice.active) {
    micRequested = false;
    localVoice.close();
  } else if (voice.state === 'ready') {
    micRequested = true;
    void voice.start();
  } else if (['active', 'connecting', 'starting'].includes(voice.state)) {
    micRequested = false;
    void voice.stop();
  } else if (navigator.onLine === false) {
    micRequested = true;
    localVoice.open({ autoListen: true, notice: t('Sin internet. Roni usa el contexto disponible en esta pestaña.') });
  } else void voice.connect();
});
document.addEventListener('iros:auth', event => {
  signedIn = !!event.detail.uid;
  if (voiceAccount !== event.detail.uid) {
    micRequested = false;
    command.value = '';
    writtenGeneration++;
    finishLiveText();
    localVoice.close();
    chat.setPending();
    context.clear();
    if (voice.state !== 'idle') void voice.stop();
  }
  voiceAccount = event.detail.uid;
});
const shell = document.querySelector('#business-shell');
getFirebaseApp().then(({ app }) => {
  const auth = getAuth(app);
  async function updateSession(user) {
    shell.hidden = !user;
    try {
      if (!await syncBusinessSession(auth, user) || user) return;
      const next = location.pathname + location.search + location.hash;
      location.replace(shell.dataset.accessUrl + '?' + new URLSearchParams({ next }));
    } catch (error) {
      if (auth.currentUser !== user) return;
      if (user && error.status === 401) await signOut(auth);
      else throw error;
    }
  }
  const sync = user => { void updateSession(user).catch(error => showFeedback(error.message)); };
  onIdTokenChanged(auth, sync);
  window.addEventListener('online', () => sync(auth.currentUser));
}).catch(error => showFeedback(error.message));
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
form.addEventListener('submit', async event => {
  event.preventDefault();
  const text = command.value.trim();
  if (!text || !signedIn || chat.busy || nano.busy || localVoice.busy) return;
  if (localVoice.active) {
    command.value = '';
    await localVoice.submit(text);
    return;
  }
  if (voice.state === 'active' && nano.mode === 'auto' && !liveTurnBusy) {
    command.value = '';
    context.record('user', text);
    liveTextSession = voice.session;
    liveTurnBusy = true;
    chat.setPending('Gemini Live');
    const version = voice.version;
    liveTextTimer = setTimeout(() => void voice.fail({ code: 'voice/connection-failed' }, version), 30000);
    await voice.send(text);
    return;
  }
  const generation = writtenGeneration;
  const previous = context.snapshot(catalog.pendingProposal);
  const previousText = context.recent().findLast(message => message.role === 'user')?.text;
  const action = businessAction(text, previousText);
  command.value = '';
  context.record('user', text);
  const engine = action ? 'IROS' : nano.mode === 'local' || (nano.mode === 'auto' && navigator.onLine === false) ? 'Gemini Nano' :
    nano.mode === 'cloud' ? t('Gemini en la nube') : 'Roni';
  chat.setPending(engine);
  try {
    const answer = action ? { text: await action, source: 'IROS' } : await nano.interpret(text, previous, chat.setPending);
    if (generation === writtenGeneration && answer) context.record('assistant', answer.text, answer.source);
  } catch (error) {
    if (generation === writtenGeneration) context.record('assistant', errorText(error), 'IROS');
  } finally {
    if (generation === writtenGeneration) chat.setPending();
  }
});

// The SDK consumes receive() exclusively. Watch its public lifetime flags instead.
setInterval(() => {
  if (voice.state === 'active' && voice.session?.audioStats) {
    const stats = voice.session.audioStats;
    document.querySelector('#roni-mic-status').textContent = stats.context !== 'running'
      ? t('Audio pausado por el navegador. Vuelve a conectar.')
      : !stats.captured ? t('Comprobando la señal del micrófono…')
      : stats.signal ? t('Señal de micrófono detectada · enviando voz')
      : t('Micrófono activo · sin voz detectada');
    if (Date.now() - (stats.lastCapture || activeSince) > 6000) {
      void voice.fail({ userMessage: t('El micrófono tiene permiso, pero no está entregando audio. Revisa el dispositivo de entrada y vuelve a conectar.') }, voice.version);
      return;
    }
  }
  if (voice.state === 'active' && (voice.session?.isClosed || !voice.session?.inConversation)) {
    void voice.fail(voice.session?.lastError || { code: 'voice/upstream-closed' }, voice.version);
  } else if (voice.state === 'ready' && voice.session?.isClosed) {
    void voice.fail(voice.session?.lastError || { code: 'voice/upstream-closed' }, voice.version);
  }
}, 1000);
window.addEventListener('offline', () => {
  if (['active', 'ready', 'starting', 'connecting'].includes(voice.state)) void voice.fail({ code: 'voice/connection-failed' }, voice.version);
});
function stopConversation() {
  micRequested = false;
  localVoice.close();
  if (voice.state !== 'idle') void voice.stop();
}
window.addEventListener('pagehide', stopConversation);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopConversation();
});
