// The message after an action. With Undo it stays for 8 seconds; Ctrl+Z works longer (actions.js, undo.js).
// Swipe it to the left or right to put it away early; the change stays, and Ctrl+Z still works.
// An optional second button offers a follow-up (e.g. "Complete the main task").
import { swipeStep } from './swipe.js?v=1.0.113';

const box = document.getElementById('toast');
const msg = document.getElementById('toastMsg');
const btn = document.getElementById('toastUndo');
const more = document.getElementById('toastExtra');
const bar = document.getElementById('toastBar');
const MS = 5000, UNDO_MS = 8000, EXTRA_MS = 10000;
const AIMED = 400; // a tap this soon was meant for what the message has just covered
let timer = 0, undoFn = null, extraFn = null, pressed = 0, shown = 0;

export function showToast(text, undo = null, extra = null, undoLabel = 'Undo') {
  clearTimeout(timer);
  finger = null; place(0);
  msg.textContent = text;
  undoFn = undo;
  extraFn = extra && extra.fn;
  btn.hidden = !undo;
  btn.textContent = undoLabel;
  more.hidden = !extra;
  if (extra) more.textContent = extra.label;
  shown = Date.now();
  box.hidden = false;
  const ms = extra ? EXTRA_MS : undo ? UNDO_MS : MS;
  bar.style.transition = 'none';
  bar.style.width = '100%';
  requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = `width ${ms}ms linear`; bar.style.width = '0%'; }));
  timer = setTimeout(hide, ms);
}
// The database has refused the change that this message is about.
export function noteToast(text) { if (!box.hidden && undoFn) msg.textContent += text; }
function hide() { clearTimeout(timer); box.hidden = true; undoFn = null; extraFn = null; finger = null; place(0); }
btn.addEventListener('click', () => {
  if (!undoFn || Date.now() - pressed < 500 || Date.now() - shown < AIMED) return; // the second half of a double click must not undo one more step
  pressed = Date.now();
  const fn = undoFn; hide(); fn();
});
more.addEventListener('click', () => { if (Date.now() - shown < AIMED) return; const fn = extraFn; hide(); if (fn) fn(); });

/* ---------- swipe it away ---------- */
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let finger = null, swiped = false; // swiped = the click that follows this swipe is not a tap on Undo
function place(x, move = false) {
  box.style.transition = move && !calm() ? 'translate .16s ease-out, opacity .16s' : '';
  box.style.translate = x && !calm() ? `${x}px` : '';
  box.style.opacity = x && !calm() ? String(Math.max(0.2, 1 - Math.abs(x) / box.offsetWidth)) : '';
}
box.addEventListener('pointerdown', (e) => {
  swiped = false;
  finger = e.isPrimary && !e.button ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), on: false } : null;
});
document.addEventListener('pointermove', (e) => {
  if (!finger || e.pointerId !== finger.id) return;
  const dx = e.clientX - finger.x, dy = e.clientY - finger.y;
  if (!finger.on) {
    if (Math.hypot(dx, dy) <= 10) return;
    if (Math.abs(dx) <= Math.abs(dy)) { finger = null; return; }
    finger.on = swiped = true;
  }
  place(dx);
});
document.addEventListener('pointerup', (e) => {
  if (!finger || e.pointerId !== finger.id) return;
  const f = finger, step = f.on ? swipeStep(e.clientX - f.x, e.clientY - f.y, box.offsetWidth, Date.now() - f.t) : 0;
  finger = null;
  if (!f.on) return;
  if (!step) { place(0, true); return; }
  undoFn = extraFn = null;
  clearTimeout(timer);
  if (calm()) { hide(); return; }
  place(-step * (box.offsetWidth + 60), true);
  timer = setTimeout(hide, 170);
});
document.addEventListener('pointercancel', (e) => { if (finger && e.pointerId === finger.id) { if (finger.on) place(0, true); finger = null; } });
box.addEventListener('touchmove', (e) => { if (finger && finger.on && e.cancelable) e.preventDefault(); }, { passive: false });
box.addEventListener('click', (e) => { if (swiped) { swiped = false; e.preventDefault(); e.stopPropagation(); } }, true);
