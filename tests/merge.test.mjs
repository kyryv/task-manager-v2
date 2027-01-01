import test from 'node:test';
import assert from 'node:assert/strict';
import { diff, patched, rebase, takenBack, fieldsOf, oddKeys, isPart, canShow, mergeFolders, addedFolders, remember, tidy, noteFor, clashes, forget, joinNotes, mark } from '../docs/js/merge.js';
import { norm, normEvent, completeChanges, doneId } from '../docs/js/model.js';

const T = '2026-12-26';
const task = (o = {}) => norm({ id: 'a', title: 'Essay', date: T, order: 1, created: 1, updated: 1, ...o });
const event = (o = {}) => normEvent({ id: 'e', title: 'Party', type: 'offline', date: T, start: '10:00', end: '11:00', created: 1, updated: 1, ...o });
const folder = (id, o = {}) => ({ id, name: id, color: '#fff', parent: '', icon: 'folder', ...o });

test('a patch has only what changed', () => {
  assert.deepEqual(diff('tasks', task(), task({ desc: 'note', updated: 5 })), { set: { updated: 5, desc: 'note' }, gone: [], inc: {}, add: {}, drop: {} });
  assert.equal(diff('tasks', task(), task({ updated: 9 })), null, 'the time alone is no change');
  assert.deepEqual(fieldsOf(diff('tasks', task(), task({ date: '', due: T }))).sort(), ['date', 'due']);
  assert.deepEqual(fieldsOf(diff('tasks', task(), task({ due: '2026-12-30' }))).sort(), ['date', 'due'], 'a day and a deadline go together');
  assert.deepEqual(fieldsOf(diff('events', event(), event({ end: '12:00' }))).sort(), ['end', 'start']);
});

test('changes to different fields on two devices both stay, in any order', () => {
  const was = task(), phone = task({ desc: 'note', updated: 5 }), pc = task({ title: 'Long essay', status: 'done', closedAt: 7, updated: 7 });
  const a = patched(patched(was, diff('tasks', was, phone)), diff('tasks', was, pc)), b = patched(patched(was, diff('tasks', was, pc)), diff('tasks', was, phone));
  for (const x of [a, b]) assert.deepEqual([x.title, x.desc, x.status, x.closedAt], ['Long essay', 'note', 'done', 7]);
  assert.equal(Object.keys(a).length, 18, 'v1: still exactly 18 fields');
  assert.deepEqual(rebase('tasks', was, phone, pc).title, 'Long essay');
});

test('amounts add up, and the left-out dates of a series come together', () => {
  const was = task({ kind: 'count', goal: 50, count: 10 }), p = diff('tasks', was, { ...was, count: 15, updated: 5 }), q = diff('tasks', was, { ...was, count: 20, updated: 6 });
  assert.equal(patched(patched(was, p), q).count, 25);
  const s = event({ repeat: '1w' }), one = event({ repeat: '1w', skip: ['2027-01-02'], updated: 5 }), two = event({ repeat: '1w', skip: ['2027-01-09'], updated: 6 });
  assert.deepEqual(patched(patched(s, diff('events', s, one)), diff('events', s, two)).skip, ['2027-01-02', '2027-01-09']);
  assert.deepEqual(diff('events', one, event({ repeat: '', updated: 7 })).gone, ['skip'], 'without a repeat the list goes');
});

test('a refused patch can be sent again and loses nothing', () => {
  const prior = task(), sent = task({ title: 'New', updated: 5 }), p = diff('tasks', prior, sent);
  let r = takenBack(sent, sent, prior, p); // the lists still have it
  assert.deepEqual([r.base.title, r.cur.title], [prior.title, 'New']);
  const server = task({ desc: 'from the phone', updated: 6 }); // the database took the patch out before it said so
  r = takenBack(server, server, prior, p);
  assert.deepEqual([r.base.title, r.cur.title, r.cur.desc], [prior.title, 'New', 'from the phone']);
  assert.equal(takenBack(prior, task({ title: 'Newer' }), prior, p).cur.title, 'Newer', 'changed again since: that stays');
});
test('a refused patch does not go over a later one; amounts and dates count both', () => {
  const was = task({ kind: 'count', goal: 50, count: 10 }), one = { ...was, title: 'First', desc: 'note', count: 12 }, both = { ...one, title: 'Second', count: 17 };
  const p = diff('tasks', was, one), q = diff('tasks', one, both), only2 = { ...was, title: 'Second', count: 15 };
  for (const now of [both, only2]) { // the lists still have the refused one, or not
    const r = takenBack(now, now, was, p, [q]);
    assert.deepEqual([r.cur.title, r.cur.desc, r.cur.count], ['Second', 'note', 17]);
    assert.deepEqual([r.base.title, r.base.desc, r.base.count], ['Second', was.desc, 15]);
  }
  const s = event({ repeat: '1w' }), e1 = { ...s, skip: ['2027-01-09'] }, e2 = { ...s, skip: ['2027-01-02', '2027-01-09'] }, e3 = { ...s, skip: ['2027-01-02'] };
  const r = takenBack(e2, e2, s, diff('events', s, e1), [diff('events', e1, e2)]);
  assert.deepEqual([r.base.skip, r.cur.skip], [['2027-01-02'], ['2027-01-02', '2027-01-09']]);
  const gone = takenBack(e3, e3, s, diff('events', s, e1), [diff('events', e1, e2), diff('events', e2, e3)]);
  assert.deepEqual(gone.cur.skip, ['2027-01-02'], 'a date that was brought back later stays back');
});

test('old formats are repaired with the next patch, and a patch without its item is found', () => {
  assert.deepEqual(oddKeys(task(), task()), []);
  const old = { id: 'a', title: 'x', date: T, dateType: 'due' };
  assert.ok(['date', 'due', 'dateType', 'status'].every((k) => oddKeys(old, norm(old)).includes(k)));
  assert.deepEqual(oddKeys({ ...task(), count: -4 }, task()), ['count']);
  const two = event({ repeat: '1w', skip: ['2027-01-02', '2027-01-09'] });
  assert.deepEqual(oddKeys({ ...two, skip: ['2027-01-09', '2027-01-02'] }, two), [], 'the order in which they were added');
  assert.deepEqual(oddKeys({ ...two, skip: ['2027-01-09', 'x', '2027-01-02'] }, two), ['skip']);
  assert.deepEqual(oddKeys({ ...event({ repeat: '1w' }), skip: [] }, event({ repeat: '1w' })), []);
  assert.equal(isPart({ id: 'a', updated: 5, desc: 'x' }), true);
  assert.equal(isPart(task()), false);
  assert.deepEqual([canShow('tasks', { id: 'a', desc: 'x' }), canShow('tasks', { id: 'a', title: 'x' })], [false, true]);
});

test('folders from two devices', () => {
  const was = [folder('a'), folder('b')];
  assert.deepEqual(addedFolders(was, [...was, folder('c')]).map((f) => f.id), ['c']);
  assert.equal(addedFolders(was, [folder('c'), ...was]), null, 'not at the end: the place matters');
  assert.equal(addedFolders(was, [folder('a', { name: 'x' }), folder('b'), folder('c')]), null);
  assert.deepEqual(addedFolders([folder('a'), folder('k', { parent: 'a' }), folder('b')], [folder('a'), folder('k', { parent: 'a' }), folder('n', { parent: 'a' }), folder('b')]).map((f) => f.id), ['n']);
  const mine = [folder('b'), folder('a', { name: 'Mine' }), folder('m')], theirs = [folder('a', { color: '#000' }), folder('b'), folder('t')];
  const out = mergeFolders(was, mine, theirs);
  assert.deepEqual(out.map((f) => f.id), ['b', 'a', 'm', 't']);
  assert.deepEqual([out[1].name, out[1].color], ['Mine', '#000']);
  assert.deepEqual(mergeFolders(was, [folder('a')], theirs).map((f) => f.id), ['a', 't'], 'deleted here stays deleted');
});

test('the same field on two devices: found only when the other device did not know', () => {
  const j = remember({}, 'tasks/a', task({ title: 'PC', count: 3 }), ['title', 'count'], 100);
  assert.deepEqual(Object.keys(j['tasks/a']), ['title']);
  const phone = task({ title: 'Phone', updated: 200 });
  const note = (at, seen) => noteFor('tasks', 'a', phone, ['title'], at, { seen, was: { title: mark('Essay') } });
  assert.equal(JSON.stringify(note(200, 1)).includes('Phone'), false, 'the note holds no text');
  assert.deepEqual(clashes(j['tasks/a'], note(200, 1), phone), [{ field: 'title', mine: 'PC', other: 'Phone', newer: 'other' }]);
  assert.equal(clashes(j['tasks/a'], note(50, 1), phone)[0].newer, 'mine');
  assert.deepEqual(clashes(j['tasks/a'], note(200, 100), phone), [], 'it had seen the change');
  assert.deepEqual(clashes(j['tasks/a'], note(200, 1), task({ title: 'Later' })), [], 'changed again since');
  assert.deepEqual(clashes(j['tasks/a'], noteFor('tasks', 'a', task({ title: 'PC' }), ['title'], 200, { seen: 1, was: { title: mark('Essay') } }), task({ title: 'PC' })), [], 'the same change twice');
  assert.deepEqual(clashes(j['tasks/a'], { ...note(200, 1), was: { title: mark('PC') } }, phone), [], 'it started from this change');
  assert.deepEqual(forget(j, 'tasks/a', ['title']), {});
  const now = 40 * 864e5; assert.deepEqual(Object.keys(tidy({ x: { title: ['a', 1] }, y: { title: ['b', now] } }, now)), ['y'], 'after 30 days it is forgotten');
  assert.notEqual(mark('a'), mark('b')); assert.equal(mark(undefined), mark(''));
});

test('notes of both devices are kept', () => {
  assert.equal(joinNotes('milk\neggs', 'milk\nbread'), 'milk\neggs\nbread');
  assert.equal(joinNotes('milk', 'milk'), 'milk');
  assert.equal(joinNotes('', 'bread'), 'bread');
  assert.equal(joinNotes('a'.repeat(4990), 'b'.repeat(20)), null);
});

test('one date of a repeating task that two devices complete is in Done once', () => {
  const t = task({ repeat: '1w' }), [m1, c1] = completeChanges(t, [t], { now: 5, today: T }), [m2, c2] = completeChanges(t, [t], { now: 9, today: T });
  assert.equal(c1.id, c2.id); assert.equal(m1.date, m2.date);
  assert.notEqual(completeChanges(m1, [m1, c1], { now: 9, today: T })[1].id, c1.id, 'the next date is another record');
  assert.notEqual(doneId(t, [t, c1]), c1.id, 'completed again after going back to this date: both stay');
});
