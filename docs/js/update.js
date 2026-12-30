// "A new version is ready": a line above the bar. It stays until the user reloads, because an old tab knows less about
// the data than a new one. The app looks for a new version every hour, when a sleeping tab wakes up, when the connection
// comes back, and when the service worker changes.
const MINE = new URL(import.meta.url).searchParams.get('v') || '';
const HOUR = 60 * 60 * 1000, PAUSE = 5 * 60 * 1000;

// '1.0.100' is newer than '1.0.99'. Anything that is not a version is not newer.
export function isNewer(live, mine) {
  const parts = (v) => (/^\d+(\.\d+)*$/.test(v || '') ? v.split('.').map(Number) : null);
  const a = parts(live), b = parts(mine);
  if (!a || !b) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return false;
}
// The version in the text of sw.js, or ''.
export const versionIn = (text) => (/^const VERSION = '([\d.]+)';/m.exec(text) || [])[1] || '';

// beforeReload() saves what is typed. unsaved() = something is still on its way to the database.
export function initUpdate({ beforeReload, unsaved }) {
  const line = document.getElementById('newVersion'), text = line.querySelector('span'), btn = line.querySelector('button');
  let last = Date.now(), worker = null; // the page itself has just been loaded
  const look = async (now = false) => {
    if (!line.hidden || (!now && Date.now() - last < PAUSE)) return;
    last = Date.now();
    if (worker) worker.update().catch(() => {});
    try {
      const res = await fetch('sw.js', { cache: 'no-cache' });
      if (!res.ok || !isNewer(versionIn(await res.text()), MINE)) return;
      line.hidden = false;
      text.textContent = 'A new version of the app is ready.'; // after "hidden", so that a screen reader says it
    } catch { /* offline: later */ }
  };
  btn.addEventListener('click', async () => {
    btn.disabled = true; btn.textContent = 'Saving…';
    beforeReload();
    // Wait before the first look: what the editors save when they close is not in the list at once.
    for (let i = 0; i < 50; i++) { await new Promise((r) => setTimeout(r, 100)); if (!unsaved()) break; }
    btn.disabled = false; btn.textContent = 'Reload'; // the browser asks first if something is still not saved
    navigator.serviceWorker?.controller?.postMessage('newest'); // sw.js: do not give up on a slow connection
    location.reload();
  });
  setInterval(() => look(true), HOUR);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
  window.addEventListener('focus', () => look());
  window.addEventListener('online', () => look(true));

  // Install / offline (Phase 7). A new worker takes over on its own.
  if (!('serviceWorker' in navigator) || !(location.protocol === 'https:' || location.hostname === 'localhost')) return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    worker = reg;
    // v1 may have cleared this site's other caches: ask the worker to refill ours if it is gone.
    navigator.serviceWorker.ready.then((r) => r.active && r.active.postMessage('refill'));
  }).catch(() => {});
  // Also after a normal reload, when this page is already the new one: look() compares the versions.
  navigator.serviceWorker.addEventListener('controllerchange', () => look(true));
}
// ?v=1.0.132 (sw.js checks it)
