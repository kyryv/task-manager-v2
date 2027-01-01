// Task Manager v2 — sign-in and data access.
// Same Firebase project, same paths and the same SDK version as v1, so both apps share one account
// and (on kyryv.github.io) one offline cache. See FIREBASE-HANDOFF.md.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, getRedirectResult, signOut,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot,
  writeBatch, getDoc, getDocs, getDocsFromServer, terminate, clearIndexedDbPersistence, arrayUnion, arrayRemove, increment, deleteField,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { firebaseConfig } from '../firebase-config.js?v=1.0.134';
import { collect } from './backup.js?v=1.0.134';
import { watch } from './watch.js?v=1.0.134';
import { oddKeys, isPart } from './merge.js?v=1.0.134';
import { ITEMS, VALUES, LISTS, MAPS, forEachOf } from './kinds.js?v=1.0.134';
import { normCats } from './model.js?v=1.0.134';

// These two keys describe the offline cache, which v1 and v2 share on the same site.
// They are deliberately the same as v1's, so switching accounts in either app wipes the cache once.
const LAST_UID = 'tm.lastUid';
const ALLOWED_OK = 'tm.allowedOk.';

/* ---------- sign-in screen ---------- */
const gate = document.getElementById('gate');
const gateMsg = document.getElementById('gateMsg');
const gateBtn = document.getElementById('gateBtn');
const gateOut = document.getElementById('gateOut');
const gateRetry = document.getElementById('gateRetry');
function showGate(msg, { signIn = false, other = false, retry = false } = {}) {
  gate.hidden = false;
  gateMsg.textContent = msg;
  gateBtn.hidden = !signIn;
  gateOut.hidden = !other;
  gateRetry.hidden = !retry;
}

let resolveReady;
export const ready = new Promise((r) => { resolveReady = r; });
let auth = null, db = null, current = null;

export const user = () => current;
export async function logOut() { if (auth) await signOut(auth); location.reload(); }

const app = initializeApp(firebaseConfig);
auth = getAuth(app);
db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });

gateBtn.onclick = async () => {
  showGate('Opening Google sign-in…');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try { await signInWithPopup(auth, provider); }
  catch (e) {
    let err = e;
    // Pop-ups can be blocked (some phones, installed apps): fall back to a full-page redirect.
    if (/popup-blocked|operation-not-supported|cancelled-popup|web-storage/i.test(e.code || '')) {
      try { await signInWithRedirect(auth, provider); return; } catch (e2) { err = e2; }
    }
    showGate(err.code === 'auth/popup-closed-by-user' ? 'Sign in to see your tasks.' : err.code === 'auth/network-request-failed' ? 'No connection. Sign in again when you are online.' : 'Sign-in failed: ' + (err.code || err.message), { signIn: true });
  }
};
gateOut.onclick = () => logOut();
getRedirectResult(auth).catch((e) => showGate('Sign-in failed: ' + (e.code || e.message), { signIn: true }));

onAuthStateChanged(auth, async (u) => {
  if (!u) { current = null; showGate('Sign in to see your tasks.', { signIn: true }); return; }

  // A different person signed in on this browser: wipe the previous person's cached data first.
  const last = localStorage.getItem(LAST_UID);
  if (last && last !== u.uid) {
    showGate('Switching account…');
    try { await terminate(db); await clearIndexedDbPersistence(db); } catch {}
    try { localStorage.removeItem(ALLOWED_OK + last); localStorage.removeItem('tm2.journal'); } catch {}
    localStorage.setItem(LAST_UID, u.uid);
    location.reload();
    return;
  }
  localStorage.setItem(LAST_UID, u.uid);

  await checkAccess(u);
});
// Offline, and never checked on this device: that is not "no access". The check runs again on "Try again" and when the
// connection comes back.
let checking = false;
async function checkAccess(u) {
  if (checking || current) return;
  checking = true;
  showGate('Checking access…');
  const email = (u.email || '').toLowerCase();
  let allowed = false, answer = true;
  try {
    allowed = (await getDoc(doc(db, 'allowed', email))).exists();
  } catch (e) {
    // Offline: trust the last successful check on this device so the app still opens.
    answer = e.code === 'permission-denied';
    if (!answer) allowed = localStorage.getItem(ALLOWED_OK + u.uid) === '1';
  }
  checking = false;
  if (!allowed && !answer) {
    showGate('No connection. The app could not check your access.', { retry: true, other: true });
    gateRetry.onclick = () => checkAccess(u);
    addEventListener('online', () => checkAccess(u), { once: true });
    return;
  }
  if (!allowed) {
    showGate('This account has no access. Ask the owner.' + (email ? ' (' + email + ')' : ''), { other: true });
    return;
  }
  localStorage.setItem(ALLOWED_OK + u.uid, '1');
  current = { uid: u.uid, email: u.email || '', name: u.displayName || '' };
  gate.hidden = true;
  resolveReady(current);
}

/* ---------- data ---------- */
// Version 1 reads the tasks and the folders. Everything else is v2 only.
const mine = (...path) => ['users', current.uid, ...path];
const col = (kind) => collection(db, ...mine((ITEMS[kind] || VALUES[kind]).col));
const record = (kind, id) => doc(col(kind), String(id));
const catsDoc = () => doc(db, ...mine('meta', 'categories'));
const settingsDoc = () => doc(db, ...mine('meta', 'v2prefs')); // settings that follow the account
const notesCol = () => collection(db, ...mine('latenotes'));   // "changed without a connection", for the other devices (merge.js)

// → [items, { odd: { id: fields that the next patch must write too }, parts: { id: perhaps only a patch }, pendingIds: with a change on its way }]
function readItems(kind, snap) {
  const list = [], odd = new Map(), parts = {}, pendingIds = new Set();
  snap.docs.forEach((d) => {
    const raw = d.data();
    if (d.metadata.hasPendingWrites) pendingIds.add(d.id);
    if (isPart(raw)) { parts[d.id] = raw; return; }
    const n = ITEMS[kind].norm(kind === 'tasks' ? raw : { ...raw, id: d.id });
    const keys = oddKeys(raw, n);
    if (keys.length) odd.set(n.id, keys);
    list.push(n);
  });
  return [list, { odd, parts, pendingIds }];
}
// → [{ id: value }, ids with a change on its way]
function readValues(kind, snap) {
  const map = {}, waits = new Set();
  snap.docs.forEach((d) => { const v = VALUES[kind].read(d.data()); if (d.metadata.hasPendingWrites) waits.add(d.id); if (v) map[d.id] = v; });
  return [map, waits];
}
const META = { includeMetadataChanges: true };
// Live sync: gives every kind of data to `to` (receivers in sync.js), each time it changes. to.lost(name, true): a list
// cannot be read at the moment; what the app has of it stays, and watch.js tries again.
export function listen(to) {
  // META: also report when the server confirms the cached copy (otherwise an unchanged list never says "from the
  // server" — a v1 bug fixed the same way). `quiet`: such a report without new content is only for watch.js.
  const on = (name, ref, take, { quiet = false, error = () => {} } = {}) => watch((ok, failed) => {
    let first = true;
    return onSnapshot(ref(), META, (snap) => {
      if (!snap.metadata.fromCache) ok();
      if (quiet && !first && !snap.docChanges().length) return;
      first = false;
      take(snap);
    }, () => { error(); failed(); });
  }, (is) => to.lost(name, is));
  const all = [
    // folders(list, known): an empty answer from this device's own memory does not mean that the account has no folders.
    on('categories', catsDoc, (snap) => to.folders(normCats(snap.exists() ? snap.data().items : null), snap.exists() || !snap.metadata.fromCache, snap.exists()), { error: () => to.folders(normCats(null), false) }),
    ...LISTS.map((kind) => on(kind, () => col(kind), (snap) => {
      const [list, info] = readItems(kind, snap);
      to.items(kind, list, { ...info, fromCache: snap.metadata.fromCache, pending: snap.metadata.hasPendingWrites });
    })),
    ...MAPS.map((kind) => on(VALUES[kind].part, () => col(kind), (snap) => to.values(kind, ...readValues(kind, snap)), { quiet: !VALUES[kind].told })),
    on('settings', settingsDoc, (snap) => to.settings(snap.exists() ? snap.data() : null, !snap.metadata.fromCache)),
    on('notes', notesCol, (snap) => to.notes(snap.docs.map((d) => ({ ...d.data(), id: d.id }))), { quiet: true }),
  ];
  const again = () => all.forEach((w) => w.now());
  addEventListener('online', again);
  return () => { removeEventListener('online', again); all.forEach((w) => w.stop()); };
}

// Saves a job of sync.js. A new item is written as a whole (tasks: all 18 fields — v1 reads missing fields as defaults), a
// changed one as a patch. Resolves when the server has the change (the local cache updates at once).
function patchOps(ref, id, p, odd, item) {
  const v = { id, ...p.set };
  p.gone.forEach((k) => { v[k] = deleteField(); });
  Object.entries(p.inc).forEach(([k, n]) => { v[k] = increment(n); });
  Object.entries(p.add).forEach(([k, l]) => { v[k] = arrayUnion(...l); });
  (odd || []).forEach((k) => { v[k] = item[k] === undefined ? deleteField() : item[k]; });
  const out = [(b) => b.set(ref, v, { merge: true })];
  Object.entries(p.drop).forEach(([k, l]) => !(odd || []).includes(k) && out.push((b) => b.set(ref, { [k]: arrayRemove(...l) }, { merge: true })));
  return out;
}
// What a value writes: the whole record, or the difference of an amount (`add`).
const valueOp = ({ kind, id, value, at, add, whole }) => (b) => (!value && !VALUES[kind].adds ? b.delete(record(kind, id))
  : VALUES[kind].adds ? b.set(record(kind, id), { ...VALUES[kind].write(whole ? value : increment(add), id), updated: at }, { merge: true })
  : b.set(record(kind, id), { ...VALUES[kind].write(value, id), updated: at }));
export async function write({ items = [], values = [], folders = null, settings = null, note = null }) {
  const ops = [];
  items.forEach((x) => {
    const ref = record(x.kind, x.id), { norm } = ITEMS[x.kind];
    if (x.remove) ops.push((b) => b.delete(ref));
    else if (x.whole) { const n = norm(x.item); ops.push((b) => b.set(ref, n)); }
    else ops.push(...patchOps(ref, x.id, x.patch, x.odd, norm(x.item)));
  });
  values.forEach((x) => ops.push(x.remove ? (b) => b.delete(record(x.kind, x.id)) : valueOp(x)));
  if (folders) ops.push((b) => (folders.fresh ? b.set(catsDoc(), { items: arrayUnion(...folders.fresh) }, { merge: true }) : b.set(catsDoc(), { items: folders.all })));
  if (settings && Object.keys(settings).length) ops.push((b) => b.set(settingsDoc(), { ...settings, updated: Date.now() }, { merge: true }));
  if (note) ops.push((b) => b.set(doc(notesCol(), note.id), { at: note.at, items: note.items }));
  const b = writeBatch(db); // one batch: all of the job is stored, or nothing. jobs.js keeps it small enough
  ops.forEach((op) => op(b));
  await b.commit();
}

export async function dropNotes(ids) {
  const b = writeBatch(db);
  ids.slice(0, 450).forEach((id) => b.delete(doc(notesCol(), id)));
  await b.commit();
}

// Everything of the signed-in user, from the server when online (for backups). → { data, missing }, see backup.js
export function readAll() {
  const list = (snap) => snap.docs.map((d) => d.data());
  return collect({
    ...forEachOf(LISTS, (kind) => async () => list(await getDocs(col(kind)))),
    tasks: async () => list(await getDocsFromServer(col('tasks')).catch(() => getDocs(col('tasks')))),
    ...Object.fromEntries(MAPS.map((kind) => [VALUES[kind].part, async () => (await getDocs(col(kind))).docs.map((d) => { const { updated: _, ...v } = d.data(); return { id: d.id, ...v }; })])),
    categories: async () => { const c = await getDoc(catsDoc()); return c.exists() ? c.data().items || [] : []; },
  });
}
