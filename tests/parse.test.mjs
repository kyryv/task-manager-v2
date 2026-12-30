import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuick, parseHabit, parseQuest, saidKind, splitLines } from '../docs/js/parse.js';
import { norm, completeChanges, repeatLabel, firstOcc, typedDay } from '../docs/js/model.js';

const today = '2026-12-14'; // Monday
const folders = [
  { id: 'work', name: 'Work', parent: '' }, { id: 'clients', name: 'Clients', parent: 'work' },
  { id: 'uni', name: 'Uni', parent: '' },
];
const P = (s) => parseQuick(s, { today, folders });

test('deadline, folder and weekday like v1', () => {
  const p = P('Essay due thu #uni');
  assert.equal(p.title, 'Essay');
  assert.equal(p.due, '2026-12-17');
  assert.equal(p.date, null);
  assert.equal(p.cat, 'uni');
});
test('do-on dates', () => {
  assert.equal(P('Call mom tomorrow').date, '2026-12-15');
  assert.equal(P('Buy gift fri').date, '2026-12-18');
  assert.equal(P('Plan next monday').date, '2026-12-21');
  assert.equal(P('Trip 20.11').date, '2026-11-20'); // 24 days ago: v1 keeps this year (next year only after 60 days)
  assert.equal(P('Trip 10.01').date, '2027-01-10');
  assert.equal(P('Trip 20.11').time, null); // a dot date, not 20:11
  assert.equal(P('Party 31 dec').date, '2026-12-31');
  assert.equal(P('Report in 3 days').date, '2026-12-17');
});
test('weak words stay in the title unless at the end or after a keyword', () => {
  assert.equal(P('Buy sun cream').title, 'Buy sun cream');
  assert.equal(P('Buy sun cream').date, null);
  assert.equal(P('Read chapter 3.4 today').title, 'Read chapter 3.4');
});
test('times of day (v2)', () => {
  assert.deepEqual(P('Dentist 15:00').time, { start: '15:00', minutes: 60 });
  assert.deepEqual(P('Standup 9:30-9:45 tomorrow').time, { start: '09:30', minutes: 15 });
  assert.equal(P('Standup 9:30-9:45 tomorrow').title, 'Standup');
  assert.deepEqual(P('Call at 17.30 fri').time, { start: '17:30', minutes: 60 });
});
const T = (s) => { const p = P(s); return [p.due || p.date, p.time && p.time.start, p.time && p.time.minutes, p.title]; };
const like = (rows) => { for (const [text, ...want] of rows) assert.deepEqual(T(text), want, text); };
test('am and pm', () => like([
  ['Call mom tomorrow 6pm', '2026-12-15', '18:00', 60, 'Call mom'], ['Gym 6:30 pm', null, '18:30', 60, 'Gym'],
  ['Gym 6.30pm fri', '2026-12-18', '18:30', 60, 'Gym'], ['Lunch at 12 p.m.', null, '12:00', 60, 'Lunch'],
  ['Bus 12am', null, '00:00', 60, 'Bus'], ['Yoga 6-8pm', null, '18:00', 120, 'Yoga'], ['Trip 10-1pm', null, '10:00', 180, 'Trip'],
  ['Call 5:30-7pm', null, '17:30', 90, 'Call'], ['Work 9am-5pm', null, '09:00', 480, 'Work'], ['Film 10am-2', null, '10:00', 240, 'Film'],
]));
test('"at 5" is 17:00; 7 to 12, a zero in front and minutes without "at" stay as typed', () => like([
  ['call Bob at 5', null, '17:00', 60, 'call Bob'], ['Call at 1', null, '13:00', 60, 'Call'], ['Doctor 12.01 at 9', '2027-01-12', '09:00', 60, 'Doctor'],
  ['Call at 18', null, '18:00', 60, 'Call'], ['Call at 18h', null, '18:00', 60, 'Call'], ['Train at 05', null, '05:00', 60, 'Train'], ['Train at 5:30', null, '17:30', 60, 'Train'], ['Train 5:30', null, '05:30', 60, 'Train'], ['Train at 05:30', null, '05:30', 60, 'Train'], ['Train at 5:30 am', null, '05:30', 60, 'Train'], ['Train at 7:30', null, '07:30', 60, 'Train'], ['Meet at 5:30-7:00', null, '17:30', 90, 'Meet'], ['Meet at 5:30-19:00', null, '05:30', 810, 'Meet'], ['Dinner tonight 8:30', '2026-12-14', '20:30', 60, 'Dinner'],
  ['Dinner at 5 with Anna', null, '17:00', 60, 'Dinner with Anna'], ['Essay due fri at 5', '2026-12-18', '17:00', 60, 'Essay'],
  ['Dinner tonight at 8', '2026-12-14', '20:00', 60, 'Dinner'], ['tomorrow at 5 pick up kids', '2026-12-15', '17:00', 60, 'pick up kids'],
  ['Call Bob at 5, then Eva', null, '17:00', 60, 'Call Bob, then Eva'],
]));
test('hours after a day: "mon 10-11"', () => {
  like([
    ['Meeting mon 10-11', '2026-12-14', '10:00', 60, 'Meeting'], ['Meeting mon 10-11 with Anna', '2026-12-14', '10:00', 60, 'Meeting with Anna'],
    ['fri 10-11 team meeting', '2026-12-18', '10:00', 60, 'team meeting'], ['Work fri 9-5', '2026-12-18', '09:00', 480, 'Work'],
    ['Shift fri 6-14', '2026-12-18', '06:00', 480, 'Shift'], ['Study fri 2-4', '2026-12-18', '14:00', 120, 'Study'],
    ['Call fri 9:30-11', '2026-12-18', '09:30', 90, 'Call'], ['Call 10-11:30 tomorrow', '2026-12-15', '10:00', 90, 'Call'],
    ['Gym every mon 18-19', null, '18:00', 60, 'Gym'],
  ]);
  assert.equal(P('Meeting mon 10-11').event.type, 'offline');
  for (const [text, start, minutes] of [['Party fri 22-2', '22:00', 240], ['Party fri 8pm-12', '20:00', 240], ['Party fri 8pm-12:30', '20:00', 270], ['Party fri 21-12:15', '21:00', 195], ['Lunch fri 11:30-12:30', '11:30', 60]]) assert.deepEqual([P(text).time, P(text).badEnd], [{ start, minutes }, undefined], text); // on the next day
});
test('a weekday beside a time is a date, also in the middle of the text', () => like([
  ['Meeting fri 10:00 with Anna', '2026-12-18', '10:00', 60, 'Meeting with Anna'], ['Buy sun cream at 5', null, '17:00', 60, 'Buy sun cream'],
  ['Read chapter 3.4 at 17:00 today', '2026-12-14', '17:00', 60, 'Read chapter 3.4'],
]));
test('numbers that are not times stay in the title', () => {
  for (const text of ['read 9-10 pages', 'Look at 5 flats', 'Look at 10-11 flats', 'Read John 3:16-18', 'Trip 28-30 dec', 'Conference jan 10-11', 'Sun 16-18 dec trip',
    'Sleep 8h', 'Buy 5 apples', 'Match mon 3-1', 'Pay 20-25 eur', 'Sell at 5 €', 'Call at 5 or 6']) assert.deepEqual([P(text).time, P(text).title], [null, text], text);
  assert.deepEqual(T('Read tomorrow 9-10 pages'), ['2026-12-15', null, null, 'Read 9-10 pages']);
  assert.deepEqual(T('every day 2-3 glasses of water'), [null, null, null, '2-3 glasses of water']);
  assert.deepEqual(T('Lesson 5 - 18:00'), [null, '18:00', 60, 'Lesson 5 -']); // as before
  assert.deepEqual(T('Call 18:00 - 20 people'), [null, '18:00', 60, 'Call - 20 people']);
});
test('a month later stays in that month', () => {
  const at = (day, text) => parseQuick(text, { today: day, folders }).date;
  assert.equal(at('2027-01-31', 'Report next month'), '2027-02-28');
  assert.equal(at('2027-01-31', 'Report in 1 month'), '2027-02-28');
  assert.equal(at('2026-12-31', 'Report in 2 months'), '2027-02-28');
  assert.equal(at('2027-01-15', 'Report next month'), '2027-02-15');
});
// Today is Monday 14 December 2026.
const days = (rows) => { for (const [text, due, date, title] of rows) { const p = P(text); assert.deepEqual([p.due, p.date, p.title], [due, date, title], text); } };
test('more dates: day after tomorrow, 28th, years', () => {
  days([
    ['call the plumber day after tomorrow', null, '2026-12-16', 'call the plumber'], ['Report due the day after tomorrow', '2026-12-16', null, 'Report'],
    ['day after tomorrow call Bob', null, '2026-12-16', 'call Bob'], ['tomorrow, call Bob', null, '2026-12-15', 'call Bob'],
    ['call 28th december', null, '2026-12-28', 'call'], ['call 28th of december', null, '2026-12-28', 'call'], ['call december 28th', null, '2026-12-28', 'call'],
    ['Exam 15 jan 2028', null, '2028-01-15', 'Exam'], ['Exam jan 15, 2028', null, '2028-01-15', 'Exam'], ['Exam 15 jan', null, '2027-01-15', 'Exam'],
    ['Pay invoice 28th', null, '2026-12-28', 'Pay invoice'], ['Pay by the 5th', '2027-01-05', null, 'Pay'], ['Report due 14th', '2026-12-14', null, 'Report'],
    ['Dinner on the 28th with Anna', null, '2026-12-28', 'Dinner with Anna'], ['Meet Bob this friday', null, '2026-12-18', 'Meet Bob'],
    ['Walk 28 dec 2000 steps', null, '2026-12-28', 'Walk 2000 steps'],
  ]);
  assert.deepEqual(T('Exam 15 jan 2028 9:00'), ['2028-01-15', '09:00', 60, 'Exam']);
  assert.equal(parseQuick('Rent 31st', { today: '2027-02-10' }).date, '2027-03-31'); // February has no 31st
  for (const text of ['Read 2nd chapter', 'Visit 5th avenue', 'Meeting on the 5th floor', '1st aid kit', 'Finish 1st draft', 'Come 1st in the race', 'Is this sun cream ok']) days([[text, null, null, text]]);
});
test('more repeats, and their first day', () => {
  for (const [text, repeat, date, title] of [
    ['gym every mon wed fri', '1w:1,3,5', null, 'gym'], ['gym every mon, wed, and fri', '1w:1,3,5', null, 'gym'], ['gym every mon/wed', '1w:1,3', null, 'gym'],
    ['Standup every mon-fri', '1w:1,2,3,4,5', null, 'Standup'], ['Shift every fri to mon', '1w:0,1,5,6', null, 'Shift'], ['Gym every wednsday', '1w:3', null, 'Gym'],
    ['Trash out every other tuesday', '2w:2', null, 'Trash out'], ['Run every other day', '2d', null, 'Run'], ['Clean every weekend', '1w:6', null, 'Clean'],
    ['Pay rent 1st of every month', '1m', '2027-01-01', 'Pay rent'], ['Pay rent every month on the 1st', '1m', '2027-01-01', 'Pay rent'],
    ['every month on the 1st pay rent', '1m', '2027-01-01', 'pay rent'], ['Pay rent every 15th', '1m', '2026-12-15', 'Pay rent'],
    ['Pay rent 1st of every 3 months', '3m', '2027-01-01', 'Pay rent'], ['Pay tax every 5 may', '1y', '2027-05-05', 'Pay tax'],
    ['every monday, call Bob', '1w:1', null, 'call Bob'], ['Gym every monday from 1 jan', '1w:1', '2027-01-04', 'Gym'],
    ['every monday money talk', '1w:1', null, 'money talk'], ['Thank every friend', null, null, 'Thank every friend'], ['Check every room friday', null, '2026-12-18', 'Check every room'],
    ['Pay every 2nd tuesday', null, null, 'Pay every 2nd tuesday'], ['Every other book', null, null, 'Every other book'],
  ]) { const p = P(text); assert.deepEqual([p.repeat, p.date, p.title], [repeat, date, title], text); }
  assert.deepEqual(T('Gym every monday, 18:00'), [null, '18:00', 60, 'Gym']);
  assert.equal(P('Pay due 1st of every month').due, '2027-01-01');
  const wed = '2026-12-23';
  assert.deepEqual(['1w:1', '1w:1,3,5', '2w:2', '1w', '1m', ''].map((x) => firstOcc(x, wed)), ['2026-12-28', wed, '2026-12-29', wed, wed, wed]);
  assert.equal(typedDay(P('gym every monday'), '', wed), '2026-12-28');           // also with "no date"
  assert.equal(typedDay(P('gym every monday'), '2027-01-01', wed), '2027-01-04'); // from the selected day
  assert.equal(typedDay(P('gym'), '', wed), '');
  assert.equal(typedDay(P('gym every monday from 4 jan'), wed, wed), '2027-01-04');
});
test('a birthday has only a name and a date', () => {
  for (const [text, title] of [
    ['Anna bday 5 may', 'Anna’s birthday'], ["Anna's birthday 5.5", 'Anna’s birthday'], ['birthday of Anna 5th may', 'Anna’s birthday'], ['Anna birthday, 5 may', 'Anna’s birthday'],
    ['Mom and dad birthday 5 may', 'Mom and dad’s birthday'], ["Anna's 30th birthday 5 may", "Anna's 30th birthday"], ['birthday 5 may', 'Birthday'], ['Anna birthday 5 may 1990', 'Anna’s birthday (1990)'],
  ]) { const p = P(text); assert.deepEqual([p.event && p.event.type, p.date, p.title], ['birthday', '2027-05-05', title], text); }
  for (const [text, title] of [
    ['Buy birthday cake', 'Buy birthday cake'], ['Buy cake for Anna birthday 5 may', 'Buy cake for Anna birthday'], ['Birthday card for Eva fri', 'Birthday card for Eva'],
    ['Anna birthday party fri 18:00', 'Anna birthday party'], ['Anna birthday fri 18:00', 'Anna birthday'], ['Plan birthday 5 may', 'Plan birthday'], ['Anna birthday', 'Anna birthday'],
  ]) { const p = P(text); assert.deepEqual([p.event, p.title], [null, title], text); }
  assert.deepEqual(P('Anna birthday').maybe, { type: 'birthday', title: 'Anna’s birthday' });
  assert.equal(P('Buy birthday cake').maybe, undefined);
  assert.equal(parseQuick('Anna bday', { today, day: '2027-05-05' }).event.type, 'birthday'); // the user picked the day in Calendar
});
test('"online" is an event only with a time or a link; as a task nothing is lost', () => {
  for (const text of ['Buy shoes online', 'Meet Bob in person', 'Check online course']) { const p = P(text); assert.deepEqual([p.event, p.title], [null, text], text); }
  assert.deepEqual(P('Team call online').maybe, { type: 'online', title: 'Team call' });
  let p = P('Team call online 10:00');
  assert.deepEqual([p.event.type, p.title, p.asTask.title, p.asTask.event], ['online', 'Team call', 'Team call online', null]);
  p = P('Read https://example.com/x fri');
  assert.deepEqual([p.event.link, p.title, p.asTask.title, p.asTask.date], ['https://example.com/x', 'Read', 'Read https://example.com/x', '2026-12-18']);
});
test('what looks like a date, time or repeat but was not used is reported', () => {
  const left = (text) => P(text).unused.map((u) => [u.kind, u.text, u.wrong].join(' '));
  assert.deepEqual(left('Vacation 28 dec - 3 jan'), ['date 3 jan false']);
  assert.deepEqual(left('Netflix cancel 31 feb'), ['date 31 feb true']);
  assert.deepEqual(left('Call Bob 30.02'), ['date 30.02 true']);
  assert.deepEqual(left('Trip 28-30 dec'), ['date 28-30 dec false']);
  assert.deepEqual(left('Prepare monday meeting fri'), ['date fri false']);
  assert.deepEqual(left('Kids 8-10 tomorrow'), ['time 8-10 false']);
  assert.deepEqual(left('Call 25:00'), ['time 25:00 true']);
  assert.deepEqual(left('Lunch noon'), ['time noon false']);
  assert.deepEqual(left('Pay every 2nd tuesday'), ['repeat every 2nd tuesday false']);
  for (const text of ['Essay due fri #uni', 'Read chapters 3-4 tomorrow', 'read 9-10 pages tomorrow', 'Read chapter 3.4 today', 'Buy 1/2 kg butter', 'Buy sun cream', 'Meeting on the 5th floor',
    'gym every mon wed fri 18:00', 'Read John 3:16-18', 'Check every room', 'Anna bday 5 may', 'Work mon 9-5', 'Team call 10:00-11:00 online']) assert.deepEqual(left(text), [], text);
});
test('repeats', () => {
  assert.equal(P('Gym every mon and thu').repeat, '1w:1,4');
  assert.equal(P('Standup every weekday').repeat, '1w:1,2,3,4,5');
  assert.equal(P('Weekly review every fri').repeat, '1w:5');
  assert.equal(P('Weekly review every fri').title, 'Weekly review');
  assert.equal(repeatLabel('1w:1,2,3,4,5'), 'every weekday');
  assert.equal(repeatLabel('1d'), 'daily');
});
test('sub-folders and unknown folders', () => {
  assert.equal(P('Send offer #work/clients').cat, 'clients');
  const p = P('Buy paint #garden');
  assert.equal(p.cat, null);
  assert.equal(p.unknownFolder, 'garden');
  assert.equal(p.title, 'Buy paint #garden');
});

test('completing a repeating task keeps a done copy and moves it one step (v1 rule)', () => {
  const t = norm({ id: 'r', title: 'Reddit', date: '2026-12-12', repeat: '1d' });
  const kid = norm({ id: 'k', title: 'step', parent: 'r', status: 'done', closedAt: 5 });
  const out = completeChanges(t, [t, kid], { now: 100, today, id: () => 'copy' });
  assert.equal(out[0].id, 'r');
  assert.equal(out[0].date, '2026-12-13');           // one step, still overdue: each missed day comes back once
  assert.equal(out[0].status, 'active');
  assert.deepEqual([out[1].id, out[1].status, out[1].repeat, out[1].parent], ['copy', 'done', '', '']);
  assert.deepEqual([out[2].id, out[2].status], ['k', 'active']); // its done steps start over
  const plain = completeChanges(norm({ id: 'p', title: 'x' }), [], { now: 100, today });
  assert.deepEqual([plain.length, plain[0].status, plain[0].closedAt], [1, 'done', 100]);
});

test('time picker: typed times are tidied up, nonsense is refused', async () => {
  const { parseTime } = await import('../docs/js/timepick.js');
  const eq = (a, b) => assert.equal(parseTime(a), b);
  eq('9', '09:00'); eq('930', '09:30'); eq('0930', '09:30'); eq('9:30', '09:30'); eq('9.30', '09:30');
  eq('21', '21:00'); eq('21:5', '21:50'); eq('2359', '23:59'); eq('', '');
  eq('24', null); eq('9:75', null); eq('abc', null);
});

test('"sun cream" and "Daily Mail" are names', () => {
  days([['Put on sun cream every day', null, null, 'Put on sun cream'], ['Dinner on sun with Anna', null, '2026-12-20', 'Dinner with Anna'], ['Buy sun hat for sun', null, '2026-12-20', 'Buy sun hat'],
    ['Read Daily Mail', null, null, 'Read Daily Mail'], ['Send Weekly Report fri', null, '2026-12-18', 'Send Weekly Report']]);
  assert.deepEqual(['Put on sun cream every day', 'Read Daily Mail', 'Read Daily Mail every day', 'Weekly review', 'Send weekly report', 'Write 2 comments Daily'].map((x) => P(x).repeat), ['1d', null, '1d', '1w', '1w', '1d']);
  assert.deepEqual(P('Send Weekly Report').unused.map((u) => u.text), ['Weekly']); // the preview says that it does not repeat
});
test('a habit takes the amount and the days from the text', () => {
  const H = (s) => { const h = parseHabit(s, { today, folders }); return [h.title, h.target, h.unit, h.per, h.days]; };
  for (const [text, ...want] of [
    ['Meditate 10 minutes every day', 'Meditate', 10, 'minutes', 'day', null], ['Read 20 pages every mon wed sun', 'Read', 20, 'pages', 'day', [1, 3, 7]],
    ['Drink 8 glasses of water a day', 'Drink water', 8, 'glasses', 'day', null], ['Gym 3x a week', 'Gym', 3, 'times', 'week', null], ['Gym 3 times/week', 'Gym', 3, 'times', 'week', null],
    ['Call mum once a week', 'Call mum', 1, 'times', 'week', null], ['Brush teeth twice a day', 'Brush teeth', 2, 'times', 'day', null], ['Call mum every week', 'Call mum', 1, 'times', 'week', null],
    ['Walk 10,000 steps', 'Walk', 10000, 'steps', 'day', null], ['Walk 10k steps', 'Walk', 10000, 'steps', 'day', null], ['Study 1.5 hours a day', 'Study', 90, 'minutes', 'day', null],
    ['Read for 20 min before bed', 'Read before bed', 20, 'minutes', 'day', null], ['10 minutes every day', '10 minutes every day', 10, 'minutes', 'day', null],
    // no field for it: it stays in the title
    ['Run 2.5 km', 'Run', 2.5, 'km', 'day', null], ['Do 20 push-ups every day', 'Do 20 push-ups', 1, 'times', 'day', null], ['Clean every 2 weeks', 'Clean every 2 weeks', 1, 'times', 'day', null],
    ['Stretch every 10 minutes', 'Stretch every 10 minutes', 1, 'times', 'day', null], ['Meditate 10 min at 7:00', 'Meditate at 7:00', 10, 'minutes', 'day', null],
    ['Read', 'Read', undefined, undefined, 'day', null], ['Plan a day off', 'Plan a day off', undefined, undefined, 'day', null], ['Play once', 'Play once', undefined, undefined, 'day', null],
  ]) assert.deepEqual(H(text), want, text);
  assert.equal(parseHabit('Read 5 pages #uni', { today, folders }).cat, 'uni');
});
test('a quest takes the date and the number from the text', () => {
  const Q = (s) => { const q = parseQuest(s, { today, folders }); return [q.title, q.due, q.goal, q.unit]; };
  for (const [text, ...want] of [
    ['Lose 5 kg by 1 march', 'Lose 5 kg', '2027-03-01', 5, 'kg'], ['Get 20 clients', 'Get 20 clients', '', 20, 'clients'], ['Save 10 000 eur by june 1', 'Save 10 000 eur', '2027-06-01', 10000, 'eur'],
    ['Learn Spanish in 3 months', 'Learn Spanish', '2027-03-14', undefined, undefined], ['Finish chapter 3 fri', 'Finish chapter 3', '2026-12-18', undefined, undefined],
    ['Chapter 3 exam', 'Chapter 3 exam', '', undefined, undefined], ['Lose 5 kg every month', 'Lose 5 kg every month', '', undefined, undefined], ['Run a marathon', 'Run a marathon', '', undefined, undefined],
  ]) assert.deepEqual(Q(text), want, text);
  assert.equal(parseQuest('Finish thesis #uni', { today, folders }).cat, 'uni');
});
/* ---------- group 30 ---------- Today is Monday 14 December 2026, 10:02. */
const N = (text, day = today) => parseQuick(text, { today: day, folders, now: '10:02' });
const all = (rows) => { for (const [text, title, date, due, repeat, time] of rows) { const p = N(text); assert.deepEqual([p.title, p.date, p.due, p.repeat, p.time && `${p.time.start}+${p.time.minutes}`], [title, date || null, due || null, repeat || null, time || null], text); } };
test('days in words: "in two weeks", "end of month"', () => {
  all([
    ['Haircut in two weeks', 'Haircut', '2026-12-28'], ['Haircut in a month', 'Haircut', '2027-01-14'], ['Invoices at the end of the month', 'Invoices', '2026-12-31'], ['Report due eow', 'Report', '', '2026-12-18'],
    ['Rent last day of the month', 'Rent', '2026-12-31'], ['Clean at the weekend', 'Clean', '2026-12-19'], ['End of year review', 'End of year review'],
  ]);
  assert.deepEqual(['2026-12-18', '2026-12-19', '2026-12-20'].map((d) => N('Report eow', d).date), ['2026-12-18', '2026-12-20', '2026-12-20']);
  assert.equal(N('Invoices end of next month', '2027-01-31').date, '2027-02-28');
  assert.deepEqual([N('Leap party 29 feb').date, N('Leap party 29 feb', '2028-02-29').date, N('Leap party 29 feb', '2028-03-01').date], ['2028-02-29', '2028-02-29', '2032-02-29']);
});
test('times in words, ranges with "to", and how long', () => {
  all([
    ['Lunch at noon', 'Lunch', '', '', '', '12:00+60'], ['Essay due tomorrow at noon', 'Essay', '', '2026-12-15', '', '12:00+60'], ['Breakfast half past 8', 'Breakfast', '', '', '', '08:30+60'],
    ['Meet at quarter to 6', 'Meet', '', '', '', '17:45+60'], ['Movie at 1830', 'Movie', '', '', '', '18:30+60'], ['Movie fri 18.30', 'Movie', '2026-12-18', '', '', '18:30+60'], ['Movie 18h', 'Movie', '', '', '', '18:00+60'],
    ['Study 9-10', 'Study', '', '', '', '09:00+60'], ['Study 9 to 10:30', 'Study', '', '', '', '09:00+90'], ['Workshop from 3 to 5', 'Workshop', '', '', '', '15:00+120'], ['Shift 5pm to 11pm', 'Shift', '', '', '', '17:00+360'],
    ['Study tomorrow 14:00 for 2 hours', 'Study', '2026-12-15', '', '', '14:00+120'], ['Bake at 7 for an hour and a half', 'Bake', '', '', '', '07:00+90'],
    ['Ring Ana in 30 minutes', 'Ring Ana', today, '', '', '10:30+60'], ['Email due in an hour', 'Email', '', today, '', '11:00+60'],
    ['Lecture tue 10-12 room B204', 'Lecture room B204', '2026-12-15', '', '', '10:00+120'],
  ]);
  assert.deepEqual([parseQuick('Call in 30 min', { today: '2026-12-31', now: '23:40' })].map((p) => [p.date, p.time.start]), [['2027-01-01', '00:10']]);
  for (const text of ['Pay 1830', 'Pay 1200', 'Read 1984', 'Read 9-10', 'Read chapters 9-10', 'Kids 8-10', 'Conference jan 10-11', 'Count from 1 to 10', 'Move the call from 9:00 to 10:30', 'Look at 9 to 10 flats', 'Run 5 km in 30 minutes', 'Study for 2 hours', 'Fast 16h', 'Watch High Noon'])
    all([[text, text]]);
  assert.equal(N('Party 5 jan 2030').date, '2030-01-05');
});
test('the part of the day belongs to the day', () => all([
  ['Call bank Tuesday morning', 'Call bank', '2026-12-15', '', '', '09:00+60'], ['Call dad every sunday evening', 'Call dad', '', '', '1w:0', '19:00+60'], ['Party tomorrow night at 8', 'Party', '2026-12-15', '', '', '20:00+60'],
  ['Run tomorrow morning at 5', 'Run', '2026-12-15', '', '', '05:00+60'], ['Friday morning meeting', 'morning meeting', '2026-12-18'],
]));
test('repeats without "every"', () => {
  all([['Gym mon wed fri', 'Gym', '', '', '1w:1,3,5'], ['Gym tue and thu at 7', 'Gym', '', '', '1w:2,4', '07:00+60'], ['Standup weekdays', 'Standup', '', '', '1w:1,2,3,4,5'], ['Run on weekends', 'Run', '', '', '1w:6'], ['Check weekdays schedule', 'Check weekdays schedule']]);
  assert.deepEqual(parseHabit('Gym mon wed fri', { today }).days, [1, 3, 5]);
});
test('text that is understood only in part stays complete', () => {
  for (const [text, kind, part] of [['Report last monday', 'date', 'last monday'], ['Payroll last friday of the month', 'date', 'last friday of the month'], ['Payroll last friday of every month', 'repeat', 'last friday of every month'],
    ['Trip fri sat sun', 'date', 'fri sat sun'], ['Milk today and tomorrow', 'date', 'today and tomorrow'], ['Report yesterday', 'date', 'yesterday'], ['Save 1000 by june', 'date', 'by june']]) {
    const p = N(text); assert.deepEqual([p.title, p.date, p.repeat, p.unused.map((u) => [u.kind, u.text])], [text, null, null, [[kind, part]]], text);
  }
  const p = N('Vitamins daily until 5 jan'); // a repeating task has no last day: no deadline
  assert.deepEqual([p.title, p.due, p.date, p.repeat, p.unused], ['Vitamins until 5 jan', null, null, '1d', [{ kind: 'end', text: 'until 5 jan', wrong: false }]]);
  assert.equal(N('Essay until 5 jan').due, '2027-01-05');
  assert.equal(N('Essay every week due fri').due, '2026-12-18');
});
test('the full text is offered when a word can be a part of the name', () => {
  for (const [text, title] of [['Watch Friday Night Lights', 'Watch Night Lights'], ['Sunday roast recipe', 'roast recipe'], ['Watch The Tonight Show', 'Watch The Show'], ['Watch Black Friday', 'Watch Black'], ['Learn CSS in 30 minutes', 'Learn CSS']]) {
    const p = N(text); assert.deepEqual([p.title, p.full.title, p.full.date], [title, text, null], text);
  }
  const p = N('Friday Night Lights with Eva 20:00'); assert.deepEqual([p.full.title, p.full.time.start], ['Friday Night Lights with Eva', '20:00']);
  assert.equal(N('Watch Friday Night Lights tomorrow').full.date, '2026-12-15');
  for (const text of ['Essay due fri #uni', 'Dentist tomorrow 10:00', 'Party on friday with Eva', 'tomorrow, call Bob', 'Meds daily at 8', 'Gym every monday with Eva', 'Lunch friday']) assert.equal(N(text).full, undefined, text);
});
test('a number before "per day" is the amount of a habit', () => {
  const h = (text) => { const p = parseHabit(text, { today }); return [p.title, p.target, p.unit, p.per]; };
  assert.deepEqual([h('Water 2 per day'), h('Push ups 20 per day'), h('Gym 3 / week')], [['Water', 2, 'times', 'day'], ['Push ups', 20, 'times', 'day'], ['Gym', 3, 'times', 'week']]);
  assert.deepEqual(h('Vitamin B12 per day'), ['Vitamin B12', 1, 'times', 'day']);
});
test('"habit Stretch" and "quest: Read 12 books" say what the item is', () => {
  assert.deepEqual([saidKind('habit Stretch'), saidKind('New quest: Read 12 books'), saidKind('new goal Save 1000')], [{ kind: 'habit', text: 'Stretch' }, { kind: 'quest', text: 'Read 12 books' }, { kind: 'quest', text: 'Save 1000' }]);
  for (const text of ['Habit tracker setup', 'Quest for Glory', 'Goal review', 'habit', 'Stretch habit']) assert.equal(saidKind(text), null, text);
});
test('pasted lines', () => {
  assert.deepEqual(splitLines('- Milk\r\n* Bread\n\n[ ] Eggs\n• Tea'), ['Milk', 'Bread', 'Eggs', 'Tea']);
  assert.deepEqual(splitLines('1. Milk\n2) Bread'), ['Milk', 'Bread']);
  assert.deepEqual(splitLines('2.5 km run\n-5 degrees\n1. chapter'), ['2.5 km run', '-5 degrees', '1. chapter']);
  assert.deepEqual(splitLines('One line'), ['One line']);
});
