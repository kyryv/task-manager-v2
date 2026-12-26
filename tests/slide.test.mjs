import test from 'node:test';
import assert from 'node:assert/strict';
import { slideTimes } from '../docs/js/model.js';

const at = (h, m = 0) => h * 60 + m;
const slide = (from, to) => slideTimes(from, to, at(7), at(23));

test('slide in the schedule: down and up give the same times', () => {
  assert.deepEqual(slide(at(12), at(13, 30)), [at(12), at(13, 30)]);
  assert.deepEqual(slide(at(13, 30), at(12)), [at(12), at(13, 30)]);
});
test('slide in the schedule: steps of 15 minutes, at least 15 minutes long', () => {
  assert.deepEqual(slide(at(12, 6), at(12, 52)), [at(12), at(12, 45)]);
  assert.deepEqual(slide(at(12), at(12, 5)), [at(12), at(12, 15)]);
  assert.deepEqual(slide(at(12), at(11, 55)), [at(11, 45), at(12)]);
});
test('slide in the schedule: it stays inside the schedule', () => {
  assert.deepEqual(slide(at(22), at(25)), [at(22), at(23)]);
  assert.deepEqual(slide(at(8), at(3)), [at(7), at(8)]);
  assert.deepEqual(slide(at(23), at(23, 4)), [at(22, 45), at(23)]);
  assert.deepEqual(slide(at(7), at(6)), [at(7), at(7, 15)]);
  for (let a = at(6); a <= at(24); a += 7) for (let b = at(6); b <= at(24); b += 5) {
    const [s, e] = slide(a, b);
    assert.ok(s >= at(7) && e <= at(23) && e - s >= 15 && s % 15 === 0 && e % 15 === 0, `${a} ${b}`);
  }
});
