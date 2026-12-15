// A styled question dialog (replaces the browser's confirm()). Resolves with the chosen value, or null.
//   ask({ title, text, buttons: [{ label, value, kind: 'primary' | 'danger' | '' }], cancel: 'Cancel' | null })
let box = null;
export function ask({ title, text = '', buttons, cancel = 'Cancel' }) {
  if (!box) {
    box = document.createElement('div');
    box.className = 'modal';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'askTitle');
    box.hidden = true;
    document.getElementById('app').appendChild(box);
  }
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  box.innerHTML = `<div class="modalcard"><h2 id="askTitle">${esc(title)}</h2>${text ? text.split('\n').map((l) => `<p>${esc(l)}</p>`).join('') : ''}
    <div class="modalbtns">${cancel ? `<button type="button" class="btn" data-ask="">${esc(cancel)}</button>` : ''}${buttons.map((b, i) =>
      `<button type="button" class="btn ${b.kind || ''}" data-ask="${i + 1}">${esc(b.label)}</button>`).join('')}</div></div>`;
  box.hidden = false;
  const prev = document.activeElement;
  (box.querySelector('.btn.primary') || box.querySelector('[data-ask="1"]')).focus();
  return new Promise((resolve) => {
    const done = (v) => { box.hidden = true; box.onclick = null; box.onkeydown = null; if (prev && document.contains(prev)) prev.focus(); resolve(v); };
    box.onclick = (e) => {
      const b = e.target.closest('[data-ask]');
      if (b) done(b.dataset.ask ? buttons[+b.dataset.ask - 1].value : null);
      else if (e.target === box) done(null);
    };
    box.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
  });
}
export const isAsking = () => !!box && !box.hidden;
