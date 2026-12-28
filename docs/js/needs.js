// What an event needs before you can go: "Register", "Bring a gift" (pure: no screen, no saving).
// A requirement is a normal task, like a step: its `parent` is the id of the event. So it has a date, a reminder, notes
// and steps of its own, and version 1 shows it as a task. The event keeps one small field for a requirement, if needed:
//   need<task id> = 21             the date of the task is 21 days before the event, and moves with it
//   need<task id> = '2026-12-28'   the event repeats: the date of the event that the task is for now
// Versions from 1.0.96 on, which do not know these fields, keep them. A field that is lost only makes the date a fixed one.
// In a repeating event, a task that repeats comes back for the next date after it is done. One that does not is needed once.
import { addDays, daysBetween, isActive, isOverdue, makeSpec, newId, nextDayOf, parseSpec, stepsOf } from './model.js?v=1.0.124';

export const NEEDS_MAX = 15; // older versions keep at most 20 fields that they do not know
const isDay = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
export const needKey = (id) => (/^[a-zA-Z0-9]{1,25}$/.test(id) ? 'need' + id : '');
const isKey = (k) => /^need./.test(k);
const anchor = (t) => t.due || t.date;
const shifted = (t, by) => (by ? { ...t, date: t.date && addDays(t.date, by), due: t.due && addDays(t.due, by) } : t);
// Does the task come back for each date of the event?
export const comesBack = (e, t) => !!e.repeat && !!t.repeat;
// The rule for the task: "every Monday" and 2 days before is "every Saturday". Version 1 follows it.
export function repeatFor(repeat, lead = 0) {
  const p = parseSpec(repeat);
  return p && p.days ? makeSpec(p.n, p.u, p.days.map((d) => (((d - (lead || 0)) % 7) + 7) % 7)) : repeat;
}
// The date of the event that the task is for. '' = the event has no more dates.
// Version 1 can complete the task and move its date past the event; then it is for the next date after that.
export function dayFor(e, t, today) {
  if (!comesBack(e, t)) return e.repeat ? nextDayOf(e, today) : e.date;
  const r = e[needKey(t.id)], a = anchor(t);
  return nextDayOf(e, isDay(r) && !(a > r) ? r : a || today);
}
// … and the one that waits for it: a date that is over does not matter any more.
export const waitsFor = (e, t, today) => { const d = dayFor(e, t, today); return d && d < today && e.repeat ? nextDayOf(e, today) : d; };
// How many days before the event? null = it has no date, or one that does not follow the event.
export function leadOf(e, t, today) {
  const a = anchor(t); if (!a) return null;
  if (comesBack(e, t)) { const d = dayFor(e, t, today), n = d ? daysBetween(a, d) : -1; return n < 0 ? null : n; }
  const n = e.repeat ? null : e[needKey(t.id)];
  return Number.isInteger(n) && addDays(e.date, -n) === a ? n : null;
}
export function leadText(n) {
  if (n === null) return '';
  if (!n) return 'on the day';
  return n % 7 ? `${n} ${n === 1 ? 'day' : 'days'} before` : `${n / 7} ${n === 7 ? 'week' : 'weeks'} before`;
}

/* ---------- is the event ready? ---------- */
// Is the task done for the date `day` of the event?
export const doneFor = (e, t, day, today) => t.status === 'done' || (comesBack(e, t) && waitsFor(e, t, today) > day);
// → null (needs nothing, is over, or it is a later date of a series, whose turn has not come), or
// { state: 'wait' | 'late' (something is overdue) | 'ready', open, all }
export function needState(e, day, tasks, today) {
  if (day < today || e.status === 'deleted') return null;
  const list = stepsOf(e.id, tasks); if (!list.length) return null;
  const open = list.filter((t) => !doneFor(e, t, day, today));
  if (!open.length) return { state: 'ready', open: 0, all: list.length };
  const now = open.filter((t) => waitsFor(e, t, today) === day);
  return now.length ? { state: now.some((t) => isOverdue(t, today)) ? 'late' : 'wait', open: open.length, all: list.length } : null;
}

/* ---------- changes ---------- */
// The event with the field of a task (undefined = none). Fields of tasks that are gone make room.
export function withNeed(e, id, value, tasks = null) {
  const out = { ...e }, key = needKey(id);
  if (tasks) { const own = new Set(tasks.filter((t) => t.parent === e.id).map((t) => needKey(t.id))); Object.keys(out).forEach((k) => { if (isKey(k) && !own.has(k)) delete out[k]; }); }
  if (key && value !== undefined && value !== null) out[key] = value; else if (key) delete out[key];
  return out;
}
// A task becomes a requirement. lead: its date is so many days before the event. day: the date of a repeating event.
// → { task, value for its field }
export function attach(e, t, { lead = null, day = '', today }) {
  if (!e.repeat) return { task: { ...t, parent: e.id, cat: e.cat, repeat: '' }, value: lead ?? undefined };
  const a = anchor(t), from = [day, a, day ? '' : today].reduce((x, y) => (y > x ? y : x), '');
  const d = nextDayOf(e, from);
  return { task: { ...t, parent: e.id, cat: e.cat, repeat: d ? repeatFor(e.repeat, a ? daysBetween(a, d) : 0) : '' }, value: d || undefined };
}
// Done for one date of a repeating event: a done copy goes to Done, and the task is for the next date.
// → { tasks, event, added, next }
export function completeNeed(e, t, tasks, { now = Date.now(), today }) {
  const day = waitsFor(e, t, today), next = day && nextDayOf(e, addDays(day, 1));
  if (!next) return { tasks: [{ ...t, repeat: '', status: 'done', closedAt: now, updated: now }], event: null, added: [], next: '' };
  const id = `${t.id}-${day}`, copy = { ...t, id: tasks.some((x) => x.id === id) ? newId() : id, repeat: '', parent: '', status: 'done', closedAt: now, updated: now };
  return { tasks: [{ ...forDay(e, t, next, today), count: 0, updated: now }, copy, ...stepsAgain(t, tasks, now)], event: { ...withNeed(e, t.id, next), updated: now }, added: [copy.id], next };
}
const forDay = (e, t, day, today) => shifted(t, daysBetween(dayFor(e, t, today) || day, day));
const stepsAgain = (t, tasks, now) => tasks.filter((k) => k.parent === t.id && k.status === 'done').map((k) => ({ ...k, status: 'active', closedAt: 0, updated: now }));
// Back to the date `day`: it was not done for that one after all, or the dates before it were missed. The copy in Done goes to Trash.
export function needFor(e, t, tasks, day, { now = Date.now(), today }) {
  const copy = tasks.find((x) => x.id === `${t.id}-${day}` && x.status === 'done');
  return { tasks: [{ ...forDay(e, t, day, today), updated: now }, ...(copy ? [{ ...copy, status: 'deleted', closedAt: now, updated: now }] : [])], event: { ...withNeed(e, t.id, day), updated: now } };
}
// The first date of the event that was not missed, for a task that is late. null = nothing was missed.
export function missedNeed(e, t, today) {
  if (!comesBack(e, t) || !isActive(t)) return null;
  const was = dayFor(e, t, today), to = waitsFor(e, t, today);
  return to && was < to ? { ...forDay(e, t, to, today), day: to } : null;
}

// The event `was` is now `e`, and its date `day` went to `to`. What happens to a requirement? `at` = the date it is for.
// → { task, value }; task null = it is not needed any more
function fit(was, e, t, { day, to, today, at = '' }) {
  const lead = leadOf(was, t, today), back = comesBack(was, t), d = at || (back ? dayFor(was, t, today) : day);
  if (!e.repeat) {
    if (back && d > day) return { task: { ...t, repeat: '', status: 'done', closedAt: 0 } }; // it was done for that day
    if (back) return { task: { ...shifted(t, daysBetween(d, to)), repeat: '' }, value: lead ?? undefined };
    return lead === null ? { task: t } : { task: shifted(t, daysBetween(day, to)), value: lead };
  }
  if (was.repeat && !back) return { task: t };
  const p = parseSpec(e.repeat), about = addDays(d, daysBetween(day, to));
  const next = nextDayOf(e, was.repeat && (p.u === 'm' || p.u === 'y') ? addDays(about, -3) : about); // the 31st can be the 28th
  if (!next) return { task: null };
  const task = back || lead !== null ? shifted(t, daysBetween(d, next)) : t, a = anchor(task);
  return { task: { ...task, repeat: repeatFor(e.repeat, a ? Math.max(0, daysBetween(a, next)) : 0) }, value: next };
}
const DATES = ['date', 'repeat', 'until', 'skip'];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const none = (v) => v === undefined || v === '' || (Array.isArray(v) && !v.length);
const datesMoved = (a, b) => DATES.some((k) => !same(a[k], b[k]) && !(none(a[k]) && none(b[k])));
// Everything that changes with an event: folder, dates, repeat. → { event, tasks }
export function follow(was, e, tasks, { day = was.date, to = e.date, today, now = Date.now(), skip = new Set() }) {
  const out = new Map(); let event = e;
  if (was.cat !== e.cat) { const walk = (id) => stepsOf(id, tasks).forEach((k) => { if (out.has(k.id)) return; out.set(k.id, { ...k, cat: e.cat, updated: now }); walk(k.id); }); walk(e.id); }
  if (datesMoved(was, e)) stepsOf(e.id, tasks).filter((t) => isActive(t) && !skip.has(t.id)).forEach((x) => {
    const t = out.get(x.id) || x, r = fit(was, e, t, { day, to, today });
    if (!r.task) { out.set(t.id, { ...t, status: 'deleted', closedAt: now, updated: now }); return; }
    event = withNeed(event, t.id, r.value);
    if (!same(r.task, t)) out.set(t.id, { ...r.task, updated: now });
  });
  return { event, tasks: [...out.values()], added: [] };
}
// Some dates of a series became an event of their own (series.js): `first` keeps the others, `fresh` has the date `day`, now `to`.
// Each of them gets its requirements. → { events, tasks, added }
export function split(was, [first, fresh], tasks, { day, to, today, now = Date.now(), id = newId }) {
  if (fresh.status === 'deleted') { const r = follow(was, first, tasks, { day, to: day, today, now }); return { events: [r.event, fresh], tasks: r.tasks, added: [] }; }
  const goes = [], copies = []; let mine = fresh;
  stepsOf(was.id, tasks).filter(isActive).forEach((t) => {
    const back = comesBack(was, t), d = back ? dayFor(was, t, today) : '';
    if (fresh.repeat && (back ? d >= day : !nextDayOf(first, today))) { // the series goes on there
      const r = fit(was, fresh, t, { day, to, today });
      if (r.task) { goes.push({ ...r.task, parent: fresh.id, cat: fresh.cat, updated: now }); mine = withNeed(mine, t.id, r.value); }
    } else if (back) {
      const r = fit(was, fresh, d < day ? shifted(t, daysBetween(d, day)) : t, { day, to, today, at: d < day ? day : d });
      if (!r.task) return;
      const copy = { ...r.task, id: id(), parent: fresh.id, cat: fresh.cat, created: now, updated: now };
      copies.push(copy); mine = withNeed(mine, copy.id, r.value ?? undefined);
    }
  });
  const r = follow(was, first, tasks, { day, to: day, today, now, skip: new Set(goes.map((t) => t.id)) });
  const own = new Set([...goes, ...copies].map((t) => needKey(t.id)));
  Object.keys(mine).forEach((k) => { if (isKey(k) && !own.has(k)) { mine = { ...mine }; delete mine[k]; } });
  const moved = new Set(goes.map((t) => t.id));
  return { events: [r.event, mine], tasks: [...r.tasks.filter((t) => !moved.has(t.id)), ...goes, ...copies], added: copies.map((t) => t.id) };
}
// The event goes to Trash. Its open requirements go with it, or stay as normal tasks (`keep`). The same moment for all: Restore finds them again.
export function gone(e, tasks, { keep = false }) {
  const out = [], at = e.updated;
  const walk = (id) => stepsOf(id, tasks).filter(isActive).forEach((k) => { out.push({ ...k, status: 'deleted', closedAt: at, updated: at }); walk(k.id); });
  if (keep) stepsOf(e.id, tasks).filter(isActive).forEach((t) => out.push({ ...t, parent: '', repeat: '', updated: at })); else walk(e.id);
  return out;
}
export const wentWith = (e, tasks) => {
  const out = [], walk = (id) => tasks.filter((k) => k.parent === id && k.status === 'deleted' && k.closedAt === e.updated).forEach((k) => { out.push(k); walk(k.id); });
  walk(e.id);
  return out;
};
