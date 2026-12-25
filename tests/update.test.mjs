import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isNewer, versionIn } from '../docs/js/update.js';

test('update: only a higher version is newer', () => {
  assert.equal(isNewer('1.0.98', '1.0.97'), true);
  assert.equal(isNewer('1.0.100', '1.0.99'), true);
  assert.equal(isNewer('1.1', '1.0.99'), true);
  assert.equal(isNewer('1.0.97', '1.0.97'), false);
  assert.equal(isNewer('1.0.96', '1.0.97'), false); // an old copy from a cache
  for (const bad of ['', undefined, 'abc', '1.0.x']) { assert.equal(isNewer(bad, '1.0.97'), false); assert.equal(isNewer('1.0.98', bad), false); }
});
test('update: reads the version from the real sw.js, and nothing from another page', () => {
  assert.match(versionIn(readFileSync(new URL('../docs/sw.js', import.meta.url), 'utf8')), /^\d+\.\d+\.\d+$/);
  assert.equal(versionIn('<!doctype html><p>404</p>'), '');
});
