// Time fields, on phones and PCs: type the numbers, or move the time in 15-minute steps.
// Every <input type="time"> in the app is turned into a small text field (same name, same "HH:MM" value), so the
// editors keep working unchanged.
//   Type:   9 · 930 · 1730 · 9:30 · 6pm · 6:30 pm · 18h (the colon comes by itself). Empty = no time.
//           1–6 are in the afternoon, as "at 5" in the add bar (5 = 17:00, 530 = 17:30). A zero in front or "am" is the
//           morning (05, 5am). An end (data-from = the id of its start) is the next such time after the start.
//           Other text is not a time: the field keeps its old time, and a message says so (event `notatime`).
//   Arrows: ↑ later, ↓ earlier. Scroll over the field: up = later. Phone: tap the field, then swipe up or down on it.
//   Steps start from the time shown (17:05 → 17:20); an empty field starts at the next quarter of an hour.
// Saved shortly after the last step, on Enter, or on leaving the field. Esc puts an unsaved change back.
// The editors only ever see a finished value: one `input` + `change` pair, sent when the time is set.
import { fromMin, minuteNow, pad, toMin } from './helpers.js?v=1.0.132';
const MARK = Symbol('timepick');
const STEP = 15;          // minutes per step
const SAVE_AFTER = 450;   // ms after the last step (a finished typed time waits a little longer)
const WHEEL = 50;         // wheel distance per step
const SWIPE = 16;         // px per step
const DAY = 24 * 60;

// 12-hour clock: ap = 'a' or 'p'. 12am = 0, 12pm = 12, 6pm = 18; "18pm" is 18 too. null = not an hour ("15am").
export function to24(h, ap) {
  if (h > 23) return null;
  if (ap === 'a') return h > 12 ? null : h % 12;
  return h === 0 ? null : h < 12 ? h + 12 : h;
}
// Without a zero in front and without am or pm, 1–6 are in the afternoon: "5" is 17:00. The add bar (parse.js) uses this too.
export const FIRST_MORNING_HOUR = 7;
export const afterNoon = (m, before = FIRST_MORNING_HOUR) => (m < before * 60 ? m + DAY / 2 : m);
// Which half of the day an end belongs to depends on its start.
function halfOfDay(m, start) {
  if (!start) return afterNoon(m);
  const s = toMin(start);
  if (m >= DAY / 2 && m < 13 * 60 && s > m) return m - DAY / 2; // 20:00–12 is midnight
  return m < s && m < DAY / 2 && m + DAY / 2 > s ? m + DAY / 2 : m; // 9:00–5 → 17:00, 5:00–6 → 06:00, 22:00–2 → 02:00 (the next day)
}
// `start` = the time that this end belongs to.
// "9" → 09:00 · "5" → 17:00 · "930" / "0930" → 09:30 · "9:30" / "9.30" / "9 30" / "9h30" → 09:30 · "18h" → 18:00 ·
// "6pm" / "6 p.m." → 18:00 · "630pm" → 18:30. '' = empty, null = not a time.
export function parseTime(s, start = '') {
  s = String(s || '').trim();
  if (!s) return '';
  let h, m;
  const zero = s[0] === '0';
  const ap = s.match(/\s*([ap])\.?m\.?$/i);
  if (ap) s = s.slice(0, ap.index);
  let x = s.match(/^(\d{1,2})(?:\s*[:.,h ]\s*(\d{1,2})|\s*h)?$/i);
  if (x) { h = +x[1]; m = x[2] != null ? +x[2] : 0; if (x[2] && x[2].length === 1) m *= 10; }
  else if ((x = s.match(/^(\d{1,2})(\d{2})$/))) { h = +x[1]; m = +x[2]; }
  else return null;
  if (ap) h = to24(h, ap[1].toLowerCase());
  if (h === null || h > 23 || m > 59) return null;
  return ap || zero ? `${pad(h)}:${pad(m)}` : fromMin(halfOfDay(h * 60 + m, start));
}

// While typing: "930" → 9:30, "230" → 2:30, and with a fourth digit "2300" → 23:00. "173" is no time with one digit for the
// hour, so it is 17:3 at once. A fifth digit is not taken. Letters stay, so that "6pm" is not read as "6".
export function formatTyping(s) {
  let n = 0;
  s = s.replace(/\d/g, (d) => (++n > 4 ? '' : d));
  if (/^\d:\d{3}$/.test(s)) s = s.replace(':', ''); // the fourth digit moves the colon
  if (!/^\d{3,4}$/.test(s)) return s;
  const one = s.length === 3 && s[0] !== '0' && (+s[1] < 6 || +s.slice(0, 2) > 23);
  return one ? s[0] + ':' + s.slice(1) : s.slice(0, 2) + ':' + s.slice(2);
}
// Can this be saved after a pause? "2:30" cannot: with one more digit it can still become 23:05.
export const isFull = (s) => /^(\d{1,2}:\d{2}|\d[\d:.]*\s*[ap]\.?m\.?)$/i.test(s) && !/^(1:|2:[0-3])\d*$/.test(s) && !!parseTime(s);
// One step from "HH:MM" (or from `now` when empty). Stays within the day.
export function stepTime(v, dir, now = new Date()) {
  if (!v) { const q = Math.ceil(minuteNow(now) / STEP) * STEP; return fromMin(Math.min(q, DAY - STEP)); }
  const m = toMin(v) + dir * STEP;
  return m < 0 || m >= DAY ? v : fromMin(m);
}

const field = (n) => (n && n.dataset && n.dataset.tp && !n.disabled ? n : null);
const active = () => field(document.activeElement);
let clicked = null, timer = 0, drag = null, wheelSum = 0, wheelElsewhere = 0;

function send(input) {
  const v = input.value;
  if (v === input.dataset.prev) return;
  input.dataset.prev = v;
  for (const type of ['input', 'change']) { const ev = new Event(type, { bubbles: true }); ev[MARK] = true; input.dispatchEvent(ev); }
}
// Put a time into a field from code: it counts as saved, so no `change` is sent.
export function putTime(input, v) { input.value = v; if (input.dataset.tp) input.dataset.prev = v; }
// The time in a field. One that was already there, or that came from a step, stays as it is: only typed text can mean
// the afternoon.
function read(input) {
  const v = input.value;
  if ((v === input.dataset.prev || v === input.dataset.stepped) && /^\d\d:\d\d$/.test(v)) return v;
  return parseTime(v, parseTime(document.getElementById(input.dataset.from)?.value) || '');
}
// Tidy up what is in the field ("930" → 09:30) and save it. Not a time: `notatime` is sent and the last good value
// comes back. A window that wants to keep the text until it is right (New event) calls preventDefault.
function commit(input) {
  clearTimeout(timer);
  const p = read(input);
  delete input.dataset.stepped;
  if (p !== null) { input.value = p; send(input); return; }
  const text = input.value;
  if (input.dispatchEvent(new CustomEvent('notatime', { bubbles: true, cancelable: true, detail: text }))) input.value = parseTime(input.dataset.prev) || '';
  else input.dataset.prev = text;
}
export const notATime = (text) => `“${text.trim()}” is not a time. Try 18:00 or 6pm.`;
// A time in an open editor that is typed but not saved: is there one? And save it if it is complete ("1" could become 18:00).
const waits = () => { const i = active(); return i && i.closest('#editor') && i.value !== i.dataset.prev ? i : null; };
export const timeWaits = () => !!waits();
export function saveTime() { const i = waits(); if (i && (isFull(i.value) || i.value === i.dataset.stepped)) commit(i); }
const commitSoon = (input, ms) => { clearTimeout(timer); timer = setTimeout(() => commit(input), ms); };
function step(input, dir) {
  const p = read(input);
  input.value = stepTime(p === null ? parseTime(input.dataset.prev) || '' : p, dir);
  input.dataset.stepped = input.value;
  if (document.activeElement === input) input.select();
  if (drag) clearTimeout(timer); else commitSoon(input, SAVE_AFTER); // a swipe saves when the finger lifts
}
// An editor redraws itself while a time is being typed (the change before it was just saved): → a function that puts the
// typed text into the new field, so no digit is lost.
export function halfTyped() {
  const i = active();
  if (!i || i.value === i.dataset.prev) return () => {};
  const text = i.value, at = i.selectionStart;
  clearTimeout(timer);
  return (input) => {
    if (!input || input === i) return;
    enhance(input);
    input.value = text;
    try { input.setSelectionRange(at, at); } catch {}
    if (isFull(text)) commitSoon(input, SAVE_AFTER * 2);
  };
}
function enhance(input) {
  if (input.dataset.tp) return;
  input.type = 'text';
  input.dataset.tp = '1';
  input.classList.add('tp');
  input.inputMode = 'numeric';
  input.autocomplete = 'off';
  input.placeholder = '--:--';
  input.maxLength = 12; // "12:30 p.m."
  input.spellcheck = false;
  input.setAttribute('aria-description', 'Type a time such as 18:00 or 6pm. 5 means 17:00, and 05 means 05:00. Or use the up and down arrows for 15 minutes');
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
    if (isFull(i.value)) commitSoon(i, SAVE_AFTER * 2);
  }, true);
  window.addEventListener('change', (e) => {
    if (!field(e.target) || e[MARK]) return;
    e.stopImmediatePropagation();
    commit(e.target);
  }, true);
  // Entering or clicking the field selects the time, so typing replaces it. A click into selected text ends the
  // selection after the click event, so select once more after it.
  for (const type of ['focusin', 'click']) document.addEventListener(type, (e) => {
    const i = field(e.target); if (!i) return;
    i.select();
    const v = i.value; // not if a digit was typed in between: it would be selected, and the next digit would replace it
    if (type === 'click') { clicked = i; setTimeout(() => { if (clicked === i) clicked = null; if (active() === i && i.value === v) i.select(); }); }
  });
  document.addEventListener('focusout', (e) => { const i = field(e.target); if (i) commit(i); }, true);
  document.addEventListener('keydown', (e) => {
    const i = field(e.target); if (!i) return;
    if (clicked === i) i.select(); // the first key came before the selection after the click
    clicked = null;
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
    if (a && e.target !== a && !e.target.closest?.('[data-discard]')) commit(a); // a button does not always take the focus; × of an editor drops the time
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
