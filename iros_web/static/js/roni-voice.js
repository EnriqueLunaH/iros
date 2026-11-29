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
import { createRoniContext } from './roni-context.mjs';
import { initRoniChat } from './roni-chat.mjs';
import { businessIntent, changeBusinessTheme, describeSales, rememberBusinessSales, runBusinessIntent, saveBusinessName, setBusinessOwner } from './business-assistant.mjs';
import { initBusinessAnalytics } from './business-analytics.mjs';
import { salesEvidence, salesProductFact, salesRecommendations } from './sales-conversation.mjs';

const toggle = document.querySelector('#roni-voice-toggle');
const voiceStatus = document.querySelector('#roni-voice-status');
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
let writtenGeneration = 0;
let activeSince = 0;
let signedIn = false;
let voiceAccount = null;
let lastSales;
const context = createRoniContext({ onChange: () => chat.render() });

const businessActions = { online: () => nano.online, saveStoreName: name => catalog.saveStoreName(name) };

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
  idle: ['', t('Conectar voz')],
  connecting: [t('Conectando…'), t('Cancelar')],
  ready: [t('Lista para hablar'), t('Iniciar voz')],
  starting: [t('Abriendo micrófono…'), t('Cancelar')],
  active: [t('Voz conectada'), t('Terminar voz')],
  stopping: [t('Cerrando…'), t('Cerrando…')],
  error: [t('Sin conexión'), t('Reconectar voz')],
};

const voice = new VoiceSession({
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
      onSales(sales, session) {
        if (voice.session !== session || voiceAccount !== user.uid || getAuth(app).currentUser?.uid !== user.uid) return;
        rememberBusinessSales(sales.period, sales);
        if (Number.isSafeInteger(sales.count) && Number.isSafeInteger(sales.totalCents)) {
          lastSales = { period: sales.period };
          const opened = sales.showReport === true && analytics?.open({ sales });
          context.record('assistant', opened ? t('Abrí el informe en Análisis.') : describeSales(sales.period, sales), 'IROS');
        }
      },
      async onAction(name, args, session, isPending) {
        const isCurrent = () => isPending() && voice.state === 'active' && voice.session === session &&
          getAuth(app).currentUser?.uid === user.uid;
        if (!isCurrent()) return { status: 'unavailable' };
        if (name === 'explicar_paypal') return { status: 'ok', message: await runBusinessIntent({ kind: 'paypal-help' }, businessActions) };
        if (name === 'nombrar_tienda') {
          const result = await saveBusinessName(args.name, businessActions);
          return isCurrent() ? result : { status: 'unavailable' };
        }
        if (name === 'gestionar_carrito' || name === 'generar_codigo_pago') {
          const detail = { name, args, session, isCurrent };
          document.dispatchEvent(new CustomEvent('iros:voice-cart', { detail }));
          return await detail.result;
        }
        return { status: 'unavailable' };
      },
      onTheme(theme, session) {
        if (voice.state !== 'active' || voice.session !== session || getAuth(app).currentUser?.uid !== user.uid) return false;
        return changeBusinessTheme(theme);
      },
      onProposal(proposal, session, id) {
        if (voice.state !== 'active' || voice.session !== session || getAuth(app).currentUser?.uid !== user.uid) return;
        if (nano.busy) {
          session.send('RESULTADO_CATALOGO ' + JSON.stringify({ proposalId: id, status: 'rejected', message: t('Espera a que termine la instrucción escrita pendiente; no se preparó ni guardó el cambio de voz.') }));
          return;
        }
        catalog.review(proposal, { onStatus: showFeedback, onResult(result) {
          if (voice.session !== session || voiceAccount !== user.uid || getAuth(app).currentUser?.uid !== user.uid) return;
          void voice.send('RESULTADO_CATALOGO ' + JSON.stringify({ proposalId: id, ...result }) +
            t(' Explica este estado brevemente en español. No ejecutes ni prepares otra propuesta a partir de este mensaje.'));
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
    if (state === 'active') activeSince = Date.now();
    if (state === 'error' && nano.online) showFeedback(errorText(error));
  },
});

const catalog = initCatalog({ showFeedback, onProposalStatus: message => context.record('assistant', message, 'IROS') });
const nano = initNano({ catalog });
const chat = initRoniChat(context, nano.setComposerBusy);

function syncVoiceAvailability() {
  toggle.hidden = voiceStatus.hidden = !signedIn || !nano.online || document.documentElement.dataset.internetState !== 'online';
  if (toggle.hidden && ['active', 'ready', 'starting', 'connecting'].includes(voice.state)) void voice.stop();
}

toggle.addEventListener('click', () => {
  if (toggle.hidden || !nano.online) return;
  if (voice.state === 'ready') void voice.start();
  else if (['active', 'connecting', 'starting'].includes(voice.state)) void voice.stop();
  else void voice.connect();
});
document.addEventListener('iros:auth', event => {
  signedIn = !!event.detail.uid;
  if (voiceAccount !== event.detail.uid) {
    command.value = '';
    writtenGeneration++;
    chat.setPending();
    context.clear();
    lastSales = undefined;
    setBusinessOwner(event.detail.uid);
    if (voice.state !== 'idle') void voice.stop();
  }
  voiceAccount = event.detail.uid;
  syncVoiceAvailability();
});
const analyticsRoot = document.getElementById('sales-analytics');
const analytics = analyticsRoot && initBusinessAnalytics(analyticsRoot);
document.addEventListener('iros:receipt-visible', ({ detail: { total } }) => {
  if (voice.state !== 'active' || !voiceAccount || !Number.isSafeInteger(total)) return;
  void voice.send('AVISO_PAGO_IROS ' + JSON.stringify({ totalMXN: (total / 100).toFixed(2), currency: 'MXN' }));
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

async function answerBusiness(action, question, previousTurn, isCurrent) {
  let result;
  const summary = await runBusinessIntent(action, { ...businessActions, onReport: data => { result = data; } });
  if (!isCurrent()) return;
  const report = result?.sales.report;
  if (!report) return { text: summary, source: 'IROS' };
  if (action.showReport && analytics?.open(result)) return { text: t('Abrí el informe en Análisis.'), source: 'IROS' };
  if (action.topic) return { text: summary + '\n\n' + salesProductFact(action.topic, report), source: 'IROS' };
  if (!result.sales.count && !report.forecast && !report.pair) return { text: summary, source: 'IROS' };
  const explanation = await nano.explainSales(question, salesEvidence(result), previousTurn, chat.setPending);
  const insight = explanation?.text || salesRecommendations(report).join(' ');
  return { text: insight ? summary + '\n\n' + insight : summary, source: explanation?.source || 'IROS' };
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const text = command.value.trim();
  if (!text || !signedIn || chat.busy || nano.busy) return;
  const generation = writtenGeneration;
  const previous = context.snapshot(catalog.pendingProposal);
  const priorSales = lastSales;
  const action = businessIntent(text, priorSales?.question, analytics?.visiblePeriod || priorSales?.period);
  if (action?.kind !== 'sales' && action?.kind !== 'sales-help') lastSales = undefined;
  command.value = '';
  context.record('user', text);
  const engine = action ? 'IROS' : nano.online ? t('Gemini en la nube') : 'Gemini Nano';
  chat.setPending(engine);
  try {
    const answer = action ? await answerBusiness(action, text, priorSales, () => generation === writtenGeneration) :
      await nano.interpret(text, previous, chat.setPending);
    if (generation === writtenGeneration && answer) {
      if (action?.kind === 'sales') lastSales = { period: action.period, question: text, answer: answer.text.slice(0, 700) };
      context.record('assistant', answer.text, answer.source, answer.catalog);
    }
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
window.addEventListener('offline', syncVoiceAvailability);
window.addEventListener('online', syncVoiceAvailability);
document.addEventListener('iros:network', syncVoiceAvailability);
function stopConversation() {
  if (voice.state !== 'idle') void voice.stop();
}
window.addEventListener('pagehide', stopConversation);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopConversation();
});
