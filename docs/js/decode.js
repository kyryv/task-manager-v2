// Text decode: when a folder opens its subfolder (or goes back up), the window's
// texts scramble and then settle letter by letter, left to right (1.0.76).
// Vanilla take on the "DecryptedText" idea: each letter keeps its own width
// (a hidden copy of the real letter), so nothing in the layout moves.

export const DECODE = {
  lead: 40,          // ms every letter is scrambled before the first one settles
  step: 14,          // ms between two letters settling
  rowDelay: 18,      // extra delay per row, so rows settle one after another
  maxTotal: 380,     // nothing takes longer than this
  swap: 35,          // ms between two random glyphs on a scrambled letter
  scrambledOpacity: 0.55,
  pool: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789#%&*+?<>/',
  targets: ['.dmid .win .whead h3', '.dmid .win .whead .wn', '.dmid .win .wsum', '.dmid .win .wrows .title'],
};

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let run = null; // { t0, root, raf }

export function decodeWindow(root) {
  if (reduced() || !root) return;
  stop();
  run = { t0: performance.now(), root, raf: 0 };
  prepare();
  run.raf = requestAnimationFrame(frame);
}
// The Folders panel redraws itself on every change; a redraw mid-decode picks up at the same moment.
export function keepDecode(root) {
  if (!run) return;
  run.root = root;
  prepare();
}

export function stopDecode() { stop(); }
function stop() {
  if (!run) return;
  cancelAnimationFrame(run.raf);
  run.root.querySelectorAll('[data-dc]').forEach(restore);
  run = null;
}

function prepare() {
  const { root } = run;
  let row = 0;
  for (const sel of DECODE.targets) {
    root.querySelectorAll(sel).forEach((el) => {
      if (el.dataset.dc || el.childElementCount) return; // plain text only
      const text = el.textContent;
      if (!text.trim()) return;
      const delay = sel.includes('wrows') ? Math.min(++row, 8) * DECODE.rowDelay : 0;
      const letters = [...text].filter((c) => !/\s/.test(c)).length;
      const step = Math.min(DECODE.step, (DECODE.maxTotal - DECODE.lead - delay) / Math.max(1, letters));
      el.dataset.dc = text;
      let k = 0;
      el.innerHTML = `<span class="sr">${esc(text)}</span><span aria-hidden="true">${[...text].map((c) => /\s/.test(c) ? c
        : `<span class="dc" data-at="${Math.round(DECODE.lead + delay + step * k++)}"><span class="dcg">${esc(c)}</span><span class="dcs"></span></span>`).join('')}</span>`;
    });
  }
}

function frame(now) {
  if (!run) return;
  const t = now - run.t0;
  let left = 0;
  run.root.querySelectorAll('.dc').forEach((cell) => {
    if (t >= +cell.dataset.at) { cell.classList.add('in'); return; }
    left++;
    const s = cell.lastChild;
    if (!s.dataset.t || now - s.dataset.t > DECODE.swap) { s.textContent = DECODE.pool[(Math.random() * DECODE.pool.length) | 0]; s.dataset.t = now; }
  });
  if (left && t < DECODE.maxTotal + 100) run.raf = requestAnimationFrame(frame);
  else stop();
}

function restore(el) { el.textContent = el.dataset.dc; delete el.dataset.dc; }
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Hover on a folder's name: the text decodes into another word (e.g. "Edit") and back (1.0.76).
export const SWAP = { every: 30, steps: 5 };
export function swapText(el, to, done) {
  if (!el || to == null) return;
  clearInterval(el._sw);
  delete el.dataset.dc; // a folder-change decode must not put the old text back over this one
  if (reduced()) { el.textContent = to; done && done(); return; }
  const from = el.textContent, len = Math.max(from.length, to.length);
  let k = 0;
  el._sw = setInterval(() => {
    k++;
    const keep = Math.round(to.length * k / SWAP.steps);
    if (k >= SWAP.steps) { clearInterval(el._sw); el.textContent = to; done && done(); return; }
    const n = Math.round(len + (to.length - len) * k / SWAP.steps);
    let out = to.slice(0, keep);
    for (let i = keep; i < n; i++) out += DECODE.pool[(Math.random() * DECODE.pool.length) | 0];
    el.textContent = out;
  }, SWAP.every);
}
