import test from 'node:test';
import assert from 'node:assert/strict';
import { follower, leavesOnEnter } from '../docs/js/focus.js';
import { moveDay, homesFor } from '../docs/js/model.js';

test('Focus after a redraw: the same item, else the next one, else the one before', () => {
  const was = ['a', 'b', 'c', 'd'];
  assert.equal(follower(was, 1, ['d', 'b', 'a']), 'b'); // moved, but still there
  assert.equal(follower(was, 1, ['a', 'c', 'd']), 'c');
  assert.equal(follower(was, 1, ['a', 'd']), 'd');
  assert.equal(follower(was, 3, ['a', 'c']), 'c'); // the last one is gone
  assert.equal(follower(was, 0, ['x']), '');
});

test('Calendar keys: day, week, start and end of the week, month', () => {
  const go = (d, k) => moveDay(d, k);
  assert.deepEqual(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].map((k) => go('2026-12-31', k)), ['2026-12-30', '2027-01-01', '2026-12-24', '2027-01-07']);
  assert.deepEqual([go('2026-12-23', 'Home'), go('2026-12-23', 'End')], ['2026-12-21', '2026-12-27']); // Monday, Sunday
  assert.deepEqual([go('2026-12-21', 'Home'), go('2026-12-27', 'End')], ['2026-12-21', '2026-12-27']);
  assert.deepEqual([go('2027-01-31', 'PageDown'), go('2027-01-15', 'PageUp'), go('2028-03-31', 'PageUp')], ['2027-02-28', '2026-12-15', '2028-02-29']);
  assert.equal(go('2026-12-23', 'Enter'), '');
});

test('"Part of" offers open items, never the item itself, its own steps or a quest that counts', () => {
  const t = (id, parent = '', more = {}) => ({ id, parent, status: 'active', kind: '', ...more });
  const all = [t('a'), t('b', 'a'), t('c', 'b'), t('d'), t('e', '', { kind: 'count' }), t('f', '', { status: 'done' }), t('g', 'f'), t('h', '', { status: 'deleted' })];
  const ids = (id) => homesFor(id, all).map((x) => x.id);
  assert.deepEqual(ids('a'), ['d', 'g']);
  assert.deepEqual(ids('c'), ['a', 'b', 'd', 'g']);
  assert.deepEqual(ids('g'), ['a', 'b', 'c', 'd', 'f']); // its own home stays, although it is done
});

test('Enter leaves a title and one-line fields; notes, boxes, lists and buttons keep their own Enter', () => {
  const f = (tagName, type, title) => leavesOnEnter({ tagName, type, title });
  assert.equal(f('TEXTAREA', 'textarea', true), true);
  assert.equal(f('TEXTAREA', 'textarea', false), false); // notes: a new line
  for (const type of ['text', 'date', 'time', 'number']) assert.equal(f('INPUT', type), true, type);
  for (const type of ['checkbox', 'radio', 'button']) assert.equal(f('INPUT', type), false, type);
  assert.equal(f('SELECT', 'select-one'), false);
  assert.equal(f('BUTTON', 'button'), false);
});
