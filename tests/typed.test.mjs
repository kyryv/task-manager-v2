// What people type must not get lost: links without https://, very long titles, and the steps of a repeating task.
import test from 'node:test';
import assert from 'node:assert/strict';
import { norm, normEvent, webLink, mapLink, splitTitle, completeChanges, TITLE_MAX } from '../docs/js/model.js';

const TODAY = '2026-12-25';

test('a link without https:// is completed, and the event keeps it', () => {
  for (const [typed, link] of [
    ['meet.google.com/abc-defg-hij', 'https://meet.google.com/abc-defg-hij'], ['  zoom.us/j/123?pwd=x ', 'https://zoom.us/j/123?pwd=x'],
    ['www.example.com', 'https://www.example.com'], ['example.com:8080/a', 'https://example.com:8080/a'], ['přednáška.cz', 'https://přednáška.cz'],
    ['https://meet.example.com/team', 'https://meet.example.com/team'], ['HTTP://a.cz', 'HTTP://a.cz'], ['', ''], ['   ', ''],
  ]) {
    assert.equal(webLink(typed), link, typed);
    assert.equal(normEvent({ id: 'e', title: 'Call', date: TODAY, type: 'online', link: webLink(typed) }).link, link, typed);
  }
});

test('text that is not a link is refused, not changed', () => {
  for (const typed of ['room 12', 'zoom', 'anna@example.com', 'javascript:alert(1)', 'https://', 'https://a.cz passcode 12', '10.30', 'data:text/html,x']) assert.equal(webLink(typed), null, typed);
});

test('a long title goes on in the notes, and no word is lost', () => {
  const words = Array.from({ length: 90 }, (_, i) => 'word' + i).join(' ');
  const { title, rest } = splitTitle(words);
  assert.ok(title.length <= TITLE_MAX && title.length > TITLE_MAX - 20);
  assert.equal(title + ' ' + rest, words);
  const one = 'x'.repeat(700), cut = splitTitle(one);
  assert.equal(cut.title + cut.rest, one, 'one long word');
  assert.deepEqual(splitTitle(' Milk '), { title: 'Milk', rest: '' });
  assert.deepEqual(splitTitle('y'.repeat(TITLE_MAX)), { title: 'y'.repeat(TITLE_MAX), rest: '' });
});

test('“Complete all” on a repeating task: every step is open for the next date', () => {
  const t = norm({ id: 'p', title: 'Pack', repeat: '1w', date: TODAY });
  const steps = [norm({ id: 'a', title: 'A', parent: 'p', status: 'done', closedAt: 5 }), norm({ id: 'b', title: 'B', parent: 'p' })];
  const after = new Map([t, ...steps].map((x) => [x.id, x]));
  completeChanges(t, [t, ...steps], { now: 9, today: TODAY, id: () => 'copy', withSteps: true }).forEach((x) => after.set(x.id, x));
  assert.deepEqual(['p', 'a', 'b', 'copy'].map((k) => after.get(k).status), ['active', 'active', 'active', 'done']);
  assert.equal(after.get('p').date, '2027-01-01');
});

test('“Complete all” on a normal task completes its open steps, “Only this task” does not', () => {
  const t = norm({ id: 'p', title: 'Pack' }), step = norm({ id: 'b', title: 'B', parent: 'p' }), other = norm({ id: 'c', title: 'C' });
  const ids = (withSteps) => completeChanges(t, [t, step, other], { now: 9, today: TODAY, withSteps }).map((x) => `${x.id} ${x.status} ${x.closedAt}`);
  assert.deepEqual(ids(true), ['p done 9', 'b done 9']);
  assert.deepEqual(ids(false), ['p done 9']);
});
test('a place opens in Google Maps as it was typed', () => {
  const q = (place) => new URL(mapLink(place)).searchParams.get('query');
  for (const place of ['Smile Clinic', 'Kaprova 42/14, Praha 1', 'Café “U Zlatého tygra”', 'A&B #3 = 50% + more?', 'Київ, Хрещатик 1', '50.087, 14.421', "O'Neill's <b>bar</b>", 'javascript:alert(1)']) {
    assert.equal(q(place), place);
    assert.ok(mapLink(place).startsWith('https://www.google.com/maps/search/?api=1&query='), place);
    assert.equal([...new URL(mapLink(place)).searchParams].length, 2, place);
  }
  assert.equal(q('  Main   St 5\n'), 'Main St 5');
  assert.deepEqual([mapLink(''), mapLink('   '), mapLink(undefined)], ['', '', '']);
  assert.equal(mapLink('https://maps.app.goo.gl/abc123'), 'https://maps.app.goo.gl/abc123');
  assert.doesNotThrow(() => mapLink('half an emoji \ud83d'));
});
