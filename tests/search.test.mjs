import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchItem, findPlaces, byFit } from '../docs/js/search.js';

const rank = (...a) => { const m = matchItem(...a); return m && m.rank; };
test('a match in the title: full, start, words in any order, inside a word', () => {
  assert.equal(rank('dentist', 'Dentist'), 4);
  assert.equal(rank('  Send   invoice ', 'Send invoice'), 4);
  assert.equal(rank('dent', 'Dentist'), 3);
  assert.equal(rank('invoice send', 'Send invoice'), 2);
  assert.equal(rank('voice', 'Send invoice'), 1);
  assert.equal(rank('invoice pay', 'Send invoice'), null);
  assert.equal(rank('', 'Send invoice'), null);
});
test('notes and places count too, and the result says where', () => {
  const more = [['the place', 'Smile Clinic'], ['notes', 'ask Marek']];
  assert.deepEqual(matchItem('smile clinic', 'Dentist', more), { rank: 0, where: 'the place' });
  assert.deepEqual(matchItem('marek dentist', 'Dentist', more), { rank: 0, where: 'notes' });
  assert.equal(matchItem('marek bob', 'Dentist', more), null);
  assert.equal(matchItem('m', 'Dentist', more), null); // one letter is in almost every note
  assert.deepEqual(matchItem('marek', 'Call Marek', more), { rank: 2, where: '' });
  assert.equal(matchItem('x', 'Dentist', [['notes', undefined]]), null);
});
test('accents and kinds of apostrophe do not matter', () => {
  assert.equal(rank('cafe', 'Café'), 4);
  assert.equal(rank('Příbram', 'pribram'), 4);
  assert.equal(rank("anna's birthday", 'Anna’s birthday'), 4);
});
test('the windows of Folders', () => {
  const ids = (q) => findPlaces(q).map((p) => p.id + (p.exact ? '!' : ''));
  assert.deepEqual(ids('trash'), ['trash!']);
  assert.deepEqual(ids('Settings '), ['settings!']);
  assert.deepEqual(ids('set'), ['settings']);
  assert.deepEqual(ids('backup'), ['settings']);
  assert.deepEqual(ids('goals'), ['quests']);
  for (const q of ['d', '', 'settings page', 'take out the trash']) assert.deepEqual(ids(q), [], q);
});
test('open items first, then the best match, then the date', () => {
  const list = [
    { n: 'old done', closed: true, rank: 4, day: '2026-11-01' }, { n: 'new done', closed: true, rank: 4, day: '2026-12-01' }, { n: 'no date', closed: false, rank: 3, day: '' },
    { n: 'later', closed: false, rank: 3, day: '2026-12-30' }, { n: 'soon', closed: false, rank: 3, day: '2026-12-20' }, { n: 'full', closed: false, rank: 4, day: '' },
  ];
  assert.deepEqual(list.sort(byFit).map((x) => x.n), ['full', 'soon', 'later', 'no date', 'new done', 'old done']);
});
test('several texts with the same label are searched like one, and a second search gives the same answer', () => {
  const more = [['notes', 'Café near the station'], ['notes', undefined], ['notes', 'why: rest']];
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(matchItem('cafe rest', 'Holiday', more), { rank: 0, where: 'notes' });
    assert.deepEqual(matchItem('holiday cafe', 'Holiday', more), { rank: 0, where: 'notes' });
    assert.equal(matchItem('cafe work', 'Holiday', more), null);
  }
  assert.equal(rank('cafe', 'Café'), 4); // a text that was prepared before as a note
});
test('more texts than are kept: still found', () => {
  for (let i = 0; i < 20050; i++) matchItem('x', 'Title ' + i);
  assert.equal(rank('title 3', 'Title 3'), 4); assert.equal(rank('title 20049', 'Title 20049'), 4);
});
