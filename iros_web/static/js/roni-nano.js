import { t, locale } from './i18n.mjs';
import { hybridInterpreter, deviceOptions } from './hybrid-inference.mjs';
import { getFirebaseContext } from './firebase-client.js';

const fields = { name: t('Nombre'), newName: t('Nuevo nombre'), sku: 'SKU', category: t('Categoría'), price: t('Precio'), stock: t('Existencias') };
const actions = { create: t('Crear producto'), read: t('Consultar producto'), update: t('Editar producto'), delete: t('Eliminar producto'), clarify: t('Necesito más información') };
const missingLabels = { name: t('nombre'), price: t('precio'), stock: t('existencias iniciales'), target: t('nombre o SKU del producto'), changes: t('campos que quieres modificar') };

export function initNano({ showFeedback, catalog }) {
  const panel = document.querySelector('#roni-nano');
  const prepare = document.querySelector('#nano-prepare');
  const mode = document.querySelector('#nano-mode');
  const status = document.querySelector('#nano-status');
  const source = document.querySelector('#nano-source');
  const resultPanel = document.querySelector('#nano-result');
  const send = document.querySelector('#roni-command-send');
  let context;
  let busy = false;
  let interpreter;
  let account = null, generation = 0;
  document.addEventListener('iros:auth', event => {
    if (account !== event.detail.uid) { account = event.detail.uid; generation++; resultPanel.hidden = true; source.textContent = t('Sin consultas'); }
  });
  const network = document.querySelector('#nano-network');
  function connectionStatus() { if (network) network.textContent = navigator.onLine === false
    ? t('Sin conexión · Nano puede preparar propuestas si ya está descargado. Conserva esta pestaña abierta.')
    : t('Con conexión · Automático prefiere Nano y usa la nube si no está disponible.'); }
  window.addEventListener('online', connectionStatus); window.addEventListener('offline', connectionStatus); connectionStatus();
  function lock(value) {
    busy = value;
    send.disabled = value;
    prepare.disabled = value || !context;
    mode.disabled = value;
    panel.setAttribute('aria-busy', String(value));
  }
  async function availability() {
    if (!window.isSecureContext || !window.LanguageModel?.availability) {
      status.textContent = t('Nano no está disponible en este navegador. Usa Chrome de escritorio compatible; Automático puede usar la nube.');
      return 'unavailable';
    }
    const state = await window.LanguageModel.availability(deviceOptions);
    const descriptions = {
      available: t('Nano está disponible en este dispositivo. Puedes probar Solo local.'),
      downloadable: t('Nano necesita una descarga inicial. Pulsa Preparar Nano; puede tardar varios minutos.'),
      downloading: t('Chrome está descargando Nano. Pulsa Preparar Nano para ver el progreso.'),
      unavailable: t('Nano no está disponible para este dispositivo o idioma. Automático puede usar la nube.'),
    };
    status.textContent = descriptions[state] || t('No se pudo determinar la disponibilidad de Nano.');
    return state;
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
  async function load() {
    try {
      context = await getFirebaseContext();
      interpreter ||= hybridInterpreter(context.ai, context.config.textModel);
      prepare.disabled = false;
      await availability();
    } catch {
      status.textContent = t('No se pudo preparar la configuración. Revisa Firebase y vuelve a enviar la instrucción para reintentar.');
    }
  }
  void load();

  prepare.addEventListener('click', async () => {
    if (busy || !context) return;
    lock(true);
    status.textContent = t('Preparando Nano en este dispositivo…');
    try {
      await interpreter.prepare(value => {
        status.textContent = t('Descargando Nano: {0} %. Mantén esta pestaña abierta.', Math.round(value * 100));
      });
      await availability();
    } catch (error) { showFeedback(failure(error)); await availability().catch(() => {}); }
    finally { lock(false); }
  });

  return {
    async interpret(text) {
      if (busy) return;
      if (catalog.busy) { showFeedback(t('Hay un cambio pendiente de confirmar en Firestore. Espera antes de enviar otra instrucción.')); return; }
      catalog.clear();
      document.querySelector('#nano-proposal-label').textContent = t('PROPUESTA · SIN APLICAR');
      if (!context) { await load(); if (!context) { showFeedback(t('Revisa la configuración de Firebase antes de enviar la instrucción.')); return; } }
      lock(true);
      panel.open = true;
      resultPanel.hidden = true;
      source.textContent = t('Interpretando…');
      const selection = mode.value;
      const current = generation;
      try {
        const result = await interpreter.interpret(text, selection);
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
      } catch (error) {
        if (current !== generation) return;
        if (source.textContent === t('Interpretando…')) source.textContent = t('Sin resultado');
        showFeedback(failure(error));
      } finally { lock(false); }
    },
  };
}
