// Drag a task or an event (a Day row, a schedule block or an all-day chip):
//   onto the schedule   → give it a time on that day (15-minute steps)
//   onto a calendar day → plan it for that day (hold Shift: make it the deadline)
// Mouse: drag after moving 6 px. Touch: press and hold for 0.35 s, then drag. Esc cancels.
import { state } from './state.js?v=0.5.0';
import { setTime, setDay, moveEvent } from './actions.js?v=0.5.0';
import { formatHeading } from './model.js?v=0.5.0';
import { HOUR_PX, FIRST_HOUR, LAST_HOUR, fromMin } from './day.js?v=0.5.0';

let drag = null, justDragged = 0;
export const wasDragging = () => Date.now() - justDragged < 250;

const SNAP = 15;
function slotAt(grid, clientY, minutes) {
  const r = grid.getBoundingClientRect();
  let m = FIRST_HOUR * 60 + ((clientY - r.top) / HOUR_PX) * 60 - minutes / 2;
  m = Math.round(m / SNAP) * SNAP;
  return Math.max(FIRST_HOUR * 60, Math.min(LAST_HOUR * 60 - minutes, m));
}
function clearMarks() {
  document.querySelectorAll('.drop-on').forEach((n) => n.classList.remove('drop-on'));
  document.querySelectorAll('.tl-drop').forEach((n) => { n.hidden = true; });
}
function targetAt(x, y) {
  const el = document.elementFromPoint(x, y);
  return el ? el.closest('[data-drop]') : null;
}

function start(e, item) {
  const evId = item.dataset.dragEvent;
  const id = evId || item.dataset.dragId;
  const t = evId ? state.events.find((x) => x.id === id) : state.tasks.find((x) => x.id === id);
  if (!t) return;
  const evMinutes = evId && t.start && t.end ? (+t.end.slice(0, 2) * 60 + +t.end.slice(3)) - (+t.start.slice(0, 2) * 60 + +t.start.slice(3)) : 60;
  const r = item.getBoundingClientRect();
  const ghost = document.createElement('div');
  ghost.className = 'ghost';
  ghost.textContent = t.title;
  ghost.style.width = Math.min(260, r.width) + 'px';
  const hint = document.createElement('div');
  hint.className = 'drophint';
  document.body.append(ghost, hint);
  item.classList.add('dragging-src');
  drag = { id, t, item, ghost, hint, isEvent: !!evId, minutes: evId ? evMinutes : (state.times[id] && state.times[id].minutes) || 60, target: null, shift: false };
  document.body.classList.add('is-dragging');
  move(e);
}
function move(e) {
  if (!drag) return;
  drag.ghost.style.transform = `translate(${e.clientX + 12}px, ${e.clientY - 14}px) rotate(-2deg)`;
  drag.shift = e.shiftKey;
  clearMarks();
  const tg = targetAt(e.clientX, e.clientY);
  drag.target = null;
  let text = '';
  if (tg && tg.dataset.drop === 'timeline' && !(drag.isEvent && drag.t.type === 'birthday')) {
    const m = slotAt(tg, e.clientY, drag.minutes);
    const ind = tg.querySelector('.tl-drop');
    ind.hidden = false;
    ind.style.top = ((m - FIRST_HOUR * 60) / 60) * HOUR_PX + 'px';
    ind.style.height = (drag.minutes / 60) * HOUR_PX - 2 + 'px';
    ind.textContent = `${fromMin(m)} – ${fromMin(m + drag.minutes)}`;
    drag.target = { kind: 'time', day: tg.dataset.day, start: fromMin(m) };
  } else if (tg && tg.dataset.drop === 'day') {
    tg.classList.add('drop-on');
    if (drag.isEvent) {
      drag.target = { kind: 'day', day: tg.dataset.day };
      text = `Move to ${formatHeading(tg.dataset.day)}` + (drag.t.repeat ? ' (whole series)' : '');
    } else {
      const field = drag.shift ? 'due' : drag.t.due && !drag.t.date ? 'due' : 'date';
      drag.target = { kind: 'day', day: tg.dataset.day, field };
      text = `${field === 'due' ? 'Deadline' : 'Do on'} ${formatHeading(tg.dataset.day)}` + (field === 'date' ? ' · Shift = deadline' : '');
    }
  }
  drag.hint.hidden = !text;
  drag.hint.textContent = text;
  drag.hint.style.transform = `translate(${e.clientX + 12}px, ${e.clientY + 22}px)`;
}
function end(drop) {
  if (!drag) return;
  const d = drag; drag = null;
  d.ghost.remove(); d.hint.remove();
  d.item.classList.remove('dragging-src');
  document.body.classList.remove('is-dragging');
  clearMarks();
  justDragged = Date.now();
  if (!drop || !d.target) return;
  if (d.isEvent) moveEvent(d.id, d.target.day, d.target.kind === 'time' ? d.target.start : '');
  else if (d.target.kind === 'time') setTime(d.id, d.target.day, d.target.start, d.minutes);
  else if (d.target.kind === 'day') setDay(d.id, d.target.field, d.target.day);
}

export function initDnd() {
  let pending = null;
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag) return;
    const item = e.target.closest('[data-drag-id], [data-drag-event]');
    if (!item || e.target.closest('button, input, select, textarea, a')) return;
    pending = { x: e.clientX, y: e.clientY, item, touch: e.pointerType !== 'mouse', t0: Date.now(), ev: e };
    if (pending.touch) {
      pending.timer = setTimeout(() => { if (pending) { start(pending.ev, pending.item); pending = null; } }, 350);
    }
  });
  document.addEventListener('pointermove', (e) => {
    if (drag) { e.preventDefault(); move(e); return; }
    if (!pending) return;
    pending.ev = e;
    const dist = Math.hypot(e.clientX - pending.x, e.clientY - pending.y);
    if (pending.touch) { if (dist > 10) { clearTimeout(pending.timer); pending = null; } return; } // a scroll, not a drag
    if (dist > 6) { start(e, pending.item); pending = null; }
  }, { passive: false });
  document.addEventListener('pointerup', () => { if (pending) { clearTimeout(pending.timer); pending = null; } end(true); });
  document.addEventListener('pointercancel', () => { pending = null; end(false); });
  document.addEventListener('keydown', (e) => { if (drag && e.key === 'Escape') { e.stopPropagation(); end(false); } }, true);
  document.addEventListener('keydown', (e) => { if (drag && e.key === 'Shift') { drag.shift = true; } });
  // Touch: stop the page from scrolling while a drag is running.
  document.addEventListener('touchmove', (e) => { if (drag) e.preventDefault(); }, { passive: false });
}
