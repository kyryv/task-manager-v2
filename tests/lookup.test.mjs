import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// the store with the same address as in lookup.js, or Node would load a second, empty one
const { state } = await import('../docs/js/' + readFileSync('docs/js/lookup.js', 'utf8').match(/'\.\/(state\.js[^']*)'/)[1]);
const { canNest, childrenOf, depthOf, descendants, folderIds, isInside, taskById } = await import('../docs/js/lookup.js');

// work › clients › anna, and uni on its own
const F = (id, parent = '') => ({ id, parent, name: id });
test('folders inside folders', () => {
  state.folders = [F('work'), F('clients', 'work'), F('anna', 'clients'), F('uni')];
  assert.deepEqual(childrenOf('').map((f) => f.id), ['work', 'uni']);
  assert.deepEqual(['work', 'clients', 'anna'].map(depthOf), [0, 1, 2]);
  assert.deepEqual(descendants('work'), ['clients', 'anna']);
  assert.deepEqual([...folderIds('clients')], ['clients', 'anna']);
  assert.ok(isInside('anna', 'work') && isInside('work', 'work') && !isInside('work', 'anna') && !isInside('gone', 'work'));
});
test('three levels at most, and never into itself', () => {
  state.folders = [F('work'), F('clients', 'work'), F('anna', 'clients'), F('uni')];
  assert.ok(canNest('uni', 'clients'), 'the third level');
  assert.ok(!canNest('uni', 'anna'), 'a fourth level');
  assert.ok(canNest('clients', 'uni'), 'two levels fit into a top folder');
  assert.ok(!canNest('work', 'uni'), 'three levels do not');
  assert.ok(!canNest('work', 'anna') && !canNest('work', 'work'));
  assert.ok(canNest('anna', ''), 'the top level always works');
  assert.ok(canNest('', 'clients') && !canNest('', 'anna'), 'a new folder');
});
test('folders that contain each other do not stop the app', () => {
  state.folders = [F('a', 'b'), F('b', 'a')];
  assert.deepEqual([...folderIds('a')], ['a', 'b']);
});
test('nothing with this id', () => { state.tasks = [{ id: 'x' }]; assert.equal(taskById('x').id, 'x'); assert.equal(taskById('y'), undefined); });
