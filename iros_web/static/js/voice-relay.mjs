import { t } from './i18n.mjs';
// Minimal LiveSession interface consumed by Firebase's audio conversation helper.
// Credentials travel in the first same-origin frame, never in a URL or storage.
const messages = {
  'auth-invalid': t('Tu sesión no es válida. Vuelve a iniciar sesión y conecta a Roni.'),
  'app-check-invalid': t('Firebase rechazó App Check. Recarga Business; si ocurre en localhost, comprueba que el token de depuración esté registrado para esta aplicación.'),
  'api-disabled': t('Habilita Firebase AI Logic con Gemini Developer API en la consola de Firebase.'),
  'quota-exceeded': t('Se alcanzó la cuota de voz de Firebase. Revisa la cuota del proyecto antes de volver a conectar.'),
  'upstream-policy': t('Firebase cerró la sesión de voz por una restricción del servicio. Revisa la configuración del modelo Live; el servidor registró el código del cierre.'),
  'message-too-large': t('El servicio de voz recibió un fragmento de audio demasiado grande. Vuelve a conectar a Roni.'),
  'invalid-response': t('Roni recibió una respuesta de voz que no pudo interpretar. Recarga Business y vuelve a conectar.'),
  busy: t('Ya hay una sesión de Roni abierta o el servicio está ocupado. Cierra la otra sesión y vuelve a intentarlo.'),
  'session-expired': t('La sesión de voz terminó. Vuelve a conectar a Roni para continuar.'),
};
function relayError(code) {
  return { code: `voice/${code}`, userMessage: messages[code] || t('No se pudo mantener la conexión con Roni. Vuelve a conectar; si continúa, revisa Firebase AI Logic y la conexión a internet.') };
}

export function connectVoiceRelay({ authToken, appCheckToken, onProposal, onTheme, onContent, location = globalThis.location, WebSocketClass = globalThis.WebSocket }) {
  const url = new URL('/business/voice/live', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return new Promise((resolve, reject) => {
    const socket = new WebSocketClass(url.href);
    let settled = false;
    let incoming = Promise.resolve();
    const proposals = new Set();
    const session = new RelaySession(socket);
    const timer = setTimeout(() => session.finish(relayError('connection-failed')), 25000);
    session.onFinish = error => {
      clearTimeout(timer);
      if (!settled) { settled = true; reject(error || relayError('connection-failed')); }
    };
    socket.onopen = () => {
      socket.send(JSON.stringify({ authToken, appCheckToken }));
      authToken = appCheckToken = null;
    };
    socket.onmessage = event => {
      // Blob.text() is asynchronous. Serialize all messages so audio, turn
      // completion and interruption events retain their original wire order.
      incoming = incoming.then(async () => {
        if (session.isClosed) return;
        let data = event.data;
        if (data instanceof Blob) data = await data.text();
        else if (data instanceof ArrayBuffer) data = new TextDecoder('utf-8', { fatal: true }).decode(data);
        if (typeof data !== 'string') throw new Error('Unsupported response type');
        const message = JSON.parse(data);
        if (session.isClosed) return;
        if (message.error) { session.finish(relayError(message.error.code)); return; }
        if (message.ready === true && !settled) {
          settled = true;
          clearTimeout(timer);
          resolve(session);
        } else if (message.proposal) {
          const { id, data } = message.proposal;
          if (typeof id !== 'string' || proposals.has(id)) return;
          proposals.add(id);
          onProposal?.(data, session, id);
        } else if (message.themeChange) {
          const { id, theme } = message.themeChange;
          if (typeof id !== 'string' || !id || id.length > 128) return;
          let applied = false;
          try { applied = onTheme?.(theme, session) === true; } catch { /* Report an unsuccessful change. */ }
          socket.send(JSON.stringify({ themeResult: { id, applied } }));
        } else if (message.serverContent) {
          const content = message.serverContent;
          const suppressAudio = onContent?.(content, session)?.suppressAudio;
          const modelTurn = content.modelTurn && { ...content.modelTurn, parts: (content.modelTurn.parts || [])
            .filter(part => !suppressAudio || !part.inlineData).map(part => ({
            ...part, type: part.inlineData ? 'inlineData' : 'text',
          })) };
          session.enqueue({ ...content, ...(modelTurn && { modelTurn }), type: 'serverContent' });
        }
      }).catch(() => session.finish(relayError('invalid-response')));
      return incoming;
    };
    socket.onerror = () => { void incoming.then(() => session.finish(relayError('connection-failed'))); };
    socket.onclose = () => { void incoming.then(() => session.finish(relayError('upstream-closed'))); };
  });
}

class RelaySession {
  constructor(socket) {
    this.socket = socket;
    this.isClosed = false;
    this.inConversation = false;
    this.queue = [];
  }
  enqueue(message) {
    if (this.isClosed) return;
    if (this.queue.length >= 128) { this.finish(relayError('connection-failed')); return; }
    this.queue.push(message);
    this.wake?.();
  }
  async *receive() {
    while (!this.isClosed) {
      if (!this.queue.length) await new Promise(resolve => { this.wake = resolve; });
      this.wake = null;
      if (!this.isClosed && this.queue.length) yield this.queue.shift();
    }
  }
  send(text) {
    if (this.isClosed) throw this.lastError || relayError('upstream-closed');
    this.socket.send(JSON.stringify({ text }));
  }
  sendAudioRealtime(audio) {
    // The SDK deliberately does not await this method; never reject after closure.
    if (this.isClosed) return;
    try {
      if (this.socket.bufferedAmount > 1048576) { this.finish(relayError('connection-failed')); return; }
      this.socket.send(JSON.stringify({ audio }));
    } catch { this.finish(relayError('connection-failed')); }
  }
  finish(error) {
    if (this.isClosed) return;
    this.isClosed = true;
    this.lastError = error;
    this.queue.length = 0;
    this.wake?.();
    this.onFinish?.(error);
    if (this.socket.readyState < 2) this.socket.close();
  }
  close() { this.finish(); }
}
