// A pretended world for the tests of saving: one database (Server), devices with the real modules of the app, and a clock
// that only moves when the test says so. Nothing here knows the app, except the names of its files.
import { register } from 'node:module';
import { readFileSync } from 'node:fs';

register('./hooks.mjs', import.meta.url);
globalThis.__devices = {};
const copy = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const settle = () => new Promise((r) => setImmediate(r)); // everything that waits for a promise has run

export function random(seed) { // the same numbers for the same seed
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
class Clock {
  constructor(start) { this.now = start; this.list = []; this.n = 0; }
  add(f, ms = 0, every = 0) { this.list.push({ id: ++this.n, at: this.now + Math.max(0, ms), f, every }); return this.n; }
  drop(id) { this.list = this.list.filter((t) => t.id !== id); }
  async run(ms) {
    const end = this.now + ms;
    await settle();
    for (;;) {
      const next = this.list.filter((t) => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!next) break;
      this.now = Math.max(this.now, next.at);
      if (next.every) next.at += next.every; else this.drop(next.id);
      next.f(); await settle();
    }
    this.now = end;
  }
}

/* ---------- the database ---------- */
const plain = (v) => v && typeof v === 'object' && !Array.isArray(v) && !v.__op;
function merged(old, data, merge) {
  const out = merge ? { ...old } : {};
  Object.entries(data).forEach(([k, v]) => {
    const c = (old || {})[k];
    if (v && v.__op === 'delete') delete out[k];
    else if (v && v.__op === 'inc') out[k] = (typeof c === 'number' ? c : 0) + v.by;
    else if (v && v.__op === 'union') out[k] = [...(Array.isArray(c) ? c : []), ...v.list.filter((x) => !(c || []).some((y) => JSON.stringify(x) === JSON.stringify(y)))];
    else if (v && v.__op === 'remove') out[k] = (Array.isArray(c) ? c : []).filter((y) => !v.list.some((x) => JSON.stringify(x) === JSON.stringify(y)));
    else out[k] = merge && plain(v) && plain(c) ? merged(c, v, true) : v;
  });
  return out;
}
const put = (docs, ops) => { ops.forEach(({ path, data, merge }) => { if (data) docs.set(path, merged(docs.get(path), data, merge)); else docs.delete(path); }); return docs; };
const failure = (code) => Object.assign(new Error(code), { code });

export class Server {
  docs = new Map([['allowed/me@example.com', {}]]);
  clients = new Set();
  log = []; // every job that was stored
  refuse = () => ''; // (ops) → code of the refusal
  take(ops) {
    const code = ops.length > 500 ? 'invalid-argument' : this.refuse(ops);
    if (code) throw failure(code);
    this.log.push(copy(ops)); put(this.docs, ops);
    this.clients.forEach((c) => c.later(() => c.pull()));
  }
  // The records of a collection: { id: data }
  all(name) { return Object.fromEntries([...this.docs].filter(([p]) => p.startsWith(`users/u/${name}/`)).map(([p, d]) => [p.split('/').at(-1), copy(d)])); }
}
// What the library keeps on a device: the last known records, and the jobs that the server does not have yet.
class Client {
  cache = new Map(); waiting = []; listeners = new Set(); online = true; synced = false; slow = 40; sending = false; broken = new Set();
  constructor(server, clock, rnd) { Object.assign(this, { server, clock, rnd }); server.clients.add(this); }
  later(f) { this.clock.add(f, 5 + Math.floor(this.rnd() * this.slow)); }
  view() { return this.waiting.reduce((docs, job) => put(docs, job.ops), new Map(this.cache)); }
  pull() { if (!this.online) return; this.cache = new Map([...this.server.docs].map(([p, d]) => [p, copy(d)])); this.synced = true; this.emit(); }
  connect(on) { this.online = on; this.synced = false; if (on) { this.later(() => this.pull()); this.send(); } else this.emit(); }
  commit(ops) {
    return new Promise((ok, no) => { this.waiting.push({ ops, ok, no }); this.clock.add(() => this.emit()); this.send(); });
  }
  send() { // one after the other, as in Firestore
    if (this.sending || !this.online || !this.waiting.length) return;
    this.sending = true;
    this.later(() => {
      this.sending = false;
      if (!this.online) return;
      const job = this.waiting[0];
      let tell = job.ok, code = null;
      try { this.server.take(job.ops); } catch (e) { tell = job.no; code = e; }
      this.waiting.shift();
      const show = () => { if (code) this.emit(); else this.pull(); };
      if (this.rnd() < 0.5) { tell(code); this.clock.add(show); } else { show(); tell(code); } // Firestore promises no order
      this.send();
    });
  }
  snap(ref) {
    const docs = this.view(), meta = (p) => ({ fromCache: !(this.online && this.synced), hasPendingWrites: this.waiting.some((j) => j.ops.some((o) => o.path === p || o.path.startsWith(p + '/'))) });
    const one = (p) => ({ id: p.split('/').at(-1), exists: () => docs.has(p), data: () => copy(docs.get(p)), metadata: meta(p) });
    if (!ref.list) return one(ref.path);
    const list = [...docs.keys()].filter((p) => p.startsWith(ref.path + '/') && !p.slice(ref.path.length + 1).includes('/')).sort().map(one);
    return { docs: list, metadata: meta(ref.path) };
  }
  listen(ref, next, error) {
    const l = { ref, next, error, text: null, docs: null }; this.listeners.add(l);
    this.clock.add(() => { if (this.broken.has(ref.path.split('/').at(-1))) this.lose(l); else this.tell(l); });
    if (this.online && !this.synced) this.later(() => this.pull());
    return () => this.listeners.delete(l);
  }
  lose(l) { if (this.listeners.delete(l)) l.error(failure('permission-denied')); }
  // These lists cannot be read from now on ([] = all can)
  break(names) { this.broken = new Set(names); [...this.listeners].forEach((l) => { if (this.broken.has(l.ref.path.split('/').at(-1))) this.lose(l); }); }
  tell(l) {
    if (!this.listeners.has(l)) return;
    const s = this.snap(l.ref), docs = JSON.stringify(s.docs ? s.docs.map((d) => [d.id, d.data()]) : s.data()), text = docs + JSON.stringify([s.metadata, s.docs && s.docs.map((d) => d.metadata)]);
    if (text === l.text || (!this.synced && this.online && !this.cache.size && !this.waiting.length)) return; // nothing new, or nothing known yet
    const changed = docs !== l.docs; l.text = text; l.docs = docs;
    l.next(Object.assign(s, { docChanges: () => (changed ? [1] : []) }));
  }
  emit() { [...this.listeners].forEach((l) => this.tell(l)); }
  get(ref, server = false) {
    if (this.broken.has(ref.path.split('/').at(-1))) throw failure('permission-denied');
    if (!this.online && (server || ref.path.startsWith('allowed/'))) throw failure('unavailable');
    if (this.online && !this.synced) { this.cache = new Map([...this.server.docs].map(([p, d]) => [p, copy(d)])); }
    return this.snap(ref);
  }
}

/* ---------- devices ---------- */
let worlds = 0;
export class World {
  constructor({ seed = 1, start = new Date('2026-12-15T10:00:00').getTime(), app = new URL('../../docs/js/', import.meta.url).href } = {}) {
    Object.assign(this, { n: ++worlds, seed, app, clock: new Clock(start), server: new Server(), devices: [] });
    this.version = /VERSION = '([\d.]+)'/.exec(readFileSync(new URL('../sw.js', app), 'utf8'))[1]; // the modules import each other with it
  }
  run(ms) { return this.clock.run(ms); }
  // A device on which the app runs. `from`: the same device after a new start of the app: its storage is still there.
  async device(name, { from = null, online = true } = {}) {
    const clock = this.clock, rnd = random(this.seed * 1000 + this.devices.length), id = `${this.n}-${name}-${this.devices.length}`;
    const store = from ? from.store : new Map(), on = {}, els = {};
    const client = from ? from.client : new Client(this.server, clock, rnd);
    if (from) { client.listeners.clear(); client.waiting.forEach((j) => { j.ok = j.no = () => {}; j.orphan = true; }); if (client.online !== online) client.connect(online); } else if (!online) client.online = false;
    const NativeDate = Date;
    class DeviceDate extends NativeDate { constructor(...a) { if (a.length) super(...a); else super(clock.now); } static now() { return clock.now; } }
    const ownMath = Object.defineProperties({}, Object.getOwnPropertyDescriptors(Math)); Object.defineProperty(ownMath, 'random', { value: rnd });
    const el = () => ({ hidden: false, textContent: '', style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {} });
    const d = { id, name, client, store, account: { uid: 'u', email: 'me@example.com', displayName: 'Me' },
      localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { if (!d.closed) store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } },
      navigator: { get onLine() { return client.online; } }, location: { reload() {} },
      document: { documentElement: { dataset: {} }, getElementById: (x) => (x.startsWith('gate') ? (els[x] ??= el()) : null), querySelector: () => null, addEventListener() {} },
      setTimeout: (f, ms) => clock.add(() => { if (!d.closed) f(); }, ms), clearTimeout: (t) => clock.drop(t), setInterval: () => 0, clearInterval() {},
      requestAnimationFrame: (f) => clock.add(() => { if (!d.closed) f(); }, 16),
      addEventListener: (type, f) => { (on[type] ??= new Set()).add(f); }, removeEventListener: (type, f) => { on[type]?.delete(f); },
      Date: DeviceDate, Math: ownMath,
      connect(yes) { client.connect(yes); [...(on[yes ? 'online' : 'offline'] || [])].forEach((f) => f()); },
      close() { d.closed = true; client.listeners.clear(); },
      load: (file) => import(new URL(`${file}.js?v=${this.version}&d=${id}`, this.app).href),
    };
    globalThis.__devices[id] = d; this.devices.push(d);
    if (!store.has('tm2.prefs')) store.set('tm2.prefs', JSON.stringify({ 'backupAsked.u': true }));
    d.gate = (x) => els[x];
    return d;
  }
}
