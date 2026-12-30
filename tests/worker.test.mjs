// sw.js: what comes from the cache, what from the network, and that a wrong or incomplete set of files is never kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync(new URL('../docs/sw.js', import.meta.url), 'utf8');
const V = /const VERSION = '([^']+)'/.exec(code)[1], HOME = 'https://x.test/app/';
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

// A worker with its own caches and network. net(url) → text, a number (status), or a promise. The clock of setTimeout runs 100 × faster.
function world(net) {
  const store = new Map(), on = {}, asked = [];
  const abs = (r) => new URL(typeof r === 'string' ? r : r.url, HOME).href;
  const box = (name) => ({ match: async (r) => store.get(name)?.get(abs(r))?.clone(), put: async (r, res) => { store.get(name).set(abs(r), res); }, keys: async () => [...store.get(name).keys()].map((url) => ({ url })), add: async (u) => { store.get(name).set(abs(u), await fetchIt(u)); } });
  const caches = {
    open: async (n) => { if (!store.has(n)) store.set(n, new Map()); return box(n); }, has: async (n) => store.has(n), keys: async () => [...store.keys()], delete: async (n) => store.delete(n),
    match: async (r, o = {}) => { for (const n of o.cacheName ? [o.cacheName] : store.keys()) { const hit = await box(n).match(r); if (hit) return hit; } return undefined; },
  };
  async function fetchIt(r) { const u = abs(r); asked.push(u); const a = await net(u); if (a === undefined) throw new TypeError('offline'); return typeof a === 'number' ? new Response('', { status: a }) : new Response(a); }
  const self = { addEventListener: (t, f) => { on[t] = f; }, skipWaiting: async () => { self.skipped = true; }, clients: { claim: async () => {} }, location: new URL(HOME + 'sw.js'), registration: { scope: HOME } };
  class Req { constructor(r) { Object.assign(this, { url: abs(r), method: 'GET', mode: r.mode || 'cors' }); } }
  vm.runInNewContext(code, { self, caches, fetch: fetchIt, URL, Response, Request: Req, Promise, Date, Error, setTimeout: (f, ms) => setTimeout(f, ms / 100) });
  const wait = (type, data) => { let p; on[type]({ ...data, waitUntil: (x) => { p = x; } }); return p; };
  const get = (u, mode = 'cors') => { let p; on.fetch({ request: { url: abs(u), method: 'GET', mode }, respondWith: (x) => { p = x; } }); return p; };
  return { store, asked, self, wait, get, names: () => [...store.keys()], text: async (...a) => (await get(...a)).text() };
}
const good = (u) => (u.startsWith(HOME) ? `new ${u.slice(HOME.length)} ?v=${V}` : 'sdk');

test('worker: installs a complete, checked set', async () => {
  const w = world(good); await w.wait('install');
  assert.ok(w.self.skipped); assert.deepEqual(w.names(), ['tm2-' + V]);
  assert.ok(w.store.get('tm2-' + V).size > 55);
});
test('worker: one old, missing or unreachable file: nothing is kept, the old worker goes on', async () => {
  for (const [file, bad] of [['js/merge.js?v=' + V, 'old text ?v=1.0.5'], ['index.html', 'old page ?v=1.0.5'], ['./', 'old page'], ['css/app.css?v=' + V, 'x'], ['firebase-config.js?v=' + V, 'x'], ['js/app.js?v=' + V, 404], ['js/app.js?v=' + V, undefined], ['icon.svg', 500]]) {
    const w = world((u) => (u === new URL(file, HOME).href ? bad : good(u)));
    await assert.rejects(w.wait('install'), undefined, file); assert.ok(!w.self.skipped); assert.deepEqual(w.names(), [], file);
  }
});
test('worker: every download is read to its end, so that none blocks the others', async () => {
  let unread = 0, over = false; // like the browser: at most 3 downloads at a time, and one counts until it is read
  const w = world(async (u) => { while (unread >= 3 && !over) await tick(1); unread++; return new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(good(u))); }, pull(c) { unread--; c.close(); } }, { highWaterMark: 1 }); });
  await Promise.race([w.wait('install'), tick(3000).then(() => { over = true; assert.fail('blocked'); })]); assert.ok(w.self.skipped);
});
test('worker: files with a version come from the cache and are not asked for', async () => {
  const w = world(good); await w.wait('install'); w.asked.length = 0;
  assert.equal(await w.text('js/app.js?v=' + V), `new js/app.js?v=${V} ?v=${V}`); assert.deepEqual(w.asked, []);
});
test('worker: a file of a newer version comes from the network, and never from another version', async () => {
  let on = true; const w = world((u) => (on ? good(u) : undefined)); await w.wait('install'); w.asked.length = 0;
  await w.text('js/app.js?v=9.9.9'); assert.equal(w.asked.length, 1);
  assert.equal(w.store.get('tm2-' + V).has(HOME + 'js/app.js?v=9.9.9'), false);
  on = false; await assert.rejects(w.get('js/app.js?v=9.9.9'));
});
test('worker: its own checked file wins over an unchecked one in an older cache', async () => {
  const w = world(good); w.store.set('tm2-0.9', new Map([[`${HOME}js/app.js?v=${V}`, new Response('wrong')], [HOME + 'js/app.js?v=0.9', new Response('old')]]));
  await w.wait('install');
  assert.match(await w.text('js/app.js?v=' + V), /^new/); assert.equal(await w.text('js/app.js?v=0.9'), 'old'); // a tab that is still open
});
test('worker: the page comes from the network if that answers in time', async () => {
  let page = null; const w = world((u) => (page !== null && u.startsWith(HOME + '?') ? page : good(u))); await w.wait('install');
  page = 'newer page'; assert.equal(await w.text('?demo', 'navigate'), 'newer page');
  page = tick(5).then(() => 'newer page'); assert.equal(await w.text('?demo', 'navigate'), 'newer page');
});
test('worker: no answer, an error or no connection: the page from the cache', async () => {
  let page; const w = world((u) => (u.startsWith(HOME + '?') ? page : good(u))); await w.wait('install');
  for (const bad of [new Promise(() => {}), 500, 404, undefined]) { page = bad; assert.match(await w.text('?demo', 'navigate'), /^new index\.html/); }
});
test('worker: after "Reload" it waits longer', async () => {
  let page; const w = world((u) => (u.startsWith(HOME + '?') ? page : good(u))); await w.wait('install');
  page = tick(60).then(() => 'newer page'); assert.match(await w.text('?demo', 'navigate'), /^new index/);
  w.wait('message', { data: 'newest' }); page = tick(60).then(() => 'newer page'); assert.equal(await w.text('?demo', 'navigate'), 'newer page');
});
test('worker: nothing is kept yet: the network, however long it takes', async () => {
  const w = world((u) => tick(40).then(() => 'page ' + u)); assert.match(await w.text('?demo', 'navigate'), /^page/);
});
test('worker: other caches of this site stay, and one older version', async () => {
  const w = world(good); ['tasks-v1', 'tm2-1', 'tm2-2', 'tm2-3'].forEach((n) => w.store.set(n, new Map()));
  await w.wait('install'); await w.wait('activate'); assert.deepEqual(w.names(), ['tasks-v1', 'tm2-3', 'tm2-' + V]);
});
test('worker: "refill" repairs a missing or incomplete cache, and leaves a complete one alone', async () => {
  const w = world(good); await w.wait('install'); const n = w.store.get('tm2-' + V).size;
  w.asked.length = 0; await w.wait('message', { data: 'refill' }); assert.equal(w.asked.length, 0);
  w.store.clear(); w.store.set('tm2-' + V, new Map([['https://fonts.gstatic.com/a', new Response('')]])); // version 1 deleted it, then a font came back
  await w.wait('message', { data: 'refill' }); assert.equal(w.store.get('tm2-' + V).size, n + 1);
});
test('worker: sw.js itself never comes from the cache while there is a connection', async () => {
  let on = true; const w = world((u) => (on ? good(u) : undefined)); await w.wait('install'); w.asked.length = 0;
  await w.text('sw.js'); assert.deepEqual(w.asked, [HOME + 'sw.js']);
  on = false; assert.equal((await w.get('sw.js')).type, 'error');
});
