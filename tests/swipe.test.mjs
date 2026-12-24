import test from 'node:test';
import assert from 'node:assert/strict';
import { swipeStep } from '../docs/js/swipe.js';

test('swipe: left is the next month, right is the previous one', () => {
  assert.equal(swipeStep(-120, 10, 360, 400), 1);
  assert.equal(swipeStep(120, -10, 360, 400), -1);
});
test('swipe: a quick flick is enough, a slow small move is not', () => {
  assert.equal(swipeStep(-40, 3, 360, 60), 1);
  assert.equal(swipeStep(-40, 3, 360, 600), 0);
  assert.equal(swipeStep(-72, 0, 360, 3000), 1); // slow, but a fifth of the width
  assert.equal(swipeStep(-20, 0, 360, 10), 0);
  assert.equal(swipeStep(0, 0, 360, 0), 0);
});
test('swipe: up, down and diagonal moves stay in the month', () => {
  assert.equal(swipeStep(-60, 200, 360, 200), 0);
  assert.equal(swipeStep(100, 90, 360, 200), 0);
});
