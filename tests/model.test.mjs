// Run with: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  norm, TASK_FIELDS, formatDay, nextOcc, advance, dayCounts, normCats, progressOf, deadlinesNext7, monthGrid, dayMarkers,
  addDays, deadlinesNear, byTime, shareWidth, firstHourOf, withoutDay, dayLists, movableToToday, skipMissed, skipChanges, isOverdue,
  undoItem, newItemDay, dayChange, normEvent, completeChanges, fitChips, dayShare, syncText, refusedText, waitText,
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

test('the counter shows late, today and the next 7 days apart', () => {
  const t = (id, due, more = {}) => norm({ id, title: id, due, ...more });
  const n = deadlinesNear([t('late', addDays(TODAY, -3)), t('now', TODAY), t('soon', addDays(TODAY, 7)), t('far', addDays(TODAY, 8)),
    t('done', TODAY, { status: 'done' }), norm({ id: 'plan', title: 'plan', date: addDays(TODAY, -1) })], TODAY);
  assert.deepEqual([n.late, n.today, n.next].map((l) => l.map((x) => x.id)), [['late'], ['now'], ['soon']]);
});

test('Day: tasks with a time first, in time order; the others keep their own order', () => {
  const t = (id, order) => norm({ id, title: id, order });
  const list = [t('b', 2), t('late', 1), t('a', 1), t('early', 9)];
  assert.deepEqual(list.sort(byTime({ late: { start: '21:00' }, early: { start: '08:30' } })).map((x) => x.id), ['early', 'late', 'a', 'b']);
});

test('schedule: only items that overlap share the width', () => {
  const at = (id, s, e) => ({ id, s, e });
  const show = (l) => Object.fromEntries(shareWidth(l).map((x) => [x.id, x.lane + '/' + x.lanes]));
  assert.deepEqual(show([at('x', 540, 630), at('y', 600, 660), at('alone', 900, 990)]), { x: '0/2', y: '1/2', alone: '0/1' });
  assert.deepEqual(show([at('p', 600, 660), at('q', 660, 720)]), { p: '0/1', q: '0/1' }); // one ends when the next starts
  // three at the same time, and a fourth that overlaps only one of them: one group of three
  assert.deepEqual(show([at('A', 720, 840), at('B', 750, 780), at('C', 765, 810), at('D', 810, 870)]), { A: '0/3', B: '1/3', C: '2/3', D: '1/3' });
  assert.deepEqual(show([]), {});
});

test('schedule: it starts earlier only on a day with an early item', () => {
  assert.equal(firstHourOf([], 6), 6);
  assert.equal(firstHourOf([{ s: 1200, e: 1260 }], 6), 6);
  assert.equal(firstHourOf([{ s: 1200, e: 1260 }, { s: 270, e: 390 }], 6), 4);
  assert.equal(firstHourOf([{ s: 5, e: 60 }], 6), 0);
});

test('Day: late deadlines and old plans are two lists', () => {
  const t = (id, o) => norm({ id, title: id, ...o }), old = addDays(TODAY, -3), next = addDays(TODAY, 3);
  const list = [t('late', { due: old }), t('both', { date: old, due: old }), t('plan', { date: old }), t('planDueLater', { date: old, due: next }),
    t('planDueToday', { date: old, due: TODAY }), t('due', { due: TODAY }), t('todo', { date: TODAY }), t('todoLate', { date: TODAY, due: old }), t('next', { date: next }), t('done', { date: old, status: 'done' })];
  const l = dayLists(list, TODAY), ids = (x) => x.map((y) => y.id);
  assert.deepEqual([ids(l.late), ids(l.due), ids(l.plans), ids(l.todo)], [['late', 'both', 'todoLate'], ['planDueToday', 'due'], ['plan', 'planDueLater'], ['todo']]);
  const shown = [...ids(l.late), ...ids(l.due), ...ids(l.plans), ...ids(l.todo)];
  assert.equal(new Set(shown).size, shown.length, 'no task is in two lists');
  list.filter((x) => isOverdue(x, TODAY)).forEach((x) => assert.ok(shown.includes(x.id), x.id + ' is not lost'));
});

test('"Move to today": plans only, and a repeating task only if its rule has today', () => {
  const t = (id, date, o) => norm({ id, title: id, date, ...o });
  const list = [t('plan', addDays(TODAY, -3)), t('daily', addDays(TODAY, -3), { repeat: '1d' }), t('weekly', addDays(TODAY, -3), { repeat: '1w' }),
    t('sameWeekday', addDays(TODAY, -7), { repeat: '1w' }), t('dailyDue', addDays(TODAY, -3), { repeat: '1d', due: addDays(TODAY, 2) }), norm({ id: 'late', title: 'x', due: addDays(TODAY, -3) })];
  assert.deepEqual(movableToToday(list, TODAY).map((x) => x.id), ['plan', 'daily', 'sameWeekday']);
});

test('"Skip to": the first date of the rule from today on (today is Monday 14 December 2026)', () => {
  const to = (repeat, date, o = {}) => skipMissed(norm({ id: 'r', title: 'r', repeat, date, ...o }), TODAY);
  for (const n of [1, 7, 14]) {
    assert.equal(to('1d', addDays(TODAY, -n)).date, TODAY, 'daily, ' + n + ' days late');
    assert.equal(to('1w:1,2,3,4,5', addDays(TODAY, -n)).date, TODAY, 'weekdays, ' + n + ' days late');
    assert.equal(to('1m', addDays(TODAY, -n)).date, { 1: '2027-01-13', 7: '2027-01-07', 14: '2026-12-30' }[n], 'monthly, ' + n + ' days late');
  }
  assert.equal(to('1w', '2026-12-09').date, '2026-12-16'); // stays on Wednesday
  assert.equal(to('2d', '2026-12-11').date, '2026-12-15');
  assert.equal(to('1m', '2026-08-31').date, '2026-12-31'); // not the 30th, although September has 30 days
  assert.equal(to('1y', '2024-02-29').date, '2027-02-28');
  assert.deepEqual(to('1m', '', { due: '2026-12-01' }), { due: '2027-01-01' });
  assert.deepEqual(to('1w', '2026-12-01', { due: '2026-12-03' }), { date: '2026-12-15', due: '2026-12-17' }); // the gap stays
  assert.equal(to('1d', '2026-12-12', { kind: 'count', goal: 3, count: 2 }).count, 0);
  assert.equal(to('', '2026-12-01'), null);
});

test('"Skip to": steps start again, nothing goes to Done, v1’s 18 fields stay', () => {
  const main = norm({ id: 'r', title: 'r', date: '2026-12-10', repeat: '1d' }), step = norm({ id: 's', title: 's', parent: 'r', status: 'done', closedAt: 5 });
  const out = skipChanges(main, [main, step, norm({ id: 'x', title: 'x', status: 'done' })], { now: 9, today: TODAY });
  assert.deepEqual(out.map((x) => [x.id, x.status, x.date]), [['r', 'active', TODAY], ['s', 'active', '']]);
  out.forEach((x) => assert.deepEqual(Object.keys(x).sort(), Object.keys(main).sort()));
});

test('tasks without a day: open main tasks only', () => {
  const list = [norm({ id: 'free', title: 'x' }), norm({ id: 'step', title: 'x', parent: 'free' }), norm({ id: 'day', title: 'x', date: TODAY }),
    norm({ id: 'due', title: 'x', due: TODAY }), norm({ id: 'done', title: 'x', status: 'done' })];
  assert.deepEqual(withoutDay(list).map((x) => x.id), ['free']);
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

test('folder filter: the chips that fit, the others behind “+3”, and the chosen folder is always there', () => {
  const w = [50, 60, 70, 80, 90], o = { more: 30, gap: 10 };
  assert.deepEqual(fitChips(w, 390, o), [0, 1, 2, 3, 4], 'all fit exactly, no “+3”');
  assert.deepEqual(fitChips(w, 389, o), [0, 1, 2, 3]);
  assert.deepEqual(fitChips(w, 220, o), [0, 1], '50 + 60 + “+3” with gaps = 160, a third one needs 240');
  assert.deepEqual(fitChips(w, 220, { ...o, chosen: 4 }), [0, 4]);
  assert.deepEqual(fitChips(w, 10, { ...o, chosen: 4 }), [], 'no room at all');
  assert.deepEqual(fitChips([], 100, o), []);
});

test('Day gets more of a low window, and Calendar always keeps enough', () => {
  assert.equal(dayShare(800), 0.5);
  assert.equal(dayShare(760), 0.5);
  assert.equal(dayShare(0), 0.5, 'not on screen yet');
  for (const h of [500, 560, 600, 650, 700, 750]) {
    const day = dayShare(h) * h;
    assert.ok(day >= h / 2 && day <= 380.001 && h - day >= 249.999, `${h}: ${day}`);
  }
});

test('what the app says about saving', () => {
  assert.equal(syncText({}), 'All saved');
  assert.equal(syncText({ fromCache: true }), 'Loading…');
  assert.equal(syncText({ busy: true }), 'Saving…');
  assert.equal(syncText({ busy: true, loaded: false, fromCache: true }), 'Loading…', 'before the tasks are there, loading comes first');
  assert.equal(syncText({ online: false, fromCache: true }), 'Offline');
  assert.equal(syncText({ online: false, fromCache: true, busy: true }), 'Offline · saved here');
  assert.equal(syncText({ refused: 'permission-denied', busy: true }), 'Not saved yet — retrying', 'never “All saved” or “Saving…” after a refusal');
  assert.equal(syncText({ refused: 'x', broken: true }), 'Not connected');
  for (const code of ['permission-denied', 'resource-exhausted', 'invalid-argument', 'unknown', '']) { assert.match(refusedText(code), /^[A-Z].*\.$/); assert.match(refusedText(code, ['“Essay”']), /^[A-Z].*\.$/); }
  assert.equal(refusedText('invalid-argument', ['“Essay”']), 'The database cannot store your change to “Essay”.');
  assert.equal(refusedText('unknown', ['“Essay”', 'your folders']), 'The database did not accept your change to “Essay” and your folders.');
  assert.match(refusedText('unknown', ['“A”', '“B”', '“C”']), /“A” and 2 other items\.$/);
  assert.equal(refusedText('permission-denied', ['“Essay”']), refusedText('permission-denied'));
});

test('an empty day before the tasks have arrived says so', () => {
  assert.equal(waitText({ loaded: true, sync: 'Offline' }), '');
  assert.equal(waitText({ loaded: false, sync: 'Loading…' }), 'Loading your tasks…');
  assert.match(waitText({ loaded: false, sync: 'Loading…', slow: true }), /slow/);
  assert.match(waitText({ loaded: false, sync: 'Offline · saved here' }), /^No connection/);
  assert.match(waitText({ loaded: false, sync: 'Not connected' }), /could not be loaded/);
});
