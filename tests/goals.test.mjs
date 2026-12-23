import test from 'node:test';
import assert from 'node:assert/strict';
import { norm } from '../docs/js/model.js';
import {
  normGoal, weekday, weekStart, weekDays, isQuest, isSubQuest, isTrophy, questProgress, questPace, nextStep,
  dayStatus, weekHit, streakWeeks, consistency, habitLabel, stepFor, logKey, unitFor,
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
