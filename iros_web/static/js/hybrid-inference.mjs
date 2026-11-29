import { language, t } from './i18n.mjs';
import { getGenerativeModel, InferenceMode, InferenceSource } from '@firebase/ai';
import { proposalPrompt, proposalSchema, parseProposal } from './product-proposal.mjs';

export const deviceOptions = { expectedInputs: [{ type: 'text', languages: [language] }], expectedOutputs: [{ type: 'text', languages: [language] }] };
export function hybridInterpreter(ai, textModel, { languageModel = () => globalThis.LanguageModel, online = () => globalThis.navigator?.onLine !== false } = {}) {
  const models = new Map();
  const modelFor = mode => {
    if (!models.has(mode)) models.set(mode, getGenerativeModel(ai, {
      mode,
      inCloudParams: { model: textModel, generationConfig: { responseMimeType: 'application/json', responseJsonSchema: proposalSchema, maxOutputTokens: 1024 } },
      onDeviceParams: { createOptions: deviceOptions, promptOptions: { responseConstraint: proposalSchema } },
    }, { timeout: 60000 }));
    return models.get(mode);
  };
  return {
    async interpret(text, context, onProcessing) {
      const prompt = proposalPrompt(text, context);
      // Without a Chrome adapter, some SDK builds use the cloud request path.
      // Guard before generation: rejecting its source afterwards is too late.
      const onDevice = !online();
      if (onDevice) {
        const state = await languageModel()?.availability?.(deviceOptions);
        if (!state || state === 'unavailable') throw Error(t('Nano no está disponible en este navegador, dispositivo o idioma.'));
        if (state !== 'available') throw Error(t('Conéctate y descarga Nano en Ajustes de Roni para usar el chat sin internet.'));
      }
      onProcessing?.(onDevice ? InferenceSource.ON_DEVICE : InferenceSource.IN_CLOUD);
      const model = modelFor(onDevice ? InferenceMode.ONLY_ON_DEVICE : InferenceMode.ONLY_IN_CLOUD);
      if (onDevice) await model.initializeDeviceModel();
      const result = await model.generateContent(prompt);
      const source = result.response.inferenceSource;
      if (onDevice && source !== InferenceSource.ON_DEVICE) throw Error(t('La respuesta no confirmó procesamiento local. No se mostrará como una propuesta de Nano.'));
      return { proposal: parseProposal(result.response.text(), text), source,
        label: source === InferenceSource.ON_DEVICE ? t('En este dispositivo') : source === InferenceSource.IN_CLOUD ? t('En la nube') : t('Origen no disponible') };
    },
  };
}
