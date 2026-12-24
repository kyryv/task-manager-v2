import { test } from 'node:test';
import assert from 'node:assert/strict';
import { norm, normEvent, occursOn, eventsOn, isSeries, seriesNote, laterRepeats, weekProgress, advance, addDays, nextDayOf, comingEvents, recordsOf, seriesText, changedEvent } from '../docs/js/model.js';
import { parseQuick } from '../docs/js/parse.js';

const today = '2026-12-14';
const P = (s) => parseQuick(s, { today, folders: [{ id: 'work', name: 'Work', parent: '' }] });

test('birthdays are all-day, yearly and have no folder', () => {
  const e = normEvent({ title: 'Anna’s birthday', type: 'birthday', date: '2026-12-14', start: '10:00', cat: 'work' });
  assert.deepEqual([e.start, e.end, e.repeat, e.cat], ['', '', '1y', '']);
  assert.equal(occursOn(e, '2027-12-14'), true);
  assert.equal(occursOn(e, '2026-12-15'), false);
  assert.equal(occursOn(e, '2026-12-13'), false); // before it started
  const leap = normEvent({ title: 'Leap', type: 'birthday', date: '2024-02-29' });
  assert.equal(occursOn(leap, '2025-02-28'), true);
});
test('end before start is dropped; bad types become offline', () => {
  const e = normEvent({ title: 'x', type: 'party', date: today, start: '15:00', end: '14:00' });
  assert.deepEqual([e.type, e.start, e.end], ['offline', '15:00', '']);
});
test('repeating events', () => {
  const weekly = normEvent({ title: 'Lecture', date: '2026-12-07', repeat: '1w', start: '09:00' });
  assert.equal(occursOn(weekly, '2026-12-14'), true);
  assert.equal(occursOn(weekly, '2026-12-15'), false);
  const mwf = normEvent({ title: 'Run', date: '2026-12-14', repeat: '1w:1,3,5' });
  assert.deepEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-18', '2026-12-19'].map((d) => occursOn(mwf, d)), [true, false, true, true, false]);
  const monthly = normEvent({ title: 'Rent', date: '2026-01-31', repeat: '1m' });
  assert.equal(occursOn(monthly, '2026-02-28'), true);
  assert.equal(occursOn(monthly, '2026-03-31'), true);
  const biweekly = normEvent({ title: 'Sync', date: '2026-12-14', repeat: '2w' });
  assert.deepEqual([occursOn(biweekly, '2026-12-21'), occursOn(biweekly, '2026-12-28')], [false, true]);
});
test('events on a day: all-day first, then by time', () => {
  const list = [normEvent({ id: 'b', title: 'Dentist', date: today, start: '15:00' }),
    normEvent({ id: 'a', title: 'Call', date: today, start: '10:00', type: 'online' }),
    normEvent({ id: 'c', title: 'Anna’s birthday', date: '2025-12-14', type: 'birthday' }),
    normEvent({ id: 'd', title: 'Gone', date: today, status: 'deleted' })];
  assert.deepEqual(eventsOn(list, today).map((e) => e.id), ['c', 'a', 'b']);
});
test('a change to a repeating event says what happens to all its dates', () => {
  const e = normEvent({ id: 'l', title: 'Lecture', date: '2026-12-07', repeat: '1w', start: '09:00', end: '10:30', cat: 'uni' });
  const note = (patch, ev = e) => seriesNote(ev, patch, today);
  assert.match(note({ status: 'deleted' }), /every week.*All its dates go to Trash, also past ones/);
  assert.match(note({ start: '10:00', end: '11:30' }), /applies to all its dates, also past ones\.$/);
  assert.match(note({ date: '2026-12-15' }), /starts on Tue 15 Dec\. The dates before that day go away/);
  assert.match(note({ date: '2026-12-01' }), /starts on Tue 1 Dec\.$/);
  assert.match(note({ repeat: '' }), /Only the first date stays: Mon 7 Dec/);
  assert.match(note({ repeat: '2w' }), /applies to all its dates/);
  assert.match(note({ type: 'birthday' }), /only once a year, first on Mon 7 Dec, without a time/);
  assert.match(note({ date: '2027-01-04' }), /Mon 4 Jan 2027/); // another year is written out
  assert.doesNotMatch(note({ status: 'deleted' }, { ...e, date: '2026-12-21' }), /past/); // the series starts later
});
test('no question when no date or time of a series changes', () => {
  const e = normEvent({ id: 'l', title: 'Lecture', date: '2026-12-07', repeat: '1w', start: '09:00', end: '10:30' });
  for (const patch of [{ title: 'Seminar' }, { place: 'Room 4' }, { type: 'offline' }, { cat: 'uni' }, { start: '09:00' }]) assert.equal(seriesNote(e, patch, today), '');
  const once = normEvent({ ...e, repeat: '' }), bday = normEvent({ title: 'Anna', type: 'birthday', date: '2026-12-14' });
  assert.deepEqual([isSeries(e), isSeries(once), isSeries(bday)], [true, false, false]);
  assert.equal(seriesNote(once, { status: 'deleted' }, today), '');
  assert.equal(seriesNote(bday, { date: '2026-12-15' }, today), '');
});
test('quick add marks an end that is not after the start', () => {
  for (const [text, end] of [['Party 23:00-02:00', '02:00'], ['meet 15:00-14:00', '14:00'], ['meet 15:00-15:00', '15:00'], ['Call 10:00-11:00', undefined], ['Gym 17:00', undefined]]) {
    const p = P(text);
    assert.equal(p.badEnd, end, text);
    assert.deepEqual(Object.keys(p.time), ['start', 'minutes'], text); // the stored time has no extra field
  }
});
test('quick add recognises events', () => {
  let p = P('Team call 10:00-11:00 online #work');
  assert.deepEqual([p.title, p.event.type, p.time.start, p.time.minutes, p.cat], ['Team call', 'online', '10:00', 60, 'work']);
  p = P('Dentist tomorrow 15:00-16:30');
  assert.deepEqual([p.title, p.event.type, p.date], ['Dentist', 'offline', '2026-12-15']);
  p = P('Anna bday 14.12');
  assert.deepEqual([p.title, p.event.type, p.date], ['Anna’s birthday', 'birthday', '2026-12-14']);
  p = P('Standup 9:30 https://meet.example.com/abc');
  assert.deepEqual([p.title, p.event.type, p.event.link], ['Standup', 'online', 'https://meet.example.com/abc']);
  assert.equal(P('Gym 17:00').event, null); // one time only: a timed task
});
test('later dates of repeating tasks: only after the task’s own date, and only on days of the rule', () => {
  const t = (o) => norm({ id: 'a', title: 'x', ...o });
  const on = (task, day) => laterRepeats([task], day).map((x) => x.field).join();
  const daily = t({ date: today, repeat: '1d' });
  assert.deepEqual([on(daily, '2026-12-13'), on(daily, today), on(daily, '2026-12-15')], ['', '', 'date']);
  assert.equal(on(t({ date: today, repeat: '3d' }), '2026-12-17') + on(t({ date: today, repeat: '3d' }), '2026-12-18'), 'date');
  const days = t({ date: today, repeat: '1w:1,3' }); // Mon and Wed, from Mon 14 Dec
  assert.deepEqual(['2026-12-15', '2026-12-16', '2026-12-21', '2026-12-22'].map((d) => on(days, d)), ['', 'date', 'date', '']);
  const two = t({ date: today, repeat: '2w' });
  assert.deepEqual([on(two, '2026-12-21'), on(two, '2026-12-28')], ['', 'date']);
  const bill = t({ due: '2027-01-31', repeat: '1m' });
  assert.deepEqual([on(bill, '2027-02-28'), on(bill, '2027-03-03')], ['due', '']);
  assert.equal(on(t({ due: '2026-02-01', repeat: '1y' }), '2028-02-01'), 'due');
  // a planned day and a deadline: both move together
  const both = t({ date: today, due: '2026-12-16', repeat: '1w' });
  assert.deepEqual(['2026-12-16', '2026-12-21', '2026-12-23', '2026-12-24'].map((d) => on(both, d)), ['', 'date', 'due', '']);
  assert.equal(on(t({ date: today }), '2026-12-15') + on(t({ date: today, repeat: '1d', status: 'done' }), '2026-12-15'), '');
});
test('later dates agree with what completing the task does', () => {
  for (const repeat of ['1d', '2d', '1w', '1w:1,3,5', '2w:2', '1m', '1y']) for (const o of [{ date: '2026-12-31' }, { due: '2027-01-31' }, { date: '2026-12-29', due: '2026-12-31' }]) {
    let t = norm({ id: 'a', title: 'x', repeat, ...o });
    const first = t, real = new Set();
    for (let i = 0; i < 60; i++) { t = { ...t, ...advance(t) }; for (const d of [t.date, t.due]) if (d) real.add(d); }
    const from = first.date || first.due;
    for (let i = 1; i <= 50; i++) { const d = addDays(from, i); if (d === first.due) continue; assert.equal(laterRepeats([first], d).length > 0, real.has(d), `${repeat} ${JSON.stringify(o)} ${d}`); }
  }
});
test('the progress of the week: Monday to Sunday, late items count as left', () => {
  const at = (d) => new Date(d + 'T12:00').getTime();
  const list = [norm({ title: 'a', status: 'done', closedAt: at('2026-12-14') }), norm({ title: 'b', status: 'done', closedAt: at('2026-12-13') }),
    norm({ title: 'c', date: '2026-12-20' }), norm({ title: 'd', due: '2026-12-21' }), norm({ title: 'e', due: '2026-12-01' }), norm({ title: 'f' }),
    norm({ title: 'g', date: '2026-12-16', status: 'deleted' }), norm({ title: 'h', date: '2026-12-18', due: '2026-12-30' })];
  assert.deepEqual(weekProgress(list, today), { done: 1, left: 3 });
  assert.deepEqual(weekProgress(list, '2026-12-20'), { done: 1, left: 3 }); // Sunday is still the same week
  assert.deepEqual(weekProgress([], today), { done: 0, left: 0 });
});

/* ---------- events in their folder ---------- */
test('the next day of an event is the first day on or after today on which it happens', () => {
  const next = (date, repeat, from) => nextDayOf(normEvent({ id: 'x', title: 'x', date, repeat }), from);
  assert.equal(next('2026-12-20', '', today), '2026-12-20');
  assert.equal(next(today, '', today), today);
  assert.equal(next('2026-12-13', '', today), '');
  assert.equal(next('2026-01-31', '1m', '2026-02-10'), '2026-02-28');
  assert.equal(next('2026-01-31', '1m', '2026-03-01'), '2026-03-31');
  assert.equal(next('2024-02-29', '1y', '2026-03-01'), '2027-02-28');
  assert.equal(nextDayOf({ ...normEvent({ date: today }), status: 'deleted' }, today), '');
  // the same answer as a look at each day
  for (const repeat of ['1d', '3d', '1w', '2w', '1w:1,3,5', '3w:0,2', '1m', '5m', '1y', '2y']) for (const date of ['2025-10-31', '2024-02-29', '2026-12-09']) {
    const e = normEvent({ date, repeat });
    for (let i = 0; i < 40; i++) {
      const from = addDays(date, i * 17); let d = from;
      while (!occursOn(e, d)) d = addDays(d, 1);
      assert.equal(nextDayOf(e, from), d, `${repeat} from ${date}, on ${from}`);
    }
  }
});
test('a folder shows its own coming events, earliest first', () => {
  const ev = (id, date, o) => normEvent({ id, title: id, date, cat: 'work', ...o });
  const list = [ev('late', '2026-12-20'), ev('past', '2026-12-01'), ev('evening', today, { start: '20:00' }), ev('morning', today, { start: '08:00' }), ev('weekly', '2026-12-01', { repeat: '1w' }), ev('other', today, { cat: 'uni' }), ev('trash', today, { status: 'deleted' })];
  assert.deepEqual(comingEvents(list, 'work', today).map((x) => [x.e.id, x.day]), [['morning', today], ['evening', today], ['weekly', '2026-12-15'], ['late', '2026-12-20']]);
});

/* ---------- Delete forever ---------- */
test('Delete forever takes the records of the item, and only these', () => {
  const st = {
    times: { a: { start: '10:00' }, ab: { start: '11:00' }, b: { start: '12:00' } },
    logs: { 'a_2026-12-14': 2, 'ab_2026-12-14': 1, 'h_2026-12-14': 3 },
    reminders: [{ id: 't_a', kind: 'task', target: 'a' }, { id: 't_b', kind: 'task', target: 'b' }, { id: 'e_a', kind: 'event', target: 'a' }, { id: 'h_h', kind: 'habit', target: 'h' }],
    goals: [{ id: 'a', type: 'quest' }, { id: 'b', type: 'quest' }, { id: 'h', type: 'habit', quest: 'a' }],
  };
  assert.deepEqual(recordsOf('task', ['a'], st), { times: ['a'], logs: ['a_2026-12-14'], reminders: ['t_a'], goals: ['a'] });
  assert.deepEqual(recordsOf('event', ['a'], st), { times: [], logs: [], reminders: ['e_a'], goals: [] });
  assert.deepEqual(recordsOf('habit', ['h'], st), { times: [], logs: ['h_2026-12-14'], reminders: ['h_h'], goals: [] });
});

/* ---------- exceptions of a series: skip and until ---------- */
const lecture = (o) => normEvent({ id: 'l', title: 'Lecture', date: '2026-12-02', repeat: '1w', start: '09:00', end: '10:30', cat: 'uni', ...o });
const daysOf = (e, from = '2026-11-25', n = 90) => Array.from({ length: n }, (_, i) => addDays(from, i)).filter((d) => occursOn(e, d));
test('a series leaves out skipped days and stops after its last day', () => {
  assert.deepEqual(daysOf(lecture({ skip: ['2026-12-16'], until: '2026-12-30' })), ['2026-12-02', '2026-12-09', '2026-12-23', '2026-12-30']);
  assert.deepEqual(daysOf(lecture({ until: '2026-12-22' })), ['2026-12-02', '2026-12-09', '2026-12-16']); // the last day need not be a day of the rule
  assert.deepEqual(daysOf(lecture({ skip: ['2026-12-02'], until: '2026-12-10' })), ['2026-12-09']); // the first day too
  assert.deepEqual(eventsOn([lecture({ skip: ['2026-12-16'] })], '2026-12-16'), []);
});
test('the next day of a series passes over its exceptions', () => {
  const e = lecture({ skip: ['2026-12-16', '2026-12-23'], until: '2027-01-06' });
  assert.deepEqual(['2026-12-10', '2026-12-30', '2026-12-31', '2027-01-07'].map((d) => nextDayOf(e, d)), ['2026-12-30', '2026-12-30', '2027-01-06', '']);
  assert.deepEqual(comingEvents([e], 'uni', '2027-01-07'), []); // over: only in the Calendar
  for (const repeat of ['1d', '3d', '1w', '1w:1,3,5', '3w:0,2', '1m', '1y']) for (const date of ['2026-10-31', '2024-02-29']) {
    const all = normEvent({ date, repeat }), days = []; for (let d = date; days.length < 6; d = addDays(d, 1)) if (occursOn(all, d)) days.push(d);
    const x = normEvent({ date, repeat, skip: [days[0], days[2], days[3]], until: days[4] });
    assert.deepEqual([nextDayOf(x, date), nextDayOf(x, days[2]), nextDayOf(x, addDays(days[4], 1))], [days[1], days[4], ''], repeat + ' from ' + date);
  }
});
test('exceptions are stored only when a series has them', () => {
  for (const e of [lecture(), lecture({ skip: [] }), lecture({ skip: 'x', until: 5 }), lecture({ repeat: '', skip: ['2026-12-16'], until: '2026-12-30' }),
    lecture({ type: 'birthday', skip: ['2026-12-02'], until: '2026-12-30' })]) assert.ok(!('skip' in e) && !('until' in e));
  const e = lecture({ skip: ['2026-12-23', 'bad', 7, '2026-12-09', '2026-12-23'], until: '2027-01-06' });
  assert.deepEqual([e.skip, e.until], [['2026-12-09', '2026-12-23'], '2027-01-06']);
  assert.deepEqual(normEvent(JSON.parse(JSON.stringify(e))), e); // saved, loaded, or taken from a backup
});
test('a series never loses its only day', () => {
  const e = lecture({ skip: ['2026-12-16'], until: '2026-12-30' });
  const later = normEvent(changedEvent(e, { date: '2027-01-13' })); // moved past its last day
  assert.deepEqual([later.until, daysOf(later)], ['2027-01-13', ['2027-01-13']]);
  assert.equal(occursOn(normEvent(changedEvent(e, { date: '2026-12-16' })), '2026-12-16'), true); // moved to a day that was left out
  assert.deepEqual(changedEvent(e, { title: 'Seminar' }).skip, ['2026-12-16']);
});
test('the editor names the last day and the next days that are left out', () => {
  assert.equal(seriesText(lecture(), today), 'Repeats every week, first on Wed 2 Dec.');
  assert.equal(seriesText(lecture({ skip: ['2026-12-09', '2026-12-16'], until: '2027-01-06' }), today), 'Repeats every week, first on Wed 2 Dec, last day Wed 6 Jan 2027. Not on Wed 16 Dec.');
  assert.match(seriesText(lecture({ skip: ['2026-12-16', '2026-12-23', '2026-12-30', '2027-01-06', '2027-01-13'] }), today), /Not on Wed 16 Dec, Wed 23 Dec, Wed 30 Dec and 2 more\.$/);
});
test('fields of a newer version stay, but nothing that Firestore cannot store', () => {
  const e = lecture({ endsNextDay: true, zone: 'Prague', list: [[1]], obj: {}, none: undefined, nothing: null, 'a.b': 1, __x__: 1, nan: NaN, long: 'x'.repeat(301) });
  assert.deepEqual(Object.keys(e).filter((k) => !(k in lecture())), ['endsNextDay', 'zone']);
  assert.equal(normEvent({ ...e, title: 'New' }).endsNextDay, true);
  assert.equal(lecture({ title: 'Own' }).title, 'Own');
});
