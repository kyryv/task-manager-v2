// The folder picker's shark: instead of a grey highlight, a shark swims in from the side of its column and eats
// the chosen folder; after a moment the folder glows through its skin. Choosing another folder makes it spit the
// old one out and swim back to the side it came from; only once it is gone does a shark come for the new folder.
// Only the head shows: the body runs off past the panel's edge. MX/MY = where the folder icon sits in the mouth.
const W = 170, H = 100, MX = 134, MY = 57;
const SVG = `<svg viewBox="0 0 170 100" width="${W}" height="${H}" aria-hidden="true">
  <defs>
    <linearGradient id="shkSkin" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#34495A"/><stop offset=".45" stop-color="#5E7686"/><stop offset=".56" stop-color="#8396A2"/>
      <stop offset=".6" stop-color="#DCE3E7"/><stop offset="1" stop-color="#F2F5F6"/></linearGradient>
    <linearGradient id="shkHead" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#34495A"/><stop offset=".5" stop-color="#5E7686"/><stop offset=".64" stop-color="#7E929E"/>
      <stop offset=".7" stop-color="#DCE3E7"/><stop offset="1" stop-color="#EEF2F4"/></linearGradient>
    <linearGradient id="shkJaw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#EEF2F4"/><stop offset="1" stop-color="#C6D0D6"/></linearGradient>
  </defs>
  <path d="M0 12 C30 9 60 10 86 16 L88 56 L86 86 C60 90 30 91 0 89 Z" fill="url(#shkSkin)"/>
  <path class="gill" d="M60 30 q-4 16 0 34 M66 30 q-4 16 0 34 M72 31 q-4 15 0 32 M78 32 q-3 14 0 30"/>
  <path class="throat" d="M84 56 L108 44 L108 70 Z"/>
  <g class="jaw up">
    <path class="sk" d="M78 15 C100 16 126 23 148 32 C159 37 167 42 168 46 C168.5 50 163 52.5 155 54 C138 56 112 57 84 57.5 L78 57 Z" fill="url(#shkHead)"/>
    <path class="gum" d="M88 57.5 C112 57 138 56 155 54 L155.5 56.5 C138 58.5 112 59.5 88 60 Z"/>
    <path class="tooth" d="M100 58.5 l2.6 6 l2.6 -6.2 Z M109 58.2 l3 6.8 l3 -7 Z M118.5 57.8 l3.2 7.4 l3.2 -7.6 Z M128.5 57.3 l3.4 7.8 l3.4 -8 Z M138.5 56.7 l3.4 7.6 l3.4 -7.9 Z M148 55.6 l2.8 6 l2.8 -6.4 Z"/>
    <path class="nostril" d="M154 45.5 q3 -1.6 6 .4"/>
    <circle class="eye" cx="131" cy="37.5" r="3.6"/><circle class="shine" cx="132.3" cy="36.2" r="1.1"/>
  </g>
  <g class="jaw lo">
    <path class="sk" d="M84 56.5 C112 57.5 140 57.5 156 55.5 C157.5 60 154 65 146 69 C128 77 106 81 86 85 Z" fill="url(#shkJaw)"/>
    <path class="gum" d="M86 56.5 C112 57.5 140 57.5 156 55.5 L155 58.6 C140 60.4 112 60.4 86 59.5 Z"/>
    <path class="tooth" d="M104 58.6 l2.6 -6 l2.6 6.2 Z M113 58.8 l3 -6.6 l3 6.8 Z M122.5 58.9 l3.1 -7 l3.1 7.1 Z M132.5 58.8 l3.2 -7.2 l3.2 7.3 Z M142.5 58.3 l3 -6.6 l3 6.8 Z"/>
  </g>
</svg>`;

let cur = null;      // the shark holding the open folder: { key, el, side, away, full, gone }
let seq = 0;         // bumps on every new choice, so a shark that is still waiting never comes for an old one
let waitingFor = '';
let leaving = Promise.resolve(); // the shark swimming away, if any
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const panelEl = () => document.getElementById('p-folders');
const iconOf = (panel, key) => panel.querySelector(`.dcol .dicon[data-openfolder="${CSS.escape(key)}"]`);

let layer = null; // kept between renders (the panel's innerHTML is replaced, the sharks swim on)
function layerOf(panel) {
  if (!layer) { layer = document.createElement('div'); layer.className = 'sharks'; }
  if (layer.parentNode !== panel) panel.append(layer);
  return layer;
}
function spot(panel, target) {
  const p = panel.getBoundingClientRect(), r = (target.firstElementChild || target).getBoundingClientRect(); // the icon itself
  const cx = r.left - p.left + r.width / 2, cy = r.top - p.top - layer.offsetTop + r.height / 2;
  const side = cx < p.width / 2 ? 'left' : 'right';
  const left = side === 'left' ? cx - MX : cx - (W - MX), top = cy - MY;
  const away = side === 'left' ? -(left + W + 16) : p.width - left + 16; // fully past the panel's edge
  return { left, top, side, away };
}

// Open wide, spit the folder out (it pops back with a bounce), back off and swim away. Resolves once it is gone.
function swimOut(s) {
  const el = s.el; s.gone = true;
  el.classList.remove('full'); el.classList.add('open');
  const panel = panelEl(), old = panel && iconOf(panel, s.key);
  if (old) { old.classList.remove('glow', 'eaten'); if (!calm()) old.animate([{ transform: 'scale(.6)' }, { transform: 'scale(1.12)', offset: 0.6 }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' }); }
  if (calm()) { el.remove(); return Promise.resolve(); }
  const back = s.side === 'left' ? -8 : 8, tilt = s.side === 'left' ? 4 : -4;
  return el.animate([
    { transform: 'translateX(0) rotate(0)' },
    { transform: `translateX(${back}px) rotate(${tilt}deg)`, offset: 0.25 },
    { transform: `translateX(${s.away}px) rotate(${tilt}deg)` },
  ], { duration: 400, easing: 'cubic-bezier(.45,0,.7,.2)' }).finished.then(() => el.remove(), () => el.remove());
}

function comeFor(key) {
  const panel = panelEl(); if (!panel) return;
  const target = iconOf(panel, key);
  if (!target || !target.offsetWidth || target.getAttribute('aria-pressed') !== 'true') return;
  const at = spot(panel, target);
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
      iconOf(panelEl(), key)?.classList.add('glow');
    }, 200);
  };
  if (calm()) { eat(); return; }
  const tilt = at.side === 'left' ? -5 : 5;
  el.animate([
    { transform: `translateX(${at.away}px) rotate(${tilt}deg)` },
    { transform: `translateX(${at.side === 'left' ? 6 : -6}px) rotate(${-tilt / 2}deg)`, offset: 0.8 },
    { transform: 'translateX(0) rotate(0)' },
  ], { duration: 520, easing: 'cubic-bezier(.25,.8,.3,1)' }).finished.then(eat, () => {});
}

// Called after every Folders render (the panel's contents are rebuilt each time).
export function updateShark() {
  const panel = panelEl(); if (!panel) return;
  const lay = layerOf(panel);
  const body = panel.querySelector('.pbody'); lay.style.top = (body ? body.offsetTop : 0) + 'px';
  const target = panel.querySelector('.dcol .dicon[aria-pressed="true"]');
  const visible = !!target && target.offsetWidth > 0;
  lay.hidden = !visible;
  if (!visible) return;
  const key = target.dataset.openfolder;
  if (cur && cur.key === key && !cur.gone) { // same folder, just redrawn: keep the shark on it
    const at = spot(panel, target);
    cur.el.style.left = at.left + 'px'; cur.el.style.top = at.top + 'px';
    target.classList.add('eaten'); if (cur.full) target.classList.add('glow');
    return;
  }
  if (waitingFor === key) return; // a shark is already on its way for this folder
  const token = ++seq; waitingFor = key;
  const gone = cur ? (leaving = swimOut(cur)) : leaving;
  cur = null;
  gone.then(() => { if (token !== seq) return; waitingFor = ''; comeFor(key); });
}
