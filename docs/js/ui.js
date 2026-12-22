// A styled question dialog (replaces the browser's confirm()). Resolves with the chosen value, or null.
//   ask({ title, text, buttons: [{ label, value, kind: 'primary' | 'danger' | '' }], cancel: 'Cancel' | null, soft: true → the app stays visible behind it })
import { icon } from './icons.js?v=1.0.74';
let box = null;
export function ask({ title, text = '', buttons, cancel = 'Cancel', soft = false, html = '', card = '' }) {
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
  box.hidden = false;
  const prev = document.activeElement;
  (box.querySelector('.btn.primary') || box.querySelector('[data-ask="1"]')).focus();
  return new Promise((resolve) => {
    const done = (v) => { box.hidden = true; box.onclick = null; box.onkeydown = null; if (prev && document.contains(prev)) prev.focus(); resolve(v); };
    box.onclick = (e) => {
      const b = e.target.closest('[data-ask]');
      if (b) done(b.dataset.ask ? buttons[+b.dataset.ask - 1].value : null);
      else if (e.target === box) done(null);
    };
    box.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
  });
}
export const isAsking = () => !!box && !box.hidden;

// "Quest achieved!": a trophy, the goal, what it took, and where to keep it. Resolves true for the Trophy shelf; Done is the default.
const TROPHY = `<svg viewBox="0 0 120 108" width="132" height="119" aria-hidden="true">
  <defs><linearGradient id="tpG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFE98A"/><stop offset=".5" stop-color="#FFC93C"/><stop offset="1" stop-color="#DE9A1F"/></linearGradient>
    <clipPath id="tpC"><path d="M32 14h56v22c0 20-11 34-28 34S32 56 32 36z"/></clipPath></defs>
  <path d="M34 25H20c0 18 7 28 21 30M86 25h14c0 18-7 28-21 30" fill="none" stroke="url(#tpG)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M55 68h10l3 15H52z" fill="#C98516"/><path d="M32 14h56v22c0 20-11 34-28 34S32 56 32 36z" fill="url(#tpG)"/>
  <path d="M60 28.500l3.200 7 7.600.8-5.700 5.100 1.600 7.500-6.700-3.800-6.700 3.800 1.600-7.500-5.700-5.100 7.600-.8z" fill="#FFF8DC"/>
  <g clip-path="url(#tpC)"><rect class="tpshine" x="20" y="4" width="13" height="76" fill="#fff" opacity=".55" transform="skewX(-16)"/></g>
  <rect x="28" y="10" width="64" height="8" rx="4" fill="#FFE98A"/><rect x="43" y="82" width="34" height="7" rx="3" fill="url(#tpG)"/>
  <rect x="35" y="89" width="50" height="14" rx="4" fill="#24485A"/><rect x="48" y="94" width="24" height="4" rx="2" fill="#FFC93C"/></svg>`;
export function askTrophyPlace(title, facts) {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const place = (ic, name, note) => `<span class="tpic">${icon(ic, 20)}</span><span><b>${name}</b><small>${note}</small></span>`;
  return ask({
    card: 'trophycard', soft: true, cancel: null,
    html: `<div class="tpart"><span class="tprays"></span>${TROPHY}${[1, 2, 3, 4, 5].map((n) => `<i class="tpstar s${n}"></i>`).join('')}</div>
      <p class="tpkick">Quest achieved!</p><h2 id="askTitle">${esc(title)}</h2>
      ${facts.length ? `<p class="tpfacts">${facts.map((f) => `<span>${esc(f)}</span>`).join('')}</p>` : ''}<p class="tpq">Where should it go?</p>`,
    buttons: [{ html: place('trophy', 'Trophy shelf', 'Keep it on show'), value: true, kind: 'tpplace gold' }, { html: place('done', 'Done', 'With finished tasks'), value: false, kind: 'tpplace primary' }],
  }).then((v) => v === true);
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
const MQ_SEL = '.title, .nm, .evc span, .rtxt b, .t, .whead h3, .qtop h4, .evchip .title';
export function initMarquee() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest && e.target.closest(MQ_SEL);
    if (!el || el.classList.contains('mq-on') || el.closest('textarea, input')) return;
    const over = el.scrollWidth - el.clientWidth;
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

// The editor grows out of the task / event / habit that opened it (1.0.74).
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
    // 1.0.74: grow from the side of the task that faces the editor —
    // editor to the right → the task's right edge, to the left → its left edge, over the task → the middle
    // of where they overlap; task above the editor's middle → its bottom edge, below → its top edge.
    const x = r.left >= o.right - 4 ? o.right : r.right <= o.left + 4 ? o.left
      : (Math.max(o.left, r.left) + Math.min(o.right, r.right)) / 2;
    const y = (o.top + o.bottom) / 2 < (r.top + r.bottom) / 2 ? o.bottom : o.top;
    // 1.0.74: start as a thin rectangle on that edge (not a dot): beside the task → a bar down the
    // facing side (its upper or lower half, toward the editor); over the task → a bar along the top/bottom edge.
    const T = 4, side = x === o.right || x === o.left;
    const start = side
      ? { left: x - T / 2, top: y === o.bottom ? o.top + o.height / 2 : o.top, width: T, height: o.height / 2 }
      : { left: Math.max(o.left, r.left), top: y - T / 2, width: Math.min(o.right, r.right) - Math.max(o.left, r.left), height: T };
    g.animate([box(start, '3px'), box(r, radius)], { duration: D, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' })
      .finished.then(() => g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }).finished)
      .then(() => g.remove(), () => g.remove());
    sheet.animate([{ opacity: 0 }, { opacity: 0, offset: 0.72 }, { opacity: 1 }], { duration: D + 80, easing: 'ease-out' });
    // 1.0.74: the tiny bordered bar at the very start is not shown — the box fades in as it leaves the task
    g.animate([{ opacity: 0 }, { opacity: 0, offset: 0.12 }, { opacity: 1, offset: 0.35 }], { duration: D, composite: 'replace' });
  }).observe(sheet, { attributes: true, attributeFilter: ['hidden'] });
}
