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

// A short burst of confetti in the status colours (respects "reduce motion").
export function celebrate(size = 1) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.className = 'confetti';
  box.setAttribute('aria-hidden', 'true');
  const colours = ['#05BD0F', '#FFD700', '#0057B7', '#5C9CE6', '#FF8560'];
  const n = Math.round(60 * size);
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    p.style.left = 50 + (Math.random() - 0.5) * 30 + '%';
    p.style.background = colours[i % colours.length];
    p.style.setProperty('--dx', (Math.random() - 0.5) * 900 + 'px');
    p.style.setProperty('--dy', -(250 + Math.random() * 450) + 'px');
    p.style.setProperty('--r', Math.random() * 720 + 'deg');
    p.style.animationDelay = Math.random() * 120 + 'ms';
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 1600);
}
