// The list of steps that Undo can take back, and the rules for it (pure: no screen, no saving).
// A step holds data, not functions: pairs of [before, after] for each item it changed.
//   { label, tasks, events, goals, reminders: [[before, after]], times, logs, monthDays: { key: [before, after] },
//     folders: [before, after] | null, added: { tasks, events, goals: [items as they were added] }, key }
// or { label, run } for something outside the data (panel sizes).
// The rule: an item that was changed after the step (on another device, in version 1) stays as it is. Undo never
// writes old text over newer text.
import { undoItem, undoKeys } from './model.js?v=1.0.120';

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
  // While an editor is open: the item it shows, and all steps since then (more than `max` too), for "Close without changes".
  let edit = null, fresh = false;
  return {
    begin(id) { edit = { id, steps: [] }; fresh = true; }, // typing from before is a step of its own
    end() { const e = edit; edit = null; return e; },
    // → the step as it is in the list, or null: nothing changed, so there is nothing to undo
    push(step, at = Date.now()) {
      let s = { ...step, at, from: at };
      const top = list[list.length - 1];
      if (s.key && top && !fresh && top.key === s.key && at - top.at <= (s.pause ?? PAUSE) && at - top.from <= LONGEST) { s = mergeSteps(top, s); list.pop(); if (edit) edit.steps = edit.steps.filter((x) => x !== top); }
      if (isEmpty(s)) return null;
      list = [...list, s].slice(-max);
      fresh = false;
      if (edit) edit.steps.push(s);
      return s;
    },
    last: () => list[list.length - 1] || null,
    // Take a step out of the list. → false: it is not there any more, so it was undone already
    take(step) { const i = list.indexOf(step); if (i < 0) return false; list.splice(i, 1); if (edit) edit.steps = edit.steps.filter((x) => x !== step); return true; },
    // `b` belongs to the earlier step `a`: one Undo for both.
    join(a, b) {
      if (!a || !b || !list.includes(a) || !list.includes(b)) return b || a;
      const s = mergeSteps(a, b);
      const joined = (l) => l.filter((x) => x !== a).map((x) => (x === b ? s : x));
      list = joined(list);
      // `a` is from before the editor was opened (or a completed quest, which stays): then `b` is too.
      if (edit) edit.steps = edit.steps.includes(a) ? joined(edit.steps) : edit.steps.filter((x) => x !== b);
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

/* ---------- "Close without changes" in an editor ---------- */
// The parts of `steps` that belong to the item `id`: the item, its steps, and what a change to it added (one date of a
// series, a record in Done). A step for many items ("Move all to today") counts for this item only.
export function stepsFor(id, steps, tasks) {
  const ids = new Set([id]), touches = (s, k) => (s[k] || []).some(([b]) => ids.has(b.id));
  const all = [...tasks, ...steps.flatMap((s) => [...(s.tasks || []).flat(), ...((s.added || {}).tasks || [])])];
  for (let n = 0; n < ids.size;) {
    n = ids.size;
    all.forEach((t) => { if (t.parent && ids.has(t.parent)) ids.add(t.id); });
    steps.forEach((s) => ['tasks', 'events'].forEach((k) => { if (touches(s, k)) ((s.added || {})[k] || []).forEach((x) => ids.add(x.id)); }));
  }
  const own = (list, idOf = (x) => x.id) => (list || []).filter(([b]) => ids.has(idOf(b)));
  const keys = (map, idOf = (k) => k) => Object.fromEntries(Object.entries(map || {}).filter(([k]) => ids.has(idOf(k))));
  return steps.filter((s) => !s.run).map((s) => ({
    label: s.label,
    // Moving a step up or down gives its neighbours new places: they go back with it.
    tasks: touches(s, 'tasks') ? s.tasks.filter(([b, a]) => ids.has(b.id) || !differs(b, a, [...SOFT, 'order'])) : [],
    events: own(s.events), goals: own(s.goals), reminders: own(s.reminders, (r) => r.target),
    times: keys(s.times), monthDays: keys(s.monthDays), logs: keys(s.logs, (k) => k.slice(0, k.lastIndexOf('_'))), folders: null,
    added: Object.fromEntries(['tasks', 'events', 'goals'].map((k) => [k, ((s.added || {})[k] || []).filter((x) => ids.has(x.id))])),
  })).filter((s) => !isEmpty(s));
}
// Take the steps of one item back, the newest first, each with the rules of Undo. What was added goes to Trash, so that
// Undo can bring it back. → what to save (as for change() in actions.js), later: something newer stays, did: false = nothing to save
export function planDiscard(id, steps, st, now = Date.now()) {
  const gone = new Set();
  let cur = { ...st }, later = false;
  stepsFor(id, steps, st.tasks).reverse().forEach((s) => {
    const p = planUndo(s, cur, now);
    if (p.kept) later = true;
    Object.values(p.gone).flat().forEach((x) => gone.add(x));
    const next = { ...cur };
    LISTS.forEach((k) => { const m = new Map((cur[k] || []).map((x) => [x.id, x])); p[k].forEach((x) => m.set(x.id, x)); next[k] = [...m.values()]; });
    MAPS.forEach((k) => { next[k] = { ...(cur[k] || {}) }; Object.entries(p[k]).forEach(([x, v]) => { if (v) next[k][x] = v; else delete next[k][x]; }); });
    cur = next;
  });
  const out = { later };
  LISTS.forEach((k) => {
    const was = new Map((st[k] || []).map((x) => [x.id, x]));
    out[k] = cur[k] ? cur[k].flatMap((x) => {
      const old = was.get(x.id);
      if (gone.has(k === 'reminders' ? x.target : x.id)) { // it goes to Trash as it is now, with its time and reminder
        if (!old || k === 'reminders' || old.status === 'deleted' || old.state === 'deleted') return [];
        return [{ ...old, ...(k === 'goals' ? { state: 'deleted' } : { status: 'deleted' }), ...(k === 'tasks' ? { closedAt: now } : {}), updated: now }];
      }
      return old && !differs(old, x, SOFT) ? [] : [{ ...x, updated: now }];
    }) : [];
  });
  MAPS.forEach((k) => {
    const a = st[k] || {}, b = cur[k] || {}, owner = (x) => (k === 'logs' ? x.slice(0, x.lastIndexOf('_')) : x);
    out[k] = Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].filter((x) => !gone.has(owner(x)) && !sameValue[k](a[x], b[x])).map((x) => [x, b[x] || (k === 'logs' ? 0 : null)]));
  });
  out.did = LISTS.some((k) => out[k].length) || MAPS.some((k) => Object.keys(out[k]).length);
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
