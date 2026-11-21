import { initializeApp } from '@firebase/app';
import { t } from './i18n.mjs';

let appPromise;

export function getFirebaseApp() {
  if (!appPromise) appPromise = loadApp().catch(error => { appPromise = null; throw error; });
  return appPromise;
}

async function loadApp() {
  const response = await fetch('/business/voice-config', { cache: 'no-store' });
  if (!response.ok) throw new Error(t('No se pudo cargar la configuración de Firebase.'));
  const config = await response.json();
  const missing = config.missing.filter(key => key !== 'FIREBASE_APP_CHECK_SITE_KEY');
  if (missing.length) throw new Error(t('Falta configurar {0} en el servidor.', missing.join(', ')));
  return { app: initializeApp(config.firebase, 'iros-business-voice'), config };
}
