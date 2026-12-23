import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuick } from '../docs/js/parse.js';
import { norm, completeChanges, repeatLabel } from '../docs/js/model.js';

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
test('"at 5" is 17:00; 7 to 12, a zero in front and minutes stay as typed', () => like([
  ['call Bob at 5', null, '17:00', 60, 'call Bob'], ['Call at 1', null, '13:00', 60, 'Call'], ['Doctor 12.01 at 9', '2027-01-12', '09:00', 60, 'Doctor'],
  ['Call at 18', null, '18:00', 60, 'Call'], ['Call at 18h', null, '18:00', 60, 'Call'], ['Train at 05', null, '05:00', 60, 'Train'], ['Train at 5:30', null, '05:30', 60, 'Train'],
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
  assert.equal(P('Party fri 22-2').badEnd, '02:00');
  assert.equal(P('Party fri 8pm-12').badEnd, '00:00');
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
