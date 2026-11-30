import { getAuth, GoogleAuthProvider, signInWithPopup } from '@firebase/auth';
import { getFirebaseApp } from './firebase-app.js';
import { googleSignInError } from './google-sign-in-error.mjs';
import { syncBusinessSession } from './business-session.mjs';
import { initSignInVideo } from './signin-video.mjs';
import { language, t } from './i18n.mjs';
import { prepareDebugToken } from './app-check-debug.mjs';

const page = document.querySelector('#business-access');
initSignInVideo(page);
const button = document.querySelector('#business-login');
const options = document.querySelector('#business-login-options');
const status = document.querySelector('#business-login-status');
let auth;
let resumeUser;

async function enter(user) {
  status.textContent = t('Comprobando tu sesión…');
  if (!await syncBusinessSession(auth, user)) return false;
  const target = new URL(page.dataset.target, location.origin);
  if (!target.hash) target.hash = location.hash;
  location.replace(target.href);
  return true;
}

function showLoginError(error) {
  if (error.status === 401) resumeUser = null;
  status.textContent = googleSignInError(error) || t('No se pudo iniciar sesión en Business. Vuelve a intentarlo.');
}

button.addEventListener('click', async () => {
  if (button.disabled) return;
  button.disabled = true;
  try {
    const user = resumeUser && auth.currentUser === resumeUser ? resumeUser
      : (await signInWithPopup(auth, new GoogleAuthProvider())).user;
    resumeUser = user;
    if (await enter(user)) return;
    status.textContent = '';
  } catch (error) {
    showLoginError(error);
  }
  button.disabled = false;
});

async function start() {
  const { app, config } = await getFirebaseApp();
  void prepareDebugToken(config).catch(() => {
    // The debug panel reports storage errors independently of Google sign-in.
  });
  auth = getAuth(app);
  auth.languageCode = language;
  await auth.authStateReady();
  status.textContent = '';
  const user = auth.currentUser;
  if (user) {
    try {
      const { signInProvider } = await user.getIdTokenResult();
      if (signInProvider === 'google.com') {
        resumeUser = user;
        if (await enter(user)) return;
        status.textContent = '';
      }
    } catch (error) {
      showLoginError(error);
    }
  }
  options.hidden = false;
  button.disabled = false;
}

start().catch(error => { status.textContent = googleSignInError(error) || error.message; });
