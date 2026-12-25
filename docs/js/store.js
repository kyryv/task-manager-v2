// Task Manager v2 — sign-in and data access.
// Same Firebase project, same paths and the same SDK version as v1, so both apps share one account
// and (on kyryv.github.io) one offline cache. See FIREBASE-HANDOFF.md.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithRedirect, getRedirectResult, signOut,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot,
  writeBatch, getDoc, getDocs, getDocsFromServer, terminate, clearIndexedDbPersistence,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { firebaseConfig } from '../firebase-config.js';
import { normGoal } from './goals-model.js?v=1.0.110';
import { normReminder } from './reminders-model.js?v=1.0.110';
import { norm, normCats, normEvent, normMonthDay } from './model.js?v=1.0.110';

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
    try { localStorage.removeItem(ALLOWED_OK + last); } catch {}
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
const tasksCol = () => collection(db, 'users', current.uid, 'tasks');
const catsDoc = () => doc(db, 'users', current.uid, 'meta', 'categories');
const timesCol = () => collection(db, 'users', current.uid, 'tasktimes'); // v2 only: a task's time of day
const eventsCol = () => collection(db, 'users', current.uid, 'events');   // v2 only
const goalsCol = () => collection(db, 'users', current.uid, 'goals');     // v2 only: quests' details, habits
const logsCol = () => collection(db, 'users', current.uid, 'goallog');    // v2 only: daily amounts
const remsCol = () => collection(db, 'users', current.uid, 'reminders');  // v2 only: reminders + read state
const monthDaysCol = () => collection(db, 'users', current.uid, 'taskdays'); // v2 only: the day of the month a monthly task is meant for
const settingsDoc = () => doc(db, 'users', current.uid, 'meta', 'v2prefs'); // v2 only: settings that follow the account

// Live sync. onTasks(list, info) gets the whole normalised list on every change; onCats(items) the folders;
// onTimes(map) the times of day { taskId: { start, minutes } }. Returns a function that stops listening.
export function listen(onTasks, onCats, onTimes, onEvents, onSettings = () => {}, onGoals = () => {}, onLogs = () => {}, onReminders = () => {}, onMonthDays = () => {}) {
  // includeMetadataChanges: also report when the server confirms the cached copy
  // (otherwise an unchanged list never says "from the server" — a v1 bug fixed the same way).
  const u1 = onSnapshot(tasksCol(), { includeMetadataChanges: true }, (snap) => {
    onTasks(snap.docs.map((d) => norm(d.data())), { fromCache: snap.metadata.fromCache, pending: snap.metadata.hasPendingWrites });
  }, (e) => onTasks(null, { error: e }));
  // onCats(list, known): an empty answer from this device's own memory does not mean that the account has no folders.
  const u2 = onSnapshot(catsDoc(), { includeMetadataChanges: true }, (snap) => onCats(normCats(snap.exists() ? snap.data().items : null), snap.exists() || !snap.metadata.fromCache), () => onCats(normCats(null), false));
  const u3 = onSnapshot(timesCol(), (snap) => {
    const map = {};
    snap.docs.forEach((d) => { const v = d.data(); if (/^\d\d:\d\d$/.test(v.start || '')) map[d.id] = { start: v.start, minutes: Math.max(15, +v.minutes || 60) }; });
    onTimes(map);
  }, () => onTimes({}));
  const u4 = onSnapshot(eventsCol(), (snap) => onEvents(snap.docs.map((d) => normEvent({ ...d.data(), id: d.id }))), () => onEvents([]));
  const u5 = onSnapshot(settingsDoc(), (snap) => onSettings(snap.exists() ? snap.data() : null), () => {});
  const u6 = onSnapshot(goalsCol(), (snap) => onGoals(snap.docs.map((d) => normGoal({ ...d.data(), id: d.id }))), () => onGoals([]));
  const u7 = onSnapshot(logsCol(), (snap) => {
    const map = {};
    snap.docs.forEach((d) => { const v = d.data(); if (+v.amount) map[d.id] = +v.amount; });
    onLogs(map);
  }, () => onLogs({}));
  const u8 = onSnapshot(remsCol(), (snap) => onReminders(snap.docs.map((d) => normReminder({ ...d.data(), id: d.id }))), () => onReminders([]));
  const u9 = onSnapshot(monthDaysCol(), (snap) => {
    const map = {};
    snap.docs.forEach((d) => { const v = normMonthDay(d.data()); if (v) map[d.id] = v; });
    onMonthDays(map);
  }, () => onMonthDays({}));
  return () => { u1(); u2(); u3(); u4(); u5(); u6(); u7(); u8(); u9(); };
}

// Saves whole tasks (all 18 fields — v1 reads missing fields as defaults), deletes removed ones,
// saves times of day and folders. Resolves when the server has the change (the local cache updates at once).
export async function write({ tasks = [], removed = [], times = [], removedTimes = [], monthDays = [], events = [], removedEvents = [], categories = null, settings = null, goals = [], removedGoals = [], logs = [], reminders = [], removedReminders = [] }) {
  const ops = [];
  tasks.forEach((t) => { const n = norm(t); ops.push((b) => b.set(doc(tasksCol(), n.id), n)); });
  removed.forEach((id) => ops.push((b) => b.delete(doc(tasksCol(), String(id)))));
  times.forEach(([id, v]) => ops.push((b) => b.set(doc(timesCol(), String(id)), { start: v.start, minutes: v.minutes, updated: Date.now() })));
  removedTimes.forEach((id) => ops.push((b) => b.delete(doc(timesCol(), String(id)))));
  monthDays.forEach(([id, v]) => ops.push((b) => (v ? b.set(doc(monthDaysCol(), String(id)), { day: v.day, at: v.at, updated: Date.now() }) : b.delete(doc(monthDaysCol(), String(id))))));
  events.forEach((e) => { const n = normEvent(e); ops.push((b) => b.set(doc(eventsCol(), n.id), n)); });
  removedEvents.forEach((id) => ops.push((b) => b.delete(doc(eventsCol(), String(id)))));
  reminders.forEach((r) => { const n = normReminder(r); ops.push((b) => b.set(doc(remsCol(), n.id), n)); });
  removedReminders.forEach((id) => ops.push((b) => b.delete(doc(remsCol(), String(id)))));
  goals.forEach((g) => { const n = normGoal(g); ops.push((b) => b.set(doc(goalsCol(), n.id), n)); });
  removedGoals.forEach((id) => ops.push((b) => b.delete(doc(goalsCol(), String(id)))));
  logs.forEach(([key, amount]) => {
    const i = key.lastIndexOf('_');
    ops.push((b) => (amount ? b.set(doc(logsCol(), key), { goal: key.slice(0, i), date: key.slice(i + 1), amount, updated: Date.now() }) : b.delete(doc(logsCol(), key))));
  });
  if (categories) ops.push((b) => b.set(catsDoc(), { items: categories }));
  if (settings) ops.push((b) => b.set(settingsDoc(), { ...settings, updated: Date.now() }, { merge: true }));
  const commits = [];
  for (let i = 0; i < ops.length; i += 450) { // Firestore allows 500 writes per batch
    const b = writeBatch(db);
    ops.slice(i, i + 450).forEach((op) => op(b));
    commits.push(b.commit());
  }
  await Promise.all(commits);
}

// Everything of the signed-in user, from the server when online (for backups).
export async function readAll() {
  let snap;
  try { snap = await getDocsFromServer(tasksCol()); } catch { snap = await getDocs(tasksCol()); }
  let categories = null;
  try { const c = await getDoc(catsDoc()); categories = c.exists() ? (c.data().items || []) : null; } catch {}
  let events = [];
  try { events = (await getDocs(eventsCol())).docs.map((d) => d.data()); } catch {}
  let goals = [], goallog = [];
  try { goals = (await getDocs(goalsCol())).docs.map((d) => d.data()); } catch {}
  let reminders = [];
  try { reminders = (await getDocs(remsCol())).docs.map((d) => d.data()); } catch {}
  try { goallog = (await getDocs(logsCol())).docs.map((d) => ({ id: d.id, ...d.data() })); } catch {}
  let times = [];
  try { times = (await getDocs(timesCol())).docs.map((d) => ({ id: d.id, start: d.data().start, minutes: d.data().minutes })); } catch {}
  let monthDays = [];
  try { monthDays = (await getDocs(monthDaysCol())).docs.map((d) => ({ id: d.id, day: d.data().day, at: d.data().at })); } catch {}
  return { tasks: snap.docs.map((d) => d.data()), categories, events, goals, goallog, reminders, times, monthDays };
}
