// The backup file (v1's export format, which v1 can import), and what to say when a list cannot be read.
import { pad } from './helpers.js?v=1.0.128';
import { ymd } from './model.js?v=1.0.128';

const NAMES = { tasks: 'tasks', categories: 'folders', events: 'events', goals: 'goals', goallog: 'amounts of goals', reminders: 'reminders', times: 'times of tasks', monthDays: 'days of monthly tasks' };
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
export const fileName = (d) => `tasks-${ymd(d)}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.json`;
export const fileOf = (data, d) => ({ app: 'task-manager', version: 2, exported: d.toISOString(), ...Object.fromEntries(['categories', 'tasks', 'events', 'goals', 'goallog', 'reminders', 'times', 'monthDays'].map((p) => [p, data[p] || []])) });
