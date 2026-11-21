import { t } from './i18n.mjs';
import { CustomProvider, initializeAppCheck, ReCaptchaEnterpriseProvider } from '@firebase/app-check';
import { getAI, GoogleAIBackend } from '@firebase/ai';
import { showDebugRegistration, showLanDebugToken } from './app-check-debug.mjs';
import { getFirebaseApp } from './firebase-app.js';

let contextPromise;
export function getFirebaseContext() {
  if (!contextPromise) contextPromise = loadContext().catch(error => { contextPromise = null; throw error; });
  return contextPromise;
}
async function loadContext() {
  const { app, config } = await getFirebaseApp();
  if (config.missing.length) throw new Error(t('Falta configurar {0} en el servidor.', config.missing.join(', ')));
  let provider;
  if (config.appCheckDebugLan) {
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = await showLanDebugToken(config.firebase.appId);
    // In debug mode Firebase exchanges the debug token directly. Fail closed if it calls the provider.
    provider = new CustomProvider({ getToken: async () => { throw new Error(t('App Check de depuración no está activo.')); } });
  } else {
    if (config.appCheckDebug && ['localhost', '127.0.0.1'].includes(location.hostname)) self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    provider = new ReCaptchaEnterpriseProvider(config.appCheckSiteKey || 'localhost-debug');
  }
  const appCheck = initializeAppCheck(app, {
    provider,
    isTokenAutoRefreshEnabled: true,
  });
  if (config.appCheckDebug && document.getElementById('workspace')) {
    showDebugRegistration(config, { expand: false });
  }
  return { app, config, appCheck, ai: getAI(app, { backend: new GoogleAIBackend() }) };
}
