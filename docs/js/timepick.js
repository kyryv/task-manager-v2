// Time fields, on phones and PCs: type the numbers, or move the time in 15-minute steps.
// Every <input type="time"> in the app is turned into a small text field (same name, same "HH:MM" value), so the
// editors keep working unchanged.
//   Type:   9 · 930 · 1730 · 9:30 (the colon comes by itself). Empty = no time.
//   Arrows: ↑ later, ↓ earlier. Scroll over the field: up = later. Phone: tap the field, then swipe up or down on it.
//   Steps start from the time shown (17:05 → 17:20); an empty field starts at the next quarter of an hour.
// Saved shortly after the last step, on Enter, or on leaving the field. Esc puts an unsaved change back.
// The editors only ever see a finished value: one `input` + `change` pair, sent when the time is set.
const pad = (n) => String(n).padStart(2, '0');
const MARK = Symbol('timepick');
const STEP = 15;          // minutes per step
const SAVE_AFTER = 450;   // ms after the last step (a finished typed time waits a little longer)
const WHEEL = 50;         // wheel distance per step
const SWIPE = 16;         // px per step
const DAY = 24 * 60;

// "9" → 09:00 · "930" / "0930" → 09:30 · "9:30" / "9.30" / "9 30" / "9h30" → 09:30. '' = empty, null = not a time.
export function parseTime(s) {
  s = String(s || '').trim();
  if (!s) return '';
  let h, m;
  let x = s.match(/^(\d{1,2})(?:\s*[:.,h ]\s*(\d{1,2}))?$/i);
  if (x) { h = +x[1]; m = x[2] != null ? +x[2] : 0; if (x[2] && x[2].length === 1) m *= 10; }
  else if ((x = s.match(/^(\d{1,2})(\d{2})$/))) { h = +x[1]; m = +x[2]; }
  else return null;
  if (h > 23 || m > 59) return null;
  return `${pad(h)}:${pad(m)}`;
}

// While typing: "1730" → 17:30, "930" → 9:30, "245" → 2:45.
export function formatTyping(s) {
  s = s.replace(/[^\d:.,h ]/gi, '');
  if (!/^\d{3,4}$/.test(s)) return s;
  const one = s.length === 3 && +s.slice(0, 2) > 23;
  return one ? s[0] + ':' + s.slice(1) : s.slice(0, 2) + ':' + s.slice(2);
}
// One step from "HH:MM" (or from `now` when empty). Stays within the day.
export function stepTime(v, dir, now = new Date()) {
  if (!v) { const q = Math.ceil((now.getHours() * 60 + now.getMinutes()) / STEP) * STEP; return toHM(Math.min(q, DAY - STEP)); }
  const m = +v.slice(0, 2) * 60 + +v.slice(3) + dir * STEP;
  return m < 0 || m >= DAY ? v : toHM(m);
}
const toHM = (m) => pad(Math.floor(m / 60)) + ':' + pad(m % 60);

const field = (n) => (n && n.dataset && n.dataset.tp && !n.disabled ? n : null);
const active = () => field(document.activeElement);
let timer = 0, drag = null, wheelSum = 0, wheelElsewhere = 0;

function send(input) {
  const v = input.value;
  if (v === input.dataset.prev) return;
  input.dataset.prev = v;
  for (const type of ['input', 'change']) { const ev = new Event(type, { bubbles: true }); ev[MARK] = true; input.dispatchEvent(ev); }
}
// Tidy up what is in the field ("930" → 09:30; not a time → the last good value) and save it.
// Put a time into a field from code: it counts as saved, so no `change` is sent.
export function putTime(input, v) { input.value = v; if (input.dataset.tp) input.dataset.prev = v; }
function commit(input) {
  clearTimeout(timer);
  const p = parseTime(input.value);
  input.value = p === null ? input.dataset.prev || '' : p;
  send(input);
}
const commitSoon = (input, ms) => { clearTimeout(timer); timer = setTimeout(() => commit(input), ms); };
function step(input, dir) {
  const p = parseTime(input.value);
  input.value = stepTime(p === null ? input.dataset.prev : p, dir);
  if (document.activeElement === input) input.select();
  if (drag) clearTimeout(timer); else commitSoon(input, SAVE_AFTER); // a swipe saves when the finger lifts
}
function enhance(input) {
  input.type = 'text';
  input.dataset.tp = '1';
  input.classList.add('tp');
  input.inputMode = 'numeric';
  input.autocomplete = 'off';
  input.placeholder = '--:--';
  input.maxLength = 5;
  input.spellcheck = false;
  input.setAttribute('aria-description', 'Type a time, or use the up and down arrows for 15 minutes');
  input.dataset.prev = input.value;
  if (document.activeElement === input) input.select(); // an editor redrew itself and put the focus back
}

export function initTimePicker() {
  const scan = (root) => root.querySelectorAll?.('input[type="time"]').forEach(enhance);
  scan(document);
  new MutationObserver((list) => list.forEach((r) => r.addedNodes.forEach((n) => { if (n.nodeType === 1) { if (n.matches('input[type="time"]')) enhance(n); else scan(n); } })))
    .observe(document.body, { childList: true, subtree: true });
  // The editors must not see half-typed text: hold back the field's own input/change events, send our own.
  window.addEventListener('input', (e) => {
    const i = field(e.target); if (!i || e[MARK]) return;
    e.stopImmediatePropagation();
    clearTimeout(timer);
    if (!String(e.inputType).startsWith('delete') && i.selectionStart === i.value.length) i.value = formatTyping(i.value);
    if (/^\d{1,2}:\d{2}$/.test(i.value) && parseTime(i.value)) commitSoon(i, SAVE_AFTER * 2);
  }, true);
  window.addEventListener('change', (e) => {
    if (!field(e.target) || e[MARK]) return;
    e.stopImmediatePropagation();
    commit(e.target);
  }, true);
  // Entering or clicking the field selects the time, so typing replaces it.
  for (const type of ['focusin', 'click']) document.addEventListener(type, (e) => { const i = field(e.target); if (i) i.select(); });
  document.addEventListener('focusout', (e) => { const i = field(e.target); if (i) commit(i); }, true);
  document.addEventListener('keydown', (e) => {
    const i = field(e.target); if (!i) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); step(i, e.key === 'ArrowUp' ? 1 : -1); }
    else if (e.key === 'Enter') { commit(i); i.select(); }
    else if (e.key === 'Escape' && i.value !== i.dataset.prev) { e.preventDefault(); e.stopPropagation(); clearTimeout(timer); i.value = i.dataset.prev; i.select(); }
  }, true);
  // Scrolling over a field moves its time, but a page scroll that only passes over the field does not.
  document.addEventListener('wheel', (e) => {
    const i = field(e.target);
    if (!i || e.ctrlKey) { wheelElsewhere = Date.now(); return; }
    if (active() !== i) {
      if (Date.now() - wheelElsewhere < 400) { wheelElsewhere = Date.now(); return; }
      i.focus({ preventScroll: true });
      wheelSum = 0;
    }
    e.preventDefault();
    const d = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    if (Math.sign(d) !== Math.sign(wheelSum)) wheelSum = 0;
    wheelSum += d;
    if (Math.abs(wheelSum) >= WHEEL) { step(i, wheelSum < 0 ? 1 : -1); wheelSum = 0; }
  }, { passive: false, capture: true });
  document.addEventListener('pointerdown', (e) => {
    const a = active();
    if (a && e.target !== a) commit(a); // a button does not always take the focus
    if (a && e.target === a && e.pointerType === 'touch') { drag = { input: a, y: e.clientY }; a.setPointerCapture?.(e.pointerId); }
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const n = Math.trunc((drag.y - e.clientY) / SWIPE);
    if (!n) return;
    drag.y -= n * SWIPE;
    for (let k = 0; k < Math.abs(n); k++) step(drag.input, Math.sign(n));
  }, true);
  const lift = () => { if (!drag) return; const i = drag.input; drag = null; if (i.value !== i.dataset.prev) commitSoon(i, SAVE_AFTER); };
  document.addEventListener('pointerup', lift, true);
  document.addEventListener('pointercancel', lift, true);
}
