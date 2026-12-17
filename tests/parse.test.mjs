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
