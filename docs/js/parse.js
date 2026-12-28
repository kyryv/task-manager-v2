// Quick add. It started as a copy of v1 and understands everything that v1 does:
//   "Essay due fri #uni", "Standup every weekday", "Read 20.11".
// v2 adds times of day ("Gym tomorrow 17:00", "6pm", "at 5", "mon 10-11"), more dates ("day after tomorrow", "28th",
// "15 jan 2028"), more repeats ("every mon wed fri", "every other tuesday", "1st of every month") and events.
// Pure: pass `today` and the folders in.
import { ymd, parseD, addDays, addMonths, daysBetween, makeSpec, repeatLabel, firstOcc, LONGEST_NIGHT } from './model.js?v=1.0.123';
import { to24 } from './timepick.js?v=1.0.123';

const WDS = { sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, tues: 2, wednesday: 3, wed: 3, thursday: 4, thu: 4, thur: 4, thurs: 4, friday: 5, fri: 5, saturday: 6, sat: 6 };
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
const MON_RE = '(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\\.?';
const TH = '(?:st|nd|rd|th)', YEAR = '(?:,?\\s+20[2-9]\\d)?';
const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
const NUM_RE = '(?:\\d{1,3}|two|three|four|five|six|seven|eight|nine|ten|twelve)';
const DATE_EXPR = [
  '(?:the\\s+)?day after tomorrow', 'today', 'tonight', 'tomorrow', 'tmrw?', 'next week', 'next month', 'this weekend', '(?:(?:at|on|over)\\s+the\\s+)?weekend',
  '(?:(?:next|this)\\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues|tue|wed|thurs|thur|thu|fri|sat|sun)',
  'in\\s+' + NUM_RE + '\\s*(?:days?|d|weeks?|w|months?)', 'in\\s+(?:an?|one)\\s+(?:week|month)',
  '(?:at\\s+)?(?:the\\s+)?end\\s+of\\s+(?:the\\s+|this\\s+|next\\s+)?(?:day|week|month|year)', 'eo[dwmy]', '(?:the\\s+)?last\\s+day\\s+of\\s+(?:the|this|next)\\s+month',
  '\\d{4}-\\d{2}-\\d{2}',
  '\\d{1,2}[./]\\d{1,2}(?:[./](?:\\d{4}|\\d{2}))?\\.?',
  '(?:the\\s+)?\\d{1,2}(?:\\.|' + TH + '(?:\\s+of)?)?\\s+' + MON_RE + YEAR,
  MON_RE + '\\s+\\d{1,2}' + TH + '?' + YEAR,
  '(?:the\\s+)?\\d{1,2}' + TH,
].join('|');
const dateSrc = (more = '') => '(^|\\s)((?:(due|by|deadline|until|till|before|on|for|do' + more + ')\\s+)?(' + DATE_EXPR + '))(?=$|[\\s,;!?])';
const WEAK = /^(?:(?:this\s+)?(?:mon|tues|tue|wed|thurs|thur|thu|fri|sat|sun)|\d{1,2}[./]\d{1,2}\.?|(?:the\s+)?end\s+of\s.*|eo[dwmy])$/i; // "end of month report" is a name; "at the end of the month" is a date
const DAY_ONLY = /^(the\s+)?(\d{1,2})(?:st|nd|rd|th)$/i; // "28th"
// A weekday name, also with a typing mistake ("wednsday"). "money" and "friend" are not weekdays.
const WD = '(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*da?ys?)(?![a-z])';
const WD_LIST = WD + '(?:\\s*(?:[-–]|to\\s)\\s*' + WD + '|(?:(?:\\s*(?:,\\s*(?:and\\s|&)|,|and\\s|&|/)\\s*|\\s+)' + WD + ')*)';
const END = '(?=[\\s,;!?])';
const REPEAT_SRC = '(^|\\s)((?:every|each)\\s+(?:(\\d{1,3}|other)\\s+)?(days?|weekdays?|weekends?|weeks?|months?|years?|' + WD_LIST + ')|daily|weekly|monthly|yearly|annually)' + END;
// A day of the month: "1st of every month", "on the 15th of each month" · "every 1st", "every 15th of the month".
const DUE_OR_ON = '(?:(due|by|until|till|before|on|for|do)\\s+)?';
const OF_MONTH = new RegExp('(^|\\s)(' + DUE_OR_ON + '(?:the\\s+)?(\\d{1,2})' + TH + '\\s+(?:day\\s+)?(?:of\\s+)?(?:every|each)\\s+(?:(\\d{1,3}|other)\\s+)?months?)' + END, 'i');
const EVERY_DATE = new RegExp('(^|\\s)((?:every|each)\\s+((?:the\\s+)?\\d{1,2}(?:\\.|' + TH + '(?:\\s+of)?)?\\s+' + MON_RE + '|' + MON_RE + '\\s+\\d{1,2}' + TH + '?))' + END, 'i'); // "every 5 may"
const EVERY_TH = new RegExp('(^|\\s)(' + DUE_OR_ON + '(?:every|each)\\s+(?:the\\s+)?(\\d{1,2})' + TH + '(\\s+(?:day\\s+)?of\\s+(?:the|every|each)\\s+month)?)' + END, 'i');
// Days without "every": "Gym mon wed fri", "Standup weekdays". Neighbours ("fri sat sun") are more often one trip, so they stay text.
const BARE_DAYS = new RegExp('(^|\\s)((?:on\\s+)?(?:(weekdays|weekends)|(' + WD + '(?:(?:\\s*(?:,\\s*(?:and\\s|&)|,|and\\s|&|/)\\s*|\\s+)' + WD + ')+)))' + END, 'i');
// "last friday", "first monday of the month": no date and no repeat can say this, so it stays text as a whole.
const NTH_DAY = new RegExp('(^|\\s)((?:on\\s+)?(?:the\\s+)?(?:last|first|second|third|fourth|1st|2nd|3rd|4th)\\s+(?:' + WD + '(?:\\s+(?:of|in)\\s+(?:(?:the|every|each|next|this)\\s+)?month)?|day\\s+of\\s+(?:every|each)\\s+month))' + END, 'i');
// "today and tomorrow": an item has one day, so both stay text.
const TWO_DAYS = new RegExp('(^|\\s)((?:on\\s+)?(?:' + DATE_EXPR + ')\\s+(?:and|or|&)\\s+(?:on\\s+)?(?:' + DATE_EXPR + '))' + END, 'i');
/* ---------- times of day ----------
   Clear times count anywhere: "15:00", "9:30-9:45", "6pm", "6:30 p.m.", "6-8pm", "10-11:30".
   A dot needs "at" or am/pm ("at 17.30"), because "20.11" is a date (v1).
   A number alone is often a quantity ("read 9-10 pages", "look at 5 flats"), so it is a time only
     after "at":         "call Bob at 5", "dinner at 7 with Anna"
     after a day (range): "Meeting mon 10-11", "mon 10-11 team meeting"
     at the end, from 7:  "Study 9-10", but not "Read chapters 9-10" (see NOT_HOURS)
   "from 3 to 5" and "9 to 10:30" are ranges too. After "at" or a day also "1830", "18.30" and "18h".
   and the next word must not be the thing that is counted (see FOLLOW). At the start of the text any word may follow
   ("tomorrow at 5 pick up kids"), but a range must then start at 7 or later ("every day 2-3 glasses of water").
   Which half of the day: 1–6 are in the afternoon ("at 5" = 17:00, "at 5:30" = 17:30), 7–12 stay as typed. A zero in
   front ("at 05"), minutes without "at" ("5:30") or a 24-hour end ("6-14") keep the typed hour. "tonight" is always
   the evening. */
const CLOCK = '(\\d{1,2})(?:([:.])([0-5]\\d))?(?:\\s*([ap])\\.?m\\.?|h)?';
const STOP = '(?=$|[\\s,;!?])';
const ONE_RE = new RegExp('(at\\s+)?' + CLOCK + STOP, 'iy');
const RANGE_RE = new RegExp('((?:at|from)\\s+)?' + CLOCK + '(\\s*)(?:[-–]|\\bto\\b)(\\s*)' + CLOCK + STOP, 'iy');
const COMPACT_RE = new RegExp('(at\\s+)?([01]\\d|2[0-3])([0-5][05])' + STOP, 'iy');
const HALF_RE = new RegExp('(?:at\\s+)?(half\\s+past|quarter\\s+past|quarter\\s+to)\\s+(\\d{1,2})(?:\\s*([ap])\\.?m\\.?)?' + STOP, 'iy');
const NOON_RE = new RegExp('(at\\s+)?(?:12\\s+)?noon' + STOP, 'iy');
// Marks, left in the text where something was cut out, so its neighbours are known.
const TIME = '\u0001', REPEAT = '\u0002', DATE = '\u0003', BDAY = '\u0004', MARK = '[\u0001-\u0004]';
const DAY = '(?:' + DATE_EXPR + '|' + REPEAT + ')';
const DAY_BEFORE = new RegExp('(?:^|\\s)' + DAY + ',?\\s*$', 'i');
const ONLY_DAY = new RegExp('^\\s*(?:(?:due|by|on|for|do)\\s+)?' + DAY + '?,?\\s*$', 'i');
const FOLLOW = new RegExp('^\\s*(?:$|[,;!?(@' + REPEAT + ']|[-–]\\s|(?:with|in|on|for|by|from|near|about|after|before|via|room|hall)\\s|(?:and|to|at)\\s+(?!\\d)|(?:(?:due|deadline|until|till)\\s+)?(?:' + DATE_EXPR + ')' + STOP + ')', 'i');
// The part of the day after a day: "monday morning", "every sunday evening". Without a time it means this one.
const PARTS = { morning: 540, afternoon: 840, evening: 1140, night: 1200 };
const PART = new RegExp('((?:^|\\s)' + DAY + ',?)(\\s+(?:(?:in\\s+the|at)\\s+)?(morning|afternoon|evening|night))' + STOP, 'i');
const NOT_CLOCK = /(?:^|\s)(?:pay|transfer|send|save|spend|buy|withdraw|invoice|walk|run|lend|borrow)\s/i; // "Pay rent tomorrow 1200"
const MONTH_BEFORE = new RegExp('(?:' + MON_RE + '\\s+\\d{1,2}' + TH + '?|\\d' + TH + '?\\s+' + MON_RE + '|\\d[./]\\d{1,2}\\.?),?\\s*$', 'i'); // "5 jan 2030" is a year
const AT_END = new RegExp('^\\s*(?:$|[,;!?' + REPEAT + ']|(?:(?:due|by|on)\\s+)?(?:' + DATE_EXPR + ')' + STOP + ')', 'i');
const NOT_HOURS = /(?:^|\s)(?:chapters?|ch|pages?|pp?|lessons?|units?|parts?|exercises?|questions?|tasks?|problems?|lines?|slides?|sections?|verses?|psalms?|episodes?|seasons?|levels?|volumes?|books?|items?|steps?|rows?|rooms?|seats?|numbers?|nos?|grades?|ages?|aged|years?|weeks?|days?|sizes?|kids|children|top|win|won|lost|lose|beat|score|vs|read|reread|buy|get|order|pay|need|take|about|around|only|minus|plus)\.?\s*$/i;
const MOVED = /(?:^|\s)(?:count|increase|raise|lower|reduce|decrease|change|move|switch|upgrade|update|convert|grow|improve|postpone|reschedule|translate)\s[^,;]*$/i; // "Move the call from 9 to 10:30"
const NUM_TO = /\d(?:\s*[ap]\.?m\.?|h)?\s+to\s+$/i, TO_NUM = /^\s+to\s+\d/i;
const ENDS_MONTH = new RegExp('(?:^|\\s)' + MON_RE + '\\s*$', 'i'); // "Conference jan 10-11"
const MONTH_NEXT = new RegExp('^\\s*' + MON_RE + STOP, 'i'); // "sun 16-18 dec" are days
const EVENING = 18 * 60;
const SUN_THING = /^[\s-]*(?:cream|screen|block|lotion|glasses|hat|shade|bed|beds|dress|oil|tan|roof|flowers?|lamp|protection|umbrella|salutations?|dried)(?=[\s,;!?])/i; // "put on sun cream"

const clock = (h, min, ap) => (h === undefined ? null : { h: +h, min: min === undefined ? null : +min, ap: ap ? ap.toLowerCase() : '', zero: h[0] === '0', full: min !== undefined || !!ap });
const typedMin = (c) => c.h * 60 + (c.min || 0);
const halfDay = (c, ap) => { const h = to24(c.h, ap); return h === null ? null : h * 60 + (c.min || 0); };
const inDay = (m) => (m !== null && m < 24 * 60 ? m : null);
// The start in minutes; `b` is the end of a range, or null; `at` = the word "at" is in front.
// `half`: 'pm' = in the evening or afternoon, 'am' = in the morning, '' = not said.
function startMin(a, b, at, half) {
  if (a.ap) return halfDay(a, a.ap);
  if (b && b.ap && !a.zero) { // "6-8pm", "5:30-7pm": the same half of the day if that fits, else the other one ("10-1pm")
    const end = halfDay(b, b.ap), same = halfDay(a, b.ap);
    return same !== null && same < end ? same : halfDay(a, b.ap === 'p' ? 'a' : 'p');
  }
  if (a.zero || (half === 'am' && a.h < 12) || (a.min !== null && !at && !half)) return inDay(typedMin(a));
  if (b && b.h > 12 && a.h < b.h) return typedMin(a);
  return inDay(typedMin(a) + (a.h < (half === 'pm' ? 12 : 7) ? 720 : 0));
}
// A match of ONE_RE or RANGE_RE → { start, minutes, badEnd, range } or null (not a time).
// clear: only times that need no help from the words around them.
function readTime(m, isRange, before, after, clear, half) {
  const to = isRange && /\sto\s/i.test(m[0]);
  if (to ? MOVED.test(before) || NOT_HOURS.test(before) : NUM_TO.test(before) || TO_NUM.test(after)) return null; // half of "9 to 10 flats" is not a time
  const at = !!m[1], a = clock(m[2], m[4], m[5]), b = isRange ? clock(m[8], m[10], m[11]) : null;
  const dots = m[3] === '.' || (isRange && !a.full && m[9] === '.');
  const day = DAY_BEFORE.test(before);
  if (dots && !at && !a.ap && !(b && b.ap) && !(!isRange && day && +m[4] > 12)) return null; // "fri 18.30"
  const helped = !MONTH_NEXT.test(after) && (FOLLOW.test(after) ? at || (isRange && day)
    || (isRange ? a.h >= 7 && a.h < b.h && b.h <= 22 && AT_END.test(after) && tidy(before) !== '' && !NOT_HOURS.test(before) && !ENDS_MONTH.test(before)
      : /\dh$/i.test(m[0]) && a.h >= 7 && (day || a.h >= 17))
    : isRange ? ONLY_DAY.test(before) && (at || (day && a.h >= 7)) : at && (day || ONLY_DAY.test(before)));
  if (!isRange) { if (clear ? !a.full : !helped) return null; }
  else if (!a.full && !b.full) { if (clear || !helped || (a.h === b.h)) return null; }
  else if (!a.full || !b.full) {
    if ((m[6] || m[7]) && !helped && !to) return null; // "Lesson 5 - 18:00", "18:00 - 20 people"
    if (!at && [a, b].some((c) => c.min !== null && !c.ap && c.min % 5)) return null; // "John 3:16-18"
  }
  const start = startMin(a, b, at, half); if (start === null) return null;
  if (!b) return { start, minutes: 60 };
  let end = b.ap ? halfDay(b, b.ap) : inDay(typedMin(b)); if (end === null) return null;
  const plain = a.min !== null && b.min !== null && !a.ap && !b.ap && start === typedMin(a); // "15:00-14:00" is taken as it is
  if (end <= start && !plain && !b.ap) {
    if (b.h < 12 && end + 720 > start) end += 720; // "11-1", "9:30-1"
    else if (b.h === 12 && start > 720) end = 0;   // "8pm-12" is midnight
  }
  if (end > start) return { start, minutes: end - start, range: true };
  if (!a.full && !b.full && start < EVENING) return null; // "3-1" is a score, "22-2" is a night
  const night = 1440 - start + end; // "22:00-02:00" ends on the next day; more than 12 hours are a mistake ("15:00-14:00")
  return night <= LONGEST_NIGHT ? { start, minutes: night, range: true } : { start, minutes: 60, badEnd: end, range: true };
}
// "at noon", "half past 8", "at 1830" → the time or null.
function wordTime(s, from, half) {
  const at = (re) => { re.lastIndex = from; return re.exec(s); }, before = s.slice(0, from);
  let m = at(HALF_RE);
  if (m) {
    const a = clock(m[2], undefined, m[3]), quarter = /^q/i.test(m[1]), base = startMin(a, null, true, half);
    return base === null ? null : { start: (base + (/to$/i.test(m[1]) ? -15 : quarter ? 15 : 30) + 1440) % 1440, minutes: 60, len: m[0].length };
  }
  if ((m = at(NOON_RE)) && (m[1] || DAY_BEFORE.test(before))) return { start: 720, minutes: 60, len: m[0].length };
  if ((m = at(COMPACT_RE)) && FOLLOW.test(s.slice(from + m[0].length)) && (m[1] || (DAY_BEFORE.test(before) && !MONTH_BEFORE.test(before) && !NOT_CLOCK.test(before)))) return { start: +m[2] * 60 + +m[3], minutes: 60, len: m[0].length };
  return null;
}
function findTime(s, part) {
  const half = part === 'morning' ? 'am' : part || /\stonight(?=[\s,;!?])/i.test(s) ? 'pm' : '';
  for (const gap of s.matchAll(/\s(?=\S)/g)) { const t = wordTime(s, gap.index + 1, half); if (t) return { ...t, from: gap.index + 1 }; }
  for (const clear of [true, false]) {
    for (const gap of s.matchAll(/\s(?=\S)/g)) {
      const from = gap.index + 1;
      for (const re of [RANGE_RE, ONE_RE]) {
        re.lastIndex = from;
        const m = re.exec(s);
        const t = m && readTime(m, re === RANGE_RE, s.slice(0, from), s.slice(from + m[0].length), clear, half);
        if (t) return { ...t, from, len: m[0].length };
      }
    }
  }
  return null;
}

// How long: "14:00 for 2 hours", "at 7 for an hour and a half" → { minutes, from, len } or null.
const FOR_RE = new RegExp('\\sfor\\s+(half\\s+an|\\d{1,3}(?:[.,]\\d{1,2})?|an?|one|two|three|four|five|six)\\s*(hours?|hrs?|h|minutes?|mins?|min)(\\s+and\\s+a\\s+half)?' + STOP, 'i');
const howMany = (x) => (/^half/i.test(x) ? 0.5 : NUM[x.toLowerCase()] ?? +x.replace(',', '.'));
function findLength(s) {
  const m = FOR_RE.exec(s); if (!m || !FOLLOW.test(s.slice(m.index + m[0].length).replace(TIME, ' '))) return null;
  const minutes = Math.round((howMany(m[1]) + (m[3] ? 0.5 : 0)) * (/^h/i.test(m[2]) ? 60 : 1));
  return minutes >= 5 && minutes <= LONGEST_NIGHT ? { minutes, from: m.index + 1, len: m[0].length - 1 } : null;
}
// "in 30 minutes", "in an hour" → { minutes, due, from, len } or null. "Run 5 km in 30 minutes" says how fast.
const IN_RE = new RegExp('\\s(due\\s+)?in\\s+(half\\s+an|\\d{1,3}(?:[.,]\\d)?|an?|one|two|three|four|five|six)\\s*(hours?|hrs?|h|minutes?|mins?|min)' + STOP, 'i');
function findIn(s) {
  const m = IN_RE.exec(s); if (!m || !FOLLOW.test(s.slice(m.index + m[0].length)) || /\d\S*(?:\s+\S+)?\s*$/.test(s.slice(0, m.index))) return null;
  const minutes = Math.round(howMany(m[2]) * (/^h/i.test(m[3]) ? 60 : 1));
  return minutes > 0 && minutes < 1440 ? { minutes, due: !!m[1], from: m.index + 1, len: m[0].length - 1 } : null;
}

const nextWd = (today, wd, allowToday) => { let n = (wd - parseD(today).getDay() + 7) % 7; if (n === 0 && !allowToday) n = 7; return addDays(today, n); };
function nextLeapDay(today) {
  for (let y = +today.slice(0, 4); ; y++) { const d = new Date(y, 1, 29); if (d.getDate() === 29 && ymd(d) >= today) return ymd(d); }
}
// "end of week" is its Friday; on a weekend it is that Sunday.
function endOfUnit(today, unit, next) {
  const t = parseD(today), day = (t.getDay() + 6) % 7;
  if (unit === 'd') return today;
  if (unit === 'w') return addDays(today, next ? 11 - day : day > 4 ? 6 - day : 4 - day);
  if (unit === 'm') return ymd(new Date(t.getFullYear(), t.getMonth() + (next ? 2 : 1), 0));
  return `${t.getFullYear() + (next ? 1 : 0)}-12-31`;
}
function checkDate(today, y, m, d, exact) {
  const t = parseD(today);
  const year = y ?? t.getFullYear();
  if (y == null && !exact && m === 1 && d === 29) return nextLeapDay(today);
  let dt = new Date(year, m, d);
  if (dt.getMonth() !== m || dt.getDate() !== d) return null;
  if (y == null && !exact && (t - dt) / 864e5 > 60) dt = new Date(year + 1, m, d); // "15.01" in November = next January
  return ymd(dt);
}
// "28th" → the next 28th, today included. "31st" skips the short months.
function nextDayOfMonth(today, day) {
  const t = parseD(today);
  for (let i = 0; i < 12; i++) {
    const d = new Date(t.getFullYear(), t.getMonth() + i, day);
    if (d.getDate() === day && d >= t) return ymd(d);
  }
  return null;
}
export function resolveDate(raw, today) {
  const s = raw.toLowerCase().replace(/\s+/g, ' ').trim().replace(/^the /, '');
  if (s === 'today' || s === 'tonight') return today;
  if (/^(tomorrow|tmrw?)$/.test(s)) return addDays(today, 1);
  if (s === 'day after tomorrow') return addDays(today, 2);
  if (s === 'next week') return nextWd(today, 1);
  if (s === 'next month') return addMonths(today, 1);
  if (/weekend$/.test(s)) return nextWd(today, 6, true);
  let m = s.match(/^(?:(next)|this)? ?([a-z]+)$/);
  if (m && WDS[m[2]] != null) {
    let d = nextWd(today, WDS[m[2]], !m[1]);
    const days = Math.round((parseD(d) - parseD(today)) / 864e5);
    if (m[1] && days < 7 && parseD(d).getDay() !== 0 && parseD(d) < parseD(nextWd(today, 1))) d = addDays(d, 7);
    return d;
  }
  if ((m = s.match(/^eo([dwmy])$/)) || (m = s.match(/^(?:at )?(?:the )?(?:end|last day) of (?:the |this |(next) )?(?:day|week|month|year)$/))) return endOfUnit(today, /^eo/.test(s) ? m[1] : /(\w)\w*$/.exec(s)[1], !/^eo/.test(s) && !!m[1]);
  m = s.match(/^in (\d+|[a-z]+) ?(d|days?|w|weeks?|months?)$/);
  if (m) {
    const n = NUM[m[1]] ?? +m[1];
    if (m[2].startsWith('m')) return addMonths(today, n);
    return addDays(today, m[2].startsWith('w') ? n * 7 : n);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return checkDate(today, +s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), true);
  m = s.match(/^(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\.?$/);
  if (m) return checkDate(today, m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : null, +m[2] - 1, +m[1]);
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)$/);
  if (m) return nextDayOfMonth(today, +m[1]);
  m = s.match(/^(\d{1,2})(?:\.|st|nd|rd|th)?(?: of)? ([a-z]+)\.?(?:,? (\d{4}))?$/) || s.match(/^([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/);
  if (m) {
    const [day, mon] = /^\d/.test(m[1]) ? [+m[1], m[2]] : [+m[2], m[1]];
    const mi = MONTHS[mon.slice(0, 3)] ?? MONTHS[mon.slice(0, 4)];
    if (mi == null) return null;
    return checkDate(today, m[3] ? +m[3] : null, mi, day);
  }
  return null;
}
function repeatFrom(phrase, nStr, word) {
  const simple = { daily: '1d', weekly: '1w', monthly: '1m', yearly: '1y', annually: '1y' };
  if (simple[phrase.toLowerCase()]) return simple[phrase.toLowerCase()];
  const n = /^other$/i.test(nStr || '') ? 2 : Math.max(1, +nStr || 1), w = word.toLowerCase();
  if (/^weekdays?$/.test(w)) return makeSpec(n, 'w', [1, 2, 3, 4, 5]);
  if (/^weekends?$/.test(w)) return makeSpec(n, 'w', [6]); // once each weekend, on Saturday, like "this weekend"
  if (/^days?$/.test(w)) return n + 'd';
  if (/^weeks?$/.test(w)) return n + 'w';
  if (/^months?$/.test(w)) return n + 'm';
  if (/^years?$/.test(w)) return n + 'y';
  let days = w.match(/[a-z]+/g).filter((x) => x !== 'and' && x !== 'to').map((x) => WDS[x] ?? WDS[x.slice(0, 3)]);
  if (days.some((d) => d == null)) return null;
  if (/[-–]|\sto\s/.test(w)) { const [from, to] = days; days = [from]; for (let d = from; d !== to;) days.push(d = (d + 1) % 7); } // "mon-fri"
  return makeSpec(n, 'w', [...new Set(days)]);
}
const mins = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3);
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

const KEPT = 0xE000; // characters from here on stand for text that stays as it is
const IS_DUE = ['due', 'by', 'deadline', 'until', 'till', 'before'];
const ALL_MARKS = new RegExp(MARK, 'g');
const WD_NEXT = new RegExp('^\\s*' + WD, 'i'), AFTER_EVERY = new RegExp('(?:^|\\s)(?:every|each)\\s+(?:(?:second|third|last|first|\\d+' + TH + '?)\\s+)?$', 'i');
const noMarks = (x) => x.replace(ALL_MARKS, ' ');
const tidy = (x) => noMarks(x).replace(/\s+/g, ' ').trim();
const NEXT_TO_TIME = new RegExp('^,?\\s*' + TIME), AFTER_TIME = new RegExp(TIME + '\\s*$'), AFTER_REPEAT = new RegExp(REPEAT + '\\s*$');
// "28th" alone is a date at the end ("Pay rent 28th"), beside a time or a repeat, and before a word that cannot belong
// to it ("on the 28th with Anna"). "1st aid", "the 5th floor" and "1st in the race" stay text.
function dayIsDate(m, prefix, before, rest, besideTime) {
  if (tidy(rest) === '' || besideTime || AFTER_REPEAT.test(before)) return true;
  return FOLLOW.test(rest.replace(TIME, ' ')) && !!(prefix || m[1] || +m[2] > 3);
}

/* ---------- birthday, online, offline ----------
   These words are often ordinary words ("Buy birthday cake", "Buy shoes online"). So:
     a birthday has only a name and a date ("Anna bday 5 may") and no time; "Anna birthday party fri 18:00" is a task;
     "online" / "offline" count only with a time or a link.
   In all other texts the word stays in the title. */
const NOT_NAME = /(^|\s)(buy|get|order|bake|make|plan|plans|planning|organi[sz]e|prepare|book|call|text|message|wish|send|write|bring|find|choose|pick|wrap|invite|celebrate|remember|remind|check|ask|pay|think|go|come|visit|discuss|gifts?|presents?|cakes?|part(?:y|ies)|cards?|dinner|lunch|drinks?|trip|shopping|wishes|invitations?|ideas?|list|photos?|video|surprise|happy|for|to|at|with|about|my|a|an)(?=\s|$)/i;
// The text around the word "birthday" → the title of the birthday, or null if it is not only a name.
function birthdayTitle(before, after) {
  const clean = (x) => tidy(x).replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '');
  const a = clean(before), born = /^(?:19|20)\d\d$/.exec(clean(after)), b = born ? '' : clean(after).replace(/^(?:of|for)\s+/i, '');
  if (a && b) return null; // "Anna birthday cake"
  const name = a || b;
  if (!name) return 'Birthday';
  if (NOT_NAME.test(name) || name.split(' ').length > 4) return null;
  return (/[’']s\s/i.test(name) ? name + ' birthday' : name.replace(/[’']s?$/i, '') + '’s birthday') + (born ? ` (${born[0]})` : ''); // "Anna's 30th birthday"
}

/* ---------- parts that look like a date, a time or a repeat, but were not used ----------
   The preview names them, so that a wrong day is seen before Enter: "Vacation 28 dec - 3 jan", "Pay 31 feb". */
const COUNTED = /(?:^|\s)(?:chapters?|ch|pages?|pp?|lessons?|units?|parts?|exercises?|questions?|tasks?|problems?|lines?|slides?)\.?\s*$/i;
const LEFT_REPEAT = new RegExp('(?:^|\\s)((?:every|each)\\s+(?:(?:other|second|third|last|first|\\d+' + TH + '?)\\s+)?(?:morning|afternoon|evening|night|hour|minute|quarter|day|weekday|weekend|week|month|year|' + WD + ')s?)' + END, 'gi');
const LEFT_DAYS = new RegExp('(?:^|\\s)(\\d{1,2}\\s*[-–]\\s*\\d{1,2}\\.?\\s+' + MON_RE + '|' + MON_RE + '\\s+\\d{1,2}\\s*[-–]\\s*\\d{1,2})' + END, 'gi');
const LEFT_MORE = new RegExp('(?:^|\\s)(yesterday|(?:in|by|until|till|before)\\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)|' + WD + '\\s*[-–]\\s*' + WD + ')' + END, 'gi');
const LEFT_END = new RegExp('(?:^|\\s)(for\\s+(?:an?|' + NUM_RE + ')\\s+(?:days?|weeks?|months?|years?))' + END, 'i');
const LEFT_START = new RegExp('^\\s*((?:on|by|until|till|before|due|for)\\s+(?:the\\s+)?\\d{1,2}' + TH + ')' + END, 'i');
const LEFT_TIME = new RegExp('(?:^|\\s)(\\d{1,2}:\\d{2}|(?:\\d{1,2}\\s*)?o[’\']?clock|noon|midnight)' + END, 'gi');
const LEFT_HOURS = new RegExp('(?:^|\\s)(\\d{1,2}\\s*[-–]\\s*\\d{1,2})\\s+' + DATE);
function leftovers(s, today, out) {
  const found = [];
  let text = noMarks(s);
  const add = (kind, x, wrong = false) => { found.push({ kind, text: x.trim(), wrong }); text = text.replace(x, ' '); };
  for (const m of [...text.matchAll(LEFT_REPEAT)]) add('repeat', m[1]);
  for (const m of [...text.matchAll(LEFT_DAYS)]) add('date', m[1]);
  for (const m of [...text.matchAll(new RegExp(dateSrc(), 'gi'))]) {
    const x = m[4];
    if (DAY_ONLY.test(x) || /^(?:this )?(?:sun|sat)$/i.test(x)) continue; // "sun cream", "5th floor"
    const short = /^(\d{1,2})[./](\d{1,2})\.?$/.exec(x), wrong = !resolveDate(x, today);
    if (short && !(wrong && +short[1] <= 31 && +short[2] >= 1 && +short[2] <= 12)) continue; // "chapter 3.4", "1/2 kg"
    add('date', x, wrong);
  }
  for (const m of [...text.matchAll(LEFT_MORE)]) add('date', m[1]);
  const end = out.repeat && LEFT_END.exec(text); if (end) add('end', end[1]);
  const start = LEFT_START.exec(text); if (start) add('date', start[1]);
  for (const m of [...text.matchAll(LEFT_TIME)]) add('time', m[1], /^(?:2[4-9]|[3-9]\d):|:[6-9]/.test(m[1]));
  const h = out.time ? null : LEFT_HOURS.exec(s), hours = h && h[1].match(/\d+/g).map(Number);
  if (h && hours[0] < hours[1] && hours[1] <= 24 && !COUNTED.test(s.slice(0, h.index))) add('time', h[1]);
  return found;
}

// One reading of the text. `plain` says what stays ordinary text here: { bday, place, link, repeat, time, date }.
//   names: a day or "weekly" in the middle of the text is a part of its name.
function read(text, today, folders, plain, now = '') {
  const out = { title: '', cat: null, unknownFolder: null, date: null, due: null, repeat: null, time: null, tokens: [], event: null, unused: [] };
  let s = ' ' + text.replace(ALL_MARKS, '').replace(/[\uE000-\uE0FF]/g, '') + ' ';
  const kept = [];
  const keep = (start, len, kind) => { const t = s.slice(start, start + len); out.unused.push({ kind, text: t, wrong: false }); s = s.slice(0, start) + String.fromCharCode(KEPT + kept.push(t) - 1) + s.slice(start + len); };
  const cut = (start, len, mark = '') => { s = s.slice(0, start) + ' ' + (mark && mark + ' ') + s.slice(start + len); };
  const setDate = (d, isDue) => { if (isDue) out.due = d; else out.date = d; out.tokens.push({ kind: isDue ? 'deadline' : 'date', date: d }); };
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
  let range = false, type = null, link = '', place = false, bday = false;
  if (!plain.link && (m = /(^|\s)(https?:\/\/\S+)(?=\s)/i.exec(s))) { link = m[2]; type = 'online'; cut(m.index + m[1].length, m[2].length); }
  if (!plain.place && (m = /(^|\s)(online|offline|in person)(?=\s)/i.exec(s))) { place = true; type = /^online$/i.test(m[2]) ? 'online' : 'offline'; cut(m.index + m[1].length, m[2].length); }
  if (!plain.bday && (m = /(^|\s)(b-?day|birthday)(?=[\s,;:!?])/i.exec(s))) { bday = true; type = 'birthday'; cut(m.index + m[1].length, m[2].length, BDAY); }
  for (let i = 0; i < 9 && !plain.date && (m = NTH_DAY.exec(s)) && !AFTER_EVERY.test(s.slice(0, m.index) + m[1]); i++) keep(m.index + m[1].length, m[2].length, /\s(?:every|each)\s/i.test(m[2]) ? 'repeat' : 'date');
  // repeat (before dates, so "every fri" is not read as a date); "every …" wins over a bare "weekly"
  // "Read Daily Mail": in the middle of the text and with capitals, it is a name.
  const isName = (x) => /^[A-Z][a-z]+ly$/.test(x[2]) && s.slice(0, x.index).trim() !== '' && /^\s+[A-Z][a-z]/.test(s.slice(x.index + x[0].length));
  let names = [], loose = false; // loose: a word was taken that can also be a part of a name ("Watch Friday Night Lights")
  const inText = (x) => { const rest = s.slice(x.index + x[0].length); return !/^(?:every|each)\s/i.test(x[2]) && !FOLLOW.test(rest) && !/^\s*(?:(?:at|from)\s+)?\d/.test(rest); };
  const setRepeat = (spec, at, len) => { out.repeat = spec; out.tokens.push({ kind: 'repeat', label: repeatLabel(spec) }); cut(at, len, REPEAT); };
  m = plain.repeat ? null : OF_MONTH.exec(s); let nth = m && { m, n: /^other$/i.test(m[5] || '') ? 2 : Math.max(1, +m[5] || 1) };
  if (!nth && !plain.repeat && (m = EVERY_TH.exec(s))) {
    const rest = s.slice(m.index + m[0].length);
    if (m[5] || (!WD_NEXT.test(rest) && (FOLLOW.test(rest) || /^\s*(?:at\s+)?\d/.test(rest)))) nth = { m, n: 1 }; // not "every 2nd tuesday", "every 5th guest"
  }
  const first = nth && nextDayOfMonth(today, +nth.m[4]), year = !first && !plain.repeat && EVERY_DATE.exec(s), yearDay = year && resolveDate(year[3], today);
  if (yearDay) { setRepeat('1y', year.index + year[1].length, year[2].length); setDate(yearDay, false); }
  else if (first) { setRepeat(nth.n + 'm', nth.m.index + nth.m[1].length, nth.m[2].length); setDate(first, IS_DUE.includes((nth.m[3] || '').toLowerCase())); }
  else if (!plain.repeat) {
    const found = [...s.matchAll(new RegExp(REPEAT_SRC, 'gi'))], all = found.filter((x) => !isName(x) && !(plain.names && inText(x)));
    names = found.filter(isName);
    m = all.find((x) => /^(every|each)\s/i.test(x[2])) || all[0] || null;
    const spec = m && repeatFrom(m[2], m[3], m[4] || '');
    if (spec) { loose = inText(m); setRepeat(spec, m.index + m[1].length, m[2].length); }
  }
  if (!out.repeat && !plain.repeat && (m = BARE_DAYS.exec(s))) {
    const rest = s.slice(m.index + m[0].length), at = m.index + m[1].length, spec = repeatFrom('', '', m[3] || m[4]), days = /:/.test(spec || '') ? m[4]?.toLowerCase().match(/[a-z]+/g).map((x) => WDS[x] ?? WDS[x.slice(0, 3)]).filter((x) => x != null) : null;
    if (spec && !AFTER_EVERY.test(s.slice(0, at)) && (FOLLOW.test(rest) || /^\s*(?:at\s+|from\s+)?\d/.test(rest))) {
      if (m[3] || days.some((d, i) => i && d !== (days[i - 1] + 1) % 7)) setRepeat(spec, at, m[2].length);
      else if (!plain.date) keep(at, m[2].length, 'date');
    }
  }
  if (!plain.date && (m = TWO_DAYS.exec(s))) keep(m.index + m[1].length, m[2].length, 'date');
  // time of day
  const inTime = plain.time || plain.names || plain.date || !now ? null : findIn(s);
  if (inTime) {
    const [h, min] = now.split(':').map(Number), at = Math.round((h * 60 + min + inTime.minutes) / 5) * 5;
    out.time = { start: hhmm(at % 1440), minutes: 60 }; loose = !inTime.due;
    out.tokens.push({ kind: 'time', label: out.time.start }); setDate(addDays(today, at >= 1440 ? 1 : 0), inTime.due);
    cut(inTime.from, inTime.len, TIME);
  }
  let part = '';
  if (!plain.time && !inTime && (m = PART.exec(s))) {
    const rest = s.slice(m.index + m[0].length);
    if (FOLLOW.test(rest) || /^\s*(?:at\s+|from\s+)?\d/.test(rest)) { part = m[3].toLowerCase(); cut(m.index + m[1].length, m[2].length); }
  }
  const t = plain.time || inTime ? null : findTime(s, part);
  if (part && !t) {
    out.time = { start: hhmm(PARTS[part]), minutes: 60 }; out.tokens.push({ kind: 'time', label: out.time.start });
  }
  if (t) {
    const start = hhmm(t.start);
    out.time = { start, minutes: t.minutes };
    if (t.badEnd !== undefined) out.badEnd = hhmm(t.badEnd); // the end cannot be right: the preview says so
    range = !!t.range;
    out.tokens.push({ kind: 'time', label: range ? `${start}–${out.badEnd || hhmm((t.start + t.minutes) % 1440)}` : start });
    cut(t.from, t.len, TIME);
  }
  const long = out.time && !range && findLength(s);
  if (long) {
    out.time.minutes = long.minutes; range = true;
    out.tokens.find((x) => x.kind === 'time').label = `${out.time.start}–${hhmm((mins(out.time.start) + long.minutes) % 1440)}`;
    cut(long.from, long.len);
  }
  // dates: "fri", "due 20.11", "next monday", "in 3 days"… · with a repeat also "from 4 jan"
  const dateRe = new RegExp(dateSrc(out.repeat ? '|from|starting(?:\\s+from)?' : ''), 'gi');
  for (let guard = 0; guard < 6 && !plain.date && (out.date == null || out.due == null); guard++) {
    let found = null, end = null;
    // Second try, for "mon 10-11 team meeting": a weak word beside a time is a date, when there is no clearer one.
    for (const secondTry of [false, true]) {
      if (found || end || (secondTry && (!out.time || out.date != null))) break;
      dateRe.lastIndex = 0;
      while ((m = dateRe.exec(s))) {
        const phrase = m[2], prefix = (m[3] || '').toLowerCase(), expr = m[4], rest = s.slice(m.index + m[0].length), before = s.slice(0, m.index);
        const isDue = IS_DUE.includes(prefix), day = DAY_ONLY.exec(expr);
        if (AFTER_EVERY.test(before + m[1])) continue; // "every 2nd tuesday" is not one Tuesday
        const besideTime = secondTry && (NEXT_TO_TIME.test(rest) || AFTER_TIME.test(before));
        const clearDay = prefix || tidy(rest) === '' || /^\s*,/.test(rest) || NEXT_TO_TIME.test(rest) || AFTER_TIME.test(before);
        // "Watch Black Friday": a capital letter after another one, not at the start
        const inName = !prefix && tidy(rest) === '' && /^[A-Z][a-z]+day$/.test(expr) && /\S\s+(?:\S+\s+)*[A-Z][a-z]+\s*$/.test(noMarks(before));
        if (plain.names && (!clearDay || inName)) continue;
        const strong = day ? dayIsDate(day, prefix, before, rest, besideTime) : prefix || tidy(rest) === '' || besideTime;
        if (/^sun$/i.test(expr) && SUN_THING.test(rest)) continue;
        if ((day || WEAK.test(expr)) && !strong) continue; // "sun cream", "chapter 3.4", "5th floor" stay text
        if (isDue ? out.due != null : out.date != null) continue;
        let d = resolveDate(expr, today);
        if (!d) continue;
        if (out.repeat && /^(until|till)$/.test(prefix)) { end = m; break; } // a repeating task has no last day
        if (/^(from|starting)/.test(prefix)) d = firstOcc(out.repeat, d); // the first Monday after "from 1 jan"
        found = { m, phrase, isDue, d, clear: clearDay && !inName };
        break;
      }
    }
    if (end) { keep(end.index + end[1].length, end[2].length, 'end'); continue; }
    if (!found) break;
    if (!found.clear) loose = true;
    setDate(found.d, found.isDue);
    cut(found.m.index + found.m[1].length, found.phrase.length, DATE);
  }
  out.unused = [...out.unused, ...(out.repeat ? [] : names).map((x) => ({ kind: 'repeat', text: x[2], wrong: false })), ...leftovers(s, today, out)];
  s = s.replace(/[\uE000-\uE0FF]/g, (c) => kept[c.charCodeAt(0) - KEPT]);
  const birthday = bday ? birthdayTitle(...s.split(BDAY)) : null;
  // Commas beside something that was cut out: "Call 15:00, then Eva" → "Call, then Eva"; "tomorrow, call Bob" → "call Bob"
  s = s.replace(new RegExp('^\\s*(?:' + MARK + '\\s*[,;]?\\s*)+'), ' ').replace(new RegExp('[,;]?\\s*(?:' + MARK + '\\s*[,;]?\\s*)+$'), ' ')
    .replace(new RegExp('\\s*' + MARK + '\\s*(?=[,;!?])', 'g'), '');
  out.title = birthday || tidy(s);
  if (type || range) out.event = { type: type || 'offline', link };
  out.loose = loose;
  return { out, bday, birthday, place };
}

// Returns { title, cat, unknownFolder, date, due, repeat, time: {start, minutes} | null, tokens,
//   event: { type, link } | null }, and badEnd: 'HH:MM' when the typed end cannot be right ("15:00-14:00"). `event` is set when
//   the text is an event: a time range ("15:00–16:00"), a link, "online" / "offline" with a time, or a birthday.
//   asTask: only with an event — the same text as a task: "online", "birthday" and the link stay in its title.
//   maybe: { type, title } — not an event, but "New event…" can start with this kind ("Team call online", "Anna bday").
//   full: only when a word was taken that can be a part of a name — the same text with it: "Watch Friday Night Lights".
//   unused: [{ kind, text, wrong }] — kind 'end' = a repeat that should stop ("until 5 jan"); else what looks like a date, time or repeat and stayed in the title; wrong = "31 feb".
// `day` is a day the user picked in the app, or ''. It is the date of "Anna bday".
// `now` ('HH:MM') is needed for "in 30 minutes".
export function parseQuick(text, { today, folders = [], day = '', now = '' }) {
  const plain = {};
  let r = read(text, today, folders, plain, now), maybe = null;
  if (r.bday && !(r.birthday && !r.out.time && (r.out.date || r.out.due || day))) {
    if (r.birthday && !r.out.time && !r.out.unused.length) maybe = { type: 'birthday', title: r.out.title };
    plain.bday = true; r = read(text, today, folders, plain, now);
  }
  if (r.place && !r.out.time && !r.out.event.link) {
    maybe = { type: r.out.event.type, title: r.out.title };
    plain.place = true; r = read(text, today, folders, plain, now);
  }
  const out = r.out;
  if (out.event) out.asTask = read(text, today, folders, { bday: true, place: true, link: true }, now).out;
  else if (maybe && maybe.title) out.maybe = maybe;
  if (out.asTask) out.asTask.event = null;
  if (out.loose) { const full = read(text, today, folders, { bday: true, place: true, link: true, names: true }, now).out; if (full.title !== out.title) out.full = { ...full, event: null }; }
  return out;
}

/* ---------- habits and quests ----------
   "New habit" and "New quest" are filled in from the text. What has no field there stays in the title. */
const TEXT = { bday: true, place: true, link: true }; // these words mean nothing special in a habit or a quest
const UNIT_WORDS = [['minutes', 'min|mins|minutes?'], ['hours', 'h|hrs?|hours?'], ['pages', 'pages?'], ['km', 'km|kms|kilomet(?:er|re)s?'], ['glasses', 'glass|glasses'],
  ['steps', 'steps?'], ['words', 'words?'], ['times', 'x|times?'], ['litres', 'l|lit(?:er|re)s?'], ['cups', 'cups?']];
const AMOUNT = new RegExp('(^|\\s)(?:(?:for|at least)\\s+)?(?:(once|twice)|(\\d{1,3}(?:[ ,]\\d{3})+|\\d+(?:[.,]\\d{1,2})?)(k)?[\\s-]*(' + UNIT_WORDS.map((u) => u[1]).join('|')
  + '))(?:\\s+of(?=\\s+\\S))?(?:\\s*(?:\\/|(?:a|an|per)\\s)\\s*(day|week))?(?=[\\s,;!?])', 'gi');
const PER_NUM = /(^|\s)(\d{1,3})\s*(?:\/|(?:a|per)\s)\s*(day|week)(?=[\s,;!?])/i; // "Water 2 per day"
const PER_END = /[\s,]+(?:a|per)\s+(day|week)$/i;
// → { target, unit, per, from, len } or null. "1.5 hours" is 90 minutes.
function findAmount(s) {
  for (const m of s.matchAll(AMOUNT)) {
    if (/(?:^|\s)(?:every|each|in|after)$/i.test(s.slice(0, m.index))) continue; // "every 10 minutes"
    if (m[2] && !m[6] && !/^[\s,]*(?:every|each)\s/i.test(s.slice(m.index + m[0].length))) continue; // "once" alone
    let unit = m[2] ? 'times' : UNIT_WORDS.find((u) => new RegExp('^(?:' + u[1] + ')$', 'i').test(m[5]))[0];
    let n = m[2] ? (/^once$/i.test(m[2]) ? 1 : 2) : /[ ,]\d{3}(?!\d)/.test(m[3]) ? +m[3].replace(/[ ,]/g, '') : +m[3].replace(',', '.');
    if (m[4]) n *= 1000;
    if (unit === 'hours' && n % 1) { n = Math.round(n * 60); unit = 'minutes'; }
    if (n <= 0 || n > 100000) continue;
    return { target: n, unit, per: (m[6] || '').toLowerCase(), from: m.index + m[1].length, len: m[0].length - m[1].length };
  }
  const m = PER_NUM.exec(s);
  return m && +m[2] > 0 && !COUNTED.test(s.slice(0, m.index)) ? { target: +m[2], unit: 'times', per: m[3].toLowerCase(), from: m.index + m[1].length, len: m[0].length - m[1].length } : null;
}
// "habit Stretch", "New quest: Read 12 books" → { kind: 'habit' | 'quest', text } or null. Without "new" or ":" the word
// must be the first one and not a part of a name such as "Habit tracker" or "Quest for Glory".
export function saidKind(text) {
  const m = /^\s*(new\s+)?(habit|quest|goal)(\s*:)?\s+(\S.*)$/i.exec(text); if (!m) return null;
  const goal = /^goal$/i.test(m[2]);
  if (!m[1] && !m[3] && (goal || /^(?:track(?:er|ing)|for|of|to|book|app|list|log|chart|journal|review|check|meeting|ideas?)(?:\s|$)/i.test(m[4]))) return null;
  return { kind: goal ? 'quest' : m[2].toLowerCase(), text: m[4] };
}
// Pasted lines → the texts of the new items. Marks of a list ("- ", "• ", "[ ] ") are taken away, numbers only when each line has one.
export function splitLines(text) {
  let lines = text.split(/\r\n?|\n/).map((x) => x.replace(/^[\s]*(?:[-*–]\s+|[•·☐□▪◦]\s*)?(?:\[[ xX]?\]\s*)?/, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (lines.length > 1 && lines.every((x) => /^\d{1,3}[.)]\s+\S/.test(x))) lines = lines.map((x) => x.replace(/^\d{1,3}[.)]\s+/, ''));
  return lines;
}
// "Meditate 10 minutes every day" → { title: 'Meditate', target: 10, unit: 'minutes', per: 'day', days: null, cat }
//   target and unit are missing when the text says nothing about them; days: [1..7], 7 = Sunday, or null for each day.
export function parseHabit(text, { today, folders = [] }) {
  const s = ' ' + text + ' ', a = findAmount(s), rest = a ? s.slice(0, a.from) + ' ' + s.slice(a.from + a.len) : s;
  const go = (repeat) => read(rest, today, folders, { ...TEXT, time: true, date: true, repeat }).out;
  let p = go(false), per = a ? a.per : '', days = null;
  const spec = p.repeat || '';
  if (spec === '1w') per = 'week';
  else if (/^1w:/.test(spec)) { if (per !== 'week') { per = 'day'; days = spec.slice(3).split(',').map((d) => +d || 7).sort(); } }
  else if (spec === '1d') per = per || 'day';
  else if (spec) p = go(true); // "every 2 weeks": a habit cannot do that, so it stays in the title
  let title = p.title;
  const end = PER_END.exec(title);
  if (end && !per) { per = end[1].toLowerCase(); title = title.slice(0, end.index); }
  title = title.replace(/^[\s,;]+|[\s,;]+$/g, '');
  const said = a || per || /\d|(?:^|\s)(?:every|each)\s/i.test(title);
  return { title: title || tidy(text), cat: p.cat, per: per || 'day', days: days && days.length < 7 ? days : null, ...(a ? { target: a.target, unit: a.unit } : said ? { target: 1, unit: 'times' } : {}) };
}
// "Lose 5 kg by 1 march" → { title: 'Lose 5 kg', due, goal: 5, unit: 'kg', cat }. goal and unit only for "<verb> <number> <things>".
const COUNT = /^(\S+)\s+(\d{1,3}(?:[ ,]\d{3})+|\d+)\s+([^\d\s]\S*(?:\s+[^\d\s]\S*)?)$/;
const NUMBERED = /^(?:chapter|level|part|phase|version|unit|grade|step|week|day|room|season|lesson|module|book|volume|class|year)$/i;
export function parseQuest(text, { today, folders = [] }) {
  const p = read(text, today, folders, { ...TEXT, time: true, repeat: true }).out, title = p.title || tidy(text);
  const m = COUNT.exec(title), n = m && +m[2].replace(/[ ,]/g, '');
  return { title, cat: p.cat, due: p.due || p.date || '', ...(m && !NUMBERED.test(m[1]) && n > 1 && n <= 100000 ? { goal: n, unit: m[3].slice(0, 30) } : {}) };
}

/* ---------- what an event needs ---------- */
// "Register 3 weeks before": at the end of the text, counted from the event on `day`. Everything else as in "Add a step".
// → { title, date, due, time, lead (days, or null) }, or null: there is no title
const LEAD = new RegExp('(?:^|[\\s,;(–-]+)(?:due\\s+|by\\s+|at\\s+least\\s+)?(?:(an?|' + NUM_RE + ')\\s+(day|week|month)s?|the\\s+(day))\\s+(?:before|beforehand|earlier|in\\s+advance|ahead)(?:\\s+(?:the\\s+event|it))?[\\s.!)]*$', 'i');
export function parseNeed(text, day, { today, folders = [] }) {
  const m = text.match(LEAD), rest = m ? text.slice(0, m.index).trim() : text;
  if (m && rest) {
    const n = m[3] ? 1 : NUM[m[1].toLowerCase()] ?? +m[1], u = (m[2] || 'day').toLowerCase();
    const due = u === 'month' ? addMonths(day, -n) : addDays(day, -n * (u === 'week' ? 7 : 1));
    const q = parseQuick(rest, { today, folders }), p = q.asTask || q;
    return { title: p.title && !p.date && !p.due ? p.title : rest, date: '', due, time: p.date || p.due ? null : p.time || null, lead: daysBetween(due, day) };
  }
  const q = parseQuick(text, { today, folders }), p = q.asTask || q;
  return p.title ? { title: p.title, date: p.date || '', due: p.due || '', time: p.time || null, lead: null } : null;
}
