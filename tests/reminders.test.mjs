import test from 'node:test';
import assert from 'node:assert/strict';
import { norm, normEvent, steady } from '../docs/js/model.js';
import { normGoal, logKey } from '../docs/js/goals-model.js';
import { normReminder, fireTimes, status, allReminders, toMs, fromMs, taskReminder } from '../docs/js/reminders-model.js';

const at = (s) => toMs(s);
const ctx = (over = {}) => ({ tasks: [], events: [], goals: [], times: {}, logs: {}, reminders: [], ...over });

test('local time round trip', () => {
  assert.equal(fromMs(at('2026-12-15T09:30')), '2026-12-15T09:30');
});

test('task: before is worked out from the date, so it moves with it', () => {
  const t = norm({ id: 'a', title: 'Pay', due: '2026-12-20' });
  const r = normReminder({ kind: 'task', target: 'a', before: 1440 });
  const c = ctx({ tasks: [t] });
  assert.deepEqual(fireTimes(r, c, 0, Infinity).map(fromMs), ['2026-12-19T09:00']);
  c.tasks = [{ ...t, due: '2026-12-22' }]; // date changed (in v1, say)
  assert.deepEqual(fireTimes(r, c, 0, Infinity).map(fromMs), ['2026-12-21T09:00']);
  c.times = { a: { start: '14:30', minutes: 60 } };
  assert.deepEqual(fireTimes(normReminder({ kind: 'task', target: 'a', before: 15 }), c, 0, Infinity).map(fromMs), ['2026-12-22T14:15']);
  c.tasks = [{ ...t, status: 'done' }];
  assert.deepEqual(fireTimes(r, c, 0, Infinity), [], 'done tasks do not remind');
});

test('default deadline reminder, switched off per item', () => {
  const t = norm({ id: 'a', title: 'Pay', due: '2026-12-20' });
  assert.equal(taskReminder(t, new Map(), 1440).auto, true);
  assert.equal(taskReminder(t, new Map(), null), null, 'default off');
  const off = normReminder({ kind: 'task', target: 'a', off: true });
  assert.equal(taskReminder(t, new Map([[off.id, off]]), 1440), null);
  assert.equal(taskReminder(norm({ id: 'b', title: 'Plan', date: '2026-12-20' }), new Map(), 1440), null, 'plain tasks get no default');
});

test('events: every occurrence of a repeating event', () => {
  const e = normEvent({ id: 'e', title: 'Lecture', type: 'online', date: '2026-12-01', start: '09:00', end: '10:30', repeat: '1w' });
  const r = normReminder({ kind: 'event', target: 'e', before: 15 });
  const got = fireTimes(r, ctx({ events: [e] }), at('2026-12-07T00:00'), at('2026-12-16T00:00')).map(fromMs);
  assert.deepEqual(got, ['2026-12-08T08:45', '2026-12-15T08:45']);
});

test('habits: planned days at the time, unless already done', () => {
  const h = normGoal({ id: 'h', type: 'habit', title: 'Read', target: 20, days: [1, 2, 3, 4, 5], start: '2026-12-01' });
  const r = normReminder({ kind: 'habit', target: 'h', time: '20:00' });
  const c = ctx({ goals: [h], logs: { [logKey('h', '2026-12-14')]: 25 } });
  const got = fireTimes(r, c, at('2026-12-12T00:00'), at('2026-12-15T23:59')).map(fromMs);
  assert.deepEqual(got, ['2026-12-15T20:00'], 'Sat/Sun not planned, Mon already done');
});

test('unread, read, snooze, missed window', () => {
  const t = norm({ id: 'a', title: 'Pay', due: '2026-12-15' });
  const now = at('2026-12-15T10:00');
  let r = normReminder({ kind: 'task', target: 'a', before: 0, created: at('2026-12-01T00:00') });
  const c = ctx({ tasks: [t] });
  assert.equal(fromMs(status(r, c, now).unread), '2026-12-15T09:00');
  r = { ...r, readUntil: now };
  assert.equal(status(r, c, now).unread, 0);
  r = { ...r, snoozeUntil: at('2026-12-15T11:00') };
  assert.equal(status(r, c, now).unread, 0);
  assert.equal(fromMs(status(r, c, now).next), '2026-12-15T11:00');
  assert.equal(fromMs(status(r, c, at('2026-12-15T11:05')).unread), '2026-12-15T11:00', 'fires again after the snooze');
  // made after the moment it would have fired: never fires
  const late = normReminder({ kind: 'task', target: 'a', before: 0, created: at('2026-12-15T09:30') });
  assert.equal(status(late, c, now).unread, 0);
  // default reminders do not fire for moments before v2 started reminding (`since`)
  const list = allReminders(ctx({ tasks: [norm({ id: 'b', title: 'Old', due: '2026-12-14' })] }), now, { defaultBefore: 0, since: at('2026-12-15T08:00') });
  assert.equal(list[0].st.unread, 0);
});

test('the default deadline reminder fires, once, also after it was read and stored', () => {
  const made = (created, over) => norm({ id: 'a', title: 'Essay', due: '2026-12-16', created: at(created), ...over });
  const first = (t, now, reminders = []) => allReminders(ctx({ tasks: [t], reminders }), at(now), { since: at('2026-12-01T00:00') })[0];
  const t = made('2026-12-10T12:00');
  assert.equal(first(t, '2026-12-15T08:59').st.unread, 0);
  assert.equal(fromMs(first(t, '2026-12-15T08:59').st.next), '2026-12-15T09:00');
  const x = first(t, '2026-12-15T09:01');
  assert.equal(fromMs(x.st.unread), '2026-12-15T09:00'); assert.equal(x.r.auto, true);
  assert.equal(first(t, '2026-12-23T09:01').st.unread, 0, 'dropped after a week');
  // read (readReminders in actions.js), stored, and loaded again
  const load = (r) => normReminder(JSON.parse(JSON.stringify(r)));
  const stored = load({ ...x.r, readUntil: at('2026-12-15T09:05'), updated: at('2026-12-15T09:05') });
  assert.equal(first(t, '2026-12-15T09:06', [stored]).st.unread, 0);
  assert.equal(fromMs(first(made('2026-12-10T12:00', { due: '2026-12-23' }), '2026-12-22T10:00', [stored]).st.unread), '2026-12-22T09:00', 'the next date fires again');
  const snoozed = load({ ...stored, snoozeUntil: at('2026-12-15T09:15') });
  assert.equal(fromMs(first(t, '2026-12-15T09:16', [snoozed]).st.unread), '2026-12-15T09:15');
  // a task made after the moment: no message at once
  assert.equal(first(made('2026-12-15T15:00'), '2026-12-15T15:01').st.unread, 0);
});

test('a stored default reminder keeps its read state and follows the current default', () => {
  const t = norm({ id: 'a', title: 'Pay', due: '2026-12-20' });
  const stored = normReminder({ kind: 'task', target: 'a', before: 1440, auto: true, readUntil: 5 });
  const r = taskReminder(t, new Map([[stored.id, stored]]), 0);
  assert.equal(r.before, 0);
  assert.equal(r.readUntil, 5);
  assert.equal(taskReminder(t, new Map([[stored.id, stored]]), null), null);
});

test('birthday "1 month before" fires on the same date one calendar month earlier', async () => {
  const { fireTime, MONTH_BEFORE } = await import('../docs/js/reminders-model.js');
  const at = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
  assert.equal(at(fireTime('2027-01-16', '09:00', MONTH_BEFORE)), '2026-12-16 9:00');
  assert.equal(at(fireTime('2027-03-31', '09:00', MONTH_BEFORE)), '2027-2-28 9:00');
  assert.equal(at(fireTime('2028-03-31', '09:00', MONTH_BEFORE)), '2028-2-29 9:00');
  assert.equal(at(fireTime('2027-01-16', '09:00', 1440)), '2027-1-15 9:00');
});

test('no reminder on a day that a series leaves out, or after its last day', () => {
  const at = (s) => new Date(s).getTime();
  const e = normEvent({ id: 'e', title: 'Lecture', date: '2026-12-01', start: '09:00', repeat: '1w', skip: ['2026-12-15'], until: '2026-12-22' });
  const r = normReminder({ id: 'e_e', kind: 'event', target: 'e', before: 1440 }), ctx = { tasks: [], events: [e], goals: [], times: {}, logs: {} };
  assert.deepEqual(fireTimes(r, ctx, at('2026-12-05T00:00'), at('2027-01-31T00:00')), [at('2026-12-07T09:00'), at('2026-12-21T09:00')]);
});

test('the prepared lists of the store give the same reminders as plain ones, without deleted items', () => {
  const now = at('2026-12-15T10:00');
  const lists = () => ({
    tasks: [norm({ id: 'a', title: 'A', due: '2026-12-16' }), norm({ id: 'b', title: 'B', due: '2026-12-16', status: 'done' })],
    events: [normEvent({ id: 'e', title: 'E', date: '2026-12-15', start: '12:00', end: '13:00' }), normEvent({ id: 'x', title: 'X', date: '2026-12-15', start: '12:00', end: '13:00', status: 'deleted' })],
    goals: [normGoal({ id: 'h', type: 'habit', title: 'H', target: 1, per: 'day' }), normGoal({ id: 'p', type: 'habit', title: 'P', target: 1, per: 'day', state: 'paused' })],
    reminders: [['event', 'e'], ['event', 'x'], ['event', 'gone']].map(([kind, target]) => normReminder({ kind, target, before: 60, created: 1 })).concat(['h', 'p'].map((target) => normReminder({ kind: 'habit', target, time: '09:30', created: 1 }))),
  });
  const made = lists(), plain = allReminders(ctx(structuredClone(made)), now); ['tasks', 'events', 'goals'].forEach((k) => steady(made[k]));
  assert.deepEqual(plain.map((x) => x.item.id), ['a', 'e', 'h']);
  const seen = (list) => list.map((x) => [x.r.id, x.kind, x.item.title, x.st]);
  assert.deepEqual(seen(allReminders(ctx(made), now)), seen(plain));
});
