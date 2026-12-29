// One in-memory store for the whole app (design rule: one data source for every panel).
// Panels subscribe and re-render; nothing else holds its own copy of the data.
import { todayStr } from './model.js?v=1.0.129';

const listeners = new Set();
export const state = {
  user: null,            // { uid, email, name }
  demo: false,
  tasks: [],             // normalised v1 tasks
  folders: [],           // normalised categories (with parent + icon)
  foldersKnown: true,    // false until the account's own folder list has arrived (app.js)
  loaded: true,          // false until the account's own tasks have arrived (app.js, sync.js)
  sync: 'Loading…',
  syncSlow: false,       // saving or loading takes long
  refused: '',           // the database refused the last change: its code
  lost: [],              // lists that cannot be read at the moment (names of backup.js)
  today: todayStr(),
  selected: todayStr(),  // the date Day and Calendar share
  month: null,           // { y, m } shown in Calendar
  folderFilter: '',      // '' = all folders
  openFolder: '',        // Folders panel window: '' | folder id | 'inbox' | 'done' | 'trash' | 'settings'
  events: [],            // v2 events (online, offline, birthday)
  times: {},             // time of day per task id { start: 'HH:MM', minutes } (v2 only)
  monthDays: {},         // monthly tasks for day 29-31 in a shorter month { taskId: { day, at } } (v2 only, see model.js meantDay)
  showDone: false,       // Day: done items collapsed behind "+N done"
  showUndated: false,    // Day, on a day without tasks: the tasks without a day
  editing: '',           // task id open in the editor
  goals: [],             // v2 quests' details and habits (users/{uid}/goals)
  logs: {},              // daily amounts { 'goalId_YYYY-MM-DD': amount } (users/{uid}/goallog)
  questTab: 'focus',     // Quests view: 'focus' | 'all' | 'trophies'
  reminders: [],         // v2 reminders (users/{uid}/reminders), read state included
  now: Date.now(),       // the clock reminders are checked against (ticks every 20 s)
};

let queued = false;
export function set(patch) {
  Object.assign(state, patch);
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; listeners.forEach((fn) => fn(state)); });
}
export function subscribe(fn) { listeners.add(fn); fn(state); return () => listeners.delete(fn); }

// Device-only preferences (panel sizes, tour). Synced settings arrive with Settings in Phase 4.
const PREFS = 'tm2.prefs';
export function loadPrefs() { try { return JSON.parse(localStorage.getItem(PREFS) || '{}') || {}; } catch { return {}; } }
export function savePrefs(p) { try { localStorage.setItem(PREFS, JSON.stringify({ ...loadPrefs(), ...p })); } catch {} }
