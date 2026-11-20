import { initializeApp } from '@firebase/app';
import { CustomProvider, initializeAppCheck, ReCaptchaEnterpriseProvider } from '@firebase/app-check';
import { getAI, GoogleAIBackend } from '@firebase/ai';
import { showDebugRegistration, showLanDebugToken } from './app-check-debug.mjs';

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
  let provider;
  if (config.appCheckDebugLan) {
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = await showLanDebugToken(config.firebase.appId);
    // In debug mode Firebase exchanges the debug token directly. Fail closed if it calls the provider.
    provider = new CustomProvider({ getToken: async () => { throw new Error('App Check de depuración no está activo.'); } });
  } else {
    if (config.appCheckDebug && ['localhost', '127.0.0.1'].includes(location.hostname)) self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    provider = new ReCaptchaEnterpriseProvider(config.appCheckSiteKey || 'localhost-debug');
  }
  const appCheck = initializeAppCheck(app, {
    provider,
    isTokenAutoRefreshEnabled: true,
  });
  if (config.appCheckDebug && document.body.classList.contains('business-app')) {
    showDebugRegistration(config, { expand: false });
  }
  return { app, config, appCheck, ai: getAI(app, { backend: new GoogleAIBackend() }) };
}
