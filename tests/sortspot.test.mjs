import test from 'node:test';
import assert from 'node:assert/strict';
import { sortSpot } from '../docs/js/sortspot.js';

// Four tasks with rows of 32 px. B has the steps b1 and b2.
const unit = (...rows) => ({ rows: rows.map(([id, top]) => ({ id, top, h: 32 })) });
const units = [unit(['A', 0]), unit(['B', 32], ['b1', 64], ['b2', 96]), unit(['C', 128]), unit(['D', 160])];
const task = (into) => ({ into, row: '', below: false });

test('drop on a task: the middle takes it as a step, from above and from below', () => {
  assert.deepEqual(sortSpot(units, 3, 48), { idx: 2, ...task('B') });
  assert.equal(sortSpot(units, 3, 16).into, 'A');
  assert.equal(sortSpot(units, 0, 144).into, 'C');
  assert.equal(sortSpot(units, 0, 176).into, 'D');
});
test('drop on the edge of a task: above or below it, as a task of its own', () => {
  assert.deepEqual(sortSpot(units, 3, 2), { idx: 0, ...task('') }); // above A
  assert.deepEqual(sortSpot(units, 3, 30), { idx: 1, ...task('') }); // between A and B
  assert.deepEqual(sortSpot(units, 0, 126), { idx: 1, ...task('') }); // below B and its steps
  assert.deepEqual(sortSpot(units, 0, 158), { idx: 2, ...task('') }); // between C and D
  assert.deepEqual(sortSpot(units, 0, 190), { idx: 3, ...task('') }); // below D
});
test('drop on a step: beside that step', () => {
  assert.deepEqual(sortSpot(units, 3, 62), { idx: 2, into: '', row: 'b1', below: false }); // right under B: its first step
  assert.deepEqual(sortSpot(units, 3, 70), { idx: 2, into: '', row: 'b1', below: false });
  assert.deepEqual(sortSpot(units, 3, 90), { idx: 2, into: '', row: 'b1', below: true });
  assert.deepEqual(sortSpot(units, 0, 116), { idx: 0, into: '', row: 'b2', below: true });
});
test('a task does not take itself, and every place in the list can be reached', () => {
  for (let from = 0; from < 4; from++) {
    const seen = new Set(), own = units[from].rows;
    for (let y = -20; y < 220; y++) {
      const s = sortSpot(units, from, y);
      assert.ok(!own.some((r) => r.id === s.into || r.id === s.row));
      if (own.some((r) => y >= r.top && y < r.top + r.h)) assert.deepEqual(s, { idx: from, ...task('') }); // over its own place nothing changes
      if (!s.into && !s.row) seen.add(s.idx);
    }
    assert.deepEqual([...seen].sort(), [0, 1, 2, 3]);
  }
});
