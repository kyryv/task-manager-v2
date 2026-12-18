// The folder picker's shark: instead of a grey highlight, a shark swims in from the side of its column with its
// jaws open around the chosen folder, holds still for a moment, then bites down hard and lunges, so the folder
// (icon and name) ends up inside its head; then it fades and the folder glows through it. Choosing another folder
// makes it spit the old one out and swim back to its side; only once it is gone does a shark come for the new one.
// Only the head and a little of the body show: the rest runs off past the panel's edge.
// Drawn at 1:1 pixels and only as tall as one folder tile (plus the gaps around it), so it never covers a neighbour.
const K = 0.95, VW = 212, VH = 76, W = VW * K, H = VH * K;
const IN = { x: 150, y: 33 };   // where the folder (icon + name) sits once swallowed: inside the head, above the jaw line
const GAPE = { x: 176, y: 54 }; // where it sits between the open jaws
const SVG = `<svg viewBox="0 0 ${VW} ${VH}" width="${W}" height="${H}" aria-hidden="true">
  <defs>
    <linearGradient id="shkBody" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#22397A"/><stop offset=".5" stop-color="#2F4E9C"/><stop offset=".7" stop-color="#3B5DB2"/>
      <stop offset=".73" stop-color="#E4E9F4"/><stop offset="1" stop-color="#F6F8FC"/></linearGradient>
    <linearGradient id="shkHead" x1=".15" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#22397A"/><stop offset=".45" stop-color="#2F4E9C"/><stop offset=".64" stop-color="#3F63B8"/>
      <stop offset=".68" stop-color="#E6EBF6"/><stop offset="1" stop-color="#F7F9FC"/></linearGradient>
    <linearGradient id="shkJaw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F3F6FB"/><stop offset="1" stop-color="#C5CFE3"/></linearGradient>
  </defs>
  <path d="M0 7 C40 3 90 1 130 1.5 L134 2 L134 68 C110 72 60 74 0 74 Z" fill="url(#shkBody)"/>
  <path class="shine" d="M20 9 C60 5 100 3 130 4"/>
  <path class="gill" d="M102 24 q-3 13 0 26 M109 23 q-3 14 0 28 M116 23 q-3 14 0 28 M123 24 q-3 13 0 26"/>
  <path class="throat" d="M128 66 L150 50 L152 76 L132 76 Z"/>
  <g class="jaw up">
    <path class="gum" d="M132 66 L196 59 L196 62.5 L133 69.5 Z"/>
    <path class="tooth" d="M136.5 65.5 L140.0 70.6 L143.5 64.7 Z M144.5 64.6 L148.0 69.7 L151.5 63.8 Z M152.5 63.8 L156.0 68.9 L159.5 63.0 Z M160.5 62.9 L164.0 68.0 L167.5 62.1 Z M168.5 62.0 L172.0 67.1 L175.5 61.2 Z M176.5 61.1 L180.0 66.2 L183.5 60.3 Z M184.5 60.3 L188.0 65.4 L191.5 59.5 Z"/>
    <path d="M124 2 C150 0 174 2 188 8 C200 13 208 24 209 35 C210 46 205 55 196 59 L132 66 L124 66 Z" fill="url(#shkHead)"/>
    <path class="shine" d="M128 5 C152 4 172 6 186 11"/>
    <path class="brow" d="M177 13 C184 9.5 191 10.5 197 16"/>
    <circle class="sclera" cx="187" cy="22" r="6.6"/><circle class="iris" cx="188.4" cy="22.6" r="4.3"/>
    <circle class="pupil" cx="189.2" cy="22.8" r="2.3"/><circle class="glint" cx="190.4" cy="21.2" r="1"/>
    <ellipse class="nostril" cx="203.5" cy="33" rx="1.6" ry="1.1"/>
  </g>
  <g class="jaw lo">
    <path d="M132 66 L196 59 C201 61 200 67 192 70 C176 74 152 75 132 73 Z" fill="url(#shkJaw)"/>
    <path class="mouth" d="M134 66 L196 59 L195.5 54 L135 61 Z"/>
    <path class="tooth" d="M140.5 65.1 L144.0 60.1 L147.5 64.3 Z M148.5 64.2 L152.0 59.2 L155.5 63.4 Z M156.5 63.3 L160.0 58.3 L163.5 62.5 Z M164.5 62.5 L168.0 57.5 L171.5 61.7 Z M172.5 61.6 L176.0 56.6 L179.5 60.8 Z M180.5 60.7 L184.0 55.7 L187.5 59.9 Z M187.5 59.9 L191.0 54.9 L194.5 59.1 Z"/>
    <path class="lip" d="M132 66 L196 59"/>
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
