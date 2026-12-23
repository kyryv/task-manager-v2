// Run with: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  norm, TASK_FIELDS, formatDay, nextOcc, advance, dayCounts, normCats, progressOf, deadlinesNext7, monthGrid, dayMarkers,
  undoItem, newItemDay, dayChange, normEvent, completeChanges,
} from '../docs/js/model.js';

const TODAY = '2026-12-14'; // Monday — the date used in every Figma mockup

test('norm writes exactly the 18 fields v1 expects', () => {
  const t = norm({ id: 7, title: 'x', extra: 'dropped' }, 1000);
  assert.deepEqual(Object.keys(t).sort(), [...TASK_FIELDS].sort());
  assert.equal(t.id, '7');
  assert.equal(t.q, 2);
  assert.equal(t.status, 'active');
  assert.equal(t.order, 1000);
  assert.equal(t.created, 1000);
});

test('norm reads the old one-date format and drops bad values', () => {
  const t = norm({ id: 'a', title: 'Essay', date: '2026-12-17', dateType: 'due', repeat: 'every day', status: 'weird' });
  assert.equal(t.date, '');
  assert.equal(t.due, '2026-12-17');
  assert.equal(t.repeat, '');
  assert.equal(t.status, 'active');
});

test('one date format: today · tomorrow · weekday · 17 Dec · year only when needed', () => {
  assert.equal(formatDay('2026-12-14', TODAY), 'today');
  assert.equal(formatDay('2026-12-15', TODAY), 'tomorrow');
  assert.equal(formatDay('2026-12-13', TODAY), 'yesterday');
  assert.equal(formatDay('2026-12-17', TODAY), 'Thu');
  assert.equal(formatDay('2026-12-11', TODAY), '11 Dec');
  assert.equal(formatDay('2026-12-21', TODAY), '21 Dec');
  assert.equal(formatDay('2027-01-20', TODAY), '20 Jan');
  assert.equal(formatDay('2027-07-01', TODAY), '1 Jul 2027');
  assert.equal(formatDay('2025-12-01', TODAY), '1 Dec 2025');
});

test('repeat rules match v1', () => {
  assert.equal(nextOcc('1d', TODAY), '2026-12-15');
  assert.equal(nextOcc('1w:1,4', TODAY), '2026-12-17'); // Mon → Thu
  assert.equal(nextOcc('1w:1,4', '2026-12-17'), '2026-12-21'); // Thu → next Mon
  assert.equal(nextOcc('1m', '2027-01-31'), '2027-02-28'); // day clamped
  assert.equal(nextOcc('2w', TODAY), '2026-12-28');
});

test('completing a repeating task moves it one step, even when still in the past', () => {
  assert.deepEqual(advance({ date: '2026-12-12', due: '', repeat: '1d', kind: '' }, TODAY), { date: '2026-12-13' });
  assert.deepEqual(advance({ date: '2026-12-14', due: '2026-12-16', repeat: '1d', kind: 'count' }, TODAY),
    { count: 0, date: '2026-12-15', due: '2026-12-17' });
});

test('day counts on the mockup dataset (board 10)', () => {
  const at = (h) => new Date(2026, 11, 14, h).getTime();
  const tasks = [
    { id: '1', title: 'Pay supplier', due: '2026-12-11' },
    { id: '2', title: 'Pay electricity bill', due: '2026-12-13' },
    { id: '3', title: 'Send invoice', due: TODAY },
    { id: '4', title: 'Essay: market analysis', due: TODAY },
    { id: '5', title: 'Write 2 Reddit comments', date: TODAY, repeat: '1d' },
    { id: '6', title: 'Literature review ch.3', date: TODAY },
    { id: '7', title: 'Gym — legs', date: TODAY },
    { id: '8', title: 'Reply to Olena', date: TODAY, status: 'done', closedAt: at(9) },
    { id: '9', title: 'Prepare Q1 plan' },
    { id: '10', title: 'Draft slides', due: '2026-12-17', parent: '9' },
    { id: '11', title: 'Review with Olena', date: '2026-12-18', parent: '9' },
    { id: '12', title: 'Collect numbers', parent: '9', status: 'done', closedAt: at(8) - 864e5 },
  ].map((t) => norm(t));
  // deadlines7 = after today up to today + 7 (v1's rule): only "Draft slides" on Thu 17 Dec.
  assert.deepEqual(dayCounts(tasks, TODAY), { overdue: 2, dueToday: 2, toDo: 3, doneToday: 1, deadlines7: 1 });
  assert.deepEqual(progressOf(tasks[8], tasks), { done: 1, all: 3 });
});

test('deadlines in the next 7 days: skip today, include next Monday (same as v1)', () => {
  const t = (id, due, status) => norm({ id, title: id, due, status });
  const list = [t('today', TODAY), t('tue', '2026-12-15'), t('sun', '2026-12-20'), t('nextMon', '2026-12-21'),
    t('tooLate', '2026-12-22'), t('late', '2026-12-10'), t('doneMon', '2026-12-21', 'done')];
  assert.deepEqual(deadlinesNext7(list, TODAY).map((x) => x.id), ['tue', 'sun', 'nextMon']);
});

test('month grid starts on Monday and covers whole weeks', () => {
  const g = monthGrid(2026, 11); // December 2026
  assert.equal(g[0], '2026-11-30');
  assert.equal(g.length, 35);
  assert.equal(g.at(-1), '2027-01-03');
  assert.equal(monthGrid(2027, 1).length, 28); // February 2027: Mon 1 Feb to Sun 28 Feb
});

test('calendar markers: past days show only what is still open', () => {
  const list = [norm({ id: 'a', title: 'a', due: '2026-12-11' }), norm({ id: 'b', title: 'b', date: '2026-12-11', status: 'done' }),
    norm({ id: 'c', title: 'c', date: TODAY }), norm({ id: 'd', title: 'd', due: '2026-12-15' }), norm({ id: 'e', title: 'e', due: '2026-12-17' })];
  assert.deepEqual(dayMarkers(list, '2026-12-11', TODAY), { overdue: 1, tasks: 0, deadlines: 0, soon: false });
  assert.deepEqual(dayMarkers(list, TODAY, TODAY), { overdue: 0, tasks: 1, deadlines: 0, soon: false });
  assert.equal(dayMarkers(list, '2026-12-15', TODAY).soon, true);   // tomorrow
  assert.equal(dayMarkers(list, '2026-12-17', TODAY).soon, false);  // Thu: not yellow
});

test('folders keep unknown fields, get default icons, and ignore broken parents', () => {
  const f = normCats([
    { id: 'work', name: 'Work', color: '#8B7CF6', extra: 1 },
    { id: 'c1', name: 'Clients', color: '#8B7CF6', parent: 'work', icon: 'users' },
    { id: 'c2', name: 'Orphan', color: '#fff', parent: 'gone' },
  ]);
  assert.equal(f[0].extra, 1);
  assert.equal(f[0].icon, 'briefcase');
  assert.equal(f[1].parent, 'work');
  assert.equal(f[1].icon, 'users');
  assert.equal(f[2].parent, '');
  assert.equal(normCats(null).length, 3); // v1 defaults when the document does not exist
});

test('Czech public holidays: 13 a year, Easter-dependent ones move', async () => {
  const { czechHolidays, holidaysOn, easterSunday } = await import('../docs/js/model.js');
  assert.equal(easterSunday(2026), '2026-04-05');
  assert.equal(easterSunday(2027), '2027-03-28');
  const y26 = czechHolidays(2026);
  assert.equal(y26.length, 13);
  assert.deepEqual(holidaysOn('2026-04-03').map((h) => h.title), ['Good Friday']);
  assert.deepEqual(holidaysOn('2026-04-06').map((h) => h.title), ['Easter Monday']);
  assert.deepEqual(holidaysOn('2027-03-29').map((h) => h.title), ['Easter Monday']);
  assert.equal(holidaysOn('2026-12-24')[0].title, 'Christmas Eve');
  assert.equal(holidaysOn('2026-12-17').length, 0);
});

test('isRoot: open steps of a finished or deleted main task stand on their own', async () => {
  const { isRoot } = await import('../docs/js/model.js');
  const step = { id: 's', parent: 'p', status: 'active' }, doneStep = { ...step, status: 'done' };
  const parent = (status) => [{ id: 'p', parent: '', status }, step];
  assert.equal(isRoot(step, parent('active')), false);
  assert.equal(isRoot(step, parent('done')), true);
  assert.equal(isRoot(doneStep, parent('done')), false);
  assert.equal(isRoot(step, parent('deleted')), true);
  assert.equal(isRoot(step, [step]), true);
  assert.equal(isRoot({ id: 'p', parent: '' }, []), true);
});

/* ---------- Undo ---------- */
const task = (o) => norm({ id: 'a', title: 'Gym', date: TODAY, order: 1, created: 1, updated: 1, ...o });

test('Undo puts the date back and keeps a note that was typed later', () => {
  const before = task(), after = { ...before, date: '2026-12-20', updated: 2 };
  const out = undoItem(before, after, { ...after, desc: 'Ask Ivan', title: 'Gym — legs', cat: 'work', updated: 3 });
  assert.equal(out.date, TODAY);
  assert.equal(out.desc, 'Ask Ivan');
  assert.equal(out.title, 'Gym — legs');
  assert.equal(out.cat, 'work');
  assert.deepEqual(Object.keys(norm(out)).sort(), [...TASK_FIELDS].sort());
});

test('Undo without later edits gives the old item back', () => {
  const before = task({ desc: 'old', due: '' }), after = { ...before, status: 'done', closedAt: 5, updated: 5 };
  assert.deepEqual({ ...undoItem(before, after, after), updated: 0 }, { ...before, updated: 0 });
});

test('Undo of a completed repeating task moves it back and keeps later notes', () => {
  const before = task({ repeat: '1d' });
  const [after] = completeChanges(before, [before], { now: 9, today: TODAY, id: () => 'copy' });
  const out = undoItem(before, after, { ...after, desc: 'later' });
  assert.equal(after.date, '2026-12-15');
  assert.equal(out.date, TODAY);
  assert.equal(out.desc, 'later');
});

test('Undo puts day and deadline back together', () => {
  // Dragged to another day, then switched to a deadline in the editor.
  const before = task(), after = { ...before, date: '2026-12-20' };
  const out = undoItem(before, after, { ...after, date: '', due: '2026-12-20' });
  assert.equal(out.date, TODAY);
  assert.equal(out.due, '');
});

test('Undo puts start and end of an event back together', () => {
  const before = normEvent({ id: 'e', title: 'Call', date: TODAY, start: '10:00', end: '11:00', created: 1, updated: 1 });
  const after = { ...before, end: '12:00' };
  const out = normEvent(undoItem(before, after, { ...after, start: '11:30', place: 'Room 4' }));
  assert.equal(out.start, '10:00');
  assert.equal(out.end, '11:00');
  assert.equal(out.place, 'Room 4');
});

test('Undo removes a field that the action added, and restores an item that is gone', () => {
  assert.deepEqual(undoItem({ id: 'q', focus: true }, { id: 'q', focus: true, trophy: true }, { id: 'q', focus: false, trophy: true }), { id: 'q', focus: false });
  assert.deepEqual(undoItem({ id: 'q', a: 1 }, { id: 'q', a: 2 }, undefined), { id: 'q', a: 1 });
});

/* ---------- the day for new items, and midnight ---------- */
test('new items get the day shown, but never a past one', () => {
  assert.equal(newItemDay('2026-12-13', TODAY), TODAY);
  assert.equal(newItemDay(TODAY, TODAY), TODAY);
  assert.equal(newItemDay('2026-12-20', TODAY), '2026-12-20');
});

test('midnight: the day moves on only if it showed today', () => {
  assert.deepEqual(dayChange({ today: TODAY, selected: TODAY, month: null }, TODAY), {});
  assert.deepEqual(dayChange({ today: TODAY, selected: TODAY, month: null }, '2026-12-15'), { today: '2026-12-15', selected: '2026-12-15' });
  assert.deepEqual(dayChange({ today: TODAY, selected: '2026-12-20', month: null }, '2026-12-15'), { today: '2026-12-15' });
});

test('midnight at the end of a month: Calendar follows unless the user looks at another month', () => {
  const s = { today: '2026-12-31', selected: '2026-12-31' };
  assert.deepEqual(dayChange({ ...s, month: { y: 2026, m: 11 } }, '2027-01-01'), { today: '2027-01-01', selected: '2027-01-01', month: { y: 2027, m: 0 } });
  assert.deepEqual(dayChange({ ...s, month: { y: 2027, m: 4 } }, '2027-01-01'), { today: '2027-01-01', selected: '2027-01-01' });
});
