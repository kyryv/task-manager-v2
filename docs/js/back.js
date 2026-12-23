// The Back button (browser, phone, mouse): it closes the top layer first, and leaves the app only from the main screen.
//
// While at least one layer is open, the browser history has ONE extra entry on top of the app's own entry:
//     app  →  app + extra      Back removes the extra entry, so the page stays and hears about it (popstate).
// - Back closed one layer and another is still open (or the app asks "Discard your text?") → step forward again.
// - The last layer was closed in another way (Escape, a button) → step back, so no "empty" Back is left over.
// Browsers skip entries that a page adds without a tap or a key (Back would leave the app). So the extra entry is only
// added right after one; stepping forward and back again adds nothing.
const MARK = 'tmBack';
let layers = [];      // [is it open?, close it], the top one first
let extra = false;    // are we on the extra entry?
let going = '';       // our own step that is still on its way: 'forward' | 'back' | ''
let goingTimer = 0, queued = 0;

const top = () => layers.find(([open]) => open());
const tapped = () => !navigator.userActivation || navigator.userActivation.isActive;

function step(way) {
  going = way;
  clearTimeout(goingTimer);
  goingTimer = setTimeout(() => { going = ''; sync(); }, 600); // the browser did not move: look again
  history[way]();
}
function sync() {
  if (going) return;
  const open = !!top();
  if (open && !extra && tapped()) { history.pushState({ [MARK]: true }, ''); extra = true; }
  else if (!open && extra) step('back');
}
const later = () => { if (!queued) queued = setTimeout(() => { queued = 0; sync(); }); };

function onMove(e) {
  extra = !!(e.state && e.state[MARK]);
  const own = (going === 'forward' && extra) || (going === 'back' && !extra);
  going = ''; clearTimeout(goingTimer);
  if (own || extra) { later(); return; } // extra without our own step: the browser's Forward button
  const layer = top();
  if (!layer) return;
  layer[1]();
  if (top()) step('forward');
}

// `list` = [[isOpen, close], …], the top layer first. Call it after the sign-in, which uses the address itself.
export function initBack(list) {
  layers = list;
  extra = !!(history.state && history.state[MARK]); // the page was reloaded while a layer was open
  window.addEventListener('popstate', onMove);
  // Layers open and close in many places. All of them show, hide or add something, so watch for that.
  new MutationObserver(later).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'class', 'aria-expanded', 'data-max'] });
  for (const type of ['pointerup', 'click', 'keyup', 'input']) document.addEventListener(type, later, true);
  later();
}
