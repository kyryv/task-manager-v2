import test from 'node:test';
import assert from 'node:assert/strict';
import { esc, plural, short, toMin, fromMin, addMinutes, isDay, isTime, minuteNow, radios } from '../docs/js/helpers.js';
import { afterNoon } from '../docs/js/timepick.js';
import { newQuestGoal, questGoal } from '../docs/js/goals-model.js';

test('text from the user is safe in HTML', () => {
  assert.equal(esc(`<img src="x" onerror='a&b'>`), '&lt;img src=&quot;x&quot; onerror=&#39;a&amp;b&#39;&gt;');
  assert.equal(esc(5), '5');
});
test('plural and short', () => {
  assert.deepEqual([plural(0, 'task'), plural(1, 'task'), plural(2, 'task'), plural(2, 'paused', 'paused')], ['0 tasks', '1 task', '2 tasks', '2 paused']);
  const s = 'x'.repeat(41);
  assert.equal(short(s.slice(1)), s.slice(1), '40 fit');
  assert.equal(short(s), 'x'.repeat(38) + '…');
  assert.equal(short(s, 60), s);
});
test('days and times', () => {
  for (let m = 0; m < 1440; m++) assert.equal(toMin(fromMin(m)), m);
  assert.equal(fromMin(65), '01:05');
  assert.equal(addMinutes('09:30', 45), '10:15');
  assert.equal(addMinutes('23:30', 60), '23:59', 'not on the next day');
  assert.equal(minuteNow(new Date(2026, 0, 1, 14, 5)), 845);
  assert.deepEqual(['2026-12-29', '2026-1-1', '', null, 20261229].map(isDay), [true, false, false, false, false]);
  assert.deepEqual(['00:00', '23:59', '24:00', '9:00', '', undefined].map(isTime), [true, true, false, false, false, false]);
});
test('1–6 are in the afternoon, and in the evening everything before 12', () => {
  assert.deepEqual([5 * 60, 6 * 60 + 59, 7 * 60, 13 * 60].map((m) => fromMin(afterNoon(m))), ['17:00', '18:59', '07:00', '13:00']);
  assert.equal(fromMin(afterNoon(8 * 60, 12)), '20:00');
});
test('one button of a row is chosen, and Tab stops only there', () => {
  const html = radios('Per', [['data-per="day"', true, 'day'], ['data-per="week"', false, 'week']]);
  assert.match(html, /data-per="day" aria-checked="true" aria-selected="true" tabindex="0">day</);
  assert.match(html, /data-per="week" aria-checked="false" aria-selected="false" tabindex="-1">week</);
});
test('a quest without stored details', () => {
  const t = { id: 'a', kind: 'count' };
  assert.equal(newQuestGoal(t).measure, 'count');
  assert.equal(newQuestGoal({ id: 'a', kind: '' }).measure, 'steps');
  assert.equal(newQuestGoal(t, { start: '2026-12-01' }).start, '2026-12-01');
  const g = { id: 'a' };
  assert.equal(questGoal(t, new Map([['a', g]])), g, 'stored details win');
});
