// Reminders (Phase 6): pure rules, no DOM. v2 only: users/{uid}/reminders/{id}; v1 never reads them.
// One reminder per item, id = kind letter + item id: t_<task> (tasks, deadlines, quests), e_<event>, h_<habit>.
// A reminder is a rule, not a fixed time: "1 day before" is worked out from the item's date each time, so it moves
// when the date moves — also when the date is changed in v1 or a repeating task moves on.
//   before  minutes before the item's time (a task without a time of day counts from 09:00; all-day events too)
//   at      'YYYY-MM-DDTHH:MM' — a fixed moment instead (custom)
//   time    'HH:MM' — habits: every planned day at this time, unless the day's amount is already reached
//   off     true = no reminder (also switches off the default deadline reminder for this item)
// Read state follows the account: everything that fired up to `readUntil` (ms) is read; `snoozeUntil` fires again.
import { addDays, findIn, occursOn, ymd } from './model.js?v=1.0.133';
import { plannedOn, amountOn, weekTotal } from './goals-model.js?v=1.0.133';
import { fromMin, isTime, minuteNow } from './helpers.js?v=1.0.133';

export const DAY_START = '09:00';
export const BEFORE_OPTIONS = [[0, 'At the time'], [15, '15 minutes before'], [60, '1 hour before'], [180, '3 hours before'], [1440, '1 day before'], [2880, '2 days before'], [10080, '1 week before']];
// "1 month before" (birthdays): stored as 43200 minutes, but fires on the same date one calendar month earlier
// (16 Jan → 16 Dec; 31 Mar → 28/29 Feb), at the item's time.
export const MONTH_BEFORE = 43200;
export const MONTH_OPTION = [MONTH_BEFORE, '1 month before'];
export function fireTime(day, time, before) {
  if (before !== MONTH_BEFORE) return toMs(`${day}T${time}`) - before * 6e4;
  const [y, m, d] = day.split('-').map(Number);
  const last = new Date(y, m - 1, 0).getDate(); // days in the month before
  const [h, mi] = time.split(':').map(Number);
  return new Date(y, m - 2, Math.min(d, last), h, mi).getTime();
}
export const LOOKBACK_DAYS = 7;   // missed reminders older than this are dropped
export const remId = (kind, id) => `${kind[0]}_${id}`;
const okAt = (s) => (typeof s === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s) ? s : '');
const okTime = (s) => (isTime(s) ? s : '');

export function normReminder(r, now = Date.now()) {
  const kind = ['task', 'event', 'habit'].includes(r.kind) ? r.kind : 'task';
  const before = r.before === null || r.before === '' || r.before === undefined ? null : Math.max(0, Math.min(60 * 24 * 60, Math.round(+r.before) || 0));
  return {
    id: String(r.id || remId(kind, r.target)), kind, target: String(r.target || ''),
    before, at: okAt(r.at), time: okTime(r.time), off: !!r.off, auto: !!r.auto,
    readUntil: +r.readUntil || 0, snoozeUntil: +r.snoozeUntil || 0,
    created: +r.created || now, updated: +r.updated || now,
  };
}
// Local time 'YYYY-MM-DDTHH:MM' ↔ ms.
export const toMs = (s) => { const [d, t] = s.split('T'); const [y, m, dd] = d.split('-').map(Number); const [h, mi] = t.split(':').map(Number); return new Date(y, m - 1, dd, h, mi).getTime(); };
export const fromMs = (ms) => { const d = new Date(ms); return `${ymd(d)}T${fromMin(minuteNow(d))}`; };
const dayOf = (ms) => fromMs(ms).slice(0, 10);

// The reminder that applies to a task: its own, or the default deadline reminder (`auto`) when it has a deadline.
export function taskReminder(t, byId, defaultBefore) {
  const own = byId.get(remId('task', t.id));
  if (own && own.off) return null;
  if (own && !own.auto) return own;
  // the default reminder (its read state may be stored): follows the current default and needs a deadline
  if (own && own.auto) return t.due && defaultBefore !== null && defaultBefore !== undefined ? { ...own, before: defaultBefore, at: '' } : null;
  if (!t.due || defaultBefore === null || defaultBefore === undefined) return null;
  // It counts from the moment the task was made: like every new rule, it does not fire for moments before that. (It must be a
  // real time: normReminder turns 0 into now, and then it would never fire.)
  return normReminder({ id: remId('task', t.id), kind: 'task', target: t.id, before: defaultBefore, auto: true, created: t.created });
}

// Every moment the reminder fires between `from` and `to` (ms), oldest first.
// ctx = { tasks, events, goals, times, logs } (the store).
export function fireTimes(r, ctx, from, to) {
  if (r.off) return [];
  const out = [];
  const push = (ms) => { if (ms >= from && ms <= to) out.push(ms); };
  if (r.kind === 'task') {
    const t = findIn(ctx.tasks, r.target);
    if (!t || t.status !== 'active') return [];
    if (r.at) push(toMs(r.at));
    else if (r.before !== null) {
      const day = t.due || t.date; if (!day) return [];
      const time = (ctx.times[t.id] && ctx.times[t.id].start) || DAY_START;
      push(fireTime(day, time, r.before));
    }
  } else if (r.kind === 'event') {
    const e = findIn(ctx.events, r.target);
    if (!e || e.status === 'deleted') return [];
    if (r.at) push(toMs(r.at));
    else if (r.before !== null) {
      // occurrences whose fire time can fall inside the window
      const span = Math.ceil(r.before / 1440) + 1;
      for (let d = addDays(dayOf(from), -1); d <= addDays(dayOf(to), span); d = addDays(d, 1)) {
        if (occursOn(e, d)) push(fireTime(d, e.start || DAY_START, r.before));
      }
    }
  } else if (r.kind === 'habit') {
    const h = findIn(ctx.goals, r.target);
    if (!h || h.state !== 'active' || !r.time) return [];
    for (let d = dayOf(from); d <= dayOf(to); d = addDays(d, 1)) {
      if ((h.start && d < h.start) || !plannedOn(h, d)) continue;
      const have = h.per === 'week' ? weekTotal(h, ctx.logs, d) : amountOn(ctx.logs, h.id, d);
      if (have >= h.target) continue; // already done that day (or week)
      push(toMs(`${d}T${r.time}`));
    }
  }
  if (r.snoozeUntil) push(r.snoozeUntil);
  return out.sort((a, b) => a - b);
}

// Where a reminder stands at `now`: the last time it fired (if unread), and the next time it will.
//   since: nothing that fired before this moment counts (default reminders: before v2 started reminding)
export function status(r, ctx, now, since = 0) {
  const lookFrom = Math.max(now - LOOKBACK_DAYS * 864e5, r.created || 0, since);
  const past = fireTimes(r, ctx, lookFrom, now);
  const snoozed = r.snoozeUntil > now;
  const last = past.length ? past[past.length - 1] : 0;
  const unread = !snoozed && last > r.readUntil ? last : 0;
  const next = snoozed ? r.snoozeUntil : (fireTimes(r, ctx, now + 1, now + 30 * 864e5)[0] || 0);
  return { unread, next, lastRead: last && last <= r.readUntil ? last : 0, snoozed };
}

// All reminders that apply now: own documents + default deadline reminders. Each with its item and status.
export function allReminders(ctx, now, { defaultBefore = 1440, since = 0 } = {}) {
  const byId = new Map(ctx.reminders.map((r) => [r.id, r]));
  const list = [];
  ctx.tasks.forEach((t) => {
    if (t.status !== 'active') return;
    const r = taskReminder(t, byId, defaultBefore);
    if (r) list.push({ r, item: t, kind: 'task', st: status(r, ctx, now, r.auto ? since : 0) });
  });
  ctx.reminders.forEach((r) => {
    if (r.off || r.kind === 'task') return;
    const item = findIn(r.kind === 'event' ? ctx.events : ctx.goals, r.target);
    if (item && (r.kind === 'event' ? item.status !== 'deleted' : item.state === 'active')) list.push({ r, item, kind: r.kind, st: status(r, ctx, now, 0) });
  });
  return list;
}
// What a reminder field shows for an item: '' (none), a number of minutes before, or 'at'.
export function choiceOf(r) { if (!r || r.off) return ''; if (r.at) return 'at'; return r.before === null ? '' : String(r.before); }
