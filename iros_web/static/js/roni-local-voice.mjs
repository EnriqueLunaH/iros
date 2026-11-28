import { language, t } from './i18n.mjs';
import { missingLabels } from './roni-nano.js';

const defaultLanguages = language === 'en' ? ['en-US'] : ['es-MX', 'es-ES', 'es-US'];
const manualRecognition = () => globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;

export async function localSpeechLanguage(Recognition, { languages = defaultLanguages, install = false } = {}) {
  if (typeof Recognition?.available !== 'function' || !('processLocally' in Recognition.prototype)) return null;
  let downloadable;
  for (const lang of languages) {
    const options = { langs: [lang], processLocally: true };
    const state = await Recognition.available(options);
    if (state === 'available') return lang;
    if (!downloadable && state === 'downloadable') downloadable = lang;
  }
  if (install && downloadable && await Recognition.install?.({ langs: [downloadable], processLocally: true })) return downloadable;
  return null;
}

export function initLocalVoice({ nano, catalog, context, account, reconnect, onState, onCatalogResult, recognition = manualRecognition }) {
  const panel = document.querySelector('#roni-local-panel');
  const status = document.querySelector('#roni-local-status');
  const noticeText = document.querySelector('#roni-local-notice');
  const messages = document.querySelector('#roni-local-messages');
  const form = document.querySelector('#roni-local-form');
  const input = document.querySelector('#roni-local-input');
  const send = document.querySelector('#roni-local-send');
  const mic = document.querySelector('#roni-local-mic');
  const live = document.querySelector('#roni-local-reconnect');
  const prepare = document.querySelector('#roni-dictation-prepare');
  const prepareStatus = document.querySelector('#roni-dictation-status');
  let active = false, busy = false, listening = false, adjusting = false;
  let generation = 0, micVersion = 0, speech, restart;

  function renderMessages() {
    messages.replaceChildren(...context.recent().map(({ role, text }) => {
      const item = document.createElement('li');
      item.className = 'p-sm border-b-1 border-b-solid border-subtle';
      const speaker = document.createElement('strong');
      speaker.textContent = role === 'user' ? t('Tú') : 'Roni';
      const body = document.createElement('div');
      body.className = 'roni-local-message';
      body.textContent = text;
      item.append(speaker, body);
      return item;
    }));
    messages.scrollTop = messages.scrollHeight;
  }

  function controls() {
    mic.disabled = adjusting;
    mic.textContent = listening ? t('Detener dictado local') : t('Activar dictado local');
    mic.setAttribute('aria-pressed', String(listening));
    send.disabled = busy;
    live.disabled = busy || navigator.onLine === false;
  }

  function stopSpeech() {
    clearTimeout(restart);
    if (!speech) return;
    const previous = speech;
    speech = undefined;
    previous.onresult = previous.onerror = previous.onend = null;
    try { previous.abort(); } catch { /* Recognition may have already ended. */ }
  }

  function listen(Recognition, lang) {
    if (!active || !listening || busy) return;
    const current = new Recognition();
    current.processLocally = true;
    if (current.processLocally !== true) throw new Error('Local recognition unavailable');
    current.lang = lang;
    current.interimResults = false;
    speech = current;
    current.onresult = event => {
      if (speech !== current) return;
      const text = Array.from(event.results).slice(event.resultIndex || 0)
        .filter(result => result.isFinal).map(result => result[0].transcript).join(' ').trim();
      if (text) void submit(text, () => listen(Recognition, lang));
    };
    current.onerror = event => {
      if (speech !== current || event.error === 'no-speech') return;
      setListening(false);
      status.textContent = t('No se pudo iniciar el dictado local. Revisa el permiso del micrófono o escribe tu mensaje.');
    };
    current.onend = () => {
      if (speech !== current) return;
      speech = undefined;
      restart = setTimeout(() => {
        try { listen(Recognition, lang); }
        catch { setListening(false); status.textContent = t('El dictado local se detuvo. Puedes volver a activarlo.'); }
      }, 500);
    };
    current.start();
  }

  function setListening(value) {
    micVersion++;
    adjusting = false;
    listening = value;
    if (!value) stopSpeech();
    controls();
  }

  async function startDictation(install = false) {
    if (adjusting || listening || busy || !active) return;
    const version = ++micVersion;
    adjusting = true;
    controls();
    const Recognition = recognition();
    try {
      const ready = await nano.localReady();
      if (version !== micVersion || !active) return;
      if (!ready) {
        status.textContent = t('Nano aún no está listo. Abre Ajustes de Roni y pulsa Preparar Nano con internet.');
        return;
      }
      const lang = await localSpeechLanguage(Recognition, { install: install && navigator.onLine !== false });
      if (version !== micVersion || !active) return;
      if (!lang) {
        status.textContent = t('El dictado local aún no está listo. Puedes escribir o preparar el dictado en Ajustes de Roni con internet.');
        return;
      }
      listening = true;
      listen(Recognition, lang);
      status.textContent = t('Micrófono activo. Roni responderá en texto.');
    } catch {
      if (version !== micVersion || !active) return;
      listening = false;
      stopSpeech();
      status.textContent = t('No se pudo iniciar el dictado local. Revisa el permiso del micrófono o escribe tu mensaje.');
    } finally {
      if (version === micVersion) { adjusting = false; controls(); }
    }
  }

  async function submit(text, resume) {
    if (!active || busy) return;
    if (text.length > 500) {
      status.textContent = t('Divide la instrucción en mensajes de hasta 500 caracteres.');
      return;
    }
    const version = generation;
    const owner = account();
    const pending = catalog.pendingProposal;
    const previous = context.snapshot(pending);
    busy = true;
    stopSpeech();
    controls();
    status.textContent = t('Nano está preparando una respuesta…');
    context.record('user', text);
    renderMessages();
    try {
      let answer;
      const agreement = /^(si|ok|de acuerdo|confirmo|confirma|confirmar|si confirma|guardalo|guarda|aplicalo|yes|yes confirm|confirm|save it|do it)$/i;
      const simple = text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\s]/gu, '').trim();
      if (pending && agreement.test(simple)) {
        answer = t('Para guardar el cambio, revisa la propuesta y pulsa el botón de confirmación cuando el catálogo esté sincronizado.');
      } else {
        const proposal = await nano.interpretLocal(text, previous);
        if (version !== generation || owner !== account()) return;
        if (proposal.missing.length) {
          answer = t('Falta indicar: {0}. Puedes completar esos datos en el siguiente mensaje.', proposal.missing.map(key => missingLabels[key]).join(', '));
        } else if (proposal.action === 'read') {
          answer = catalog.readLocal(proposal);
        } else if (proposal.action === 'clarify') {
          answer = proposal.message || t('Indica qué producto quieres consultar o cambiar.');
        } else {
          catalog.review(proposal, { source: t('En este dispositivo'), onResult(outcome) {
            if (owner !== account()) return;
            answer = outcome.message;
            onCatalogResult(outcome);
          } });
        }
      }
      context.record('assistant', answer);
      renderMessages();
      status.textContent = listening ? t('Micrófono activo. Roni responderá en texto.') : t('Modo local. Puedes escribir o activar el dictado.');
    } catch (error) {
      if (version === generation && owner === account()) status.textContent = error?.message || t('Nano no pudo responder en este dispositivo.');
    } finally {
      if (version === generation) {
        busy = false;
        controls();
        if (listening) {
          restart = setTimeout(() => {
            try { if (resume) resume(); else { setListening(false); void startDictation(); } }
            catch { setListening(false); status.textContent = t('El dictado local se detuvo. Puedes volver a activarlo.'); }
          }, 250);
        }
      }
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || busy) return;
    input.value = '';
    void submit(text);
  });
  mic.addEventListener('click', () => {
    if (listening) { setListening(false); status.textContent = t('Modo local. Puedes escribir o activar el dictado.'); }
    else void startDictation(true);
  });
  live.addEventListener('click', reconnect);
  window.addEventListener('online', controls);
  window.addEventListener('offline', controls);
  prepare.addEventListener('click', async () => {
    prepare.disabled = true;
    prepareStatus.textContent = t('Comprobando el paquete de dictado local…');
    try {
      const lang = await localSpeechLanguage(recognition(), { install: navigator.onLine !== false });
      prepareStatus.textContent = lang ? t('Dictado local listo ({0}).', lang) : t('Chrome no tiene un paquete de dictado local listo para este idioma.');
    } catch { prepareStatus.textContent = t('No se pudo preparar el dictado local. Intenta nuevamente con internet.'); }
    finally { prepare.disabled = false; }
  });

  return {
    get active() { return active; },
    open({ autoListen = false, notice }) {
      if (active) return;
      active = true;
      panel.hidden = false;
      renderMessages();
      noticeText.textContent = notice;
      status.textContent = t('Modo local. Puedes escribir o activar el dictado.');
      controls();
      onState(true);
      if (autoListen) void startDictation();
    },
    close() {
      if (!active) return;
      generation++;
      active = busy = false;
      setListening(false);
      input.value = '';
      messages.replaceChildren();
      panel.hidden = true;
      onState(false);
    },
  };
}
