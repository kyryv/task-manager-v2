// A random session on two pretended devices: changes of every kind, a bad connection, new starts and refusals.
import assert from 'node:assert/strict';
import { World, random } from './device.mjs';
import { startApp, shown } from './app.mjs';

export const LONG = 20000; // enough for the pauses, the sending and the answers
export const T = (o) => ({ title: 'Essay', created: 1, updated: 1, ...o });

// Each device changes its own fields, so nothing may be lost, whatever the connection does. Amounts add up.
// `wild`: both change the same fields, delete for good, and everything can happen at the worst moment. Then something may be
// lost, so there is nothing to check: only for comparing two versions of the app (they must do the same).
export async function session(seed, { app, wild = false } = {}) {
  const w = new World({ seed, app }), rnd = random(seed), one = (l) => l[Math.floor(rnd() * l.length)];
  const d = { pc: await startApp(w, 'pc'), phone: await startApp(w, 'phone') }, want = {}, sums = {}, skips = new Set(), said = [];
  const time = () => `${String(8 + Math.floor(rnd() * 12)).padStart(2, '0')}:${one(['00', '15', '30'])}`, text = () => 'text ' + Math.floor(rnd() * 1e6);
  d.pc.sync.apply({ tasks: ['a', 'b', 'c'].map((id) => T({ id, kind: 'count', goal: 999 })), events: ['e', 'f'].map((id) => ({ id, title: 'E', date: '2026-12-01', repeat: '1d', created: 1, updated: 1 })),
    goals: [{ id: 'h', type: 'habit', title: 'H', created: 1, updated: 1 }], reminders: [{ kind: 'task', target: 'a', before: 15, created: 1, updated: 1 }] });
  await w.run(LONG);
  if (wild) Object.values(d).forEach((y) => { y.client.slow = 1500; }); // the next change is made while the last one is on its way
  let broken = false;
  for (let i = 0; i < 60; i++) {
    const who = one(['pc', 'phone']), x = d[who], now = w.clock.now, get = (kind, id) => x.state[kind].find((y) => y.id === id);
    const first = () => (wild ? rnd() < 0.5 : who === 'pc'); // may this device change the fields of the PC?
    const edit = (kind, id, patch) => { const was = get(kind, id); if (!was) return; x.sync.apply({ [kind]: [{ ...was, ...patch, updated: now }] }); Object.entries(patch).forEach(([k, v]) => { want[`${kind}/${id}/${k}`] = v; }); };
    const id = one(['a', 'b', 'c']), ev = one(['e', 'f']);
    const acts = {
      field: () => edit('tasks', id, first() ? one([{ title: text() }, { q: 1 + Math.floor(rnd() * 4) }]) : one([{ desc: text() }, { cat: one(['work', 'uni']) }])),
      count: () => { const t = get('tasks', id); if (!t) return; const n = 1 + Math.floor(rnd() * 5); x.sync.apply({ tasks: [{ ...t, count: t.count + n, updated: now }] }); sums['tasks/' + id] = (sums['tasks/' + id] || 0) + n; },
      event: () => edit('events', ev, first() ? { title: text() } : { place: text() }),
      skip: () => { const e = get('events', ev); if (!e) return; const day = `2026-12-${String(2 + Math.floor(rnd() * 28)).padStart(2, '0')}`; x.sync.apply({ events: [{ ...e, skip: [...new Set([...(e.skip || []), day])].sort(), updated: now }] }); skips.add(ev + day); },
      goal: () => edit('goals', 'h', first() ? { title: text() } : { target: 1 + Math.floor(rnd() * 9) }),
      amount: () => { const k = 'h_2026-12-1' + Math.floor(rnd() * 3), n = 1 + Math.floor(rnd() * 5); x.sync.apply({ logs: { [k]: (x.state.logs[k] || 0) + n } }); sums[k] = (sums[k] || 0) + n; },
      time: () => { if (!first()) return; const v = rnd() < 0.3 ? null : { start: time(), minutes: 30 }; x.sync.apply({ times: { [id]: v } }); want['times/' + id] = v; },
      day: () => { if (first()) return; const v = rnd() < 0.3 ? null : { day: 29 + Math.floor(rnd() * 3), at: '2026-11-30' }; x.sync.apply({ monthDays: { [id]: v } }); want['monthDays/' + id] = v; },
      link: () => { const main = first() ? 'b' : 'c', v = rnd() < 0.3 ? null : { order: Math.floor(rnd() * 9) }; if (!x.state.links) return; x.sync.apply({ links: { [`a~${main}`]: v } }); want[`links/a~${main}`] = v; },
      detail: () => { const what = first() ? 'place' : 'link', v = rnd() < 0.3 ? null : { text: text() }; if (!x.state.details) return; x.sync.apply({ details: { [`${id}~${what}`]: v } }); want[`details/${id}~${what}`] = v; },
      remind: () => { if (!first()) edit('reminders', 't_a', { before: one([0, 15, 60]) }); },
      // Only with a connection on both devices: the folders are one record with one list, and a list that is sent after a time
      // without a connection replaces the folder changes of the other device (a known limit).
      folder: async () => { if (!wild && (broken || Object.values(d).some((y) => !y.client.online || y.sync.pendingSave()))) return; if (!wild) await w.run(2000); const list = x.state.folders.map((f) => ({ ...f })), f = list[first() ? 0 : 1]; f.name = text(); x.sync.setFolders(list); want['folders/' + f.id] = f.name; if (!wild) await w.run(2000); },
      setting: () => { const [k, v] = first() ? ['holidays', one(['on', 'off'])] : ['letterKeys', one(['on', 'off'])]; x.sync.setSetting(k, v); want['settings/' + k] = v; },
      add: () => { const t = T({ id: `new${i}`, title: text(), created: now, updated: now }); x.sync.apply({ tasks: [t], times: { [t.id]: { start: time(), minutes: 15 } } }); want[`tasks/${t.id}/title`] = t.title; },
      remove: () => { if (!wild || rnd() < 0.6) return; const what = one([['purge', ['a']], ['purge', ['b']], ['purgeEvents', ['e']], ['purgeGoals', ['h']]]); x.sync[what[0]](what[1]); },
      cable: () => { x.connect(!x.client.online); },
      restart: async () => { if (!wild && (broken || x.sync.pendingSave())) return; x.close(); d[who] = await startApp(w, who, { from: x, online: x.client.online }); },
      refuse: () => { if (!wild && !broken && Object.values(d).some((y) => y.client.waiting.some((j) => j.orphan))) return; broken = !broken; // orphans: saves from before a new start of the app, which nobody hears about
        if (broken) { const bad = one(['/tasks/a', '/tasktimes/', '/goallog/', '/taskdays/', '/meta/', '/events/e']); w.server.refuse = (ops) => (ops.some((o) => o.path.includes(bad)) ? 'invalid-argument' : ''); } else w.server.refuse = () => ''; },
    };
    const name = one(['field', 'field', 'field', 'count', 'event', 'skip', 'goal', 'amount', 'time', 'day', 'link', 'detail', 'remind', 'folder', 'setting', 'add', 'cable', 'cable', 'restart', 'refuse', ...(wild ? ['remove', 'field', 'time', 'time', 'day', 'amount', 'folder', 'setting', 'refuse', 'refuse'] : [])]);
    said.push(`${i} ${who} ${name}`);
    await acts[name]();
    await w.run(one(wild ? [0, 100, 300, 400, 700, 2000, 30000] : [0, 10, 100, 400, 2000, 30000]));
  }
  w.server.refuse = () => ''; Object.values(d).forEach((y) => { if (!y.client.online) y.connect(true); });
  await w.run(300000);
  return { w, ...d, want, sums, skips, said };
}
export function check(seed, { w, pc, phone, want, sums, skips, said }) {
  const at = `seed ${seed}\n${said.join('\n')}`;
  assert.deepEqual(shown(pc), shown(phone), at);
  assert.equal(pc.sync.unsaved() || phone.sync.unsaved(), false, at); assert.equal(pc.state.sync, 'All saved', at);
  const db = { tasks: w.server.all('tasks'), events: w.server.all('events'), goals: w.server.all('goals'), reminders: w.server.all('reminders') };
  for (const [key, v] of Object.entries(want)) {
    const [kind, id, field] = key.split('/');
    const now = kind === 'settings' ? w.server.all('meta').v2prefs[id] : kind === 'folders' ? w.server.all('meta').categories.items.find((f) => f.id === id).name
      : field ? db[kind][id] && db[kind][id][field] : pc.state[kind][id] || null;
    assert.deepEqual(now, v, `${key} · ${at}`);
  }
  Object.entries(sums).forEach(([k, n]) => assert.equal(k.startsWith('tasks/') ? db.tasks[k.slice(6)].count : w.server.all('goallog')[k].amount, n, `${k} · ${at}`));
  skips.forEach((s) => assert.ok(db.events[s[0]].skip.includes(s.slice(1)), `${s} · ${at}`));
}
