// What is sent to the database in one piece (pure: no screen, no saving). A job is { items, times, logs, monthDays, folders,
// settings, note }, see flush() in sync.js. The database takes or refuses a job as a whole, so a job must not be too
// large, and an item that is refused must not hold up the others.
export const MAX = 450; // Firestore allows 500 writes in one batch

// The records of a job as small jobs of one record: [{ key, size, job }]. What belongs to one item has the same key: its
// time, amounts and reminder.
const LISTS = {
  items: { key: (x) => (x.kind === 'reminders' ? x.id.replace(/^[a-z]_/, '') : x.id), size: (x) => (x.patch ? 1 + ['inc', 'add', 'drop'].reduce((n, k) => n + Object.keys(x.patch[k]).length, 0) : 1) },
  times: { key: (x) => x.id, size: () => 1 },
  logs: { key: (x) => x.key.slice(0, x.key.lastIndexOf('_')), size: () => 2 },
  monthDays: { key: ([id]) => id, size: () => 1 },
};
const ONE = ['folders', 'settings', 'note'];
function records(job) {
  const out = Object.entries(LISTS).flatMap(([list, { key, size }]) => (job[list] || []).map((x) => ({ key: String(key(x)), size: size(x), list, x })));
  ONE.forEach((name) => { if (job[name] && Object.keys(job[name]).length) out.push({ key: '*' + name, size: 1, list: name, x: job[name] }); });
  return out;
}
function build(list) {
  const job = { items: [], times: [], logs: [], monthDays: [], folders: null, settings: null, note: null };
  list.forEach(({ list: name, x }) => { if (ONE.includes(name)) job[name] = x; else job[name].push(x); });
  return job;
}
export const keysOf = (job) => [...new Set(records(job).map((r) => r.key))];

// → jobs of at most `max` writes, in order. `groupOf(key)`: items of different groups never travel together.
export function parts(job, groupOf = () => 0, max = MAX) {
  const units = new Map();
  records(job).forEach((r) => units.set(r.key, [...(units.get(r.key) || []), r]));
  const jobs = new Map(); // group → [{ size, list }]
  const total = (list) => list.reduce((n, r) => n + r.size, 0);
  const add = (group, list) => {
    const all = jobs.get(group) || [], last = all[all.length - 1], size = total(list);
    if (last && last.size + size <= max) { last.size += size; last.list.push(...list); } else all.push({ size, list: [...list] });
    jobs.set(group, all);
  };
  units.forEach((list, key) => { if (total(list) <= max) add(groupOf(key), list); else list.forEach((r) => add(groupOf(key), [r])); });
  return [...jobs.entries()].sort((a, b) => a[0] - b[0]).flatMap(([, all]) => all.map((j) => build(j.list)));
}

// Can another item be the reason for a refusal? The access rules look only at the account, and a limit is for all.
export const mayBeOne = (code) => !/permission-denied|unauthenticated|resource-exhausted|unavailable|deadline-exceeded|aborted|cancelled/.test(code);
// How long to wait before the same change is sent again, after `n` refusals in a row.
const AGAIN = [5, 15, 60, 120];
export const pauseAfter = (n) => AGAIN[Math.min(n, AGAIN.length) - 1] * 1000;
// ?v=1.0.131 (sw.js checks it)
