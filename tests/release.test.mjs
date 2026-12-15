// Release checks: every file the app loads is in the offline cache list, with the same version everywhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const sw = readFileSync('docs/sw.js', 'utf8');
const html = readFileSync('docs/index.html', 'utf8');
const version = sw.match(/const VERSION = '([^']+)'/)[1];

test('index.html and every module use the worker version', () => {
  for (const m of html.matchAll(/\?v=([\d.]+)/g)) assert.equal(m[1], version, 'index.html');
  for (const f of readdirSync('docs/js')) {
    const src = readFileSync('docs/js/' + f, 'utf8');
    for (const m of src.matchAll(/\.js\?v=([\d.]+)/g)) assert.equal(m[1], version, f);
  }
});
test('every module is cached for offline use', () => {
  const list = JSON.parse(sw.match(/const JS = (\[[^\]]+\])/)[1].replace(/'/g, '"'));
  const files = readdirSync('docs/js').filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3));
  assert.deepEqual([...list].sort(), files.sort());
});
test('the manifest is valid and its icons exist', () => {
  const m = JSON.parse(readFileSync('docs/manifest.webmanifest', 'utf8'));
  assert.equal(m.display, 'standalone');
  m.icons.forEach((i) => assert.ok(readFileSync('docs/' + i.src).length > 100, i.src));
});
