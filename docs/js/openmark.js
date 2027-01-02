// The item that is open in an editor is highlighted in Day, the schedule, Calendar and Folders, so you see where it is.
import { state } from './state.js?v=1.0.135';

const NAMES = ['open', 'openEvent', 'editquest', 'edithabit', 'dragEvent']; // the data-… that hold the id of an item
const attr = (n) => 'data-' + n.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
const ALL = NAMES.map((n) => `:is(li, .blk, .evc)[${attr(n)}]`).join(', ');
// Called after each drawing of a panel (draw.js, `always`).
export function markOpen(panel) {
  const { id = '', days = [] } = state.opened || {};
  panel.querySelectorAll('.isopen').forEach((n) => n.classList.remove('isopen'));
  if (!id) return;
  const event = state.events.some((e) => e.id === id);
  panel.querySelectorAll(ALL).forEach((n) => {
    if (NAMES.some((k) => n.dataset[k] === id) && !(event && n.dataset.on && !days.includes(n.dataset.on))) n.classList.add('isopen'); // of a series only the date that is open
  });
  // A task has no name in the calendar, only a number on its day, and an event can be behind “+2 more”.
  if (!event || !panel.querySelector('.evc.isopen')) days.forEach((d) => panel.querySelector(`.days [data-day="${d}"]`)?.classList.add('isopen'));
}
// An editor has just opened: if the item is in a list but scrolled away, the list moves to it. Nothing else moves.
export function showOpen() {
  for (const n of document.querySelectorAll('#grid :is(.daylist, .tl, .wrows) .isopen')) {
    const box = n.closest('.daylist, .tl, .wrows'), a = n.getBoundingClientRect(), b = box.getBoundingClientRect(); if (!a.height || !b.height) continue;
    if (a.top < b.top) box.scrollTop -= b.top - a.top + 8; else if (a.bottom > b.bottom) box.scrollTop += Math.min(a.bottom - b.bottom + 8, a.top - b.top);
  }
}
// ?v=1.0.135 (sw.js checks it)
