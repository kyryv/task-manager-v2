import test from 'node:test';
import assert from 'node:assert/strict';
import { norm, addDays } from '../docs/js/model.js';
import {
  normGoal, weekday, weekStart, weekDays, isQuest, isSubQuest, isTrophy, questProgress, questPace, nextStep,
  dayStatus, weekHit, streakWeeks, consistency, habitLabel, stepFor, logKey, unitFor,
  withRule, withPause, weekState, isPaused, plannedOn, weekTotal, pausedLately,
} from '../docs/js/goals-model.js';

const T = '2026-12-15'; // a Tuesday

test('a unit after the number 1 has no s; a unit that the user typed stays', () => {
  assert.deepEqual([unitFor(1, 'times'), unitFor(1, 'glasses'), unitFor(1, 'pages'), unitFor(1, 'km')], ['time', 'glass', 'page', 'km']);
  assert.deepEqual([unitFor(0, 'times'), unitFor(2, 'times')], ['times', 'times']);
  assert.deepEqual([unitFor(1, 'clients'), unitFor(1, '')], ['clients', '']);
});

test('weeks run Monday to Sunday', () => {
  assert.equal(weekday('2026-12-14'), 1);
  assert.equal(weekday('2026-12-20'), 7);
  assert.equal(weekStart(T), '2026-12-14');
  assert.equal(weekStart('2026-12-20'), '2026-12-14');
  assert.deepEqual(weekDays(T).map((d) => d.slice(8)), ['14', '15', '16', '17', '18', '19', '20']);
});

test('quests: v1 count goals and tasks with a quest document', () => {
  const goals = new Map([['q2', normGoal({ id: 'q2', type: 'quest' })]]);
  const count = norm({ id: 'q1', title: 'Get 20 clients', kind: 'count', goal: 20, count: 12 });
  const steps = norm({ id: 'q2', title: 'Thesis' });
  const plain = norm({ id: 'x', title: 'Just a task' });
  const step = norm({ id: 's', title: 'A step', parent: 'q2', kind: 'count', goal: 3 });
  assert.ok(isQuest(count, goals));
  assert.ok(isQuest(steps, goals));
  assert.ok(!isQuest(plain, goals));
  assert.ok(!isQuest(step, goals), 'a step is never a quest');
  assert.ok(isSubQuest(step, goals), 'a count goal under a quest is a sub-goal');
  assert.ok(!isSubQuest(steps, goals) && !isSubQuest(norm({ id: 'y', title: 'Y', parent: 'q2' }), goals));
  assert.deepEqual(questProgress(count, []).ratio, 0.6);
  const tasks = [steps, norm({ id: 'a', title: 'A', parent: 'q2', status: 'done' }), norm({ id: 'b', title: 'B', parent: 'q2', order: 2 }), norm({ id: 'c', title: 'C', parent: 'q2', order: 1 })];
  assert.equal(questProgress(steps, tasks).done, 1);
  assert.equal(questProgress(steps, tasks).all, 3);
  assert.equal(nextStep(steps, tasks).id, 'c');
});

test('quest pace: progress against the time that has passed', () => {
  const g = normGoal({ id: 'q', type: 'quest', start: '2026-12-01' });
  const mk = (count, due, status) => norm({ id: 'q', title: 'Q', kind: 'count', goal: 10, count, due, status });
  // 1 Dec → 31 Dec, today 15 Dec: 14 / 30 days passed ≈ 47 %
  assert.equal(questPace(mk(5, '2026-12-31'), g, [], T).status, 'ontrack');
  assert.equal(questPace(mk(4, '2026-12-31'), g, [], T).status, 'behind');
  assert.equal(questPace(mk(9, '2026-12-14'), g, [], T).status, 'overdue');
  assert.equal(questPace(mk(9, ''), g, [], T).status, 'nodate');
  for (const due of ['2026-12-31', '2026-12-14', '']) assert.equal(questPace(mk(10, due), g, [], T).status, 'reached', due); // at its target, not completed yet
  assert.equal(questPace(mk(10, '2026-12-31', 'done'), g, [], T).status, 'achieved');
});

test('achieved quests: Done by default, the trophy shelf when chosen', () => {
  const t = (closedAt, more) => norm({ id: 'q', title: 'Q', kind: 'count', goal: 3, count: 3, status: 'done', closedAt, ...more });
  const gm = (trophy) => new Map([['q', normGoal({ id: 'q', type: 'quest', trophy })]]);
  const now = 1797931607507, old = 1790000000000;
  assert.equal(isTrophy(t(now), new Map()), false);
  assert.equal(isTrophy(t(now), gm(undefined)), false);
  assert.equal(isTrophy(t(now), gm(true)), true);
  assert.equal(isTrophy(t(old), gm(undefined)), false); // achieved before the app asked: Done too
  assert.equal(isTrophy(t(now), gm(false)), false);
  assert.equal(isTrophy(t(now, { status: 'active' }), gm(true)), false);
  assert.equal('trophy' in normGoal({ id: 'q', type: 'quest' }), false); // Firestore refuses undefined
});

test('habit day status, Monday to Sunday', () => {
  const h = normGoal({ id: 'h', type: 'habit', title: 'Read', target: 20, unit: 'minutes', days: [1, 2, 3, 4, 5], start: '2026-12-01' });
  const logs = { [logKey('h', '2026-12-14')]: 25, [logKey('h', '2026-12-11')]: 10, [logKey('h', T)]: 5 };
  assert.equal(dayStatus(h, logs, '2026-12-14', T), 'met');
  assert.equal(dayStatus(h, logs, '2026-12-11', T), 'partial');
  assert.equal(dayStatus(h, logs, '2026-12-10', T), 'missed');
  assert.equal(dayStatus(h, logs, '2026-12-13', T), 'off', 'Sunday is not planned');
  assert.equal(dayStatus(h, logs, T, T), 'partial');
  assert.equal(dayStatus(h, {}, T, T), 'today');
  assert.equal(dayStatus(h, logs, '2026-12-16', T), 'coming');
  assert.equal(dayStatus(h, logs, '2026-11-30', T), 'before');
});

test('habit weeks: one missed day is fine; streak and consistency', () => {
  const h = normGoal({ id: 'h', type: 'habit', target: 1, days: [1, 2, 3, 4, 5], start: '2026-11-02' });
  const logs = {};
  const add = (d) => { logs[logKey('h', d)] = 1; };
  // week of 7 Dec: 4 of 5 → hit; week of 30 Nov: 3 of 5 → not hit; week of 23 Nov: 5 of 5
  ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'].forEach(add);
  ['2026-11-30', '2026-12-01', '2026-12-02'].forEach(add);
  ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'].forEach(add);
  assert.ok(weekHit(h, logs, '2026-12-07', T));
  assert.ok(!weekHit(h, logs, '2026-11-30', T));
  assert.equal(streakWeeks(h, logs, T), 1, 'this week not hit yet; last week hit; the week before not');
  const c = consistency(h, logs, T); // planned days in the last 28 days up to yesterday (Mon 14 missed, today skipped)
  assert.ok(c > 0.5 && c < 0.7, String(c));
  assert.equal(habitLabel(h, logs, T).key, 'slipping');
});

test('weekly habits and the + step', () => {
  const h = normGoal({ id: 'g', type: 'habit', target: 3, unit: 'times', per: 'week' });
  const logs = { [logKey('g', '2026-12-08')]: 1, [logKey('g', '2026-12-10')]: 1, [logKey('g', '2026-12-12')]: 1 };
  assert.ok(weekHit(h, logs, '2026-12-08', T));
  assert.equal(dayStatus(h, logs, '2026-12-08', T), 'met');
  assert.equal(dayStatus(h, logs, '2026-12-09', T), 'off');
  assert.equal(stepFor(h), 1);
  assert.equal(stepFor(normGoal({ id: 'r', type: 'habit', target: 20, unit: 'minutes' })), 5);
  assert.equal(stepFor(normGoal({ id: 'r', type: 'habit', target: 60, unit: 'minutes' })), 15);
  assert.equal(stepFor(normGoal({ id: 'r', type: 'habit', target: 8, unit: 'glasses' })), 1);
});

/* ---------- a habit remembers what it was before (1.0.114) ---------- */
const each = (from, to, f) => { for (let d = from; d <= to; d = addDays(d, 1)) f(d); };
const filled = (id, from, to, n) => { const logs = {}; each(from, to, (d) => { logs[logKey(id, d)] = n; }); return logs; };
const change = (h, patch, day) => normGoal({ ...h, ...withRule(h, patch, day), updated: 1 });
const pause = (h, on, day) => normGoal({ ...h, ...withPause(h, on, day), updated: 1 });

test('a new amount counts from today on; old weeks keep the old one', () => {
  const h = normGoal({ id: 'h', type: 'habit', target: 2, unit: 'glasses', start: '2026-10-05' }), logs = filled('h', '2026-10-05', '2026-12-14', 2);
  assert.deepEqual([streakWeeks(h, logs, T), consistency(h, logs, T)], [10, 1]);
  const up = change(h, { target: 3 }, T);
  assert.equal(up.target, 3);
  assert.deepEqual(up.rules, [{ days: [1, 2, 3, 4, 5, 6, 7], per: 'day', target: 2, to: '2026-12-14' }]);
  assert.deepEqual([streakWeeks(up, logs, T), consistency(up, logs, T)], [10, 1], 'old weeks are not judged again');
  assert.equal(dayStatus(up, logs, '2026-12-14', T), 'met');
  assert.equal(dayStatus(up, { ...logs, [logKey('h', T)]: 2 }, T, T), 'partial', 'today needs the new amount');
  // a lower amount does not make old bad weeks good
  const low = change(h, { target: 1 }, T);
  assert.equal(dayStatus(low, { [logKey('h', '2026-12-10')]: 1 }, '2026-12-10', T), 'partial');
});

test('a second change on the same day, a change back and a habit from today', () => {
  const h = normGoal({ id: 'h', type: 'habit', target: 2, start: '2026-12-01' });
  const a = change(change(h, { target: 5 }, T), { target: 4 }, T);
  assert.deepEqual(a.rules.map((r) => [r.target, r.to]), [[2, '2026-12-14']]);
  assert.equal('rules' in change(a, { target: 2 }, T), false, 'changed back: nothing to remember');
  assert.equal('rules' in change(normGoal({ id: 'n', type: 'habit', target: 1, start: T }), { target: 2 }, T), false, 'a correction on the first day');
  assert.equal('rules' in change(h, { title: 'New name' }, T), false);
  const later = change(a, { target: 6 }, '2026-12-20');
  assert.deepEqual(later.rules.map((r) => [r.target, r.to]), [[2, '2026-12-14'], [4, '2026-12-19']]);
});

test('other days and "per week" also count from the change on', () => {
  const h = normGoal({ id: 'h', type: 'habit', target: 1, days: [1, 2, 3, 4, 5], start: '2026-11-02' }), logs = {};
  each('2026-11-02', '2026-12-14', (d) => { if (weekday(d) <= 5) logs[logKey('h', d)] = 1; });
  const all = change(h, { days: [1, 2, 3, 4, 5, 6, 7] }, T);
  assert.equal(dayStatus(all, logs, '2026-12-13', T), 'off', 'this Sunday was not planned');
  assert.equal(streakWeeks(all, logs, T), streakWeeks(h, logs, T));
  const week = change(h, { per: 'week', target: 3 }, T);
  assert.equal(weekState(week, logs, '2026-12-07', T), 'hit');
  assert.equal(streakWeeks(week, logs, T), 6);
  assert.equal(weekState(week, { ...logs, [logKey('h', T)]: 2 }, T, T), 'hit', 'this week: 1 + 2 = 3');
  // per week: a higher amount leaves the weeks before alone
  const g = normGoal({ id: 'g', type: 'habit', target: 2, per: 'week', start: '2026-11-02' }), gl = {};
  ['2026-11-03', '2026-11-10', '2026-11-17', '2026-11-24', '2026-12-01', '2026-12-08'].forEach((d) => { gl[logKey('g', d)] = 2; });
  assert.deepEqual([streakWeeks(g, gl, T), streakWeeks(change(g, { target: 4 }, T), gl, T)], [6, 6]);
});

test('paused days do not count, and a paused week does not end the row', () => {
  const h = normGoal({ id: 'h', type: 'habit', target: 1, start: '2026-10-05' }), logs = filled('h', '2026-10-05', '2026-11-29', 1);
  const p = pause(h, true, '2026-11-30');
  assert.deepEqual([p.state, p.pauses], ['paused', [{ from: '2026-11-30', to: '' }]]);
  assert.deepEqual([dayStatus(p, logs, '2026-12-05', T), plannedOn(p, '2026-12-05'), plannedOn(p, '2026-11-29')], ['off', false, true]);
  const r = pause(p, false, T);
  assert.deepEqual([r.state, r.pauses], ['active', [{ from: '2026-11-30', to: '2026-12-14' }]]);
  assert.equal(consistency(r, logs, T), 1);
  assert.equal(streakWeeks(r, logs, T), 8);
  assert.equal(weekState(r, logs, '2026-12-01', T), 'paused');
  assert.ok(pausedLately(r, T) && !pausedLately(h, T));
  assert.ok(!isPaused(r, T), 'the day of Resume counts again');
  // missed days before the pause still count
  assert.ok(consistency(r, filled('h', '2026-10-05', '2026-11-15', 1), T) < 0.6);
  // done on a paused day: it counts as done
  assert.equal(dayStatus(r, { [logKey('h', '2026-12-05')]: 1 }, '2026-12-05', T), 'met');
  // paused and resumed on the same day, and a habit that was paused before 1.0.114 (no day is known)
  assert.equal('pauses' in pause(pause(h, true, T), false, T), false);
  const old = normGoal({ id: 'o', type: 'habit', state: 'paused', start: '2026-10-05', updated: new Date(2026, 11, 1, 12).getTime() });
  assert.deepEqual(normGoal({ ...old, ...withPause(old, false, T) }).pauses, [{ from: '2026-12-01', to: '2026-12-14' }]);
});

test('per week: a week with a pause counts only when it is hit', () => {
  const h = normGoal({ id: 'g', type: 'habit', target: 3, per: 'week', start: '2026-11-02', pauses: [{ from: '2026-12-02', to: '2026-12-10' }] });
  const logs = {}; ['2026-11-03', '2026-11-10', '2026-11-17', '2026-11-24'].forEach((d) => { logs[logKey('g', d)] = 3; });
  assert.deepEqual(['2026-11-24', '2026-12-02', '2026-12-08'].map((d) => weekState(h, logs, d, T)), ['hit', 'paused', 'paused']);
  assert.deepEqual([streakWeeks(h, logs, T), consistency(h, logs, T)], [4, 1]);
});

test('amounts entered for days before the start count; empty days do not', () => {
  const h = normGoal({ id: 'h', type: 'habit', target: 2, start: T }), logs = {};
  assert.equal(consistency(h, logs, T), null);
  ['2026-12-09', '2026-12-10', '2026-12-12'].forEach((d) => { logs[logKey('h', d)] = 2; });
  logs[logKey('h', '2026-12-13')] = 1;
  assert.deepEqual(['2026-12-09', '2026-12-11', '2026-12-13'].map((d) => dayStatus(h, logs, d, T)), ['met', 'before', 'partial']);
  assert.equal(consistency(h, logs, T), 0.75);
  assert.equal(streakWeeks(h, logs, T), 1);
});

test('decimals: 7.5 stays 7.5, and sums have no computer errors', () => {
  const h = normGoal({ id: 'h', type: 'habit', target: 7.5, unit: 'km' });
  assert.equal(h.target, 7.5);
  assert.deepEqual([0, -3, 'x', 0.004, 1e9, 2.345].map((n) => normGoal({ id: 'h', type: 'habit', target: n }).target), [1, 1, 1, 1, 100000, 2.35]);
  const logs = { [logKey('h', '2026-12-14')]: 0.1, [logKey('h', T)]: 0.2 };
  assert.equal(weekTotal(h, logs, T), 0.3);
  assert.equal(stepFor(normGoal({ id: 'h', type: 'habit', target: 0.5 })), 0.5);
});

test('old pauses and amounts are read safely, and a habit without them is stored as before', () => {
  const h = normGoal({ id: 'h', type: 'habit', target: 2, rules: [null, { to: 'x' }, { to: '2026-12-10', target: 5, per: 'day' }, { to: '2026-12-01', target: '3', per: 'week', days: [2] }], pauses: [{}, { from: '2026-12-03', to: 7 }] });
  assert.deepEqual(h.rules, [{ days: [2], per: 'week', target: 3, to: '2026-12-01' }, { days: [1, 2, 3, 4, 5, 6, 7], per: 'day', target: 5, to: '2026-12-10' }]);
  assert.deepEqual(h.pauses, [{ from: '2026-12-03', to: '' }]);
  const plain = normGoal({ id: 'h', type: 'habit', target: 2, rules: [], pauses: 'x' });
  assert.ok(!('rules' in plain) && !('pauses' in plain));
  assert.equal(JSON.stringify(normGoal(h)), JSON.stringify(h), 'reading it again changes nothing');
});
