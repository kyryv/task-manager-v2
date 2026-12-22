import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTime, formatTyping, stepTime } from '../docs/js/timepick.js';

test('typed times', () => {
  assert.deepEqual(['9', '930', '0930', '9:30', '9.30', '21', '', '25', '9:75', 'x'].map(parseTime), ['09:00', '09:30', '09:30', '09:30', '09:30', '21:00', '', null, null, null]);
  assert.deepEqual(['1', '17', '173', '1730', '930', '245', '17:3', '9a'].map(formatTyping), ['1', '17', '17:3', '17:30', '9:30', '2:45', '17:3', '9']);
});
test('15-minute steps from the time shown, within the day', () => {
  assert.equal(stepTime('17:00', 1), '17:15');
  assert.equal(stepTime('17:05', 1), '17:20');
  assert.equal(stepTime('17:00', -1), '16:45');
  assert.equal(stepTime('23:50', 1), '23:50');
  assert.equal(stepTime('00:10', -1), '00:10');
  assert.equal(stepTime('', 1, new Date(2026, 0, 1, 10, 7)), '10:15');
  assert.equal(stepTime('', -1, new Date(2026, 0, 1, 23, 55)), '23:45');
});
