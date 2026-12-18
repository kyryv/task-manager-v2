// The folder picker's shark: instead of a grey highlight, a shark swims in from the side of its column with its
// jaws open around the chosen folder, holds still for a moment, then bites down hard and lunges, so the folder
// (icon and name) ends up inside its head; then it fades and the folder glows through it. Choosing another folder
// makes it spit the old one out and swim back to its side; only once it is gone does a shark come for the new one.
// Only the head and a little of the body show: the rest runs off past the panel's edge.
const K = 1.15, VW = 240, VH = 140, W = VW * K, H = VH * K;
const IN = { x: 185, y: 62 };   // where the folder sits once swallowed (inside the head, above the jaw line)
const GAPE = { x: 212, y: 87 }; // where it sits between the open jaws
const SVG = `<svg viewBox="0 0 ${VW} ${VH}" width="${W}" height="${H}" aria-hidden="true">
  <defs>
    <linearGradient id="shkBody" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1F2C35"/><stop offset=".32" stop-color="#3A4C59"/><stop offset=".55" stop-color="#5A6D7A"/>
      <stop offset=".6" stop-color="#93A2AB"/><stop offset=".64" stop-color="#D9DFE2"/><stop offset="1" stop-color="#ECEFF0"/></linearGradient>
    <linearGradient id="shkHead" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1F2C35"/><stop offset=".38" stop-color="#3A4C59"/><stop offset=".6" stop-color="#5D707D"/>
      <stop offset=".66" stop-color="#A4B1B8"/><stop offset=".7" stop-color="#DDE2E5"/><stop offset="1" stop-color="#E9EDEE"/></linearGradient>
    <linearGradient id="shkJaw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E6EAEC"/><stop offset="1" stop-color="#AEB9BF"/></linearGradient>
  </defs>
  <path d="M0 22 C50 14 110 11 160 14 C166 15 170 16 172 18 L172 112 C150 122 120 128 90 131 C60 133 30 134 0 134 Z" fill="url(#shkBody)"/>
  <path class="fin" d="M116 118 C126 128 142 138 166 141 C152 130 144 121 140 112 Z"/>
  <path class="gill" d="M118 44 q-6 30 0 60 M127 42 q-6 31 0 62 M136 41 q-6 31 0 62 M145 42 q-5 30 0 60 M154 46 q-4 26 0 52"/>
  <path class="throat" d="M156 104 L184 82 L190 104 L176 116 Z"/>
  <g class="jaw lo">
    <path d="M160 104 L220 84 C223 90 219 99 208 107 C194 117 176 123 160 126 Z" fill="url(#shkJaw)"/>
    <path class="gum" d="M161 100 L219 80.5 L220 84 L160 104 Z"/>
    <path class="tooth" d="M168.2 101.3 L171.2 92.0 L175.8 98.7 Z M178.2 98.0 L181.2 87.2 L185.8 95.4 Z M188.2 94.6 L191.2 82.8 L195.8 92.0 Z M198.2 91.3 L201.2 79.5 L205.8 88.7 Z M207.2 88.3 L210.2 78.0 L214.8 85.7 Z"/>
  </g>
  <g class="jaw up">
    <path d="M148 14 C184 18 212 30 228 46 C236 54 239 60 238 66 C237 72 232 75 226 77 C206 84 184 94 160 104 L150 104 Z" fill="url(#shkHead)"/>
    <path class="gum" d="M160 104 C184 94 206 84 226 77 L227 80.5 C207 88 186 97.5 162 107.5 Z"/>
    <path class="tooth" d="M163.8 102.4 L166.8 109.7 L172.2 99.0 Z M173.8 98.3 L176.8 107.6 L182.2 94.9 Z M183.8 94.2 L186.8 105.0 L192.2 90.8 Z M193.8 90.2 L196.8 102.0 L202.2 86.8 Z M203.8 86.1 L206.8 96.9 L212.2 82.7 Z M213.8 82.0 L216.8 90.3 L222.2 78.6 Z"/>
    <path class="lip" d="M160 104 C184 94 206 84 226 77"/>
    <path class="brow" d="M203 44 C209 40 218 40 224 45"/>
    <path class="nostril" d="M224 57 q4 -2.4 8 .6"/>
    <circle class="eye" cx="214" cy="51" r="4.4"/><circle class="glint" cx="215.6" cy="49.6" r=".9"/>
  </g>
</svg>`;

let cur = null;      // the shark holding the open folder
let seq = 0;         // bumps on every new choice, so a shark that is still waiting never comes for an old one
let waitingFor = '';
let leaving = Promise.resolve(); // the shark swimming away, if any
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const panelEl = () => document.getElementById('p-folders');
const iconOf = (panel, key) => panel.querySelector(`.dcol .dicon[data-openfolder="${CSS.escape(key)}"]`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let layer = null; // kept between renders (the panel's innerHTML is replaced, the sharks swim on)
function layerOf(panel) {
  if (!layer) { layer = document.createElement('div'); layer.className = 'sharks'; }
  if (layer.parentNode !== panel) panel.append(layer);
  return layer;
}
// The folder's icon + name together, so both end up inside the head.
function boxOf(target) {
  const rs = [...target.children].filter((c) => c.offsetWidth).map((c) => c.getBoundingClientRect());
  if (!rs.length) return target.getBoundingClientRect();
  const l = Math.min(...rs.map((r) => r.left)), t = Math.min(...rs.map((r) => r.top));
  const rr = Math.max(...rs.map((r) => r.right)), b = Math.max(...rs.map((r) => r.bottom));
  return { left: l, top: t, width: rr - l, height: b - t };
}
function spot(panel, target) {
  const p = panel.getBoundingClientRect(), r = boxOf(target);
  const cx = r.left - p.left + r.width / 2, cy = r.top - p.top + r.height / 2;
  const side = cx < p.width / 2 ? 'left' : 'right';
  const ix = side === 'left' ? IN.x * K : W - IN.x * K;
  const left = cx - ix, top = cy - IN.y * K;
  const dx = (GAPE.x - IN.x) * K, gx = side === 'left' ? -dx : dx, gy = -(GAPE.y - IN.y) * K; // the open-jaws spot
  const off = side === 'left' ? -(left + W + 16) : p.width - left + 16; // fully past the panel's edge
  return { left, top, side, gx, gy, off };
}
const at = (x, y, r = 0) => `translate(${x}px, ${y}px) rotate(${r}deg)`;

// Open wide, spit the folder out (it pops back with a bounce), back off and swim away. Resolves once it is gone.
function swimOut(s) {
  const el = s.el; s.gone = true;
  el.getAnimations().forEach((a) => a.cancel());
  el.classList.remove('full', 'bite'); el.classList.add('open');
  const panel = panelEl(), old = panel && iconOf(panel, s.key);
  if (old) { old.classList.remove('glow', 'eaten'); if (!calm()) old.animate([{ transform: 'scale(.6)' }, { transform: 'scale(1.12)', offset: 0.6 }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' }); }
  if (calm()) { el.remove(); return Promise.resolve(); }
  const tilt = s.side === 'left' ? 4 : -4;
  return el.animate([
    { transform: at(0, 0) },
    { transform: at(s.gx, s.gy, tilt), offset: 0.3 },
    { transform: at(s.off, s.gy, tilt) },
  ], { duration: 520, easing: 'cubic-bezier(.45,0,.7,.25)' }).finished.then(() => el.remove(), () => el.remove());
}

async function comeFor(key) {
  const panel = panelEl(); if (!panel) return;
  const target = iconOf(panel, key);
  if (!target || !target.offsetWidth || target.getAttribute('aria-pressed') !== 'true') return;
  const p = spot(panel, target);
  const el = document.createElement('div');
  el.className = `shark ${p.side === 'right' ? 'flip' : ''} open`;
  el.innerHTML = SVG;
  el.style.left = p.left + 'px'; el.style.top = p.top + 'px';
  layer.append(el);
  const s = cur = { key, el, ...p, full: false };
  target.classList.add('eaten');
  const alive = () => !s.gone && el.isConnected;
  const done = () => { if (!alive()) return; s.full = true; el.classList.add('full'); iconOf(panelEl(), key)?.classList.add('glow'); };
  if (calm()) { el.classList.remove('open'); done(); return; }
  const tilt = p.side === 'left' ? -5 : 5;
  // 1) swim in, jaws wide open around the folder
  const swim = el.animate([
    { transform: at(p.off, p.gy, tilt) },
    { transform: at(p.gx + (p.side === 'left' ? 5 : -5), p.gy, -tilt / 3), offset: 0.85 },
    { transform: at(p.gx, p.gy) },
  ], { duration: 560, easing: 'cubic-bezier(.25,.8,.3,1)', fill: 'forwards' });
  try { await swim.finished; } catch { return; }
  // 2) hold still for a moment
  await wait(160);
  if (!alive()) return;
  // 3) bite down hard: the jaws slam shut while the head lunges over the folder, then the whole thing jolts
  el.classList.add('bite'); el.classList.remove('open');
  const lunge = el.animate([{ transform: at(p.gx, p.gy) }, { transform: at(0, 0) }], { duration: 80, easing: 'cubic-bezier(.7,0,1,.6)' });
  swim.cancel();
  try { await lunge.finished; } catch { return; }
  if (!alive()) return;
  const j = p.side === 'left' ? 1 : -1;
  el.animate([
    { transform: at(0, 0) }, { transform: at(4 * j, 3, 2 * j) }, { transform: at(-3 * j, -2, -1.5 * j) },
    { transform: at(2 * j, 1, 1 * j) }, { transform: at(-1 * j, 0, -.5 * j) }, { transform: at(0, 0) },
  ], { duration: 260, easing: 'ease-out' });
  iconOf(panelEl(), key)?.animate([{ transform: 'scale(1)' }, { transform: 'scale(.82)', offset: 0.25 }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
  // 4) after it settles: the shark fades and the folder glows through it
  await wait(260 + 200);
  done();
}

// Called after every Folders render (the panel's contents are rebuilt each time).
export function updateShark() {
  const panel = panelEl(); if (!panel) return;
  const lay = layerOf(panel);
  const target = panel.querySelector('.dcol .dicon[aria-pressed="true"]');
  const visible = !!target && target.offsetWidth > 0;
  lay.hidden = !visible;
  if (!visible) return;
  const key = target.dataset.openfolder;
  if (cur && cur.key === key && !cur.gone) { // same folder, just redrawn: keep the shark on it
    const p = spot(panel, target);
    cur.el.style.left = p.left + 'px'; cur.el.style.top = p.top + 'px';
    target.classList.add('eaten'); if (cur.full) target.classList.add('glow');
    return;
  }
  if (waitingFor === key) return; // a shark is already on its way for this folder
  const token = ++seq; waitingFor = key;
  const gone = cur ? (leaving = swimOut(cur)) : leaving;
  cur = null;
  gone.then(() => { if (token !== seq) return; waitingFor = ''; comeFor(key); });
}
