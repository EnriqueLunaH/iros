import { language, t } from './i18n.mjs';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from '@firebase/auth';
import { getFirestore, collection, doc, onSnapshot, setDoc, updateDoc, serverTimestamp } from '@firebase/firestore';
import { getFirebaseContext } from './firebase-client.js';
import { googleSignInError } from './google-sign-in-error.mjs';
import { assertFresh, validateProduct } from './catalog-domain.mjs';
import { storeName } from './store-profile.mjs';

export function catalogError(error) {
  const code = String(error?.code || '').replace(/^firestore\//, '');
  if (code === 'permission-denied') return t('Firestore rechazó la operación. Revisa las reglas del catálogo y los permisos de tu cuenta.');
  if (code === 'not-found' || code === 'failed-precondition') return t('Configura la base de datos Cloud Firestore y publica las reglas del catálogo en Firebase.');
  if (code === 'unavailable') return t('Sin conexión con Firebase. Los cambios pendientes se enviarán cuando vuelva internet.');
  return googleSignInError(error) || (code ? t('No se pudo completar la operación ({0}).', code) : error.message || t('No se pudo completar la operación.'));
}

export function createCatalog({ onChange, onError }) {
  let auth, db, unsubscribe, unsubscribeProfile;
  let generation = 0;
  let state = { user: null, records: [], ready: false, pending: false, fromCache: false };
  const notify = patch => { state = { ...state, ...patch }; onChange(state); };
  const pending = new Set();
  window.addEventListener('beforeunload', event => {
    if (pending.size || state.pending || state.profilePending) { event.preventDefault(); event.returnValue = ''; }
  });
  getFirebaseContext().then(({ app }) => {
    auth = getAuth(app);
    auth.languageCode = language;
    db = getFirestore(app); // Memory cache: cloud persists data; no disk cache on shared devices.
    onAuthStateChanged(auth, user => {
      const current = ++generation;
      unsubscribe?.();
      unsubscribeProfile?.();
      notify({ user, records: [], ready: false, pending: false, error: false, profile: null, profileReady: false, profilePending: false, profileError: false });
      if (!user) return;
      unsubscribeProfile = onSnapshot(doc(db, 'stores', user.uid), { includeMetadataChanges: true }, snapshot => {
        if (current !== generation) return;
        const profile = snapshot.exists() ? snapshot.data() : null;
        try {
          if (profile && (storeName(profile.name) !== profile.name || !Number.isSafeInteger(profile.revision) || profile.revision < 1)) throw Error(t('Perfil inválido.'));
        } catch { notify({ profile: null, profileReady: false, profileError: true }); return; }
        notify({ profile, profileReady: !snapshot.metadata.fromCache,
          profilePending: snapshot.metadata.hasPendingWrites, profileError: false });
      }, error => { if (current === generation) { notify({ profile: null, profileReady: false, profilePending: false, profileError: true }); onError(error); } });
      unsubscribe = onSnapshot(collection(db, 'stores', user.uid, 'products'), { includeMetadataChanges: true }, snapshot => {
        if (current !== generation) return;
        const records = snapshot.docs.map(item => ({ ...item.data(), _pending: item.metadata.hasPendingWrites }));
        try { records.forEach(validateProduct); }
        catch (error) { notify({ ready: false, records: [], error: true }); onError(error); return; }
        records.sort((a, b) => a.name.localeCompare(b.name, 'es'));
        notify({ records, pending: snapshot.metadata.hasPendingWrites, fromCache: snapshot.metadata.fromCache,
          ready: !snapshot.metadata.fromCache || records.length > 0, error: false });
      }, error => {
        if (current !== generation) return;
        notify({ ready: false, records: [], error: true }); onError(error);
      });
    }, onError);
    document.querySelector('#catalog-login').disabled = false;
  }).catch(onError);

  return {
    get state() { return state; },
    async login() {
      if (!auth) throw new Error(t('Espera a que termine de cargar Firebase.'));
      await signInWithPopup(auth, new GoogleAuthProvider());
    },
    async logout() {
      if (pending.size || state.pending || state.profilePending) throw new Error(t('Espera a que se confirmen los cambios pendientes antes de cerrar sesión.'));
      await signOut(auth);
    },
    saveProfile(value) {
      const name = storeName(value);
      if (!state.user || !state.profileReady) throw new Error(t('Inicia sesión y espera a que cargue el perfil de tu tienda.'));
      if (pending.has('profile') || state.profilePending) throw new Error(t('El perfil ya tiene un cambio pendiente.'));
      const current = generation;
      const ref = doc(db, 'stores', state.user.uid);
      const data = { name, revision: (state.profile?.revision || 0) + 1, updatedAt: serverTimestamp() };
      pending.add('profile');
      const task = state.profile ? updateDoc(ref, data) : setDoc(ref, { ...data, createdAt: serverTimestamp() });
      const ack = task.finally(() => pending.delete('profile'));
      return { ack, isCurrent: () => current === generation };
    },
    enqueue(operation) {
      if (!state.user) throw new Error(t('Inicia sesión para guardar productos en tu catálogo.'));
      if (!state.ready) throw new Error(t('Espera a que cargue el catálogo antes de confirmar.'));
      if (pending.has(operation.refId) || state.records.find(p => p.sku === operation.refId)?._pending) throw new Error(t('Ese producto ya tiene un cambio pendiente.'));
      assertFresh(operation, state.records);
      validateProduct(operation.after);
      const current = generation;
      const ref = doc(db, 'stores', state.user.uid, 'products', operation.refId);
      const data = { ...operation.after, updatedAt: serverTimestamp() };
      if (operation.action === 'create') data.createdAt = serverTimestamp();
      pending.add(operation.refId);
      const task = operation.action === 'create' ? setDoc(ref, data) : updateDoc(ref, data);
      const ack = task.finally(() => pending.delete(operation.refId));
      return { ack, isCurrent: () => current === generation };
    },
  };
}
