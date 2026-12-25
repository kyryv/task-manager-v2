// Saving. Changes apply to the in-memory store at once and are written to Firestore 250 ms later in one batch
// (like v1). Incoming snapshots never overwrite a change that has not been saved yet ("your own edits win").
// Before the first change on an account, v2 offers to download a backup in v1's export format.
import { state, set, loadPrefs, savePrefs } from './state.js?v=1.0.109';
import { norm, normEvent, normCats, recordsOf, ymd, syncText } from './model.js?v=1.0.109';
import { normGoal } from './goals-model.js?v=1.0.109';
import { normReminder } from './reminders-model.js?v=1.0.109';
import { openWindow, closeWindow } from './ui.js?v=1.0.109';

let backend = null;              // { write, readAll } — Firestore, or null in demo mode
const dirty = new Set();         // task ids changed locally, not yet saved
const removed = new Set();       // task ids to delete for good (not used for normal deletes, which are restorable)
const dirtyTimes = new Set();    // task ids whose time of day changed
const dirtyMonthDays = new Set(); // task ids whose day of the month changed (model.js meantDay)
const dirtyEvents = new Set();   // event ids changed locally
let dirtyCats = false;           // folders changed locally
const removedEvents = new Set(); // event ids to delete for good (Trash → Delete forever)
let dirtySettings = false;       // synced settings changed locally
const dirtyGoals = new Set();    // goal ids changed locally
const removedGoals = new Set();  // habit ids to delete for good (Trash → Delete forever)
const dirtyLogs = new Set();     // log keys changed locally
const dirtyRems = new Set();     // reminder ids changed locally
const removedRems = new Set();   // reminder ids to delete for good (with their item)
let timer = 0, saving = false;
const mine = new Map();          // the last version of an item that was made here: id → updated
const purged = new Set();        // removed for good here
const early = new Set();         // tasks added here before the account's own tasks have arrived
export const madeHere = (x) => mine.get(x.id) === x.updated;
export const purgedHere = (id) => purged.has(id);

export function useBackend(b) { backend = b; status(); }

/* ---------- what the app says about saving ---------- */
const SLOW = 8000; // "Saving…" or "Loading…" for longer than this is worth a sign on the phone
let flying = 0, seen = { fromCache: true, pending: false }, broken = false, refused = '', slowTimer = 0;
function status() {
  if (!backend) return;
  const sync = syncText({ online: navigator.onLine, loaded: state.loaded, fromCache: seen.fromCache, busy: flying > 0 || pendingSave() || seen.pending, refused, broken });
  if (sync === state.sync && refused === state.refused && slowTimer) return;
  if (sync !== state.sync || !slowTimer) {
    clearTimeout(slowTimer);
    slowTimer = setTimeout(() => { if (/^(Saving|Loading)/.test(state.sync)) set({ syncSlow: true }); }, SLOW);
  }
  set({ sync, refused, ...(sync !== state.sync && { syncSlow: false }) });
}
addEventListener('online', status);
addEventListener('offline', status);

// Merge a server snapshot: keep local versions of anything not yet saved.
// list = null: the database does not answer any more. An empty list from this device's own memory is not an answer yet.
export function receiveTasks(list, info = {}) {
  if (!list) { broken = true; status(); return; }
  broken = false;
  seen = { fromCache: !!info.fromCache, pending: !!info.pending };
  if (!state.loaded && (!info.fromCache || list.some((t) => !early.has(t.id)))) set({ loaded: true });
  mergeTasks(list);
  status();
}
function mergeTasks(list) {
  if (!dirty.size && !removed.size) { set({ tasks: list }); return; }
  const local = new Map(state.tasks.map((t) => [t.id, t]));
  const out = list.filter((t) => !removed.has(t.id)).map((t) => (dirty.has(t.id) && local.has(t.id) ? local.get(t.id) : t));
  dirty.forEach((id) => { if (!out.some((t) => t.id === id) && local.has(id)) out.push(local.get(id)); });
  set({ tasks: out });
}
// `known`: the list is the account's own. false = nothing stored here and no answer yet, so the list is only a stand-in.
export function receiveFolders(list, known = true) {
  if (dirtyCats || (!known && state.foldersKnown)) return;
  set({ folders: list, foldersKnown: known });
}

/* ---------- settings that follow the account (meta/v2prefs); the rest stay on the device ---------- */
export const SYNCED = ['theme', 'folderDisplay', 'checkin', 'deadlineReminder', 'remindersSince', 'holidays', 'letterKeys'];
// 1.0.76: the TASK-OS theme is gone; everyone (including people who had picked it) gets the teal look.
export const applyTheme = () => { delete document.documentElement.dataset.theme; };
export function setSetting(key, value) {
  savePrefs({ [key]: value });
  applyTheme();
  dirtySettings = true;
  set({});
  queue();
}
export function receiveSettings(obj) {
  if (dirtySettings || !obj) return;
  const p = {};
  SYNCED.forEach((k) => { if (typeof obj[k] === 'string') p[k] = obj[k]; });
  savePrefs(p); applyTheme(); set({});
}
// Replace the folder list (v1's categories document; v2 adds parent + icon, which v1 keeps).
export function setFolders(list) { dirtyCats = true; set({ folders: normCats(list) }); queue(); }
export function receiveEvents(list) {
  if (!dirtyEvents.size && !removedEvents.size) { set({ events: list }); return; }
  const local = new Map(state.events.map((e) => [e.id, e]));
  const out = list.filter((e) => !removedEvents.has(e.id)).map((e) => (dirtyEvents.has(e.id) && local.has(e.id) ? local.get(e.id) : e));
  dirtyEvents.forEach((id) => { if (!out.some((e) => e.id === id) && local.has(id)) out.push(local.get(id)); });
  set({ events: out });
}
export function receiveGoals(list) {
  if (removedGoals.size) list = list.filter((g) => !removedGoals.has(g.id));
  if (!dirtyGoals.size) { set({ goals: list }); return; }
  const local = new Map(state.goals.map((g) => [g.id, g]));
  const out = list.map((g) => (dirtyGoals.has(g.id) && local.has(g.id) ? local.get(g.id) : g));
  dirtyGoals.forEach((id) => { if (!out.some((g) => g.id === id) && local.has(id)) out.push(local.get(id)); });
  set({ goals: out });
}
export function receiveReminders(list) {
  if (removedRems.size) list = list.filter((r) => !removedRems.has(r.id));
  if (!dirtyRems.size) { set({ reminders: list }); return; }
  const local = new Map(state.reminders.map((r) => [r.id, r]));
  const out = list.map((r) => (dirtyRems.has(r.id) && local.has(r.id) ? local.get(r.id) : r));
  dirtyRems.forEach((id) => { if (!out.some((r) => r.id === id) && local.has(id)) out.push(local.get(id)); });
  set({ reminders: out });
}
export function receiveLogs(map) {
  if (!dirtyLogs.size) { set({ logs: map }); return; }
  const out = { ...map };
  dirtyLogs.forEach((k) => { if (state.logs[k]) out[k] = state.logs[k]; else delete out[k]; });
  set({ logs: out });
}
export function receiveTimes(map) {
  if (!dirtyTimes.size) { set({ times: map }); return; }
  const out = { ...map };
  dirtyTimes.forEach((id) => { if (state.times[id]) out[id] = state.times[id]; else delete out[id]; });
  set({ times: out });
}

export function receiveMonthDays(map) {
  const out = { ...map };
  dirtyMonthDays.forEach((id) => { if (state.monthDays[id]) out[id] = state.monthDays[id]; else delete out[id]; });
  set({ monthDays: out });
}

// Apply new versions of tasks (and times) locally and queue them for saving.
export function apply({ tasks = [], times = {}, monthDays = {}, events = [], goals = [], logs = {}, reminders = [] } = {}) {
  if (reminders.length) {
    const byId = new Map(state.reminders.map((r) => [r.id, r]));
    reminders.forEach((r) => { const n = normReminder(r); byId.set(n.id, n); dirtyRems.add(n.id); removedRems.delete(n.id); });
    state.reminders = [...byId.values()];
  }
  if (goals.length) {
    const byId = new Map(state.goals.map((g) => [g.id, g]));
    goals.forEach((g) => { const n = normGoal(g); byId.set(n.id, n); mine.set(n.id, n.updated); purged.delete(n.id); dirtyGoals.add(n.id); removedGoals.delete(n.id); });
    state.goals = [...byId.values()];
  }
  const lkeys = Object.keys(logs);
  if (lkeys.length) {
    const next = { ...state.logs };
    lkeys.forEach((k) => { if (+logs[k] > 0) next[k] = +logs[k]; else delete next[k]; dirtyLogs.add(k); });
    state.logs = next;
  }
  if (events.length) {
    const byId = new Map(state.events.map((e) => [e.id, e]));
    events.forEach((e) => { const n = normEvent(e); byId.set(n.id, n); mine.set(n.id, n.updated); purged.delete(n.id); dirtyEvents.add(n.id); });
    state.events = [...byId.values()];
  }
  if (tasks.length) {
    const byId = new Map(state.tasks.map((t) => [t.id, t]));
    tasks.forEach((t) => { const n = norm(t); byId.set(n.id, n); mine.set(n.id, n.updated); purged.delete(n.id); if (!state.loaded) early.add(n.id); dirty.add(n.id); removed.delete(n.id); });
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
  r.logs.forEach((k) => { delete logs[k]; dirtyLogs.add(k); });
  r.reminders.forEach((id) => { dirtyRems.delete(id); removedRems.add(id); });
  r.goals.forEach((id) => { dirtyGoals.delete(id); removedGoals.add(id); });
  return { times, logs, monthDays, reminders: state.reminders.filter((x) => !r.reminders.includes(x.id)), goals: state.goals.filter((g) => !r.goals.includes(g.id)) };
}
// Remove tasks completely (undo of adding, Trash → Delete forever).
export function purge(ids) {
  ids.forEach((id) => { dirty.delete(id); removed.add(id); purged.add(id); });
  set({ tasks: state.tasks.filter((t) => !ids.includes(t.id)), ...dropRecords('task', ids) });
  queue();
}

export function purgeEvents(ids) {
  ids.forEach((id) => { dirtyEvents.delete(id); removedEvents.add(id); purged.add(id); });
  set({ events: state.events.filter((e) => !ids.includes(e.id)), ...dropRecords('event', ids) });
  queue();
}

// Habits, with their daily amounts and reminder.
export function purgeGoals(ids) {
  ids.forEach((id) => { dirtyGoals.delete(id); removedGoals.add(id); purged.add(id); });
  set({ ...dropRecords('habit', ids), goals: state.goals.filter((g) => !ids.includes(g.id)) });
  queue();
}

function queue() {
  if (!backend) return; // demo: memory only
  clearTimeout(timer);
  timer = setTimeout(flush, 250);
  status();
}
async function flush() {
  if (saving) { queue(); return; }
  const ids = [...dirty], rem = [...removed], tids = [...dirtyTimes], eids = [...dirtyEvents], erem = [...removedEvents], gids = [...dirtyGoals], lks = [...dirtyLogs], rids = [...dirtyRems], grem = [...removedGoals], rrem = [...removedRems], mids = [...dirtyMonthDays];
  const cats = dirtyCats ? state.folders.map((f) => ({ ...f })) : null;
  const prefs = loadPrefs();
  const settings = dirtySettings ? Object.fromEntries(SYNCED.filter((k) => prefs[k]).map((k) => [k, prefs[k]])) : null;
  if (!ids.length && !rem.length && !tids.length && !eids.length && !erem.length && !gids.length && !grem.length && !lks.length && !rids.length && !rrem.length && !mids.length && !cats && !settings) return;
  dirty.clear(); removed.clear(); dirtyTimes.clear(); dirtyEvents.clear(); removedEvents.clear(); dirtyGoals.clear(); removedGoals.clear(); dirtyLogs.clear(); dirtyRems.clear(); removedRems.clear(); dirtyMonthDays.clear(); dirtyCats = false; dirtySettings = false;
  const events = eids.map((id) => state.events.find((e) => e.id === id)).filter(Boolean);
  const byId = new Map(state.tasks.map((t) => [t.id, t]));
  const tasks = ids.map((id) => byId.get(id)).filter(Boolean);
  const times = tids.filter((id) => state.times[id]).map((id) => [id, state.times[id]]);
  const removedTimes = tids.filter((id) => !state.times[id]);
  saving = true;
  const goals = gids.map((id) => state.goals.find((g) => g.id === id)).filter(Boolean), reminders = rids.map((id) => state.reminders.find((r) => r.id === id)).filter(Boolean);
  const logs = lks.map((k) => [k, state.logs[k] || 0]), monthDays = mids.map((id) => [id, state.monthDays[id] || null]);
  // Firestore applies the write to the offline cache at once; the promise waits for the server.
  const done = backend.write({ tasks, removed: rem, times, removedTimes, monthDays, events, removedEvents: erem, removedGoals: grem, removedReminders: rrem, categories: cats, settings, goals, logs, reminders });
  saving = false; flying++;
  status();
  try {
    await done;
    flying--;
    if (!flying) refused = '';
  } catch (e) {
    flying--;
    refused = (e && e.code) || 'unknown';
    // Firestore takes a refused change out of its memory, so the lists may have lost it: put it back first.
    putBack({ tasks, events, goals, reminders, times: tids.map((id) => [id, times.find(([k]) => k === id)?.[1]]), logs, monthDays, rem, erem, grem, rrem, cats, settings });
    ids.forEach((id) => dirty.add(id)); rem.forEach((id) => removed.add(id)); rrem.forEach((id) => removedRems.add(id)); tids.forEach((id) => dirtyTimes.add(id)); mids.forEach((id) => dirtyMonthDays.add(id)); eids.forEach((id) => dirtyEvents.add(id)); erem.forEach((id) => removedEvents.add(id)); gids.forEach((id) => dirtyGoals.add(id)); grem.forEach((id) => removedGoals.add(id)); lks.forEach((k) => dirtyLogs.add(k)); rids.forEach((id) => dirtyRems.add(id)); if (cats) dirtyCats = true; if (settings) dirtySettings = true;
    clearTimeout(retry);
    retry = setTimeout(queue, 5000);
  }
  status();
}
let retry = 0;
// What was sent and refused, except what has been changed here since then.
function putBack(sent) {
  const list = (all, items, gone, changed, goneNow) => {
    const byId = new Map(all.map((x) => [x.id, x]));
    items.forEach((x) => { if (!changed.has(x.id) && !goneNow.has(x.id)) byId.set(x.id, x); });
    gone.forEach((id) => { if (!changed.has(id)) byId.delete(id); });
    return [...byId.values()];
  };
  const map = (all, pairs, changed) => {
    const out = { ...all };
    pairs.forEach(([k, v]) => { if (changed.has(k)) return; if (v) out[k] = v; else delete out[k]; });
    return out;
  };
  set({
    tasks: list(state.tasks, sent.tasks, sent.rem, dirty, removed), events: list(state.events, sent.events, sent.erem, dirtyEvents, removedEvents),
    goals: list(state.goals, sent.goals, sent.grem, dirtyGoals, removedGoals), reminders: list(state.reminders, sent.reminders, sent.rrem, dirtyRems, removedRems),
    times: map(state.times, sent.times, dirtyTimes), logs: map(state.logs, sent.logs, dirtyLogs), monthDays: map(state.monthDays, sent.monthDays, dirtyMonthDays),
    ...(sent.cats && !dirtyCats && { folders: normCats(sent.cats) }),
  });
  if (sent.settings && !dirtySettings) { savePrefs(sent.settings); applyTheme(); }
}
export const pendingSave = () => dirty.size + removed.size + dirtyTimes.size + dirtyMonthDays.size + dirtyEvents.size + removedEvents.size + dirtyGoals.size + removedGoals.size + dirtyLogs.size + dirtyRems.size + removedRems.size > 0 || dirtyCats || dirtySettings || saving;
export const unsaved = () => !!(backend && (refused || pendingSave()));
addEventListener('beforeunload', (e) => { if (unsaved()) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- backups (v1's export format, which v1 can import) ---------- */
function download(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
// fromHere: what this window shows, with the changes that the database has refused.
export async function exportBackup(fromHere = !!refused) {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const data = backend && !fromHere ? await backend.readAll() : { tasks: state.tasks, categories: state.folders, events: state.events, goals: state.goals, reminders: state.reminders,
    times: Object.entries(state.times).map(([id, v]) => ({ id, start: v.start, minutes: v.minutes })),
    monthDays: Object.entries(state.monthDays).map(([id, v]) => ({ id, ...v })),
    goallog: Object.entries(state.logs).map(([id, amount]) => ({ id, goal: id.slice(0, id.lastIndexOf('_')), date: id.slice(id.lastIndexOf('_') + 1), amount })) };
  download(`tasks-${ymd(d)}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.json`,
    { app: 'task-manager', version: 2, exported: d.toISOString(), categories: data.categories || [], tasks: data.tasks, events: data.events || [], goals: data.goals || [], goallog: data.goallog || [], reminders: data.reminders || [], times: data.times || [], monthDays: data.monthDays || [] });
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
        try { await exportBackup(); finish(true); } catch { b.disabled = false; b.textContent = 'Try again'; }
      } else if (e.target.closest('[data-skip]')) finish(true);
      else if (e.target.closest('[data-cancel]')) finish(false);
    };
  });
  return asking;
}
