// Saving. Changes apply to the in-memory store at once and are written to Firestore 250 ms later in one batch.
// Only the changed fields are sent (merge.js), so two devices can change one item. A change that is not sent yet goes on
// top of what arrives from the database.
// Before the first change on an account, v2 offers to download a backup in v1's export format.
import { state, set, loadPrefs, savePrefs } from './state.js?v=1.0.132';
import { norm, normEvent, normCats, newId, recordsOf, syncText } from './model.js?v=1.0.132';
import { normGoal, round2 } from './goals-model.js?v=1.0.132';
import { normReminder } from './reminders-model.js?v=1.0.132';
import { diff, sameItem, rebase, unsent, putBack, fieldsOf, oddKeys, mergeFolders, addedFolders, remember, tidy, noteFor, loud, mark, clashes, forget, canShow, DAYS_KEPT } from './merge.js?v=1.0.132';
import { ask, openWindow, closeWindow } from './ui.js?v=1.0.132';
import { choicesOf, fileName, fileOf, namesOf } from './backup.js?v=1.0.132';
import { parts, keysOf, mayBeOne, pauseAfter } from './jobs.js?v=1.0.132';
import { short } from './helpers.js?v=1.0.132';

let backend = null;              // { write, readAll } — Firestore, or null in demo mode
// The four kinds of items. base = the version that the database has, as far as this device knows: { id: item }.
// odd = { id: fields that the next patch must write too }. bare = ids of old records without a date of creation. waiting = ids with a change that the database does not have yet.
const list = (normalise) => ({ norm: normalise, dirty: new Set(), removed: new Set(), base: new Map(), odd: new Map(), bare: new Set(), waiting: new Set() });
const K = { tasks: list(norm), events: list(normEvent), goals: list(normGoal), reminders: list(normReminder) };
const KINDS = Object.keys(K);
const dirtyTimes = new Set();    // task ids whose time of day changed
const dirtyMonthDays = new Set(); // task ids whose day of the month changed (model.js meantDay)
const dirtyLogs = new Set();     // log keys changed locally
const goneLogs = new Set();      // log keys to delete for good (with their habit or quest)
let baseTimes = {}, baseDays = {}, timesKnown = false, daysKnown = false, baseLogs = {}; // { taskId: { start, minutes, updated } } and { key: amount } in the database
let dirtyCats = false, baseCats = null, catsStored = false; // folders changed locally; the list in the database, and is there one
const dirtySettings = new Set(); // synced settings changed locally
let timer = 0, waitingSince = 0;
const mine = new Map();          // the last version of an item that was made here: id → updated
const purged = new Set();        // removed for good here
const early = new Set();         // tasks added here before the account's own tasks have arrived
export const madeHere = (x) => mine.get(x.id) === x.updated;
export const purgedHere = (id) => purged.has(id);

export function useBackend(b) { backend = b; status(); }

/* ---------- what the app says about saving ---------- */
const SLOW = 8000; // "Saving…" or "Loading…" for longer than this is worth a sign on the phone
let flying = 0, seen = { fromCache: true, pending: false }, slowTimer = 0;
const failing = new Map();       // what the database has refused, and why: key of jobs.js → { code, alone: it was refused on its own }
const lost = new Set();          // lists that cannot be read at the moment (watch.js)
const whyRefused = () => ([...failing.values()][0] || { code: '' }).code;
// The names of the refused changes, once it is clear which ones they are: “Essay”, your folders …
const refusedNames = () => [...failing].filter(([, f]) => f.alone && f.code === whyRefused()).map(([key]) => {
  if (key[0] === '*') return key === '*note' ? '' : 'your ' + key.slice(1);
  const x = ['tasks', 'events', 'goals'].map((kind) => state[kind].find((i) => i.id === key && i.title)).find(Boolean);
  return x ? `“${short(x.title)}”` : 'a deleted item';
}).filter(Boolean);
function status() {
  if (!backend) return;
  const refused = whyRefused(), refusedOf = refusedNames(), broken = lost.has('tasks');
  const sync = syncText({ online: navigator.onLine, loaded: state.loaded, fromCache: seen.fromCache, busy: flying > 0 || pendingSave() || seen.pending, refused, broken, lost: lost.size > 0 });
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
  mergeTasks(list, info);
  status();
}
// A list cannot be read, or can be read again. What this window knows of it stays.
export function receiveLost(name, is) {
  if (is) lost.add(name); else lost.delete(name);
  set({ lost: [...lost] });
  status();
}
function mergeTasks(all, info = {}) { receive('tasks', all, info); }
// info.odd: see `odd` above. info.parts: { id: record that may be only a patch }. info.pendingIds: ids with an own change on its way
function receive(kind, all, { odd = new Map(), parts = {}, pendingIds = new Set() } = {}) {
  const k = K[kind], local = new Map(state[kind].map((x) => [x.id, x])), base = new Map(), out = [], got = new Set();
  // Deleted for good on another device while it was changed here: the change wins, and the item is saved again as a whole.
  Object.entries(parts).forEach(([id, raw]) => {
    const known = local.get(id) || k.base.get(id);
    if (known && !k.bare.has(id)) {
      if (k.removed.has(id)) return;
      out.push(k.norm({ ...known, ...raw, id })); got.add(id); k.dirty.add(id);
      queue();
    } else if (canShow(kind, raw)) { // a very old record
      const x = k.norm({ ...raw, id });
      all = [...all, x]; k.bare.add(id); odd.set(id, oddKeys(raw, x));
    }
  });
  all.forEach((x) => {
    base.set(x.id, x);
    if (k.removed.has(x.id)) return;
    got.add(x.id);
    const mineNow = k.dirty.has(x.id) && local.get(x.id), was = k.base.get(x.id);
    out.push(!mineNow ? x : was ? k.norm(rebase(kind, was, mineNow, x)) : mineNow);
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
export const receiveEvents = (all, info) => receive('events', all, info);
export const receiveGoals = (all, info) => receive('goals', all, info);
export const receiveReminders = (all, info) => receive('reminders', all, info);
export function receiveLogs(map) {
  const out = {};
  Object.entries(map).forEach(([k, n]) => { if (n > 0 && !goneLogs.has(k)) out[k] = n; });
  dirtyLogs.forEach((k) => { const n = Math.max(0, round2((map[k] || 0) + (state.logs[k] || 0) - (baseLogs[k] || 0))); if (n) out[k] = n; else delete out[k]; });
  baseLogs = map;
  set({ logs: out });
}
const plainTime = (v) => (v ? { start: v.start, minutes: v.minutes } : null);
export function receiveTimes(map, pendingIds = new Set()) {
  baseTimes = map; timesKnown = true;
  dropKnown('times', pendingIds);
  const out = Object.fromEntries(Object.entries(map).map(([id, v]) => [id, plainTime(v)]));
  dirtyTimes.forEach((id) => { if (state.times[id]) out[id] = state.times[id]; else delete out[id]; });
  set({ times: out });
  compare();
}

export function receiveMonthDays(map) {
  baseDays = map; daysKnown = true;
  const out = { ...map };
  dirtyMonthDays.forEach((id) => { if (state.monthDays[id]) out[id] = state.monthDays[id]; else delete out[id]; });
  set({ monthDays: out });
}

// Apply new versions of tasks (and times) locally and queue them for saving.
export function apply({ tasks = [], times = {}, monthDays = {}, events = [], goals = [], logs = {}, reminders = [] } = {}) {
  if (reminders.length) {
    const byId = new Map(state.reminders.map((r) => [r.id, r]));
    reminders.forEach((r) => { const n = normReminder(r); byId.set(n.id, n); K.reminders.dirty.add(n.id); K.reminders.removed.delete(n.id); });
    state.reminders = [...byId.values()];
  }
  if (goals.length) {
    const byId = new Map(state.goals.map((g) => [g.id, g]));
    goals.forEach((g) => { const n = normGoal(g); byId.set(n.id, n); mine.set(n.id, n.updated); purged.delete(n.id); K.goals.dirty.add(n.id); K.goals.removed.delete(n.id); });
    state.goals = [...byId.values()];
  }
  const lkeys = Object.keys(logs);
  if (lkeys.length) {
    const next = { ...state.logs };
    lkeys.forEach((k) => { if (+logs[k] > 0) next[k] = +logs[k]; else delete next[k]; dirtyLogs.add(k); goneLogs.delete(k); });
    state.logs = next;
  }
  if (events.length) {
    const byId = new Map(state.events.map((e) => [e.id, e]));
    events.forEach((e) => { const n = normEvent(e); byId.set(n.id, n); mine.set(n.id, n.updated); purged.delete(n.id); K.events.dirty.add(n.id); K.events.removed.delete(n.id); });
    state.events = [...byId.values()];
  }
  if (tasks.length) {
    const byId = new Map(state.tasks.map((t) => [t.id, t]));
    tasks.forEach((t) => { const n = norm(t); byId.set(n.id, n); mine.set(n.id, n.updated); purged.delete(n.id); if (!state.loaded) early.add(n.id); K.tasks.dirty.add(n.id); K.tasks.removed.delete(n.id); });
    state.tasks = [...byId.values()];
  }
  const tkeys = Object.keys(times);
  if (tkeys.length) {
    const next = { ...state.times };
    tkeys.forEach((id) => { if (times[id]) next[id] = times[id]; else delete next[id]; dirtyTimes.add(id); });
    state.times = next;
  }
  const mkeys = Object.keys(monthDays);
  if (mkeys.length) {
    const next = { ...state.monthDays };
    mkeys.forEach((id) => { if (monthDays[id]) next[id] = monthDays[id]; else delete next[id]; dirtyMonthDays.add(id); });
    state.monthDays = next;
  }
  set({ tasks: state.tasks, times: state.times, monthDays: state.monthDays, events: state.events, goals: state.goals, logs: state.logs, reminders: state.reminders });
  queue();
}
// The records of items that are removed for good go too: time, amounts, reminder, quest details. → the new store lists
function dropRecords(kind, ids) {
  const r = recordsOf(kind, ids, state), times = { ...state.times }, logs = { ...state.logs }, monthDays = { ...state.monthDays };
  r.monthDays.forEach((id) => { delete monthDays[id]; dirtyMonthDays.add(id); });
  r.times.forEach((id) => { delete times[id]; dirtyTimes.add(id); });
  r.logs.forEach((k) => { delete logs[k]; dirtyLogs.delete(k); goneLogs.add(k); });
  r.reminders.forEach((id) => { K.reminders.dirty.delete(id); K.reminders.removed.add(id); });
  r.goals.forEach((id) => { K.goals.dirty.delete(id); K.goals.removed.add(id); });
  return { times, logs, monthDays, reminders: state.reminders.filter((x) => !r.reminders.includes(x.id)), goals: state.goals.filter((g) => !r.goals.includes(g.id)) };
}
// Remove tasks completely (undo of adding, Trash → Delete forever).
export function purge(ids) {
  ids.forEach((id) => { K.tasks.dirty.delete(id); K.tasks.removed.add(id); purged.add(id); });
  set({ tasks: state.tasks.filter((t) => !ids.includes(t.id)), ...dropRecords('task', ids) });
  queue();
}

export function purgeEvents(ids) {
  ids.forEach((id) => { K.events.dirty.delete(id); K.events.removed.add(id); purged.add(id); });
  set({ events: state.events.filter((e) => !ids.includes(e.id)), ...dropRecords('event', ids) });
  queue();
}

// Habits, with their daily amounts and reminder.
export function purgeGoals(ids) {
  ids.forEach((id) => { K.goals.dirty.delete(id); K.goals.removed.add(id); purged.add(id); });
  set({ ...dropRecords('habit', ids), goals: state.goals.filter((g) => !ids.includes(g.id)) });
  queue();
}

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
  const job = { items: [], times: [], logs: [], monthDays: [], folders: null, settings: null, note: null }, now = Date.now(), notes = [];
  KINDS.forEach((kind) => {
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
  dirtyTimes.forEach((id) => {
    const value = state.times[id] || null, prior = baseTimes[id] || null, sent = job.items.find((x) => x.kind === 'tasks' && x.id === id);
    const t = sent ? sent.prior : K.tasks.base.get(id); // no version before this one: a new task, which no other device knows
    if (timesKnown && JSON.stringify(value && plainTime(value)) === JSON.stringify(plainTime(prior))) return; // not changed, or changed back: another device may have set it meanwhile
    job.times.push({ id, value, prior, at: now });
    if (offline() && t) notes.push(noteFor('times', id, { t: value }, ['t'], now, knownAt('times', id, Math.max(prior ? prior.updated : 0, knew['tasks/' + id] ? knew['tasks/' + id].seen : t.updated), { t: plainTime(prior) }, ['t'])));
    if (value) baseTimes = { ...baseTimes, [id]: { ...value, updated: now } }; else { const { [id]: _, ...rest } = baseTimes; baseTimes = rest; }
  });
  dirtyLogs.forEach((k) => {
    const prior = baseLogs[k] || 0, amount = state.logs[k] || 0;
    if (amount === prior) return;
    job.logs.push({ key: k, prior, amount, whole: prior < 0 }); // an impossible amount: write the right one
    baseLogs = { ...baseLogs, [k]: amount };
  });
  goneLogs.forEach((k) => { job.logs.push({ key: k, prior: baseLogs[k] || 0, remove: true }); const { [k]: _, ...rest } = baseLogs; baseLogs = rest; });
  dirtyMonthDays.forEach((id) => {
    const v = state.monthDays[id] || null, was = baseDays[id] || null;
    if (daysKnown && (v && was ? v.day === was.day && v.at === was.at : v === was)) return;
    job.monthDays.push([id, v, was]);
    if (v) baseDays = { ...baseDays, [id]: v }; else { const { [id]: _, ...rest } = baseDays; baseDays = rest; }
  });
  if (dirtyCats) {
    const all = state.folders.map((f) => ({ ...f })), fresh = catsStored && baseCats ? addedFolders(baseCats, all) : null;
    job.folders = { all, fresh, prior: baseCats, stored: catsStored };
    baseCats = all; catsStored = true;
  }
  if (dirtySettings.size) { const prefs = loadPrefs(); job.settings = Object.fromEntries([...dirtySettings].filter((k) => SYNCED.includes(k) && prefs[k]).map((k) => [k, prefs[k]])); }
  dirtyTimes.clear(); dirtyLogs.clear(); goneLogs.clear(); dirtyMonthDays.clear(); dirtyCats = false; dirtySettings.clear();
  const told = notes.filter(Boolean);
  if (told.length) job.note = { id: newId(), at: now, items: JSON.stringify(told) };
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
async function send(job) {
  const keys = keysOf(job);
  // Firestore applies the write to the offline cache at once; the promise waits for the server.
  const done = backend.write(job);
  record((j) => {
    job.items.forEach((x) => { if (x.patch) j = remember(j, x.kind + '/' + x.id, x.item, fieldsOf(x.patch), x.item.updated); });
    job.times.forEach((x) => { j = remember(j, 'times/' + x.id, { t: x.value }, ['t'], x.at); });
    return j;
  });
  flying++;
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
  flying--;
  status();
}
// The database refused all of it. Firestore takes a refused change out of its memory, before or after it says so. So the
// lists may have lost it: put it back, except what has been changed here since then, and send it again later.
function takeBack(job) {
  record((j) => {
    job.items.forEach((x) => { if (x.patch) j = forget(j, x.kind + '/' + x.id, fieldsOf(x.patch)); });
    job.times.forEach((x) => { j = forget(j, 'times/' + x.id, ['t']); });
    return j;
  });
  const next = Object.fromEntries(KINDS.map((kind) => [kind, new Map(state[kind].map((x) => [x.id, x]))]));
  job.items.forEach((x) => {
    const k = K[x.kind], cur = next[x.kind].get(x.id), base = k.base.get(x.id);
    if (x.remove) { if (!k.dirty.has(x.id)) { next[x.kind].delete(x.id); k.removed.add(x.id); } return; }
    if (!x.prior) k.base.delete(x.id);
    else if (base === x.item) k.base.set(x.id, x.prior);
    else if (base) k.base.set(x.id, unsent(base, x.prior, x.item, x.patch));
    if (x.odd) k.odd.set(x.id, x.odd);
    if (k.removed.has(x.id)) return;
    const b = k.base.get(x.id);
    next[x.kind].set(x.id, !cur ? x.item : b && x.patch ? k.norm({ ...putBack(cur, b, x.item, x.patch), updated: Math.max(cur.updated, x.item.updated) }) : cur);
    k.dirty.add(x.id);
  });
  const times = { ...state.times }, logs = { ...state.logs }, monthDays = { ...state.monthDays };
  const back = (all, key, v) => { if (v) all[key] = v; else delete all[key]; };
  job.times.forEach((x) => { back(baseTimes = { ...baseTimes }, x.id, x.prior); if (!dirtyTimes.has(x.id)) back(times, x.id, x.value); dirtyTimes.add(x.id); });
  job.logs.forEach((x) => {
    if (x.remove) { if (!dirtyLogs.has(x.key)) { delete logs[x.key]; goneLogs.add(x.key); } return; }
    if ((baseLogs[x.key] || 0) === x.amount) baseLogs = { ...baseLogs, [x.key]: x.prior };
    if (!dirtyLogs.has(x.key) && (logs[x.key] || 0) === (baseLogs[x.key] || 0)) back(logs, x.key, round2((baseLogs[x.key] || 0) + x.amount - x.prior));
    dirtyLogs.add(x.key);
  });
  job.monthDays.forEach(([id, v, was]) => { back(baseDays = { ...baseDays }, id, was); if (!dirtyMonthDays.has(id)) back(monthDays, id, v); dirtyMonthDays.add(id); });
  let folders = state.folders;
  if (job.folders) {
    const { all, prior, stored } = job.folders;
    if (baseCats === all) { baseCats = prior; catsStored = stored; }
    if (!dirtyCats) folders = prior && baseCats ? normCats(mergeFolders(prior, all, baseCats)) : all;
    dirtyCats = true;
  }
  if (job.settings) { const p = Object.fromEntries(Object.entries(job.settings).filter(([k]) => !dirtySettings.has(k))); savePrefs(p); applyTheme(); Object.keys(job.settings).forEach((k) => dirtySettings.add(k)); }
  set({ ...Object.fromEntries(KINDS.map((kind) => [kind, [...next[kind].values()]])), times, logs, monthDays, folders });
}
export const pendingSave = () => KINDS.some((k) => K[k].dirty.size || K[k].removed.size) || dirtyTimes.size + dirtyMonthDays.size + dirtyLogs.size + goneLogs.size + dirtySettings.size > 0 || dirtyCats;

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
  notesHere = all.filter((n) => n.at > old).flatMap((n) => { try { return JSON.parse(n.items); } catch { return []; } }).filter((n) => n && n.f && (K[n.k] || n.k === 'times'));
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
      const key = n.k + '/' + n.id, waits = n.k === 'times' ? dirtyTimes.has(n.id) : K[n.k].dirty.has(n.id) || K[n.k].waiting.has(n.id);
      if (!journal[key] || waits) return;
      const cur = n.k === 'times' ? { t: state.times[n.id] || null } : state[n.k].find((x) => x.id === n.id);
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
const fromThisWindow = () => ({ tasks: state.tasks, categories: state.folders, events: state.events, goals: state.goals, reminders: state.reminders,
  times: Object.entries(state.times).map(([id, v]) => ({ id, start: v.start, minutes: v.minutes })),
  monthDays: Object.entries(state.monthDays).map(([id, v]) => ({ id, ...v })),
  goallog: Object.entries(state.logs).map(([id, amount]) => ({ id, goal: id.slice(0, id.lastIndexOf('_')), date: id.slice(id.lastIndexOf('_') + 1), amount })) });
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
