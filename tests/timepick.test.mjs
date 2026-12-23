import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTime, formatTyping, stepTime, to24 } from '../docs/js/timepick.js';

test('typed times', () => {
  assert.deepEqual(['9', '930', '0930', '9:30', '9.30', '21', '', '25', '9:75', 'x'].map(parseTime), ['09:00', '09:30', '09:30', '09:30', '09:30', '21:00', '', null, null, null]);
  assert.deepEqual(['1', '17', '173', '1730', '930', '245', '17:3', '17305', '17:305'].map(formatTyping), ['1', '17', '17:3', '17:30', '9:30', '2:45', '17:3', '17:30', '17:30']);
});
test('am and pm, and "18h"', () => {
  const T = { '6pm': '18:00', '6 pm': '18:00', '6PM': '18:00', '6 p.m.': '18:00', '6:30 pm': '18:30', '630pm': '18:30', '6.30pm': '18:30', '6am': '06:00', '12am': '00:00', '12pm': '12:00', '12:15 am': '00:15', '18pm': '18:00', '18h': '18:00', '9h': '09:00', '9h30': '09:30' };
  for (const [text, time] of Object.entries(T)) assert.equal(parseTime(text), time, text);
  for (const text of ['15am', '0pm', 'pm', 'noon', '6x', '6pmm', '25h', '6:75pm']) assert.equal(parseTime(text), null, text);
  assert.deepEqual([to24(12, 'a'), to24(12, 'p'), to24(1, 'p'), to24(13, 'a')], [0, 12, 13, null]);
});
test('letters stay while typing, so "6pm" is never read as "6"', () => {
  assert.deepEqual(['6p', '6pm', '9:30pm', 'noon', '6x'].map(formatTyping), ['6p', '6pm', '9:30pm', 'noon', '6x']);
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
