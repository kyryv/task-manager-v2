// The list of steps that Undo can take back, and the rules for it (pure: no screen, no saving).
// A step holds data, not functions: pairs of [before, after] for each item it changed.
//   { label, tasks, events, goals, reminders: [[before, after]], times, logs, monthDays: { key: [before, after] },
//     folders: [before, after] | null, added: { tasks, events, goals: [items as they were added] }, key }
// or { label, run } for something outside the data (panel sizes).
// The rule: an item that was changed after the step (on another device, in version 1) stays as it is. Undo never
// writes old text over newer text.
import { undoItem, undoKeys } from './model.js?v=1.0.103';

export const MAX_STEPS = 20;
const LISTS = ['tasks', 'events', 'goals', 'reminders'];
const MAPS = ['times', 'logs', 'monthDays'];
// These change by themselves and say nothing about what the user did.
const SOFT = ['updated', 'readUntil', 'snoozeUntil'];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sameTime = (a, b) => (a && b ? a.start === b.start && a.minutes === b.minutes : !a && !b);
const sameValue = { times: sameTime, logs: (a, b) => (a || 0) === (b || 0), monthDays: (a, b) => (a && b ? a.day === b.day && a.at === b.at : !a && !b) };
const differs = (a, b, skip) => [...new Set([...Object.keys(a), ...Object.keys(b)])].some((k) => !skip.includes(k) && !same(a[k], b[k]));

// Was something that this step changed changed again since then? Other fields do not count: they are kept anyway.
export const changedSince = (before, after, now) => undoKeys(before, after).some((k) => !SOFT.includes(k) && !same(now[k], after[k]));

export function isEmpty(s) {
  if (s.run) return false;
  return !LISTS.some((k) => (s[k] || []).some(([b, a]) => differs(b, a, SOFT))) && !MAPS.some((k) => Object.values(s[k] || {}).some(([b, a]) => !sameValue[k](b, a)))
    && !(s.folders && !same(...s.folders)) && !Object.values(s.added || {}).some((l) => l.length);
}
// Two steps as one: `a` first, then `b`.
export function mergeSteps(a, b) {
  const out = { ...a, label: b.label, key: b.key, at: b.at, from: a.from, added: {} };
  ['tasks', 'events', 'goals'].forEach((k) => {
    const later = new Map((b[k] || []).map(([, y]) => [y.id, y]));
    out.added[k] = [...((a.added || {})[k] || []).map((x) => later.get(x.id) || x), ...((b.added || {})[k] || [])];
  });
  LISTS.forEach((k) => {
    const map = new Map((a[k] || []).map(([x, y]) => [x.id, [x, y]])), isNew = new Set((out.added[k] || []).map((x) => x.id));
    (b[k] || []).forEach(([x, y]) => { if (map.has(x.id)) map.set(x.id, [map.get(x.id)[0], y]); else if (!isNew.has(x.id)) map.set(x.id, [x, y]); });
    out[k] = [...map.values()];
  });
  MAPS.forEach((k) => {
    out[k] = { ...(a[k] || {}) };
    Object.entries(b[k] || {}).forEach(([id, [x, y]]) => { out[k][id] = [out[k][id] ? out[k][id][0] : x, y]; });
  });
  out.folders = a.folders && b.folders ? [a.folders[0], b.folders[1]] : a.folders || b.folders || null;
  return out;
}

/* ---------- the list ---------- */
// Typing is saved after each short pause. Saves of the same field (`key`) make one step while the pauses are short,
// but never more than a minute of typing: one Undo must not take back a long note. `pause`: shorter for a time or a
// number that is changed with the arrow keys or the wheel, where each press is saved.
const PAUSE = 10000, LONGEST = 60000;
export function makeHistory(max = MAX_STEPS) {
  let list = [];
  return {
    // → the step as it is in the list, or null: nothing changed, so there is nothing to undo
    push(step, at = Date.now()) {
      let s = { ...step, at, from: at };
      const top = list[list.length - 1];
      if (s.key && top && top.key === s.key && at - top.at <= (s.pause ?? PAUSE) && at - top.from <= LONGEST) { s = mergeSteps(top, s); list.pop(); }
      if (isEmpty(s)) return null;
      list = [...list, s].slice(-max);
      return s;
    },
    last: () => list[list.length - 1] || null,
    // Take a step out of the list. → false: it is not there any more, so it was undone already
    take(step) { const i = list.indexOf(step); if (i < 0) return false; list.splice(i, 1); return true; },
    // `b` belongs to the earlier step `a`: one Undo for both.
    join(a, b) {
      if (!a || !b || !list.includes(a) || !list.includes(b)) return b || a;
      const s = mergeSteps(a, b);
      list = list.filter((x) => x !== a).map((x) => (x === b ? s : x));
      return s;
    },
    size: () => list.length,
  };
}
export const history = makeHistory();

/* ---------- what one Undo does ---------- */
// st = the data as it is now. → what to save: { tasks, events, goals, reminders, times, logs, monthDays, folders (or null),
// gone: ids to remove completely, trashed: added items that were changed since (they go to Trash), kept: how many
// items stay because they were changed since, did: false when nothing is left to undo }
export function planUndo(step, st, now = Date.now()) {
  const out = { tasks: [], events: [], goals: [], reminders: [], times: {}, logs: {}, monthDays: {}, folders: null, gone: { tasks: [], events: [], goals: [] }, trashed: 0, kept: 0, did: false };
  const maps = Object.fromEntries(LISTS.map((k) => [k, new Map((st[k] || []).map((x) => [x.id, x]))]));
  // One item can have a pair here, a time and an amount: they go back together or not at all.
  const owner = { tasks: (x) => x.id, events: (x) => x.id, goals: (x) => x.id, reminders: (x) => x.target || x.id, times: (k) => k, monthDays: (k) => k, logs: (k) => k.slice(0, k.lastIndexOf('_')) };
  const stay = new Set();
  // An item that was deleted forever meanwhile: its time, reminder and amounts are gone too and must not come back alone.
  const exists = (id) => maps.tasks.has(id) || maps.events.has(id) || maps.goals.has(id);
  LISTS.forEach((k) => (step[k] || []).forEach(([b, a]) => { const n = maps[k].get(b.id); if (!n || changedSince(b, a, n)) stay.add(owner[k](b)); }));
  MAPS.forEach((k) => Object.entries(step[k] || {}).forEach(([id, [, a]]) => { if (!exists(owner[k](id)) || !sameValue[k]((st[k] || {})[id], a)) stay.add(owner[k](id)); }));

  // Items that the step added.
  const added = step.added || {}, trash = new Set();
  // Completing a repeating task adds a record to Done. If the task itself moved on, its record stays too.
  const recordStays = !!(step.tasks || []).length && stay.has(step.tasks[0][0].id);
  // A change to one date of a series made an event of it. If the series itself was changed since and stays, this event
  // stays too, or its date would be in neither of them.
  const datesStay = (step.events || []).some(([b]) => stay.has(b.id));
  const isNew = new Set(['tasks', 'events', 'goals'].flatMap((k) => (added[k] || []).map((x) => x.id)));
  ['tasks', 'events', 'goals'].forEach((k) => (added[k] || []).forEach((a) => {
    const n = maps[k].get(a.id); if (!n) { stay.delete(a.id); return; } // deleted forever meanwhile
    if ((k === 'tasks' && recordStays) || (k === 'events' && datesStay)) { stay.add(a.id); return; } // with its reminder
    const used = stay.has(a.id) || differs(a, n, [...SOFT, 'order'])
      || (k === 'tasks' && st.tasks.some((x) => x.parent === a.id && !isNew.has(x.id)))
      || (k === 'goals' && Object.keys(st.logs || {}).some((x) => owner.logs(x) === a.id && !(step.logs || {})[x]));
    stay.delete(a.id);
    if (!used) { out.gone[k].push(a.id); return; }
    trash.add(a.id);
    if (n.status === 'deleted' || n.state === 'deleted') return;
    out.trashed++;
    out[k].push(k === 'goals' ? { ...n, state: 'deleted', updated: now } : { ...n, status: 'deleted', ...(k === 'tasks' ? { closedAt: now } : {}), updated: now });
  }));

  const free = (id) => !stay.has(id) && !trash.has(id), goneNow = new Set(Object.values(out.gone).flat());
  LISTS.forEach((k) => (step[k] || []).forEach(([b, a]) => {
    if (!free(owner[k](b)) || (k !== 'tasks' && goneNow.has(owner[k](b)))) return; // the reminder and the quest details of a removed item go with it
    const n = maps[k].get(b.id), x = undoItem(b, a, n);
    SOFT.forEach((f) => { if (f in n && !same(n[f], a[f])) x[f] = n[f]; });
    out[k].push({ ...x, updated: now });
  }));
  Object.entries(step.times || {}).forEach(([id, [b]]) => { if (free(id)) out.times[id] = b || null; });
  Object.entries(step.monthDays || {}).forEach(([id, [b]]) => { if (free(id)) out.monthDays[id] = b || null; });
  Object.entries(step.logs || {}).forEach(([k, [b]]) => { if (free(owner.logs(k))) out.logs[k] = b || 0; });

  if (step.folders) {
    const gone = new Set([...out.gone.tasks, ...out.gone.events, ...out.gone.goals]);
    const back = new Map([...out.tasks, ...out.events, ...out.goals].map((x) => [x.id, x]));
    const inUse = (id) => [...st.tasks, ...st.events, ...st.goals].some((x) => !gone.has(x.id) && (back.get(x.id) || x).cat === id);
    const f = undoFolders(...step.folders, st.folders, inUse);
    if (!same(f.list, st.folders)) out.folders = f.list;
    out.kept += f.kept;
  }
  out.kept += stay.size;
  out.did = LISTS.some((k) => out[k].length) || MAPS.some((k) => Object.keys(out[k]).length) || !!out.folders || Object.values(out.gone).some((l) => l.length);
  return out;
}

// The folder list is saved as one piece, so it is put back folder by folder when it was changed since.
export function undoFolders(before, after, now, inUse = () => false) {
  if (same(after, now) && !now.some((f) => inUse(f.id) && !before.some((b) => b.id === f.id))) return { list: before.map((f) => ({ ...f })), kept: 0 };
  const was = new Map(before.map((f) => [f.id, f])), then = new Map(after.map((f) => [f.id, f]));
  let kept = 0;
  let list = now.filter((f) => {
    if (was.has(f.id) || !then.has(f.id)) return true;        // not a folder that the step made
    if (!differs(then.get(f.id), f, []) && !inUse(f.id) && !now.some((x) => x.parent === f.id)) return false;
    kept++; return true;
  }).map((f) => {
    const b = was.get(f.id), a = then.get(f.id);
    if (!b || !a || !differs(b, a, [])) return { ...f };
    if (changedSince(b, a, f)) { kept++; return { ...f }; }
    return undoItem(b, a, f);
  });
  // Folders that the step deleted come back at their old place.
  before.forEach((f, i) => { if (!then.has(f.id) && !list.some((x) => x.id === f.id)) list.splice(Math.min(i, list.length), 0, { ...f }); });
  // The old order, if nobody sorted the folders since.
  const ids = (l, other) => l.filter((f) => other.some((x) => x.id === f.id)).map((f) => f.id);
  if (same(ids(now, after), ids(after, now)) && !same(ids(before, after), ids(after, before))) {
    const at = new Map(before.map((f, i) => [f.id, i]));
    list = list.map((f, i) => [at.has(f.id) ? at.get(f.id) : i + 0.5, f]).sort((a, b) => a[0] - b[0]).map(([, f]) => f);
  }
  return { list, kept };
}
