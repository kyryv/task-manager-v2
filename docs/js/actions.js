// Everything the user can do to tasks. Each change goes through `change()`, which snapshots the old
// versions so it can be undone (Undo message for 5 s, or Ctrl+Z).
import { state } from './state.js?v=0.3.0';
import { apply, purge, beforeFirstChange } from './sync.js?v=0.3.0';
import { norm, newId, completeChanges, stepsOf, formatDay, repeatLabel, parseD } from './model.js?v=0.3.0';
import { showToast } from './toast.js?v=0.3.0';

const find = (id) => state.tasks.find((t) => t.id === id) || null;
const short = (s) => (s.length > 40 ? s.slice(0, 38) + '…' : s);
const topOrder = () => state.tasks.reduce((m, x) => Math.min(m, x.order), Date.now()) - 1;

// Run `make()` → { tasks: [new versions], times: {id: value|null}, added: [ids] } and show `msg` with Undo.
async function change(make, msg, extra) {
  if (!(await beforeFirstChange())) return null;
  const res = make();
  if (!res) return null;
  const { tasks = [], times = {}, added = [] } = res;
  const before = tasks.filter((t) => !added.includes(t.id)).map((t) => find(t.id)).filter(Boolean).map((t) => ({ ...t }));
  const timesBefore = Object.fromEntries(Object.keys(times).map((id) => [id, state.times[id] || null]));
  apply({ tasks, times });
  if (msg) {
    showToast(msg, () => {
      if (added.length) purge(added);
      apply({ tasks: before.map((t) => ({ ...t, updated: Date.now() })), times: timesBefore });
    }, extra);
  }
  return res;
}

/* ---------- add ---------- */
// p = parseQuick result; ctx = { date (selected day or ''), cat (folder filter or ''), parent }
export function addTask(p, ctx = {}) {
  if (!p.title.trim()) return null;
  const now = Date.now();
  const id = newId();
  let date = p.date || '', due = p.due || '';
  if (!date && !due) date = p.repeat ? ctx.date || state.today : ctx.date || '';
  const parent = ctx.parent ? find(ctx.parent) : null;
  const t = norm({
    id, title: p.title.trim().slice(0, 300), cat: parent ? parent.cat : p.cat || ctx.cat || '', date, due,
    repeat: p.repeat || '', parent: parent ? parent.id : '', order: topOrder(), created: now, updated: now,
  });
  const where = t.due ? 'due ' + formatDay(t.due, state.today) : t.date ? formatDay(t.date, state.today) : 'no date';
  return change(() => ({ tasks: [t], added: [id], times: p.time ? { [id]: p.time } : {} }), `Added “${short(t.title)}” · ${where}`);
}

/* ---------- complete / reopen ---------- */
export async function toggleDone(id, { withSteps } = {}) {
  const t = find(id); if (!t) return;
  if (t.status === 'done') {
    return change(() => ({ tasks: [{ ...t, status: 'active', closedAt: 0, updated: Date.now() }] }), `Reopened “${short(t.title)}”`);
  }
  const open = stepsOf(id, state.tasks).filter((s) => s.status === 'active');
  if (open.length && withSteps === undefined) {
    const choice = await askSteps(t, open.length);
    if (choice === null) return;
    return toggleDone(id, { withSteps: choice });
  }
  const now = Date.now();
  const changes = completeChanges(t, state.tasks, { now, today: state.today });
  if (withSteps) open.forEach((s) => changes.push({ ...s, status: 'done', closedAt: now, updated: now }));
  let msg = `Completed “${short(t.title)}”`;
  if (t.repeat) { const next = changes[0].date || changes[0].due; msg = `Done. Next: ${formatDay(next, state.today)} (${repeatLabel(t.repeat)})`; }
  // Last open step of a main task: offer to complete the main task too.
  let extra = null;
  const parent = t.parent ? find(t.parent) : null;
  if (parent && parent.status === 'active' && !t.repeat) {
    const left = stepsOf(parent.id, state.tasks).filter((s) => s.status === 'active' && s.id !== id);
    if (!left.length) extra = { label: `Complete “${short(parent.title)}”`, fn: () => toggleDone(parent.id) };
  }
  return change(() => ({ tasks: changes, added: t.repeat ? [changes[1].id] : [] }), msg, extra);
}
function askSteps(t, n) {
  const dlg = document.getElementById('stepsDlg');
  dlg.querySelector('[data-msg]').textContent = `“${short(t.title)}” has ${n} open ${n === 1 ? 'step' : 'steps'}.`;
  dlg.hidden = false;
  dlg.querySelector('[data-all]').focus();
  return new Promise((resolve) => {
    dlg.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      dlg.hidden = true;
      resolve(b.hasAttribute('data-all') ? true : b.hasAttribute('data-only') ? false : null);
    };
  });
}

/* ---------- dates and times ---------- */
// One date per task (v1 rule): setting a "do on" day clears the deadline and the other way round.
export function setDay(id, field, day) {
  const t = find(id); if (!t) return;
  const other = field === 'due' ? 'date' : 'due';
  const next = { ...t, [field]: day || '', updated: Date.now() };
  if (day) next[other] = '';
  const msg = !day ? (field === 'due' ? 'Deadline removed' : 'Date removed') : `${field === 'due' ? 'Deadline' : 'Planned for'} ${formatDay(day, state.today)} · “${short(t.title)}”`;
  return change(() => ({ tasks: [next], times: !day && state.times[id] ? { [id]: null } : {} }), msg);
}
// Give a task a time on `day`. Its "do on" day becomes `day`; a deadline on another day is kept (plan it before).
export function setTime(id, day, start, minutes) {
  const t = find(id); if (!t) return;
  const next = { ...t, updated: Date.now() };
  if (t.due !== day) next.date = day;
  const old = state.times[id];
  const keep = minutes || (old && old.minutes) || 60;
  return change(() => ({ tasks: [next], times: { [id]: { start, minutes: keep } } }), `${short(t.title)} · ${formatDay(day, state.today)} ${start}`);
}
export function clearTime(id) {
  const t = find(id); if (!t || !state.times[id]) return;
  return change(() => ({ tasks: [], times: { [id]: null } }), `Time removed · “${short(t.title)}”`);
}

/* ---------- edit, delete ---------- */
// Quiet edits from the task editor (saved, no Undo message). Steps follow their main task's folder (v1 rule).
export async function update(id, patch) {
  const t = find(id); if (!t) return;
  if (!(await beforeFirstChange())) return;
  const now = Date.now();
  const out = [{ ...t, ...patch, updated: now }];
  if ('cat' in patch && patch.cat !== t.cat) {
    const walk = (pid) => stepsOf(pid, state.tasks).forEach((k) => { out.push({ ...k, cat: patch.cat, updated: now }); walk(k.id); });
    walk(id);
  }
  apply({ tasks: out });
}
export function updateTime(id, value) { return change(() => ({ tasks: [], times: { [id]: value } }), null); }
export function remove(id) {
  const t = find(id); if (!t) return;
  return change(() => ({ tasks: [{ ...t, status: 'deleted', closedAt: Date.now(), updated: Date.now() }] }), `Deleted “${short(t.title)}”`);
}

// Days between two 'YYYY-MM-DD' strings, for the deadline rule in the editor.
export const later = (a, b) => parseD(a) > parseD(b);
