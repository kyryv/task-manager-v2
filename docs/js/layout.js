// 2×2 grid: draggable borders (and the corner knob), double-click to reset, arrow keys when focused,
// sizes remembered per device, maximise one panel, and bottom tabs on phones.
import { loadPrefs, savePrefs } from './state.js?v=1.0.111';
import { showToast } from './toast.js?v=1.0.111';
import { history } from './undo.js?v=1.0.111';
import { icon } from './icons.js?v=1.0.111';
import { dayShare } from './model.js?v=1.0.111';

const grid = document.getElementById('grid');
const MIN_W = 320, MIN_H = 240, GAP = 12;
export const PANELS = [
  ['day', 'Day', 'task'],
  ['calendar', 'Calendar', 'calendar'],
  ['folders', 'Folders', 'folder'],
];

// Day and Calendar get 60% of the width, Folders 40%, but on a smaller screen enough for its folder icons (below
// 602 px it has only chips, see app.css), up to half. People who already used the app on this device (they saw the
// tour) and never moved a border keep the halves they know. The choice is saved as soon as the grid has a size, because
// the tour ends later.
const COL = 0.6, ROW = 0.5, OLD_COL = 0.5, ICONS_W = 604;
const firstCol = () => { const w = grid.clientWidth - GAP; return w > 2 * MIN_W ? Math.max(OLD_COL, Math.min(COL, 1 - ICONS_W / w)) : COL; };
// A window beside another one (900 to 1199 px) has its own border positions, so it does not change the ones of the
// large window. Day gets a little more than half there: it shows the tasks and the schedule side by side.
const mid = matchMedia('(max-width: 1199px) and (min-width: 900px)'), MID_COL = 0.56;
const p = loadPrefs();
let choose = !p.split && !p.tourDone, key, c, r;
// r = ROW, exactly half: nobody has moved this border (or it was reset). Then the height of the window decides (model.js).
const row = () => (r === ROW ? dayShare(grid.clientHeight - GAP) : r);
if (choose && mid.matches) { choose = false; savePrefs({ split: { c: MID_COL, r: ROW } }); }
function read() {
  key = mid.matches ? 'splitMid' : 'split';
  const s = loadPrefs()[key];
  c = s?.c ?? (mid.matches ? MID_COL : choose ? COL : OLD_COL); r = s?.r ?? ROW;
}
read();
const resetCol = () => (mid.matches ? MID_COL : firstCol());

function clamp() {
  const w = grid.clientWidth - GAP, h = grid.clientHeight - GAP;
  if (w > 2 * MIN_W) c = Math.min(1 - MIN_W / w, Math.max(MIN_W / w, c));
  if (h > 2 * MIN_H && r !== ROW) r = Math.min(1 - MIN_H / h, Math.max(MIN_H / h, r));
}
function apply() {
  if (choose && grid.clientWidth) { choose = false; c = firstCol(); save(); }
  clamp();
  grid.style.setProperty('--c', c.toFixed(4));
  grid.style.setProperty('--r', row().toFixed(4));
  const v = document.getElementById('splitV'), hz = document.getElementById('splitH');
  v.setAttribute('aria-valuenow', Math.round(c * 100)); v.setAttribute('aria-valuemin', '0'); v.setAttribute('aria-valuemax', '100');
  hz.setAttribute('aria-valuenow', Math.round(row() * 100)); hz.setAttribute('aria-valuemin', '0'); hz.setAttribute('aria-valuemax', '100');
}
const save = () => savePrefs({ [key]: { c, r } });

function drag(el, axes) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    grid.classList.add('dragging');
    const box = grid.getBoundingClientRect();
    const move = (ev) => {
      if (axes.includes('x')) c = (ev.clientX - box.left - GAP / 2) / (box.width - GAP);
      if (axes.includes('y')) r = (ev.clientY - box.top - GAP / 2) / (box.height - GAP);
      apply();
    };
    const up = () => { el.removeEventListener('pointermove', move); grid.classList.remove('dragging'); save(); };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up, { once: true });
    el.addEventListener('pointercancel', up, { once: true });
  });
  el.addEventListener('dblclick', () => {
    const before = { c, r }, at = key;
    if (axes.includes('x')) c = resetCol();
    if (axes.includes('y')) r = ROW;
    apply(); save();
    const back = history.push({ label: 'Panel sizes reset', run: () => { savePrefs({ [at]: before }); read(); apply(); } });
    showToast('Panel sizes reset', () => { if (history.take(back)) back.run(); });
  });
  el.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 0.1 : 0.03;
    let used = true;
    if (axes.includes('x') && e.key === 'ArrowLeft') c -= step;
    else if (axes.includes('x') && e.key === 'ArrowRight') c += step;
    else if (axes.includes('y') && e.key === 'ArrowUp') r = row() - step;
    else if (axes.includes('y') && e.key === 'ArrowDown') r = row() + step;
    else if (e.key === 'Home' || e.key === 'Enter') { c = axes.includes('x') ? resetCol() : c; r = axes.includes('y') ? ROW : r; }
    else used = false;
    if (used) { e.preventDefault(); apply(); save(); }
  });
}

/* ---------- maximise ---------- */
// Phones show one panel at a time, so there is nothing to maximise: it would only hide the other tabs.
const onPhone = () => tabs.getClientRects().length > 0;
export function maximise(name) {
  if (name && onPhone()) return;
  if (!name || grid.dataset.max === name) { delete grid.dataset.max; grid.querySelectorAll('.panel').forEach((x) => x.removeAttribute('data-max-on')); return; }
  grid.dataset.max = name;
  grid.querySelectorAll('.panel').forEach((x) => x.toggleAttribute('data-max-on', x.dataset.panel === name));
}
export const isMaximised = () => !!grid.dataset.max;

/* ---------- phone tabs ---------- */
const tabs = document.getElementById('tabs');
let tab = p.tab || 'day';
// Phones: switching tabs slides the panels (new tab to the right of the old one → it comes in from the right).
// A new switch during a slide finishes the old one at once. No slide when the device asks for reduced motion.
let tx = null;
function endSlide() {
  if (!tx) return;
  clearTimeout(tx.timer);
  tx.out.classList.remove('tx-out', 'tx-fwd', 'tx-back'); tx.inn.classList.remove('tx-in', 'tx-fwd', 'tx-back');
  grid.classList.remove('sliding'); tx = null;
}
export function showTab(name, { animate = false, forward } = {}) {
  endSlide();
  if (isMaximised() && onPhone()) maximise(null); // a panel made large before the window became narrow
  const prev = tab;
  tab = name;
  savePrefs({ tab });
  grid.querySelectorAll('.panel').forEach((x) => x.classList.toggle('on', x.dataset.panel === name));
  tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
  const out = document.getElementById('p-' + prev), inn = document.getElementById('p-' + name);
  if (animate && prev !== name && out && inn && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const idx = (k) => PANELS.findIndex((x) => x[0] === k);
    const dir = (forward ?? idx(name) > idx(prev)) ? 'tx-fwd' : 'tx-back';
    grid.classList.add('sliding'); out.classList.add('tx-out', dir); inn.classList.add('tx-in', dir);
    tx = { out, inn, timer: setTimeout(endSlide, 260) };
  }
}
// A panel can be behind another tab (phones) or behind a large panel.
export const onScreen = (name) => document.getElementById('p-' + name).getClientRects().length > 0;
// Phones: another tab than Day is on screen.
export const awayFromDay = () => tab !== 'day' && onPhone();
export function focusPanel(name) {
  const el = document.getElementById('p-' + name);
  if (!el) return;
  if (getComputedStyle(tabs).display !== 'none') showTab(name);
  el.focus({ preventScroll: true });
}

export function initLayout() {
  drag(document.getElementById('splitV'), 'x');
  drag(document.getElementById('splitH'), 'y');
  drag(document.getElementById('knob'), 'xy');
  apply();
  mid.addEventListener('change', () => { read(); apply(); });
  new ResizeObserver(apply).observe(grid);
  tabs.setAttribute('role', 'tablist');
  tabs.innerHTML = PANELS.map(([k, label, ic]) =>
    `<button type="button" role="tab" data-tab="${k}" aria-controls="p-${k}"><span>${icon(ic, 16)}</span><span>${label}</span></button>`).join('');
  tabs.addEventListener('click', (e) => { const b = e.target.closest('button[data-tab]'); if (b) showTab(b.dataset.tab, { animate: true }); });
  showTab(tab);
  // Double-click a panel title to maximise it; Esc (handled in app.js) returns.
  grid.addEventListener('dblclick', (e) => { const h = e.target.closest('.phead h2'); if (h) maximise(h.closest('.panel').dataset.panel); });
}
