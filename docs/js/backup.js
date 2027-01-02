// The backup file (v1's export format, which v1 can import), and what to say when a list cannot be read.
import { pad } from './helpers.js?v=1.0.135';
import { ymd } from './model.js?v=1.0.135';

// The parts of the file in their order: the folders, and every kind of data (kinds.js, tested in saving.test.mjs).
const NAMES = { tasks: 'tasks', categories: 'folders', events: 'events', goals: 'goals', goallog: 'amounts of goals', reminders: 'reminders', times: 'times of tasks', monthDays: 'days of monthly tasks', stepLinks: 'steps of several tasks', taskDetails: 'places and links of tasks' };
export const PARTS = Object.keys(NAMES);

// Read all parts at the same time. `readers` = { part: async () => list }. → { data: { part: list }, missing: [part] }
export async function collect(readers) {
  const data = {}, missing = [];
  await Promise.all(PARTS.map(async (part) => {
    try { data[part] = await readers[part](); } catch { missing.push(part); }
  }));
  return { data, missing: PARTS.filter((p) => missing.includes(p)) };
}
// ['events', 'goals', 'times'] → "events, goals, and times of tasks"
export function namesOf(missing) {
  const n = missing.map((p) => NAMES[p]);
  return n.length < 2 ? n.join('') : n.length === 2 ? n.join(' and ') : `${n.slice(0, -1).join(', ')}, and ${n.at(-1)}`;
}
// The line above the bar for lists that cannot be read at the moment. Settings and notes for other devices are not in `NAMES`.
export function lostText(lost) {
  const names = lost.includes('tasks') ? 'your data' : namesOf(PARTS.filter((p) => lost.includes(p)));
  return names && `${names[0].toUpperCase()}${names.slice(1)} could not be loaded, and may be missing or out of date. The app tries again.`;
}
export const fileName = (d) => `tasks-${ymd(d)}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.json`;
// The choices of the Settings window, and what each of them can be.
const CHOICES = { folderDisplay: ['icon', 'colour'], holidays: ['on', 'off'], letterKeys: ['on', 'off'], deadlineReminder: ['off', '0', '1440'] };
export const choicesOf = (prefs) => Object.fromEntries(Object.entries(CHOICES).filter(([k, all]) => prefs && all.includes(prefs[k])).map(([k]) => [k, prefs[k]]));
export const fileOf = (data, d, prefs) => ({ app: 'task-manager', version: 2, exported: d.toISOString(), ...Object.fromEntries([...new Set(['categories', ...PARTS])].map((p) => [p, data[p] || []])), settings: choicesOf(prefs) });
