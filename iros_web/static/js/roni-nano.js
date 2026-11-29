import { t } from './i18n.mjs';
import { InferenceSource } from '@firebase/ai';
import { hybridInterpreter, deviceOptions } from './hybrid-inference.mjs';
import { getFirebaseContext } from './firebase-client.js';

export const missingLabels = { name: t('nombre'), price: t('precio'), stock: t('existencias iniciales'), target: t('nombre o SKU del producto'), changes: t('campos que quieres modificar') };
const modelLabel = source => source === InferenceSource.ON_DEVICE ? 'Gemini Nano' :
  source === InferenceSource.IN_CLOUD ? t('Gemini en la nube') : 'Roni';

export function initNano({ catalog }) {
  const prepare = document.querySelector('#nano-prepare');
  const status = document.querySelector('#nano-status');
  const send = document.querySelector('#roni-command-send');
  let deviceState = 'checking';
  let downloading = false;
  let composerBusy = false;
  let interpreting = false;
  let modelTask;
  let account = null, generation = 0;
  document.addEventListener('iros:auth', event => {
    if (account !== event.detail.uid) { account = event.detail.uid; generation++; }
  });

  const online = () => navigator.onLine !== false && document.documentElement.dataset.internetState !== 'offline';
  const model = () => window.isSecureContext ? window.LanguageModel : undefined;

  function updateControls() {
    send.disabled = interpreting || composerBusy;
    send.setAttribute('aria-busy', String(interpreting || composerBusy));
    if (!prepare) return;
    const connected = online();
    prepare.hidden = deviceState !== 'downloadable' && deviceState !== 'downloading';
    prepare.disabled = downloading || !connected;
    if (downloading) return;
    const descriptions = {
      checking: t('Comprobando disponibilidad de Nano…'),
      available: t('Nano ya está instalado.'),
      downloadable: connected ? '' : t('Conéctate a internet para descargar Nano.'),
      downloading: t('Chrome está descargando Nano.'),
      unavailable: t('Nano no está disponible en este navegador, dispositivo o idioma.'),
    };
    const message = descriptions[deviceState] ?? t('No se pudo determinar la disponibilidad de Nano.');
    if (status.textContent !== message) status.textContent = message;
  }

  async function refreshAvailability() {
    try {
      deviceState = await model()?.availability?.(deviceOptions) ?? 'unavailable';
    } catch { deviceState = 'unknown'; }
    updateControls();
  }

  updateControls();
  window.addEventListener('online', updateControls);
  window.addEventListener('offline', updateControls);
  document.addEventListener('iros:network', updateControls);
  if (prepare) {
    void refreshAvailability();
    document.addEventListener('iros:route', event => {
      if (event.detail.section === 'settings' && !downloading) void refreshAvailability();
    });
  }

  function getInterpreter() {
    modelTask ||= getFirebaseContext().then(({ ai, config }) => hybridInterpreter(ai, config.textModel, { online }))
      .catch(error => { modelTask = undefined; throw error; });
    return modelTask;
  }

  function failure(error) {
    const code = String(error?.code || '');
    if (code.startsWith('appCheck/')) return t('La nube no pudo validar App Check. Registra el token de este navegador en Firebase.');
    if (code.replace(/^ai\//, '') === 'api-not-enabled') return t('Habilita Firebase AI Logic con Gemini Developer API en la consola de Firebase.');
    if (error?.name === 'NotSupportedError') return t('Nano no está disponible en este navegador, dispositivo o idioma.');
    if (code.replace(/^ai\//, '') === 'fetch-error') return t('No se pudo consultar la nube. Revisa la conexión y las APIs de Firebase AI Logic.');
    if (error?.message && !code) return error.message;
    return t('No se pudo interpretar la instrucción{0}. Revisa la consola y vuelve a intentarlo.', code ? ` (${code})` : '');
  }

  async function runInference(onProcessing, run, onFailure) {
    if (interpreting) return;
    const current = generation;
    interpreting = true;
    updateControls();
    const isCurrent = () => current === generation;
    try {
      const interpreter = await getInterpreter();
      if (!isCurrent()) return;
      return await run(interpreter, source => {
        if (isCurrent()) onProcessing?.(modelLabel(source));
      }, isCurrent);
    } catch (error) {
      if (isCurrent()) return onFailure?.(error);
    } finally { interpreting = false; updateControls(); }
  }
  prepare?.addEventListener('click', async () => {
    if (prepare.disabled || prepare.hidden) return;
    downloading = true;
    updateControls();
    status.textContent = t('Chrome está descargando Nano.');
    let failed = false;
    try {
      const session = await model().create({
        ...deviceOptions,
        monitor(download) {
          download.addEventListener('downloadprogress', event => {
            status.textContent = t('Descargando Nano: {0} %. Mantén esta pestaña abierta.', Math.round(event.loaded * 100));
          });
        },
      });
      session.destroy();
      deviceState = 'available';
    } catch {
      failed = true;
      await refreshAvailability();
    } finally {
      downloading = false;
      updateControls();
      if (failed && deviceState !== 'available') status.textContent = t('No se pudo descargar Nano. Inténtalo de nuevo.');
    }
  });

  return {
    get busy() { return interpreting; },
    get online() { return online(); },
    setComposerBusy(value) {
      composerBusy = value;
      updateControls();
    },
    async interpret(text, context, onProcessing) {
      if (catalog.busy) return { text: t('Hay un cambio pendiente de confirmar en Firestore. Espera antes de enviar otra instrucción.'), source: 'IROS' };
      return runInference(onProcessing, async (interpreter, processing, isCurrent) => {
        const result = await interpreter.interpret(text, context, processing);
        if (!isCurrent()) return;
        const proposal = result.proposal;
        const engine = modelLabel(result.source);
        if (proposal.action === 'clarify') {
          return { text: proposal.message || t('Indica qué producto quieres consultar o cambiar.'), source: engine };
        }
        if (proposal.missing.length) {
          return { text: t('Falta indicar: {0}. Puedes completar esos datos en el siguiente mensaje.', proposal.missing.map(key => missingLabels[key]).join(', ')), source: engine };
        }
        if (proposal.action === 'read') return { ...catalog.readLocal(proposal), source: engine };
        const review = catalog.review(proposal, { source: result.label });
        return { text: review.message, source: engine };
      }, error => ({ text: failure(error), source: 'IROS' }));
    },
    explainSales(question, evidence, previousTurn, onProcessing) {
      return runInference(onProcessing, async (interpreter, processing, isCurrent) => {
        const result = await interpreter.explainSales(question, evidence, previousTurn, processing);
        if (isCurrent() && result.text) return { text: result.text, source: modelLabel(result.source) };
      });
    },
  };
}
