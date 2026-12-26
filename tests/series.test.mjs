import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normEvent, occursOn, addDays, nextDayOf, makeSpec } from '../docs/js/model.js';
import { planChange, scopesOf, movedRule, shownDay, lastDayOf } from '../docs/js/series.js';

const NOW = 1.8e12;
const ev = (o) => normEvent({ id: 'a', title: 'Lecture', date: '2026-12-16', start: '09:00', end: '10:30', repeat: '1w', created: 1, updated: 1, ...o });
const days = (e, from = '2026-10-01', n = 420) => Array.from({ length: n }, (_, i) => addDays(from, i)).filter((d) => occursOn(e, d));
const near = (e, n = 6) => days(e).slice(0, n).map((d) => d.slice(5));
const plan = (e, day, scope, patch) => { const p = planChange(e, day, scope, patch, 'n', NOW); return p && { ...p, a: p.events[0], b: p.events[1] }; };
const lecture = ev();

test('only this date: the day is left out of the series and becomes a single event', () => {
  const p = plan(lecture, '2026-12-30', 'one', { date: '2026-12-31', start: '14:00', end: '15:30' });
  assert.deepEqual([p.id, p.day, p.added], ['n', '2026-12-31', ['n']]);
  assert.deepEqual([p.a.id, p.a.skip, p.a.date, p.a.start], ['a', ['2026-12-30'], '2026-12-16', '09:00']);
  assert.deepEqual([p.b.date, p.b.start, p.b.end, p.b.repeat, p.b.title, 'skip' in p.b, 'until' in p.b], ['2026-12-31', '14:00', '15:30', '', 'Lecture', false, false]);
});
test('this and later dates: the series ends, a second one starts', () => {
  const p = plan(lecture, '2026-12-30', 'later', { start: '10:00', end: '11:30' });
  assert.deepEqual([near(p.a), p.a.until, p.a.start], [['12-16', '12-23'], '2026-12-23', '09:00']);
  assert.deepEqual([near(p.b, 3), p.b.start, p.b.repeat], [['12-30', '01-06', '01-13'], '10:00', '1w']);
  const m = plan(lecture, '2026-12-30', 'later', { date: '2027-01-01' });
  assert.deepEqual([near(m.a), near(m.b, 3)], [['12-16', '12-23'], ['01-01', '01-08', '01-15']]);
  assert.equal(plan(lecture, '2026-12-30', 'later', { date: '2026-12-22' }), null); // between the dates that stay
});
test('all dates: they move by the same step, and no earlier date goes away', () => {
  assert.deepEqual(near(plan(lecture, '2026-12-30', 'all', { date: '2026-12-31' }).a, 4), ['12-17', '12-24', '12-31', '01-07']);
  assert.deepEqual(near(plan(lecture, '2026-12-23', 'all', { date: '2027-01-05' }).a, 4), ['12-15', '12-22', '12-29', '01-05']); // every Tuesday now
  assert.deepEqual(near(plan(lecture, '2026-12-16', 'all', { date: '2026-12-01' }).a, 3), ['12-01', '12-08', '12-15']); // before its start
  const off = ev({ skip: ['2026-12-30'], until: '2027-01-13' });
  const p = plan(off, '2026-12-23', 'all', { date: '2026-12-25' }).a;
  assert.deepEqual([near(p), p.skip, p.until], [['12-18', '12-25', '01-08', '01-15'], ['2027-01-01'], '2027-01-15']);
});
test('a rule with several weekdays: one of them moves', () => {
  const e = ev({ date: '2026-12-14', repeat: '1w:1,3,5' });
  assert.deepEqual(near(plan(e, '2026-12-23', 'all', { date: '2026-12-24' }).a, 6), ['12-14', '12-17', '12-18', '12-21', '12-24', '12-25']);
  assert.deepEqual(near(plan(e, '2026-12-23', 'later', { date: '2026-12-22' }).b, 4), ['12-22', '12-25', '12-28', '12-29']);
  const mid = ev({ date: '2026-12-16', repeat: '1w:1,3,5', until: '2026-12-23' });
  assert.deepEqual(near(plan(mid, '2026-12-21', 'all', { date: '2026-12-24' }).a), ['12-16', '12-18', '12-23', '12-24']); // not also on Thu 17 Dec
  assert.equal(movedRule(ev({ date: '2026-12-15', repeat: '1w:1,3' }), '2026-12-16', '2026-12-17'), null);
});
test('the 31st stays the 31st', () => {
  const e = ev({ date: '2027-01-31', repeat: '1m' });
  const p = plan(e, '2027-02-28', 'later', { start: '12:00', end: '13:00' });
  assert.deepEqual([near(p.a), near(p.b, 4)], [['01-31'], ['02-28', '03-31', '04-30', '05-31']]);
  assert.deepEqual(near(plan(e, '2027-02-28', 'all', { date: '2027-02-20' }).a, 3), ['01-20', '02-20', '03-20']);
  assert.deepEqual(near(plan(e, '2027-03-31', 'one', { status: 'deleted' }).a, 3), ['01-31', '02-28', '04-30']);
});
test('delete: the dates go to Trash as an event of their own, so Restore brings back only them', () => {
  const one = plan(lecture, '2026-12-30', 'one', { status: 'deleted' });
  assert.deepEqual([one.a.status, near(one.a, 3), one.b.status, one.b.date, one.b.repeat], ['active', ['12-16', '12-23', '01-06'], 'deleted', '2026-12-30', '']);
  const later = plan(lecture, '2026-12-30', 'later', { status: 'deleted' });
  assert.deepEqual([near(later.a), later.b.status, near({ ...later.b, status: 'active' }, 2)], [['12-16', '12-23'], 'deleted', ['12-30', '01-06']]);
  const all = plan(lecture, '2026-12-30', 'all', { status: 'deleted' });
  assert.deepEqual([all.events.length, all.a.status, all.a.repeat], [1, 'deleted', '1w']);
});
test('a new rule, or none', () => {
  const p = plan(lecture, '2026-12-30', 'later', { repeat: '1m' });
  assert.deepEqual([near(p.a), near(p.b, 2)], [['12-16', '12-23'], ['12-30', '01-30']]);
  assert.deepEqual(days(plan(lecture, '2026-12-30', 'all', { repeat: '' }).a), ['2026-12-30']);
  const stop = plan(lecture, '2026-12-30', 'later', { repeat: '' });
  assert.deepEqual([near(stop.a), days(stop.b)], [['12-16', '12-23'], ['2026-12-30']]);
});
test('which choices there are', () => {
  const s = (day, patch, e = lecture) => scopesOf(e, day, patch).join();
  assert.equal(s('2026-12-30', { start: '10:00' }), 'one,later,all');
  assert.equal(s('2026-12-16', { start: '10:00' }), 'one,all'); // the first date: later = all
  assert.equal(s('2027-01-13', { status: 'deleted' }, ev({ until: '2027-01-13' })), 'one,all'); // the last date: later = only this one
  assert.equal(s('2026-12-30', { repeat: '1d' }), 'later,all');
  assert.equal(s('2026-12-30', {}), 'one,later');
  assert.equal(s('2026-12-30', { type: 'online' }), '');
  assert.equal(s('2026-12-30', { start: '09:00', end: '10:30' }), '');
  assert.equal(s('2026-12-30', { type: 'birthday' }), 'all');
  assert.equal(s('2026-12-16', { date: '2026-12-30' }, ev({ skip: ['2026-12-30'] })), 'one'); // all dates are on Wednesdays already
  assert.equal(s('2026-12-23', { date: '2026-12-29' }, ev({ date: '2026-12-14', repeat: '1w:1,3,5' })), 'one,all');
  assert.equal(s('2026-12-16', { status: 'deleted' }, ev({ until: '2026-12-16' })), 'one'); // its only date
  assert.equal(s('2026-12-16', { status: 'deleted' }, ev({ repeat: '' })), '');
  assert.equal(s('2026-12-16', { date: '2026-12-17' }, ev({ type: 'birthday' })), '');
});
test('the only date of a series: the record itself changes, and nothing empty stays behind', () => {
  const last = ev({ until: '2026-12-23', skip: ['2026-12-16'] });
  const p = plan(last, '2026-12-23', 'one', { date: '2026-12-24' });
  assert.deepEqual([p.events.length, p.id, p.a.date, p.a.repeat], [1, 'a', '2026-12-24', '']);
  const d = plan(last, '2026-12-23', 'one', { status: 'deleted' }).a;
  assert.deepEqual([d.status, days({ ...d, status: 'active' })], ['deleted', ['2026-12-23']]);
});
test('a date that is gone meanwhile is not changed', () => assert.equal(plan(ev({ skip: ['2026-12-30'] }), '2026-12-30', 'one', { start: '10:00' }), null));
test('the date that an editor shows', () => {
  const e = ev({ skip: ['2026-12-23'], until: '2026-12-30' });
  assert.equal(shownDay(e, '2026-12-16', '2026-12-20'), '2026-12-16');
  assert.equal(shownDay(e, '', '2026-12-20'), '2026-12-30');
  assert.equal(shownDay(e, '2026-12-23', '2027-02-01'), '2026-12-30'); // over: the last one
  assert.equal(lastDayOf(e, '2026-12-29'), '2026-12-16');
});

// Every rule, many random series: no date may get lost, come back or appear twice.
test('random series: each date is in exactly one record', () => {
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  const START = '2027-01-01', END = '2028-06-30', all = (e) => days({ ...e, status: 'active' }, '2026-01-01', 1300);
  let checked = 0;
  for (let i = 0; i < 700; i++) {
    const date = addDays(START, rnd(120)), n = 1 + rnd(3), u = 'dwwmmy'[rnd(6)];
    const wd = (d) => new Date(d + 'T12:00').getDay();
    const list = u === 'w' && rnd(2) ? [...new Set([wd(date), rnd(7), rnd(7)])] : null;
    let e = ev({ date, repeat: makeSpec(u === 'd' ? n + 1 : n, u, list) });
    const some = days(e, START, 500); if (some.length < 4) continue;
    e = normEvent({ ...e, until: rnd(2) ? some[Math.min(some.length - 1, 5 + rnd(9))] : '', skip: some.filter(() => rnd(6) === 0) });
    const real = days(e, START, 500).slice(0, 12); if (real.length < 3) continue;
    const day = real[rnd(real.length)], to = addDays(day, rnd(41) - 20), was = all(e), ctx = `${JSON.stringify([e.date, e.repeat, e.skip, e.until])} ${day}→${to}`;
    const early = was.filter((d) => d < day), late = was.filter((d) => d > day), W = (l) => l.filter((d) => d <= END);
    for (const patch of [{ start: '11:00', end: '12:00' }, { status: 'deleted' }, ...(was.includes(to) ? [] : [{ date: to }])]) {
      const target = patch.date || day;
      for (const s of scopesOf(e, day, patch)) {
        const p = planChange(e, day, s, patch, 'n', NOW), c = `${s} ${JSON.stringify(patch)} ${ctx}`; checked++;
        const [a, b] = p.events, A = all(a), B = b ? all(b) : [];
        if (s === 'one' && b) { assert.deepEqual(A, was.filter((d) => d !== day), c); assert.deepEqual(B, [target], c); }
        if (s === 'later') { assert.deepEqual(A, early, c); if (!patch.date) assert.deepEqual(B, was.filter((d) => d >= day), c); else { assert.ok(B.includes(target), c); assert.ok(B[0] > A[A.length - 1], c); } }
        if (s === 'all' && !patch.date) assert.deepEqual(A, was, c);
        if (s === 'all' && patch.date) assert.ok(A.includes(target), c);
        if (patch.date && e.until && s === 'later') assert.equal(B.length, late.length + 1, c);
        if (patch.date && e.until && s === 'all') assert.ok(A.length === was.length || (e.skip || []).length, `${c} ${was.length} → ${A.length}`);
        assert.ok(W(A).length || patch.status, c);
        assert.deepEqual(normEvent(a, NOW), a, c); // saved and read again, it is the same
      }
    }
  }
  assert.ok(checked > 1500, String(checked));
});
test('all dates, moved by less than one period: the first date moves by the same step (EVE-12)', () => {
  const yoga = ev({ date: '2027-01-04', repeat: '1w' }); // a Monday
  assert.deepEqual(near(plan(yoga, '2027-01-18', 'all', { date: '2027-01-17' }).a, 4), ['01-03', '01-10', '01-17', '01-24']);
  assert.deepEqual(near(plan(yoga, '2027-01-18', 'all', { date: '2027-01-24' }).a, 3), ['01-10', '01-17', '01-24']);
  const rent = ev({ date: '2027-01-31', repeat: '1m' });
  assert.deepEqual(near(plan(rent, '2027-03-31', 'all', { date: '2027-04-01' }).a, 4), ['02-01', '03-01', '04-01', '05-01']);
  assert.deepEqual(near(plan(ev({ date: '2027-01-01', repeat: '1m' }), '2027-03-01', 'all', { date: '2027-02-28' }).a, 3), ['12-28', '01-28', '02-28']);
});
