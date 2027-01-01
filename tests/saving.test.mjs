// Saving: sync.js with a fake database, leaving.js (the app is hidden or closed) and backup.js (the export).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.addEventListener = () => {};
globalThis.requestAnimationFrame = (f) => setTimeout(f, 0);
globalThis.document = { documentElement: { dataset: {} }, getElementById: () => null, querySelector: () => null, addEventListener: () => {} };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
const V = '?v=' + /VERSION = '([\d.]+)'/.exec(readFileSync(new URL('../docs/sw.js', import.meta.url), 'utf8'))[1]; // the same modules as sync.js uses
const load = (name) => import(`../docs/js/${name}.js${V}`);
const { state, loadPrefs, savePrefs } = await load('state');
const { norm } = await load('model');
const sync = await load('sync');
const { initLeaving } = await load('leaving');
const { collect, namesOf, fileOf, PARTS } = await load('backup');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const jobs = [];
let answer = () => Promise.resolve();
sync.useBackend({ write: (j) => { jobs.push(j); return answer(j); }, readAll: async () => ({ data: {}, missing: [] }), dropNotes: async () => {} });
const task = (o) => norm({ id: 'a', title: 'Essay', created: 1, updated: 1, ...o });
const quiet = async () => { await wait(300); jobs.length = 0; };
const settingsSent = () => jobs.map((j) => j.settings).filter(Boolean);

/* ---------- when the reminders started (one date for the account) ---------- */
test('no answer from the database yet: nothing is written, however long it takes', async () => {
  sync.receiveSettings(null, false);
  await wait(300);
  assert.deepEqual(settingsSent(), []);
  assert.equal(loadPrefs().remindersSince, undefined);
});
test('settings of the account without a date, only from the memory of this device: nothing is written', async () => {
  sync.receiveSettings({ holidays: 'off' }, false);
  await wait(300);
  assert.deepEqual(settingsSent(), []);
  assert.equal(loadPrefs().holidays, 'off');
});
test('the date of the account arrives late: it is used, and nothing is written', async () => {
  sync.receiveSettings({ remindersSince: '1000' }, true);
  await wait(300);
  assert.equal(loadPrefs().remindersSince, '1000');
  assert.deepEqual(settingsSent(), []);
});
test('the database says that a new account has no date: it is written once', async () => {
  store.clear();
  sync.receiveSettings(null, true);
  sync.receiveSettings(null, true);
  await wait(300);
  assert.deepEqual(settingsSent(), [{ remindersSince: String(sync.openedAt) }]);
});

/* ---------- sending ---------- */
test('changes in a row are sent together after the pause', async () => {
  sync.receiveTasks([task()], {});
  await quiet();
  sync.apply({ tasks: [task({ title: 'One', updated: 2 })] });
  sync.apply({ tasks: [task({ title: 'Two', updated: 3 })] });
  assert.equal(jobs.length, 0);
  assert.equal(sync.unsaved(), true);
  await wait(300);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].items[0].patch.set.title, 'Two');
  assert.equal(sync.unsaved(), false);
});
test('a refused change stays, counts as unsaved and is sent again', async () => {
  await quiet();
  answer = () => Promise.reject(Object.assign(new Error('no'), { code: 'permission-denied' }));
  sync.apply({ tasks: [task({ title: 'Three', updated: 4 })] });
  await wait(300);
  assert.equal(sync.unsaved(), true);
  assert.equal(state.tasks[0].title, 'Three');
  answer = () => Promise.resolve();
  sync.apply({ tasks: [task({ title: 'Three', desc: 'more', updated: 5 })] });
  await wait(300);
  assert.deepEqual([jobs.at(-1).items[0].patch.set.title, jobs.at(-1).items[0].patch.set.desc], ['Three', 'more']);
  assert.equal(sync.unsaved(), false);
});
test('saveNow sends what waits at once, and for a moment also what comes, without a timer', async () => {
  await quiet();
  sync.apply({ tasks: [task({ title: 'Four', updated: 6 })] });
  sync.saveNow();
  assert.equal(jobs.length, 1);
  sync.apply({ tasks: [task({ title: 'Five', updated: 7 })] });
  await Promise.resolve();
  assert.equal(jobs.length, 2);
  assert.equal(jobs[1].items[0].patch.set.title, 'Five');
  await wait(300);
  assert.equal(jobs.length, 2, 'not sent twice');
});

/* ---------- the app is hidden or closed ---------- */
function page({ typing = false, unsaved = false, saves = true } = {}) {
  const on = {}, log = [], at = { addEventListener: (type, f) => { on[type] = f; } }, doc = { ...at, hidden: false };
  initLeaving({ editors: [{ typing: () => typing, saveTyping: () => log.push('text') }, { typing: () => false, saveTyping: () => log.push('other editor') }],
    saves: () => saves, unsaved: () => unsaved, saveNow: () => log.push('now'), win: at, doc });
  const close = () => { const e = { asked: false, preventDefault() { this.asked = true; } }; on.beforeunload(e); return e.asked; };
  return { on, log, doc, close };
}
test('hidden: typed text is saved at once. Shown again: nothing', () => {
  const p = page({ typing: true });
  p.on.visibilitychange(); assert.deepEqual(p.log, []);
  p.doc.hidden = true; p.on.visibilitychange(); assert.deepEqual(p.log, ['now', 'text']);
});
test('closing asks when text or a change is not saved, and saves it too', () => {
  const p = page({ typing: true });
  assert.equal(p.close(), true); assert.deepEqual(p.log, ['now', 'text']);
  assert.equal(page({ unsaved: true }).close(), true);
  assert.equal(page().close(), false);
});
test('the demo has no database: no question', () => {
  const p = page({ typing: true, unsaved: true, saves: false });
  assert.equal(p.close(), false); assert.deepEqual(p.log, []);
});

/* ---------- the export ---------- */
const readers = (bad = []) => Object.fromEntries(PARTS.map((p) => [p, async () => { if (bad.includes(p)) throw new Error('no'); return [{ from: p }]; }]));
test('an export knows which lists could not be read', async () => {
  assert.deepEqual((await collect(readers())).missing, []);
  const { data, missing } = await collect(readers(['times', 'events']));
  assert.deepEqual(missing, ['events', 'times']);
  assert.deepEqual(data.goals, [{ from: 'goals' }]);
  assert.equal('events' in data, false);
});
test('the names of the missing lists as a sentence', () => {
  assert.equal(namesOf(['events']), 'events');
  assert.equal(namesOf(['events', 'reminders']), 'events and reminders');
  assert.equal(namesOf(['events', 'goals']), 'events and goals');
  assert.equal(namesOf(['categories', 'events', 'times']), 'folders, events, and times of tasks');
});
test('settings in a file: only the choices of the Settings window, and only values that exist', () => {
  assert.deepEqual(fileOf({}, new Date(0), { holidays: 'off', deadlineReminder: '0', remindersSince: '5', checkin: '2026-12-28', 'backupAsked.u': true, folderDisplay: 'x' }).settings, { holidays: 'off', deadlineReminder: '0' });
  assert.deepEqual(fileOf({}, new Date(0)).settings, {});
});
test('settings from a file add what was never chosen, and change nothing', async () => {
  savePrefs({ holidays: 'off', letterKeys: undefined, folderDisplay: undefined, deadlineReminder: undefined });
  assert.equal(sync.importSettings({ holidays: 'on', letterKeys: 'off', folderDisplay: 7, theme: 'dark' }), 1);
  assert.deepEqual([loadPrefs().holidays, loadPrefs().letterKeys, loadPrefs().folderDisplay], ['off', 'off', undefined]);
  for (const bad of [undefined, null, 'x', [], 5]) assert.equal(sync.importSettings(bad), 0);
});
test('the file has the format of version 1, with every list', () => {
  const f = fileOf({ tasks: [1] }, new Date(0));
  assert.deepEqual(Object.keys(f), ['app', 'version', 'exported', 'categories', 'tasks', 'events', 'goals', 'goallog', 'reminders', 'times', 'monthDays', 'stepLinks', 'taskDetails', 'settings']);
  assert.deepEqual([f.app, f.version, f.tasks, f.events], ['task-manager', 2, [1], []]);
});
test('every kind of data (kinds.js) has a place in the backup file and in the store', async () => {
  const { LISTS, MAPS, VALUES } = await load('kinds');
  assert.deepEqual([...PARTS].sort(), ['categories', ...LISTS, ...MAPS.map((k) => VALUES[k].part)].sort());
  LISTS.forEach((k) => assert.ok(Array.isArray(state[k]), k)); MAPS.forEach((k) => assert.equal(typeof state[k], 'object', k));
});
