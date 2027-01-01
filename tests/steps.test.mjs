// A step of several tasks: `parent` is the first main task, `links` has the others (steps.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completeChanges, homesFor, isRoot, norm, normEvent, progressOf, skipChanges, stepsInOrder, stepsOf } from '../docs/js/model.js';
import { canLink, isAbove, linkKey, mainOf, lateFields, lateFor, mainsOf, notNeeded, orderIn, stepOf } from '../docs/js/steps.js';
import { isGoal, nextStep, questProgress } from '../docs/js/goals-model.js';
import { recordsOf, VALUES } from '../docs/js/kinds.js';
import { planDiscard, planUndo } from '../docs/js/undo.js';

const T = '2027-01-01';
const task = (id, o) => norm({ id, title: id, created: 1, updated: 1, order: 1, ...o });
const ids = (list) => list.map((t) => t.id);
// paint belongs to the room, and to the fence too
const room = task('room'), fence = task('fence'), paint = task('paint', { parent: 'room', order: 5 }), tape = task('tape', { parent: 'room', order: 2 }), nails = task('nails', { parent: 'fence', order: 7 });
const all = [room, fence, paint, tape, nails], links = { [linkKey('paint', 'fence')]: { order: 3 } }, find = (list) => (id) => list.find((t) => t.id === id);
const put = (list, ...changed) => list.map((t) => changed.find((c) => c.id === t.id) || t);
const st = (o) => ({ tasks: [], events: [], goals: [], reminders: [], folders: [], times: {}, logs: {}, monthDays: {}, links: {}, details: {}, ...o });

test('the key of a link holds both ids', () => {
  const key = linkKey('a-2027-01-01', 'b');
  assert.deepEqual([stepOf(key), mainOf(key)], ['a-2027-01-01', 'b']);
  assert.equal(canLink('a', 'b~c'), false);
});
test('the step is in both lists, each with its own order, and never twice', () => {
  assert.deepEqual(ids(stepsInOrder('room', all, links)), ['tape', 'paint']);
  assert.deepEqual(ids(stepsInOrder('fence', all, links)), ['paint', 'nails']);
  assert.deepEqual(ids(stepsOf('fence', all)), ['nails']); // without the links: what version 1 knows
  assert.deepEqual(ids(stepsOf('room', all, { [linkKey('paint', 'room')]: { order: 1 } })), ['paint', 'tape']);
  assert.deepEqual(mainsOf(paint, links), ['room', 'fence']);
  assert.deepEqual([orderIn(paint, 'room', links), orderIn(paint, 'fence', links)], [5, 3]);
});
test('done once, it counts for both', () => {
  const list = put(all, { ...paint, status: 'done' });
  assert.deepEqual(['room', 'fence'].map((id) => progressOf({ id }, list, links)), [{ done: 1, all: 2 }, { done: 1, all: 2 }]);
  assert.equal(questProgress(fence, list, links).done, 1);
  assert.equal(nextStep(fence, all, links).id, 'paint');
});
test('it stands on its own only when no main task is left', () => {
  const root = (list, l = links) => isRoot(list.find((t) => t.id === 'paint'), list, [], T, l);
  assert.equal(root(all), false);
  assert.equal(root(put(all, { ...room, status: 'deleted' })), false); // the fence still has it
  assert.equal(root(put(all, { ...room, status: 'deleted' }), {}), true);
  assert.equal(root(put(all, { ...room, status: 'done' }, { ...fence, status: 'done' })), true); // open, but both are done
  assert.equal(root(put(all, { ...paint, parent: '' })), false); // version 1 took it out of the first one
  const e = normEvent({ id: 'e', title: 'E', date: '2027-02-01' });
  assert.equal(isRoot({ ...paint, parent: 'e' }, all, [e], T, {}), false);
});
test('a task is never inside itself, also through a further main task', () => {
  const l = { ...links, [linkKey('fence', 'garden')]: { order: 1 } }, list = [...all, task('garden')];
  assert.equal(isAbove('garden', 'paint', find(list), l), true);
  assert.equal(isAbove('paint', 'garden', find(list), l), false);
  assert.deepEqual(ids(homesFor('garden', list, l)), ['room', 'tape']);
  assert.equal(isAbove('x', 'paint', find(list), { ...l, [linkKey('room', 'paint')]: { order: 1 } }), false); // a circle from two devices ends
});
test('"Complete all" completes a shared step too', () => {
  assert.deepEqual(ids(completeChanges(fence, all, { withSteps: true, links })).sort(), ['fence', 'nails', 'paint']);
});
test('a new round of a repeating task leaves a shared step done while another open task needs it', () => {
  const list = put(all, { ...fence, repeat: '1w', date: '2026-12-20' }, { ...paint, status: 'done' }, { ...nails, status: 'done' }), rep = list[1], again = (l) => ids(l).filter((x) => x === 'paint' || x === 'nails');
  assert.deepEqual(again(completeChanges(rep, list, { links, today: T })), ['nails']);
  assert.deepEqual(again(skipChanges(rep, list, { links, today: T })), ['nails']);
  assert.deepEqual(again(completeChanges(rep, put(list, { ...room, status: 'done' }), { links, today: T })).sort(), ['nails', 'paint']);
});
test('Trash: a step that another open task needs stays, with its own steps', () => {
  const brush = task('brush', { parent: 'paint' }), list = [...all, brush], go = (roots, l = list) => ids(notNeeded(l.filter((t) => ['paint', 'tape', 'brush'].includes(t.id)), new Set(roots), find(l), links)).sort();
  assert.deepEqual(go(['room']), ['tape']);
  assert.deepEqual(go(['room', 'fence']), ['brush', 'paint', 'tape']);
  assert.deepEqual(go(['room'], put(list, { ...fence, status: 'done' })), ['brush', 'paint', 'tape']);
});
test('deleted for good: the links of a step and of a main task go with it', () => {
  const s = st({ tasks: all, links, details: { 'paint~place': { text: 'Shop' }, 'room~link': { text: 'https://a.cz' } } });
  assert.deepEqual([recordsOf('task', ['paint'], s).links, recordsOf('task', ['paint'], s).details], [['paint~fence'], ['paint~place']]);
  assert.deepEqual([recordsOf('task', ['fence'], s).links, recordsOf('task', ['fence'], s).details], [['paint~fence'], []]);
});
test('records that are not valid are ignored', () => {
  assert.equal(VALUES.links.read({ step: 'a', task: 'b' }), null);
  assert.deepEqual(VALUES.links.write({ order: 3 }, 'a~b'), { step: 'a', task: 'b', order: 3 });
  assert.equal(VALUES.details.read({ text: '  ' }), null);
  assert.deepEqual(VALUES.details.write({ text: 'Prague' }, 'a~place'), { task: 'a', what: 'place', text: 'Prague' });
});
test('Undo takes a link back; × in the editor of the main task does too', () => {
  const key = 'paint~fence', step = { label: 'x', links: { [key]: [null, { order: 3 }] } }, now = st({ tasks: all, links });
  assert.deepEqual(planUndo(step, now).links, { [key]: null });
  assert.equal(planUndo(step, st({ tasks: all, links: { [key]: { order: 9 } } })).did, false); // changed since
  assert.deepEqual(planDiscard('fence', [step], now).links, { [key]: null });
  assert.equal(planDiscard('tape', [step], now).did, false); // another item
});
test('Undo of a new task that got a step since: it goes to Trash, not away for good', () => {
  const step = { label: 'x', added: { tasks: [fence] } };
  assert.deepEqual(planUndo(step, st({ tasks: [fence, room, paint], links })).gone.tasks, []);
  assert.deepEqual(planUndo(step, st({ tasks: [fence, room, paint] })).gone.tasks, ['fence']);
});
test('a part of a quest is a goal too', () => {
  const gm = new Map([['paint', { id: 'paint', type: 'quest', state: 'active' }]]);
  assert.deepEqual([isGoal(paint, gm), isGoal(tape, gm), isGoal(undefined, gm)], [true, false, false]);
});
test('a step after its main task: plan or deadline, against the deadline of the main task or else its plan', () => {
  const late = (main, step, more = {}) => { const list = put(all, { ...room, ...main }, { ...paint, ...step }, { ...fence, ...more }); return lateFor(list.find((t) => t.id === 'paint'), find(list), links)?.id || ''; };
  const D = (n) => `2027-01-${String(n).padStart(2, "0")}`;
  for (const a of ['date', 'due']) for (const b of ['date', 'due']) assert.deepEqual([late({ [a]: D(10) }, { [b]: D(11) }), late({ [a]: D(10) }, { [b]: D(10) })], ['room', ''], a + b);
  assert.equal(late({ date: D(10), due: D(20) }, { date: D(15) }), ''); // the deadline counts
  assert.equal(late({ due: D(10) }, { date: D(9), due: D(12) }), 'room');
  assert.deepEqual(lateFields({ date: D(9), due: D(12) }, D(10)), ['due']);
  assert.equal(late({}, { date: D(11) }), ''); assert.equal(late({ due: D(10) }, {}), '');
  assert.equal(late({ due: D(20) }, { date: D(11) }, { date: D(10) }), 'fence'); // the one that needs it first
  assert.equal(late({ due: D(10), status: 'done' }, { date: D(11) }), ''); assert.equal(late({ due: D(10) }, { date: D(11), status: 'done' }), '');
});
test('a main task without a day passes on the day of the one above it; a circle ends', () => {
  const list = [task('top', { due: '2027-01-10' }), task('mid', { parent: 'top' }), task('low', { parent: 'mid', date: '2027-01-12' })], low = list[2];
  assert.equal(lateFor(low, find(list), {})?.id, 'top');
  assert.equal(lateFor(low, find(put(list, { ...list[1], date: '2027-01-13' })), {}), null); // then the middle one is the late one
  assert.equal(lateFor(low, find([{ ...list[0], due: '', parent: 'mid' }, list[1], low]), {}), null);
});
