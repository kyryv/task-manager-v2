// Small helpers that many modules need. They know nothing about tasks and import nothing.
// Only calm() and phoneWidth() ask the browser, and only when they are called: this file also runs in Node.

/* ---------- text ---------- */
// Text from the user → safe inside HTML and inside an attribute.
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 1 task · 2 tasks. `many` = the plural, if it is not just an "s" more.
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
// A long title in a message: at most `n` characters, with "…" at the end.
export const short = (s, n = 40) => (s.length > n ? s.slice(0, n - 2) + '…' : s);

/* ---------- days and times ---------- */
export const pad = (n) => String(n).padStart(2, '0');
export const isDay = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
export const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
// 'HH:MM' ↔ minutes since midnight
export const toMin = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3);
export const fromMin = (n) => pad(Math.floor(n / 60)) + ':' + pad(n % 60);
export const minuteNow = (d = new Date()) => d.getHours() * 60 + d.getMinutes();
// Later on the same day; it stops at 23:59.
export const addMinutes = (hm, n) => fromMin(Math.min(1439, toMin(hm) + n));

/* ---------- the browser ---------- */
// The user asked their device for less motion: nothing moves.
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// The layout with tabs at the bottom, for phones (the same width as in app.css). → a media query: .matches, and "change"
export const phoneWidth = () => matchMedia('(max-width: 899px)');

/* ---------- HTML used in several places ---------- */
// The first line of the lists in Folders, Quests and Habits
export const TABLE_HEAD = '<div class="thead" aria-hidden="true"><span></span><span>Name</span><span>When</span><span>Info</span></div>';
// A row of buttons of which one is chosen. choices = [[attributes, chosen, content]]. The arrow keys are in ui.js.
export const radios = (label, choices) => `<div class="seg" role="radiogroup" aria-label="${label}">${choices.map(([attrs, on, content]) =>
  `<button type="button" role="radio" ${attrs} aria-checked="${on}" aria-selected="${on}" tabindex="${on ? 0 : -1}">${content}</button>`).join('')}</div>`;
// Choose `button` without drawing the row again.
export function chooseRadio(button) {
  button.closest('[role="radiogroup"]').querySelectorAll('[role="radio"]').forEach((b) => { const on = b === button; b.setAttribute('aria-checked', on); b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
}
// ?v=1.0.130 (sw.js checks it)
