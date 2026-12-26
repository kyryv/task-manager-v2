import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTime, formatTyping, isFull, stepTime, to24 } from '../docs/js/timepick.js';
import { parseQuick } from '../docs/js/parse.js';

test('typed times', () => {
  assert.deepEqual(['9', '930', '0930', '9:30', '9.30', '21', '', '25', '9:75', 'x'].map((s) => parseTime(s)), ['09:00', '09:30', '09:30', '09:30', '09:30', '21:00', '', null, null, null]);
  assert.deepEqual(['1', '17', '173', '1730', '930', '245', '17:3', '17305', '17:305'].map(formatTyping), ['1', '17', '17:3', '17:30', '9:30', '2:45', '17:3', '17:30', '17:30']);
});
test('am and pm, and "18h"', () => {
  const T = { '6pm': '18:00', '6 pm': '18:00', '6PM': '18:00', '6 p.m.': '18:00', '6:30 pm': '18:30', '630pm': '18:30', '6.30pm': '18:30', '6am': '06:00', '12am': '00:00', '12pm': '12:00', '12:15 am': '00:15', '18pm': '18:00', '18h': '18:00', '9h': '09:00', '9h30': '09:30' };
  for (const [text, time] of Object.entries(T)) assert.equal(parseTime(text), time, text);
  for (const text of ['15am', '0pm', 'pm', 'noon', '6x', '6pmm', '25h', '6:75pm']) assert.equal(parseTime(text), null, text);
  assert.deepEqual([to24(12, 'a'), to24(12, 'p'), to24(1, 'p'), to24(13, 'a')], [0, 12, 13, null]);
});
test('three digits are one for the hour and two for the minutes, until a fourth one comes', () => {
  const type = (digits) => [...digits].reduce((v, d) => formatTyping(v + d), '');
  const T = { 130: '1:30', 215: '2:15', 230: '2:30', 100: '1:00', 115: '1:15', 930: '9:30', 245: '2:45', 173: '17:3', 160: '16:0', '053': '05:3', 2300: '23:00', 2305: '23:05', 1030: '10:30', 1200: '12:00', 1730: '17:30', '0530': '05:30', 23005: '23:00', '230pm': '2:30pm', '1030pm': '10:30pm' };
  for (const [digits, shown] of Object.entries(T)) assert.equal(type(digits), shown, digits);
  for (let m = 0; m < 1440; m++) { const hm = String(Math.floor(m / 60)).padStart(2, '0') + String(m % 60).padStart(2, '0'); assert.equal(parseTime(type(hm)), hm.slice(0, 2) + ':' + hm.slice(2), hm); } // every time with four digits
  assert.deepEqual(['130', '215', '230', '330'].map((d) => parseTime(type(d))), ['13:30', '14:15', '14:30', '15:30']);
  assert.deepEqual(['2:30', '1:00', '2:45', '9:30', '23:05', '2:30pm', '23:0', '5'].map(isFull), [false, false, true, true, true, true, false, false]);
});
test('1 to 6 are in the afternoon; a zero in front or "am" is the morning', () => {
  const T = { 1: '13:00', 5: '17:00', 6: '18:00', '5:30': '17:30', 530: '17:30', 7: '07:00', 12: '12:00', '05': '05:00', '0530': '05:30', '05:30': '05:30', '5am': '05:00', '5h': '17:00', '0:30': '00:30', 0: '00:00' };
  for (const [text, time] of Object.entries(T)) assert.equal(parseTime(text), time, text);
});
test('an end is the next such time after its start', () => {
  const T = [['17:00', '6', '18:00'], ['05:00', '6', '06:00'], ['05:00', '530', '05:30'], ['09:00', '5', '17:00'], ['09:00', '8', '20:00'], ['11:00', '1', '13:00'], ['10:00', '11', '11:00'], ['19:00', '10', '22:00'],
    ['22:00', '2', '02:00'], ['19:00', '7', '07:00'], ['23:00', '10', '10:00'], ['17:00', '05:30', '05:30'], ['17:00', '6am', '06:00'], ['17:00', '18:30', '18:30'], ['09:00', '9', '09:00'], ['20:00', '12', '00:00'], ['12:00', '12', '12:00'], ['09:00', '12', '12:00'], ['', '5', '17:00']];
  for (const [start, text, time] of T) assert.equal(parseTime(text, start), time, `${start} – ${text}`);
});
test('a time field and the add bar read the same hours', () => {
  const today = '2026-12-14', at = (s) => { const p = parseQuick(s, { today }); return p.badEnd ? null : p.time; };
  for (let h = 1; h < 24; h++) assert.equal(parseTime(String(h)), at(`Gym tomorrow at ${h}`).start, `at ${h}`);
  let same = 0;
  for (let a = 1; a < 24; a++) for (let b = 1; b < 24; b++) {
    const t = at(`Gym tomorrow at ${a}-${b}`), start = parseTime(String(a));
    if (!t || t.start !== start) continue; // "3-1" is no time, "18-13" is a mistake, "6-14" starts in the morning
    same++;
    const end = parseTime(String(b), start), min = (x) => +x.slice(0, 2) * 60 + +x.slice(3);
    assert.equal((min(end) - min(start) + 1440) % 1440, t.minutes, `${a}-${b}`);
  }
  assert.ok(same > 250, String(same));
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
