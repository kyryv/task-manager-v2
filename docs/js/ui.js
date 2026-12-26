/* ---------- windows: every dialog that covers the app ---------- */
// One set of rules for all of them: Tab stays inside, Escape closes the top one only, the focus goes back to where it
// was, and typed text is never lost without a question.
//   openWindow(el, { typed: () => the text that is not saved yet, or '', onLeave: () => closed by Escape or a click beside it })
//   closeWindow(el): after saving, or a button such as Cancel. Never hide such an element in another way.
const windows = []; // the open ones, the top one last
const topWindow = () => windows[windows.length - 1];
export const windowOpen = () => windows.length > 0;
export function openWindow(el, { typed = () => '', onLeave = () => {} } = {}) {
  const at = windows.findIndex((w) => w.el === el);
  if (at >= 0) windows.splice(at, 1);
  el.style.zIndex = 70 + windows.length; // the newest is on top, whatever its place in the page
  windows.push({ el, typed, onLeave, back: document.activeElement });
  el.hidden = false;
}
export function closeWindow(el) {
  const at = windows.findIndex((w) => w.el === el);
  if (at < 0) return;
  const [w] = windows.splice(at, 1);
  el.hidden = true;
  if (w.back && document.contains(w.back)) w.back.focus();
}
// Escape, or a click beside the card (which does nothing while there is text: one wrong tap must not cost it).
export async function leaveWindow({ beside = false } = {}) {
  const w = topWindow(); if (!w) return;
  const text = w.typed().trim();
  if (text) {
    if (beside) return;
    const drop = await ask({ title: 'Discard your text?', text: `“${text.length > 80 ? text.slice(0, 78) + '…' : text}” is not saved yet.`,
      buttons: [{ label: 'Discard', value: true, kind: 'danger' }, { label: 'Keep editing', value: false, kind: 'primary' }], cancel: null });
    if (!drop || !windows.includes(w)) return;
  }
  closeWindow(w.el);
  w.onLeave();
}
const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])';
const reachable = (box) => [...box.querySelectorAll(FOCUSABLE)].filter((x) => !x.disabled && x.tabIndex >= 0 && x.getClientRects().length);
// An open editor lies over a part of the page. Tab leaves out what is behind it.
function skipCovered(e) {
  const sheet = document.getElementById('editor'); if (sheet.hidden) return;
  const s = sheet.getBoundingClientRect(), all = reachable(document), step = e.shiftKey ? -1 : 1, at = all.indexOf(document.activeElement);
  const covered = (el) => {
    if (sheet.contains(el)) return false;
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x < s.left || x > s.right) return false;
    const top = document.elementFromPoint(x, y); // nothing: it is scrolled out of the window
    return !top || sheet.contains(top) || !(el.contains(top) || top.contains(el));
  };
  if (at < 0) return;
  let i = at + step;
  if (!all[i] || !covered(all[i])) return; // the browser moves on to the next one
  while (all[i] && covered(all[i])) i += step;
  e.preventDefault();
  const to = all[i] || all.filter((x) => !covered(x)).at(step > 0 ? 0 : -1);
  to.focus();
  if (to.select) to.select();
}
// A group where one of several is chosen ("Task | Deadline"): Tab stops once, the arrow keys choose.
function chooseWithArrows(e) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], group = step && e.target.closest?.('[role="radiogroup"]');
  if (!group || e.ctrlKey || e.altKey || e.metaKey) return false;
  e.preventDefault(); e.stopImmediatePropagation(); // these keys also change the day
  const all = [...group.querySelectorAll('[role="radio"]')], name = group.getAttribute('aria-label');
  const to = all[(all.indexOf(e.target.closest('[role="radio"]')) + step + all.length) % all.length];
  to.focus(); to.click();
  // The choice can draw the group again: the focus goes to the chosen one.
  const back = () => {
    const a = document.activeElement; if (a !== document.body && a.isConnected && a.getAttribute('role') !== 'radio') return;
    const now = [...document.querySelectorAll('[role="radiogroup"]')].find((g) => g.getAttribute('aria-label') === name && g.getClientRects().length);
    now?.querySelector('[aria-checked="true"]')?.focus();
  };
  requestAnimationFrame(() => requestAnimationFrame(back));
  return true;
}
export function initWindows() {
  document.addEventListener('keydown', (e) => {
    if (chooseWithArrows(e) || e.key !== 'Tab' || e.defaultPrevented) return;
    const tour = document.getElementById('tour'), box = topWindow()?.el || (tour.hidden ? null : tour);
    if (!box) { skipCovered(e); return; }
    const all = reachable(box);
    const at = all.indexOf(document.activeElement), end = e.shiftKey ? 0 : all.length - 1;
    if (at >= 0 && at !== end) return; // the browser moves on to the next one
    e.preventDefault();
    all[all.length - 1 - end]?.focus();
  });
  document.addEventListener('click', (e) => { if (topWindow() && e.target === topWindow().el) leaveWindow({ beside: true }); });
}

// A styled question dialog (replaces the browser's confirm()). Resolves with the chosen value, or null.
//   ask({ title, text, buttons: [{ label, value, kind: 'primary' | 'danger' | '' }], cancel: 'Cancel' | null, soft: true → the app stays visible behind it })
import { icon } from './icons.js?v=1.0.119';
let box = null;
export function ask({ title, text = '', buttons, cancel = 'Cancel', soft = false, html = '', card = '', onPick = null }) {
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
  box.innerHTML = `<div class="modalcard ${card}">${html || `<h2 id="askTitle">${esc(title)}</h2>`}${text ? text.split('\n').map((l) => `<p>${esc(l)}</p>`).join('') : ''}
    <div class="modalbtns">${cancel ? `<button type="button" class="btn" data-ask="">${esc(cancel)}</button>` : ''}${buttons.map((b, i) =>
      `<button type="button" class="btn ${b.kind || ''}" data-ask="${i + 1}">${b.html || esc(b.label)}</button>`).join('')}</div></div>`;
  box.classList.toggle('soft', soft);
  let done;
  openWindow(box, { onLeave: () => done(null) });
  (box.querySelector('.btn.primary') || box.querySelector('[data-ask="1"]')).focus();
  return new Promise((resolve) => {
    done = (v) => { if (onPick) onPick(v, box); closeWindow(box); box.onclick = null; resolve(v); };
    box.onclick = (e) => {
      const b = e.target.closest('[data-ask]');
      if (b) done(b.dataset.ask ? buttons[+b.dataset.ask - 1].value : null);
    };
  });
}
export const isAsking = () => !!box && !box.hidden;

// "Quest achieved!": a trophy, the goal, what it took, and where to keep it. Resolves true for the Trophy shelf; Done is the default.
export function askTrophyPlace(title, facts) {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return ask({
    card: 'trophycard', soft: true, cancel: null,
    html: `<div class="tpart">${icon('trophy', TROPHY_SIZE)}</div>
      <p class="tpkick">${icon('done', 16)}QUEST ACHIEVED</p><h2 id="askTitle">${esc(title)}</h2>
      ${facts.length ? `<p class="tpfacts">${facts.map((f) => `<span>${esc(f)}</span>`).join('')}</p>` : ''}<p class="tpq">Where should it go?</p>`,
    buttons: [{ html: icon('trophy', 16) + 'Trophy shelf', value: true, kind: 'tpshelf' }, { html: icon('done', 16) + 'Done', value: false, kind: 'primary' }],
    onPick: (v, dlg) => { if (v === true) flyTrophy(dlg.querySelector('.tpart svg').getBoundingClientRect()); },
  }).then((v) => v === true);
}

// Trophy shelf chosen: the trophy leaves the window and flies in an arc into Quests, which lights up when it lands.
const TROPHY_SIZE = 72;
const FLY = { ms: 850, lift: 90, end: 20, glow: 700 };
const seen = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight; };
// Quests in the Folders panel, or that panel's tab when Folders isn't on screen (phones).
function questsPlace() {
  const all = [...document.querySelectorAll('#p-folders [data-openfolder="quests"]')].filter((el) => el.offsetParent);
  const el = all.find(seen) || [...document.querySelectorAll('#tabs [data-tab="folders"]')].find((t) => t.offsetParent && seen(t));
  return el && (el.querySelector('svg') || el);
}
function flyTrophy(from) {
  const to = questsPlace();
  if (!to || !from.width || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = to.getBoundingClientRect();
  const dx = r.left + r.width / 2 - (from.left + from.width / 2), dy = r.top + r.height / 2 - (from.top + from.height / 2);
  const fly = document.createElement('div');
  fly.className = 'tpfly';
  fly.setAttribute('aria-hidden', 'true');
  fly.style.cssText = `left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px`;
  fly.innerHTML = `<span>${icon('trophy', TROPHY_SIZE)}</span>`;
  document.getElementById('app').appendChild(fly);
  const time = { duration: FLY.ms, fill: 'forwards' };
  // sideways on the box, up and down on the trophy inside: together they make the arc
  fly.animate([{ transform: 'none', easing: 'cubic-bezier(.45,0,.6,1)' }, { transform: `translateX(${dx}px)` }], time);
  const top = Math.min(0, dy) - FLY.lift, k = FLY.end / from.width;
  fly.firstChild.animate([
    { transform: 'none', easing: 'cubic-bezier(.2,.7,.4,1)' },
    { transform: `translateY(${Math.max(top, 8 - from.top)}px) scale(.8) rotate(${dx < 0 ? -10 : 10}deg)`, offset: .5, easing: 'cubic-bezier(.6,0,.8,.4)' },
    { transform: `translateY(${dy}px) scale(${k})` }], time);
  setTimeout(() => {
    fly.className = 'tpland';
    fly.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px`;
    fly.getAnimations().forEach((x) => x.cancel());
    fly.innerHTML = '';
    fly.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1)', offset: .25 }, { opacity: 0, transform: 'scale(1.3)' }], { duration: FLY.glow, easing: 'ease-out', fill: 'forwards' });
    setTimeout(() => fly.remove(), FLY.glow);
    const now = questsPlace(); // the panel may have been redrawn during the flight
    if (now) now.animate([{ transform: 'none' }, { transform: 'scale(1.3)', offset: .3 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
  }, FLY.ms);
}

// The editor side sheet can be moved: drag its header (double-click it to put it back). Remembered per device.
// Phones keep it full screen.
export function initSheetMove(loadPrefs, savePrefs) {
  const sheet = document.getElementById('editor');
  let pos = loadPrefs().sheetPos || { x: 0, y: 0 };
  const apply = () => {
    if (innerWidth < 900) { sheet.style.transform = ''; return; }
    const r = sheet.getBoundingClientRect();
    const baseLeft = r.left - pos.x, w = r.width;
    pos.x = Math.min(0, Math.max(8 - baseLeft, pos.x)); // stays on screen (it starts at the right edge)
    pos.x = Math.max(pos.x, -(innerWidth - w - 16));
    pos.y = Math.max(-8, Math.min(innerHeight * 0.5, pos.y));
    sheet.style.transform = pos.x || pos.y ? `translate(${Math.round(pos.x)}px, ${Math.round(pos.y)}px)` : '';
  };
  let start = null;
  const move = (e) => { if (!start) return; pos = { x: e.clientX - start.x, y: e.clientY - start.y }; apply(); };
  const end = () => {
    if (!start) return;
    start = null; sheet.classList.remove('moving'); savePrefs({ sheetPos: pos });
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); document.removeEventListener('pointercancel', end);
  };
  sheet.addEventListener('pointerdown', (e) => {
    const head = e.target.closest('.shead');
    if (!head || e.button !== 0 || e.target.closest('button, a, input, select, textarea') || innerWidth < 900) return;
    e.preventDefault();
    start = { x: e.clientX - pos.x, y: e.clientY - pos.y };
    sheet.classList.add('moving');
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  });
  sheet.addEventListener('dblclick', (e) => { if (e.target.closest('.shead') && !e.target.closest('button')) { pos = { x: 0, y: 0 }; apply(); savePrefs({ sheetPos: pos }); } });
  addEventListener('resize', apply);
  new MutationObserver(() => { if (!sheet.hidden) apply(); }).observe(sheet, { attributes: true, attributeFilter: ['hidden'] });
}

// Long titles cut off with "…": on hover they slowly scroll left so the whole text can be read, then start over.
// Not after a tap: a finger does not hover, and the title would go on after the window that it opened is closed.
const MQ_SEL = '.title, .nm, .evc span, .rtxt b, .t, .whead h3, .qtop h4, .evchip .title';
export function initMarquee() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const hovers = matchMedia('(hover: hover)');
  document.addEventListener('mouseover', (e) => {
    if (!hovers.matches) return;
    const el = e.target.closest && e.target.closest(MQ_SEL);
    if (!el || el.classList.contains('mq-on') || el.closest('textarea, input')) return;
    const name = el.querySelector('.wname > .wn'); // a folder name has a glow around it, which is not text
    const over = name ? Math.round(name.getBoundingClientRect().width) - el.clientWidth : el.scrollWidth - el.clientWidth;
    if (over < 4) return;
    const inner = document.createElement('span');
    inner.className = 'mq';
    while (el.firstChild) inner.appendChild(el.firstChild);
    el.appendChild(inner);
    el.classList.add('mq-on');
    inner.style.setProperty('--mq', -(over + 8) + 'px');
    inner.style.animationDuration = Math.max(3, (over + 8) / 28 + 2.4) + 's'; // about 28 px a second, with pauses
    const leave = (ev) => {
      if (ev.relatedTarget && el.contains(ev.relatedTarget)) return;
      el.removeEventListener('mouseleave', leave);
      if (!el.isConnected) return;
      while (inner.firstChild) el.insertBefore(inner.firstChild, inner);
      inner.remove();
      el.classList.remove('mq-on');
    };
    el.addEventListener('mouseleave', leave);
  });
}
// Title boxes grow with their text (no inner scrollbar).
export function fitTextarea(t) { if (!t) return; t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }
export function initAutoGrow() {
  document.addEventListener('input', (e) => { if (e.target.matches && e.target.matches('textarea.edtitle')) fitTextarea(e.target); });
  const sheet = document.getElementById('editor');
  new MutationObserver(() => sheet.querySelectorAll('textarea.edtitle').forEach(fitTextarea)).observe(sheet, { childList: true });
}

// The editor grows out of the task / event / habit that opened it (1.0.76).
export function initSheetGrow() {
  const sheet = document.getElementById('editor'); if (!sheet) return;
  const SRC = 'li, .blk, .evc, .evchip, .card, [data-open], [data-editquest], [data-edithabit], [data-kbclick]';
  let origin = null;
  const remember = (el) => { const o = el && !sheet.contains(el) && el.closest(SRC); if (o) origin = { r: o.getBoundingClientRect(), at: Date.now() }; };
  document.addEventListener('pointerdown', (e) => remember(e.target), true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') remember(document.activeElement); }, true);
  // A plain box grows from the clicked row to where the editor really sits (its saved, dragged-to place:
  // initSheetMove has already put it there), then the editor fades in over it. The editor itself is never
  // moved or scaled, so it does not jump and its text is never squashed.
  let ghost = null;
  let wasHidden = sheet.hidden;
  new MutationObserver(() => {
    const opened = wasHidden && !sheet.hidden; wasHidden = sheet.hidden;
    if (!opened || !origin || Date.now() - origin.at > 1500 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const o = origin.r; origin = null;
    const r = sheet.getBoundingClientRect();
    if (!o.width || !r.width) return;
    if (ghost) ghost.remove();
    const g = ghost = document.createElement('div');
    g.className = 'sheet-ghost';
    document.body.append(g);
    const D = 300, radius = getComputedStyle(sheet).borderTopLeftRadius;
    const box = (q, rad) => ({ left: q.left + 'px', top: q.top + 'px', width: q.width + 'px', height: q.height + 'px', borderRadius: rad });
    // 1.0.76: grow from the side of the task that faces the editor —
    // editor to the right → the task's right edge, to the left → its left edge, over the task → the middle
    // of where they overlap; task above the editor's middle → its bottom edge, below → its top edge.
    const x = r.left >= o.right - 4 ? o.right : r.right <= o.left + 4 ? o.left
      : (Math.max(o.left, r.left) + Math.min(o.right, r.right)) / 2;
    const y = (o.top + o.bottom) / 2 < (r.top + r.bottom) / 2 ? o.bottom : o.top;
    // 1.0.76: start as a thin rectangle on that edge (not a dot): beside the task → a bar down the
    // facing side (its upper or lower half, toward the editor); over the task → a bar along the top/bottom edge.
    const T = 4, side = x === o.right || x === o.left;
    const start = side
      ? { left: x - T / 2, top: y === o.bottom ? o.top + o.height / 2 : o.top, width: T, height: o.height / 2 }
      : { left: Math.max(o.left, r.left), top: y - T / 2, width: Math.min(o.right, r.right) - Math.max(o.left, r.left), height: T };
    g.animate([box(start, '3px'), box(r, radius)], { duration: D, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' })
      .finished.then(() => g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }).finished)
      .then(() => g.remove(), () => g.remove());
    sheet.animate([{ opacity: 0 }, { opacity: 0, offset: 0.72 }, { opacity: 1 }], { duration: D + 80, easing: 'ease-out' });
    // 1.0.76: the tiny bordered bar at the very start is not shown — the box fades in as it leaves the task
    g.animate([{ opacity: 0 }, { opacity: 0, offset: 0.12 }, { opacity: 1, offset: 0.35 }], { duration: D, composite: 'replace' });
  }).observe(sheet, { attributes: true, attributeFilter: ['hidden'] });
}
