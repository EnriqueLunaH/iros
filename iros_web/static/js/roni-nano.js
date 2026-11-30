import { locale, t } from './i18n.mjs';
import { InferenceSource } from '@firebase/ai';
import { hybridInterpreter, deviceOptions } from './hybrid-inference.mjs';
import { getFirebaseContext } from './firebase-client.js';

export const missingLabels = { name: t('nombre'), price: t('precio'), stock: t('existencias iniciales'), target: t('nombre o SKU del producto'), changes: t('campos que quieres modificar') };
const modelLabel = source => source === InferenceSource.ON_DEVICE ? 'Gemini Nano' :
  source === InferenceSource.IN_CLOUD ? t('Gemini en la nube') : 'Roni';
const NANO_PROGRESS_WAIT_MS = 60_000;

export function initNano({ catalog }) {
  const prepare = document.querySelector('#nano-prepare');
  const status = document.querySelector('#nano-status');
  const progress = document.querySelector('#nano-progress');
  const progressBar = document.querySelector('#nano-download-progress');
  const percentLabel = document.querySelector('#nano-download-percent');
  const downloadHelp = document.querySelector('#nano-download-help');
  const stopWaiting = document.querySelector('#nano-stop-waiting');
  const formatPercent = new Intl.NumberFormat(locale, { style: 'percent' });
  const send = document.querySelector('#roni-command-send');
  let deviceState = 'checking';
  let availabilityCheck = 0;
  let downloadController;
  let downloadFraction = null;
  let downloadFailed = false;
  let progressStalled = false;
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
    const downloading = Boolean(downloadController);
    const canDownload = deviceState === 'downloadable' || deviceState === 'downloading';
    prepare.hidden = downloading || !canDownload;
    prepare.disabled = downloading || !connected;
    const buttonLabel = downloadFailed ? t('Reintentar descarga') : deviceState === 'downloading' ? t('Ver progreso') : t('Descargar Nano');
    if (prepare.textContent !== buttonLabel) prepare.textContent = buttonLabel;
    stopWaiting.hidden = !downloading || !progressStalled;
    downloadHelp.hidden = !connected || !(downloading ? progressStalled : downloadFailed && deviceState !== 'available');

    const finishing = downloading && downloadFraction === 1;
    const showPercent = downloading && downloadFraction !== null && !finishing;
    progress.hidden = !downloading && (deviceState !== 'downloading' || !connected || downloadFailed);
    percentLabel.hidden = !showPercent;
    if (showPercent) {
      const percent = Math.min(99, Math.round(downloadFraction * 100));
      progressBar.setAttribute('value', String(percent));
      percentLabel.textContent = formatPercent.format(percent / 100);
    } else {
      progressBar.removeAttribute('value');
    }

    status.toggleAttribute('data-ready', deviceState === 'available');
    const descriptions = {
      checking: t('Comprobando disponibilidad de Nano…'),
      available: t('Nano está listo para usar sin conexión.'),
      downloadable: '',
      downloading: t('Chrome está descargando Nano.'),
      unavailable: t('Nano no está disponible en este navegador, dispositivo o idioma.'),
    };
    let message = descriptions[deviceState] ?? t('No se pudo determinar la disponibilidad de Nano.');
    if (finishing) message = progressStalled
      ? t('La descarga terminó. Chrome aún no confirma que Nano esté listo.')
      : t('Descarga completa. Chrome está preparando Nano…');
    else if (downloading && !connected) message = t('Sin conexión. Vuelve a conectarte para continuar la descarga de Nano.');
    else if (downloading) message = progressStalled
      ? t('Chrome aún no reporta nuevos avances en la descarga de Nano.')
      : showPercent ? t('Chrome está descargando Nano.') : t('Esperando la descarga de Nano en Chrome…');
    else if (canDownload && !connected) message = t('Conéctate a internet para descargar Nano.');
    else if (downloadFailed && canDownload) message = t('No se pudo descargar Nano. Inténtalo de nuevo.');
    if (status.textContent !== message) status.textContent = message;
  }

  async function checkAvailability() {
    try {
      return await model()?.availability?.(deviceOptions) ?? 'unavailable';
    } catch { return 'unknown'; }
  }

  async function refreshAvailability() {
    const check = ++availabilityCheck;
    const state = await checkAvailability();
    if (check !== availabilityCheck) return;
    if (state !== 'unknown' || !downloadFailed) deviceState = state;
    if (state === 'available') downloadFailed = false;
    updateControls();
  }

  updateControls();
  window.addEventListener('online', () => {
    updateControls();
    if (prepare && !downloadController) void refreshAvailability();
  });
  window.addEventListener('offline', updateControls);
  document.addEventListener('iros:network', updateControls);
  if (prepare) {
    void refreshAvailability();
    document.addEventListener('iros:route', event => {
      if (event.detail.section === 'settings' && !downloadController) void refreshAvailability();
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
  stopWaiting?.addEventListener('click', () => {
    const controller = downloadController;
    if (!controller) return;
    downloadController = undefined;
    controller.abort();
    updateControls();
    if (!prepare.disabled && !prepare.hidden) prepare.focus();
    void refreshAvailability();
  });
  prepare?.addEventListener('click', async () => {
    if (prepare.disabled || prepare.hidden) return;
    availabilityCheck++;
    const controller = new AbortController();
    downloadController = controller;
    downloadFraction = null;
    downloadFailed = false;
    let progressTimer;
    function waitForProgress() {
      clearTimeout(progressTimer);
      progressStalled = false;
      progressTimer = setTimeout(() => {
        if (downloadController !== controller) return;
        progressStalled = true;
        updateControls();
      }, NANO_PROGRESS_WAIT_MS);
      updateControls();
    }
    controller.signal.addEventListener('abort', () => clearTimeout(progressTimer), { once: true });
    waitForProgress();
    try {
      const session = await model().create({
        ...deviceOptions,
        signal: controller.signal,
        monitor(download) {
          download.addEventListener('downloadprogress', event => {
            if (downloadController !== controller || !Number.isFinite(event.loaded) ||
                event.loaded <= (downloadFraction ?? -1) || event.loaded < 0 || event.loaded > 1) return;
            downloadFraction = event.loaded;
            waitForProgress();
          });
        },
      });
      session.destroy();
      if (downloadController === controller) deviceState = 'available';
    } catch {
      if (downloadController === controller) downloadFailed = true;
    } finally {
      clearTimeout(progressTimer);
      if (downloadController === controller) {
        downloadController = undefined;
        updateControls();
        if (downloadFailed) void refreshAvailability();
      }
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
