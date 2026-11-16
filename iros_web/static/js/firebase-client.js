import { initializeApp } from '@firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from '@firebase/app-check';
import { getAI, GoogleAIBackend } from '@firebase/ai';

let contextPromise;
export function getFirebaseContext() {
  if (!contextPromise) contextPromise = loadContext().catch(error => { contextPromise = null; throw error; });
  return contextPromise;
}
async function loadContext() {
  const response = await fetch('/business/voice-config', { cache: 'no-store' });
  if (!response.ok) throw new Error('No se pudo cargar la configuración de Firebase.');
  const config = await response.json();
  if (config.missing.length) throw new Error(`Falta configurar ${config.missing.join(', ')} en el servidor.`);
  const app = initializeApp(config.firebase, 'iros-business-voice');
  if (config.appCheckDebug && ['localhost', '127.0.0.1'].includes(location.hostname)) self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  const appCheck = initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(config.appCheckSiteKey || 'localhost-debug'),
    isTokenAutoRefreshEnabled: true,
  });
  return { app, config, appCheck, ai: getAI(app, { backend: new GoogleAIBackend() }) };
}
