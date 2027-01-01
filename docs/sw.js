// Service worker: lets v2 be installed and open without a connection.
// The app's own files have the version in their address (?v=…): they never change, so they come from the cache, at once.
// The page itself: from the network, so a new version shows at the next start. If there is no answer within 2 seconds, or no
// connection, it comes from the cache. A new version is then loaded in the background, and update.js offers "Reload".
// GitHub ignores the ?v=…: just after a release it can still send the old file for a new address. So a file is only kept if
// its text has the version of this worker (every file has it), and the cache is only ever filled as a whole.
// Firebase's SDK and the font: cache first (versioned files that never change).
// Firebase's database and sign-in traffic is never touched; Firestore keeps its own offline copy.
//
// v1 (kyryv.github.io/task-manager/) shares this site's cache storage, and when v1 updates it deletes every cache
// that is not its own — including this one. So: only caches starting with "tm2-" are ever deleted here, and the
// page asks this worker to refill the cache whenever it is missing.
const VERSION = '1.0.134';
const CACHE = 'tm2-' + VERSION;
const JS = ['actions', 'app', 'backup', 'cmdbar', 'day', 'demo', 'dnd', 'draw', 'editor', 'edmenu', 'eventeditor', 'focus', 'folders', 'goaleditor', 'goals-model', 'goals',
  'help', 'helpers', 'icons', 'jobs', 'kinds', 'layout', 'leaving', 'lookup', 'merge', 'model', 'needs', 'needview', 'openmark', 'panels', 'parse', 'placelink', 'reminders-model', 'reminders', 'search', 'series', 'sheet', 'state', 'stepfield', 'steps', 'store', 'sync', 'toast', 'undo', 'ui', 'timepick', 'shark', 'hamster', 'decode', 'back', 'swipe', 'sortspot', 'update', 'watch'];
const SHELL = [
  './', 'index.html', `css/tokens.css?v=${VERSION}`, `css/app.css?v=${VERSION}`, `firebase-config.js?v=${VERSION}`, 'manifest.webmanifest', 'icon.svg',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  ...JS.map((f) => `js/${f}.js?v=${VERSION}`),
];
const SDK = ['firebase-app', 'firebase-auth', 'firebase-firestore'].map((f) => `https://www.gstatic.com/firebasejs/10.14.1/${f}.js`);

const PATIENCE = 2000, AFTER_RELOAD = 20000; // ms to wait for the page
let newest = 0; // until this time the page has just asked for the new version

async function load(u) {
  const res = await fetch(u, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${u}: ${res.status}`);
  const text = await res.clone().text(); // read every file, icons too: a few unread ones block all other downloads of a worker
  if (/(^\.\/|\.html|\.(js|css)\?v=[\d.]+)$/.test(u) && !text.includes('?v=' + VERSION)) throw new Error(u + ': not version ' + VERSION);
  return res;
}
async function fill() {
  const files = await Promise.all(SHELL.map(load)); // one that fails: nothing is kept, and the browser tries again later
  const c = await caches.open(CACHE);
  await Promise.all(files.map((res, i) => c.put(SHELL[i], res)));
  await Promise.all(SDK.map((u) => c.add(u).catch(() => {})));
}
const complete = () => Promise.all(SHELL.map((u) => caches.match(u, { cacheName: CACHE }))).then((all) => all.every(Boolean));

self.addEventListener('install', (e) => { e.waitUntil(fill().then(() => self.skipWaiting())); });
// The cache of the version before stays: a tab that is still open, or just opening, may need its files.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tm2-') && k !== CACHE).slice(0, -1).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => {
  if (e.data === 'refill') e.waitUntil(complete().then((ok) => (ok ? null : fill())).catch(() => {}));
  if (e.data === 'newest') newest = Date.now() + AFTER_RELOAD; // "Reload" was pressed: wait longer for the new page
});

async function page(req) {
  const live = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' });
  live.catch(() => {}); // handled below
  const kept = await caches.match('index.html', { cacheName: CACHE });
  if (!kept) return live;
  const wait = Date.now() < newest ? AFTER_RELOAD : PATIENCE;
  return Promise.race([live.then((res) => (res.ok ? res : kept), () => kept), new Promise((r) => { setTimeout(() => r(kept), wait); })]);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const own = url.origin === self.location.origin && url.pathname.startsWith(new URL(self.registration.scope).pathname);
  const sdk = url.origin === 'https://www.gstatic.com' && url.pathname.startsWith('/firebasejs/');
  const fonts = url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com';
  if (!own && !sdk && !fonts) return;
  const put = (res) => { if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return res; };
  if (sdk || fonts) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then(put)));
    return;
  }
  if (req.mode === 'navigate' && /\/(index\.html)?$/.test(url.pathname)) { e.respondWith(page(req)); return; }
  // "no-cache": ask GitHub whether the file changed instead of reusing the browser's 10-minute copy.
  const live = () => fetch(req.mode === 'navigate' ? req.url : new Request(req, { cache: 'no-cache' }));
  if (/^\?v=[\d.]+$/.test(url.search)) { // own cache first: it is checked. The others are for a tab with another version
    e.respondWith(caches.match(req, { cacheName: CACHE }).then((hit) => hit || caches.match(req)).then((hit) => hit || live()));
    return;
  }
  e.respondWith(live().catch(() => caches.match(req).then((hit) => hit || Response.error())));
});
