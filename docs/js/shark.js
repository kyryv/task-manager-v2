// "Bite and release" (1.0.36): a shark bites the folder you open, the folder glows, and the shark lets go.
// The drawing is the two SVG layers from the design brief, unchanged: viewBox 240 × 220, drawn in the BITE pose,
// 2 SVG units = 1 px at scale 1, made for a folder icon about 33 px wide. We scale it to our icon.
// It is drawn on a layer of the Folders panel (not inside the tile), so only the panel's own edge cuts it: never a
// tile, and never the scrolling folder list (which would cut the top fin on Inbox). Back to front:
//   tile + glow (in the list) → shark-back → copy of the icon → shark-front → copy of the label.
// The active state itself (tile, glow, bold label) is CSS on the tile and never waits for the shark.

// Every size, distance, angle and time in one place.
export const SHARK = {
  refIcon: 33,              // px: the folder icon width the drawing was made for
  icon: 25.5,               // px: our folder icon (24 px outline + 1.5 px stroke); scale = icon / refIcon
  anchor: [143, 118],       // SVG point that sits on the centre of the folder icon
  box: [120, 110],          // px: the SVG at scale 1
  hinge: [94, 122],         // SVG point: corner of the mouth; both jaws turn here (also in app.css)
  open: { upper: -18, lower: 6, icon: 1 },   // OPEN pose: jaw angles (deg) and icon scale
  bite: { upper: 0, lower: 0, icon: 0.9 },   // BITE pose
  away: 115,                // px at scale 1: start and end position, beside the bite position (the panel edge hides it)
  // ms from the click. 0: the tile and bold label are already there (the folder opens at once, it never waits).
  // 0–80 swims in · 80–120 stops, mouth open · 120–160 fast, hard bite · 160–240 freezes at full bite
  // 240–360 icon bounces back (glow fades in 160–300) · 360–500 slow release · 500–560 swims back out
  t: { arrive: 80, bite: 120, close: 160, hold: 240, glow: 300, settle: 360, release: 500, leave: 560,
    // the new folder's window (its real content, never a blank box) unfolds from the bitten tile's side over the
    // previous window once the bite has landed and the folder glows fully; the previous window stays until the end
    grow: 300, grown: 480 },
  ease: {
    arrive: 'cubic-bezier(.2, .8, .3, 1)',   // swims in, mouth open (ease-out)
    close: 'cubic-bezier(.55, 0, 1, .7)',    // jaws snap shut, icon to 0.9 (fast, hard ease-in)
    bounce: 'cubic-bezier(.3, 2.2, .6, 1)',  // icon back to 1 with a small bounce
    glow: 'ease-out',                        // glow fades in
    release: 'cubic-bezier(.45, 0, .25, 1)', // mouth opens slowly, lets go (ease-in-out)
    leave: 'cubic-bezier(.6, 0, .85, .5)',   // swims back out, mouth open (no fade)
    grow: 'cubic-bezier(.2, .8, .2, 1)',     // the folder window unfolds from the tile (ease-out)
  },
};
export const sharkScale = () => SHARK.icon / SHARK.refIcon;

// Colours: see .shark in app.css — built from the site's palette tokens, so the shark stays quiet and follows the theme.

const BACK = `<svg class="shark shark-back" viewBox="0 0 240 220" aria-hidden="true" focusable="false">
  <path class="fin-top" d="M68,42 C54,24 38,11 13,6 C22,16 25,28 22,44 Z"/>
  <path class="back" d="M104,38 C74,33 30,34 -30,46 L-90,60 L-90,150 L94,150 L104,122 Z"/>
  <path class="belly" d="M94,122 C64,134 20,140 -30,134 L-90,124 L-90,174 L-30,182 C8,183 48,161 96,161 L104,160 L104,122 Z"/>
  <path class="fin-side" d="M50,146 C46,172 30,194 4,207 C10,190 9,172 17,150 C28,143 40,142 50,146 Z"/>
  <path class="throat" d="M94,123 C87,110 88,90 100,72 L124,72 C106,98 106,134 120,158 L108,158 C98,148 94,136 94,123 Z"/>
</svg>`;
const FRONT = `<svg class="shark shark-front" viewBox="0 0 240 220" aria-hidden="true" focusable="false">
  <g class="jaw-lower">
    <path class="teeth" d="M108,144.5 L112.5,130 L120,144.5 Z M122,146 L126.5,131.5 L134,146 Z M136,146 L140.5,131.5 L148,146 Z M150,146 L154.5,131.5 L162,146 Z M163,144.5 L167.5,130 L175,144.5 Z"/>
    <path class="jaw" d="M94,122 C95,134 104,143 120,144 C140,145 158,145 171,142 C181,140 186,146 181,151 C172,159 146,162 118,161 C100,160 86,157 76,152 C74,140 80,128 94,122 Z"/>
  </g>
  <g class="jaw-upper">
    <path class="teeth" d="M106.5,94 L111.5,108.5 L119.5,94 Z M120.5,91.5 L125.5,106 L133.5,91.5 Z M134.5,90.5 L139.5,105 L147.5,90.5 Z M148.5,90.5 L153.5,105 L161.5,90.5 Z M162.5,90 L167.5,104.5 L175.5,90 Z M176.5,88.5 L181.5,103 L189.5,88.5 Z"/>
    <path class="head" d="M94,122 C95,107 105,95 124,92 C146,90 168,92 188,89 C202,86 213,82 217,76 C219,71 211,65 196,58 C166,44 130,38 98,37 L72,42 C64,70 68,100 84,114 Z"/>
    <circle class="eye" cx="132" cy="66" r="6.5"/>
    <circle class="eye-light" cx="134.3" cy="63.6" r="2.1"/>
    <path class="nose-and-gills" fill="none" stroke-width="3" stroke-linecap="round" d="M195,72 L201,74 M86,78 C81,87 81,97 85,106 M75,78 C70,87 70,97 74,106 M64,79 C60,87 60,96 63,104"/>
  </g>
</svg>`;

// Put the shark on `tile` (a folder button in .dcol) in a pose: 'open' or 'bite'. Returns the layer.
// Folders on the left get a shark from the panel's left edge; the system column on the right gets it mirrored.
export function mountShark(tile, pose = 'bite') {
  unmountShark();
  const panel = tile && tile.closest('.panel');
  const ic = tile && tile.querySelector(':scope > span:first-child svg'), label = tile && tile.querySelector(':scope > .nm');
  if (!panel || !ic || !label) return null;
  const s = sharkScale(), flip = !!tile.closest('.dsys');
  const P = panel.getBoundingClientRect(), z = P.width / panel.offsetWidth || 1;
  const at = (r) => ({ x: (r.left - P.left) / z, y: (r.top - P.top) / z, w: r.width / z, h: r.height / z });
  // the centre of the drawn icon (its paths), not of its 32 px box
  const ir = at(ic.getBoundingClientRect()), vb = ic.viewBox.baseVal, bb = ic.getBBox(), k = ir.w / vb.width;
  const cx = ir.x + (bb.x - vb.x + bb.width / 2) * k, cy = ir.y + (bb.y - vb.y + bb.height / 2) * k;
  const st = document.createElement('div');
  st.className = 'shk-stage';
  st.setAttribute('aria-hidden', 'true');
  st.style.setProperty('--shk-s', String(s));
  st.innerHTML = BACK + FRONT;
  const ax = flip ? SHARK.box[0] - SHARK.anchor[0] / 2 : SHARK.anchor[0] / 2; // px (scale 1) from the SVG's left edge to the anchor
  for (const svg of st.querySelectorAll('.shark')) {
    svg.style.left = `${cx - ax * s}px`;
    svg.style.top = `${cy - (SHARK.anchor[1] / 2) * s}px`;
    if (flip) svg.classList.add('flip');
  }
  const icon = document.createElement('div');
  icon.className = 'shk-icon';
  icon.append(ic.cloneNode(true));
  Object.assign(icon.style, { left: `${ir.x}px`, top: `${ir.y}px`, width: `${ir.w}px`, height: `${ir.h}px`,
    color: getComputedStyle(ic).color, transformOrigin: `${cx - ir.x}px ${cy - ir.y}px` });
  const name = document.createElement('div'), lr = at(label.getBoundingClientRect()), cs = getComputedStyle(label);
  name.className = 'shk-label';
  name.textContent = label.textContent;
  // A name that fits is given room to spare (fonts and rounding differ by a fraction of a pixel, which would add "…");
  // only a name the tile itself cuts short is cut at exactly the same width.
  const cut = label.scrollWidth > label.clientWidth + 0.5, pad = cut ? 0 : 12;
  if (!cut) name.style.textOverflow = 'clip';
  Object.assign(name.style, { left: `${lr.x - pad}px`, top: `${lr.y}px`, width: `${lr.w + 2 * pad}px`, height: `${lr.h}px`, color: cs.color,
    fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, fontStyle: cs.fontStyle, lineHeight: cs.lineHeight,
    letterSpacing: cs.letterSpacing, textAlign: cs.textAlign });
  st.querySelector('.shark-back').after(icon);
  st.querySelector('.shark-front').after(name);
  panel.append(st);
  tile.classList.add('shk-on');
  setSharkPose(pose);
  return st;
}

// OPEN: upper jaw -18°, lower jaw 6°, icon 1. BITE: both jaws 0°, icon 0.9. The upper jaw does most of the moving.
export function setSharkPose(pose) {
  const st = document.querySelector('.shk-stage');
  if (!st) return;
  const p = SHARK[pose] || SHARK.bite;
  st.querySelector('.jaw-upper').style.transform = `rotate(${p.upper}deg)`;
  st.querySelector('.jaw-lower').style.transform = `rotate(${p.lower}deg)`;
  st.querySelector('.shk-icon').style.transform = `scale(${p.icon})`;
}

export function unmountShark() {
  document.querySelectorAll('.shk-stage').forEach((n) => n.remove());
  document.querySelectorAll('.dicon.shk-on').forEach((n) => n.classList.remove('shk-on'));
}

/* ---------- the animation ---------- */
let run = null; // { id, t0, anims, back } while a bite is playing

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// A folder was chosen in the sidebar: stop any shark at once and start a new one. The folder opens immediately;
// the panel re-renders and calls playShark(), which puts the shark on the new tile.
export function biteFolder(id) {
  const back = reduced() ? null : snapshotOld(); // before anything changes: the window that is open now, and its folder
  stopShark();
  if (reduced()) return;
  run = { id: String(id), t0: performance.now(), anims: [], back };
}

// A copy of the open window and where it is (panel coordinates), so it can stay in place until the new one covers it.
function snapshotOld() {
  const P = document.getElementById('p-folders');
  const tile = P && P.querySelector('.dcol .dicon[aria-current="true"]'), win = P && P.querySelector('.dmid .win');
  if (!tile || !win || !tile.offsetParent) return null;
  const pr = P.getBoundingClientRect(), rel = (r) => ({ x: r.left - pr.left, y: r.top - pr.top, w: r.width, h: r.height });
  const node = win.cloneNode(true);
  node.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  node.removeAttribute('id');
  const cs = getComputedStyle(win);
  return { node, win: rel(win.getBoundingClientRect()), tile: rel(tile.getBoundingClientRect()), right: !!tile.closest('.dsys'),
    bg: cs.backgroundColor, radius: cs.borderRadius, scroll: [...win.querySelectorAll('.wrows, .sets, .hlist')].map((n) => n.scrollTop) };
}

export function stopShark() {
  if (run) run.anims.forEach((a) => a.cancel());
  run = null;
  unmountShark();
}

// Called after every render of the Folders panel: (re)mounts the shark at the point of its timeline it has reached.
export function playShark() {
  if (!run) return;
  const r = run, T = SHARK.t.leave, at = Math.min(T, performance.now() - r.t0);
  r.anims.forEach((a) => a.cancel());
  r.anims = [];
  const tile = [...document.querySelectorAll('#p-folders .dcol .dicon[data-openfolder]')].find((t) => t.dataset.openfolder === r.id);
  if (at >= T || !tile || !tile.offsetParent) { stopShark(); return; }
  const st = mountShark(tile, 'open');
  if (!st) { stopShark(); return; }
  const o = (ms) => ms / T, E = SHARK.ease, t = SHARK.t;
  const dx = (tile.closest('.dsys') ? 1 : -1) * SHARK.away * sharkScale();
  const opts = { duration: T, fill: 'both' };
  const go = (el, frames, extra = {}) => { const a = el.animate(frames, { ...opts, ...extra }); a.currentTime = at; r.anims.push(a); return a; };
  const jaw = (deg) => [
    { offset: 0, transform: `rotate(${deg}deg)` },
    { offset: o(t.bite), transform: `rotate(${deg}deg)`, easing: E.close },
    { offset: o(t.close), transform: 'rotate(0deg)' },
    { offset: o(t.settle), transform: 'rotate(0deg)', easing: E.release },
    { offset: o(t.release), transform: `rotate(${deg}deg)` },
    { offset: 1, transform: `rotate(${deg}deg)` }];
  let main = null;
  for (const svg of st.querySelectorAll('.shark')) {
    main = go(svg, [
      { offset: 0, translate: `${dx}px 0`, easing: E.arrive },
      { offset: o(t.arrive), translate: '0px 0' },
      { offset: o(t.release), translate: '0px 0', easing: E.leave },
      { offset: 1, translate: `${dx}px 0` }]);
  }
  go(st.querySelector('.jaw-upper'), jaw(SHARK.open.upper));
  go(st.querySelector('.jaw-lower'), jaw(SHARK.open.lower));
  go(st.querySelector('.shk-icon'), [
    { offset: 0, transform: 'scale(1)' },
    { offset: o(t.bite), transform: 'scale(1)', easing: E.close },
    { offset: o(t.close), transform: `scale(${SHARK.bite.icon})` },
    { offset: o(t.hold), transform: `scale(${SHARK.bite.icon})`, easing: E.bounce },
    { offset: o(t.settle), transform: 'scale(1)' },
    { offset: 1, transform: 'scale(1)' }]);
  try { // the glow is the tile's own layer (::after): it fades in under the closed jaws
    go(tile, [{ offset: 0, opacity: 0 }, { offset: o(t.close), opacity: 0, easing: E.glow }, { offset: o(t.glow), opacity: 1 }, { offset: 1, opacity: 1 }],
      { pseudoElement: '::after', fill: 'none' });
  } catch { /* older browsers: the glow is simply there */ }
  // Windows: a still copy of the previous window stays underneath until the end; a copy of the new window (its real
  // content) unfolds over it from the bitten tile's side; the real new window is shown when the shark is done.
  // Copies only, so nothing on the layer can be clicked.
  const win = document.querySelector('#p-folders .dmid .win');
  if (win) {
    const panel = tile.closest('.panel'), pr = panel.getBoundingClientRect(), wr = win.getBoundingClientRect(), tr = tile.getBoundingClientRect();
    const copy = (node, rect, cls) => {
      const wrap = document.createElement('div'), n = node.cloneNode(true);
      n.removeAttribute('id'); n.querySelectorAll('[id]').forEach((x) => x.removeAttribute('id'));
      wrap.className = `dmid shk-win ${cls}`;
      Object.assign(wrap.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
      wrap.append(n);
      return wrap;
    };
    const fresh = copy(win, { x: wr.left - pr.left, y: wr.top - pr.top, w: wr.width, h: wr.height }, 'shk-new');
    st.prepend(fresh);
    if (r.back) {
      const old = copy(r.back.node, r.back.win, 'shk-old');
      st.prepend(old); // under the new one
      old.querySelectorAll('.wrows, .sets, .hlist').forEach((n, i) => { n.scrollTop = r.back.scroll[i] || 0; });
    }
    const R = getComputedStyle(win).borderTopLeftRadius;
    const top = Math.max(0, tr.top - wr.top), bottom = Math.max(0, wr.bottom - tr.bottom);
    const strip = tile.closest('.dsys') ? `inset(${top}px 0px ${bottom}px ${wr.width - 2}px round ${R})` : `inset(${top}px ${wr.width - 2}px ${bottom}px 0px round ${R})`;
    const full = `inset(0px 0px 0px 0px round ${R})`;
    go(fresh, [
      { offset: 0, opacity: 0, clipPath: strip },
      { offset: o(t.grow), opacity: 0, clipPath: strip },
      { offset: o(t.grow), opacity: 1, clipPath: strip, easing: E.grow },
      { offset: o(t.grown), opacity: 1, clipPath: full },
      { offset: 1, opacity: 1, clipPath: full }]);
    go(win, [{ opacity: 0 }, { opacity: 0 }]); // the real window appears when the layer goes, at the end
  }
  main.onfinish = () => { if (run === r) stopShark(); };
}
