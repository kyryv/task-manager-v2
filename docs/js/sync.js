// Saving. Changes apply to the in-memory store at once and are written to Firestore 250 ms later in one batch.
// Only the changed fields are sent (merge.js), so two devices can change one item. A change that is not sent yet goes on
// top of what arrives from the database.
// Before the first change on an account, v2 offers to download a backup in v1's export format.
import { state, set, loadPrefs, savePrefs } from './state.js?v=1.0.135';
import { normCats, newId, syncText } from './model.js?v=1.0.135';
import { round2 } from './goals-model.js?v=1.0.135';
import { ITEMS, VALUES, LISTS, MAPS, forEachOf, recordsOf, withValue } from './kinds.js?v=1.0.135';
import { diff, sameItem, rebase, patched, takenBack, openFields, fieldsOf, oddKeys, mergeFolders, addedFolders, remember, tidy, noteFor, loud, mark, clashes, forget, canShow, DAYS_KEPT } from './merge.js?v=1.0.135';
import { ask, openWindow, closeWindow } from './ui.js?v=1.0.135';
import { choicesOf, fileName, fileOf, namesOf } from './backup.js?v=1.0.135';
import { parts, keysOf, mayBeOne, pauseAfter } from './jobs.js?v=1.0.135';
import { short } from './helpers.js?v=1.0.135';

let backend = null;              // { write, readAll } — Firestore, or null in demo mode
// What waits to be saved, for each kind of data (kinds.js). dirty = ids that changed here, removed = ids to delete for good,
// base = the version that the database has, as far as this device knows.
// Items: odd = { id: fields that the next patch must write too }. bare = ids of old records without a date of creation.
// waiting = ids with a change that the database does not have yet.
const K = forEachOf(LISTS, () => ({ dirty: new Set(), removed: new Set(), base: new Map(), odd: new Map(), bare: new Set(), waiting: new Set() }));
// Values: known = the account's own values have arrived.
const V = forEachOf(MAPS, () => ({ dirty: new Set(), removed: new Set(), base: {}, known: false }));
let dirtyCats = false, baseCats = null, catsStored = false; // folders changed locally; the list in the database, and is there one
const dirtySettings = new Set(); // synced settings changed locally
const onWay = [];                // the jobs that the database has not answered yet, in their order
let timer = 0, waitingSince = 0;
const mine = new Map();          // the last version of an item that was made here: id → updated
const purged = new Set();        // removed for good here
const early = new Set();         // tasks added here before the account's own tasks have arrived
export const madeHere = (x) => mine.get(x.id) === x.updated;
export const purgedHere = (id) => purged.has(id);

export function useBackend(b) { backend = b; status(); }

/* ---------- what the app says about saving ---------- */
const SLOW = 8000; // "Saving…" or "Loading…" for longer than this is worth a sign on the phone
let seen = { fromCache: true, pending: false }, slowTimer = 0;
const failing = new Map();       // what the database has refused, and why: key of jobs.js → { code, alone: it was refused on its own }
const lost = new Set();          // lists that cannot be read at the moment (watch.js)
const whyRefused = () => ([...failing.values()][0] || { code: '' }).code;
// The names of the refused changes, once it is clear which ones they are: “Essay”, your folders …
const refusedNames = () => [...failing].filter(([, f]) => f.alone && f.code === whyRefused()).map(([key]) => {
  if (key[0] === '*') return key === '*note' ? '' : 'your ' + key.slice(1);
  const x = LISTS.map((kind) => state[kind].find((i) => i.id === key && i.title)).find(Boolean);
  return x ? `“${short(x.title)}”` : 'a deleted item';
}).filter(Boolean);
function status() {
  if (!backend) return;
  const refused = whyRefused(), refusedOf = refusedNames(), broken = lost.has('tasks');
  const sync = syncText({ online: navigator.onLine, loaded: state.loaded, fromCache: seen.fromCache, busy: onWay.length > 0 || pendingSave() || seen.pending, refused, broken, lost: lost.size > 0 });
  if (sync === state.sync && refused === state.refused && refusedOf.join() === state.refusedOf.join() && slowTimer) return;
  if (sync !== state.sync || !slowTimer) {
    clearTimeout(slowTimer);
    slowTimer = setTimeout(() => { if (/^(Saving|Loading)/.test(state.sync)) set({ syncSlow: true }); }, SLOW);
  }
  set({ sync, refused, refusedOf, ...(sync !== state.sync && { syncSlow: false }) });
}
addEventListener('online', () => { status(); if (failing.size) { tries = 0; queue(); } });
addEventListener('offline', status);

// Merge a server snapshot: keep local versions of anything not yet saved.
// An empty list from this device's own memory is not an answer yet.
export function receiveTasks(list, info = {}) {
  seen = { fromCache: !!info.fromCache, pending: !!info.pending };
  if (!state.loaded && (!info.fromCache || list.some((t) => !early.has(t.id)))) set({ loaded: true });
  receive('tasks', list, info);
  status();
}
// A list cannot be read, or can be read again. What this window knows of it stays.
export function receiveLost(name, is) {
  if (is) lost.add(name); else lost.delete(name);
  set({ lost: [...lost] });
  status();
}
// info.odd: see `odd` above. info.parts: { id: record that may be only a patch }. info.pendingIds: ids with an own change on its way
export function receive(kind, all, { odd = new Map(), parts = {}, pendingIds = new Set() } = {}) {
  const k = K[kind], { norm } = ITEMS[kind], local = new Map(state[kind].map((x) => [x.id, x])), base = new Map(), out = [], got = new Set();
  // Deleted for good on another device while it was changed here: the change wins, and the item is saved again as a whole.
  Object.entries(parts).forEach(([id, raw]) => {
    const known = local.get(id) || k.base.get(id);
    if (known && !k.bare.has(id)) {
      if (k.removed.has(id)) return;
      out.push(norm({ ...known, ...raw, id })); got.add(id); k.dirty.add(id);
      queue();
    } else if (canShow(kind, raw)) { // a very old record
      const x = norm({ ...raw, id });
      all = [...all, x]; k.bare.add(id); odd.set(id, oddKeys(raw, x));
    }
  });
  all.forEach((x) => {
    base.set(x.id, x);
    if (k.removed.has(x.id)) return;
    got.add(x.id);
    const mineNow = k.dirty.has(x.id) && local.get(x.id), was = k.base.get(x.id);
    out.push(!mineNow ? x : was ? norm(rebase(kind, was, mineNow, x)) : mineNow);
  });
  k.dirty.forEach((id) => { if (!got.has(id) && local.has(id)) out.push(local.get(id)); });
  k.base = base; k.odd = new Map(odd); k.waiting = new Set(pendingIds);
  dropKnown(kind, k.waiting);
  // Most answers bring nothing new: they only confirm a change made here. Then the list stays, and nothing is drawn again.
  const next = out.map((x) => { const l = local.get(x.id); return l && sameItem(l, x) ? l : x; }), now = state[kind];
  if (next.length !== now.length || next.some((x, i) => x !== now[i])) set({ [kind]: next });
  compare();
}
// `known`: the list is the account's own. false = nothing stored here and no answer yet, so the list is only a stand-in.
// `stored`: the account has a list of its own (a new account has none).
export function receiveFolders(list, known = true, stored = false) {
  if (!known && state.foldersKnown) return;
  const was = baseCats;
  if (known) { baseCats = list; catsStored = stored; }
  if (!dirtyCats) set({ folders: list, foldersKnown: known });
  else if (known && was) set({ folders: normCats(mergeFolders(was, state.folders, list)) });
}

export const openedAt = Date.now();

/* ---------- settings that follow the account (meta/v2prefs); the rest stay on the device ---------- */
export const SYNCED = ['theme', 'folderDisplay', 'checkin', 'deadlineReminder', 'remindersSince', 'holidays', 'letterKeys'];
// 1.0.76: the TASK-OS theme is gone; everyone (including people who had picked it) gets the teal look.
export const applyTheme = () => { delete document.documentElement.dataset.theme; };
export function setSetting(key, value) {
  savePrefs({ [key]: value });
  applyTheme();
  dirtySettings.add(key);
  set({});
  queue();
}
// Settings of a backup file. Like everything in an import, they only add what is not there yet. → how many
export function importSettings(from) {
  const have = loadPrefs(), add = Object.entries(choicesOf(from)).filter(([k]) => have[k] === undefined);
  add.forEach(([k, v]) => setSetting(k, v));
  return add.length;
}
// obj = null: nothing is stored. `sure`: the database says so, and not only this device's own memory.
export function receiveSettings(obj, sure = false) {
  const p = {}, had = loadPrefs();
  SYNCED.forEach((k) => { if (obj && typeof obj[k] === 'string' && !dirtySettings.has(k) && obj[k] !== had[k]) p[k] = obj[k]; });
  if (Object.keys(p).length) { savePrefs(p); applyTheme(); set({}); }
  // When v2 started reminding, once per account, so old deadlines do not all show up as missed. Only when the account
  // surely has no date: a date written too early would replace the real one on all devices.
  if (sure && !(obj && obj.remindersSince) && !loadPrefs().remindersSince) setSetting('remindersSince', String(openedAt));
}
// Replace the folder list (v1's categories document; v2 adds parent + icon, which v1 keeps).
export function setFolders(list) { dirtyCats = true; set({ folders: normCats(list) }); queue(); }

// The values of one kind, as the database has them: { id: value }. A change made here goes on top.
export function receiveValues(kind, map, pendingIds = new Set()) {
  const v = V[kind], { adds, plain, told } = VALUES[kind], out = {}, was = v.base;
  v.base = map; v.known = true;
  if (told) dropKnown(kind, pendingIds);
  Object.entries(map).forEach(([id, x]) => { if (!v.removed.has(id) && !(adds && x < 0)) out[id] = plain(x); });
  v.dirty.forEach((id) => {
    const x = adds ? Math.max(0, round2((map[id] || 0) + (state[kind][id] || 0) - (was[id] || 0))) : state[kind][id];
    if (x) out[id] = x; else delete out[id];
  });
  set({ [kind]: out });
  if (told) compare();
}
// What store.js calls with everything that arrives.
export const receivers = {
  items: (kind, all, info) => (kind === 'tasks' ? receiveTasks(all, info) : receive(kind, all, info)),
  values: receiveValues, folders: receiveFolders, settings: receiveSettings, notes: receiveNotes, lost: receiveLost,
};

// Apply new versions of items and values locally and queue them for saving: { tasks: [items], times: { id: value or null }, … }
export function apply(changes = {}) {
  const next = {};
  LISTS.forEach((kind) => {
    const k = K[kind], list = changes[kind] || [];
    next[kind] = state[kind];
    if (!list.length) return;
    const byId = new Map(state[kind].map((x) => [x.id, x]));
    list.forEach((x) => {
      const n = ITEMS[kind].norm(x);
      byId.set(n.id, n); mine.set(n.id, n.updated); purged.delete(n.id);
      if (kind === 'tasks' && !state.loaded) early.add(n.id);
      k.dirty.add(n.id); k.removed.delete(n.id);
    });
    next[kind] = [...byId.values()];
  });
  MAPS.forEach((kind) => {
    const v = V[kind], ids = Object.keys(changes[kind] || {});
    next[kind] = ids.length ? { ...state[kind] } : state[kind];
    ids.forEach((id) => {
      const x = VALUES[kind].adds ? Math.max(0, +changes[kind][id] || 0) : changes[kind][id];
      if (x) next[kind][id] = x; else delete next[kind][id];
      v.dirty.add(id); v.removed.delete(id);
    });
  });
  set(next);
  queue();
}
// Remove items completely (undo of adding, Trash → Delete forever). Their records go too: time, amounts, reminder, quest details.
function remove(kind, ids) {
  const r = recordsOf(ITEMS[kind].word, ids, state), next = {};
  ids.forEach((id) => purged.add(id));
  LISTS.forEach((x) => {
    const gone = x === kind ? ids : r[x] || [];
    gone.forEach((id) => { K[x].dirty.delete(id); K[x].removed.add(id); });
    if (gone.length) next[x] = state[x].filter((i) => !gone.includes(i.id));
  });
  MAPS.forEach((x) => {
    if (!r[x].length) return;
    next[x] = { ...state[x] };
    r[x].forEach((id) => { delete next[x][id]; if (VALUES[x].adds) { V[x].dirty.delete(id); V[x].removed.add(id); } else V[x].dirty.add(id); });
  });
  set(next);
  queue();
}
export const purge = (ids) => remove('tasks', ids);
export const purgeEvents = (ids) => remove('events', ids);
export const purgeGoals = (ids) => remove('goals', ids); // habits

function queue() {
  if (!backend) return; // demo: memory only
  clearTimeout(timer);
  waitingSince = waitingSince || Date.now();
  if (Date.now() < hurryUntil) queueMicrotask(flush); // a page that closes runs no more timers
  else timer = setTimeout(flush, Math.max(0, Math.min(250, waitingSince + 1000 - Date.now()))); // changes without a break: at least once a second
  status();
}
// The app is being hidden or closed: send what waits, and for a moment also what comes, without the pause.
let hurryUntil = 0;
export function saveNow() {
  if (!backend) return;
  hurryUntil = Date.now() + 1000;
  if (pendingSave()) { clearTimeout(timer); flush(); }
}
const offline = () => !navigator.onLine || seen.fromCache;
function flush() {
  clearTimeout(timer); clearTimeout(retry); retry = 0; waitingSince = 0;
  if (!pendingSave()) return;
  if (offline()) readJournal(); // once for all items: knownAt() works in memory
  const job = { items: [], values: [], folders: null, settings: null, note: null }, now = Date.now(), notes = [];
  LISTS.forEach((kind) => {
    const k = K[kind], byId = new Map(state[kind].map((x) => [x.id, x]));
    k.removed.forEach((id) => { job.items.push({ kind, id, remove: true }); k.base.delete(id); });
    k.dirty.forEach((id) => {
      const item = byId.get(id), prior = k.base.get(id), odd = k.odd.get(id) || null; if (!item) return;
      const patch = prior ? diff(kind, prior, item) : null;
      if (prior && !patch) return; // changed and changed back
      job.items.push({ kind, id, item, prior, odd, patch, whole: !prior });
      if (patch && offline()) notes.push(noteFor(kind, id, item, fieldsOf(patch), item.updated, knownAt(kind, id, prior.updated, prior, fieldsOf(patch))));
      k.base.set(id, item); k.odd.delete(id);
    });
    k.dirty.clear(); k.removed.clear();
  });
  MAPS.forEach((kind) => {
    const v = V[kind], { adds, none, same, plain, told } = VALUES[kind];
    v.dirty.forEach((id) => {
      const value = state[kind][id] || none, prior = v.base[id] || none;
      if ((adds || v.known) && same(value, prior)) return; // not changed, or changed back: another device may have set it meanwhile
      job.values.push({ kind, id, value, prior, at: now, ...(adds && { add: round2(value - prior), whole: prior < 0 }) }); // an impossible amount: write the right one
      if (told && offline()) {
        const of = VALUES[kind].owner(id), sent = job.items.find((x) => x.kind === 'tasks' && x.id === of), t = sent ? sent.prior : K.tasks.base.get(of), key = knew['tasks/' + of];
        // no version before this one: a new task, which no other device knows
        if (t) notes.push(noteFor(kind, id, { t: value }, ['t'], now, knownAt(kind, id, Math.max(prior ? prior.updated : 0, key ? key.seen : t.updated), { t: plain(prior) }, ['t'])));
      }
      v.base = withValue(v.base, id, value && !adds ? { ...value, updated: now } : value);
    });
    v.removed.forEach((id) => { job.values.push({ kind, id, prior: v.base[id] || none, at: now, remove: true }); v.base = withValue(v.base, id, none); });
    v.dirty.clear(); v.removed.clear();
  });
  if (dirtyCats) {
    const all = state.folders.map((f) => ({ ...f })), fresh = catsStored && baseCats ? addedFolders(baseCats, all) : null;
    job.folders = { all, fresh, prior: baseCats, stored: catsStored };
    baseCats = all; catsStored = true;
  }
  if (dirtySettings.size) { const prefs = loadPrefs(); job.settings = Object.fromEntries([...dirtySettings].filter((k) => SYNCED.includes(k) && prefs[k]).map((k) => [k, prefs[k]])); }
  dirtyCats = false; dirtySettings.clear();
  const news = notes.filter(Boolean);
  if (news.length) job.note = { id: newId(), at: now, items: JSON.stringify(news) };
  if (offline()) storeJournal();
  const jobs = parts(job, (key) => group.get(key) || 0), keys = new Set(jobs.flatMap(keysOf));
  failing.forEach((_, key) => { if (!keys.has(key)) { failing.delete(key); group.delete(key); } }); // changed back: nothing to send any more
  jobs.forEach(send);
  status();
}
// One refused item must not hold up the others. When it is not clear which one it is, the two halves of the job travel
// apart, and so on, until the item is alone: key → number of its group.
const group = new Map();
let groups = 0, tries = 0, retry = 0;
const told = (job) => job.values.filter((x) => VALUES[x.kind].told);
async function send(job) {
  const keys = keysOf(job);
  // Firestore applies the write to the offline cache at once; the promise waits for the server.
  const done = backend.write(job);
  record((j) => {
    job.items.forEach((x) => { if (x.patch) j = remember(j, x.kind + '/' + x.id, x.item, fieldsOf(x.patch), x.item.updated); });
    told(job).forEach((x) => { j = remember(j, x.kind + '/' + x.id, { t: x.value }, ['t'], x.at); });
    return j;
  });
  onWay.push(job);
  try {
    await done;
    keys.forEach((k) => { failing.delete(k); group.delete(k); });
    if (!failing.size) tries = 0;
  } catch (e) {
    const code = (e && e.code) || 'unknown';
    takeBack(job);
    keys.forEach((k) => failing.set(k, { code, alone: keys.length === 1 && mayBeOne(code) }));
    if (keys.length > 1 && mayBeOne(code)) {
      const half = Math.ceil(keys.length / 2);
      groups += 2;
      keys.forEach((k, i) => group.set(k, i < half ? groups - 1 : groups));
      queueMicrotask(flush);
    } else if (!retry) { tries++; retry = setTimeout(queue, pauseAfter(tries)); }
  }
  onWay.splice(onWay.indexOf(job), 1);
  status();
}
// The database refused all of it. Firestore takes a refused change out of its memory, before or after it says so. So the
// lists may have lost it: put it back, and send it again later. What was changed here since then stays, also if that is
// on its way already: older text never goes over newer text.
function takeBack(job) {
  const after = onWay.slice(onWay.indexOf(job) + 1), laterOf = (list, x) => after.flatMap((j) => j[list].filter((y) => y.kind === x.kind && y.id === x.id));
  record((j) => {
    job.items.forEach((x) => { if (x.patch) j = forget(j, x.kind + '/' + x.id, openFields(x.patch, laterOf('items', x).map((l) => l.patch).filter(Boolean))); });
    told(job).forEach((x) => { if (!laterOf('values', x).length) j = forget(j, x.kind + '/' + x.id, ['t']); });
    return j;
  });
  const next = forEachOf(LISTS, (kind) => new Map(state[kind].map((x) => [x.id, x]))), values = forEachOf(MAPS, (kind) => state[kind]);
  job.items.forEach((x) => {
    const k = K[x.kind], base = k.base.get(x.id), cur = next[x.kind].get(x.id), later = laterOf('items', x);
    if (later.some((l) => l.remove || l.whole)) return; // deleted for good, or saved as a whole, since then
    if (x.remove) { if (!k.dirty.has(x.id)) { next[x.kind].delete(x.id); k.removed.add(x.id); } return; }
    if (x.odd) k.odd.set(x.id, x.odd);
    let item = cur || (later.at(-1) || x).item;
    if (!x.prior) k.base.delete(x.id);
    else if (base && x.patch) {
      const r = takenBack(base, item, x.prior, x.patch, later.map((l) => l.patch));
      k.base.set(x.id, base === x.item ? x.prior : r.base);
      item = ITEMS[x.kind].norm({ ...r.cur, updated: Math.max(item.updated, x.item.updated) });
    }
    if (x.prior) later.reduce((was, l) => { l.prior = was; return patched(was, l.patch); }, x.prior); // they were made without it, as it turns out
    if (k.removed.has(x.id)) return;
    next[x.kind].set(x.id, item);
    k.dirty.add(x.id);
  });
  job.values.forEach((x) => {
    const v = V[x.kind], { adds, same } = VALUES[x.kind], later = laterOf('values', x), put = (value) => { values[x.kind] = withValue(values[x.kind], x.id, value); };
    if (later.length && (!adds || x.remove || later.some((l) => l.remove || l.whole))) { later[0].prior = x.prior; return; } // the later one counts
    if (x.remove) { if (!v.dirty.has(x.id)) { put(null); v.removed.add(x.id); } return; }
    if (!adds) { v.base = withValue(v.base, x.id, x.prior); if (!v.dirty.has(x.id)) put(x.value); }
    else {
      const without = later.reduce((n, l) => { l.prior = n; return round2(n + l.add); }, x.prior);
      if (same(v.base[x.id], round2(without + x.add))) v.base = withValue(v.base, x.id, without);
      else if (!x.whole) put(Math.max(0, round2((values[x.kind][x.id] || 0) + x.add)));
      else if (!v.dirty.has(x.id)) put(x.value);
    }
    v.dirty.add(x.id);
  });
  let folders = state.folders;
  if (job.folders) {
    const { all, prior, stored } = job.folders, later = after.map((j) => j.folders).filter(Boolean);
    if (later.length) Object.assign(later[0], { prior, stored });
    if (later.every((l) => l.fresh)) { // a later list has everything of this one
      if (JSON.stringify(baseCats) === JSON.stringify(all)) { baseCats = prior; catsStored = stored; } // by content: an answer with the refused list makes a new one
      if (!dirtyCats) folders = prior && baseCats ? normCats(mergeFolders(prior, all, baseCats)) : all;
      dirtyCats = true;
    }
  }
  if (job.settings) {
    const open = Object.entries(job.settings).filter(([k]) => !dirtySettings.has(k) && !after.some((j) => j.settings && k in j.settings));
    savePrefs(Object.fromEntries(open)); applyTheme(); open.forEach(([k]) => dirtySettings.add(k));
  }
  set({ ...forEachOf(LISTS, (kind) => [...next[kind].values()]), ...values, folders });
}
export const pendingSave = () => [...Object.values(K), ...Object.values(V)].some((k) => k.dirty.size || k.removed.size) || dirtySettings.size > 0 || dirtyCats;

/* ---------- both devices changed the same field (merge.js) ---------- */
// The journal of this device, and which version it knew when it first changed an item without a connection. Both stay on
// the device and belong to one account.
const JOURNAL = 'tm2.journal';
let journal = {}, knew = {}, notesHere = [], tellClash = () => {};
function readJournal() { // from the device each time: another tab of the app writes it too
  try { const j = JSON.parse(localStorage.getItem(JOURNAL) || 'null'); if (j && state.user && j.uid === state.user.uid) { journal = j.items || {}; knew = j.knew || {}; } } catch { /* a broken journal is an empty one */ }
}
function record(make) {
  readJournal();
  const next = make(journal);
  if (next === journal) return;
  journal = tidy(next);
  storeJournal();
}
function storeJournal() {
  try { localStorage.setItem(JOURNAL, JSON.stringify({ uid: state.user && state.user.uid, items: journal, knew })); } catch { /* no space: only this window knows it */ }
}
export function openJournal(tell) { tellClash = tell; readJournal(); }
// What this device knew of an item before its first change without a connection: { seen: its version, was: { field: mark } }
function knownAt(kind, id, updated, prior, fields) {
  const key = kind + '/' + id;
  if (!knew[key]) knew[key] = { seen: updated, was: {} };
  loud(fields).forEach((f) => { if (knew[key].was[f] === undefined) knew[key].was[f] = mark(prior[f]); });
  return knew[key];
}
function dropKnown(kind, waiting) {
  const sent = Object.keys(knew).filter((key) => key.startsWith(kind + '/') && !waiting.has(key.slice(kind.length + 1)));
  if (!sent.length) return;
  readJournal();
  sent.forEach((key) => delete knew[key]);
  storeJournal();
}
export function receiveNotes(all) {
  const old = Date.now() - DAYS_KEPT * 864e5;
  notesHere = all.filter((n) => n.at > old).flatMap((n) => { try { return JSON.parse(n.items); } catch { return []; } }).filter((n) => n && n.f && (K[n.k] || (VALUES[n.k] && VALUES[n.k].told)));
  const stale = all.filter((n) => !(n.at > old)).map((n) => n.id);
  if (stale.length && backend && navigator.onLine) backend.dropNotes(stale).catch(() => {});
  compare();
}
let comparing = 0;
function compare() { // the lists arrive one after the other: look when they are all there
  if (!notesHere.length || comparing) return;
  comparing = setTimeout(() => {
    comparing = 0;
    if (seen.fromCache) return;
    const found = [];
    notesHere.forEach((n) => {
      const key = n.k + '/' + n.id, waits = V[n.k] ? V[n.k].dirty.has(n.id) : K[n.k].dirty.has(n.id) || K[n.k].waiting.has(n.id);
      if (!journal[key] || waits) return;
      const cur = V[n.k] ? { t: state[n.k][n.id] || null } : state[n.k].find((x) => x.id === n.id);
      const fields = clashes(journal[key], n, cur);
      if (!fields.length) return;
      const same = found.find((x) => x.kind === n.k && x.id === n.id);
      if (same) { same.fields.push(...fields.filter((f) => !same.fields.some((g) => g.field === f.field))); return; }
      found.push({ kind: n.k, id: n.id, at: Math.max(...fields.map((f) => journal[key][f.field][1])), fields, closedAt: journal[key].closedAt });
    });
    if (!found.length) return;
    record((j) => found.reduce((all, x) => forget(all, x.kind + '/' + x.id, x.fields.map((f) => f.field)), j));
    tellClash(found);
  }, 300);
}
export const saves = () => !!backend;
export const unsaved = () => !!(backend && (failing.size || pendingSave()));

/* ---------- backups (backup.js) ---------- */
function download(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const fromThisWindow = () => ({ categories: state.folders, ...forEachOf(LISTS, (kind) => state[kind]),
  ...Object.fromEntries(MAPS.map((kind) => [VALUES[kind].part, Object.entries(state[kind]).map(([id, v]) => ({ id, ...VALUES[kind].write(v, id) }))])) });
// fromHere: what this window shows, with the changes that the database has refused. A list that cannot be read is never
// left out without a question. → true when a file was saved
export async function exportBackup(fromHere = failing.size > 0) {
  for (;;) {
    const { data, missing } = backend && !fromHere ? await backend.readAll() : { data: fromThisWindow(), missing: [] };
    // Without a connection, a folder list that was never stored looks like an error. This window knows the right one.
    if (missing.includes('categories') && state.foldersKnown) { data.categories = state.folders; missing.splice(missing.indexOf('categories'), 1); }
    if (missing.length) {
      const names = namesOf(missing), some = !missing.includes('tasks'); // a backup without the tasks is no backup
      const next = await ask({ title: some ? 'The export is not complete' : 'The export did not work',
        text: `The app could not read your ${names}.\n${some ? 'Try again, or save a file without them.' : 'No file was saved. Try again in a moment.'}`,
        buttons: [...(some ? [{ label: 'Save without them', value: 'save' }] : []), { label: 'Try again', value: 'again', kind: 'primary' }] });
      if (next === 'again') continue;
      if (next !== 'save') return false;
    }
    const d = new Date();
    download(fileName(d), fileOf(data, d, loadPrefs()));
    return true;
  }
}

// The first time v2 is about to change an account, ask once for a backup. Resolves when it is OK to go on.
let asking = null;
export function beforeFirstChange() {
  if (!backend || !state.user) return Promise.resolve(true);
  const key = 'backupAsked.' + state.user.uid;
  if (loadPrefs()[key]) return Promise.resolve(true);
  if (asking) return asking;
  const dlg = document.getElementById('backupDlg');
  asking = new Promise((resolve) => {
    openWindow(dlg, { onLeave: () => finish(false) });
    dlg.querySelector('[data-backup]').focus();
    const finish = (ok) => { closeWindow(dlg); asking = null; if (ok) savePrefs({ [key]: true }); resolve(ok); };
    dlg.onclick = async (e) => {
      if (e.target.closest('[data-backup]')) {
        const b = e.target.closest('[data-backup]');
        b.disabled = true; b.textContent = 'Preparing…';
        if (await exportBackup().catch(() => false)) finish(true);
        else { b.disabled = false; b.textContent = 'Try again'; }
      } else if (e.target.closest('[data-skip]')) finish(true);
      else if (e.target.closest('[data-cancel]')) finish(false);
    };
  });
  return asking;
}
