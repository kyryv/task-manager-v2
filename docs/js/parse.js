// Quick add, ported from v1 so typing works the same in both versions:
//   "Essay due fri #uni", "Gym tomorrow 17:00", "Standup every weekday 09:30-09:45", "Read 20.11".
// v2 adds times of day ("15:00", "15:00–16:00"). Pure: pass `today` and the folders in.
import { ymd, parseD, addDays, makeSpec, repeatLabel } from './model.js?v=1.0.80';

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
// "15:00", "9:30", "15:00-16:00", "15:00–16:00", "at 15:00", "at 17.30". A dot needs "at": "20.11" is a date (v1).
const TIME_RE = /(^|\s)((?:at\s+)?([01]?\d|2[0-3])([:.])([0-5]\d)(?:\s*[-–]\s*([01]?\d|2[0-3])[:.]([0-5]\d))?)(?=\s)/gi;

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
  if (s === 'next month') { const d = parseD(today); d.setMonth(d.getMonth() + 1); return ymd(d); }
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
    if (m[2].startsWith('m')) { const d = parseD(today); d.setMonth(d.getMonth() + n); return ymd(d); }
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
const hhmm = (h, m) => `${String(+h).padStart(2, '0')}:${m}`;
const minutesBetween = (a, b) => { const [ah, am] = a.split(':').map(Number), [bh, bm] = b.split(':').map(Number); return (bh * 60 + bm) - (ah * 60 + am); };

// Returns { title, cat, unknownFolder, date, due, repeat, time: {start, minutes} | null, tokens,
//   event: { type, link } | null }. `event` is set when the text looks like an event: a time range
//   ("15:00–16:00"), "online" / "offline", a link, or "bday" / "birthday".
export function parseQuick(text, { today, folders = [] }) {
  const out = { title: '', cat: null, unknownFolder: null, date: null, due: null, repeat: null, time: null, tokens: [], event: null };
  let s = ' ' + text + ' ';
  const cut = (start, len) => { s = s.slice(0, start) + ' ' + s.slice(start + len); };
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
    if (spec) { out.repeat = spec; out.tokens.push({ kind: 'repeat', label: repeatLabel(spec) }); cut(m.index + m[1].length, m[2].length); }
  }
  // time of day
  TIME_RE.lastIndex = 0;
  while ((m = TIME_RE.exec(s))) {
    if (m[4] === '.' && !/^at\s/i.test(m[2])) continue;
    const start = hhmm(m[3], m[5]);
    let minutes = 60;
    if (m[6] != null) { const mins = minutesBetween(start, hhmm(m[6], m[7])); if (mins > 0) minutes = mins; else out.badEnd = hhmm(m[6], m[7]); } // the end is not after the start: the preview says so
    out.time = { start, minutes };
    if (m[6] != null) range = true;
    out.tokens.push({ kind: 'time', label: m[6] != null ? `${start}–${hhmm(m[6], m[7])}` : start });
    cut(m.index + m[1].length, m[2].length);
    break;
  }
  // dates: "fri", "due 20.11", "next monday", "in 3 days"…
  const dateRe = new RegExp(DATE_SRC, 'gi');
  for (let guard = 0; guard < 6 && (out.date == null || out.due == null); guard++) {
    dateRe.lastIndex = 0;
    let found = null;
    while ((m = dateRe.exec(s))) {
      const phrase = m[2], prefix = (m[3] || '').toLowerCase(), expr = m[4];
      const isDue = ['due', 'by', 'deadline', 'until', 'till', 'before'].includes(prefix);
      const atEnd = s.slice(m.index + m[0].length).trim() === '';
      if (WEAK.test(expr) && !prefix && !atEnd) continue; // "sun cream", "chapter 3.4" stay text
      if (isDue ? out.due != null : out.date != null) continue;
      const d = resolveDate(expr, today);
      if (!d) continue;
      found = { m, phrase, isDue, d };
      break;
    }
    if (!found) break;
    if (found.isDue) out.due = found.d; else out.date = found.d;
    out.tokens.push({ kind: found.isDue ? 'deadline' : 'date', date: found.d });
    cut(found.m.index + found.m[1].length, found.phrase.length);
  }
  out.title = s.replace(/\s+/g, ' ').trim();
  if (bday) out.title = /birthday/i.test(out.title) || !out.title ? out.title || 'Birthday' : out.title.replace(/[’']s$/i, '') + '’s birthday';
  if (type || range) out.event = { type: type || 'offline', link };
  return out;
}
