// Fewer and faster redraws: the prepared search in model.js, draw.js, and answers of the database that bring nothing new.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.addEventListener = () => {};
globalThis.requestAnimationFrame = (f) => setTimeout(f, 0);
globalThis.document = { documentElement: { dataset: {} }, getElementById: () => null, querySelector: () => null, addEventListener: () => {} };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
const watchers = [];
globalThis.MutationObserver = class { constructor(f) { this.f = f; this.list = []; watchers.push(this); } observe() {} takeRecords() { return this.list.splice(0); } };
const V = '?v=' + /VERSION = '([\d.]+)'/.exec(readFileSync(new URL('../docs/sw.js', import.meta.url), 'utf8'))[1]; // the same modules as sync.js uses
const load = (name) => import(`../docs/js/${name}.js${V}`);
const { state, set, loadPrefs, savePrefs } = await load('state');
const { norm, steady, findIn, kidsOf, stepsOf, isRoot, progressOf, openByDay, dayMarkers, monthGrid } = await load('model');
const { sameItem } = await load('merge');
const { keeper, drawAll } = await load('draw');
const sync = await load('sync');

const task = (id, o) => norm({ id, title: 'T ' + id, created: 1, updated: 1, ...o });
let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
const many = (n) => Array.from({ length: n }, (_, i) => task('x' + i, {
  parent: rnd() < 0.4 ? 'x' + Math.floor(rnd() * n) : rnd() < 0.1 ? 'gone' : '', status: rnd() < 0.5 ? 'active' : rnd() < 0.7 ? 'done' : 'deleted',
  date: rnd() < 0.5 ? `2026-12-${String(1 + Math.floor(rnd() * 31)).padStart(2, '0')}` : '', due: rnd() < 0.4 ? `2026-12-${String(1 + Math.floor(rnd() * 31)).padStart(2, '0')}` : '',
}));

test('the prepared search finds the same as going through the list', () => {
  for (let round = 0; round < 20; round++) {
    const plain = many(60), fast = [...plain]; steady(fast);
    for (const id of [...plain.map((t) => t.id), 'gone', '', undefined]) {
      assert.equal(findIn(fast, id), findIn(plain, id));
      assert.deepEqual(kidsOf(id, fast), kidsOf(id, plain));
      assert.deepEqual(stepsOf(id, fast), stepsOf(id, plain));
    }
    for (const t of plain) {
      assert.equal(isRoot(t, fast, [], '2026-12-15'), isRoot(t, plain, [], '2026-12-15'));
      assert.deepEqual(progressOf(t, fast), progressOf(t, plain));
    }
  }
});
test('the first of two items with the same id counts, as before', () => {
  const a = task('a', { title: 'one' }), list = [a, task('a', { title: 'two' })]; steady(list);
  assert.equal(findIn(list, 'a'), a);
});
test('sorting the found items does not disturb the next search', () => {
  const list = [task('p'), task('a', { parent: 'p' }), task('b', { parent: 'p' })]; steady(list);
  kidsOf('p', list).reverse(); stepsOf('p', list).length = 0;
  assert.deepEqual(kidsOf('p', list).map((t) => t.id), ['a', 'b']);
});
test('a new list is searched anew', () => {
  set({ tasks: [task('a')] }); assert.ok(findIn(state.tasks, 'a'));
  set({ tasks: [...state.tasks, task('b')] }); assert.ok(findIn(state.tasks, 'b'));
  set({ tasks: state.tasks.filter((t) => t.id !== 'a') }); assert.equal(findIn(state.tasks, 'a'), undefined);
});
test('the marks of a month are the same from the tasks sorted by day', () => {
  for (let round = 0; round < 10; round++) {
    const tasks = many(80), on = openByDay(tasks);
    for (const d of monthGrid(2026, 11)) assert.deepEqual(dayMarkers(on.get(d) || [], d, '2026-12-15'), dayMarkers(tasks, d, '2026-12-15'), d);
  }
});

test('settings of the device: a change is seen, also one from another tab, and nobody changes the kept copy', () => {
  savePrefs({ holidays: 'off' }); assert.equal(loadPrefs().holidays, 'off');
  loadPrefs().holidays = 'on'; assert.equal(loadPrefs().holidays, 'off');
  store.set('tm2.prefs', '{"holidays":"cz"}'); assert.equal(loadPrefs().holidays, 'cz');
  store.set('tm2.prefs', '{broken'); assert.deepEqual(loadPrefs(), {});
  store.delete('tm2.prefs'); assert.deepEqual(loadPrefs(), {});
});

test('a panel is left alone only when it is the same and untouched', () => {
  const on = {}, el = { addEventListener: (type, f) => { on[type] = f; } }, keep = keeper(el, (n) => n === 'bell'), seen = watchers.at(-1);
  assert.equal(keep.same('A'), false); keep.drew('A');
  assert.equal(keep.same('A'), true); assert.equal(keep.same('B'), false);
  seen.list.push({ target: 'bell' }); assert.equal(keep.same('A'), true);
  seen.list.push({ target: 'row' }); assert.equal(keep.same('A'), false); assert.equal(keep.same('A'), false);
  keep.drew('A'); assert.equal(keep.same('A'), true);
  on.input(); assert.equal(keep.same('A'), false); keep.drew('A'); on.change(); assert.equal(keep.same('A'), false); keep.drew('A');
  seen.f([{ target: 'row' }]); assert.equal(keep.same('A'), false); // reported later by the browser
});
test('all panels are written before one of them is measured; the untouched one only gets always()', () => {
  const log = [], part = (name, same) => ({ keep: { same: () => same, drew: () => log.push('drew ' + name) }, html: '', write: () => log.push('write ' + name), place: () => log.push('place ' + name), always: () => log.push('always ' + name), then: () => log.push('then ' + name) });
  drawAll([part('a', false), part('b', true), part('c', false)]);
  assert.deepEqual(log, ['write a', 'write c', 'place a', 'place c', 'always a', 'always b', 'always c', 'drew a', 'drew b', 'drew c', 'then a', 'then c']);
});

test('the same item: every field counts, their order does not', () => {
  const a = task('a', { date: '2026-12-29' });
  assert.ok(sameItem(a, { ...a })); assert.ok(sameItem(a, Object.fromEntries(Object.entries(a).reverse())));
  assert.ok(!sameItem(a, { ...a, title: 'other' })); assert.ok(!sameItem(a, { ...a, updated: 2 }));
  assert.ok(!sameItem(a, { ...a, extra: undefined })); assert.ok(!sameItem({ ...a, extra: undefined }, a));
});
test('an answer that brings nothing new keeps the list, a new one changes only its item', () => {
  const copy = () => state.tasks.map((t) => ({ ...t }));
  sync.receiveTasks([task('a'), task('b')], { fromCache: false });
  const before = state.tasks;
  sync.receiveTasks(copy(), { fromCache: false }); assert.equal(state.tasks, before);
  const next = copy(); next[1].title = 'new'; sync.receiveTasks(next, { fromCache: false });
  assert.notEqual(state.tasks, before); assert.equal(state.tasks[0], before[0]); assert.equal(state.tasks[1].title, 'new');
  sync.receiveTasks([copy()[1]], { fromCache: false }); assert.deepEqual(state.tasks.map((t) => t.id), ['b']); // removed on another device
  sync.receiveTasks([], { fromCache: false }); assert.equal(state.tasks.length, 0);
});
