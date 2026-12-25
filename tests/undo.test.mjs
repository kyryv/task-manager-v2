import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeHistory, mergeSteps, planUndo, planDiscard, undoFolders, isEmpty, changedSince } from '../docs/js/undo.js';
import { norm, normEvent, completeChanges, isMoment } from '../docs/js/model.js';

const TODAY = '2026-12-14';
const task = (o) => norm({ id: 'a', title: 'Gym', date: TODAY, order: 1, created: 1, updated: 1, ...o });
const data = (o) => ({ tasks: [], events: [], goals: [], reminders: [], times: {}, logs: {}, folders: [], ...o });
const text = (from, to, id = 'a') => ({ label: 'text', key: `task:${id}:desc`, tasks: [[task({ id, desc: from }), task({ id, desc: to })]] });

/* ---------- the list ---------- */
test('five changes, five times Undo, newest first', () => {
  const h = makeHistory();
  for (let i = 1; i <= 5; i++) h.push({ label: i, tasks: [[task({ order: i }), task({ order: i + 1 })]] });
  const out = [];
  for (let s = h.last(); s; s = h.last()) { out.push(s.label); h.take(s); }
  assert.deepEqual(out, [5, 4, 3, 2, 1]);
});
test('the list keeps 20 steps, and a step can be undone only once', () => {
  const h = makeHistory();
  for (let i = 1; i <= 25; i++) h.push({ label: i, times: { a: [null, { start: '10:00', minutes: i }] } });
  assert.equal(h.size(), 20);
  const s = h.last();
  assert.equal(h.take(s), true);
  assert.equal(h.take(s), false);
});
test('a change that changes nothing is not a step', () => {
  const h = makeHistory();
  assert.equal(h.push({ label: 'x', tasks: [[task(), task({ updated: 9 })]] }), null);
  assert.equal(h.size(), 0);
  assert.equal(isEmpty({ label: 'panels', run() {} }), false);
});
test('typing is one step while the pauses are short, but never more than a minute', () => {
  const h = makeHistory();
  h.push(text('', 'a'), 0); h.push(text('a', 'ab'), 5000);
  assert.equal(h.size(), 1);
  assert.deepEqual(h.last().tasks[0].map((x) => x.desc), ['', 'ab']);
  h.push(text('ab', 'abc'), 30000); // a long pause
  assert.equal(h.size(), 2);
  for (let i = 1; i <= 9; i++) h.push(text('abc' + 'd'.repeat(i - 1), 'abc' + 'd'.repeat(i)), 30000 + i * 8000);
  assert.equal(h.size(), 3); // more than a minute
  h.push(text('', 'x', 'b'), 102100); // another task
  assert.equal(h.size(), 4);
});
test('text that is typed and taken away again leaves no step', () => {
  const h = makeHistory();
  h.push(text('', 'a'), 0); h.push(text('a', ''), 1000);
  assert.equal(h.size(), 0);
});
test('two steps that belong together are one: completed, then put on the Trophy shelf', () => {
  const h = makeHistory();
  const a = h.push({ label: 'done', tasks: [[task(), task({ status: 'done' })]] });
  const b = h.push({ label: 'shelf', goals: [[{ id: 'a' }, { id: 'a', trophy: true }]] });
  const s = h.join(a, b);
  assert.equal(h.size(), 1);
  assert.equal(s.tasks.length + s.goals.length, 2);
  assert.equal(mergeSteps({ added: { tasks: [task()] } }, { tasks: [[task(), task({ desc: 'x' })]] }).tasks.length, 0); // Undo removes the new task anyway
});

/* ---------- what Undo does ---------- */
test('an older step goes back and keeps a note that was typed later', () => {
  const step = { tasks: [[task(), task({ date: '2026-12-20' })]] };
  const p = planUndo(step, data({ tasks: [task({ date: '2026-12-20', desc: 'Ask Ivan', updated: 7 })] }), 50);
  assert.equal(p.tasks[0].date, TODAY);
  assert.equal(p.tasks[0].desc, 'Ask Ivan');
  assert.equal(p.kept, 0);
});
test('Undo never writes old text over newer text from another device', () => {
  const p = planUndo(text('old', 'mine'), data({ tasks: [task({ desc: 'from the phone' })] }));
  assert.deepEqual([p.did, p.kept, p.tasks.length], [false, 1, 0]);
  assert.equal(changedSince(task(), task({ date: '2026-12-20' }), task({ date: '', due: '2026-12-20' })), true); // day and deadline are a pair
});
test('many tasks: only the one that was changed later stays', () => {
  const ids = ['a', 'b', 'c'], step = { tasks: ids.map((id) => [task({ id, date: '2026-12-10' }), task({ id })]) };
  const p = planUndo(step, data({ tasks: ids.map((id) => task({ id, date: id === 'b' ? '2026-12-30' : TODAY })) }));
  assert.deepEqual(p.tasks.map((t) => t.id), ['a', 'c']);
  assert.deepEqual([p.did, p.kept], [true, 1]);
});
test('a day and its time go back together or not at all', () => {
  const step = { tasks: [[task(), task({ date: '2026-12-20' })]], times: { a: [null, { start: '10:00', minutes: 60 }] } };
  const now = (start) => data({ tasks: [task({ date: '2026-12-20' })], times: { a: { minutes: 60, start } } });
  assert.deepEqual(planUndo(step, now('10:00')).times, { a: null });
  const p = planUndo(step, now('12:00'));
  assert.deepEqual([p.did, p.kept, p.times], [false, 1, {}]);
});
test('Undo of a new item removes it, also an event', () => {
  const e = normEvent({ id: 'e', title: 'Call', date: TODAY, created: 1, updated: 1 });
  const p = planUndo({ added: { events: [e], tasks: [task()] } }, data({ events: [{ ...e, updated: 5 }], tasks: [task({ order: 9 })] }));
  assert.deepEqual(p.gone, { tasks: ['a'], events: ['e'], goals: [] });
  assert.equal(p.trashed, 0);
});
test('a new item that was changed or got steps later goes to Trash instead', () => {
  const step = { added: { tasks: [task()] } };
  const p = planUndo(step, data({ tasks: [task({ desc: 'typed on the phone' })] }), 50);
  assert.deepEqual([p.gone.tasks, p.trashed, p.tasks[0].status, p.tasks[0].desc], [[], 1, 'deleted', 'typed on the phone']);
  assert.equal(planUndo(step, data({ tasks: [task(), task({ id: 'k', parent: 'a' })] })).trashed, 1);
  assert.equal(planUndo({ added: { goals: [{ id: 'h', type: 'habit' }] } }, data({ goals: [{ id: 'h', type: 'habit' }], logs: { 'h_2026-12-14': 3 } })).goals[0].state, 'deleted');
});
test('an item that was deleted forever does not come back', () => {
  const p = planUndo({ tasks: [[task(), task({ status: 'deleted' })]], added: { tasks: [task({ id: 'b' })] } }, data());
  assert.deepEqual([p.did, p.tasks.length], [false, 0]);
});
test('a repeating task that was completed again keeps both records in Done', () => {
  const before = task({ repeat: '1d' }), [moved, copy] = completeChanges(before, [before], { now: 9, today: TODAY, id: () => 'copy' });
  const step = { tasks: [[before, moved]], added: { tasks: [copy] } };
  const ok = planUndo(step, data({ tasks: [moved, copy] }));
  assert.deepEqual([ok.tasks[0].date, ok.gone.tasks], [TODAY, ['copy']]);
  const later = planUndo(step, data({ tasks: [{ ...moved, date: '2026-12-16' }, copy] }));
  assert.deepEqual([later.did, later.gone.tasks], [false, []]);
});
test('reading a reminder does not block Undo', () => {
  const r = { id: 't_a', target: 'a', before: 60, off: true, readUntil: 1 };
  const p = planUndo({ reminders: [[r, { ...r, off: false, readUntil: 2 }]] }, data({ reminders: [{ ...r, off: false, readUntil: 99 }] }), 50);
  assert.deepEqual([p.reminders[0].off, p.reminders[0].readUntil], [true, 99]);
});
test('the amount of a habit goes back, unless it was changed again', () => {
  const step = { logs: { 'h_2026-12-14': [3, 4] } }, goals = [{ id: 'h', type: 'habit' }];
  assert.deepEqual(planUndo(step, data({ goals, logs: { 'h_2026-12-14': 4 } })).logs, { 'h_2026-12-14': 3 });
  assert.equal(planUndo(step, data({ goals, logs: { 'h_2026-12-14': 6 } })).did, false);
});
test('the time or amount of an item that was deleted forever does not come back alone', () => {
  assert.equal(planUndo({ times: { a: [{ start: '10:00', minutes: 60 }, null] } }, data()).did, false);
  assert.equal(planUndo({ logs: { 'h_2026-12-14': [3, 0] } }, data()).did, false);
  assert.deepEqual(planUndo({ times: { a: [{ start: '10:00', minutes: 60 }, null] } }, data({ tasks: [task()] })).times, { a: { start: '10:00', minutes: 60 } });
});
test('only one date of a series: Undo puts it back, but not over a newer change to the series', () => {
  const e = normEvent({ id: 'l', title: 'Lecture', date: '2026-12-07', repeat: '1w', updated: 1 }), out = normEvent({ ...e, skip: ['2026-12-21'], updated: 2 });
  const one = normEvent({ ...e, id: 'n', date: '2026-12-22', repeat: '', updated: 2 });
  const rem = (off) => ({ id: 'e_n', kind: 'event', target: 'n', before: 60, off });
  const step = { label: 'x', events: [[e, out]], reminders: [[rem(true), rem(false)]], added: { events: [one] } };
  const back = planUndo(step, data({ events: [out, one], reminders: [rem(false)] }));
  assert.deepEqual([back.gone.events, back.events.map((x) => 'skip' in x)], [['n'], [false]]);
  // another device left out one more date: the series stays, so its date must stay in the single event
  const newer = normEvent({ ...out, skip: ['2026-12-21', '2026-12-28'], updated: 3 });
  const stay = planUndo(step, data({ events: [newer, one], reminders: [rem(false)] }));
  assert.deepEqual([stay.gone.events, stay.events, stay.reminders, stay.did], [[], [], [], false]);
  // a note on the single event since then: it goes to Trash, and the date is in the series again
  const used = planUndo(step, data({ events: [out, { ...one, desc: 'bring the book' }], reminders: [rem(false)] }));
  assert.deepEqual([used.gone.events, used.trashed, used.events.map((x) => [x.id, x.status, 'skip' in x])], [[], 1, [['n', 'deleted', false], ['l', 'active', false]]]);
});
test('Undo of a new item does not leave its reminder or its quest details', () => {
  const t = task(), r = { id: 't_a', kind: 'task', target: 'a', before: 60, at: '', time: '', off: false };
  const g = { id: 'a', type: 'quest', state: 'active' };
  const p = planUndo({ added: { tasks: [t] }, reminders: [[{ ...r, off: true }, r]], goals: [[{ ...g, state: 'deleted' }, g]] }, data({ tasks: [t], reminders: [r], goals: [g] }));
  assert.deepEqual([p.gone.tasks, p.reminders, p.goals], [['a'], [], []]);
});

/* ---------- folders ---------- */
const F = (id, o) => ({ id, name: id, color: '#111111', parent: '', icon: 'folder', ...o });
test('a deleted folder comes back at its place, and a later name of another folder stays', () => {
  const before = [F('a'), F('b'), F('c')], after = [F('a'), F('c')];
  assert.deepEqual(undoFolders(before, after, after).list.map((f) => f.id), ['a', 'b', 'c']);
  const r = undoFolders(before, after, [F('a'), F('c', { name: 'New name' })]);
  assert.deepEqual(r.list.map((f) => f.name), ['a', 'b', 'New name']);
});
test('a new folder that is in use stays', () => {
  const before = [F('a')], after = [F('a'), F('n')], now = [F('a', { name: 'x' }), F('n')];
  assert.deepEqual(undoFolders(before, after, now).list.map((f) => f.id), ['a']);
  assert.deepEqual(undoFolders(before, after, now, (id) => id === 'n'), { list: now, kept: 1 });
  const p = planUndo({ folders: [before, after] }, data({ folders: after, tasks: [task({ cat: 'n' })] }));
  assert.equal(p.folders, null);
  assert.equal(p.kept, 1);
});
test('the old order of folders comes back', () => {
  const before = [F('a'), F('b'), F('c')], after = [F('c'), F('a'), F('b')], now = [F('c'), F('a', { name: 'x' }), F('b'), F('new')];
  assert.deepEqual(undoFolders(before, after, now).list.map((f) => f.id), ['a', 'b', 'c', 'new']);
});

test('a deadline is a moment; a task, or a deadline planned for a day, is not', () => {
  assert.equal(isMoment(task({ date: '', due: TODAY })), true);
  assert.equal(isMoment(task()), false);
  assert.equal(isMoment(task({ due: '2026-12-20' })), false);
});

/* ---------- "Close without changes" ---------- */
// The data after `plan` is saved, as sync.js does it.
const saved = (st, p) => {
  const out = { ...st };
  ['tasks', 'events', 'goals', 'reminders'].forEach((k) => { const m = new Map((st[k] || []).map((x) => [x.id, x])); (p[k] || []).forEach((x) => m.set(x.id, x)); out[k] = [...m.values()]; });
  ['times', 'logs', 'monthDays'].forEach((k) => { out[k] = { ...(st[k] || {}) }; Object.entries(p[k] || {}).forEach(([i, v]) => { if (v) out[k][i] = v; else delete out[k][i]; }); });
  return out;
};
const plain = (list) => list.map(({ updated, closedAt, ...x }) => x);
test('× takes back all changes since the editor was opened, also more than 20, but nothing from before', () => {
  const h = makeHistory();
  h.push(text('', 'old'), 0);
  h.begin('a');
  h.push(text('old', 'old and new'), 1000); // the same field within a short pause, but typed in the new editor
  for (let i = 1; i <= 25; i++) h.push({ label: i, times: { a: [i > 1 ? { start: '10:00', minutes: i - 1 } : null, { start: '10:00', minutes: i }] } }, 2000 + i);
  const { id, steps } = h.end();
  const p = planDiscard(id, steps, data({ tasks: [task({ desc: 'old and new' })], times: { a: { start: '10:00', minutes: 25 } } }));
  assert.equal(p.tasks[0].desc, 'old');
  assert.deepEqual(p.times, { a: null });
  assert.equal(p.did, true);
});
test('× after Undo in the editor: a change that is undone already does not count', () => {
  const h = makeHistory();
  h.begin('a');
  h.push({ label: 1, tasks: [[task(), task({ date: '2026-12-20' })]] });
  h.take(h.last());
  const { id, steps } = h.end();
  assert.equal(planDiscard(id, steps, data({ tasks: [task()] })).did, false);
});
test('× does not take back a quest that was achieved before the last edits', () => {
  const h = makeHistory();
  h.begin('a');
  const a = h.push({ label: 'achieved', tasks: [[task(), task({ status: 'done' })]] });
  h.begin('a');
  const b = h.push({ label: 'shelf', goals: [[{ id: 'a' }, { id: 'a', trophy: true }]] }); // the answer comes later
  h.join(a, b);
  assert.equal(h.end().steps.length, 0);
});
test('× keeps text from another device, and changes to other tasks', () => {
  const b = task({ id: 'b' }), b2 = task({ id: 'b', date: '2026-12-15' });
  const steps = [{ label: 1, tasks: [[task(), task({ date: '2026-12-15' })], [b, b2]] }, { label: 2, tasks: [[task({ date: '2026-12-15' }), task({ date: '2026-12-15', title: 'Run' })]] }];
  const st = data({ tasks: [task({ date: '2026-12-15', title: 'Swim', desc: 'from the phone' }), b2] });
  const p = planDiscard('a', steps, st);
  assert.equal(p.later, true); // the title was changed again
  assert.deepEqual(p.tasks.map((t) => [t.id, t.title, t.date, t.desc]), [['a', 'Swim', TODAY, 'from the phone']]);
});
test('× puts steps that were added into Trash with their time, and the order of the others back', () => {
  const k = (id, order, o) => task({ id, parent: 'a', order, ...o });
  const steps = [
    { label: 'add', tasks: [], added: { tasks: [k('n', 3)] }, times: { n: [null, { start: '09:00', minutes: 60 }] } },
    { label: 'up', tasks: [[k('x', 1), k('x', 2)], [k('y', 2), k('y', 1)]] },
    { label: 'done', tasks: [[k('y', 1), k('y', 1, { status: 'done', closedAt: 5 })]] },
  ];
  const st = data({ tasks: [task(), k('x', 2), k('y', 1, { status: 'done', closedAt: 5 }), k('n', 3)], times: { n: { start: '09:00', minutes: 60 } } });
  const p = planDiscard('a', steps, st);
  assert.deepEqual(p.tasks.map((t) => [t.id, t.order, t.status]).sort(), [['n', 3, 'deleted'], ['x', 1, 'active'], ['y', 2, 'active']]);
  assert.deepEqual(p.times, {});
});
test('× in the editor of a series: the whole series is back, and the new event for one date is in Trash', () => {
  const e = (o) => normEvent({ id: 's', title: 'Lecture', date: TODAY, repeat: 'w', start: '10:00', end: '11:00', created: 1, updated: 1, ...o });
  const one = e({ id: 'o', repeat: '', date: '2026-12-21', start: '12:00', end: '13:00' });
  const steps = [{ label: 1, events: [[e(), e({ skip: '2026-12-21' })]], added: { events: [one] } }, { label: 2, events: [[one, { ...one, title: 'Exam' }]] }];
  const st = data({ events: [e({ skip: '2026-12-21' }), { ...one, title: 'Exam' }] });
  const after = saved(st, planDiscard('s', steps, st));
  assert.deepEqual(plain(after.events), plain([e(), { ...one, title: 'Exam', status: 'deleted' }]));
});
test('Undo after × brings every change back', () => {
  const now = task({ title: 'Run', desc: 'x' }), n = task({ id: 'n', parent: 'a' });
  const steps = [{ label: 1, tasks: [[task(), task({ title: 'Run' })]] }, { label: 2, tasks: [[task({ title: 'Run' }), now]], added: { tasks: [n] }, times: { a: [null, { start: '10:00', minutes: 30 }] } }];
  const st = data({ tasks: [now, n], times: { a: { start: '10:00', minutes: 30 } } });
  const p = planDiscard('a', steps, st), after = saved(st, p);
  assert.equal(after.tasks[0].title, 'Gym');
  const pairs = p.tasks.map((t) => [st.tasks.find((x) => x.id === t.id), t]);
  const back = saved(after, planUndo({ label: '×', tasks: pairs, times: { a: [st.times.a, null] } }, after));
  assert.deepEqual(plain(back.tasks), plain(st.tasks));
  assert.deepEqual(back.times, st.times);
});
