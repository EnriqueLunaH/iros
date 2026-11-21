import { language, t } from './i18n.mjs';
import { getGenerativeModel, InferenceMode, InferenceSource } from '@firebase/ai';
import { proposalPrompt, proposalSchema, parseProposal } from './product-proposal.mjs';

export const deviceOptions = { expectedInputs: [{ type: 'text', languages: [language] }], expectedOutputs: [{ type: 'text', languages: [language] }] };
const modes = { auto: InferenceMode.PREFER_ON_DEVICE, local: InferenceMode.ONLY_ON_DEVICE, cloud: InferenceMode.ONLY_IN_CLOUD };
export function hybridInterpreter(ai, textModel, { languageModel = () => globalThis.LanguageModel, online = () => globalThis.navigator?.onLine !== false } = {}) {
  const models = new Map();
  const modelFor = selection => {
    if (!models.has(selection)) models.set(selection, getGenerativeModel(ai, {
      mode: modes[selection],
      inCloudParams: { model: textModel, generationConfig: { responseMimeType: 'application/json', responseJsonSchema: proposalSchema, maxOutputTokens: 1024 } },
      onDeviceParams: { createOptions: deviceOptions, promptOptions: { responseConstraint: proposalSchema } },
    }, { timeout: 60000 }));
    return models.get(selection);
  };
  const availability = async () => languageModel()?.availability ? await languageModel().availability(deviceOptions) : 'unavailable';
  return {
    availability,
    prepare(progress) { return modelFor('local').initializeDeviceModel(progress); },
    async interpret(text, selection) {
      const prompt = proposalPrompt(text);
      if (!Object.hasOwn(modes, selection)) throw Error(t('Selecciona un modo de procesamiento válido.'));
      const connected = online();
      if (!connected && selection === 'cloud') throw Error(t('Sin conexión: elige Solo local o Automático con Nano preparado.'));
      const effective = !connected && selection === 'auto' ? 'local' : selection;
      // Without a Chrome adapter, some SDK builds use the cloud request path.
      // Guard before generation: rejecting its source afterwards is too late.
      if (effective === 'local' && await availability() === 'unavailable') throw Error(t('Nano no está disponible en este navegador. Solo local no enviará la instrucción a la nube.'));
      if (!connected && await availability() !== 'available') throw Error(t('Nano no está preparado para usarlo sin conexión. Conéctate y pulsa Preparar Nano.'));
      const model = modelFor(effective);
      if (effective === 'local' || effective === 'auto' && await availability() === 'available') await model.initializeDeviceModel();
      const result = await model.generateContent(prompt);
      const source = result.response.inferenceSource;
      if (effective === 'local' && source !== InferenceSource.ON_DEVICE) throw Error(t('La respuesta no confirmó procesamiento local. No se mostrará como una propuesta de Nano.'));
      return { proposal: parseProposal(result.response.text()), source,
        label: source === InferenceSource.ON_DEVICE ? t('Respondió Nano · Local') : source === InferenceSource.IN_CLOUD ? t('Respondió Gemini · Nube') : t('Origen no reportado por el SDK') };
    },
  };
}
