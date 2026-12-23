import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normEvent, occursOn, eventsOn, isSeries, seriesNote } from '../docs/js/model.js';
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
