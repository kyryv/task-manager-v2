// The Undo message: shown for 5 seconds after an action that can be undone. Ctrl+Z does the same.
// An optional second button offers a follow-up (e.g. "Complete the main task").
const box = document.getElementById('toast');
const msg = document.getElementById('toastMsg');
const btn = document.getElementById('toastUndo');
const more = document.getElementById('toastExtra');
const bar = document.getElementById('toastBar');
const MS = 5000;
let timer = 0, undoFn = null, extraFn = null, until = 0;

export function showToast(text, undo = null, extra = null) {
  clearTimeout(timer);
  msg.textContent = text;
  undoFn = undo;
  extraFn = extra && extra.fn;
  btn.hidden = !undo;
  more.hidden = !extra;
  if (extra) more.textContent = extra.label;
  box.hidden = false;
  const ms = extra ? MS * 1.6 : MS;
  until = Date.now() + ms;
  bar.style.transition = 'none';
  bar.style.width = '100%';
  requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = `width ${ms}ms linear`; bar.style.width = '0%'; }));
  timer = setTimeout(hide, ms);
}
function hide() { box.hidden = true; undoFn = null; extraFn = null; }
export function undoLast() {
  if (!undoFn || Date.now() > until) return false;
  const fn = undoFn; hide(); fn(); return true;
}
btn.addEventListener('click', undoLast);
more.addEventListener('click', () => { const fn = extraFn; hide(); if (fn) fn(); });
