// A hamster pops up in a corner and shoots confetti when you complete a task (from the "Hamster demo" brief).
// The drawing is traced from the six-pose reference picture (its colours and proportions, measured from its pixels);
// the poses (TRACKS) are the demo's "copy this" part, unchanged.
// Four corners: bottom left and right of Day, and of Folders (on the right it is mirrored, so it shoots inwards).
// It takes the corner where it covers the least text, so names stay readable.
// It comes up from behind the panel's bottom edge; the panel's edge and round corner cut it.
// Never catches clicks, hidden from screen readers, nothing with "reduce motion", no sound.
import { state } from './state.js?v=1.0.120';
import { toggleDone } from './actions.js?v=1.0.120';
import { isQuest, isSubQuest } from './goals-model.js?v=1.0.120';

// All values are in one location. Times are in ms, distances are in px.
export const HAMSTER = {
  corners: {
    day:          { panel: '#p-day',     side: 'left',  offset: 12 },
    dayRight:     { panel: '#p-day',     side: 'right', offset: 12 },
    folders:      { panel: '#p-folders', side: 'right', offset: 12 },
    foldersLeft:  { panel: '#p-folders', side: 'left',  offset: 12 },
  },
  box: [120, 110],             // px: the hamster box
  maxSameCorner: 2,            // then use the other corner
  inbox: '#5C9CE6',            // confetti colour for an Inbox task
  times: { peek: 160, look: 260, ready: 390, shoot: 450, cheer: 530, duck: 1300, end: 1500 },
  confetti: {
    pieces: 220, seeds: 8, maxPieces: 500,
    // A cannon shot: every piece flies steeply up, out past the top edge, to its own highest point (apex) above
    // the screen. The apexes are spread across the whole width, so the pieces then rain down over the whole screen.
    apex: { above: [40, 320], behind: 60 },   // px above the top edge · px behind the popper
    gravity: 1500,             // px/s² on the reference screen (scaled to the window): lower = slower rise
    dragUp: 0.6, dragDown: [2.25, 4],  // per second: little air on the way up, a lot on the way down
    //   (each piece gets its own: it rains at 375–670 px/s, so the rain spreads over the screen instead of one band)
    rain: [1900, 2350], fade: 600,
    stream: 140,               // ms: pieces leave the popper one after another over this time (a stream, not a flat band)   // ms each piece lives after its apex · fade-out at the end
    screen: [1456, 760],       // reference screen: speeds and gravity scale with the window's diagonal
    colors: ['#FFFFFF', '#FFD700', '#5C9CE6', '#F28FB8', '#86CF7A', '#B58CF0', '#22C3E6'],
  },
  // Things that count as a notification covering a corner (the other corner is used then).
  covers: '#toast:not([hidden]), #editor:not([hidden]), .remalerts > *, .bellpop:not([hidden]), .tour:not([hidden])',
};

const SVG = `<svg class="hamster" viewBox="0 0 240 220" aria-hidden="true">
  <g class="h-all">
    <g class="ear ear-left"><g transform="matrix(0.72993 0 0 0.72993 -391.21 -104.82)"><circle cx="606.5" cy="245" r="29" fill="#8C6239"/><circle cx="608" cy="245" r="19.5" fill="#C7988B"/></g></g>
    <g class="ear ear-right"><g transform="matrix(0.72993 0 0 0.72993 -391.21 -104.82)"><circle cx="719" cy="245" r="29.5" fill="#8C6239"/><circle cx="719" cy="245" r="19.5" fill="#C7988B"/></g></g>
    <g transform="matrix(0.72993 0 0 0.72993 -391.21 -104.82)"><path class="fur" fill="#BC8B55" d="M575,560 C577,480 580,450 584,430 C590,400 600,385 612,372 C600,364 590,352 586,338 C582,320 584,300 590,284 C598,262 615,240 640,234 C650,232 656,231 662,231 C668,231 674,232 684,234 C709,240 726,262 734,284 C740,300 742,320 738,338 C734,352 724,364 712,372 C724,385 734,400 740,430 C744,450 747,480 749,560 Z"/>
    <path class="stripe" fill="#8C6239" d="M650,232 C650,250 655,268 662,290 C669,268 674,250 674,232 C668,230.5 656,230.5 650,232 Z"/>
    <path class="belly" fill="#D6C6AB" d="M641,366 C638,380 632,392 627,404 C621,420 617,435 615,450 C612,480 612,520 612,560 L712,560 C712,520 712,480 709,450 C707,435 703,420 697,404 C692,392 686,380 683,366 Z"/>
    <ellipse class="chin" cx="663" cy="369" rx="22" ry="9" fill="#C3B193"/>
    <g class="face">
      <path class="muzzle" fill="#D6C6AB" d="M662,302 C656,302 648,304 640,309 C628,313 614,313 604,317 C596,320 590,324 582,330 L586,335 L579,340 L586,345 L582,350 C588,356 596,361 606,364 C624,366 644,365 662,364 C680,365 700,366 718,364 C728,361 736,356 742,350 L738,345 L745,340 L738,335 L742,330 C734,324 728,320 720,317 C710,313 696,313 684,309 C676,304 668,302 662,302 Z"/>
      <path class="whiskers" fill="none" stroke="#AA967A" stroke-width="2.6" stroke-linecap="round" d="M618,330 L601,330 M613,344 L588,350 M708,330 L725,330 M713,344 L739,350"/>
      <path class="nose" fill="#B9665B" d="M655,309 C657,305.5 670,305.5 672,309 C672,315 667,322 663.5,323 C660,322 655,315 655,309 Z"/>
      <path class="mouth-closed" fill="none" stroke="#3F1C28" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="M663.5,322 L663.5,336 M646,334 C650,343 660,343 663.5,336 C667,343 677,343 681,334"/>
      <g class="mouth-open"><path fill="#3F1C28" d="M645,332 C656,335 671,335 682,332 C683,350 675,364 663.5,365 C652,364 644,350 645,332 Z"/><path fill="#B97672" d="M652,356 C657,350 670,350 675,356 C672,362 668,365 663.5,365 C659,365 655,362 652,356 Z"/><path fill="#DCE4E5" d="M657.5,334.2 L669.5,334.2 L669,342 L664,342 L663.5,340 L663,342 L658,342 Z"/></g>
      <g class="eyes-open"><circle cx="623" cy="292.5" r="10.8" fill="#0F262E"/><circle cx="704" cy="292.5" r="10.8" fill="#0F262E"/><circle cx="628" cy="288" r="3" fill="#FFFFFF"/><circle cx="707.5" cy="288" r="3" fill="#FFFFFF"/></g>
      <path class="eyes-tight" fill="none" stroke="#0F262E" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round" d="M613,282 L629,290 L613,298 M715,282 L699,290 L715,298"/>
      <path class="eyes-happy" fill="none" stroke="#0F262E" stroke-width="5" stroke-linecap="round" d="M611,298 C615,283 637,283 641,298 M686,298 C690,283 712,283 716,298"/>
    </g></g>
    <g class="arm-wave"><g transform="matrix(0.72993 0 0 0.72993 -391.21 -104.82)"><ellipse cx="606" cy="386" rx="16" ry="19" fill="#BC8B55"/><path d="M603,380 L561,337" fill="none" stroke="#BC8B55" stroke-width="27" stroke-linecap="round"/><path d="M590,352 C595,358 600,363 605,368" fill="none" stroke="#8C6239" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M596,394 C606,400 614,405 622,410" fill="none" stroke="#8C6239" stroke-width="2.6" stroke-linecap="round"/>
      <g fill="#C7988B"><ellipse cx="555" cy="333" rx="12" ry="11"/><circle cx="545" cy="324.5" r="4.2"/><circle cx="550.5" cy="320" r="4.2"/><circle cx="557.5" cy="319" r="4.2"/><circle cx="564.5" cy="322.5" r="4"/></g></g></g>
    <g class="popper">
      <g transform="matrix(0.72993 0 0 0.72993 -391.21 -104.82)"><path class="string" fill="none" stroke="#DDBB1C" stroke-width="2.6" stroke-linecap="round" d="M684,426 C692,433 708,432 724,423"/></g>
      <g class="cone" transform="translate(147.5 190) rotate(-54) scale(0.97)">
        <path fill="#4F86C2" d="M-20,-4 L68,-19 L68,19 L-20,4 Z"/>
        <path fill="#D5DEE0" d="M-7.4,-6.14 L5.1,-8.29 L5.1,8.29 L-7.4,6.14 Z M17.7,-10.43 L30.3,-12.57 L30.3,12.57 L17.7,10.43 Z M42.9,-14.71 L55.4,-16.86 L55.4,16.86 L42.9,14.71 Z"/>
        <ellipse cx="69" cy="0" rx="7" ry="21" fill="#DDBB1C"/><ellipse cx="70" cy="0" rx="4.5" ry="16" fill="#12345A"/>
        <path class="flash" fill="none" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round" d="M92,0 L116,0 M90,-15 L110,-27 M90,15 L110,27 M82,30 L92,48"/>
      </g>
      <g transform="matrix(0.72993 0 0 0.72993 -391.21 -104.82)"><path fill="#BC8B55" d="M688,368 C702,370 716,378 724,390 L734,420 L710,433 C700,424 694,414 690,404 C688,392 687,380 688,368 Z"/><path d="M691,402 C694,416 700,426 708,431 M716,431 C722,431 727,428 731,423" fill="none" stroke="#8C6239" stroke-width="2.6" stroke-linecap="round"/>
      <ellipse cx="741" cy="402" rx="16" ry="17.5" transform="rotate(-20 741 402)" fill="#C7988B"/>
      <path d="M736,395 L746,394 M735,402 L746,401 M737,409 L748,408" fill="none" stroke="#A0675C" stroke-width="1.8" stroke-linecap="round"/></g>
    </g>
    <g class="arm-pull"><g transform="matrix(0.72993 0 0 0.72993 -391.21 -104.82)"><path fill="#BC8B55" d="M604,368 C622,370 638,374 643,378 C641,390 643,400 647,409 C636,413 618,411 600,404 Z"/><path fill="#BC8B55" d="M598,394 L640,402 C650,413 668,415 682,404 L690,426 C672,438 640,441 620,437 C608,430 600,418 594,404 Z"/>
      <path d="M593,404 C600,418 608,430 622,436 C636,439 652,438 664,435" fill="none" stroke="#8C6239" stroke-width="2.6" stroke-linecap="round"/>
      <ellipse cx="678" cy="421" rx="12" ry="11" fill="#C7988B"/>
      <path d="M681,414 L688,415 M683,420 L690,421 M681,426 L688,427" fill="none" stroke="#A0675C" stroke-width="1.8" stroke-linecap="round"/></g></g>
  </g>
</svg>`;

const out = (p) => 1 - (1 - p) ** 3;
const into = (p) => p * p * p;
const soft = (p) => p * p * (3 - 2 * p);

// Keyframes: [time, value, easing to this value]. y: 0 = full hamster, 92 = hidden.
const TRACKS = {
  y:      [[0, 92], [160, 50, out], [260, 50], [340, -6, out], [390, 0, soft], [450, 6, soft], [466, 0, out], [530, 0], [640, -11, out], [750, 0, into], [860, -8, out], [970, 0, into], [1300, 0], [1345, -4, out], [1500, 92, into]],
  sx:     [[0, 1], [260, 1], [310, .94, out], [390, 1, soft], [450, 1.1, soft], [466, .97, out], [530, .97], [640, .97, out], [750, 1.05, into], [800, 1, out], [860, .98, out], [970, 1.04, into], [1030, 1, out]],
  sy:     [[0, 1], [260, 1], [310, 1.08, out], [390, 1, soft], [450, .88, soft], [466, 1.03, out], [530, 1.03], [640, 1.04, out], [750, .94, into], [800, 1, out], [860, 1.03, out], [970, .95, into], [1030, 1, out]],
  tilt:   [[0, 0], [390, 0], [450, 4, soft], [466, -8, out], [530, -8], [640, 0, soft]],
  popper: [[0, 45], [260, 45], [390, 0, out], [450, 12, soft], [466, -12, out], [530, -12], [640, -6, soft], [1300, -6], [1500, 30, into]],
  ears:   [[0, 0], [160, 0], [190, 12, out], [220, -4, soft], [250, 0, soft], [450, 10, soft], [466, -14, out], [530, -14], [640, 0, soft]],
  wave:   [[0, 0], [530, 20], [640, -10, soft], [750, 14, soft], [860, -10, soft], [970, 14, soft], [1080, -10, soft], [1190, 14, soft], [1300, 0, soft]],
};

function valueAt(track, t) {
  let a = track[0];
  for (const b of track) {
    if (t < b[0]) return a[1] + (b[1] - a[1]) * (b[2] || ((p) => p))((t - a[0]) / (b[0] - a[0]));
    a = b;
  }
  return a[1];
}
const poseAt = (t) => Object.fromEntries(Object.entries(TRACKS).map(([name, track]) => [name, valueAt(track, t)]));
const mix = (a, b, p) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + (b[k] - a[k]) * p]));
// Speeds and gravity follow the window size, so the confetti fills a phone and a big screen alike.
const fit = () => Math.hypot(innerWidth, innerHeight) / Math.hypot(...HAMSTER.confetti.screen);
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

export const hamster = {
  clock: null,       // null = no hamster on the page
  stage: null, box: null, corner: null, from: null, shot: false, color: null, speed: 1,
  lastCorner: null, sameCount: 0,
  pieces: [], canvas: null, frame: 0, lastTime: 0,

  // Call this only when a task changes from open to done.
  celebrate(folderColor = HAMSTER.inbox, forcedCorner) {
    if (reduced()) return;
    this.color = folderColor;
    const T = HAMSTER.times;
    if (this.clock === null) {
      const corner = (forcedCorner && this.cornerRect(forcedCorner) ? forcedCorner : null) || this.pickCorner();
      if (!corner) return;
      this.mount(corner);
      this.clock = 0; this.shot = false; this.from = poseAt(T.ready);
    } else if (this.shot) {
      // The hamster is already here: crouch from the current pose and shoot again (no new PEEK).
      this.from = this.pose(); this.clock = T.ready; this.shot = false;
    }
    // Before the shot, the same shot is for all completed tasks.
    if (!this.frame) { this.lastTime = performance.now(); this.frame = requestAnimationFrame((now) => this.tick(now)); }
  },

  // The corner box on screen, or null when it can't be seen.
  cornerRect(name) {
    const c = HAMSTER.corners[name], panel = document.querySelector(c.panel);
    if (!panel) return null;
    const r = panel.getBoundingClientRect();
    if (r.width <= 160 || r.height <= 160 || r.bottom <= HAMSTER.box[1] || r.bottom > innerHeight + 1) return null;
    const left = c.side === 'left' ? r.left + c.offset : r.right - c.offset - HAMSTER.box[0];
    if (left < 0 || left + HAMSTER.box[0] > innerWidth) return null;
    return { left, right: left + HAMSTER.box[0], top: r.bottom - HAMSTER.box[1], bottom: r.bottom };
  },
  covered(rect, by = HAMSTER.covers) {
    return [...document.querySelectorAll(by)].some((el) => {
      const r = el.getBoundingClientRect();
      return r.width && r.height && overlaps(rect, r);
    });
  },
  // How much text the hamster would cover there (px²).
  textUnder(name, rect) {
    const panel = document.querySelector(HAMSTER.corners[name].panel), range = document.createRange();
    const walk = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT, (n) => (n.data.trim() && !n.parentElement.closest('.hamster-stage') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT));
    let sum = 0;
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const box = n.parentElement.getBoundingClientRect(); // a long name is cut off at its own box
      if (!overlaps(rect, box)) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) sum += Math.max(0, Math.min(rect.right, r.right, box.right) - Math.max(rect.left, r.left, box.left)) * Math.max(0, Math.min(rect.bottom, r.bottom) - Math.max(rect.top, r.top));
    }
    return sum;
  },
  pickCorner() {
    const seen = Object.keys(HAMSTER.corners).map((name) => [name, this.cornerRect(name)]).filter(([, r]) => r);
    const clear = seen.filter(([, r]) => !this.covered(r)).map(([n]) => n);
    // Only one corner (phones) and a message over its lower part: still come, and peek out above the message.
    let free = clear.length ? clear : seen.filter(([, r]) => !this.covered(r, '#editor:not([hidden])')).map(([n]) => n);
    if (!free.length) return null;
    const text = new Map(seen.map(([n, r]) => [n, free.includes(n) ? this.textUnder(n, r) : 0])), least = Math.min(...free.map((n) => text.get(n)));
    free = free.filter((n) => text.get(n) === least);
    let name = free[Math.floor(Math.random() * free.length)];
    if (name === this.lastCorner && this.sameCount >= HAMSTER.maxSameCorner && free.length > 1) name = free.find((n) => n !== name);
    this.sameCount = name === this.lastCorner ? this.sameCount + 1 : 1;
    this.lastCorner = name;
    return name;
  },

  mount(name) {
    const c = HAMSTER.corners[name];
    const stage = document.createElement('div');
    stage.className = 'hamster-stage';
    stage.setAttribute('aria-hidden', 'true');
    stage.innerHTML = `<div class="hamster-box">${SVG}</div>`;
    this.stage = stage; this.box = stage.firstChild; this.corner = name;
    this.box.style[c.side] = c.offset + 'px';
    this.box.classList.toggle('mirror', c.side === 'right');
    this.keep();
  },
  // The panels redraw their content often (each change): put the stage back on top if a redraw took it away.
  keep() {
    if (!this.stage) return;
    const panel = document.querySelector(HAMSTER.corners[this.corner].panel);
    if (panel && (this.stage.parentNode !== panel || this.stage.nextSibling)) panel.append(this.stage);
  },
  unmount() { this.stage?.remove(); this.stage = this.box = this.corner = null; this.clock = null; },

  pose() {
    const T = HAMSTER.times, t = this.clock;
    return t >= T.ready && t < T.shoot ? mix(this.from, poseAt(T.shoot), soft((t - T.ready) / (T.shoot - T.ready))) : poseAt(t);
  },

  draw() {
    const T = HAMSTER.times, t = this.clock, p = this.pose();
    const $ = (s) => this.box.querySelector(s), show = (s, on) => { $(s).style.display = on ? '' : 'none'; };
    $('.h-all').style.transform = `translateY(${p.y * 2}px) rotate(${p.tilt}deg) scale(${p.sx}, ${p.sy})`;
    $('.popper').style.transform = `rotate(${p.popper}deg)`;
    $('.arm-wave').style.transform = `rotate(${p.wave}deg)`;
    $('.ear-left').style.transform = `rotate(${-p.ears}deg)`;
    $('.ear-right').style.transform = `rotate(${p.ears}deg)`;
    const before = t < T.ready, happy = t >= T.cheer;
    show('.eyes-open', before); show('.eyes-tight', !before && !happy); show('.eyes-happy', happy);
    show('.mouth-closed', !happy); show('.mouth-open', happy);
    show('.arm-pull', !happy); show('.arm-wave', happy);
    show('.string', t < T.shoot); show('.flash', t >= T.shoot && t < T.cheer);
  },

  shoot() {
    const C = HAMSTER.confetti, mirror = this.box.classList.contains('mirror');
    const cone = this.box.querySelector('.cone').getScreenCTM();
    const x = cone.a * 76 + cone.e, y = cone.b * 76 + cone.f;      // centre of the popper opening
    const rand = (a, b) => a + Math.random() * (b - a), A = C.apex, d = C.dragUp, g = C.gravity * fit();
    // How high a piece rises when it reaches its apex after t seconds (drag + gravity), and the reverse.
    const rise = (t) => { const e = Math.exp(-d * t); return (g / d / d) * (Math.exp(d * t) - 1) * (1 - e) - (g / d) * (t - (1 - e) / d); };
    const apexTime = (h) => { let lo = 0.02, hi = 3; for (let j = 0; j < 40; j++) { const m = (lo + hi) / 2; if (rise(m) < h) lo = m; else hi = m; } return hi; };
    for (let i = 0; i < C.pieces; i++) {
      const tx = mirror ? rand(0, x + A.behind) : rand(x - A.behind, innerWidth);
      const ta = apexTime(y + rand(...A.above)), k = (1 - Math.exp(-d * ta)) / d;
      this.pieces.push({
        x, y, vx: (tx - x) / k, vy: -(g / d) * (Math.exp(d * ta) - 1),
        shape: i < C.seeds ? 'seed' : i % 3 ? 'paper' : 'dot',
        color: i % 2 ? this.color : C.colors[i / 2 % C.colors.length],
        turn: rand(0, 6.3), turnSpeed: rand(-9, 9), flip: rand(0, 6.3), flipSpeed: rand(6, 14),
        age: 0, life: ta * 1000 + rand(...C.rain), down: rand(...C.dragDown), wait: rand(0, C.stream),
      });
    }
    this.pieces.splice(0, Math.max(0, this.pieces.length - C.maxPieces));
  },

  drawConfetti(dt) {
    if (!this.pieces.length) return;
    if (!this.canvas) { this.canvas = document.createElement('canvas'); this.canvas.className = 'hamster-confetti'; this.canvas.setAttribute('aria-hidden', 'true'); document.body.append(this.canvas); }
    const C = HAMSTER.confetti, k = devicePixelRatio || 1, s = dt / 1000, g = this.canvas.getContext('2d');
    const w = Math.round(innerWidth * k), h = Math.round(innerHeight * k);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
    const up = Math.exp(-C.dragUp * s), gs = C.gravity * fit() * s;
    for (const p of this.pieces) {
      if (p.wait > 0) { p.wait -= dt; continue; }   // still in the popper
      p.age += dt; const slow = p.vy < 0 ? up : Math.exp(-p.down * s); p.vx *= slow; p.vy = p.vy * slow + gs;
      p.x += p.vx * s; p.y += p.vy * s; p.turn += p.turnSpeed * s; p.flip += p.flipSpeed * s;
      g.setTransform(k, 0, 0, k, p.x * k, p.y * k); g.rotate(p.turn);
      g.globalAlpha = Math.max(0, Math.min(1, (p.life - p.age) / C.fade));
      g.fillStyle = p.color; g.beginPath();
      if (p.shape === 'dot') { g.arc(0, 0, 3, 0, 7); g.fill(); }
      else if (p.shape === 'paper') { g.scale(1, Math.cos(p.flip)); g.fillRect(-2.5, -4.5, 5, 9); }
      else { // sunflower seed
        g.fillStyle = '#F3EBDA'; g.moveTo(0, -7); g.bezierCurveTo(5, -2, 5, 6, 0, 6); g.bezierCurveTo(-5, 6, -5, -2, 0, -7); g.fill();
        g.strokeStyle = '#5A4630'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(-1.5, -2.5); g.lineTo(-1.7, 4); g.moveTo(1.5, -2.5); g.lineTo(1.7, 4); g.stroke();
      }
    }
    this.pieces = this.pieces.filter((p) => p.age < p.life);
    if (!this.pieces.length) { this.canvas.remove(); this.canvas = null; }   // leave nothing on the page
  },

  tick(now) {
    const dt = Math.min(50, Math.max(0, now - this.lastTime)) * this.speed;   // 50 ms limit after a pause
    this.lastTime = now;
    if (this.clock !== null) {
      this.clock += dt;
      if (this.clock >= HAMSTER.times.end) this.unmount();
      else {
        this.keep();
        this.draw();
        if (!this.shot && this.clock >= HAMSTER.times.shoot) { this.shot = true; this.shoot(); }
      }
    }
    this.drawConfetti(dt);
    this.frame = this.clock !== null || this.pieces.length ? requestAnimationFrame((t) => this.tick(t)) : 0;
  },
};

// Called by the panels after each redraw.
export const keepHamster = () => hamster.keep();

// The test controls (corner buttons, speed, Play) only appear on a local server.
const onTestPage = () => /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const folderColor = (t) => (t.cat && (state.folders.find((f) => f.id === t.cat) || {}).color) || HAMSTER.inbox;

// Phones: the editor fills the screen, so the hamster waits until it is closed, and then comes once, unless the task was
// reopened meanwhile (`still`). PC: "Complete" closes the editor in the same moment, so its corners are free a moment later.
let waiting = null;
function cheerFor(t, still = () => true) {
  const play = () => { if (still()) hamster.celebrate(folderColor(t), test.corner || undefined); };
  const sheet = document.getElementById('editor');
  if (!sheet || sheet.hidden) { play(); return; }
  if (innerWidth >= 900) { setTimeout(play); return; }
  if (waiting) waiting.disconnect();
  waiting = new MutationObserver(() => { if (sheet.hidden) { waiting.disconnect(); waiting = null; play(); } });
  waiting.observe(sheet, { attributes: true, attributeFilter: ['hidden'] });
}

// Complete or reopen a task from the Day or Folders view, or from an editor. Only open → done plays the hamster,
// after the task has changed (it never waits for the hamster). Undo and sync don't come through here.
// Goals (quests, sub-goals, a number that reaches its target) and met habits send 'tm:goal-done' from wherever they are completed.
export function toggleWithHamster(id) {
  const t = state.tasks.find((x) => x.id === id);
  const gm = new Map(state.goals.map((g) => [g.id, g]));
  const cheer = t && t.status === 'active' && !isQuest(t, gm) && !isSubQuest(t, gm);
  const done = toggleDone(id);
  if (cheer) Promise.resolve(done).then((res) => { if (res) cheerFor(t, () => t.repeat || (state.tasks.find((x) => x.id === id) || {}).status === 'done'); });
  return done;
}

if (typeof document !== 'undefined') {
  document.addEventListener('tm:goal-done', (e) => cheerFor(e.detail));
}

/* ---------- Test page only: corner buttons, speed, play (local server) ---------- */
const ls = typeof localStorage !== 'undefined' ? localStorage : null;
const test = { corner: ls?.getItem('tm2.hamCorner') || '' };
hamster.speed = +(ls?.getItem('tm2.hamSpeed') || 1);

function initTest() {
  if (!onTestPage() || document.getElementById('hamTest')) return;
  const bar = document.createElement('div');
  bar.id = 'hamTest'; bar.className = 'shk-test ham-test';
  const seg = (key, opts, cur) => `<span class="seg" data-ham="${key}">${opts.map(([v, l]) => `<button type="button" value="${v}" aria-pressed="${String(v) === String(cur)}">${l}</button>`).join('')}</span>`;
  bar.innerHTML = `<b>Hamster</b>${seg('corner', [['', 'Random'], ['day', 'Day ←'], ['dayRight', 'Day →'], ['foldersLeft', 'Folders ←'], ['folders', 'Folders →']], test.corner)}`
    + `${seg('speed', [['1', '1×'], ['0.25', '0.25×']], hamster.speed)}<button type="button" class="btn" data-ham-play>Play</button>`;
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-ham-play')) { hamster.celebrate(HAMSTER.confetti.colors[3 + Math.floor(Math.random() * 4)], test.corner || undefined); return; }
    const s = b.closest('[data-ham]'); if (!s) return;
    [...s.children].forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    if (s.dataset.ham === 'corner') { test.corner = b.value; ls?.setItem('tm2.hamCorner', b.value); }
    else { hamster.speed = +b.value; ls?.setItem('tm2.hamSpeed', b.value); }
  });
  document.body.append(bar);
}
if (typeof document !== 'undefined' && document.body) initTest();
