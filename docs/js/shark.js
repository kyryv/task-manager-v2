// The folder picker's shark (1.0.30): instead of a grey highlight, a small shark swims in from the side of its
// column and eats the chosen folder; after a moment the folder glows through its skin. Choosing another one makes
// it spit the old folder out and swim back to the side it came from, while a new shark comes for the new one.
// Only the head shows: the body runs off past the panel's edge. MX/MY = the middle of the closed mouth.
const W = 140, H = 84, MX = 110, MY = 44;
const SVG = `<svg viewBox="0 0 140 84" width="${W}" height="${H}" aria-hidden="true">
  <path class="skin" d="M0 10 C30 6 56 8 76 16 L76 74 C50 76 24 78 0 78 Z"/>
  <path class="belly" d="M0 66 C26 66 52 64 76 60 L76 74 C50 76 24 78 0 78 Z"/>
  <g class="jaw lo"><path class="skin" d="M72 46 L128 46 C124 58 108 68 90 70 C80 71 74 64 72 56 Z"/>
    <path class="belly" d="M78 60 C92 64 110 62 124 52 C116 64 102 70 90 70 C84 70 80 66 78 60 Z"/>
    <path class="tooth" d="M86 46 l2.6 5 l2.6 -5 Z M96 46 l2.6 5 l2.6 -5 Z M106 46 l2.4 4.6 l2.4 -4.6 Z M116 46 l2 4 l2 -4 Z"/></g>
  <g class="jaw up"><path class="skin" d="M70 14 C92 16 116 24 130 34 C136 38 138 42 136 44 L128 44 L72 44 Z"/>
    <path class="tooth" d="M86 44 l2.6 -5 l2.6 5 Z M96 44 l2.6 -5 l2.6 5 Z M106 44 l2.4 -4.6 l2.4 4.6 Z M116 44 l2 -4 l2 4 Z"/>
    <path class="gill" d="M66 22 q4 12 0 24 M72 22 q4 12 0 24"/>
    <circle class="eye" cx="112" cy="28" r="3.4"/><circle class="shine" cx="113.2" cy="26.8" r="1"/></g>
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
  const p = panel.getBoundingClientRect(), r = (target.firstElementChild || target).getBoundingClientRect(); // the icon itself
  const top0 = layer ? layer.offsetTop : 0; // the layer starts below the panel's heading
  const cx = r.left - p.left + r.width / 2, cy = r.top - p.top - top0 + r.height / 2;
  const side = cx < p.width / 2 ? 'left' : 'right';
  const left = side === 'left' ? cx - MX : cx - (W - MX), top = cy - MY;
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
  const body = panel.querySelector('.pbody'); layer.style.top = (body ? body.offsetTop : 0) + 'px';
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
