// The message after an action. With Undo it stays for 8 seconds; Ctrl+Z works longer (actions.js, undo.js).
// An optional second button offers a follow-up (e.g. "Complete the main task").
const box = document.getElementById('toast');
const msg = document.getElementById('toastMsg');
const btn = document.getElementById('toastUndo');
const more = document.getElementById('toastExtra');
const bar = document.getElementById('toastBar');
const MS = 5000, UNDO_MS = 8000, EXTRA_MS = 10000;
let timer = 0, undoFn = null, extraFn = null, pressed = 0;

export function showToast(text, undo = null, extra = null, undoLabel = 'Undo') {
  clearTimeout(timer);
  msg.textContent = text;
  undoFn = undo;
  extraFn = extra && extra.fn;
  btn.hidden = !undo;
  btn.textContent = undoLabel;
  more.hidden = !extra;
  if (extra) more.textContent = extra.label;
  box.hidden = false;
  const ms = extra ? EXTRA_MS : undo ? UNDO_MS : MS;
  bar.style.transition = 'none';
  bar.style.width = '100%';
  requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = `width ${ms}ms linear`; bar.style.width = '0%'; }));
  timer = setTimeout(hide, ms);
}
function hide() { box.hidden = true; undoFn = null; extraFn = null; }
btn.addEventListener('click', () => {
  if (!undoFn || Date.now() - pressed < 500) return; // the second half of a double click must not undo one more step
  pressed = Date.now();
  const fn = undoFn; hide(); fn();
});
more.addEventListener('click', () => { const fn = extraFn; hide(); if (fn) fn(); });
