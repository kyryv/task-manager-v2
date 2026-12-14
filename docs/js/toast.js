// The Undo message: shown for 5 seconds after an action that can be undone. Ctrl+Z does the same.
const box = document.getElementById('toast');
const msg = document.getElementById('toastMsg');
const btn = document.getElementById('toastUndo');
const bar = document.getElementById('toastBar');
const MS = 5000;
let timer = 0, undoFn = null, until = 0;

export function showToast(text, undo = null) {
  clearTimeout(timer);
  msg.textContent = text;
  undoFn = undo;
  btn.hidden = !undo;
  box.hidden = false;
  until = Date.now() + MS;
  bar.style.transition = 'none';
  bar.style.width = '100%';
  requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = `width ${MS}ms linear`; bar.style.width = '0%'; }));
  timer = setTimeout(hide, MS);
}
function hide() { box.hidden = true; undoFn = null; }
export function undoLast() {
  if (!undoFn || Date.now() > until) return false;
  const fn = undoFn; hide(); fn(); return true;
}
btn.addEventListener('click', undoLast);
