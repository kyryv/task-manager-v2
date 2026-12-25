// New data that this version reads and keeps, but does not make yet: events that end on the next day (`endNext`), and
// the day of the month that a monthly task is meant for (collection taskdays).
import test from 'node:test';
import assert from 'node:assert/strict';
import { norm, normEvent, endOf, lengthOf, movedTime, eventsInto, eventsOn, undoItem, normMonthDay, meantDay, advance, completeChanges,
  skipMissed, skipChanges, laterRepeats, movableToToday, addMonths, TASK_FIELDS } from '../docs/js/model.js';
import { planChange, scopesOf } from '../docs/js/series.js';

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
  assert.deepEqual(movedTime(plain, '22:30'), { start: '22:30', end: '23:59' }, 'an event of one day does not get the new field');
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
