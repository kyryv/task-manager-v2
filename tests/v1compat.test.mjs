// v1 compatibility: everything v2 writes into the data v1 reads keeps v1's exact format.
//   users/{uid}/tasks/{id}  — the 18 v1 fields, nothing else (v1 drops unknown fields when it saves)
//   meta/categories.items   — v1's { id, name, color } plus v2's parent + icon (v1 keeps unknown fields there)
// Everything else v2 stores (times, events, goals, goallog, reminders, v2prefs) lives in collections v1 never reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { norm, TASK_FIELDS, normCats, completeChanges, advance } from '../docs/js/model.js';
import { parseQuick } from '../docs/js/parse.js';
import { fileOf } from '../docs/js/backup.js';

const T = '2026-12-15';
const keys = (o) => Object.keys(o).sort();

test('tasks are always written with exactly v1’s 18 fields', () => {
  const extra = norm({ id: 'x', title: 'Quest', kind: 'count', goal: 20, count: 3, focus: true, measure: 'count', start: T, icon: 'user', time: '10:00' });
  assert.deepEqual(keys(extra), [...TASK_FIELDS].sort(), 'v2-only fields never reach a task');
  assert.equal(TASK_FIELDS.length, 18);
});

test('field values stay inside what v1 understands', () => {
  const t = norm({ id: 1, title: 'A', kind: 'big', q: 9, status: 'archived', repeat: 'every day', date: '15.12.2026' });
  assert.equal(t.id, '1');
  assert.equal(t.kind, '', 'only "count" or ""');
  assert.equal(t.q, 2);
  assert.equal(t.status, 'active');
  assert.equal(t.repeat, '', 'only v1 repeat specs');
  assert.equal(t.date, '', 'only YYYY-MM-DD');
  for (const spec of ['1d', '2d', '1w', '1w:1,4', '2w', '1m', '1y']) assert.equal(norm({ id: 'r', title: 'R', repeat: spec }).repeat, spec);
});

test('old v1 shapes are read correctly', () => {
  const old = norm({ id: 'o', title: 'Old', date: '2026-12-20', dateType: 'due', tag: 'work', subs: [{ title: 'sub', done: true }] });
  assert.equal(old.due, '2026-12-20');
  assert.equal(old.date, '');
  assert.equal(old.cat, 'work');
  assert.equal(old.subs.length, 1);
});

test('folders keep v1’s id, name and colour; v2 adds parent and icon', () => {
  const cats = normCats([{ id: 'work', name: 'Work', color: '#8B7CF6', icon: 'briefcase', parent: '' }, { id: 'c', name: 'Clients', color: '#8B7CF6', parent: 'work', x: 1 }]);
  for (const c of cats) { assert.equal(typeof c.id, 'string'); assert.equal(typeof c.name, 'string'); assert.match(c.color, /^#[0-9A-Fa-f]{6}$/); }
  assert.equal(cats[1].parent, 'work');
  assert.equal(cats[1].x, 1, 'unknown fields are kept, like v1 does');
  assert.equal(normCats(null).length, 3, 'no folders yet → v1’s three defaults');
});

test('completing a repeating task follows v1: a done copy, the task moves on', () => {
  const t = norm({ id: 'r', title: 'Daily', date: T, repeat: '1d', kind: 'count', goal: 3, count: 3 });
  const out = completeChanges(t, [t], { now: 1, today: T });
  assert.equal(out.length, 2);
  assert.equal(out[0].id, 'r');
  assert.equal(out[0].date, '2026-12-16');
  assert.equal(out[0].count, 0, 'a new round of a count goal starts from zero (v1)');
  assert.equal(out[1].status, 'done');
  assert.notEqual(out[1].id, 'r');
  assert.equal(advance(t).date, '2026-12-16');
});

test('quick add understands v1’s typing', () => {
  const p = parseQuick('Essay due fri #uni every week', { today: T, folders: normCats(null) });
  assert.equal(p.title, 'Essay');
  assert.equal(p.cat, 'uni');
  assert.ok(p.due);
  assert.ok(p.repeat);
});

test('backups use v1’s export format (v1 can import them)', () => {
  const task = norm({ id: 'a', title: 'Essay' }), folders = normCats(null);
  const file = fileOf({ tasks: [task], categories: folders, events: [], goals: [] }, new Date());
  assert.deepEqual([file.app, file.version, file.categories, file.tasks], ['task-manager', 2, folders, [task]]);
  assert.match(readFileSync('docs/js/sync.js', 'utf8'), /download\(fileName\(d\), fileOf\(data, d, loadPrefs\(\)\)\)/); // and that is what the app saves
});
