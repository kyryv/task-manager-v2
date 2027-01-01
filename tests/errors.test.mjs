// Saving after errors: jobs.js (what travels together), watch.js (listening again), and sync.js when the database refuses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store = new Map(), on = {};
let journalReads = 0, journalWrites = 0;
globalThis.localStorage = { getItem: (k) => { if (k === 'tm2.journal') journalReads++; return store.has(k) ? store.get(k) : null; }, setItem: (k, v) => { if (k === 'tm2.journal') journalWrites++; store.set(k, String(v)); }, removeItem: (k) => store.delete(k) };
globalThis.addEventListener = (type, f) => { (on[type] ||= []).push(f); };
globalThis.requestAnimationFrame = (f) => setTimeout(f, 0);
globalThis.document = { documentElement: { dataset: {} }, getElementById: () => null, querySelector: () => null, addEventListener: () => {} };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
const V = '?v=' + /VERSION = '([\d.]+)'/.exec(readFileSync(new URL('../docs/sw.js', import.meta.url), 'utf8'))[1]; // the same modules as sync.js uses
const load = (name) => import(`../docs/js/${name}.js${V}`);
const { state } = await load('state');
const { norm, syncText } = await load('model');
const sync = await load('sync');
const { parts, keysOf, mayBeOne, pauseAfter } = await load('jobs');
const { watch } = await load('watch');
const { lostText } = await load('backup');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const no = (code) => Promise.reject(Object.assign(new Error(code), { code }));
const task = (id, o) => norm({ id, title: 'T ' + id, created: 1, updated: 1, ...o });
const item = (id, o) => ({ kind: 'tasks', id, whole: true, ...o });
const ids = (jobs) => jobs.map((j) => j.items.map((x) => x.id).join('+'));

/* ---------- jobs.js ---------- */
const of = (job, kind) => job.values.filter((x) => x.kind === kind);
test('what belongs to one item travels together', () => {
  const job = { items: [item('a'), item('b'), item('t_a', { kind: 'reminders' })], values: [{ kind: 'times', id: 'a' }, { kind: 'logs', id: 'b_2026-12-29' }, { kind: 'monthDays', id: 'a' }], settings: { holidays: 'off' } };
  assert.deepEqual(keysOf(job), ['a', 'b', '*settings']);
  const [one, two] = parts(job, (k) => (k === 'a' ? 1 : 0));
  assert.deepEqual([one.items.length, of(one, 'logs').length, of(one, 'times').length, one.settings], [1, 1, 0, { holidays: 'off' }]);
  assert.deepEqual([two.items.map((x) => x.id), of(two, 'times').length, of(two, 'monthDays').length, two.settings], [['a', 't_a'], 1, 1, null]);
});
test('a large job is cut, nothing is lost and nothing is sent twice', () => {
  const job = { items: Array.from({ length: 1000 }, (_, i) => item('i' + i)), values: Array.from({ length: 600 }, (_, i) => ({ kind: 'logs', id: `h_${i}` })) };
  const all = parts(job);
  all.forEach((j) => assert.ok(j.items.length + 2 * j.values.length <= 450));
  assert.equal(new Set(all.flatMap((j) => j.items.map((x) => x.id))).size, 1000);
  assert.equal(all.reduce((n, j) => n + j.items.length, 0), 1000);
  assert.deepEqual([all.reduce((n, j) => n + j.values.length, 0), new Set(all.flatMap((j) => j.values.map((x) => x.id))).size], [600, 600]);
});
test('an empty job is no job', () => assert.deepEqual(parts({ items: [], settings: {} }), []));
test('no permission or a full database concerns all items; the pauses grow and end at 2 minutes', () => {
  assert.deepEqual(['permission-denied', 'resource-exhausted', 'invalid-argument', 'unknown'].map(mayBeOne), [false, false, true, true]);
  assert.deepEqual([1, 2, 3, 4, 50].map(pauseAfter), [5000, 15000, 60000, 120000, 120000]);
});

/* ---------- watch.js ---------- */
function listening() {
  const told = [], pauses = [], w = { starts: 0 };
  const at = watch((ok, failed) => { w.starts++; w.ok = ok; w.failed = failed; return () => {}; }, (is) => told.push(is), { later: (f, s) => { pauses.push(s); w.next = f; return 1; }, cancel: () => { w.next = null; } });
  return { w, told, pauses, at };
}
test('one error: listen again, without a message', () => {
  const { w, told, pauses } = listening();
  w.failed(); w.next(); w.ok();
  assert.deepEqual([w.starts, told, pauses], [2, [], [2]]);
});
test('more errors: one message, longer pauses, and "it is back" at the end', () => {
  const { w, told, pauses } = listening();
  for (let i = 0; i < 7; i++) { w.failed(); w.next(); }
  assert.deepEqual([told, pauses], [[true], [2, 10, 30, 60, 120, 120, 120]]);
  w.ok(); assert.deepEqual(told, [true, false]);
  w.failed(); assert.equal(pauses.at(-1), 2);
});
test('the connection is back: do not wait for the pause. An old listener has nothing to say', () => {
  const { w, told, at } = listening();
  const old = w.failed;
  at.now(); assert.equal(w.starts, 1, 'nothing is wrong: nothing to do');
  w.failed(); at.now(); assert.equal(w.starts, 2);
  old(); old(); assert.deepEqual(told, []);
  at.stop(); w.failed(); assert.equal(w.starts, 2);
});
test('the line and the status name what is missing', () => {
  assert.match(lostText(['goals', 'events']), /^Events and goals could not be loaded/);
  assert.match(lostText(['tasks', 'events']), /^Your data could not be loaded/);
  assert.equal(lostText([]) || lostText(['settings', 'notes']), '');
  assert.equal(syncText({ lost: true }), 'Not everything is loaded');
  assert.equal(syncText({ lost: true, online: false }), 'Offline');
  assert.equal(syncText({ lost: true, refused: 'x' }), 'Not saved yet — retrying');
});

/* ---------- sync.js ---------- */
const jobs = [], server = {};
let answer = () => Promise.resolve();
sync.useBackend({ write: (j) => { jobs.push(j); return answer(j); }, readAll: async () => ({ data: {}, missing: [] }), dropNotes: async () => {} });
const start = async (list) => { answer = () => Promise.resolve(); sync.receiveTasks(list, {}); await wait(300); jobs.length = 0; };

test('one bad item among 16: the others are saved, the bad one stays and is not given up', async () => {
  const list = Array.from({ length: 16 }, (_, i) => task('n' + i));
  await start(list);
  const saved = new Set();
  answer = (j) => { if (j.items.some((x) => x.id === 'n5')) return no('invalid-argument'); j.items.forEach((x) => saved.add(x.id)); return Promise.resolve(); };
  sync.apply({ tasks: list.map((t) => ({ ...t, desc: 'new', updated: 2 })) });
  await wait(400);
  assert.equal(saved.size, 15);
  assert.ok(jobs.length <= 12, `${jobs.length} tries`);
  assert.equal(state.tasks.find((t) => t.id === 'n5').desc, 'new');
  assert.equal(state.refused, 'invalid-argument');
  assert.deepEqual(state.refusedOf, ['“T n5”'], 'the line can say which one');
  assert.equal(sync.unsaved(), true);
  jobs.length = 0;
  sync.apply({ tasks: [{ ...list[3], desc: 'newer', updated: 3 }] }); // it does not travel with the bad one
  await wait(300);
  assert.deepEqual(ids(jobs).sort(), ['n3', 'n5']);
  assert.equal(state.refused, 'invalid-argument', 'the success of n3 does not hide the refusal of n5');
  answer = () => Promise.resolve();
  sync.apply({ tasks: [{ ...list[5], desc: 'good', updated: 4 }] });
  await wait(300);
  assert.deepEqual([state.refused, state.refusedOf, sync.unsaved()], ['', [], false]);
});
test('a single refused change is named at once, also a deleted item and the settings', async () => {
  await start([task('s1', { title: 'A very long title of a task that does not fit in one line' }), task('s2')]);
  answer = () => no('unknown');
  sync.apply({ tasks: [task('s1', { ...state.tasks[0], desc: 'x', updated: 5 })] }); await wait(300);
  assert.equal(state.refusedOf.length, 1); assert.match(state.refusedOf[0], /^“A very long .*…”$/);
  sync.purge([state.tasks.find((t) => t.id === 's2')]); sync.setSetting('holidays', 'off'); await wait(600);
  assert.ok(state.refusedOf.includes('a deleted item') && state.refusedOf.includes('your settings'), state.refusedOf.join());
  answer = () => Promise.resolve(); on.online.forEach((f) => f()); await wait(400);
  assert.deepEqual([state.refusedOf, sync.unsaved()], [[], false]);
});
test('no permission: the job is not cut, and it goes when the connection comes back', async () => {
  const list = Array.from({ length: 8 }, (_, i) => task('p' + i));
  await start(list);
  answer = () => no('permission-denied');
  sync.apply({ tasks: list.map((t) => ({ ...t, desc: 'new', updated: 2 })) });
  await wait(400);
  assert.equal(jobs.length, 1);
  assert.deepEqual(state.refusedOf, []); // it is not about one item
  answer = () => Promise.resolve();
  on.online.forEach((f) => f());
  await wait(400);
  assert.deepEqual([jobs.length, jobs[1].items.length, sync.unsaved()], [2, 8, false]);
});
test('a large save, one part fails: amounts of the other parts do not count twice', async () => {
  await start([]);
  sync.receiveValues('logs', {});
  const amount = {}; let first = true;
  answer = (j) => { if (j.values.length && first) { first = false; return no('permission-denied'); } j.values.forEach((l) => { amount[l.id] = (amount[l.id] || 0) + l.add; }); return Promise.resolve(); };
  const logs = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`h${i}_2026-12-28`, 10]));
  sync.apply({ logs });
  await wait(300);
  assert.ok(jobs.length > 1);
  on.online.forEach((f) => f());
  await wait(400);
  assert.equal(Object.keys(amount).length, 500);
  assert.ok(Object.values(amount).every((n) => n === 10));
});
test('changes without a break are saved at least once a second', async () => {
  await start([task('q')]);
  for (let i = 0; i < 16; i++) { sync.apply({ tasks: [task('q', { title: 'n' + i, updated: 10 + i })] }); await wait(150); }
  const during = jobs.length;
  assert.ok(during >= 2 && during <= 4, `${during} saves in 2.4 s`);
});
test('200 changes without a connection: the journal is read and written a few times, not 200', async () => {
  state.user = { uid: 'u' };
  const list = Array.from({ length: 200 }, (_, i) => task('o' + i));
  sync.receiveTasks(list, { fromCache: true });
  await wait(300); jobs.length = journalReads = journalWrites = 0;
  sync.apply({ tasks: list.map((t) => ({ ...t, desc: 'offline', updated: 5 })) });
  await wait(400);
  assert.equal(JSON.parse(jobs[0].note.items).length, 200, 'the note for the other devices names all of them');
  assert.equal(Object.keys(JSON.parse(store.get('tm2.journal')).knew).length, 200);
  assert.ok(journalReads <= 4 && journalWrites <= 4, `${journalReads} reads, ${journalWrites} writes`);
});
