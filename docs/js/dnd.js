// Drag a task or an event (a Day row, a folder-window row, a schedule block or an all-day chip):
//   onto the schedule   → give it a time on that day (15-minute steps)
//   onto a calendar day or the Day panel's list → plan it for that day (hold Shift: make it the deadline)
//   (an event can also start from its chip in the calendar)
//   onto a folder       → move it there (desktop icon, sub-folder row, path, or a folder chip in the bar)
//   onto a task in a folder list → make it a step of that task (the middle of the row; the edges put it above or below)
//   onto Done / Trash   → complete it / delete it
//   onto "No date"      → take the day away (a place that is on screen only while you drag a task with a day)
//   onto "Tomorrow"     → plan it for tomorrow (phones, where the calendar is not beside the list)
// Drag a folder onto another folder → put it inside; onto "Folders" in the path → top level; onto Trash → delete.
// Slide with the mouse over empty time in the schedule → a new event from there to there.
// Mouse: drag after moving 6 px. Touch: press and hold for 0.35 s, then drag. Esc cancels.
import { state } from './state.js?v=1.0.126';
import { clearTime, setTime, setDay, moveEvent, moveToFolder, moveEventToFolder, toggleDone, remove, removeEvent, makeQuest, makeStep, placeStep, resizeEvent, placeInList } from './actions.js?v=1.0.126';
import { toggleWithHamster } from './hamster.js?v=1.0.126';
import { newEvent } from './eventeditor.js?v=1.0.126';
import { newHabit } from './goaleditor.js?v=1.0.126';
import { isQuest, isSubQuest } from './goals-model.js?v=1.0.126';
import { icon } from './icons.js?v=1.0.126';
import { addDays, formatDay, formatHeading, isSeries, isMoment, occursOn, lengthOf, movedTime, endOf, homesFor, slideTimes } from './model.js?v=1.0.126';
import { sortSpot } from './sortspot.js?v=1.0.126';
import { HOUR_PX, firstHour, LAST_HOUR, fromMin } from './day.js?v=1.0.126';

let drag = null, justDragged = 0;
export const wasDragging = () => Date.now() - justDragged < 250;
// A finger holds or drags an item. Drawing the panels now would replace the element under the finger, and the browser
// would end the touch. The edge of a schedule block that is pulled with the mouse also needs its schedule: the time is
// measured from it. app.js waits for onRelease() with that.
let held = false, released = () => {};
export const touchHeld = () => held;
export function onRelease(fn) { released = fn; }
export function hold(on) { if (held === on) return; held = on; if (!on) released(); }

const SNAP = 15;
// `must`: how much of it must fit before the end of the schedule.
// `held`: { at, start } of a block that is already in the schedule. The pointer keeps its place in the block, and a block
// that has hardly moved keeps its time. Other items hang on the pointer by their middle.
const minuteAt = (grid, clientY) => firstHour(grid) * 60 + ((clientY - grid.getBoundingClientRect().top) / HOUR_PX) * 60;
function slotAt(grid, clientY, minutes, must = minutes, held = null) {
  const first = firstHour(grid) * 60;
  let m = minuteAt(grid, clientY) - (held ? held.at : minutes / 2);
  if (held && Math.abs(m - held.start) < SNAP / 2) return held.start;
  m = Math.round(m / SNAP) * SNAP;
  return Math.max(first, Math.min(LAST_HOUR * 60 - must, m));
}
function clearMarks() {
  document.querySelectorAll('.drop-on, .drop-above, .drop-below').forEach((n) => n.classList.remove('drop-on', 'drop-above', 'drop-below'));
  document.querySelectorAll('.tl-drop').forEach((n) => { n.hidden = true; });
}
function targetAt(x, y) {
  const el = document.elementFromPoint(x, y);
  return el ? el.closest('[data-drop]') : null;
}

// Folders: where a folder may go (up to 3 levels, never into itself).
const folderById = (id) => state.folders.find((f) => f.id === id);
const depthOf = (id) => { let d = 0, f = folderById(id); while (f && f.parent) { f = folderById(f.parent); d++; } return d; };
const heightOf = (id) => 1 + Math.max(0, ...state.folders.filter((f) => f.parent === id).map((f) => heightOf(f.id)));
const isInside = (id, anc) => { let f = folderById(id); while (f) { if (f.id === anc) return true; f = folderById(f.parent); } return false; };
const canNest = (id, into) => !into || (!isInside(into, id) && depthOf(into) + heightOf(id) <= 2);
let onFolderDrop = null; // set by folders.js: (folderId, target) → move / delete the folder
export function setFolderDrop(fn) { onFolderDrop = fn; }

function startFolder(e, item) {
  const f = folderById(item.dataset.dragFolder); if (!f) return;
  const ghost = document.createElement('div');
  ghost.className = 'ghost';
  ghost.textContent = f.name;
  const hint = document.createElement('div');
  hint.className = 'drophint';
  document.body.append(ghost, hint);
  item.classList.add('dragging-src');
  drag = { id: f.id, t: f, item, ghost, hint, isFolder: true, target: null, bar: dropBar(['trash']) };
  document.body.classList.add('is-dragging');
  move(e);
}
function moveFolder(tg) {
  const f = drag.t;
  if (!tg) return '';
  if (tg.dataset.drop === 'folder' && tg.dataset.folderId && tg.dataset.folderId !== f.id && tg.dataset.folderId !== f.parent) {
    const into = tg.dataset.folderId;
    tg.classList.add('drop-on');
    if (!canNest(f.id, into)) return `Can’t go inside ${folderById(into).name} (3 levels at most)`;
    drag.target = { kind: 'nest', into };
    return `Put inside ${folderById(into).name}`;
  }
  if (tg.dataset.drop === 'root' && f.parent) { tg.classList.add('drop-on'); drag.target = { kind: 'nest', into: '' }; return 'Move to the top level'; }
  if (tg.dataset.drop === 'trash') { tg.classList.add('drop-on'); drag.target = { kind: 'trash' }; return `Delete folder “${f.name}”…`; }
  return '';
}

const goalWord = (t) => { const m = new Map(state.goals.map((g) => [g.id, g])); return isQuest(t, m) || isSubQuest(t, m) ? 'part' : 'step'; };
// Is task `t` somewhere inside the task `id`? (Nothing can be dropped into itself.)
const holds = (id, t) => { for (let p = t; p; p = p.parent ? state.tasks.find((x) => x.id === p.parent) : null) if (p.id === id) return true; return false; };

// The tasks that take the dragged task as a step when it is dropped on them. Not the task it is in now, and not one where
// its own steps would be too deep: a folder shows three levels of steps. A quest stays a quest.
const levels = (id, seen = 0) => (seen > 3 ? 0 : 1 + Math.max(0, ...state.tasks.filter((x) => x.parent === id && x.status !== 'deleted').map((x) => levels(x.id, seen + 1))));
const takers = (t) => new Set(goalWord(t) === 'part' || levels(t.id) > 3 ? [] : homesFor(t.id, state.tasks).filter((x) => x.id !== t.parent).map((x) => x.id));
function intoTask(row, r) {
  row.classList.add('drop-on');
  drag.target = { kind: 'step', parent: r.id };
  return `Add as a step of “${r.title}”`;
}

// Reordering inside a folder list: the dragged row (with its steps) lifts and follows the pointer,
// the other rows slide out of its way. Leaving the list falls back to the normal drag (folders, Done, Trash…).
const depthOfEl = (el) => +(el.style.getPropertyValue('--depth') || 0);
function unitOf(el) {
  const els = [el]; const d = depthOfEl(el);
  for (let n = el.nextElementSibling; n && depthOfEl(n) > d; n = n.nextElementSibling) els.push(n);
  return els;
}
function scrollerOf(el) {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement;
}
function setupSort(item, e) {
  const list = item.parentElement;
  const kind = item.dataset.drop;
  if (!list || (kind !== 'toprow' && kind !== 'steprow')) return null;
  let heads;
  if (kind === 'toprow') heads = [...list.children].filter((n) => n.dataset.drop === 'toprow');
  else {
    const t = state.tasks.find((x) => x.id === item.dataset.rowId); if (!t) return null;
    const d = depthOfEl(item);
    heads = [...list.children].filter((n) => n.dataset.drop === 'steprow' && depthOfEl(n) === d && (state.tasks.find((x) => x.id === n.dataset.rowId) || {}).parent === t.parent);
  }
  if (heads.length < 2) return null;
  const sc = scrollerOf(list), s0 = sc.scrollTop;
  const units = heads.map((h) => {
    const els = unitOf(h); const a = els[0].getBoundingClientRect(), b = els[els.length - 1].getBoundingClientRect();
    const rows = els.map((el) => { const r = el.getBoundingClientRect(); return { id: el.dataset.rowId, top: r.top + s0, h: r.height, el }; });
    return { id: h.dataset.rowId, els, rows, top: a.top + s0, h: b.bottom - a.top };
  });
  const from = units.findIndex((u) => u.id === item.dataset.rowId); if (from < 0) return null;
  const me = units[from];
  const gap = Math.max(0, units[1].top - (units[0].top + units[0].h));
  me.els.forEach((el) => el.classList.add('lifted'));
  units.forEach((u) => { if (u !== me) u.els.forEach((el) => el.classList.add('sorting')); });
  list.classList.add('sort-list');
  const win = list.closest('.win');
  return { list, sc, s0, units, from, me, shift: me.h + gap, y0: e.clientY, kind, cat: win ? win.dataset.folderId || '' : '' };
}
// While reordering: is the pointer on another row of the list that takes drops itself (a subfolder, a goal, a step of
// another goal)? Then it is a drop onto that row, not a reorder. The dragged step's own parent row does not count, and
// neither does the last strip of a row right above the reordered ones, so "to the very top" stays easy to hit.
function rowTarget(S, e) {
  const tg = targetAt(e.clientX, e.clientY);
  if (tg && (tg === drag.noDate || tg === drag.next || drag.bar?.contains(tg))) return true; // they can lie over the end of a long list
  if (!tg || tg.parentElement !== S.list || S.units.some((u) => u.els.includes(tg))) return false;
  if (drag.t.parent && tg.dataset.dragId === drag.t.parent) return false;
  const next = tg.nextElementSibling;
  if (next && S.units[0].els[0] === next && e.clientY > tg.getBoundingClientRect().bottom - 6) return false;
  return true;
}
function sortMove(e) {
  const S = drag.sort;
  const r = S.list.getBoundingClientRect();
  const inside = e.clientX > r.left - 30 && e.clientX < r.right + 30 && e.clientY > r.top - 40 && e.clientY < r.bottom + 40 && !rowTarget(S, e);
  S.list.classList.toggle('sort-away', !inside);
  if (!inside) { S.units.forEach((u) => u.els.forEach((el) => { el.style.transform = ''; })); return false; }
  const dy = e.clientY - S.y0 + (S.sc.scrollTop - S.s0);
  // a step makes way as soon as the dragged row's leading edge passes its middle; a task makes way when the pointer has
  // passed its middle, because the middle takes the dragged task as a step
  const top = S.me.top + dy, bottom = top + S.me.h;
  const others = S.units.filter((u) => u !== S.me);
  const spot = S.kind === 'toprow' && drag.takers.size ? sortSpot(S.units, S.from, e.clientY + S.sc.scrollTop) : null;
  const idx = spot ? spot.idx : others.filter((u) => { const mid = u.top + u.h / 2; return S.units.indexOf(u) < S.from ? top > mid : bottom > mid; }).length;
  others.forEach((u, i) => {
    const orig = S.units.indexOf(u);
    const off = orig < S.from && i >= idx ? S.shift : orig > S.from && i < idx ? -S.shift : 0;
    u.els.forEach((el) => { el.style.transform = off ? `translateY(${off}px)` : ''; });
  });
  // the faded row moves into the gap where the task will land; the floating card follows the pointer
  const span = (a, b) => others.slice(a, b).reduce((n, u) => n + u.h + (S.shift - S.me.h), 0);
  const slot = idx > S.from ? span(S.from, idx) : -span(idx, S.from);
  S.me.els.forEach((el) => { el.style.transform = slot ? `translateY(${slot}px)` : ''; });
  drag.target = null;
  if (idx !== S.from) {
    const below = idx >= others.length;
    const row = below ? others[others.length - 1].id : others[idx].id;
    drag.target = S.kind === 'toprow' ? { kind: 'placelist', row, below, cat: S.cat, ids: S.units.map((u) => u.id) } : { kind: 'place', row, below };
  }
  const task = (id) => state.tasks.find((x) => x.id === id), el = (id) => S.units.flatMap((u) => u.rows).find((r) => r.id === id).el;
  let text = '';
  if (spot && spot.into) { if (drag.takers.has(spot.into)) text = intoTask(el(spot.into), task(spot.into)); }
  else if (spot && spot.row && depthOfEl(el(spot.row)) + levels(drag.id) <= 4) { // deeper steps are not in the list
    el(spot.row).classList.add(spot.below ? 'drop-below' : 'drop-above');
    drag.target = { kind: 'place', row: spot.row, below: spot.below };
    text = `Make it a step ${spot.below ? 'below' : 'above'} “${task(spot.row).title}”`;
  }
  showHint(e, text);
  return true;
}
function endSort(S, dropped) {
  S.list.classList.remove('sort-list', 'sort-away');
  const clean = () => S.units.forEach((u) => u.els.forEach((el) => { el.classList.remove('lifted', 'sorting'); el.style.transform = ''; }));
  if (!dropped) { clean(); return; }
  // keep the new arrangement on screen until the list is redrawn in its new order
  S.me.els.forEach((el) => el.classList.remove('lifted'));
  setTimeout(clean, 400);
}

// Folders on a phone: Quests, Habits, Done and Trash are behind "⋯", so a drag shows them in place of the tabs. The bar
// covers no row, and it is never under the finger when it appears.
const BAR = [['quests', 'quest', 'Quests', 'goals'], ['habits', 'habit', 'Habits', 'goals'], ['done', 'checkbox', 'Done', 'done'], ['trash', 'trash', 'Trash', 'trash']];
function dropBar(only) {
  const tabs = document.getElementById('tabs').getBoundingClientRect(), panel = document.getElementById('p-folders');
  const seen = (n) => n.getClientRects().length > 0;
  if (!tabs.height || !seen(panel) || [...panel.querySelectorAll('.dsys, .psys')].some(seen)) return null;
  const el = document.createElement('div');
  el.className = 'dropbar';
  el.style.cssText = `left:${tabs.left}px;top:${tabs.top}px;width:${tabs.width}px;height:${tabs.height}px`;
  el.innerHTML = BAR.filter(([k]) => !only || only.includes(k)).map(([k, ic, label, drop]) => `<div data-drop="${drop}"${drop === 'goals' ? ` data-goal-kind="${k}"` : ''}>${icon(ic, 16)}<span>${label}</span></div>`).join('');
  document.body.append(el);
  return el;
}
// "No date": it covers the heading of Day on a PC and the tabs on a phone. Nothing can be dropped there otherwise.
const noDateField = (t, shift) => (t.due && (shift || !t.date) ? 'due' : t.date ? 'date' : '');
function noDatePlace(t, y) {
  if (t.status !== 'active' || !noDateField(t)) return null;
  const el = document.createElement('div');
  el.className = 'nodate'; el.dataset.drop = 'nodate';
  el.innerHTML = `${icon('close', 16)}<span>${t.date ? 'No date' : 'No deadline'}</span>`;
  if (!placeNoDate(el, y)) return null;
  document.body.append(el);
  return el;
}
// "Tomorrow", beside "No date" on a phone. A deadline without a planned day moves as a deadline. No box if it is there already.
const nextField = (t) => (t.due && !t.date ? 'due' : 'date');
function nextDayPlace(t) {
  if (t.status !== 'active' || t[nextField(t)] === addDays(state.today, 1) || !document.getElementById('tabs').getClientRects().length) return null;
  const el = document.createElement('div');
  el.className = 'nodate'; el.dataset.drop = 'nextday';
  el.innerHTML = `${icon('right', 16)}<span>Tomorrow</span>`;
  document.body.append(el);
  return el;
}
// Over the tabs: one box has the full width, two have a half each.
function shareTabs(list) {
  const r = document.getElementById('tabs').getBoundingClientRect(), w = r.width / list.length;
  list.forEach((el, i) => { el.style.cssText = `left:${r.left + i * w}px;top:${r.top}px;width:${w}px;height:${r.height}px`; });
}
// y = the pointer. If the heading is scrolled away (medium screens), the box stays at the edge of the window: at the top,
// or at the bottom if the pointer is near the top, because it must never appear under the pointer.
function placeNoDate(el, y) {
  const seen = (n) => n && n.getClientRects().length > 0;
  const at = [document.getElementById('tabs'), document.querySelector('#p-day .phead'), ...document.querySelectorAll('.panel .phead')].find(seen);
  if (!at) return false;
  // In a panel, it takes the free edge above and beside the heading. It must not go below it: the list has its frame there.
  const r = at.getBoundingClientRect(), edge = at.id === 'tabs' ? 0 : 8;
  let top = r.top - edge, height = r.height + edge;
  if (edge && top < 0) {
    height = 40;
    el.dataset.side ||= y < 80 ? 'bottom' : 'top';
    top = el.dataset.side === 'top' ? 8 : innerHeight - height - 8;
  } else delete el.dataset.side;
  el.style.cssText = `left:${r.left - edge}px;top:${top}px;width:${r.width + 2 * edge}px;height:${height}px`;
  return true;
}
// The page can scroll under a drag (mouse wheel): the box and the target follow.
window.addEventListener('scroll', () => { if (drag && drag.noDate && !drag.bar && drag.at) { placeNoDate(drag.noDate, drag.at.clientY); move(drag.at); } });

function start(e, item, y = e.clientY) { // y: where the item was pressed
  if (!item.isConnected) { // the list was redrawn between press and drag (e.g. right after a drop): use the new row
    const k = item.dataset.dragId ? '[data-drag-id="' + CSS.escape(item.dataset.dragId) + '"]' : item.dataset.dragEvent ? '[data-drag-event="' + CSS.escape(item.dataset.dragEvent) + '"]' + (item.dataset.on ? `[data-on="${item.dataset.on}"]` : '') : item.dataset.dragFolder ? '[data-drag-folder="' + CSS.escape(item.dataset.dragFolder) + '"]' : '';
    item = (k && [...document.querySelectorAll(k)].find((n) => n.offsetWidth)) || null;
    if (!item) return;
  }
  if (item.dataset.dragFolder) { startFolder(e, item); return; }
  const evId = item.dataset.dragEvent;
  const id = evId || item.dataset.dragId;
  const t = evId ? state.events.find((x) => x.id === id) : state.tasks.find((x) => x.id === id);
  if (!t) return;
  const evMinutes = evId ? Math.min(lengthOf(t), t.endNext ? 60 : 1440) : 60; // the pointer holds the middle of it, or of its first hour
  const r = item.getBoundingClientRect();
  const ghost = document.createElement('div');
  ghost.className = 'ghost';
  ghost.textContent = t.title;
  ghost.style.width = Math.min(260, Math.max(r.width, 160)) + 'px';
  const hint = document.createElement('div');
  hint.className = 'drophint';
  document.body.append(ghost, hint);
  item.classList.add('dragging-src');
  drag = { id, t, item, day: item.dataset.on, ghost, hint, isEvent: !!evId, minutes: evId ? evMinutes : (state.times[id] && state.times[id].minutes) || 60, target: null, shift: false };
  const tl = item.closest('.tl-grid');
  if (tl) drag.held = { at: minuteAt(tl, y) - item.dataset.s, start: +item.dataset.s };
  drag.takers = evId ? new Set() : takers(t);
  drag.sort = evId ? null : setupSort(item, e);
  drag.noDate = evId ? null : noDatePlace(t, e.clientY);
  drag.bar = dropBar(evId ? ['trash'] : undefined);
  drag.next = evId ? null : nextDayPlace(t);
  const days = [drag.noDate, drag.next].filter(Boolean);
  if (drag.bar) { days.forEach((el) => { el.style.cssText = ''; }); drag.bar.prepend(...days); }
  else if (drag.next) shareTabs(days);
  if (drag.sort) item.classList.remove('dragging-src');
  document.body.classList.add('is-dragging');
  try { getSelection().removeAllRanges(); } catch {}
  move(e);
}
function move(e) {
  if (!drag) return;
  drag.ghost.style.transform = `translate(${e.clientX + 12}px, ${e.clientY - 14}px) rotate(-2deg)`;
  drag.shift = e.shiftKey; drag.at = e;
  clearMarks();
  if (drag.sort && sortMove(e)) return;
  const tg = targetAt(e.clientX, e.clientY);
  drag.target = null;
  let text = '';
  if (drag.isFolder) text = moveFolder(tg);
  else if (tg && tg.dataset.drop === 'folder') {
    const cat = tg.dataset.folderId || '';
    const name = cat ? (folderById(cat) || {}).name : 'Inbox';
    tg.classList.add('drop-on');
    if (drag.isEvent && drag.t.type === 'birthday') text = 'Birthdays have no folder';
    else if ((drag.t.cat || '') === cat && !drag.t.parent) { tg.classList.remove('drop-on'); text = ''; } // already there
    else { drag.target = { kind: 'folder', cat }; text = `Move to ${name}`; }
  } else if (tg && tg.dataset.drop === 'nodate') {
    const t = drag.t, field = noDateField(t, drag.shift), tm = state.times[t.id], day = (d) => formatDay(d, state.today);
    tg.classList.add('drop-on');
    drag.target = { kind: 'nodate', field };
    text = `Remove the ${field === 'due' ? 'deadline' : 'date'} (${day(t[field])}${tm ? ' ' + tm.start : ''})${field === 'date' && t.due ? ` · deadline ${day(t.due)} stays` : ''}`;
  } else if (tg && tg.dataset.drop === 'nextday') {
    const t = drag.t, field = nextField(t), tm = state.times[t.id];
    tg.classList.add('drop-on');
    drag.target = { kind: 'nextday', field, day: addDays(state.today, 1) };
    text = `${field === 'due' ? 'Deadline' : 'Do'} tomorrow${tm ? ', ' + tm.start : ''}${field === 'date' && t.due ? ` · deadline ${formatDay(t.due, state.today)} stays` : ''}`;
  } else if (tg && tg.dataset.drop === 'done' && !drag.isEvent) {
    tg.classList.add('drop-on');
    if (drag.t.status === 'done') text = 'Already done';
    else { drag.target = { kind: 'done' }; text = 'Complete'; }
  } else if (tg && tg.dataset.drop === 'toprow' && !drag.isEvent) {
    // onto the edge of a task in a folder list: put it right there (the folder keeps your order from now on)
    const r = state.tasks.find((x) => x.id === tg.dataset.rowId);
    const rect = tg.getBoundingClientRect();
    const below = e.clientY > rect.top + rect.height / 2;
    const mid = Math.abs(e.clientY - rect.top - rect.height / 2) <= rect.height / 4;
    if (r && mid && drag.takers.has(r.id)) text = intoTask(tg, r);
    else if (r && mid && drag.t.parent === r.id) text = 'Already a step of this task';
    else if (r && r.id !== drag.id) {
      tg.classList.add(below ? 'drop-below' : 'drop-above');
      const list = tg.closest('.win');
      drag.target = { kind: 'placelist', row: r.id, below, cat: list ? list.dataset.folderId || '' : r.cat,
        ids: list ? [...list.querySelectorAll('[data-drop="toprow"]')].map((el) => el.dataset.rowId) : [r.id] };
      text = `Move ${below ? 'below' : 'above'} “${r.title}”`;
    }
  } else if (tg && tg.dataset.drop === 'steprow' && !drag.isEvent) {
    // onto a step: above or below it (same list = reorder; another list = becomes a step there)
    const r = state.tasks.find((x) => x.id === tg.dataset.rowId);
    const rect = tg.getBoundingClientRect();
    const below = e.clientY > rect.top + rect.height / 2;
    const mid = Math.abs(e.clientY - rect.top - rect.height / 2) < rect.height / 4;
    if (r && r.id !== drag.id && tg.dataset.questId && mid && drag.t.parent !== r.id && !holds(drag.id, r)) {
      tg.classList.add('drop-on'); // the middle of a quest inside a quest: goes inside it
      drag.target = { kind: 'step', parent: r.id };
      text = `Add as a ${goalWord(drag.t)} of “${r.title}”`;
    } else if (r && r.id !== drag.id && !holds(drag.id, r)) {
      tg.classList.add(below ? 'drop-below' : 'drop-above');
      drag.target = { kind: 'place', row: r.id, below };
      text = r.parent === drag.t.parent ? `Move ${below ? 'below' : 'above'} “${r.title}”` : `Make it a ${state.events.some((x) => x.id === r.parent) ? 'requirement' : 'step'} ${below ? 'below' : 'above'} “${r.title}”`;
    }
  } else if (tg && tg.dataset.drop === 'quest' && !drag.isEvent) {
    // onto a quest card: becomes one of its steps
    const q = state.tasks.find((x) => x.id === tg.dataset.questId);
    tg.classList.add('drop-on');
    if (!q || q.id === drag.id || drag.t.parent === q.id) text = drag.t.parent === q?.id ? 'Already a step of this quest' : '';
    else if (holds(drag.id, q)) text = '';
    else if (q.kind === 'count') text = 'This quest counts a number, so it has no steps';
    else { drag.target = { kind: 'step', parent: q.id }; text = `Add as a ${goalWord(drag.t)} of “${q.title}”`; }
  } else if (tg && tg.dataset.drop === 'goals' && !drag.isEvent) {
    tg.classList.add('drop-on');
    if (tg.dataset.goalKind === 'habits') { drag.target = { kind: 'habit' }; text = 'Make a habit from it'; }
    else if (isQuest(drag.t, new Map(state.goals.map((g) => [g.id, g])))) text = 'Already a quest';
    else { drag.target = { kind: 'quest' }; text = 'Make it a quest'; }
  } else if (tg && tg.dataset.drop === 'trash') {
    tg.classList.add('drop-on');
    drag.target = { kind: 'trash' }; text = `Delete${drag.isEvent && isSeries(drag.t) ? ' (asks which dates)' : ' (you can undo)'}`;
  } else if (tg && tg.dataset.drop === 'timeline' && !(drag.isEvent && drag.t.type === 'birthday')) {
    const moment = !drag.isEvent && isMoment(drag.t) && drag.t.due === tg.dataset.day; // a deadline on its own day keeps one time
    const long = moment ? 30 : drag.minutes, m = slotAt(tg, e.clientY, long, drag.isEvent ? Math.min(60, long) : long, drag.held); // an event can end after midnight
    const ind = tg.querySelector('.tl-drop');
    ind.hidden = false;
    ind.style.top = (m / 60 - firstHour(tg)) * HOUR_PX + 'px';
    ind.style.height = (long / 60) * HOUR_PX - 2 + 'px';
    ind.textContent = `${moment ? 'due ' + fromMin(m) : `${fromMin(m)} – ${drag.isEvent ? endOf(movedTime(drag.t, fromMin(m))) : fromMin(m + drag.minutes)}`}`;
    if (m !== drag.held?.start) drag.target = { kind: 'time', day: tg.dataset.day, start: fromMin(m) }; // the same time: nothing to change
  } else if (tg && tg.dataset.drop === 'day') {
    tg.classList.add('drop-on');
    if (drag.isEvent && occursOn(drag.t, tg.dataset.day)) text = `Already on ${formatHeading(tg.dataset.day)}`;
    else if (drag.isEvent) {
      drag.target = { kind: 'day', day: tg.dataset.day };
      text = `Move to ${formatHeading(tg.dataset.day)}` + (isSeries(drag.t) ? ' (asks which dates)' : drag.t.repeat ? ' (every year)' : '');
    } else {
      const field = drag.shift ? 'due' : drag.t.due && !drag.t.date ? 'due' : 'date';
      const tm = state.times[drag.t.id];
      // 1.0.76: a timed task dropped on its own day's list loses its time (stays on that day)
      if (drag.t[field] === tg.dataset.day && tm) { drag.target = { kind: 'untime' }; text = `Remove time (${tm.start})`; }
      else if (drag.t[field] === tg.dataset.day) text = `Already ${field === 'due' ? 'due' : 'planned for'} ${formatHeading(tg.dataset.day)}`;
      else {
        drag.target = { kind: 'day', day: tg.dataset.day, field };
        text = `${field === 'due' ? 'Deadline' : 'Do on'} ${formatHeading(tg.dataset.day)}` + (field === 'date' ? ' · Shift = deadline' : '');
      }
    }
  }
  showHint(e, text);
}
function showHint(e, text) {
  drag.hint.hidden = !text;
  drag.hint.textContent = text;
  // next to the pointer, but always on the screen: near the bottom it is above the finger
  const w = drag.hint.offsetWidth, h = drag.hint.offsetHeight, low = e.clientY + 22 + h > innerHeight - 4;
  drag.hint.style.transform = `translate(${Math.max(8, Math.min(e.clientX + 12, innerWidth - w - 8))}px, ${low ? e.clientY - 30 - h : e.clientY + 22}px)`;
}
function end(drop) {
  if (!drag) return;
  const d = drag; drag = null;
  d.ghost.remove(); d.hint.remove(); d.noDate?.remove(); d.next?.remove(); d.bar?.remove();
  d.item.classList.remove('dragging-src');
  if (d.sort) endSort(d.sort, !!(drop && d.target && (d.target.kind === 'place' || d.target.kind === 'placelist')));
  document.body.classList.remove('is-dragging');
  clearMarks();
  justDragged = Date.now();
  hold(false); // before the drop changes anything
  if (!drop || !d.target) return;
  if (d.isFolder) { if (onFolderDrop) onFolderDrop(d.id, d.target); return; }
  if (d.target.kind === 'folder') { if (d.isEvent) moveEventToFolder(d.id, d.target.cat); else moveToFolder(d.id, d.target.cat); return; }
  if (d.target.kind === 'done') { toggleWithHamster(d.id); return; }
  if (d.target.kind === 'quest') { makeQuest(d.id); return; }
  if (d.target.kind === 'step') { makeStep(d.id, d.target.parent); return; }
  if (d.target.kind === 'place') { placeStep(d.id, d.target.row, d.target.below); return; }
  if (d.target.kind === 'placelist') { placeInList(d.id, d.target.row, d.target.below, d.target.ids, d.target.cat); return; }
  if (d.target.kind === 'habit') { newHabit(d.t.title); return; }
  if (d.target.kind === 'trash') { if (d.isEvent) removeEvent(d.id, d.day); else remove(d.id); return; }
  if (d.isEvent) moveEvent(d.id, d.target.day, d.target.kind === 'time' ? d.target.start : '', d.day);
  else if (d.target.kind === 'time') setTime(d.id, d.target.day, d.target.start, d.minutes);
  else if (d.target.kind === 'day') setDay(d.id, d.target.field, d.target.day);
  else if (d.target.kind === 'untime') clearTime(d.id);
  else if (d.target.kind === 'nextday') setDay(d.id, d.target.field, d.target.day, true);
  else if (d.target.kind === 'nodate') setDay(d.id, d.target.field, '');
}

// Resize a schedule block by its top or bottom edge: 15-minute steps, at least 15 minutes, live preview.
let rz = null;
function rzStart(e, handle) {
  const blk = handle.closest('.blk'), grid = blk.closest('.tl-grid');
  const isEvent = !!blk.dataset.dragEvent;
  rz = { blk, grid, edge: handle.dataset.rz, isEvent, id: isEvent ? blk.dataset.dragEvent : blk.dataset.dragId, s: +blk.dataset.s, e: +blk.dataset.e, label: blk.querySelector('.bm') };
  rz.s0 = rz.s; rz.e0 = rz.e; rz.top = blk.style.top; rz.height = blk.style.height; rz.text = rz.label && rz.label.textContent;
  document.body.classList.add('is-resizing');
  hold(true);
  e.preventDefault();
}
function rzMove(e) {
  const r = rz.grid.getBoundingClientRect(), first = firstHour(rz.grid) * 60;
  const m = Math.round((first + ((e.clientY - r.top) / HOUR_PX) * 60) / SNAP) * SNAP;
  if (rz.edge === 'top') rz.s = Math.max(first, Math.min(rz.e - SNAP, m));
  else rz.e = Math.min(LAST_HOUR * 60, Math.max(rz.s + SNAP, m));
  rz.blk.style.top = ((rz.s - first) / 60) * HOUR_PX + 'px';
  rz.blk.style.height = Math.max(14, ((rz.e - rz.s) / 60) * HOUR_PX - 2) + 'px';
  if (rz.label) rz.label.textContent = `${fromMin(rz.s)}–${fromMin(rz.e)}`;
}
// Escape, or Cancel in the question: the block gets its old size back.
const rzBack = (d) => { d.blk.style.top = d.top; d.blk.style.height = d.height; if (d.label) d.label.textContent = d.text; };
async function rzEnd(ok) {
  const d = rz; rz = null;
  document.body.classList.remove('is-resizing');
  justDragged = Date.now();
  if (!ok) rzBack(d);
  hold(false); // before the new time changes anything
  if (!ok || (d.s === d.s0 && d.e === d.e0)) return;
  if (d.isEvent) { if (!(await resizeEvent(d.id, fromMin(d.s), fromMin(d.e), d.grid.dataset.day))) rzBack(d); }
  else setTime(d.id, d.grid.dataset.day, fromMin(d.s), d.e - d.s);
}

// Slide over an empty time: a new event. It can also start on the hours at the left, beside a block that has the full width.
// ns = { x, y, tl, day } from the press; from = the minute that was pressed; on = the mouse has moved, so it is not a click.
let ns = null;
function nsPress(e) {
  const tl = e.target.closest('.tl');
  if (!tl || e.target.closest('.blk, button') || e.clientX >= tl.getBoundingClientRect().left + tl.clientWidth) return; // the last one: its scroll bar
  const grid = tl.querySelector('.tl-grid');
  ns = { x: e.clientX, y: e.clientY, from: minuteAt(grid, e.clientY), day: grid.dataset.day, on: false };
}
function nsMove(e) {
  if (!ns.on) {
    if (Math.abs(e.clientY - ns.y) <= 6) return;
    const grid = [...document.querySelectorAll('.tl-grid')].find((n) => n.offsetWidth && n.dataset.day === ns.day); // it can be drawn again after the press
    if (!grid) { ns = null; return; }
    Object.assign(ns, { on: true, grid, tl: grid.closest('.tl'), ind: grid.querySelector('.tl-drop') });
    ns.ind.classList.add('new');
    document.body.classList.add('is-resizing');
    hold(true);
    try { getSelection().removeAllRanges(); } catch {}
    ns.timer = setInterval(nsScroll, 30);
  }
  ns.y = e.clientY;
  const first = firstHour(ns.grid) * 60;
  [ns.s, ns.e] = slideTimes(ns.from, minuteAt(ns.grid, ns.y), first, LAST_HOUR * 60);
  ns.ind.hidden = false;
  ns.ind.style.top = ((ns.s - first) / 60) * HOUR_PX + 'px';
  ns.ind.style.height = ((ns.e - ns.s) / 60) * HOUR_PX - 2 + 'px';
  ns.ind.classList.toggle('slim', ns.e - ns.s < 45);
  ns.ind.textContent = `${fromMin(ns.s)}–${fromMin(ns.e)}`;
}
// The mouse is at the upper or lower edge of the schedule, or past it: the schedule moves on.
function nsScroll() {
  const r = ns.tl.getBoundingClientRect(), up = r.top + 16 - ns.y, down = ns.y - (r.bottom - 16), old = ns.tl.scrollTop;
  if (up <= 0 && down <= 0) return;
  ns.tl.scrollTop += Math.min(4, Math.ceil(Math.max(up, down) / 12)) * (up > 0 ? -1 : 1);
  if (ns.tl.scrollTop !== old) nsMove({ clientY: ns.y });
}
function nsEnd(ok) {
  const d = ns; ns = null;
  if (!d || !d.on) return; // a click: panels.js opens the window
  clearInterval(d.timer);
  d.ind.hidden = true; d.ind.classList.remove('new', 'slim');
  document.body.classList.remove('is-resizing');
  justDragged = Date.now();
  hold(false);
  if (ok) newEvent({ date: d.day, start: fromMin(d.s), end: fromMin(d.e) });
}

// An event chip in a calendar day. On phones it is an icon of 16 px, so a finger may miss it by up to 10 px.
function chipAt(day, e) {
  const slack = e.pointerType === 'mouse' ? 0 : 10;
  const far = (n) => { const r = n.getBoundingClientRect(); return !r.width ? 999 : Math.max(r.left - e.clientX, e.clientX - r.right, r.top - e.clientY, e.clientY - r.bottom, 0); };
  return [...day.querySelectorAll('[data-drag-event]')].map((n) => [far(n), n]).filter(([d]) => d <= slack).sort((a, b) => a[0] - b[0])[0]?.[1] || null;
}
export function initDnd() {
  let pending = null;
  document.addEventListener('pointerdown', (e) => {
    if (e.button === 0 && !drag && !rz && e.pointerType === 'mouse') { const h = e.target.closest('.rz'); if (h) { rzStart(e, h); return; } } // touch: no resizing (scrolling could catch an edge)
    if (e.button !== 0 || drag) return;
    ns = null;
    if (e.pointerType === 'mouse' && !rz) nsPress(e); // touch: a finger scrolls the schedule
    const day = e.target.closest('.day');
    const item = day ? chipAt(day, e) : e.target.closest('[data-drag-id], [data-drag-event], [data-drag-folder]');
    const control = e.target.closest('button, input, select, textarea, a');
    if (!item || (control && control !== item && !day)) return;
    pending = { x: e.clientX, y: e.clientY, item, touch: e.pointerType !== 'mouse', t0: Date.now(), ev: e };
    if (pending.touch) {
      hold(true);
      pending.timer = setTimeout(() => { if (pending) { start(pending.ev, pending.item, pending.y); pending = null; if (!drag) hold(false); } }, 350);
    }
  });
  document.addEventListener('pointermove', (e) => {
    if (rz && !e.buttons) { rzEnd(false); return; } // the button was released where the browser could not see it
    if (rz) { e.preventDefault(); rzMove(e); return; }
    if (ns) { if (!e.buttons) nsEnd(false); else { if (ns.on) e.preventDefault(); nsMove(e); } return; }
    if (drag) { e.preventDefault(); move(e); return; }
    if (!pending) return;
    pending.ev = e;
    const dist = Math.hypot(e.clientX - pending.x, e.clientY - pending.y);
    if (pending.touch) { if (dist > 10) { clearTimeout(pending.timer); pending = null; hold(false); } return; } // a scroll, not a drag
    if (dist > 6) { start(e, pending.item, pending.y); pending = null; }
  }, { passive: false });
  document.addEventListener('pointerup', () => { if (rz) { rzEnd(true); return; } if (ns) { nsEnd(true); return; } if (pending) { clearTimeout(pending.timer); pending = null; } end(true); hold(false); });
  document.addEventListener('pointercancel', () => { if (rz) { rzEnd(false); return; } if (ns) { nsEnd(false); return; } if (pending) clearTimeout(pending.timer); pending = null; end(false); hold(false); });
  document.addEventListener('keydown', (e) => { if (rz && e.key === 'Escape') { e.stopPropagation(); rzEnd(false); return; } if (ns && ns.on && e.key === 'Escape') { e.stopPropagation(); nsEnd(false); return; } if (drag && e.key === 'Escape') { e.stopPropagation(); end(false); hold(false); } }, true);
  document.addEventListener('keydown', (e) => { if (drag && e.key === 'Shift') { drag.shift = true; } });
  // Touch: stop the page from scrolling while a drag is running.
  document.addEventListener('touchmove', (e) => { if (drag) e.preventDefault(); }, { passive: false });
}
