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
test('every script and style has the version in its text: sw.js keeps no file without it', () => {
  const files = [...readdirSync('docs/js').map((f) => 'js/' + f), ...readdirSync('docs/css').map((f) => 'css/' + f), 'firebase-config.js', 'index.html'].filter((f) => /\.(js|css|html)$/.test(f));
  for (const f of files) {
    const marks = [...readFileSync('docs/' + f, 'utf8').matchAll(/\?v=([\d.]+)/g)].map((m) => m[1]);
    assert.ok(marks.length && marks.every((v) => v === version), f);
  }
});
test('the manifest is valid and its icons exist', () => {
  const m = JSON.parse(readFileSync('docs/manifest.webmanifest', 'utf8'));
  assert.equal(m.display, 'standalone');
  m.icons.forEach((i) => assert.ok(readFileSync('docs/' + i.src).length > 100, i.src));
});
test('every name a module imports exists', () => {
  const src = Object.fromEntries(readdirSync('docs/js').map((f) => [f, readFileSync('docs/js/' + f, 'utf8')])), has = {};
  // "export const A = 1, B = 2" has two names
  for (const f in src) has[f] = new Set([...src[f].matchAll(/^export (?:async )?(?:function|const|let|class) (.*)/gm)].flatMap((m) => [m[1].match(/^\w+/)[0], ...[...m[1].matchAll(/, (\w+) = /g)].map((x) => x[1])]));
  for (const f in src) for (const m of src[f].matchAll(/import \{([^}]*)\} from '\.\/([\w-]+\.js)/g)) {
    for (const n of m[1].split(',').map((x) => x.trim().split(' as ')[0]).filter(Boolean)) assert.ok(has[m[2]].has(n), `${f}: ${m[2]} has no ${n}`);
  }
});
