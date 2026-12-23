// Quick add. It started as a copy of v1 and understands everything that v1 does:
//   "Essay due fri #uni", "Standup every weekday", "Read 20.11".
// v2 adds times of day: "Gym tomorrow 17:00", "6pm", "at 5", "mon 10-11". Pure: pass `today` and the folders in.
import { ymd, parseD, addDays, addMonths, makeSpec, repeatLabel } from './model.js?v=1.0.81';
import { to24 } from './timepick.js?v=1.0.81';

const WDS = { sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3, thursday: 4, thu: 4, thur: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6 };
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
const MON_RE = '(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\\.?';
const DATE_EXPR = [
  'today', 'tonight', 'tomorrow', 'tmrw?', 'next week', 'next month', 'this weekend', 'weekend',
  '(?:next\\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues|tue|wed|thurs|thur|thu|fri|sat|sun)',
  'in\\s+\\d{1,3}\\s*(?:days?|d|weeks?|w|months?)',
  '\\d{4}-\\d{2}-\\d{2}',
  '\\d{1,2}[./]\\d{1,2}(?:[./](?:\\d{4}|\\d{2}))?\\.?',
  '\\d{1,2}\\.?\\s+' + MON_RE,
  MON_RE + '\\s+\\d{1,2}',
].join('|');
const DATE_SRC = '(^|\\s)((?:(due|by|deadline|until|till|before|on|for|do)\\s+)?(' + DATE_EXPR + '))(?=$|[\\s,;!?])';
const WEAK = /^(?:mon|tues|tue|wed|thurs|thur|thu|fri|sat|sun|\d{1,2}[./]\d{1,2}\.?)$/i;
const REPEAT_SRC = '(^|\\s)((?:every|each)\\s+(?:(\\d{1,3})\\s+)?(days?|weekdays?|weeks?|months?|years?|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*(?:\\s*(?:,|and|&)\\s*(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*)*)|daily|weekly|monthly|yearly|annually)(?=\\s)';
/* ---------- times of day ----------
   Clear times count anywhere: "15:00", "9:30-9:45", "6pm", "6:30 p.m.", "6-8pm", "10-11:30".
   A dot needs "at" or am/pm ("at 17.30"), because "20.11" is a date (v1).
   A number alone is often a quantity ("read 9-10 pages", "look at 5 flats"), so it is a time only
     after "at":         "call Bob at 5", "dinner at 7 with Anna"
     after a day (range): "Meeting mon 10-11", "mon 10-11 team meeting"
   and the next word must not be the thing that is counted (see FOLLOW). At the start of the text any word may follow
   ("tomorrow at 5 pick up kids"), but a range must then start at 7 or later ("every day 2-3 glasses of water").
   Which half of the day: 1–6 are in the afternoon ("at 5" = 17:00), 7–12 stay as typed. A zero in front ("at 05"),
   minutes ("5:30") or a 24-hour end ("6-14") keep the typed hour. "tonight" is always the evening. */
const CLOCK = '(\\d{1,2})(?:([:.])([0-5]\\d))?(?:\\s*([ap])\\.?m\\.?|h)?';
const STOP = '(?=$|[\\s,;!?])';
const ONE_RE = new RegExp('(at\\s+)?' + CLOCK + STOP, 'iy');
const RANGE_RE = new RegExp('(at\\s+)?' + CLOCK + '(\\s*)[-–](\\s*)' + CLOCK + STOP, 'iy');
const TIME = '\u0001', REPEAT = '\u0002'; // left in the text where a time or a repeat was, so its neighbours are known
const DAY = '(?:' + DATE_EXPR + '|' + REPEAT + ')';
const DAY_BEFORE = new RegExp('(?:^|\\s)' + DAY + ',?\\s*$', 'i');
const ONLY_DAY = new RegExp('^\\s*(?:(?:due|by|on|for|do)\\s+)?' + DAY + '?,?\\s*$', 'i');
const FOLLOW = new RegExp('^\\s*(?:$|[,;!?(@' + REPEAT + ']|[-–]\\s|(?:with|in|on|for|by|from|near|about|after|before|via)\\s|(?:and|to|at)\\s+(?!\\d)|(?:(?:due|deadline|until|till)\\s+)?(?:' + DATE_EXPR + ')' + STOP + ')', 'i');
const MONTH_NEXT = new RegExp('^\\s*' + MON_RE + STOP, 'i'); // "sun 16-18 dec" are days
const EVENING = 18 * 60;

const clock = (h, min, ap) => (h === undefined ? null : { h: +h, min: min === undefined ? null : +min, ap: ap ? ap.toLowerCase() : '', zero: h[0] === '0', full: min !== undefined || !!ap });
const typedMin = (c) => c.h * 60 + (c.min || 0);
const halfDay = (c, ap) => { const h = to24(c.h, ap); return h === null ? null : h * 60 + (c.min || 0); };
const inDay = (m) => (m !== null && m < 24 * 60 ? m : null);
// The start in minutes; `b` is the end of a range, or null.
function startMin(a, b, tonight) {
  if (a.ap) return halfDay(a, a.ap);
  if (b && b.ap && !a.zero) { // "6-8pm", "5:30-7pm": the same half of the day if that fits, else the other one ("10-1pm")
    const end = halfDay(b, b.ap), same = halfDay(a, b.ap);
    return same !== null && same < end ? same : halfDay(a, b.ap === 'p' ? 'a' : 'p');
  }
  if (a.min !== null || a.zero) return inDay(typedMin(a));
  if (a.h === 0) return null;
  if (b && b.h > 12 && a.h < b.h) return typedMin(a);
  return inDay((a.h < (tonight ? 12 : 7) ? a.h + 12 : a.h) * 60);
}
// A match of ONE_RE or RANGE_RE → { start, minutes, badEnd, range } or null (not a time).
// clear: only times that need no help from the words around them.
function readTime(m, isRange, before, after, clear, tonight) {
  const at = !!m[1], a = clock(m[2], m[4], m[5]), b = isRange ? clock(m[8], m[10], m[11]) : null;
  const dots = m[3] === '.' || (isRange && !a.full && m[9] === '.');
  if (dots && !at && !a.ap && !(b && b.ap)) return null;
  const day = DAY_BEFORE.test(before);
  const helped = !MONTH_NEXT.test(after) && (FOLLOW.test(after) ? at || (isRange && day)
    : isRange ? ONLY_DAY.test(before) && (at || (day && a.h >= 7)) : at && (day || ONLY_DAY.test(before)));
  if (!isRange) { if (clear ? !a.full : !helped) return null; }
  else if (!a.full && !b.full) { if (clear || !helped || (a.h === b.h)) return null; }
  else if (!a.full || !b.full) {
    if ((m[6] || m[7]) && !helped) return null; // "Lesson 5 - 18:00", "18:00 - 20 people"
    if (!at && [a, b].some((c) => c.min !== null && !c.ap && c.min % 5)) return null; // "John 3:16-18"
  }
  const start = startMin(a, b, tonight); if (start === null) return null;
  if (!b) return { start, minutes: 60 };
  let end = b.ap ? halfDay(b, b.ap) : inDay(typedMin(b)); if (end === null) return null;
  const plain = a.min !== null && b.min !== null && !a.ap && !b.ap; // "15:00-14:00" is taken as it is
  if (end <= start && !plain && !b.ap) {
    if (b.h < 12 && end + 720 > start) end += 720; // "11-1", "9:30-1"
    else if (b.h === 12 && start > 720) end = 0;   // "8pm-12" is midnight
  }
  if (end > start) return { start, minutes: end - start, range: true };
  if (!a.full && !b.full && start < EVENING) return null; // "3-1" is a score, "22-2" is a night
  return { start, minutes: 60, badEnd: end, range: true };
}
function findTime(s) {
  const tonight = /\stonight(?=[\s,;!?])/i.test(s);
  for (const clear of [true, false]) {
    for (const gap of s.matchAll(/\s(?=\S)/g)) {
      const from = gap.index + 1;
      for (const re of [RANGE_RE, ONE_RE]) {
        re.lastIndex = from;
        const m = re.exec(s);
        const t = m && readTime(m, re === RANGE_RE, s.slice(0, from), s.slice(from + m[0].length), clear, tonight);
        if (t) return { ...t, from, len: m[0].length };
      }
    }
  }
  return null;
}

const nextWd = (today, wd, allowToday) => { let n = (wd - parseD(today).getDay() + 7) % 7; if (n === 0 && !allowToday) n = 7; return addDays(today, n); };
function checkDate(today, y, m, d, exact) {
  const t = parseD(today);
  const year = y ?? t.getFullYear();
  let dt = new Date(year, m, d);
  if (dt.getMonth() !== m || dt.getDate() !== d) return null;
  if (y == null && !exact && (t - dt) / 864e5 > 60) dt = new Date(year + 1, m, d); // "15.01" in November = next January
  return ymd(dt);
}
export function resolveDate(raw, today) {
  const s = raw.toLowerCase().replace(/\s+/g, ' ').trim();
  if (s === 'today' || s === 'tonight') return today;
  if (/^(tomorrow|tmrw?)$/.test(s)) return addDays(today, 1);
  if (s === 'next week') return nextWd(today, 1);
  if (s === 'next month') return addMonths(today, 1);
  if (s === 'weekend' || s === 'this weekend') return nextWd(today, 6, true);
  let m = s.match(/^(next )?([a-z]+)$/);
  if (m && WDS[m[2]] != null) {
    let d = nextWd(today, WDS[m[2]], !m[1]);
    const days = Math.round((parseD(d) - parseD(today)) / 864e5);
    if (m[1] && days < 7 && parseD(d).getDay() !== 0 && parseD(d) < parseD(nextWd(today, 1))) d = addDays(d, 7);
    return d;
  }
  m = s.match(/^in (\d+) ?(d|days?|w|weeks?|months?)$/);
  if (m) {
    const n = +m[1];
    if (m[2].startsWith('m')) return addMonths(today, n);
    return addDays(today, m[2].startsWith('w') ? n * 7 : n);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return checkDate(today, +s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), true);
  m = s.match(/^(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\.?$/);
  if (m) return checkDate(today, m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null, +m[2] - 1, +m[1]);
  m = s.match(/^(\d{1,2})\.? ([a-z]+)\.?$/) || s.match(/^([a-z]+)\.? (\d{1,2})$/);
  if (m) {
    const [day, mon] = /^\d/.test(m[1]) ? [+m[1], m[2]] : [+m[2], m[1]];
    const mi = MONTHS[mon.slice(0, 3)] ?? MONTHS[mon.slice(0, 4)];
    if (mi == null) return null;
    return checkDate(today, null, mi, day);
  }
  return null;
}
function repeatFrom(phrase, nStr, word) {
  const simple = { daily: '1d', weekly: '1w', monthly: '1m', yearly: '1y', annually: '1y' };
  if (simple[phrase.toLowerCase()]) return simple[phrase.toLowerCase()];
  const n = Math.max(1, +nStr || 1), w = word.toLowerCase();
  if (/^weekdays?$/.test(w)) return makeSpec(n, 'w', [1, 2, 3, 4, 5]);
  if (/^days?$/.test(w)) return n + 'd';
  if (/^weeks?$/.test(w)) return n + 'w';
  if (/^months?$/.test(w)) return n + 'm';
  if (/^years?$/.test(w)) return n + 'y';
  const days = w.split(/\s*(?:,|and|&)\s*/).map((x) => WDS[x] ?? WDS[x.slice(0, 3)]);
  if (days.some((d) => d == null)) return null;
  return makeSpec(n, 'w', days);
}
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

const noMarks = (x) => x.replace(/[\u0001\u0002]/g, ' ');
const NEXT_TO_TIME = /^,?\s*\u0001/, AFTER_TIME = /\u0001\s*$/;
// Returns { title, cat, unknownFolder, date, due, repeat, time: {start, minutes} | null, tokens,
//   event: { type, link } | null }, and badEnd: 'HH:MM' when the typed end is not after the start. `event` is set when
//   the text looks like an event: a time range ("15:00–16:00"), "online" / "offline", a link, or "bday" / "birthday".
export function parseQuick(text, { today, folders = [] }) {
  const out = { title: '', cat: null, unknownFolder: null, date: null, due: null, repeat: null, time: null, tokens: [], event: null };
  let s = ' ' + text.replace(/[\u0001\u0002]/g, '') + ' ';
  const cut = (start, len, mark = '') => { s = s.slice(0, start) + ' ' + (mark && mark + ' ') + s.slice(start + len); };
  let m;
  // folder: #name (also "#work/clients" for a sub-folder)
  const re = /(^|\s)#([^\s#]+)(?=\s)/g;
  if ((m = re.exec(s))) {
    const path = m[2].split('/').map((x) => x.replace(/[_-]+/g, ' ').trim().toLowerCase()).filter(Boolean);
    let parent = '';
    let hit = null;
    for (const part of path) {
      const pool = folders.filter((f) => (parent ? f.parent === parent : true));
      hit = pool.find((f) => f.name.toLowerCase() === part)
        || (pool.filter((f) => f.name.toLowerCase().startsWith(part)).length === 1 ? pool.find((f) => f.name.toLowerCase().startsWith(part)) : null);
      if (!hit) break;
      parent = hit.id;
    }
    if (hit) { out.cat = hit.id; out.tokens.push({ kind: 'folder', label: hit.name, folder: hit }); cut(m.index, m[0].length); }
    else out.unknownFolder = m[2]; // stays in the title; new folders are made in the Folders panel
  }
  // event hints
  let range = false, type = null, link = '';
  if ((m = /(^|\s)(https?:\/\/\S+)(?=\s)/i.exec(s))) { link = m[2]; type = 'online'; cut(m.index + m[1].length, m[2].length); }
  if ((m = /(^|\s)(online)(?=\s)/i.exec(s))) { type = 'online'; cut(m.index + m[1].length, m[2].length); }
  else if ((m = /(^|\s)(offline|in person)(?=\s)/i.exec(s))) { type = 'offline'; cut(m.index + m[1].length, m[2].length); }
  let bday = false;
  if ((m = /(^|\s)(b-?day|birthday)(?=\s)/i.exec(s))) { bday = true; type = 'birthday'; cut(m.index + m[1].length, m[2].length); }
  // repeat (before dates, so "every fri" is not read as a date); "every …" wins over a bare "weekly"
  const all = [];
  const reG = new RegExp(REPEAT_SRC, 'gi');
  while ((m = reG.exec(s))) { all.push(m); reG.lastIndex = m.index + m[0].length; }
  m = all.find((x) => /^(every|each)\s/i.test(x[2])) || all[0] || null;
  if (m) {
    const spec = repeatFrom(m[2], m[3], m[4] || '');
    if (spec) { out.repeat = spec; out.tokens.push({ kind: 'repeat', label: repeatLabel(spec) }); cut(m.index + m[1].length, m[2].length, REPEAT); }
  }
  // time of day
  const t = findTime(s);
  if (t) {
    const start = hhmm(t.start);
    out.time = { start, minutes: t.minutes };
    if (t.badEnd !== undefined) out.badEnd = hhmm(t.badEnd); // the end is not after the start: the preview says so
    range = !!t.range;
    out.tokens.push({ kind: 'time', label: range ? `${start}–${out.badEnd || hhmm(t.start + t.minutes)}` : start });
    cut(t.from, t.len, TIME);
  }
  // dates: "fri", "due 20.11", "next monday", "in 3 days"…
  const dateRe = new RegExp(DATE_SRC, 'gi');
  for (let guard = 0; guard < 6 && (out.date == null || out.due == null); guard++) {
    let found = null;
    // Second try, for "mon 10-11 team meeting": a weak word beside a time is a date, when there is no clearer one.
    for (const besideTime of [false, true]) {
      if (found || (besideTime && (!out.time || out.date != null))) break;
      dateRe.lastIndex = 0;
      while ((m = dateRe.exec(s))) {
        const phrase = m[2], prefix = (m[3] || '').toLowerCase(), expr = m[4], rest = s.slice(m.index + m[0].length);
        const isDue = ['due', 'by', 'deadline', 'until', 'till', 'before'].includes(prefix);
        const strong = prefix || noMarks(rest).trim() === '' || (besideTime && (NEXT_TO_TIME.test(rest) || AFTER_TIME.test(s.slice(0, m.index))));
        if (WEAK.test(expr) && !strong) continue; // "sun cream", "chapter 3.4" stay text
        if (isDue ? out.due != null : out.date != null) continue;
        const d = resolveDate(expr, today);
        if (!d) continue;
        found = { m, phrase, isDue, d };
        break;
      }
    }
    if (!found) break;
    if (found.isDue) out.due = found.d; else out.date = found.d;
    out.tokens.push({ kind: found.isDue ? 'deadline' : 'date', date: found.d });
    cut(found.m.index + found.m[1].length, found.phrase.length);
  }
  s = s.replace(/^[\s\u0002]*\u0001\s*[,;]/, ' ').replace(/\s*\u0001\s*(?=[,;!?])/, ''); // "Call 15:00, then Eva" → "Call, then Eva"
  out.title = noMarks(s).replace(/\s+/g, ' ').trim();
  if (bday) out.title = /birthday/i.test(out.title) || !out.title ? out.title || 'Birthday' : out.title.replace(/[’']s$/i, '') + '’s birthday';
  if (type || range) out.event = { type: type || 'offline', link };
  return out;
}
