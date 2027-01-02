// Keyboard focus. A redraw replaces the elements of the panels, so the browser forgets where the focus was.
// remember() notes the element and the rows around it; giveBack() finds the same item again, or the next one.

// The list was `before` and the focus was on number `at`. `now` = what is there after the redraw.
// The item itself, else the first one after it that is still there, else the last one before it, else ''.
export function follower(before, at, now) {
  const has = (k) => now.includes(k);
  return before.slice(at).find(has) || before.slice(0, at).reverse().find(has) || '';
}

const ROW = '[data-kbclick]';
const PASSING = ['s', 'e', 'final', 'on', 'prev']; // these change without the item being another one
const keyOf = (el) => {
  if (el.id) return '#' + el.id;
  const d = Object.entries(el.dataset).filter(([k]) => !PASSING.includes(k)).map(([k, v]) => k + '=' + v).join('&');
  return d && el.tagName + ':' + d;
};
const isDone = (row) => row.classList.contains('done');
const panelOf = (el) => el && el.closest && el.closest('.panel');

export function remember(el = document.activeElement) {
  const panel = panelOf(el);
  if (!panel) return { el };
  const rows = [...panel.querySelectorAll(ROW)], row = el.closest(ROW);
  return { el, panel, key: keyOf(el), rows: rows.map(keyOf), at: rows.indexOf(row), done: !!row && isDone(row),
    // in a row: the round button, another button, or the row itself
    part: !row || row === el ? '' : el.classList.contains('check') ? '.check' : 'button', ring: el.matches(':focus-visible') };
}
// → true if something has the focus now
export function giveBack(was) {
  if (!was || !was.el) return false;
  if (was.el.isConnected) { if (document.activeElement !== was.el) was.el.focus({ preventScroll: true }); return true; }
  if (!was.panel || !was.ring) return false; // the mouse does not need a place, and a ring would only surprise
  const all = [...was.panel.querySelectorAll(ROW)], keys = all.map(keyOf);
  let to = null;
  if (was.at < 0) to = was.key && [...was.panel.querySelectorAll('button, input, a[href], [tabindex]')].find((x) => keyOf(x) === was.key && x.getClientRects().length);
  else {
    // A completed task moves to the done tasks. The next one is what the user wants then.
    const left = keys.filter((k, i) => k !== was.rows[was.at] || isDone(all[i]) === was.done);
    const k = follower(was.rows, was.at, left), row = k && all[keys.indexOf(k)];
    to = row && ((was.part && row.querySelector(was.part)) || row);
  }
  to = to || was.panel.querySelector('.whead button') || was.panel;
  to.focus({ preventScroll: true });
  if (to !== was.panel) to.scrollIntoView({ block: 'nearest' });
  return true;
}
// Draw the panels and keep the focus where it was.
export function keepingFocus(draw) {
  const el = document.activeElement;
  if (!panelOf(el)) { draw(); return; }
  const was = remember(el);
  draw();
  const now = document.activeElement;
  if (now === document.body || !now || !now.isConnected) giveBack(was);
}
// Enter in an editor: does it leave this field? Notes keep it for a new line, and boxes, lists and buttons have their own use for it.
const OWN_ENTER = ['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'color', 'range'];
export const leavesOnEnter = ({ tagName, type = '', title = false }) => (tagName === 'TEXTAREA' ? title : tagName === 'INPUT' && !OWN_ENTER.includes(type));
// A row is a list item that also reacts to keys: screen readers say so.
export const sayKeys = () => document.querySelectorAll('#grid [data-kbclick]:not([aria-description])').forEach((x) => x.setAttribute('aria-description', 'Enter opens, up and down arrows move'));
// Up and down between the rows of a panel.
export function nextRow(el, step) {
  const row = el.closest?.(ROW), panel = panelOf(row); if (!panel) return false;
  const all = [...panel.querySelectorAll(ROW)].filter((x) => x.getClientRects().length), to = all[all.indexOf(row) + step];
  if (to) { to.focus({ preventScroll: true }); to.scrollIntoView({ block: 'nearest' }); }
  return true;
}
// ?v=1.0.135 (sw.js checks it)
