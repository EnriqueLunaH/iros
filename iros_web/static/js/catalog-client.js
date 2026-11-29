import { language, t } from './i18n.mjs';
import { getAuth, signOut, onAuthStateChanged } from '@firebase/auth';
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

export function createCatalog({ onChange, onError, onSync = () => {} }) {
  let auth, db, unsubscribe, unsubscribeProfile;
  let generation = 0;
  let state = { user: null, records: [], ready: false, pending: false, fromCache: false };
  const notify = patch => { state = { ...state, ...patch }; onChange(state); };
  let writes = new Map(), snapshotRecords = new Map();
  let profileWrite, snapshotPending, syncBatch;

  function publishProducts(patch = {}) {
    const products = new Map(snapshotRecords);
    for (const [sku, { operation }] of writes) products.set(sku, { ...operation.after, _pending: true });
    const records = [...products.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
    notify({ records, pending: writes.size > 0 || !!snapshotPending, ...patch });
  }

  const hasPending = () => writes.size || state.pending || profileWrite || state.profilePending;
  window.addEventListener('beforeunload', event => {
    if (hasPending()) { event.preventDefault(); event.returnValue = ''; }
  });
  getFirebaseContext().then(({ app }) => {
    auth = getAuth(app);
    auth.languageCode = language;
    db = getFirestore(app); // Memory cache: cloud persists data; no disk cache on shared devices.
    onAuthStateChanged(auth, user => {
      const current = ++generation;
      unsubscribe?.();
      unsubscribeProfile?.();
      writes = new Map();
      snapshotRecords = new Map();
      profileWrite = snapshotPending = syncBatch = undefined;
      notify({ user, records: [], ready: false, pending: false, fromCache: false, error: false, profile: null, profileReady: false, profilePending: false, profileError: false });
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
        snapshotRecords = new Map(records.map(product => [product.sku, product]));
        snapshotPending = snapshot.metadata.hasPendingWrites;
        publishProducts({ fromCache: snapshot.metadata.fromCache, ready: state.ready || !snapshot.metadata.fromCache, error: false });
      }, error => {
        if (current !== generation) return;
        notify({ ready: false, records: [], error: true }); onError(error);
      });
    }, onError);
  }).catch(onError);

  return {
    get state() { return state; },
    async logout() {
      if (hasPending()) throw new Error(t('Espera a que se confirmen los cambios pendientes antes de cerrar sesión.'));
      await signOut(auth);
    },
    saveProfile(value) {
      const name = storeName(value);
      if (!state.user || !state.profileReady) throw new Error(t('Inicia sesión y espera a que cargue el perfil de tu tienda.'));
      if (profileWrite || state.profilePending) throw new Error(t('El perfil ya tiene un cambio pendiente.'));
      const current = generation;
      const ref = doc(db, 'stores', state.user.uid);
      const data = { name, revision: (state.profile?.revision || 0) + 1, updatedAt: serverTimestamp() };
      const task = state.profile ? updateDoc(ref, data) : setDoc(ref, { ...data, createdAt: serverTimestamp() });
      const ack = task.finally(() => { if (current === generation) profileWrite = undefined; });
      profileWrite = ack;
      return { ack, isCurrent: () => current === generation };
    },
    enqueue(operation, { allowPending = false, offline = false } = {}) {
      if (!state.user) throw new Error(t('Inicia sesión para guardar productos en tu catálogo.'));
      if (!state.ready || state.error) throw new Error(t('Espera a que cargue el catálogo antes de confirmar.'));
      const sku = operation.refId;
      const previous = writes.get(sku);
      const product = state.records.find(item => item.sku === sku);
      if ((previous || product?._pending) && !(allowPending && previous)) throw new Error(t('Ese producto ya tiene un cambio pendiente.'));
      assertFresh(operation, state.records);
      validateProduct(operation.after);
      const current = generation;
      const { uid } = state.user;
      const isCurrent = () => current === generation && auth.currentUser?.uid === uid;
      const ref = doc(db, 'stores', uid, 'products', sku);
      if (offline && !syncBatch) syncBatch = { pending: 0, failed: false };
      const batch = syncBatch;
      if (batch) batch.pending++;

      const write = { operation };
      function settle(success) {
        if (!isCurrent()) return;
        if (success && (snapshotRecords.get(sku)?.revision ?? 0) <= operation.after.revision) {
          snapshotRecords.set(sku, { ...operation.after, _pending: false });
        }
        if (writes.get(sku) === write) writes.delete(sku);
        publishProducts();
        if (batch) {
          batch.failed ||= !success;
          if (--batch.pending === 0) {
            syncBatch = undefined;
            onSync({ uid, success: !batch.failed });
          }
        }
      }

      // A second edit of the same product depends on the first revision being accepted.
      // If that write fails, a later edit must not overwrite a concurrent cloud change.
      const task = (previous?.ack ?? Promise.resolve()).then(() => {
        if (!isCurrent()) throw new Error(t('La cuenta cambió.'));
        const data = { ...operation.after, updatedAt: serverTimestamp() };
        return operation.action === 'create' ? setDoc(ref, { ...data, createdAt: serverTimestamp() }) : updateDoc(ref, data);
      });
      write.ack = task.then(() => settle(true), error => { settle(false); throw error; });
      writes.set(sku, write);
      publishProducts();
      return { ack: write.ack, isCurrent };
    },
  };
}
