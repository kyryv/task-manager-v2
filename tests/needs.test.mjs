// What an event needs: "Register", "Bring a gift". One field for each, so two devices and older versions keep them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normEvent, newNeeds, needsOf, needsLeft, tickedNeed, renamedNeed, isNeed, changedEvent, addDays, NEED_MAX, NEEDS_MAX } from '../docs/js/model.js';
import { planChange } from '../docs/js/series.js';
import { diff, rebase, oddKeys } from '../docs/js/merge.js';
import { planUndo } from '../docs/js/undo.js';

const day = '2026-12-28';
const party = (more = {}) => normEvent({ id: 'p', title: 'Party', date: day, created: 1, updated: 1, ...newNeeds(['Register', 'Bring a gift'], 1e12), ...more });
const keys = (e) => Object.keys(e).filter(isNeed).sort();
const tick = (e, i, d, on = true) => ({ ...e, [keys(e)[i]]: tickedNeed(e, keys(e)[i], d, on) });
const done = (e, d) => needsOf(e, d).map((n) => n.done);

test('requirements keep their order, and empty ones are left out', () => {
  const e = normEvent({ title: 'x', date: day, ...newNeeds(['  Register \n online ', '', '   ', 'A | B', 'Third'], 1e12) });
  assert.deepEqual(needsOf(e, day).map((n) => [n.text, n.done]), [['Register online', false], ['A | B', false], ['Third', false]]);
  assert.ok(keys(e).every((k) => /^[a-z][a-zA-Z0-9]{0,29}$/.test(k)));
});
test('a tick on a single event stays when the event moves', () => {
  const e = tick(party(), 0, day);
  assert.deepEqual(done(e, day), [true, false]);
  assert.deepEqual(done(changedEvent(e, { date: '2027-01-05' }), '2027-01-05'), [true, false]);
  assert.deepEqual(done(tick(e, 0, day, false), day), [false, false]);
});
test('each date of a repeating event has its own ticks', () => {
  const next = addDays(day, 7), e = tick(party({ repeat: '1w' }), 0, day);
  assert.deepEqual([done(e, day), done(e, next)], [[true, false], [false, false]]);
  const both = tick(e, 0, next);
  assert.deepEqual([done(both, day)[0], done(both, next)[0]], [true, true]);
  assert.deepEqual([done(tick(both, 0, next, false), day)[0], done(tick(both, 0, next, false), next)[0]], [true, false]);
});
test('a birthday is ready for one year', () => {
  const e = tick(party({ type: 'birthday' }), 1, '2026-12-28');
  assert.deepEqual([done(e, '2026-12-28')[1], done(e, '2027-12-28')[1]], [true, false]);
  assert.equal(done(changedEvent(e, { date: '2026-12-20' }), '2026-12-20')[1], true); // the date was wrong
});
test('ticks go along when an event starts or stops repeating', () => {
  const weekly = normEvent(changedEvent(tick(party(), 0, day), { repeat: '1w' }));
  assert.deepEqual([done(weekly, day), done(weekly, addDays(day, 7))], [[true, false], [false, false]]);
  const bday = normEvent(changedEvent(tick(party(), 0, day), { type: 'birthday' }));
  assert.deepEqual([done(bday, day)[0], done(bday, '2027-12-28')[0]], [true, false]);
  const next = addDays(day, 7), only = (d) => planChange(weekly, d, 'one', { start: '10:00', end: '11:00' }, 'new').events;
  assert.deepEqual(done(only(day)[1], day), [true, false]); // it has the list and the ticks of its own day …
  assert.deepEqual(done(only(next)[1], next), [false, false]); // … not those of another day
  assert.deepEqual(done(only(next)[0], day), [true, false]);
});
test('a moved series keeps what is ready', () => {
  const e = tick(party({ repeat: '1w' }), 0, day), to = addDays(day, 1);
  const r = planChange(e, day, 'all', { date: to }, 'new');
  assert.deepEqual([done(r.events[0], to)[0], done(r.events[0], addDays(to, 7))[0]], [true, false]);
});
test('the count shows only while something is open and the day is not over', () => {
  const e = tick(party(), 0, day);
  assert.deepEqual(needsLeft(e, day, day), { done: 1, all: 2 });
  assert.equal(needsLeft(e, day, addDays(day, 1)), null);
  assert.equal(needsLeft(tick(e, 1, day), day, day), null);
  assert.equal(needsLeft(normEvent({ title: 'x', date: day }), day, day), null);
});
test('the longest text with all its ticks still is a field that older versions keep', () => {
  let e = party({ repeat: '1d', ...newNeeds(['y'.repeat(500)], 2e12) }); const k = keys(e)[2];
  for (let i = 0; i < 30; i++) e = { ...e, [k]: tickedNeed(e, k, addDays(day, i), true) };
  assert.ok(e[k].length <= 300, String(e[k].length));
  assert.equal(needsOf(e, day)[2].text.length, NEED_MAX);
  assert.deepEqual([done(e, addDays(day, 29))[2], done(e, addDays(day, 22))[2]], [true, true]);
  assert.ok(NEEDS_MAX < 20); // so many fields that they do not know
});
test('nothing of a requirement is lost between storage and screen', () => {
  const raw = { ...party(), ...Object.fromEntries(Array.from({ length: 18 }, (_, i) => Object.entries(newNeeds(['n' + i], 2e12 + i))[0])) };
  assert.deepEqual(oddKeys(raw, normEvent(raw)), []);
  assert.equal(needsOf(normEvent(raw), day).length, 20);
});
test('two devices: one ticks, the other adds, renames and removes', () => {
  const was = party(), [a, b] = keys(was), phone = { ...tick(was, 0, day), updated: 2 };
  const pc = normEvent({ ...was, ...newNeeds(['Parking'], 2e12), [b]: undefined, updated: 3 });
  const p = diff('events', was, phone);
  assert.deepEqual(Object.keys(p.set).sort(), [a, 'updated'].sort());
  assert.deepEqual(diff('events', was, pc).gone, [b]);
  assert.deepEqual(needsOf(rebase('events', was, phone, pc), day).map((n) => [n.text, n.done]), [['Register', true], ['Parking', false]]);
  assert.deepEqual(needsOf({ ...was, [a]: renamedNeed(phone, a, 'Sign up') }, day)[0], { key: a, text: 'Sign up', done: true });
});
test('Undo brings a removed requirement back and keeps a tick from later', () => {
  const was = party(), [a, b] = keys(was), after = normEvent({ ...was, [a]: undefined });
  const now = tick(after, 0, day), st = { tasks: [], events: [now], goals: [], reminders: [] };
  const [back] = planUndo({ events: [[was, after]] }, st).events;
  assert.deepEqual(needsOf(back, day).map((n) => [n.key, n.done]), [[a, false], [b, true]]);
});
