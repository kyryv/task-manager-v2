// A change to some dates of a repeating event: only this one, this and later ones, or all (pure: no screen, no saving).
// A series is one record with a repeat rule, `skip` (days that are left out) and `until` (its last day). "Only this
// date" leaves the day out and makes a single event of it. "This and later dates" ends the series before that day and
// makes a second one. No date gets lost: every date is in one of the two records.
import { addDays, addMonths, daysBetween, isSeries, lastOnRule, makeSpec, moveTicks, nextDayOf, nextOnRule, normEvent, occursOn, onRule, parseD, parseSpec } from './model.js?v=1.0.123';

const weekday = (d) => parseD(d).getDay();
const monday = (d) => addDays(d, -((weekday(d) + 6) % 7));
const months = (a, b) => { const x = parseD(a), y = parseD(b); return (y.getFullYear() - x.getFullYear()) * 12 + y.getMonth() - x.getMonth(); };
const stepOf = (p) => p.n * (p.u === 'y' ? 12 : 1);
const monthly = (p) => p.u === 'm' || p.u === 'y';

// The last day on which the event happens, on or before `to`. '' = there is none.
export function lastDayOf(e, to) {
  const end = e.until && e.until < to ? e.until : to;
  for (let d = lastOnRule(e, end); d; d = d > e.date ? lastOnRule(e, addDays(d, -1)) : '') if (occursOn(e, d)) return d;
  return '';
}
const before = (e, day) => lastDayOf(e, addDays(day, -1));
const after = (e, day) => nextDayOf(e, addDays(day, 1));

// The date that an editor shows for an event: the one that was opened, else the next one, else the last one.
export function shownDay(e, day, today) {
  if (!isSeries(e)) return e.date;
  return day && occursOn(e, day) ? day : nextDayOf(e, today) || lastDayOf(e, e.until || today) || e.date;
}

// The rule after its date `from` has moved to `to` → { date, repeat, skip, until }, or null when the rule cannot say it.
// All dates move by the same step, also those that are left out. `whole`: `to` is where the first date goes (this and
// later dates). Without it, a step of a full period or more keeps the first week or month, so that no earlier date goes away.
export function movedRule(e, from, to, whole = false) {
  const p = parseSpec(e.repeat), full = daysBetween(from, to);
  const was = { date: e.date, repeat: e.repeat, skip: (e.skip || []).filter((d) => d !== to), until: e.until || '' };
  if (!full) return was;
  let date, repeat = e.repeat, move;
  if (p.u === 'd') {
    const by = whole ? full : full % p.n;
    date = addDays(e.date, by); move = (d) => addDays(d, by);
  } else if (p.u === 'w') {
    const a = weekday(from), b = weekday(to), days = p.days || [weekday(e.date)];
    if (!days.includes(a) || !days.includes(weekday(e.date))) return null; // its first date is not a day of the rule
    const weeks = daysBetween(monday(from), monday(to)) / 7, inWeek = !weeks || (!whole && weeks % p.n === 0);
    if (days.length > 1 && (!inWeek || (a !== b && days.includes(b)))) return null; // one day of several: only within its week
    const by = inWeek && !(days.length === 1 && Math.abs(full) < p.n * 7) ? full - weeks * 7 : full;
    move = (d) => (weekday(d) === a ? addDays(d, by) : d);
    if (days.length === 1) date = move(e.date);
    else {
      let first = e.date; while (weekday(first) !== a) first = nextOnRule(e, addDays(first, 1));
      const other = weekday(e.date) === a ? nextOnRule(e, addDays(e.date, 1)) : e.date;
      date = [move(first), other].sort()[0];
    }
    if (p.days) repeat = makeSpec(p.n, 'w', days.map((x) => (x === a ? b : x)));
  } else {
    const step = stepOf(p), at = months(e.date, to);
    const k = !whole && at % step === 0 && Math.abs(full) >= 28 * step ? at / step : months(e.date, from) / step;
    date = addMonths(to, -k * step);
    move = (d) => addMonths(date, Math.round(months(e.date, d) / step) * step);
  }
  const n = { date, repeat };
  if (!onRule(n, to)) return null;
  const skip = new Set((e.skip || []).filter((d) => onRule(e, d)).map(move));
  // At the two ends of the series the new rule can have days that no old date moved to. They are left out.
  const ruleDays = (x, a, b) => { const out = []; for (let d = nextOnRule(x, a); d && d <= b; d = nextOnRule(x, addDays(d, 1))) { out.push(d); if (!parseSpec(x.repeat)) break; } return out; };
  const extra = (a, b, lo, hi) => { const came = new Set(ruleDays(e, a, b).map(move)); ruleDays(n, lo, hi).forEach((d) => { if (!came.has(d)) skip.add(d); }); };
  let until = '';
  if (p.u === 'w') extra(e.date, addDays(e.date, 13), date, addDays(monday(date), 6));
  if (e.until) {
    const last = lastOnRule(e, e.until);
    until = p.u === 'w' ? ruleDays(e, addDays(last, -6), last).map(move).sort().pop() : move(last);
    if (p.u === 'w') extra(addDays(last, -13), last, monday(until) < date ? date : monday(until), until);
  }
  if (until && to > until) return null; // all dates in their own weeks would end before that day
  skip.delete(to);
  return { date, repeat, skip: [...skip].sort(), until };
}

// The part of a series that starts with `day`. A rule for day 31 must keep its 31: when `day` is on 28 February, the
// record starts on 31 January, and the days before `day` are left out.
function tail(e, day) {
  const p = parseSpec(e.repeat), skip = (e.skip || []).filter((d) => d >= day);
  let date = day;
  if (monthly(p) && parseD(day).getDate() !== parseD(e.date).getDate()) {
    for (let k = months(e.date, day) / stepOf(p) - 1; k >= 0; k--) {
      date = addMonths(e.date, k * stepOf(p)); skip.push(date);
      if (parseD(date).getDate() === parseD(e.date).getDate()) break;
    }
  }
  return { ...e, date, skip };
}
const head = (e, day) => ({ ...e, until: before(e, day), skip: (e.skip || []).filter((d) => d < day) });

// What to save when `patch` ({ date, start, end, repeat, type, status, … }; date = where `day` goes) changes `scope`
// ('one' | 'later' | 'all') of the series `e`. `id` = the id for a new record.
// → { events: [records], added: [ids of new ones], id, day: the record and the date that hold the change }, or null.
export function planChange(e, day, scope, patch, id, now = Date.now()) {
  if (!occursOn(e, day)) return null; // changed meanwhile, on another device
  const { date, ...rest } = patch, to = date || day, gone = rest.status === 'deleted', rule = 'repeat' in rest;
  const made = (rec, d, first = null) => (first
    ? { events: [normEvent({ ...first, updated: now }, now), ticked({ ...rec, id, created: now, updated: now }, d)], added: [id], id, day: d }
    : { events: [ticked({ ...rec, id: e.id, updated: now }, d)], added: [], id: e.id, day: d });
  const ticked = (rec, d) => moveTicks(e, normEvent(rec, now), day, d); // what is ready for `day` stays ready
  if (scope === 'one') {
    if (!before(e, day) && !after(e, day)) return made(gone ? { ...e, ...rest } : { ...e, repeat: '', ...rest, date: to }, to); // its only date
    return made({ ...e, repeat: '', ...rest, date: to }, to, { ...e, skip: [...(e.skip || []), day] });
  }
  const later = scope === 'later', base = later ? tail(e, day) : e;
  if (later && !before(e, day)) return null;
  const first = later ? head(e, day) : null;
  if (gone || rest.type === 'birthday') return made({ ...base, ...rest }, to, first);
  // Another rule: a new series starts on this day, a full one keeps its first date. No rule: only this day stays.
  if (rule) return made({ ...base, ...rest, date: later || !rest.repeat ? to : e.date }, to, first);
  if (later && to <= before(e, day)) return null; // it would start between the dates that stay
  const moved = movedRule(base, day, to, later) || (!later && !before(e, day) && movedRule(e, day, to, true)); // to a day before the series started
  return moved && made({ ...base, ...rest, ...moved }, to, first);
}

export const hasOtherDates = (e, day) => isSeries(e) && !!(before(e, day) || after(e, day));
// The choices that a change has; an empty `patch` = these dates become an event of their own. [] = nothing to ask: the event does not repeat, or the change is not about its dates.
export function scopesOf(e, day, patch) {
  if (!isSeries(e) || !occursOn(e, day)) return [];
  const rule = 'repeat' in patch, bday = patch.type === 'birthday';
  const early = !!before(e, day), late = !!after(e, day), keys = Object.keys(patch);
  if (bday) return ['all'];
  if (!early && !late) return rule ? ['all'] : ['one'];
  const time = ('start' in patch && patch.start !== e.start) || ('end' in patch && patch.end !== e.end) || ('endNext' in patch && (patch.endNext || '') !== (e.endNext || ''));
  if (keys.length && !rule && !time && !patch.status && !(patch.date && patch.date !== day)) return [];
  const same = !rule && !time && !patch.status && patch.date && patch.date !== day; // only the day changes
  const works = (s) => { const r = planChange(e, day, s, patch, 'new'); return !!r && !(same && s === 'all' && r.events[0].date === e.date && r.events[0].repeat === e.repeat); };
  return [!rule && 'one', early && (late || rule) && works('later') && 'later', keys.length && works('all') && 'all'].filter(Boolean);
}
