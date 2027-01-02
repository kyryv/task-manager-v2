// A step can belong to several tasks (pure: no screen, no saving). Its first main task is `parent` in the task record, which
// version 1 reads too. Each further one is a small record of its own (`links` in kinds.js): 'stepId~taskId' → { order }, the
// place of the step among the steps of that task. So two devices that add different ones do not get in each other's way.
//   links = { key: { order } }, tasks = the list of all tasks
const CUT = '~';
export const linkKey = (step, task) => step + CUT + task;
export const stepOf = (key) => key.slice(0, key.lastIndexOf(CUT));
export const mainOf = (key) => key.slice(key.lastIndexOf(CUT) + 1);
// An imported id can hold any sign. Such a task keeps one main task.
export const canLink = (...ids) => ids.every((id) => !id.includes(CUT));

// The links of the store are replaced, never changed in place, so they are sorted once: { steps: task → [steps], mains: step → [tasks] }
const sorted = new WeakMap();
const NONE = { steps: new Map(), mains: new Map() };
function indexOf(links) {
  if (!links) return NONE;
  let ix = sorted.get(links);
  if (!ix) {
    ix = { steps: new Map(), mains: new Map() };
    const add = (map, k, v) => { const l = map.get(k); if (l) l.push(v); else map.set(k, [v]); };
    Object.keys(links).sort().forEach((key) => { add(ix.steps, mainOf(key), stepOf(key)); add(ix.mains, stepOf(key), mainOf(key)); });
    sorted.set(links, ix);
  }
  return ix;
}
export const linkedSteps = (task, links) => indexOf(links).steps.get(task) || [];
// The ids of everything that the step belongs to, the first one first; also ids of things that are gone.
export const mainsOf = (t, links) => [...new Set([t.parent, ...(indexOf(links).mains.get(t.id) || [])])].filter((id) => id && id !== t.id);
export const orderIn = (t, task, links) => (t.parent === task || !links ? t.order : (links[linkKey(t.id, task)] || t).order);

// Would `id` be inside itself as a step of `task`? find(id) → the task
export function isAbove(id, task, find, links, seen = new Set()) {
  if (id === task) return true;
  if (seen.has(task)) return false;
  seen.add(task);
  const t = find(task);
  return !!t && mainsOf(t, links).some((m) => isAbove(id, m, find, links, seen));
}
// Is the step needed by an open task that is not in `without`?
export const neededBy = (t, without, find, links) => mainsOf(t, links).map(find).find((m) => m && m.status === 'active' && !without.has(m.id)) || null;
// `list` goes to Trash (`roots`: whatever else needs them). Steps that another open task still needs stay. → the others
export function notNeeded(list, roots, find, links) {
  const go = new Map(list.map((t) => [t.id, t])), gone = new Set([...roots, ...go.keys()]);
  for (let again = true; again;) {
    again = false;
    go.forEach((t, id) => { if (!roots.has(id) && neededBy(t, gone, find, links)) { go.delete(id); gone.delete(id); again = true; } });
  }
  return [...go.values()];
}

/* ---------- a step after its main task ---------- */
export const dayOf = (t) => t.due || t.date; // the day by which a main task needs its steps
// The open task that sets the last day for the steps of `m`: itself, or if it has no day, the earliest one that it is a step of.
function limitOf(m, find, links, seen) {
  if (!m || m.status !== 'active' || seen.has(m.id)) return null;
  return dayOf(m) ? m : earliest(m, find, links, new Set([...seen, m.id]));
}
const earliest = (t, find, links, seen) => mainsOf(t, links).map((id) => limitOf(find(id), find, links, seen)).filter(Boolean).sort((a, b) => dayOf(a).localeCompare(dayOf(b)))[0] || null;
// Is an open step planned or due after the day of its main task? → that task (of several, the one that needs it first), or null
export function lateFor(t, find, links) {
  if (t.status !== 'active' || !dayOf(t)) return null;
  const m = earliest(t, find, links, new Set([t.id]));
  return m && lateFields(t, dayOf(m)).length ? m : null;
}
export const lateFields = (t, day) => ['date', 'due'].filter((k) => t[k] > day);
// ?v=1.0.135 (sw.js checks it)
