import { test } from 'node:test';
import assert from 'node:assert/strict';
import { norm, normEvent, isRoot, isActive, addDays, daysBetween, nextDayOf, occursOn, stepsOf } from '../docs/js/model.js';
import { ask, askKind, askOf, asksFor, attach, comesBack, completeNeed, dayFor, doneFor, follow, gone, leadOf, leadText, missedNeed, needFor, needKey, needState, repeatFor, split, waitsFor, wentWith, withNeed } from '../docs/js/needs.js';
import { parseNeed } from '../docs/js/parse.js';
import { planChange } from '../docs/js/series.js';
import { loud, remember } from '../docs/js/merge.js';

const TODAY = '2026-12-28'; // a Monday
const NOW = 1000;
const event = (o) => normEvent({ id: 'e', title: 'Conference', type: 'offline', date: '2027-02-15', cat: 'work', created: 1, updated: 1, ...o });
const task = (o) => norm({ id: 'a', title: 'Register', created: 1, updated: 1, ...o });
const need = (e, o, lead = null, day = '') => { const r = attach(e, task(o), { lead, day, today: TODAY }); return [withNeed(e, r.task.id, r.value), r.task]; };
const put = (tasks, changed) => { const m = new Map(tasks.map((t) => [t.id, t])); changed.forEach((t) => m.set(t.id, t)); return [...m.values()]; };

test('"3 weeks before" is read, and the rest of the text stays', () => {
  const p = (s) => parseNeed(s, '2027-02-15', { today: TODAY });
  assert.deepEqual([p('Register 3 weeks before').title, p('Register 3 weeks before').due, p('Register 3 weeks before').lead], ['Register', '2027-01-25', 21]);
  assert.equal(p('Buy a gift a week before').due, '2027-02-08');
  assert.equal(p('Pack the day before').due, '2027-02-14');
  assert.equal(p('Book a hotel at least two months in advance').due, '2026-12-15');
  assert.deepEqual([p('Register due 25 jan').due, p('Register due 25 jan').lead], ['2027-01-25', null]);
  assert.deepEqual([p('Bring a gift').title, p('Bring a gift').due, p('Bring a gift').date], ['Bring a gift', '', '']);
  assert.equal(p('Read the chapter before').title, 'Read the chapter before');
  assert.equal(p('3 weeks before').lead, null);
});
test('the words for the distance', () => {
  assert.deepEqual([null, 0, 1, 2, 7, 21, 10].map(leadText), ['', 'on the day', '1 day before', '2 days before', '1 week before', '3 weeks before', '10 days before']);
});
test('an event is not ready, late, and ready', () => {
  const [e, t] = need(event(), { due: '2027-01-25' }, 21), on = (tasks, today = TODAY) => needState(e, e.date, tasks, today);
  assert.equal(needState(e, e.date, [], TODAY), null);
  assert.deepEqual(on([t]), { state: 'wait', open: 1, all: 1 });
  assert.equal(on([t], '2027-01-26').state, 'late');
  assert.equal(on([{ ...t, status: 'done' }]).state, 'ready');
  assert.equal(on([{ ...t, status: 'deleted' }]), null);
  assert.equal(on([t], '2027-02-16'), null); // over
});
test('a requirement is not on its own in the folder while its event is still to come', () => {
  const [e, t] = need(event(), {});
  assert.equal(isRoot(t, [t], [e], TODAY), false);
  assert.equal(isRoot(t, [t], [e], '2027-02-16'), true);
  assert.equal(isRoot(t, [t], [{ ...e, status: 'deleted' }], TODAY), true);
  assert.equal(isRoot(t, [t], [], TODAY), true);
});
test('"3 weeks before" moves with the event; a fixed date stays', () => {
  let [e, a] = need(event(), { due: '2027-01-25' }, 21), b; [e, b] = need(e, { id: 'b', due: '2027-01-20' });
  const n = normEvent({ ...e, date: '2027-02-22', cat: 'uni' }), r = follow(e, n, [a, b], { today: TODAY, now: NOW });
  const by = Object.fromEntries(r.tasks.map((t) => [t.id, t]));
  assert.deepEqual([by.a.due, by.a.cat, by.b.due, by.b.cat], ['2027-02-01', 'uni', '2027-01-20', 'uni']);
  assert.equal(leadOf(r.event, by.a, TODAY), 21);
});
test('a date changed by hand is a fixed one', () => {
  const [e, t] = need(event(), { due: '2027-01-25' }, 21);
  assert.equal(leadOf(e, { ...t, due: '2027-01-20' }, TODAY), null);
});
test('a repeating event: done for one date, open again for the next one', () => {
  const [e, t] = need(event({ date: '2026-12-31', repeat: '1w' }), { due: '2026-12-29' }, 2, '2026-12-31');
  assert.ok(comesBack(e, t));
  assert.equal(t.repeat, '1w');
  assert.equal(needState(e, '2026-12-31', [t], TODAY).state, 'wait');
  assert.equal(needState(e, '2027-01-07', [t], TODAY), null); // not its turn
  const r = completeNeed(e, t, [t], { now: NOW, today: TODAY }), tasks = put([t], r.tasks), next = tasks.find((x) => x.id === 'a');
  assert.equal(next.due, '2027-01-05');
  assert.equal(needState(r.event, '2026-12-31', tasks, TODAY).state, 'ready');
  assert.equal(needState(r.event, '2027-01-07', tasks, TODAY).state, 'wait');
  assert.equal(tasks.filter((x) => x.status === 'done').length, 1);
  const back = needFor(r.event, next, tasks, '2026-12-31', { now: NOW, today: TODAY }), again = put(tasks, back.tasks);
  assert.equal(again.find((x) => x.id === 'a').due, '2026-12-29');
  assert.equal(needState(back.event, '2026-12-31', again, TODAY).state, 'wait');
  assert.equal(again.filter((x) => x.status === 'done').length, 0);
});
test('a birthday: the gift comes back next year', () => {
  const [e, t] = need(event({ type: 'birthday', date: '1999-01-10', cat: '' }), { due: '2027-01-03' }, 7, '2027-01-10');
  const r = completeNeed(e, t, [t], { now: NOW, today: TODAY });
  assert.deepEqual([r.next, r.tasks[0].due], ['2028-01-10', '2028-01-03']);
});
test('version 1 completes a requirement: it is for the next date', () => {
  const [e, t] = need(event({ date: '2026-12-31', repeat: '1w' }), { due: '2026-12-29' }, 2, '2026-12-31');
  const v1 = { ...t, due: '2027-01-05' }; // version 1 moves only the date
  assert.equal(dayFor(e, v1, TODAY), '2027-01-07');
  assert.ok(doneFor(e, v1, '2026-12-31', TODAY));
});
test('missed dates are skipped', () => {
  const [e, t] = need(event({ date: '2026-12-31', repeat: '1w' }), { due: '2026-12-29' }, 2, '2026-12-31'), late = '2027-01-10';
  assert.equal(waitsFor(e, t, late), '2027-01-14');
  assert.deepEqual([missedNeed(e, t, late).day, missedNeed(e, t, late).due], ['2027-01-14', '2027-01-12']);
  assert.equal(missedNeed(e, t, TODAY), null);
});
test('deleting an event: its requirements go along, or stay as tasks, and Restore brings them back', () => {
  const [e, t] = need(event(), {}), step = task({ id: 's', parent: 'a' }), other = task({ id: 'o' }), dead = { ...e, status: 'deleted', updated: NOW };
  const went = gone(dead, [t, step, other], {});
  assert.deepEqual(went.map((x) => [x.id, x.status]), [['a', 'deleted'], ['s', 'deleted']]);
  assert.deepEqual(wentWith(dead, put([t, step, other], went)).map((x) => x.id), ['a', 's']);
  assert.deepEqual(gone(dead, [t, step], { keep: true }).map((x) => [x.id, x.parent, x.status]), [['a', '', 'active']]);
});
test('the rule for version 1 is on the right weekday', () => {
  assert.equal(repeatFor('1w:1', 2), '1w:6');
  assert.equal(repeatFor('1w', 2), '1w');
});
test('the small fields make no noise between devices, and there is room for them', () => {
  assert.deepEqual(loud(['title', 'needabc']), ['title']);
  assert.deepEqual(remember({}, 'k', { needabc: 3 }, ['needabc'], 5), {});
  assert.equal(needKey('a-b'), ''); // an odd id has no field, but the requirement works
  let e = event(); for (let i = 0; i < 15; i++) e = withNeed(e, 'mabc' + i, 7);
  assert.equal(Object.keys(normEvent(e)).filter((k) => /^need/.test(k)).length, 15);
});
// The time or the place is not known yet.
const asked = (e, kinds = ['time', 'place'], tasks = []) => kinds.map((k) => ask(e, k, tasks, { now: NOW }));
const change = (e, patch, tasks) => { const n = normEvent({ ...e, ...patch }), r = follow(e, n, tasks, { today: TODAY, now: NOW }); return [r.event, put(tasks, r.tasks)]; };
test('"time not known yet" is done when the event gets its time, and open again when the time is taken away', () => {
  const e = event({ title: 'Dinner' }), tasks = asked(e);
  assert.deepEqual(tasks.map((t) => t.title), ['Schedule “Dinner”', 'Find a place for “Dinner”']);
  assert.equal(Object.keys(tasks[0]).length, Object.keys(norm({})).length); // no new task field
  assert.equal(needState(e, e.date, tasks, TODAY).open, 2);
  const [e1, t1] = change(e, { start: '19:00', end: '21:00' }, tasks);
  assert.deepEqual(t1.map((t) => t.status), ['done', 'active']);
  const [e2, t2] = change(e1, { place: 'Prague' }, t1);
  assert.equal(needState(e2, e2.date, t2, TODAY).state, 'ready');
  assert.deepEqual(change(e2, { start: '', end: '' }, t2)[1].map((t) => t.status), ['active', 'done']);
  assert.equal(change(e, { desc: 'x' }, tasks)[1][0].status, 'active');
});
test('asking again opens the same task; its title follows the event; a kind that has no place or time drops it', () => {
  const e = event({ title: 'Dinner' }), tasks = asked(e), [e1, t1] = change(e, { title: 'Lunch' }, tasks);
  assert.equal(t1[0].title, 'Schedule “Lunch”');
  assert.equal(ask(e1, 'time', t1.map((t) => ({ ...t, status: 'deleted' })), { now: NOW }).id, tasks[0].id);
  assert.deepEqual(change(e1, { type: 'online' }, t1)[1].map((t) => t.status), ['active', 'deleted']);
  assert.deepEqual(change(e1, { type: 'birthday' }, t1)[1].map((t) => t.status), ['deleted', 'deleted']);
  assert.equal(asksFor({ ...e, start: '10:00' }, tasks[0]), ''); // an older version gave the time: now it can be ticked
  assert.equal(askKind({ ...tasks[0], parent: '' }), '');
  assert.deepEqual(gone({ ...e, status: 'deleted', updated: NOW }, tasks, { keep: true }).map((t) => t.status), ['deleted', 'deleted']);
});
test('a repeating event: it is asked once, and the time of one date does not answer it for the others', () => {
  const one = event({ date: '2026-12-31' }), tasks = asked(one, ['time']), [e, t] = change(one, { repeat: '1w' }, tasks);
  assert.equal(t[0].repeat, '');
  const run = (scope) => { const p = planChange(e, '2027-01-07', scope, { start: '10:00', end: '11:00' }, 'f', NOW), way = { day: '2027-01-07', to: p.day, today: TODAY, now: NOW };
    return put(t, (p.added.length ? split(e, p.events, t, way) : follow(e, p.events[0], t, way)).tasks); };
  assert.deepEqual([run('one')[0].status, run('all')[0].status], ['active', 'done']);
  assert.ok(askOf(e, 'time', t));
});
// Random series: after any change of some or all dates, each event has its own requirements, none is lost, none is there twice.
test('random changes of a series keep the requirements with the right dates', () => {
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  let checks = 0;
  for (let i = 0; i < 1500; i++) {
    const rep = ['1w', '1d', '2w', '1w:1,4', '1m'][rnd(5)], start = addDays(TODAY, rnd(9)), lead = rnd(4);
    const base = event({ date: rep === '1w:1,4' ? '2026-12-28' : start, repeat: rep }), day0 = dayFor({ ...base }, task({}), TODAY);
    const [e, t] = need(base, { due: addDays(day0, -lead) }, lead, day0);
    let day = day0; for (let k = rnd(3); k > 0; k--) { const r = waitsFor({ ...e, needa: addDays(day, 1) }, { ...t, due: addDays(day, 1) }, TODAY); if (r) day = r; }
    const patch = [{ date: addDays(day, 1 + rnd(3)) }, { start: '12:00', end: '13:00' }, { status: 'deleted' }][rnd(3)], which = ['one', 'later', 'all'][rnd(3)];
    assert.ok(occursOn(e, day));
    const plan = planChange(e, day, which, patch, 'f', NOW); if (!plan) continue; // "later" on the first date is "all"
    const [n] = plan.events, way = { day, to: plan.day, today: TODAY, now: NOW, id: () => 'copy' };
    const r = plan.added.length ? split(e, plan.events, [t], way) : n.status === 'deleted' ? { events: [n], tasks: gone(n, [t], {}) } : (({ event: x, tasks }) => ({ events: [x], tasks }))(follow(e, n, [t], way));
    const tasks = put([t], r.tasks), open = tasks.filter(isActive);
    assert.equal(new Set(tasks.map((x) => x.id)).size, tasks.length);
    for (const x of open) {
      const ev = r.events.find((y) => y.id === x.parent);
      assert.ok(ev && ev.status !== 'deleted', JSON.stringify({ rep, patch, which, day }));
      const d = dayFor(ev, x, TODAY); if (d) assert.ok(x.due <= d && daysBetween(x.due, d) <= 4, JSON.stringify({ rep, patch, which, day, due: x.due, d }));
    }
    // Each event that still has a date to come has the requirement exactly once.
    for (const ev of r.events) if (ev.status !== 'deleted' && nextDayOf(ev, TODAY)) assert.equal(stepsOf(ev.id, tasks).filter((x) => x.status !== 'deleted').length, 1, JSON.stringify({ rep, patch, which, day, day0, ev }));
    checks++;
  }
  assert.ok(checks > 500, 'checked ' + checks);
});
