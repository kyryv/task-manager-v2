// Task Manager v2 — data model shared by every panel.
// Pure functions only (no browser or Firebase code), so they can be tested with Node.
// Task format and repeat rules are copied from v1 (docs/app.js in kyryv/task-manager) so both
// versions read and write exactly the same documents. See FIREBASE-HANDOFF.md, section 4.

/* ---------- ids ---------- */
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- dates (local calendar days as 'YYYY-MM-DD') ---------- */
const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseD = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const today0 = (now = new Date()) => new Date(now.getFullYear(), now.getMonth(), now.getDate());
export const todayStr = (now = new Date()) => ymd(today0(now));
export const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return ymd(d); };
export const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// One date format everywhere (design rule, board 06):
// today · tomorrow · yesterday · weekday for the next 6 days ("Thu") · otherwise "17 Dec".
// The year is added only when the date is more than ~6 months away or in an earlier year.
export function formatDay(s, today = todayStr()) {
  if (!s) return '';
  const n = daysBetween(today, s);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  const d = parseD(s);
  if (n > 1 && n < 7) return WEEKDAYS[d.getDay()];
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  const t = parseD(today);
  return d.getFullYear() < t.getFullYear() || n > 183 ? `${base} ${d.getFullYear()}` : base;
}
// Headings: "Mon 14 Dec".
export const formatHeading = (s) => { const d = parseD(s); return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };

/* ---------- repeat rules (identical to v1) ----------
   "1d" every day, "2w" every 2 weeks, "1m" monthly, "1y" yearly, "1w:1,4" weekly on Mon and Thu (0 = Sunday). */
export function parseSpec(s) {
  const m = /^(\d{1,3})([dwmy])(?::([0-6](?:,[0-6]){0,6}))?$/.exec(s || '');
  if (!m || +m[1] < 1) return null;
  return { n: +m[1], u: m[2], days: m[3] ? [...new Set(m[3].split(',').map(Number))] : null };
}
// The same day `n` months later; the last day of the month when that month is shorter (31 Jan → 28 Feb).
// `day` = the day of the month that is meant, if it is not the one in `s` (28 Feb for the 31st → 31 Mar).
export function addMonths(s, n, day = 0) {
  const d = parseD(s); day = day || d.getDate();
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
  t.setDate(Math.min(day, new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()));
  return ymd(t);
}
const weekStart = (s) => { const d = parseD(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };
// The first date after `from` that the rule lands on. `day`: see addMonths.
export function nextOcc(spec, from, day = 0) {
  const p = parseSpec(spec); if (!p) return null;
  if (p.u === 'd') return addDays(from, p.n);
  if (p.u === 'm') return addMonths(from, p.n, day);
  if (p.u === 'y') return addMonths(from, 12 * p.n, day);
  if (!p.days) return addDays(from, 7 * p.n);
  const w0 = weekStart(from);
  for (let i = 1; i <= 7 * p.n + 7; i++) {
    const c = addDays(from, i);
    const wk = Math.round((weekStart(c) - w0) / (7 * 864e5));
    if (p.days.includes(parseD(c).getDay()) && wk % p.n === 0) return c;
  }
  return addDays(from, 7 * p.n);
}
export const makeSpec = (n, u, days) => n + u + (u === 'w' && days && days.length ? ':' + [...days].sort((a, b) => a - b).join(',') : '');
// The first day on or after `from` that a rule with weekdays can start on: "1w:1" from a Wednesday → next Monday.
export function firstOcc(spec, from) {
  const p = parseSpec(spec);
  if (p && p.days) for (let i = 0; i < 7; i++) { const c = addDays(from, i); if (p.days.includes(parseD(c).getDay())) return c; }
  return from;
}
// The day a typed item gets. Without a date in the text it is `day` ('' = "no date"), but a repeating item always has
// a day and starts on a day of its rule. The preview and the saved item both use this, so they cannot differ.
export const typedDay = (p, day, today) => p.date || p.due || (p.repeat ? firstOcc(p.repeat, day || today) : day);
export function repeatLabel(s) {
  const p = parseSpec(s); if (!p) return '';
  const U = { d: ['day', 'days'], w: ['week', 'weeks'], m: ['month', 'months'], y: ['year', 'years'] }[p.u];
  if (p.u === 'w' && p.days) {
    const sorted = [...p.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    const txt = sorted.join(',') === '1,2,3,4,5' ? 'weekday' : sorted.length === 7 ? 'day' : sorted.map((d) => WEEKDAYS[d]).join(', ');
    return p.n === 1 ? 'every ' + txt : 'every ' + p.n + ' weeks on ' + txt;
  }
  return p.n === 1 ? (p.u === 'd' ? 'daily' : 'every ' + U[0]) : 'every ' + p.n + ' ' + U[1];
}
// A monthly task for the 31st is on the 28th in February. Its task record cannot say that the 31st is meant (its fields
// are v1's), so a small v2 record does: { day: 31, at: '2027-02-28' }. It counts only while the task is still on the day
// `at`. If someone picks another day, or v1 moves the task, the record is simply out of date.
export function normMonthDay(v) {
  return v && Number.isInteger(v.day) && v.day >= 29 && v.day <= 31 && isDay(v.at) ? { day: v.day, at: v.at } : null;
}
export function meantDay(t, rec) {
  const p = parseSpec(t.repeat), from = t.date || t.due;
  if (!rec || !p || (p.u !== 'm' && p.u !== 'y') || rec.at !== from) return 0;
  const d = parseD(from), last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return d.getDate() === last && rec.day > last ? rec.day : 0;
}
// The record that a task needs when it moves on to the day `next` of a shorter month, or null.
export function newMonthDay(t, rec, next) {
  const p = parseSpec(t.repeat), from = t.date || t.due;
  if (!p || (p.u !== 'm' && p.u !== 'y') || !from || !next) return null;
  const day = meantDay(t, rec) || parseD(from).getDate();
  return day > parseD(next).getDate() ? { day, at: next } : null;
}
// Completing a repeating task moves it one step after its current date (v1 rule: each missed day comes back once).
export function advance(t, today = todayStr(), rec = null) {
  const anchor = t.date || t.due || today;
  const next = nextOcc(t.repeat, anchor, meantDay(t, rec));
  const out = {};
  if (t.kind === 'count') out.count = 0;
  if (t.date) { out.date = next; if (t.due) out.due = addDays(t.due, daysBetween(t.date, next)); }
  else if (t.due) out.due = next;
  else out.date = next;
  return out;
}
// The later dates of repeating tasks: a task is one document with one date, and completing it moves it on (advance).
// So on a day after that date it is only expected. field = 'date' or 'due', whichever falls on the day.
export function laterRepeats(tasks, day, monthDays = {}) {
  const lands = (spec, from, meant) => {
    if (!from || from >= day) return false;
    const p = parseSpec(spec);
    if (p.u === 'd') return daysBetween(from, day) % p.n === 0;
    let d = from;
    while (d < day) d = nextOcc(spec, d, meant);
    return d === day;
  };
  const out = [];
  for (const t of tasks) {
    if (!isActive(t) || !parseSpec(t.repeat)) continue;
    const from = t.date || t.due;
    if (lands(t.repeat, from, from && (meantDay(t, monthDays[t.id]) || parseD(from).getDate()))) out.push({ t, field: t.date ? 'date' : 'due' });
    else if (t.date && t.due) { // the deadline keeps its distance from the planned day
      const gap = daysBetween(t.date, t.due);
      if (gap && t.due < day && laterRepeats([{ ...t, due: '' }], addDays(day, -gap), monthDays).length) out.push({ t, field: 'due' });
    }
  }
  return out;
}
// Skipping missed days: a new round of a repeating task, on the first date of its rule from today on. Like advance(),
// but as many steps as needed. Months and years count from the task's own date, so the 31st does not drift to the 28th.
export function skipMissed(t, today = todayStr(), rec = null) {
  const p = parseSpec(t.repeat), from = t.date || t.due;
  if (!p || !from) return null;
  const gap = t.date && t.due ? daysBetween(t.date, t.due) : 0;
  const ok = (d) => d >= today && addDays(d, gap) >= today;
  let next = from;
  for (let k = 1; !ok(next); k++) next = p.u === 'm' || p.u === 'y' ? addMonths(from, k * p.n * (p.u === 'y' ? 12 : 1), meantDay(t, rec)) : nextOcc(t.repeat, next);
  return { ...(t.kind === 'count' ? { count: 0 } : {}), ...(t.date ? { date: next } : {}), ...(t.due ? { due: t.date ? addDays(next, gap) : next } : {}) };
}
// Everything that changes with it: the steps start again, as after completing. No copy goes to Done.
export function skipChanges(t, tasks, { now = Date.now(), today = todayStr(), rec = null } = {}) {
  const to = skipMissed(t, today, rec); if (!to) return [];
  return [{ ...t, ...to, updated: now }, ...tasks.filter((k) => k.parent === t.id && k.status === 'done').map((k) => ({ ...k, status: 'active', closedAt: 0, updated: now }))];
}

// What completing a task changes (v1 rules). Returns the new versions of every task that changes.
// Not repeating: the task is done. Repeating: a done copy is kept for history (new id, no repeat, no parent),
// the task moves one step on, a count goal restarts at 0, and its done steps become active again.
// withSteps ("Complete all"): the open steps are done too. For a repeating task they are open again for the next date.
// The copy's id says which date was completed: two devices that complete the same date make one record in Done, not two.
export function doneId(t, tasks) {
  const id = `${t.id}-${t.date || t.due}`;
  return (t.date || t.due) && id.length <= 200 && !tasks.some((x) => x.id === id) ? id : newId();
}
export function completeChanges(t, tasks, { now = Date.now(), today = todayStr(), id = () => doneId(t, tasks), rec = null, withSteps = false } = {}) {
  if (!t.repeat) return [t, ...(withSteps ? tasks.filter((k) => k.parent === t.id && k.status === 'active') : [])].map((k) => ({ ...k, status: 'done', closedAt: now, updated: now }));
  const copy = { ...t, id: id(), repeat: '', parent: '', status: 'done', closedAt: now, updated: now };
  const moved = { ...t, ...advance(t, today, rec), updated: now };
  const kids = tasks.filter((k) => k.parent === t.id && k.status === 'done').map((k) => ({ ...k, status: 'active', closedAt: 0, updated: now }));
  return [moved, copy, ...kids];
}

/* ---------- Undo ---------- */
// Undo puts back only the fields that the action changed. `before` and `after` are the item around the action, `now` is
// the item when Undo is pressed. Everything edited since then stays, such as a note.
// Pairs go back together: half a pair would give a date or time nobody chose (a day and a deadline, an end before its start).
const PAIRS = [['date', 'due'], ['start', 'end', 'endNext']];
// The fields that an Undo puts back.
export function undoKeys(before, after) {
  const back = new Set([...Object.keys(before), ...Object.keys(after)].filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])));
  PAIRS.forEach((p) => { if (p.some((k) => back.has(k))) p.forEach((k) => back.add(k)); });
  return [...back];
}
export function undoItem(before, after, now) {
  if (!after || !now) return { ...before };
  const back = undoKeys(before, after);
  const out = { ...now };
  back.forEach((k) => { if (k in before) out[k] = before[k]; else delete out[k]; });
  return out;
}

/* ---------- the day new items get, and midnight ---------- */
// The day shown in Day, but never a past one: the item would be late at once.
export const newItemDay = (selected, today) => (selected < today ? today : selected);
// The clock says `now` while the app still shows `today`. Day moves on if it showed today, and Calendar if it showed
// this month. A day or month the user picked stays.
export function dayChange({ today, selected, month }, now) {
  if (now === today) return {};
  if (selected !== today) return { today: now };
  const was = parseD(today), is = parseD(now);
  const thisMonth = month && month.y === was.getFullYear() && month.m === was.getMonth();
  return { today: now, selected: now, ...(thisMonth ? { month: { y: is.getFullYear(), m: is.getMonth() } } : {}) };
}

/* ---------- task format: exactly the 18 fields v1 writes ---------- */
export const TASK_FIELDS = ['id', 'title', 'desc', 'q', 'cat', 'date', 'due', 'repeat', 'kind', 'goal', 'count',
  'parent', 'subs', 'order', 'created', 'status', 'closedAt', 'updated'];

export function norm(t, now = Date.now()) {
  const okD = (s) => (typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) ? s : '');
  let date = okD(t.date);
  let due = okD(t.due);
  if (t.dateType === 'due' && date && !t.due) { due = date; date = ''; } // old format: one date with a type
  const q = +t.q;
  return {
    id: String(t.id),
    title: String(t.title || '').slice(0, 300),
    desc: typeof t.desc === 'string' ? t.desc.slice(0, 5000) : '',
    q: q >= 1 && q <= 4 ? q : 2,
    cat: t.cat != null ? String(t.cat) : t.tag ? String(t.tag) : '',
    date, due,
    repeat: typeof t.repeat === 'string' && parseSpec(t.repeat) ? t.repeat : '',
    kind: t.kind === 'count' ? 'count' : '',
    goal: Math.max(0, Math.round(+t.goal) || 0),
    count: Math.max(0, Math.round(+t.count) || 0),
    parent: t.parent ? String(t.parent) : '',
    subs: Array.isArray(t.subs)
      ? t.subs.filter((s) => s && typeof s.title === 'string' && s.title.trim())
        .map((s) => ({ id: s.id ? String(s.id) : newId(), title: s.title.slice(0, 300), done: !!s.done }))
      : [],
    order: Number.isFinite(+t.order) ? +t.order : +t.created || now,
    created: +t.created || now,
    status: t.status === 'done' || t.status === 'deleted' ? t.status : 'active',
    closedAt: +t.closedAt || 0,
    updated: +t.updated || now,
  };
}

/* ---------- folders (= v1 categories) ----------
   v1 stores { id, name, color }. v2 adds `parent` (sub-folders) and `icon`; v1 keeps unknown fields
   on category items when it saves, so these survive edits made in v1. */
export const DEFAULT_CATS = [
  { id: 'personal', name: 'Personal', color: '#86cf7a' },
  { id: 'work', name: 'Work', color: '#b58cf0' },
  { id: 'uni', name: 'Uni', color: '#f28fb8' },
];
const DEFAULT_ICON = { work: 'briefcase', uni: 'cap', personal: 'user' };
// The folder filter in the top bar: which chips fit into `room`? The others go behind "+3" (`more` wide).
// The chosen folder is always shown. → the positions of the chips to show
export function fitChips(widths, room, { more = 0, gap = 0, chosen = -1 } = {}) {
  const need = (list, rest) => list.reduce((n, i) => n + widths[i] + gap, 0) + (rest ? more + gap : 0) - gap;
  const show = widths.map((_, i) => i);
  while (show.length && need(show, show.length < widths.length) > room) {
    let at = show.length - 1;
    if (show[at] === chosen && at > 0) at--;
    show.splice(at, 1);
  }
  return show;
}
// What the app says about saving. `busy`: a change has not reached the database yet. `refused`: the database did not take it.
export function syncText({ online = true, loaded = true, fromCache = false, busy = false, refused = '', broken = false } = {}) {
  if (broken) return 'Not connected';
  if (refused) return 'Not saved yet — retrying';
  if (!online) return busy ? 'Offline · saved here' : 'Offline';
  if (busy && loaded) return 'Saving…';
  return fromCache || !loaded ? 'Loading…' : 'All saved';
}
// Why the database refused a change, for a code of Firestore.
export function refusedText(code) {
  if (/permission-denied|unauthenticated/.test(code)) return 'Your account may not save at the moment.';
  if (/resource-exhausted/.test(code)) return 'The database has reached its limit for today.';
  if (/invalid-argument/.test(code)) return 'The database cannot store one of the changes.';
  return 'The database did not accept the last change.';
}
// Day while the tasks have not arrived yet, or '' when they are there.
export function waitText({ loaded = true, sync = '', slow = false } = {}) {
  if (loaded) return '';
  if (sync === 'Not connected') return 'Your tasks could not be loaded.';
  if (/^Offline/.test(sync)) return 'No connection. Your tasks appear here when you are online again.';
  return slow ? 'Still loading your tasks. The connection is slow.' : 'Loading your tasks…';
}
// The part of the height that Day gets when nobody has moved the border: half. In a low window it gets up to 380 px, as
// long as Calendar keeps 250 px, so the tasks of today are on the screen below the deadlines.
export const dayShare = (height) => (height > 0 ? Math.max(0.5, Math.min(380 / height, 1 - 250 / height)) : 0.5);
// A web link as people type it: "meet.google.com/abc" gets https://. '' = empty, null = not a link.
export function webLink(text) {
  const s = String(text || '').trim();
  if (!s || /^https?:\/\/\S+$/i.test(s)) return s;
  return /^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)*\.\p{L}{2,}(:\d+)?([/?#]\S*)?$/u.test(s) ? 'https://' + s : null;
}
// The place of an event → its address in Google Maps, which searches for this text (on a phone, the Maps app can open it).
// A pasted web address, such as a shared map, is opened as it is. '' = no place.
export function mapLink(place) {
  const s = String(place || '').trim().replace(/\s+/g, ' ');
  if (!s || /^https?:\/\/\S+$/i.test(s)) return s;
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(s.toWellFormed ? s.toWellFormed() : s);
}
// A title holds 300 characters. The rest of a longer text goes to the notes → { title, rest }.
export const TITLE_MAX = 300, NOTES_MAX = 5000;
export function splitTitle(text) {
  const s = String(text || '').trim();
  if (s.length <= TITLE_MAX) return { title: s, rest: '' };
  const gap = s.lastIndexOf(' ', TITLE_MAX), at = gap > TITLE_MAX / 2 ? gap : TITLE_MAX;
  return { title: s.slice(0, at).trim(), rest: s.slice(at).trim() };
}
export function normCats(items) {
  const list = Array.isArray(items) ? items : DEFAULT_CATS;
  const ids = new Set(list.map((c) => String(c.id)));
  return list.filter((c) => c && c.id != null).map((c) => ({
    ...c, // keep fields we do not know about
    id: String(c.id),
    name: String(c.name || 'Folder').slice(0, 40),
    color: typeof c.color === 'string' ? c.color : '#93AEB7',
    parent: c.parent && ids.has(String(c.parent)) && String(c.parent) !== String(c.id) ? String(c.parent) : '',
    icon: typeof c.icon === 'string' && c.icon ? c.icon : DEFAULT_ICON[c.id] || 'folder',
  }));
}

/* ---------- statuses and counts: the one source every panel uses ---------- */
export const isActive = (t) => t.status === 'active';
export const isOverdue = (t, today = todayStr()) => isActive(t) && ((t.date && t.date < today) || (t.due && t.due < today));
export const isDueToday = (t, today = todayStr()) => isActive(t) && t.due === today && !isOverdue(t, today);
export const isToDoToday = (t, today = todayStr()) => isActive(t) && t.date === today && !isOverdue(t, today) && t.due !== today;
export const isDoneToday = (t, today = todayStr()) => t.status === 'done' && t.closedAt && ymd(new Date(t.closedAt)) === today;
// "Due today or tomorrow" — the only deadlines shown in yellow.
export const isDueSoon = (t, today = todayStr()) => isActive(t) && t.due && t.due >= today && t.due <= addDays(today, 1);

// Same rule as v1's Today header: deadlines after today, up to 7 days ahead (today's are already "Due today").
export function deadlinesNext7(tasks, today = todayStr()) {
  const end = addDays(today, 7);
  return tasks.filter((t) => isActive(t) && t.due && t.due > today && t.due <= end);
}

// The counter in Day also says what is late and what is due today, because that is more urgent.
export function deadlinesNear(tasks, today = todayStr()) {
  const open = tasks.filter((t) => isActive(t) && t.due);
  return { late: open.filter((t) => t.due < today), today: open.filter((t) => t.due === today), next: deadlinesNext7(tasks, today) };
}

/* ---------- the Day panel ---------- */
// Tasks with a time come first, earliest first. The others follow in the user's own order.
export const byTime = (times) => (a, b) => {
  const s = times[a.id]?.start || '', x = times[b.id]?.start || '';
  return (s ? 0 : 1) - (x ? 0 : 1) || s.localeCompare(x) || a.order - b.order || a.created - b.created;
};
// A deadline has one time of day: the moment it is due. A task (or a deadline that is planned for a day) has a start and an end.
export const isMoment = (t) => !!t.due && !t.date;
// Schedule items { s, e } in minutes: items that overlap (also through a third one) share the width, all others keep
// the full width. → the same items, earliest first, with `lane` (0, 1 …) and `lanes` (how many share the width)
export function shareWidth(items) {
  const list = items.slice().sort((a, b) => a.s - b.s || b.e - a.e);
  let group = [], ends = [], last = -1;
  const close = () => { group.forEach((it) => { it.lanes = ends.length; }); group = []; ends = []; };
  for (const it of list) {
    if (it.s >= last) { close(); last = -1; }
    let l = ends.findIndex((end) => end <= it.s);
    if (l < 0) l = ends.length;
    ends[l] = it.e; it.lane = l; last = Math.max(last, it.e);
    group.push(it);
  }
  close();
  return list;
}
// The schedule starts at `usual` o'clock, or earlier on a day with an earlier item.
// Slide over an empty time in the schedule: from the minute where the mouse was pressed to the minute where it is now, down or
// up → [start, end] in minutes, in steps of 15 and at least 15 long, between the first and the last minute of the schedule.
export function slideTimes(from, to, first, last, step = 15) {
  const snap = (m) => Math.max(first, Math.min(last, Math.round(m / step) * step));
  const a = snap(from), b = snap(to);
  if (a !== b) return [Math.min(a, b), Math.max(a, b)];
  return a + step > last || (to < from && a - step >= first) ? [a - step, a] : [a, a + step];
}
export const firstHourOf = (items, usual) => items.reduce((h, it) => Math.min(h, Math.floor(it.s / 60)), usual);
// Today in Day: a late deadline is urgent, an old plan is not. Together, `late` and `plans` hold every overdue task,
// except an old plan with a deadline today: that one is due today.
export function dayLists(tasks, today = todayStr()) {
  const open = tasks.filter(isActive);
  return {
    late: open.filter((t) => t.due && t.due < today),
    due: open.filter((t) => t.due === today),
    plans: open.filter((t) => t.date && t.date < today && !(t.due && t.due <= today)),
    todo: open.filter((t) => t.date === today && !(t.due && t.due <= today)),
  };
}
// Old plans that can move to today. A repeating task only if today is a day of its rule; otherwise a move would shift
// the rule itself (every Monday → every Wednesday), so it keeps its own "Skip to" button.
export const movableToToday = (tasks, today = todayStr(), monthDays = {}) => dayLists(tasks, today).plans.filter((t) => !t.repeat || (!t.due && skipMissed(t, today, monthDays[t.id])?.date === today));
// Open tasks without a day, for the first step on an empty day. Steps show with their main task.
export const withoutDay = (tasks, all = tasks) => tasks.filter((t) => isActive(t) && !t.date && !t.due && isRoot(t, all));

// This week, Monday to Sunday: what was finished, and what is still open up to Sunday (late items too).
// A repeating task counts once for each time it was completed, and once while it is open.
export function weekProgress(tasks, today = todayStr()) {
  const mon = ymd(weekStart(today)), sun = addDays(mon, 6);
  const day = (t) => ymd(new Date(t.closedAt));
  return {
    done: tasks.filter((t) => t.status === 'done' && t.closedAt && day(t) >= mon && day(t) <= sun).length,
    left: tasks.filter((t) => isActive(t) && [t.date, t.due].some((d) => d && d <= sun)).length,
  };
}
export function dayCounts(tasks, today = todayStr()) {
  return {
    overdue: tasks.filter((t) => isOverdue(t, today)).length,
    dueToday: tasks.filter((t) => isDueToday(t, today)).length,
    toDo: tasks.filter((t) => isToDoToday(t, today)).length,
    doneToday: tasks.filter((t) => isDoneToday(t, today)).length,
    deadlines7: deadlinesNext7(tasks, today).length,
  };
}

// A task's steps: tasks whose parent is that task (deleted ones do not count).
// Shown on its own in its folder: a main task, a step whose main task is gone, or an open step of a finished one.
export function isRoot(t, tasks) {
  if (!t.parent) return true;
  const p = tasks.find((x) => x.id === t.parent);
  return !p || p.status === 'deleted' || (p.status === 'done' && t.status === 'active');
}
export const stepsOf = (id, tasks) => tasks.filter((x) => x.parent === id && x.status !== 'deleted' && x.id !== id);
export function progressOf(t, tasks) {
  const steps = stepsOf(t.id, tasks);
  return { done: steps.filter((s) => s.status === 'done').length, all: steps.length };
}

/* ---------- events (v2 only: users/{uid}/events/{id}, v1 never reads them) ---------- */
export const EVENT_TYPES = ['online', 'offline', 'birthday'];
const isDay = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
const okTime = (s) => (typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : '');
// Exceptions of a series: `skip` = days on which it does not happen, `until` = its last possible day. Both are there
// only when they are used, so most records look as before. A series always keeps one day: `until` is never before
// `date`, or the event could not be seen anywhere.
const MAX_SKIP = 1000;
function exceptionsOf(e, date) {
  const out = {}, skip = [...new Set((Array.isArray(e.skip) ? e.skip : []).filter(isDay))].sort().slice(-MAX_SKIP);
  if (skip.length) out.skip = skip;
  if (isDay(e.until)) out.until = e.until < date ? date : e.until;
  return out;
}
// An event that ends on the next day: `end` stays '23:59' and `endNext` is the real end, for example '02:00' ('00:00' =
// exactly midnight). Older versions keep the field and show an end at 23:59. If they change the time so that `end` is
// another one, `endNext` no longer counts.
const LAST_MIN = '23:59';
const nextEnd = (start, end, v) => (start && end === LAST_MIN && okTime(v) && v <= start ? { endNext: v } : {});
const mins = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3);
const hm = (n) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
export const endOf = (e) => e.endNext || e.end; // as text
export const lengthOf = (e) => (!e.start || !e.end ? 60 : e.endNext ? 1440 - mins(e.start) + mins(e.endNext) : mins(e.end) - mins(e.start));
// The time fields of an event from `start` on, `minutes` long.
export function timeSpan(start, minutes) {
  const end = mins(start) + minutes;
  return end >= 1440 ? { start, end: LAST_MIN, endNext: hm(end - 1440) } : { start, end: hm(end), endNext: '' };
}
// … and of an event that now starts at `start` and keeps its length.
export const movedTime = (e, start) => timeSpan(start, lengthOf(e));
// A typed end. Not after the start = on the next day, but at most 12 hours: "13:00 to 2" is a typing mistake (14:00 was
// meant), and such mistakes always give more than 12 hours. → the time fields, or null
export const LONGEST_NIGHT = 12 * 60;
export function timesTo(start, end) {
  if (end > start) return { start, end, endNext: '' };
  const minutes = 1440 - mins(start) + mins(end);
  return minutes <= LONGEST_NIGHT ? timeSpan(start, minutes) : null;
}
// Events of the day before that still go on after midnight of `day`.
export const eventsInto = (events, day) => events.filter((e) => e.endNext && e.endNext !== '00:00' && occursOn(e, addDays(day, -1)))
  .sort((x, y) => x.endNext.localeCompare(y.endNext) || x.title.localeCompare(y.title));
// Fields that a newer version of v2 wrote. A tab that is still open with this version keeps them when it saves the
// event. Only short simple values: Firestore must be able to store them, also when they come from a backup file.
const EVENT_FIELDS = ['id', 'title', 'desc', 'type', 'date', 'start', 'end', 'endNext', 'place', 'link', 'cat', 'repeat', 'skip', 'until', 'status', 'created', 'updated'];
const simple = (v) => typeof v === 'boolean' || Number.isFinite(v) || (typeof v === 'string' && v.length <= 300);
const newerFields = (e) => Object.fromEntries(Object.entries(e).filter(([k, v]) => !EVENT_FIELDS.includes(k) && /^[a-z][a-zA-Z0-9]{0,29}$/.test(k) && simple(v) && !(isNeed(k) && !v)).slice(0, 40)); // more than versions before 1.0.124 write, so that nothing gets lost
/* What an event needs: "Register", "Bring a gift". Each one is a short text field of its own in the event, so two devices can
   add or tick different ones, and versions from 1.0.96 on, which do not know them, keep them.
     need<time and chance> = '<ticks>|<text>'     The names sort in the order in which they were added.
   ticks: 'x' = ready. An event with several dates (a birthday too) is ready for each date on its own: '2026-12-28,2027-01-04'. */
export const NEED_MAX = 200, NEEDS_MAX = 15; // versions before 1.0.124 keep at most 20 fields that they do not know
const DAYS_TICKED = 8; // the newest ones. With the text, the field stays under 300 characters
export const isNeed = (k) => /^need[a-z0-9]{6,24}$/.test(k);
const needOf = (v) => { const at = typeof v === 'string' ? v.indexOf('|') : -1; return at < 0 ? null : { ticks: v.slice(0, at).split(',').filter(Boolean), text: v.slice(at + 1) }; };
const needValue = (ticks, text) => `${ticks.join()}|${text}`;
export const needText = (text) => String(text).replace(/\s+/g, ' ').trim().slice(0, NEED_MAX).trim();
// New ones, in this order, as fields for an event.
export const newNeeds = (texts, now = Date.now()) => Object.fromEntries(texts.map(needText).filter(Boolean)
  .map((text, i) => [`need${(now + i).toString(36)}${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`, needValue([], text)]));
// → [{ key, text, done }] for the date `day` of the event
export const needsOf = (e, day) => Object.keys(e).filter(isNeed).sort().map((key) => ({ key, ...needOf(e[key]) })).filter((n) => n.text)
  .map(({ key, text, ticks }) => ({ key, text, done: e.repeat ? ticks.includes(day) : ticks.length > 0 }));
// How many are ready: { done, all }, or null when nothing is left to do for that day.
export function needsLeft(e, day, today = todayStr()) {
  const l = needsOf(e, day), done = l.filter((n) => n.done).length;
  return done < l.length && day >= today ? { done, all: l.length } : null;
}
// The field after a tick, or with another text.
export function tickedNeed(e, key, day, on) {
  const n = needOf(e[key]);
  return needValue(!e.repeat ? (on ? ['x'] : []) : [...n.ticks.filter((d) => isDay(d) && d !== day), ...(on ? [day] : [])].sort().slice(-DAYS_TICKED), n.text);
}
export const renamedNeed = (e, key, text) => needValue(needOf(e[key]).ticks, needText(text));
// The event `e` became `n`, and its date `day` is now `to`: the ticks go along.
export function moveTicks(e, n, day, to) {
  const by = daysBetween(day, to), out = { ...n };
  if (!e.repeat === !n.repeat && !(e.repeat && by)) return n;
  Object.keys(n).filter((k) => isNeed(k) && needOf(n[k])).forEach((k) => {
    const { ticks, text } = needOf(n[k]);
    out[k] = needValue(!n.repeat ? (ticks.includes(day) ? ['x'] : []) : !e.repeat ? (ticks.length ? [to] : [])
      : ticks.filter(isDay).map((d) => (n.type === 'birthday' ? d.slice(0, 4) + to.slice(4) : addDays(d, by))), text);
  });
  return out;
}

export function normEvent(e, now = Date.now()) {
  const type = EVENT_TYPES.includes(e.type) ? e.type : 'offline';
  const date = isDay(e.date) ? e.date : todayStr();
  const repeat = type === 'birthday' ? '1y' : (typeof e.repeat === 'string' && parseSpec(e.repeat) ? e.repeat : '');
  let start = type === 'birthday' ? '' : okTime(e.start);
  let end = start ? okTime(e.end) : '';
  if (end && end <= start) end = '';
  return {
    ...newerFields(e),
    id: String(e.id || newId()),
    title: String(e.title || '').slice(0, 300),
    desc: typeof e.desc === 'string' ? e.desc.slice(0, 5000) : '',
    type, date, start, end, ...nextEnd(start, end, e.endNext),
    place: typeof e.place === 'string' ? e.place.slice(0, 300) : '',
    link: typeof e.link === 'string' && /^https?:\/\//i.test(e.link) ? e.link.slice(0, 1000) : '',
    cat: type === 'birthday' ? '' : e.cat ? String(e.cat) : '', // birthdays stand on their own
    repeat,
    ...(repeat && type !== 'birthday' ? exceptionsOf(e, date) : {}),
    status: e.status === 'deleted' ? 'deleted' : 'active',
    created: +e.created || now,
    updated: +e.updated || now,
  };
}
// Does an event (with its repeat rule) happen on `day`?
// A change to its dates asks which ones: only this one, this and later ones, or all (series.js). A birthday is every
// year by nature: its date is changed for all years on purpose.
export const isSeries = (e) => !!e.repeat && e.type !== 'birthday';
const dayWithYear = (d, today) => formatHeading(d) + (d.slice(0, 4) === today.slice(0, 4) ? '' : ' ' + d.slice(0, 4));
// The dates of a series in words: "Repeats every week, first on Wed 16 Dec, last day Wed 13 Jan 2027. Not on Wed 30 Dec."
// Of the days that are left out, it names the next three; days that are over do not matter any more.
export function seriesText(e, today = todayStr()) {
  const on = (d) => dayWithYear(d, today), out = (e.skip || []).filter((d) => d >= today && d >= e.date && !(e.until && d > e.until));
  return `Repeats ${repeatLabel(e.repeat)}, first on ${on(nextDayOf(e, e.date) || e.date)}${e.until ? `, last day ${on(e.until)}` : ''}.`
    + (out.length ? ` Not on ${out.slice(0, 3).map(on).join(', ')}${out.length > 3 ? ` and ${out.length - 3} more` : ''}.` : '');
}
export const occursOn = (e, day) => e.status !== 'deleted' && !leftOut(e, day) && onRule(e, day);
const leftOut = (e, day) => (!!e.until && day > e.until) || (!!e.skip && e.skip.includes(day));
// The repeat rule alone, without the exceptions.
export function onRule(e, day) {
  if (day < e.date) return false;
  if (day === e.date) return true;
  const p = parseSpec(e.repeat);
  if (!p) return false;
  const a = parseD(e.date), b = parseD(day);
  if (p.u === 'd') return daysBetween(e.date, day) % p.n === 0;
  if (p.u === 'w') {
    const weeks = Math.round((weekStart(day) - weekStart(e.date)) / (7 * 864e5));
    if (weeks % p.n) return false;
    return p.days ? p.days.includes(b.getDay()) : b.getDay() === a.getDay();
  }
  const months = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  if (p.u === 'm' && months % p.n) return false;
  if (p.u === 'y' && (months % 12 || (months / 12) % p.n)) return false;
  // same day of the month; the 29th–31st fall on the month's last day when the month is shorter
  const last = new Date(b.getFullYear(), b.getMonth() + 1, 0).getDate();
  return b.getDate() === Math.min(a.getDate(), last);
}
// An event with a change. A day that the user picks as the date is a day of the event, also if it was left out before.
export function changedEvent(e, patch) {
  const n = { ...e, ...patch };
  if (patch.date && n.skip) n.skip = n.skip.filter((d) => d !== patch.date);
  if (n.type === 'birthday') n.repeat = '1y';
  return moveTicks(e, n, e.date, n.date);
}
// The first day of an event on or after `from`. '' = it is over.
export function nextDayOf(e, from) {
  if (e.status === 'deleted') return '';
  for (let d = nextOnRule(e, from); d && !(e.until && d > e.until); d = nextOnRule(e, addDays(d, 1))) if (!leftOut(e, d)) return d;
  return '';
}
export function nextOnRule(e, from) {
  if (e.date >= from) return e.date;
  const p = parseSpec(e.repeat); if (!p) return '';
  if (p.u === 'd') return addDays(e.date, Math.ceil(daysBetween(e.date, from) / p.n) * p.n);
  if (p.u === 'w') { for (let i = 0; i <= 7 * p.n + 7; i++) { const d = addDays(from, i); if (onRule(e, d)) return d; } return ''; }
  const step = p.n * (p.u === 'y' ? 12 : 1), a = parseD(e.date), b = parseD(from);
  for (let k = Math.floor(((b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth()) / step); ; k++) {
    const d = addMonths(e.date, k * step); // always from the first date: 31 Jan → 28 Feb → 31 Mar
    if (d >= from) return d;
  }
}
// The last day of the rule on or before `to`, '' = the series starts later.
export function lastOnRule(e, to) {
  if (to < e.date) return '';
  const p = parseSpec(e.repeat); if (!p) return e.date;
  if (p.u === 'd') return addDays(e.date, Math.floor(daysBetween(e.date, to) / p.n) * p.n);
  if (p.u === 'w') { for (let d = to; d > e.date; d = addDays(d, -1)) if (onRule(e, d)) return d; return e.date; }
  const step = p.n * (p.u === 'y' ? 12 : 1), a = parseD(e.date), b = parseD(to);
  for (let k = Math.floor(((b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth()) / step); k > 0; k--) { const d = addMonths(e.date, k * step); if (d <= to) return d; }
  return e.date;
}
// The events of a folder that are still to come, earliest first: [{ e, day }]
export const comingEvents = (events, cat, today = todayStr()) => events.filter((e) => e.cat === cat).map((e) => ({ e, day: nextDayOf(e, today) }))
  .filter((x) => x.day).sort((x, y) => (x.day + x.e.start).localeCompare(y.day + y.e.start) || x.e.title.localeCompare(y.e.title));

/* ---------- "Delete forever" ---------- */
// What else is stored for these items and goes with them: ids of times, amounts, reminders and quest details.
// kind: 'task' | 'event' | 'habit'. A quest is a task with a goal document of the same id; steps are items of their own.
export function recordsOf(kind, ids, st) {
  const own = new Set(ids);
  return {
    times: kind === 'task' ? Object.keys(st.times).filter((id) => own.has(id)) : [],
    monthDays: kind === 'task' ? Object.keys(st.monthDays || {}).filter((id) => own.has(id)) : [],
    logs: kind === 'event' ? [] : Object.keys(st.logs).filter((k) => own.has(k.slice(0, k.lastIndexOf('_')))),
    reminders: st.reminders.filter((r) => r.kind === kind && own.has(r.target)).map((r) => r.id),
    goals: kind === 'task' ? st.goals.filter((g) => g.type === 'quest' && own.has(g.id)).map((g) => g.id) : [],
  };
}

// Events on a day: all-day first, then by start time.
export function eventsOn(events, day) {
  return events.filter((e) => occursOn(e, day))
    .sort((x, y) => (x.start ? 1 : 0) - (y.start ? 1 : 0) || x.start.localeCompare(y.start) || x.title.localeCompare(y.title));
}

/* ---------- calendar ---------- */
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// Day strings for a month view, weeks starting on Monday: 5 or 6 full weeks.
export function monthGrid(year, month) {
  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - ((first.getDay() + 6) % 7));
  const last = new Date(year, month + 1, 0);
  const lastCell = new Date(year, month + 1, 0 + (7 - ((last.getDay() + 6) % 7)) - 1);
  const out = [];
  for (let d = new Date(start); d <= lastCell; d.setDate(d.getDate() + 1)) out.push(ymd(d));
  return out;
}
// Markers for one calendar day. Past days show only what is still open there (= overdue).
export function dayMarkers(tasks, day, today = todayStr()) {
  const open = tasks.filter(isActive);
  if (day < today) {
    return { overdue: open.filter((t) => t.date === day || t.due === day).length, tasks: 0, deadlines: 0, soon: false };
  }
  const deadlines = open.filter((t) => t.due === day).length;
  return {
    overdue: 0,
    tasks: open.filter((t) => t.date === day && t.due !== day).length,
    deadlines,
    soon: deadlines > 0 && day <= addDays(today, 1),
  };
}

// "Open tasks" in a folder = main tasks that are not done or deleted (steps count inside their task).
export const openTasksIn = (catId, tasks) => tasks.filter((t) => isActive(t) && t.cat === catId && !t.parent).length;

// The open tasks and quests that can take `id` as a step: never itself, one of its own steps, or a quest that counts a number.
// The one it is in now is always there, also when it is done.
export function homesFor(id, tasks) {
  const own = new Set([id]), t = tasks.find((x) => x.id === id);
  for (let more = true; more;) { more = false; tasks.forEach((x) => { if (own.has(x.parent) && !own.has(x.id)) { own.add(x.id); more = true; } }); }
  return tasks.filter((x) => !own.has(x.id) && ((x.status === 'active' && x.kind !== 'count') || (t && x.id === t.parent)));
}
// The day that a key leads to in the calendar, '' for other keys. Weeks start on Monday; a month that is too short ends the move on its last day.
export function moveDay(day, key) {
  const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }, d = parseD(day), wd = (d.getDay() + 6) % 7;
  if (steps[key]) return addDays(day, steps[key]);
  if (key === 'Home') return addDays(day, -wd);
  if (key === 'End') return addDays(day, 6 - wd);
  if (key !== 'PageUp' && key !== 'PageDown') return '';
  const y = d.getFullYear(), m = d.getMonth() + (key === 'PageUp' ? -1 : 1);
  return ymd(new Date(y, m, Math.min(d.getDate(), new Date(y, m + 1, 0).getDate())));
}

/* ---------- Czech public holidays (státní a ostatní svátky; Good Friday and Easter Monday move with Easter) ---------- */
// Easter Sunday, Gregorian calendar (Meeus / Jones / Butcher).
export function easterSunday(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return ymd(new Date(y, month - 1, day));
}
const CZ_FIXED = [
  ['01-01', 'New Year’s Day · Czech State Restoration Day'], ['05-01', 'Labour Day'], ['05-08', 'Liberation Day'],
  ['07-05', 'Saints Cyril and Methodius Day'], ['07-06', 'Jan Hus Day'], ['09-28', 'St Wenceslas Day · Czech Statehood Day'],
  ['10-28', 'Independent Czechoslovak State Day'], ['11-17', 'Struggle for Freedom and Democracy Day'],
  ['12-24', 'Christmas Eve'], ['12-25', 'Christmas Day'], ['12-26', 'St Stephen’s Day'],
];
const holidayCache = new Map();
export function czechHolidays(y) {
  if (!holidayCache.has(y)) {
    const easter = easterSunday(y);
    const list = CZ_FIXED.map(([md, title]) => ({ date: `${y}-${md}`, title }))
      .concat([{ date: addDays(easter, -2), title: 'Good Friday' }, { date: addDays(easter, 1), title: 'Easter Monday' }])
      .sort((a, b) => a.date.localeCompare(b.date));
    holidayCache.set(y, list);
  }
  return holidayCache.get(y);
}
export const holidaysOn = (day) => czechHolidays(+day.slice(0, 4)).filter((h) => h.date === day);
