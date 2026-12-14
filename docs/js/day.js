// Day panel: the list for the selected day (overdue · due today · to do, done collapsed) and the schedule
// with timed tasks. Rows and timed blocks can be dragged (see dnd.js); clicking a row opens the editor.
import { state } from './state.js?v=0.3.0';
import {
  formatHeading, formatDay, isActive, isOverdue, isDueToday, isToDoToday, isDoneToday, isDueSoon, deadlinesNext7,
  progressOf, repeatLabel, ymd, addDays,
} from './model.js?v=0.3.0';
import { icon } from './icons.js?v=0.3.0';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const HOUR_PX = 40, FIRST_HOUR = 6, LAST_HOUR = 23;

const folderOf = (id) => state.folders.find((f) => f.id === id);
const taskById = (id) => state.tasks.find((t) => t.id === id);
const byOrder = (a, b) => a.order - b.order || a.created - b.created;

function statusIcon(t) {
  if (t.status === 'done') return ['done', 'ok', 'Reopen'];
  if (isOverdue(t, state.today)) return ['overdue', 'overdue', 'Complete'];
  if (t.due) return ['deadline', isDueSoon(t, state.today) ? 'soon' : '', 'Complete'];
  return ['task', 'muted', 'Complete'];
}
export function folderMark(t) {
  const f = folderOf(t.cat);
  return f ? `<span class="fic" style="color:${esc(f.color)}" title="${esc(f.name)}">${icon(f.icon, 16, f.name)}</span>` : '';
}
function row(t, { dateLabel = '', dateCls = '' } = {}) {
  const [ic, cls, verb] = statusIcon(t);
  const time = state.times[t.id];
  const parent = t.parent ? taskById(t.parent) : null;
  const p = progressOf(t, state.tasks);
  const meta = [
    time && `<span class="m">${icon('time', 16)}${time.start}</span>`,
    t.repeat && `<span class="m">${icon('repeat', 16)}${esc(repeatLabel(t.repeat))}</span>`,
    p.all && `<span class="m">${p.done}/${p.all}</span>`,
    parent && `<span class="m par" title="Step of “${esc(parent.title)}”">↳ ${esc(parent.title)}</span>`,
    folderMark(t),
    dateLabel && `<span class="m d ${dateCls}">${esc(dateLabel)}</span>`,
  ].filter(Boolean).join('');
  return `<li class="row${t.status === 'done' ? ' done' : ''}" data-drag-id="${esc(t.id)}" data-open="${esc(t.id)}">
    <button type="button" class="check ${cls}" data-toggle="${esc(t.id)}" aria-label="${verb} “${esc(t.title)}”">${icon(ic, 16)}</button>
    <span class="title">${esc(t.title)}</span><span class="meta">${meta}</span></li>`;
}
function section(key, ic, cls, label, items, rowOpts, extra = '') {
  if (!items.length && !extra) return '';
  return `<section class="sec" aria-label="${esc(label)}"><h3 class="${cls}">${icon(ic, 16)}<span>${esc(label)}</span>${extra}</h3>
    <ul class="rows">${items.map((t) => row(t, typeof rowOpts === 'function' ? rowOpts(t) : rowOpts)).join('')}</ul></section>`;
}

function lists(tasks) {
  const sel = state.selected, today = state.today;
  const doneBtn = (n) => n ? `<button type="button" class="chip" data-showdone aria-expanded="${state.showDone}">${state.showDone ? 'Hide done' : '+' + n + ' done'}</button>` : '';
  if (sel === today) {
    const overdue = tasks.filter((t) => isOverdue(t, today)).sort((a, b) => (a.date || a.due).localeCompare(b.date || b.due) || byOrder(a, b));
    const due = tasks.filter((t) => isDueToday(t, today)).sort(byOrder);
    const todo = tasks.filter((t) => isToDoToday(t, today)).sort(byOrder);
    const done = tasks.filter((t) => isDoneToday(t, today)).sort((a, b) => b.closedAt - a.closedAt);
    const html = section('overdue', 'overdue', 'overdue', `OVERDUE · ${overdue.length}`, overdue, (t) => ({ dateLabel: formatDay(t.date && t.date < today ? t.date : t.due, today), dateCls: 'overdue' }))
      + section('due', 'deadline', 'soon', `DUE TODAY · ${due.length}`, due, { dateLabel: 'today', dateCls: 'soon' })
      + section('todo', 'task', '', `TO DO TODAY · ${todo.length}`, todo, {}, doneBtn(done.length))
      + (state.showDone && done.length ? `<ul class="rows">${done.map((t) => row(t)).join('')}</ul>` : '');
    return html || `<p class="empty">Nothing for today.</p>`;
  }
  const done = tasks.filter((t) => t.status === 'done' && t.closedAt && ymd(new Date(t.closedAt)) === sel);
  if (sel < today) {
    const open = tasks.filter((t) => isActive(t) && (t.date === sel || t.due === sel)).sort(byOrder);
    const html = section('open', 'overdue', 'overdue', `STILL OPEN · ${open.length}`, open, { dateLabel: formatDay(sel, today), dateCls: 'overdue' }, doneBtn(done.length))
      + (state.showDone && done.length ? `<ul class="rows">${done.map((t) => row(t)).join('')}</ul>` : '');
    return html || `<p class="empty">Nothing was left open on ${formatHeading(sel)}.${done.length ? ' ' + doneBtn(done.length) : ''}</p>`;
  }
  const due = tasks.filter((t) => isActive(t) && t.due === sel).sort(byOrder);
  const todo = tasks.filter((t) => isActive(t) && t.date === sel && t.due !== sel).sort(byOrder);
  const soon = sel <= addDays(today, 1);
  const html = section('due', 'deadline', soon ? 'soon' : '', `DEADLINES · ${due.length}`, due, { dateLabel: formatDay(sel, today), dateCls: soon ? 'soon' : '' })
    + section('todo', 'task', '', `TO DO · ${todo.length}`, todo, {});
  return html || `<p class="empty">Nothing planned for ${formatHeading(sel)}.</p>`;
}

/* ---------- schedule ---------- */
const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
export const fromMin = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
function schedule(tasks) {
  const sel = state.selected;
  const items = tasks.filter((t) => t.status !== 'deleted' && state.times[t.id] && (t.date === sel || t.due === sel))
    .map((t) => ({ t, s: toMin(state.times[t.id].start), e: toMin(state.times[t.id].start) + state.times[t.id].minutes }))
    .sort((a, b) => a.s - b.s);
  // side-by-side lanes for overlapping items
  const lanesEnd = [];
  items.forEach((it) => { let l = lanesEnd.findIndex((end) => end <= it.s); if (l < 0) { l = lanesEnd.length; lanesEnd.push(0); } lanesEnd[l] = it.e; it.lane = l; });
  const lanes = Math.max(1, lanesEnd.length);
  const hours = [];
  for (let h = FIRST_HOUR; h <= LAST_HOUR; h++) hours.push(`<div class="hr" style="top:${(h - FIRST_HOUR) * HOUR_PX}px"><span>${String(h).padStart(2, '0')}</span></div>`);
  const blocks = items.map(({ t, s, e, lane }) => {
    const top = (s - FIRST_HOUR * 60) / 60 * HOUR_PX, h = Math.max(22, (e - s) / 60 * HOUR_PX - 2);
    const [ic, cls] = statusIcon(t);
    return `<div class="blk${t.status === 'done' ? ' done' : ''}" data-drag-id="${esc(t.id)}" data-open="${esc(t.id)}" style="top:${top}px;height:${h}px;left:calc(${lane} * (100% / ${lanes}));width:calc(100% / ${lanes} - 4px)">
      <button type="button" class="check ${cls}" data-toggle="${esc(t.id)}" aria-label="Complete “${esc(t.title)}”">${icon(ic, 16)}</button>
      <span class="bt"><span class="title">${esc(t.title)}</span><span class="bm">${fromMin(s)}–${fromMin(e)}</span></span>${folderMark(t)}</div>`;
  }).join('');
  let now = '';
  if (sel === state.today) {
    const d = new Date(), m = d.getHours() * 60 + d.getMinutes();
    if (m >= FIRST_HOUR * 60 && m <= LAST_HOUR * 60) now = `<div class="now" style="top:${(m - FIRST_HOUR * 60) / 60 * HOUR_PX}px" aria-hidden="true"></div>`;
  }
  return `<div class="sched"><h3>${icon('time', 16)}<span>SCHEDULE</span></h3>
    <div class="tl" data-tl><div class="tl-grid" data-drop="timeline" data-day="${sel}" style="height:${(LAST_HOUR - FIRST_HOUR) * HOUR_PX}px" aria-label="Schedule for ${formatHeading(sel)}">${hours.join('')}<div class="tl-items">${blocks}</div>${now}<div class="tl-drop" hidden></div></div></div></div>`;
}

let scrolledFor = '';
export function renderDay(s, tasks) {
  const el = document.getElementById('p-day');
  const keep = el.querySelector('[data-tl]');
  const prevScroll = keep ? keep.scrollTop : null;
  const listScroll = el.querySelector('.daylist')?.scrollTop || 0;
  const n7 = deadlinesNext7(tasks, s.today).length;
  el.innerHTML = `<div class="phead">
      <h2 id="h-day">${formatHeading(s.selected)}</h2>
      <div class="navgrp"><button type="button" class="btn" data-act="day-today">Today</button>
        <button type="button" class="btn icon" data-act="day-prev" aria-label="Previous day">${icon('left', 16)}</button>
        <button type="button" class="btn icon" data-act="day-next" aria-label="Next day">${icon('right', 16)}</button></div>
      <span class="grow"></span>
      <span class="chip" title="Deadlines after today, up to 7 days ahead">${icon('deadline', 16)}${plural(n7, 'deadline', 'deadlines')} in the next 7 days</span>
    </div>
    <div class="daybody"><div class="daylist">${lists(tasks)}</div>${schedule(tasks)}</div>`;
  el.querySelector('.daylist').scrollTop = listScroll;
  const tl = el.querySelector('[data-tl]');
  if (prevScroll != null && scrolledFor === s.selected) tl.scrollTop = prevScroll;
  else { // first show of a day: scroll to an hour before now (today) or to 8:00
    const h = s.selected === s.today ? Math.max(FIRST_HOUR, new Date().getHours() - 1) : 8;
    tl.scrollTop = (h - FIRST_HOUR) * HOUR_PX;
    if (tl.clientHeight > 0) scrolledFor = s.selected; // not yet visible: try again on the next render
  }
}
