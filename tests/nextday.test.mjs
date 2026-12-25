// Events that end on the next day (`endNext`), and the day of the month that a monthly task is meant for (collection taskdays).
import test from 'node:test';
import assert from 'node:assert/strict';
import { norm, normEvent, endOf, lengthOf, movedTime, eventsInto, eventsOn, undoItem, normMonthDay, meantDay, advance, completeChanges,
  skipMissed, skipChanges, laterRepeats, movableToToday, addMonths, addDays, TASK_FIELDS, timeSpan, timesTo, newMonthDay } from '../docs/js/model.js';
import { planChange, scopesOf } from '../docs/js/series.js';
import { makeHistory, planUndo } from '../docs/js/undo.js';

const party = (o = {}) => normEvent({ id: 'p', title: 'Party', type: 'offline', date: '2026-12-31', start: '22:00', end: '23:59', endNext: '02:00', ...o }, 1);

test('after midnight: the end counts only with a start and an end at 23:59', () => {
  assert.equal(party().endNext, '02:00');
  assert.equal(party({ endNext: '00:00' }).endNext, '00:00');
  assert.equal(party({ endNext: '22:00' }).endNext, '22:00'); // 24 hours at most
  for (const o of [{ endNext: '22:01' }, { endNext: '2:00' }, { endNext: 5 }, { end: '23:00' }, { end: '' }, { start: '' }, { type: 'birthday' }]) assert.equal('endNext' in party(o), false, JSON.stringify(o));
  assert.equal('endNext' in normEvent({ id: 'a', title: 'a', date: '2026-12-31', start: '22:00', end: '23:59' }), false, 'other events look as before');
});
test('after midnight: length, text and a new start', () => {
  assert.equal(endOf(party()), '02:00'); assert.equal(lengthOf(party()), 240);
  assert.equal(lengthOf(party({ endNext: '00:00' })), 120);
  assert.deepEqual(movedTime(party(), '23:00'), { start: '23:00', end: '23:59', endNext: '03:00' });
  assert.deepEqual(movedTime(party(), '20:00'), { start: '20:00', end: '23:59', endNext: '00:00' });
  assert.deepEqual(movedTime(party(), '18:00'), { start: '18:00', end: '22:00', endNext: '' });
  const plain = normEvent({ id: 'a', title: 'a', date: '2026-12-31', start: '21:00', end: '23:00' });
  assert.deepEqual(movedTime(plain, '22:30'), { start: '22:30', end: '23:59', endNext: '00:30' }, 'an event of one day can move over midnight');
  assert.deepEqual(movedTime(plain, '22:00'), { start: '22:00', end: '23:59', endNext: '00:00' });
  for (const start of ['00:00', '09:15', '19:59', '20:00', '23:45']) { // the length stays, whatever the start is
    const m = party(movedTime(party(), start)); assert.equal(lengthOf(m), 240, start);
  }
});
test('after midnight: the next day knows about it, but it is not an event of that day', () => {
  const list = [party(), party({ id: 'q', endNext: '00:00' }), party({ id: 'r', date: '2026-12-30' }), party({ id: 's', status: 'deleted' })];
  assert.deepEqual(eventsInto(list, '2027-01-01').map((e) => e.id), ['p']);
  assert.deepEqual(eventsOn(list, '2027-01-01'), []);
  const weekly = party({ date: '2026-12-18', repeat: '1w', skip: ['2026-12-25'] });
  assert.deepEqual(['2026-12-19', '2026-12-26', '2027-01-02'].map((d) => eventsInto([weekly], d).length), [1, 0, 1]);
});
test('after midnight: series, Undo and a second saving keep it', () => {
  const weekly = party({ date: '2026-12-18', repeat: '1w' });
  const one = planChange(weekly, '2026-12-25', 'one', { date: '2026-12-26' }, 'new', 5);
  assert.deepEqual(one.events.map((e) => [e.id, e.date, e.start, e.end, e.endNext]), [['p', '2026-12-18', '22:00', '23:59', '02:00'], ['new', '2026-12-26', '22:00', '23:59', '02:00']]);
  assert.ok(scopesOf(weekly, '2026-12-25', { start: '22:00', end: '23:59', endNext: '03:00' }).length > 1, 'another end is a question about the dates');
  assert.deepEqual(scopesOf(weekly, '2026-12-25', { start: '22:00', end: '23:59', endNext: '02:00' }), []);
  const after = party({ start: '18:00', end: '22:00', endNext: '' });
  assert.deepEqual(normEvent(undoItem(party(), after, { ...after, desc: 'note' }), 1), party({ desc: 'note' }));
  assert.deepEqual(undoItem(after, party(), party()), after, 'Undo takes the field away again');
  assert.deepEqual(normEvent(party(), 1), party());
});

const rent = (date, o = {}) => norm({ id: 'r', title: 'Pay rent', repeat: '1m', date, ...o }), FEB = '2027-02-28', REC = { day: 31, at: FEB };
test('day 31: a record that is not complete does not count', () => {
  assert.deepEqual(normMonthDay({ day: 31, at: FEB, updated: 5 }), REC);
  for (const v of [null, undefined, {}, { day: 28, at: FEB }, { day: 32, at: FEB }, { day: '31', at: FEB }, { day: 31, at: 'x' }]) assert.equal(normMonthDay(v), null);
});
test('day 31: after February it goes back to the 31st', () => {
  assert.equal(advance(rent(FEB), FEB).date, '2027-03-28', 'without a record as before');
  assert.equal(advance(rent(FEB), FEB, REC).date, '2027-03-31');
  assert.equal(advance(rent('', { due: FEB }), FEB, REC).due, '2027-03-31');
  assert.equal(advance(rent(FEB), FEB, { day: 30, at: FEB }).date, '2027-03-30');
  assert.equal(advance(rent('2027-04-30', { repeat: '1m' }), FEB, { day: 31, at: '2027-04-30' }).date, '2027-05-31');
  assert.equal(advance(rent(FEB, { repeat: '3y' }), FEB, { day: 29, at: FEB }).date, '2030-02-28');
  assert.equal(advance(rent('2027-02-28', { repeat: '1y' }), FEB, { day: 29, at: FEB }).date, '2028-02-29');
  assert.equal(addMonths('2027-01-31', 1), FEB);
});
test('day 31: a record of another date or rule does not count', () => {
  assert.equal(meantDay(rent('2027-03-28'), REC), 0, 'someone picked another day, or v1 moved it');
  assert.equal(meantDay(rent(FEB, { repeat: '4w' }), REC), 0);
  assert.equal(meantDay(rent(FEB, { repeat: '' }), REC), 0);
  assert.equal(meantDay(rent('2027-03-30'), { day: 31, at: '2027-03-30' }), 0, 'not the last day of the month');
});
test('day 31: completing, skipping and the later dates use the same day, and tasks keep the 18 fields', () => {
  const t = rent(FEB), done = completeChanges(t, [t], { now: 1, today: FEB, id: () => 'c', rec: REC });
  assert.deepEqual(done.map((x) => x.date), ['2027-03-31', FEB]);
  done.forEach((x) => assert.deepEqual(Object.keys(norm(x)).sort(), [...TASK_FIELDS].sort()));
  assert.equal(skipMissed(t, '2027-03-05', REC).date, '2027-03-31');
  assert.equal(skipChanges(t, [t], { now: 1, today: '2027-04-02', rec: REC })[0].date, '2027-04-30');
  const on = (d, m) => laterRepeats([t], d, m).length;
  assert.deepEqual([on('2027-03-28', {}), on('2027-03-31', {}), on('2027-03-28', { r: REC }), on('2027-03-31', { r: REC }), on('2027-04-30', { r: REC }), on('2027-05-31', { r: REC })], [1, 0, 0, 1, 1, 1]);
  assert.deepEqual(movableToToday([t], '2027-03-31', { r: REC }).length, 1);
  assert.deepEqual(movableToToday([t], '2027-03-28', { r: REC }).length, 0);
});

test('after midnight: a typed end', () => {
  assert.deepEqual(timesTo('22:00', '02:00'), { start: '22:00', end: '23:59', endNext: '02:00' });
  assert.deepEqual(timesTo('22:00', '00:00'), { start: '22:00', end: '23:59', endNext: '00:00' });
  assert.deepEqual(timesTo('22:00', '23:30'), { start: '22:00', end: '23:30', endNext: '' });
  assert.equal(timesTo('19:00', '07:00').endNext, '07:00');
  for (const [a, b] of [['19:00', '07:01'], ['13:00', '02:00'], ['17:00', '05:30'], ['10:00', '09:00'], ['10:00', '10:00']]) assert.equal(timesTo(a, b), null, `${a}-${b} is a typing mistake`);
  for (let m = 0; m < 1440; m += 7) for (const len of [15, 60, 240, 720]) { // every span gives an event of that length
    const start = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    if (start === '23:59') continue;
    const e = normEvent({ id: 'a', title: 'a', date: '2026-12-31', ...timeSpan(start, len) }); assert.equal(lengthOf(e), len, `${start} ${len}`);
  }
});

// Completing again and again, as the app does it.
const chain = (t, n, rec = null) => { const out = []; for (let i = 0; i < n; i++) { const [m] = completeChanges(t, [t], { now: 1, today: t.date || t.due, id: () => 'c', rec }); rec = newMonthDay(t, rec, m.date || m.due) || rec; t = m; out.push(t.date || t.due); } return out; };
test('day 31: a monthly task keeps its day over the years', () => {
  assert.deepEqual(chain(rent('2026-12-31'), 6), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30']);
  assert.deepEqual(chain(rent('', { due: '2027-01-30' }), 3), ['2027-02-28', '2027-03-30', '2027-04-30']);
  assert.deepEqual(chain(rent('2026-12-31', { repeat: '2m' }), 5), ['2027-02-28', '2027-04-30', '2027-06-30', '2027-08-31', '2027-10-31'], 'several short months in a row');
  assert.deepEqual(chain(rent('2024-02-29', { repeat: '1y' }), 4), ['2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
  chain(rent('2026-12-31'), 36).forEach((d) => { const next = new Date(d + 'T12:00'); next.setDate(next.getDate() + 1); assert.equal(next.getDate(), 1, d + ' is the last day of its month'); });
  assert.deepEqual(chain(rent('2027-01-28'), 3), ['2027-02-28', '2027-03-28', '2027-04-28'], 'day 28 stays day 28');
});
test('day 31: a record only when the month is too short', () => {
  assert.deepEqual(newMonthDay(rent('2027-01-31'), null, FEB), REC);
  assert.equal(newMonthDay(rent('2026-12-31'), null, '2027-01-31'), null);
  assert.equal(newMonthDay(rent(FEB), REC, '2027-03-31'), null);
  assert.deepEqual(newMonthDay(rent('2027-02-28', { repeat: '2m' }), REC, '2027-04-30'), { day: 31, at: '2027-04-30' });
  for (const o of [{ repeat: '1w' }, { repeat: '' }]) assert.equal(newMonthDay(rent('2027-01-31', o), null, FEB), null);
});
test('day 31: the later dates in Day agree with completing', () => {
  for (const [t, rec] of [[rent('2026-12-31'), null], [rent(FEB), REC], [rent('2027-01-30', { repeat: '2m' }), null], [rent('', { due: '2027-01-31' }), null]]) {
    const real = new Set(chain(t, 14, rec)), from = t.date || t.due;
    for (let i = 1; i <= 365; i++) { const d = addDays(from, i); assert.equal(laterRepeats([t], d, rec ? { r: rec } : {}).length > 0, real.has(d), `${from} ${t.repeat} ${d}`); }
  }
});
test('day 31: Undo puts the record back, but not over a newer one', () => {
  const was = rent('2027-01-31'), after = rent(FEB), h = makeHistory();
  const step = h.push({ label: 'x', tasks: [[was, after]], monthDays: { r: [null, REC] } }, 1);
  const st = (o) => ({ tasks: [after], events: [], goals: [], reminders: [], times: {}, logs: {}, folders: [], monthDays: { r: REC }, ...o });
  assert.deepEqual(planUndo(step, st()).monthDays, { r: null });
  assert.equal(planUndo(step, st()).tasks[0].date, '2027-01-31');
  const later = planUndo(step, st({ tasks: [rent('2027-03-31')], monthDays: { r: { day: 31, at: '2027-04-30' } } }));
  assert.deepEqual([later.tasks, later.monthDays, later.did], [[], {}, false]);
});
