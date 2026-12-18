// The folder picker's shark (1.0.29): instead of a grey highlight, a small shark swims in from the side of its
// column and eats the chosen folder; after a moment the folder glows through its skin. Choosing another one makes
// it spit the old folder out and swim back to the side it came from, while a new shark comes for the new one.
const W = 96, H = 58;
const SVG = `<svg viewBox="0 0 100 60" width="${W}" height="${H}" aria-hidden="true">
  <path class="fin" d="M3 12 L20 29 L5 47 L13 30 Z"/>
  <path class="fin" d="M45 16 L54 1 L63 15 Z"/>
  <path class="skin" d="M18 30 C30 15 62 11 82 18 C89 21 94 25 96 29 L80 31 L76 38 C60 45 32 44 18 30 Z"/>
  <path class="belly" d="M30 35 C45 42 64 42 77 37 L76 38 C62 45 40 45 30 35 Z"/>
  <path class="fin" d="M50 38 L42 51 L60 40 Z"/>
  <g class="jaw"><path class="skin" d="M79 32 L94 32 C91 37 85 40 76 39 Z"/><path class="tooth" d="M84 32 l1.4 2.2 l1.4 -2.2 Z M88.5 32 l1.3 2 l1.3 -2 Z"/></g>
  <path class="tooth" d="M83 30.6 l1.4 -2 l1.4 2 Z M87.5 30.3 l1.3 -1.9 l1.3 1.9 Z"/>
  <path class="gill" d="M69 22 q2 6 0 12 M73 21 q2 6 0 12"/>
  <circle class="eye" cx="84" cy="23" r="2.1"/><circle class="shine" cx="84.7" cy="22.3" r=".6"/>
</svg>`;

let cur = null; // { key, el, side, full }
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let layer = null; // kept between renders (the panel's innerHTML is replaced, the sharks swim on)
function layerOf(panel) {
  if (!layer) { layer = document.createElement('div'); layer.className = 'sharks'; }
  if (layer.parentNode !== panel) panel.append(layer);
  return layer;
}
function spot(panel, target) {
  const p = panel.getBoundingClientRect(), r = target.getBoundingClientRect();
  const left = r.left - p.left + r.width / 2 - W / 2, top = r.top - p.top + r.height / 2 - H / 2;
  const side = r.left + r.width / 2 < p.left + p.width / 2 ? 'left' : 'right';
  const away = side === 'left' ? -(left + W + 12) : p.width - left + 12; // fully past the panel's edge
  return { left, top, side, away };
}
function swimOut(s) {
  const el = s.el; s.gone = true;
  el.classList.remove('full'); el.classList.add('open');
  if (calm()) { el.remove(); return; }
  const back = s.side === 'left' ? 10 : -10;
  el.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-back}px)`, offset: 0.2 }, { transform: `translateX(${s.away}px)` }],
    { duration: 420, easing: 'cubic-bezier(.5,0,.75,0)' }).finished.then(() => el.remove(), () => el.remove());
}

// Called after every Folders render (the panel's contents are rebuilt each time).
export function updateShark() {
  const panel = document.getElementById('p-folders'); if (!panel) return;
  const layer = layerOf(panel);
  const target = panel.querySelector('.dcol .dicon[aria-pressed="true"]');
  const visible = target && target.offsetWidth > 0;
  layer.hidden = !visible;
  if (!visible) return;
  const key = target.dataset.openfolder;
  const at = spot(panel, target);
  if (cur && cur.key === key && cur.el.isConnected) {
    cur.el.style.left = at.left + 'px'; cur.el.style.top = at.top + 'px';
    target.classList.add('eaten'); if (cur.full) target.classList.add('glow');
    return;
  }
  // spit the old folder out: it pops back with a little bounce
  if (cur) {
    swimOut(cur);
    const old = panel.querySelector(`.dcol .dicon[data-openfolder="${CSS.escape(cur.key)}"]`);
    if (old && !calm()) old.animate([{ transform: 'scale(.6)' }, { transform: 'scale(1.12)', offset: 0.6 }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
  }
  const el = document.createElement('div');
  el.className = `shark ${at.side === 'right' ? 'flip' : ''} open`;
  el.innerHTML = SVG;
  el.style.left = at.left + 'px'; el.style.top = at.top + 'px';
  layer.append(el);
  const s = cur = { key, el, side: at.side, away: at.away, full: false };
  target.classList.add('eaten');
  const eat = () => {
    if (s.gone) return;
    el.classList.remove('open'); // chomp
    setTimeout(() => {
      if (s.gone) return;
      s.full = true; el.classList.add('full');
      panel.querySelector(`.dcol .dicon[data-openfolder="${CSS.escape(key)}"]`)?.classList.add('glow');
    }, 200);
  };
  if (calm()) { eat(); return; }
  el.animate([{ transform: `translateX(${at.away}px)` }, { transform: 'translateX(0)' }], { duration: 460, easing: 'cubic-bezier(.2,.8,.25,1)' })
    .finished.then(eat, () => {});
}
