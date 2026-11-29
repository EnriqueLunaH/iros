import { t, locale } from './i18n.mjs';
import { hybridInterpreter, deviceOptions } from './hybrid-inference.mjs';
import { getFirebaseContext } from './firebase-client.js';

const fields = { name: t('Nombre'), newName: t('Nuevo nombre'), sku: 'SKU', category: t('Categoría'), price: t('Precio'), stock: t('Existencias') };
const actions = { create: t('Crear producto'), read: t('Consultar producto'), update: t('Editar producto'), delete: t('Eliminar producto'), clarify: t('Necesito más información') };
export const missingLabels = { name: t('nombre'), price: t('precio'), stock: t('existencias iniciales'), target: t('nombre o SKU del producto'), changes: t('campos que quieres modificar') };
const modeKey = 'iros.roni.text-mode';
const modes = { auto: t('Automático'), local: t('Solo local'), cloud: t('Solo nube') };
const connectivityUrl = 'https://connectivitycheck.gstatic.com/generate_204';

export function initNano({ showFeedback, catalog }) {
  const prepare = document.querySelector('#nano-prepare');
  const mode = document.querySelector('#nano-mode');
  const currentMode = document.querySelector('#roni-current-mode');
  const status = document.querySelector('#nano-status');
  const source = document.querySelector('#nano-source');
  const resultPanel = document.querySelector('#nano-result');
  const send = document.querySelector('#roni-command-send');
  const form = document.querySelector('#roni-command-form');
  const connection = document.querySelector('#roni-connection');
  const onlineIcon = connection.querySelector('[data-connection="online"]');
  const offlineIcon = connection.querySelector('[data-connection="offline"]');
  const connectionLabel = document.querySelector('#roni-connection-label');
  let internetReachable;
  let connectionProbe;
  let selection = 'auto';
  let checking = true;
  let busy = false;
  let localBusy = false;
  let interpreting = false;
  let modelTask;
  let account = null, generation = 0;
  document.addEventListener('iros:auth', event => {
    if (account !== event.detail.uid) { account = event.detail.uid; generation++; resultPanel.hidden = true; source.textContent = ''; }
  });

  const online = () => navigator.onLine !== false;

  function updateControls() {
    const offline = !online();
    const unverified = !offline && internetReachable === false;
    onlineIcon.hidden = offline || unverified;
    offlineIcon.hidden = !offline && !unverified;
    const label = offline ? t('Sin conexión') : unverified ? t('Conexión a internet sin verificar') : t('Con conexión');
    if (connectionLabel.textContent !== label) {
      connectionLabel.textContent = label;
      connection.title = label;
    }
    send.disabled = busy || localBusy;
    send.setAttribute('aria-busy', String(interpreting || localBusy));
    send.setAttribute('aria-label', interpreting || localBusy ? t('Interpretando…') : t('Enviar'));
    if (currentMode.textContent !== modes[selection]) currentMode.textContent = modes[selection];
    if (!mode) return;
    mode.value = selection;
    mode.disabled = busy;
    prepare.disabled = busy || checking || offline;
  }

  function restoreMode() {
    try {
      const saved = window.localStorage.getItem(modeKey);
      selection = Object.hasOwn(modes, saved) ? saved : 'auto';
    } catch { /* Keep the current mode when browser storage is inaccessible. */ }
    updateControls();
  }

  async function checkConnection() {
    if (document.hidden || navigator.onLine === false || connectionProbe) return;
    const probe = new AbortController();
    connectionProbe = probe;
    try {
      const response = await fetch(connectivityUrl, {
        mode: 'no-cors', cache: 'no-store', credentials: 'omit', redirect: 'error',
        referrerPolicy: 'no-referrer', signal: AbortSignal.any([probe.signal, AbortSignal.timeout(2000)]),
      });
      if (!probe.signal.aborted) internetReachable = response.type === 'opaque' || response.status === 204;
    } catch {
      if (!probe.signal.aborted) internetReachable = false;
    } finally {
      if (connectionProbe === probe) {
        connectionProbe = undefined;
        updateControls();
      }
    }
  }

  restoreMode();
  window.addEventListener('storage', event => {
    if (event.key === modeKey || event.key === null) restoreMode();
  });
  window.addEventListener('pageshow', event => { if (event.persisted) restoreMode(); });
  window.addEventListener('online', () => {
    internetReachable = undefined;
    updateControls();
    void checkConnection();
  });
  window.addEventListener('offline', () => {
    connectionProbe?.abort();
    connectionProbe = undefined;
    updateControls();
  });
  document.addEventListener('visibilitychange', checkConnection);
  setInterval(checkConnection, 4000);
  void checkConnection();
  mode?.addEventListener('change', () => {
    selection = mode.value;
    try {
      window.localStorage.setItem(modeKey, selection);
    } catch {
      showFeedback(t('El navegador no permitió guardar el modo de procesamiento.'));
    }
    updateControls();
  });

  function getInterpreter() {
    modelTask ||= getFirebaseContext().then(({ ai, config }) => hybridInterpreter(ai, config.textModel, { online }))
      .catch(error => { modelTask = undefined; throw error; });
    return modelTask;
  }

  async function refreshAvailability() {
    const deviceState = window.isSecureContext && window.LanguageModel?.availability
      ? await window.LanguageModel.availability(deviceOptions)
      : 'unavailable';
    const descriptions = {
      available: t('Nano está listo en este dispositivo.'),
      downloadable: t('Nano necesita una descarga inicial. Pulsa Preparar Nano; puede tardar varios minutos.'),
      downloading: t('Chrome está descargando Nano.'),
      unavailable: t('Nano no está disponible en este navegador, dispositivo o idioma.'),
    };
    status.textContent = descriptions[deviceState] || t('No se pudo determinar la disponibilidad de Nano.');
    prepare.hidden = deviceState !== 'downloadable' && deviceState !== 'downloading';
    prepare.textContent = deviceState === 'downloading' ? t('Ver progreso') : t('Preparar Nano');
  }
  function failure(error) {
    const code = String(error?.code || '');
    if (code.startsWith('appCheck/')) return t('La nube no pudo validar App Check. Registra el token de este navegador en Firebase. Solo local no necesita una llamada a la nube.');
    if (code.replace(/^ai\//, '') === 'api-not-enabled' || error?.name === 'NotSupportedError') return t('Nano no está disponible. Revisa Chrome y la configuración de IA local; puedes usar Automático o Solo nube.');
    if (code.replace(/^ai\//, '') === 'fetch-error') return t('No se pudo consultar la nube. Revisa la conexión y las APIs de Firebase AI Logic.');
    if (error?.name === 'NotAllowedError') return t('Chrome necesita una interacción para preparar Nano. Pulsa Preparar Nano y vuelve a intentarlo.');
    if (error?.message && !code) return error.message;
    return t('No se pudo interpretar la instrucción{0}. Revisa la consola y vuelve a intentarlo.', code ? ` (${code})` : '');
  }
  if (prepare) {
    void refreshAvailability().catch(() => {
      status.textContent = t('No se pudo determinar la disponibilidad de Nano.');
    }).finally(() => { checking = false; updateControls(); });
    // Warm up Firebase so the download can start from the button's user gesture.
    void getInterpreter().catch(() => {});
  }
  prepare?.addEventListener('click', async () => {
    if (prepare.disabled) return;
    busy = true;
    updateControls();
    status.textContent = t('Preparando Nano en este dispositivo…');
    try {
      const interpreter = await getInterpreter();
      await interpreter.prepare(value => {
        status.textContent = t('Descargando Nano: {0} %. Mantén esta pestaña abierta.', Math.round(value * 100));
      });
      await refreshAvailability();
    } catch (error) {
      showFeedback(failure(error));
      await refreshAvailability().catch(() => {
        status.textContent = t('No se pudo determinar la disponibilidad de Nano.');
      });
    } finally { busy = false; updateControls(); }
  });

  return {
    get busy() { return interpreting; },
    setLocalBusy(value) {
      localBusy = value;
      updateControls();
    },
    async localReady() { return await globalThis.LanguageModel?.availability?.(deviceOptions) === 'available'; },
    async interpretLocal(text, context) {
      if (busy) throw new Error(t('Espera a que Roni termine la instrucción pendiente.'));
      busy = interpreting = true;
      updateControls();
      try {
        const interpreter = await getInterpreter();
        if (await interpreter.availability() !== 'available') {
          throw new Error(t('Nano aún no está listo. Abre Ajustes de Roni y pulsa Preparar Nano con internet.'));
        }
        return (await interpreter.interpret(text, 'local', context)).proposal;
      } finally { busy = interpreting = false; updateControls(); }
    },
    async interpret(text) {
      if (busy) return;
      if (catalog.busy) { showFeedback(t('Hay un cambio pendiente de confirmar en Firestore. Espera antes de enviar otra instrucción.')); return; }
      const selectedMode = selection;
      const current = generation;
      busy = interpreting = true;
      updateControls();
      catalog.clear();
      document.querySelector('#nano-proposal-label').textContent = t('PROPUESTA · SIN APLICAR');
      resultPanel.hidden = true;
      try {
        const interpreter = await getInterpreter();
        if (current !== generation) return;
        const result = await interpreter.interpret(text, selectedMode);
        if (current !== generation) return;
        source.textContent = result.label;
        const proposal = result.proposal;
        document.querySelector('#nano-proposal-request').textContent = t('Tu instrucción: {0}', text);
        document.querySelector('#nano-proposal-title').textContent = actions[proposal.action];
        const list = document.querySelector('#nano-proposal-fields');
        list.replaceChildren();
        for (const [key, value] of Object.entries(proposal.product)) {
          const row = document.createElement('div');
          row.className = 'd-flex fwx-wrap gap-sm';
          const term = document.createElement('dt');
          term.className = 'fw-600';
          term.textContent = `${fields[key]}:`;
          const detail = document.createElement('dd');
          detail.className = 'm-0';
          detail.textContent = key === 'price' ? new Intl.NumberFormat(locale, { style: 'currency', currency: 'MXN' }).format(value) : String(value);
          row.append(term, detail); list.append(row);
        }
        document.querySelector('#nano-proposal-note').textContent = proposal.action === 'clarify' ?
          proposal.message || t('Escribe una sola operación de producto con los datos que conozcas.') :
          proposal.missing.length ? t('Falta indicar: {0}. Envía una nueva instrucción completa.', proposal.missing.map(key => missingLabels[key]).join(', ')) :
          t('Propuesta preparada. El catálogo no se ha modificado.');
        if (proposal.action !== 'clarify' && !proposal.missing.length) catalog.review(proposal);
        resultPanel.hidden = false;
        document.dispatchEvent(new CustomEvent('iros:roni-proposal'));
        if (form.contains(document.activeElement) || document.activeElement === document.body) resultPanel.focus();
      } catch (error) {
        if (current !== generation) return;
        showFeedback(failure(error));
      } finally { busy = interpreting = false; updateControls(); }
    },
  };
}
