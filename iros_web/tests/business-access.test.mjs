import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';
import { googleSignInError } from '../static/js/google-sign-in-error.mjs';

const source = ['business-session.mjs', 'signin-video.mjs', 'business-access.js'].map(file =>
  readFileSync(`static/js/${file}`, 'utf8').replace(/^import .*;\r?\n/gm, '').replace('export function', 'function')
).join('\n');
const seller = {
  getIdToken: async () => 'firebase-id-token',
  getIdTokenResult: async () => ({ signInProvider: 'google.com' }),
};

async function businessAccess({ currentUser = null, exchangeStatus = [204], popupError } = {}) {
  const { document } = parseHTML(`<main id="business-access" data-target="/business/settings?stripe_onboarding=refresh">
    <div id="business-login-options" hidden><button id="business-login" disabled></button></div>
    <p id="business-login-status"></p></main>`);
  const auth = { currentUser, authStateReady: async () => {} };
  const destinations = [];
  const requests = [];
  let popups = 0;
  vm.runInNewContext(source, {
    document, URL, googleSignInError, t: message => message, language: 'es',
    location: { origin: 'https://iros.example', hash: '#stripe-payments', replace: url => destinations.push(url) },
    getFirebaseApp: async () => ({ app: {} }), getAuth: () => auth, GoogleAuthProvider: class {},
    async signInWithPopup() {
      popups++;
      if (popupError) throw Object.assign(new Error('Firebase error'), { code: popupError });
      auth.currentUser = seller;
      return { user: seller };
    },
    async fetch(url, options) {
      requests.push({ url, method: options.method, auth: options.headers.Authorization });
      const status = exchangeStatus.shift();
      return { status, ok: status === 204 };
    },
  });
  await settle();
  return { button: document.querySelector('#business-login'), status: document.querySelector('#business-login-status'),
    options: document.querySelector('#business-login-options'), destinations, requests, get popups() { return popups; } };
}

test('Business waits for the server session before resuming the requested page', async () => {
  const access = await businessAccess({ exchangeStatus: [503, 204] });
  assert.equal(access.button.disabled, false);
  assert.equal(access.options.hidden, false);
  assert.deepEqual(access.requests, []);
  access.button.click();
  await settle();
  assert.deepEqual(access.destinations, []);
  assert.equal(access.button.disabled, false);
  access.button.click();
  await settle();
  assert.equal(access.popups, 1);
  assert.deepEqual(access.requests[0], { url: '/business/session', method: 'POST', auth: 'Bearer firebase-id-token' });
  assert.deepEqual(access.destinations, ['https://iros.example/business/settings?stripe_onboarding=refresh#stripe-payments']);
});

test('Business automatically resumes an existing Google account', async () => {
  const access = await businessAccess({ currentUser: seller });
  assert.equal(access.popups, 0);
  assert.equal(access.options.hidden, true);
  assert.equal(access.destinations.length, 1);
});

test('closing the Google window allows another attempt without opening the dashboard', async () => {
  const access = await businessAccess({ popupError: 'auth/popup-closed-by-user' });
  access.button.click();
  await settle();
  assert.equal(access.button.disabled, false);
  assert.match(access.status.textContent, /ventana de Google se cerró/);
  assert.deepEqual(access.destinations, []);
  assert.deepEqual(access.requests, []);
});
