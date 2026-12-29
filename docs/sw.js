// Service worker: lets v2 be installed and open without a connection.
// The app's own files: network first (updates show on the next reload), the cache when offline.
// Firebase's SDK and the font: cache first (versioned files that never change).
// Firebase's database and sign-in traffic is never touched; Firestore keeps its own offline copy.
//
// v1 (kyryv.github.io/task-manager/) shares this site's cache storage, and when v1 updates it deletes every cache
// that is not its own — including this one. So: only caches starting with "tm2-" are ever deleted here, and the
// page asks this worker to refill the cache whenever it is missing.
const VERSION = '1.0.129';
const CACHE = 'tm2-' + VERSION;
const JS = ['actions', 'app', 'backup', 'cmdbar', 'day', 'demo', 'dnd', 'draw', 'editor', 'edmenu', 'eventeditor', 'focus', 'folders', 'goaleditor', 'goals-model', 'goals',
  'help', 'helpers', 'icons', 'jobs', 'layout', 'leaving', 'lookup', 'merge', 'model', 'needs', 'needview', 'panels', 'parse', 'reminders-model', 'reminders', 'search', 'series', 'state', 'store', 'sync', 'toast', 'undo', 'ui', 'timepick', 'shark', 'hamster', 'decode', 'back', 'swipe', 'sortspot', 'update', 'watch'];
const SHELL = [
  './', 'index.html', `css/tokens.css?v=${VERSION}`, `css/app.css?v=${VERSION}`, 'firebase-config.js', 'manifest.webmanifest', 'icon.svg',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  ...JS.map((f) => `js/${f}.js?v=${VERSION}`),
];
const SDK = ['firebase-app', 'firebase-auth', 'firebase-firestore'].map((f) => `https://www.gstatic.com/firebasejs/10.14.1/${f}.js`);

const fill = () => caches.open(CACHE).then((c) => c.addAll(SHELL).then(() => Promise.all(SDK.map((u) => c.add(u).catch(() => {})))));

self.addEventListener('install', (e) => { e.waitUntil(fill().then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tm2-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => {
  if (e.data === 'refill') e.waitUntil(caches.has(CACHE).then((ok) => (ok ? null : fill())));
});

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
  // "no-cache": ask GitHub whether the file changed instead of reusing the browser's 10-minute copy.
  const fresh = req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(new Request(req, { cache: 'no-cache' }));
  e.respondWith(fresh.then(put).catch(() => caches.match(req).then((hit) => hit
    || (req.mode === 'navigate' ? caches.match('index.html', { ignoreSearch: true }).then((h) => h || caches.match('./')) : caches.match(req, { ignoreSearch: true })))));
});
