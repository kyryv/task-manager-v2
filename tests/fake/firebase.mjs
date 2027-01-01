// The Firebase library for one pretended device: the same functions as store.js imports, on top of client.mjs.
const me = () => globalThis.__devices[new URL(import.meta.url).searchParams.get('d')];
const client = () => me().client;

export const initializeApp = () => ({}), getAuth = () => ({});
export class GoogleAuthProvider { setCustomParameters() {} }
export const onAuthStateChanged = (_, f) => { me().setTimeout(() => f(me().account), 0); };
export const signInWithPopup = async () => {}, signInWithRedirect = async () => {}, getRedirectResult = async () => null, signOut = async () => {};

export const persistentLocalCache = () => ({}), persistentMultipleTabManager = () => ({}), initializeFirestore = () => ({});
export const terminate = async () => {}, clearIndexedDbPersistence = async () => {};
export const collection = (_, ...path) => ({ path: path.join('/'), list: true });
export const doc = (from, ...path) => ({ path: (from.path ? [from.path, ...path] : path).join('/') });
export const increment = (by) => ({ __op: 'inc', by }), deleteField = () => ({ __op: 'delete' });
export const arrayUnion = (...list) => ({ __op: 'union', list }), arrayRemove = (...list) => ({ __op: 'remove', list });
export const onSnapshot = (ref, options, next, error) => client().listen(ref, next, error);
export const getDoc = async (ref) => client().get(ref), getDocs = async (ref) => client().get(ref);
export const getDocsFromServer = async (ref) => client().get(ref, true);
export const writeBatch = () => {
  const ops = [];
  return {
    set: (ref, data, { merge = false } = {}) => { ops.push({ path: ref.path, data: checked(data, ref.path), merge }); },
    delete: (ref) => { ops.push({ path: ref.path, data: null }); },
    commit: () => client().commit(ops),
  };
};
// Firestore refuses "undefined" at once, and takes at most 500 writes.
function checked(data, path) {
  Object.entries(data).forEach(([k, v]) => { if (v === undefined) throw new Error(`undefined in ${path}: ${k}`); });
  return JSON.parse(JSON.stringify(data));
}
