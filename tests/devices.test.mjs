// Saving from end to end: the real sync.js, store.js and merge.js on pretended devices with a pretended database (fake/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from './fake/device.mjs';
import { startApp, shown } from './fake/app.mjs';
import { session, check, T, LONG } from './fake/session.mjs';

const two = async (seed = 1) => { const w = new World({ seed }); return [w, await startApp(w, 'pc'), await startApp(w, 'phone')]; };
const same = (a, b, msg) => assert.deepEqual(shown(a), shown(b), msg);

/* ---------- each kind of data, there and back ---------- */
test('every kind of data reaches the database in its format, and the other device', async () => {
  const [w, pc, phone] = await two();
  pc.sync.apply({
    tasks: [T({ id: 'a', due: '2026-12-20' })], times: { a: { start: '17:00', minutes: 45 } }, monthDays: { a: { day: 31, at: '2026-11-30' } },
    events: [{ id: 'e', title: 'Concert', date: '2026-12-18', start: '19:00', end: '21:00', type: 'offline', place: 'Club', created: 1, updated: 1 }],
    goals: [{ id: 'h', type: 'habit', title: 'Read', target: 20, unit: 'minutes', per: 'day', created: 1, updated: 1 }], logs: { 'h_2026-12-15': 12.5 },
    reminders: [{ kind: 'task', target: 'a', before: 60, created: 1, updated: 1 }],
  });
  pc.sync.setFolders([...pc.state.folders, { id: 'f', name: 'Band', color: '#123456', icon: 'folder' }]);
  pc.sync.setSetting('holidays', 'off');
  await w.run(LONG);
  const db = w.server;
  assert.deepEqual(Object.keys(db.all('tasks').a).sort(), pc.model.TASK_FIELDS.slice().sort()); // version 1 reads these
  assert.deepEqual([db.all('tasks').a.title, db.all('events').e.place, db.all('goals').h.target], ['Essay', 'Club', 20]);
  const { updated: t1, ...time } = db.all('tasktimes').a, { updated: t2, ...day } = db.all('taskdays').a, { updated: t3, ...log } = db.all('goallog')['h_2026-12-15'];
  assert.deepEqual([time, day, log], [{ start: '17:00', minutes: 45 }, { day: 31, at: '2026-11-30' }, { goal: 'h', date: '2026-12-15', amount: 12.5 }]);
  assert.ok([t1, t2, t3].every((t) => t > 1e12));
  assert.equal(db.all('reminders').t_a.before, 60);
  assert.equal(db.all('meta').categories.items.at(-1).name, 'Band'); assert.equal(db.all('meta').v2prefs.holidays, 'off');
  same(pc, phone); assert.equal(phone.loadPrefs().holidays, 'off'); assert.equal(phone.state.folders.at(-1).name, 'Band');
  assert.equal(phone.state.logs['h_2026-12-15'], 12.5); assert.equal(pc.state.sync, 'All saved');
});
test('taken away again: the records for time, day of the month and amount', async () => {
  const [w, pc, phone] = await two();
  pc.sync.apply({ tasks: [T({ id: 'a' })], times: { a: { start: '17:00', minutes: 45 } }, monthDays: { a: { day: 31, at: '2026-11-30' } }, logs: { 'h_2026-12-15': 3 } });
  await w.run(LONG);
  phone.sync.apply({ times: { a: null }, monthDays: { a: null }, logs: { 'h_2026-12-15': 0 } });
  await w.run(LONG);
  assert.deepEqual([w.server.all('tasktimes'), w.server.all('taskdays'), pc.state.times, pc.state.monthDays, pc.state.logs], [{}, {}, {}, {}, {}]);
});
test('deleted for good: everything that belongs to the item goes too, on both devices', async () => {
  const [w, pc, phone] = await two();
  const rem = (kind, target) => ({ kind, target, before: 60, time: kind === 'habit' ? '09:00' : '', created: 1, updated: 1 });
  pc.sync.apply({
    tasks: [T({ id: 'a' }), T({ id: 'b' })], times: { a: { start: '17:00', minutes: 45 }, b: { start: '18:00', minutes: 45 } }, monthDays: { a: { day: 31, at: '2026-11-30' } },
    goals: [{ id: 'a', type: 'quest', created: 1, updated: 1 }, { id: 'h', type: 'habit', title: 'Read', created: 1, updated: 1 }], logs: { 'h_2026-12-15': 3, 'a_2026-12-15': 1 },
    events: [{ id: 'e', title: 'Concert', date: '2026-12-18', created: 1, updated: 1 }], reminders: [rem('task', 'a'), rem('event', 'e'), rem('habit', 'h'), rem('task', 'b')],
  });
  await w.run(LONG); same(pc, phone);
  pc.sync.purge(['a']); phone.sync.purgeEvents(['e']); await w.run(LONG); phone.sync.purgeGoals(['h']); await w.run(LONG);
  const ids = (name) => Object.keys(w.server.all(name));
  assert.deepEqual(['tasks', 'events', 'goals', 'reminders', 'tasktimes', 'taskdays', 'goallog'].map(ids), [['b'], [], [], ['t_b'], ['b'], [], []]);
  same(pc, phone); assert.deepEqual(Object.keys(pc.state.times), ['b']);
});

/* ---------- connection, refusal, new start ---------- */
test('changes without a connection wait, survive a new start of the app, and go out later', async () => {
  const [w, pc, phone] = await two();
  pc.sync.apply({ tasks: [T({ id: 'a' })] }); await w.run(LONG);
  phone.connect(false);
  phone.sync.apply({ tasks: [{ ...phone.state.tasks[0], desc: 'from the phone', updated: w.clock.now }], times: { a: { start: '08:00', minutes: 30 } }, logs: { 'h_2026-12-15': 2 } });
  await w.run(LONG); assert.equal(pc.state.tasks[0].desc, '');
  pc.sync.apply({ tasks: [{ ...pc.state.tasks[0], title: 'From the PC', updated: w.clock.now }], logs: { 'h_2026-12-15': 5 } }); await w.run(LONG);
  phone.close();
  const again = await startApp(w, 'phone', { from: phone, online: false });
  assert.equal(again.state.tasks[0].desc, 'from the phone'); assert.match(again.state.sync, /Offline/);
  again.connect(true); await w.run(LONG);
  same(pc, again);
  assert.deepEqual([pc.state.tasks[0].title, pc.state.tasks[0].desc, pc.state.times.a.start, pc.state.logs['h_2026-12-15']], ['From the PC', 'from the phone', '08:00', 7]);
});
test('a refusal of any kind of data: it stays on the screen, is named, and arrives when it is allowed again', async () => {
  const [w, pc, phone] = await two();
  pc.sync.apply({ tasks: [T({ id: 'a' }), T({ id: 'b', title: 'Other' })] }); await w.run(LONG);
  for (const [name, job, where] of [['times', { times: { a: { start: '17:00', minutes: 45 } } }, 'tasktimes'], ['monthDays', { monthDays: { a: { day: 31, at: '2026-11-30' } } }, 'taskdays'],
    ['logs', { logs: { 'a_2026-12-15': 4 } }, 'goallog'], ['reminders', { reminders: [{ kind: 'task', target: 'a', before: 15, created: 1, updated: 1 }] }, 'reminders']]) {
    w.server.refuse = (ops) => (ops.some((o) => o.path.includes(`/${where}/`)) ? 'invalid-argument' : '');
    pc.sync.apply({ ...job, tasks: [{ ...pc.state.tasks.find((t) => t.id === 'b'), title: 'With ' + name, updated: w.clock.now }] });
    await w.run(LONG);
    assert.equal(phone.state.tasks.find((t) => t.id === 'b').title, 'With ' + name, name); // not held up
    assert.deepEqual(Object.keys(w.server.all(where)), [], name);
    assert.ok(Object.keys(pc.state[name]).length, name); assert.match(pc.state.sync, /Not saved/); assert.deepEqual(pc.state.refusedOf, ['“Essay”']);
    w.server.refuse = () => ''; await w.run(130000);
    assert.equal(Object.keys(w.server.all(where)).length, 1, name); assert.equal(pc.state.refused, ''); same(pc, phone);
  }
});
test('a list that cannot be read stays on the screen and comes back by itself', async () => {
  const [w, pc, phone] = await two();
  pc.sync.apply({ tasks: [T({ id: 'a' })], times: { a: { start: '17:00', minutes: 45 } }, logs: { 'h_2026-12-15': 4 } }); await w.run(LONG);
  phone.client.break(['tasktimes', 'goallog']); await w.run(LONG);
  assert.deepEqual([phone.state.times.a.start, phone.state.logs['h_2026-12-15'], phone.state.lost.slice().sort()], ['17:00', 4, ['goallog', 'times']]);
  pc.sync.apply({ times: { a: { start: '18:00', minutes: 45 } } }); await w.run(1000);
  phone.client.break([]); await w.run(130000);
  assert.deepEqual([phone.state.times.a.start, phone.state.lost], ['18:00', []]);
});
test('the same field on two devices without a connection: the newer one counts, and the app tells it', async () => {
  const [w, pc, phone] = await two();
  pc.sync.apply({ tasks: [T({ id: 'a' })] }); await w.run(LONG);
  pc.connect(false); phone.connect(false);
  const edit = (d, title, time) => d.sync.apply({ tasks: [{ ...d.state.tasks[0], title, updated: w.clock.now }], times: { a: { start: time, minutes: 30 } } });
  edit(pc, 'PC', '08:00'); await w.run(60000); edit(phone, 'Phone', '09:00'); await w.run(60000);
  pc.connect(true); await w.run(LONG); phone.connect(true); await w.run(LONG);
  same(pc, phone);
  const told = [...pc.clashes, ...phone.clashes].flatMap((x) => x.fields.map((f) => f.field));
  assert.deepEqual(told.sort(), ['t', 'title']);
});

const MAPS = [['times', 'tasktimes', { start: '08:00', minutes: 30 }, { start: '09:00', minutes: 30 }], ['monthDays', 'taskdays', { day: 30, at: '2026-11-30' }, { day: 31, at: '2026-11-30' }], ['logs', 'goallog', 3, 5]];
for (const [kind, where, one, next] of MAPS) {
  const id = kind === 'logs' ? 'h_2026-12-15' : 'a', value = (w) => { const d = w.server.all(where)[id]; if (!d) return null; const { updated, goal, date, ...v } = d; return kind === 'logs' ? v.amount : v; };
  test(`${kind}: changed again while the save before is on its way and then refused: the new value stays`, async () => {
    const [w, pc, phone] = await two(); pc.client.slow = 1;
    pc.sync.apply({ tasks: [T({ id: 'a' })] }); await w.run(LONG);
    w.server.refuse = (ops) => (ops.some((o) => o.path.includes(`/${where}/`)) ? 'invalid-argument' : '');
    pc.sync.apply({ [kind]: { [id]: one } }); await w.run(252); // sent, and no answer yet
    pc.sync.apply({ [kind]: { [id]: next } }); await w.run(100); // the refusal is here, the new value waits
    assert.deepEqual(pc.state[kind][id], next); assert.equal(value(w), null);
    w.server.refuse = () => ''; await w.run(130000);
    assert.deepEqual([value(w), pc.state[kind][id], phone.state[kind][id]], [next, next, next]);
  });
  test(`${kind}: deleted for good, and the database refuses it: it stays away here, and goes later`, async () => {
    const [w, pc, phone] = await two();
    pc.sync.apply({ tasks: [T({ id: 'a' })], goals: [{ id: 'h', type: 'habit', title: 'H', created: 1, updated: 1 }], [kind]: { [id]: one } }); await w.run(LONG);
    w.server.refuse = (ops) => (ops.some((o) => o.path.includes(`/${where}/`)) ? 'invalid-argument' : '');
    if (kind === 'logs') pc.sync.purgeGoals(['h']); else pc.sync.purge(['a']);
    await w.run(3000);
    assert.deepEqual([pc.state[kind], value(w)], [{}, one]);
    w.server.refuse = () => ''; await w.run(130000);
    assert.deepEqual([value(w), phone.state[kind]], [null, {}]);
  });
}
test('deleted for good and brought back at once: all of it is in the database', async () => {
  const [w, pc, phone] = await two();
  const all = { tasks: [T({ id: 'a' })], times: { a: { start: '08:00', minutes: 30 } }, monthDays: { a: { day: 31, at: '2026-11-30' } }, logs: { 'a_2026-12-15': 4 }, events: [{ id: 'e', title: 'E', date: '2026-12-18', created: 1, updated: 1 }],
    goals: [{ id: 'a', type: 'quest', created: 1, updated: 1 }], reminders: [{ kind: 'task', target: 'a', before: 15, created: 1, updated: 1 }] };
  pc.sync.apply(all); await w.run(LONG); const before = shown(pc);
  pc.sync.purge(['a']); pc.sync.purgeEvents(['e']); pc.sync.apply(all); await w.run(LONG);
  assert.deepEqual(shown(pc), before); same(pc, phone);
  assert.deepEqual(['tasks', 'events', 'goals', 'reminders', 'tasktimes', 'taskdays', 'goallog'].map((c) => Object.keys(w.server.all(c)).length), [1, 1, 1, 1, 1, 1, 1]);
  assert.equal(w.server.all('goallog')['a_2026-12-15'].amount, 4);
});
// A known fault (SAVE-15): the first of two waiting saves is refused because of something else in it, and the second is stored.
// Then the app sends the first title again, over the second one.
test('a title that was changed twice without a connection keeps the newer text, even if the first save is refused', { todo: 'SAVE-15' }, async () => {
  const [w, pc] = await two();
  const title = (t) => ({ tasks: [{ ...pc.state.tasks[0], title: t, updated: w.clock.now }] });
  pc.sync.apply({ tasks: [T({ id: 'a' })] }); await w.run(LONG);
  pc.connect(false); w.server.refuse = (ops) => (ops.some((o) => o.path.includes('/goallog/')) ? 'invalid-argument' : '');
  pc.sync.apply({ ...title('First'), logs: { 'h_2026-12-15': 4 } }); await w.run(LONG);
  pc.sync.apply(title('Second')); await w.run(LONG);
  pc.connect(true); await w.run(LONG);
  assert.equal(w.server.all('tasks').a.title, 'Second');
});

// A known fault (SAVE-16): the database keeps added days in the order of arrival, the app sorts them, and takes the difference
// for an old format (merge.js, oddKeys). Then the next day goes out as a whole list, over the days of the other device.
test('days that are skipped on two devices without a connection are all kept, in whatever order they came', { todo: 'SAVE-16' }, async () => {
  const [w, pc, phone] = await two();
  const skip = (d, day) => d.sync.apply({ events: [{ ...d.state.events[0], skip: [...(d.state.events[0].skip || []), day].sort(), updated: w.clock.now }] });
  pc.sync.apply({ events: [{ id: 'e', title: 'E', date: '2026-12-01', repeat: '1d', created: 1, updated: 1 }] }); await w.run(LONG);
  skip(pc, '2026-12-21'); await w.run(LONG); skip(pc, '2026-12-15'); await w.run(LONG);
  pc.connect(false); phone.connect(false);
  skip(pc, '2026-12-16'); skip(phone, '2026-12-18'); await w.run(LONG);
  phone.connect(true); await w.run(LONG); pc.connect(true); await w.run(LONG);
  assert.deepEqual(w.server.all('events').e.skip.sort(), ['2026-12-15', '2026-12-16', '2026-12-18', '2026-12-21']);
});

/* ---------- sign-in and export ---------- */
test('an account without access stays outside; without a connection the last answer counts', async () => {
  const w = new World();
  w.server.docs.delete('allowed/me@example.com');
  const out = await startApp(w, 'pc'); assert.equal(out.user, null); assert.match(out.gate('gateMsg').textContent, /no access/);
  w.server.docs.set('allowed/me@example.com', {});
  const first = await startApp(w, 'new', { online: false }); assert.equal(first.user, null); assert.match(first.gate('gateMsg').textContent, /No connection/);
  const ok = await startApp(w, 'phone'); assert.equal(ok.user.uid, 'u'); ok.close();
  assert.equal((await startApp(w, 'phone', { from: ok, online: false })).user.uid, 'u');
});
test('the export has every list, and names the one that cannot be read', async () => {
  const [w, pc] = await two();
  pc.sync.apply({ tasks: [T({ id: 'a' })], times: { a: { start: '17:00', minutes: 45 } }, monthDays: { a: { day: 31, at: '2026-11-30' } }, logs: { 'h_2026-12-15': 4 } }); await w.run(LONG);
  const { data, missing } = await pc.backend.readAll();
  assert.deepEqual(missing, []);
  assert.deepEqual([data.tasks[0].id, data.times, data.monthDays], ['a', [{ id: 'a', start: '17:00', minutes: 45 }], [{ id: 'a', day: 31, at: '2026-11-30' }]]);
  assert.deepEqual([data.goallog[0].id, data.goallog[0].goal, data.goallog[0].amount], ['h_2026-12-15', 'h', 4]);
  pc.client.break(['taskdays']); assert.deepEqual((await pc.backend.readAll()).missing, ['monthDays']);
});

/* ---------- two devices, anything, in any order (fake/session.mjs) ---------- */
test('60 random changes on two devices, with a bad connection, new starts and refusals: nothing is lost', async () => {
  for (let seed = 1; seed <= 25; seed++) check(seed, await session(seed));
});
