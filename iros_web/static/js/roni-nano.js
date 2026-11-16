import { getGenerativeModel, InferenceMode, InferenceSource } from '@firebase/ai';
import { getFirebaseContext } from './firebase-client.js';
import { proposalPrompt, proposalSchema, parseProposal } from './product-proposal.mjs';

const deviceOptions = {
  expectedInputs: [{ type: 'text', languages: ['es'] }],
  expectedOutputs: [{ type: 'text', languages: ['es'] }],
};
const modes = { auto: InferenceMode.PREFER_ON_DEVICE, local: InferenceMode.ONLY_ON_DEVICE, cloud: InferenceMode.ONLY_IN_CLOUD };
const fields = { name: 'Nombre', newName: 'Nuevo nombre', sku: 'SKU', category: 'Categoría', price: 'Precio', stock: 'Existencias' };
const actions = { create: 'Crear producto', read: 'Consultar producto', update: 'Editar producto', delete: 'Eliminar producto', clarify: 'Necesito más información' };
const missingLabels = { name: 'nombre', price: 'precio', stock: 'existencias iniciales', target: 'nombre o SKU del producto', changes: 'campos que quieres modificar' };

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
  const models = new Map();

  function modelFor(selection) {
    if (!models.has(selection)) models.set(selection, getGenerativeModel(context.ai, {
      mode: modes[selection],
      inCloudParams: {
        model: context.config.textModel,
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: proposalSchema, maxOutputTokens: 1024 },
      },
      onDeviceParams: { createOptions: deviceOptions, promptOptions: { responseConstraint: proposalSchema } },
    }, { timeout: 60000 }));
    return models.get(selection);
  }
  function lock(value) {
    busy = value;
    send.disabled = value;
    prepare.disabled = value || !context;
    mode.disabled = value;
    panel.setAttribute('aria-busy', String(value));
  }
  async function availability() {
    if (!window.isSecureContext || !window.LanguageModel?.availability) {
      status.textContent = 'Nano no está disponible en este navegador. Usa Chrome de escritorio compatible; Automático puede usar la nube.';
      return 'unavailable';
    }
    const state = await window.LanguageModel.availability(deviceOptions);
    const descriptions = {
      available: 'Nano está disponible en este dispositivo. Puedes probar Solo local.',
      downloadable: 'Nano necesita una descarga inicial. Pulsa Preparar Nano; puede tardar varios minutos.',
      downloading: 'Chrome está descargando Nano. Pulsa Preparar Nano para ver el progreso.',
      unavailable: 'Nano no está disponible para este dispositivo o idioma. Automático puede usar la nube.',
    };
    status.textContent = descriptions[state] || 'No se pudo determinar la disponibilidad de Nano.';
    return state;
  }
  function failure(error) {
    const code = String(error?.code || '');
    if (code.startsWith('appCheck/')) return 'La nube no pudo validar App Check. Registra el token de este navegador en Firebase. Solo local no necesita una llamada a la nube.';
    if (code.replace(/^ai\//, '') === 'api-not-enabled' || error?.name === 'NotSupportedError') return 'Nano no está disponible. Revisa Chrome y la configuración de IA local; puedes usar Automático o Solo nube.';
    if (code.replace(/^ai\//, '') === 'fetch-error') return 'No se pudo consultar la nube. Revisa la conexión y las APIs de Firebase AI Logic.';
    if (error?.name === 'NotAllowedError') return 'Chrome necesita una interacción para preparar Nano. Pulsa Preparar Nano y vuelve a intentarlo.';
    if (error?.message && !code) return error.message;
    return `No se pudo interpretar la instrucción${code ? ` (${code})` : ''}. Revisa la consola y vuelve a intentarlo.`;
  }
  async function load() {
    try {
      context = await getFirebaseContext();
      prepare.disabled = false;
      await availability();
    } catch {
      status.textContent = 'No se pudo preparar la configuración. Revisa Firebase y vuelve a enviar la instrucción para reintentar.';
    }
  }
  void load();

  prepare.addEventListener('click', async () => {
    if (busy || !context) return;
    lock(true);
    status.textContent = 'Preparando Nano en este dispositivo…';
    try {
      await modelFor('local').initializeDeviceModel(value => {
        status.textContent = `Descargando Nano: ${Math.round(value * 100)} %. Mantén esta pestaña abierta.`;
      });
      await availability();
    } catch (error) { showFeedback(failure(error)); await availability().catch(() => {}); }
    finally { lock(false); }
  });

  return {
    async interpret(text) {
      if (busy) return;
      if (catalog.busy) { showFeedback('Hay un cambio pendiente de confirmar en Firestore. Espera antes de enviar otra instrucción.'); return; }
      catalog.clear();
      document.querySelector('#nano-proposal-label').textContent = 'PROPUESTA · SIN APLICAR';
      if (!context) { await load(); if (!context) { showFeedback('Revisa la configuración de Firebase antes de enviar la instrucción.'); return; } }
      lock(true);
      panel.open = true;
      resultPanel.hidden = true;
      source.textContent = 'Interpretando…';
      const selection = mode.value;
      try {
        const prompt = proposalPrompt(text);
        const model = modelFor(selection);
        if (selection === 'local') await model.initializeDeviceModel();
        // Prefer-local never starts a large download implicitly. Prepare Nano first;
        // until it is ready, Firebase chooses cloud fallback and reports its source.
        if (selection === 'auto' && window.LanguageModel?.availability &&
            await window.LanguageModel.availability(deviceOptions) === 'available') await model.initializeDeviceModel();
        const result = await model.generateContent(prompt);
        const actual = result.response.inferenceSource;
        source.textContent = actual === InferenceSource.ON_DEVICE ? 'Respondió Nano · Local' :
          actual === InferenceSource.IN_CLOUD ? 'Respondió Gemini · Nube' : 'Origen no reportado por el SDK';
        const proposal = parseProposal(result.response.text());
        document.querySelector('#nano-proposal-request').textContent = `Tu instrucción: ${text}`;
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
          detail.textContent = key === 'price' ? new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(value) : String(value);
          row.append(term, detail); list.append(row);
        }
        document.querySelector('#nano-proposal-note').textContent = proposal.action === 'clarify' ?
          proposal.message || 'Escribe una sola operación de producto con los datos que conozcas.' :
          proposal.missing.length ? `Falta indicar: ${proposal.missing.map(key => missingLabels[key]).join(', ')}. Envía una nueva instrucción completa.` :
          'Propuesta preparada. El catálogo no se ha modificado.';
        if (proposal.action !== 'clarify' && !proposal.missing.length) catalog.review(proposal);
        resultPanel.hidden = false;
      } catch (error) {
        if (source.textContent === 'Interpretando…') source.textContent = 'Sin resultado';
        showFeedback(failure(error));
      } finally { lock(false); }
    },
  };
}
