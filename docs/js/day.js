// Day panel: the list for the selected day (overdue · due today · to do, done collapsed) and the schedule
// with timed tasks. Rows and timed blocks can be dragged (see dnd.js); clicking a row opens the editor.
import { keeper } from './draw.js?v=1.0.134';
import { state, loadPrefs } from './state.js?v=1.0.134';
import {
  formatHeading, formatDay, isActive, isDoneToday,
  progressOf, repeatLabel, ymd, addDays, eventsOn, holidaysOn, deadlinesNear, byTime, shareWidth, firstHourOf, withoutDay, dayLists, movableToToday, skipMissed, isMoment, laterRepeats, endOf, eventsInto, mapLink, waitText } from './model.js?v=1.0.134';
import { icon } from './icons.js?v=1.0.134';
import { folderDisplay } from './folders.js?v=1.0.134';
import { habitsForDay } from './goals.js?v=1.0.134';
import { isQuest } from './goals-model.js?v=1.0.134';
import { hasReminder } from './reminders.js?v=1.0.134';
import { missedNeed } from './needs.js?v=1.0.134';
import { needsOn, needCls, needMark, needWords, lateMark, statusIcon } from './needview.js?v=1.0.134';
import { openEditor } from './editor.js?v=1.0.134';
import { esc, fromMin, minuteNow, pad, plural, toMin } from './helpers.js?v=1.0.134';
import { detailOf, folderById, goalsById, mainTasks, neededFor, taskById } from './lookup.js?v=1.0.134';

export const HOUR_PX = 40, LAST_HOUR = 23;
const FIRST_HOUR = 6; // the usual start; a day with an earlier item starts earlier
export const firstHour = (grid) => +grid.dataset.first; // the hour at the top of the schedule that is shown


// data-part: a click on this part of a row or block opens the editor with that part ready to change (panels.js).
export function folderMark(t) {
  const f = folderById(t.cat);
  if (!f) return '';
  const at = t.parent && (taskById(t.parent) || neededFor(t)) ? '' : ' data-part="folder"'; // a step lives in the folder of its main item
  if (folderDisplay() === 'colour') return `<span class="fbar"${at} style="background:${esc(f.color)}" title="${esc(f.name)}"></span>`;
  return `<span class="fic"${at} style="color:${esc(f.color)}" title="${esc(f.name)}">${icon(f.icon, 16, f.name)}</span>`;
}
// The main tasks of a step. One that is in Trash is named only if it is the last one.
const mainsNow = (t) => { const all = mainTasks(t); return all.length ? all : [taskById(t.parent)].filter(Boolean); };
// calm = not red, also with an old plan date: a deadline of today is still in time. skip = a late repeating task gets "Skip to …".
function row(t, { dateLabel = '', dateCls = '', calm = false, skip = false } = {}) {
  const [ic, cls, verb] = calm ? [t.due ? 'deadline' : 'task', t.due ? 'soon' : 'muted', 'Complete'] : statusIcon(t);
  const time = state.times[t.id];
  const mains = mainsNow(t), ev = neededFor(t); // ev: it is a requirement of this event
  const place = detailOf(t.id, 'place'), link = detailOf(t.id, 'link');
  const to = skip && t.repeat ? (ev ? missedNeed(ev, t, state.today) : skipMissed(t, state.today, state.monthDays[t.id])) : null;
  const p = progressOf(t, state.tasks, state.links);
  const meta = [
    time && `<span class="m" data-part="time">${icon('time', 16)}${time.start}</span>`,
    hasReminder('task', t) && `<span class="m" title="Reminder set">${icon('reminder', 16)}</span>`,
    t.repeat && `<span class="m">${icon('repeat', 16)}${esc(repeatLabel(t.repeat))}</span>`,
    p.all && `<span class="m">${p.done}/${p.all}</span>`,
    place && `<a class="m golink" href="${esc(mapLink(place))}" target="_blank" rel="noopener noreferrer" title="${esc(place)} · open in Google Maps" aria-label="Open “${esc(place)}” in Google Maps">${icon('offline', 16)}</a>`,
    link && `<a class="m golink" href="${esc(link)}" target="_blank" rel="noopener noreferrer" title="${esc(link)}" aria-label="Open the link of “${esc(t.title)}”">${icon('link', 16)}</a>`,
    mains.length && `<span class="m par" title="Step of ${mains.map((m) => `“${esc(m.title)}”`).join(' and ')}">↳ ${esc(mains[0].title)}${mains.length > 1 ? ` +${mains.length - 1}` : ''}</span>`,
    lateMark(t),
    ev && `<span class="m par" title="Needed for “${esc(ev.title)}”">↳ ${esc(ev.title)}</span>`,
    folderMark(t),
    dateLabel && `<span class="m d ${dateCls}">${esc(dateLabel)}</span>`,
  ].filter(Boolean).join('');
  return `<li class="row${to ? ' tall' : ''}${t.status === 'done' ? ' done' : ''}" data-drag-id="${esc(t.id)}" data-open="${esc(t.id)}" tabindex="0" data-kbclick>
    <button type="button" class="check ${cls}" data-toggle="${esc(t.id)}" aria-label="${verb} “${esc(t.title)}”">${icon(ic, 16)}</button>
    <span class="title">${esc(t.title)}</span><span class="meta">${meta}</span>${to ? `<span class="rowact"><button type="button" class="chip" data-skipto="${esc(t.id)}" title="Skip the missed days of “${esc(t.title)}”">Skip to ${esc(formatDay(to.date || to.due, state.today))}</button></span>` : ''}</li>`;
}
function section(key, ic, cls, label, items, rowOpts, extra = '') {
  if (!items.length && !extra) return '';
  return `<section class="sec" aria-label="${esc(label)}"><h3 class="${cls}">${icon(ic, 16)}<span>${esc(label)}</span>${extra}</h3>
    <ul class="rows">${items.map((t) => row(t, typeof rowOpts === 'function' ? rowOpts(t) : rowOpts)).join('')}</ul></section>`;
}

// Later dates of repeating tasks, only to see what is coming: no check button, no drag, no editor.
function laterSection(items) {
  if (!items.length) return '';
  return `<section class="sec later" aria-label="Repeats on this day"><h3>${icon('repeat', 16)}<span>REPEATS ON THIS DAY · ${items.length}</span></h3>
    <ul class="rows">${items.map(({ t, field }) => `<li class="row later" title="It comes to this day when you complete the earlier one">
    <span class="lic">${icon(field === 'due' ? 'deadline' : 'repeat', 16, field === 'due' ? 'Deadline' : '')}</span>
    <span class="title">${esc(t.title)}</span><span class="meta">${state.times[t.id] ? `<span class="m">${icon('time', 16)}${state.times[t.id].start}</span>` : ''}<span class="m">${esc(repeatLabel(t.repeat))}</span>${folderMark(t)}</span></li>`).join('')}</ul></section>`;
}
// A day without tasks: say what else is planned, and offer the tasks without a day. New tasks come from the bar, which is always there.
function noTasks(tasks, events, done = 0, later = 0) {
  const sel = state.selected, today = state.today, evs = eventsOn(events, sel);
  const hm = fromMin(minuteNow());
  const left = sel === today ? evs.filter((e) => e.start && (e.end || e.start) > hm) : evs.filter((e) => e.start); // today: what is still to come
  const name = left[0] || (evs.length === 1 && !evs[0].start ? evs[0] : null);
  const text = !evs.length ? (later ? 'No other tasks.' : done ? 'Everything for today is done.' : sel === today ? 'Nothing for today.' : `Nothing planned for ${formatHeading(sel)}.`)
    : `No ${later ? 'other ' : ''}tasks${done ? ' left' : ''}. ${plural(evs.length, 'event')}${name ? `${evs.length > 1 ? (sel === today ? ', next' : ', first') : ''}: <b>${esc(name.title)}</b>${name.start ? ' at ' + name.start : ''}` : ''}.`;
  const goals = goalsById();
  if (!state.loaded) return '';
  const free = withoutDay(tasks, state.tasks, state.events, state.links).filter((t) => !isQuest(t, goals)).sort(byTime({}));
  return `<div class="empty dayfree"><p>${text}</p>${free.length
    ? `<button type="button" class="btn" data-undated aria-expanded="${state.showUndated}">${state.showUndated ? 'Hide tasks without a day' : plural(free.length, 'task') + ' without a day'}</button>` : ''}</div>${
    free.length && state.showUndated ? `<ul class="rows">${free.map((t) => row(t)).join('')}</ul>` : ''}`;
}
// The tasks have not arrived: an empty day would look as if everything was lost.
const wait = () => waitText({ loaded: state.loaded, sync: state.sync, slow: state.syncSlow });
const waiting = () => (wait() ? `<div class="empty dayfree" role="status"><p>${wait()}</p>${state.sync === 'Not connected' ? '<button type="button" class="btn" data-reload>Reload the app</button>' : ''}</div>` : '');
function lists(tasks, events) {
  const sel = state.selected, today = state.today, order = byTime(state.times);
  const doneBtn = (n) => n ? `<button type="button" class="chip" data-showdone aria-expanded="${state.showDone}">${state.showDone ? 'Hide done' : '+' + n + ' done'}</button>` : '';
  if (sel === today) {
    const { late, due, plans, todo } = dayLists(tasks, today);
    late.sort((a, b) => a.due.localeCompare(b.due) || order(a, b)); plans.sort((a, b) => a.date.localeCompare(b.date) || order(a, b)); due.sort(order); todo.sort(order);
    const n = movableToToday(tasks, today, state.monthDays).length;
    const move = n ? `<button type="button" class="chip" data-moveall>${n < plans.length ? 'Move ' + n : n === 1 ? 'Move' : 'Move all'} to today</button>` : '';
    const done = tasks.filter((t) => isDoneToday(t, today)).sort((a, b) => b.closedAt - a.closedAt);
    const html = section('late', 'overdue', 'overdue', `LATE DEADLINES · ${late.length}`, late, (t) => ({ dateLabel: formatDay(t.due, today), dateCls: 'overdue', skip: true }))
      + section('due', 'deadline', 'soon', `DUE TODAY · ${due.length}`, due, { dateLabel: 'today', dateCls: 'soon', calm: true })
      + section('plans', 'time', 'overdue', `PLANNED EARLIER · ${plans.length}`, plans, (t) => ({ dateLabel: formatDay(t.date, today), dateCls: 'overdue', skip: true }), move)
      + section('todo', 'task', '', `TO DO TODAY · ${todo.length}`, todo, {}, doneBtn(done.length))
      + (state.showDone && done.length ? `<ul class="rows">${done.map((t) => row(t)).join('')}</ul>` : '');
    return late.length || due.length || plans.length || todo.length ? html : html + noTasks(tasks, events, done.length);
  }
  const done = tasks.filter((t) => t.status === 'done' && t.closedAt && ymd(new Date(t.closedAt)) === sel);
  if (sel < today) {
    const open = tasks.filter((t) => isActive(t) && (t.date === sel || t.due === sel)).sort(order);
    const html = section('open', 'overdue', 'overdue', `STILL OPEN · ${open.length}`, open, { dateLabel: formatDay(sel, today), dateCls: 'overdue' }, doneBtn(done.length))
      + (state.showDone && done.length ? `<ul class="rows">${done.map((t) => row(t)).join('')}</ul>` : '');
    if (!state.loaded) return html;
    return html || `<p class="empty">Nothing was left open on ${formatHeading(sel)}.${done.length ? ' ' + doneBtn(done.length) : ''}</p>`;
  }
  const due = tasks.filter((t) => isActive(t) && t.due === sel).sort(order);
  const todo = tasks.filter((t) => isActive(t) && t.date === sel && t.due !== sel).sort(order);
  const soon = sel <= addDays(today, 1);
  const html = section('due', 'deadline', 'soon', `DEADLINES · ${due.length}`, due, { dateLabel: formatDay(sel, today), dateCls: soon ? 'soon' : '' })
    + section('todo', 'task', '', `TO DO · ${todo.length}`, todo, {});
  const later = laterRepeats(tasks, sel, state.monthDays).sort((a, b) => order(a.t, b.t));
  return html + laterSection(later) + (html ? '' : noTasks(tasks, events, 0, later.length));
}

/* ---------- schedule ---------- */
const MOMENT = 30; // a deadline is a line at its time; the text under it takes the room of half an hour
// Many items at the same time: there is no room for the whole name, so the mouse shows it.
const MANY = 3;
const tip = (title, s, e, lanes) => esc(title) + (lanes > MANY ? ` · ${fromMin(s)}–${fromMin(e)}` : '');
function schedule(tasks, events) {
  const sel = state.selected;
  const dayEvents = eventsOn(events, sel);
  const allDay = dayEvents.filter((e) => !e.start);
  const items = shareWidth(tasks.filter((t) => t.status !== 'deleted' && state.times[t.id] && (t.date === sel || t.due === sel))
    .map((t) => { const s = toMin(state.times[t.id].start); return { t, s, e: s + (isMoment(t) ? MOMENT : state.times[t.id].minutes) }; })
    .concat(dayEvents.filter((e) => e.start).map((ev) => ({ ev, s: toMin(ev.start), e: ev.end ? toMin(ev.end) : toMin(ev.start) + 60 }))));
  const first = firstHourOf(items, FIRST_HOUR);
  dayFirst = items.length ? items[0].s : null;
  const hours = [];
  for (let h = first; h <= LAST_HOUR; h++) hours.push(`<div class="hr" style="top:${(h - first) * HOUR_PX}px"><span>${pad(h)}</span></div>`);
  const blocks = items.map(({ t, ev, s, e, lane, lanes }) => {
    const top = (s - first * 60) / 60 * HOUR_PX, h = Math.max(22, (e - s) / 60 * HOUR_PX - 2);
    if (ev) {
      const n = needsOn(ev, sel), line = h >= 52; // room for a third line
      return `<div class="blk ev${lanes > MANY ? ' many' : ''}${needCls(n)}${h < 38 ? ' short' : ''}" data-drag-event="${esc(ev.id)}" data-open-event="${esc(ev.id)}" data-on="${sel}" tabindex="0" data-kbclick role="group" aria-label="${esc(ev.title)}, event, ${ev.start}–${endOf(ev)}${n ? ', ' + (n.open ? 'not ready: ' : '') + needWords(n) : ''}" data-s="${s}" data-e="${e}" style="top:${top}px;height:${h}px;left:calc(${lane} * (100% / ${lanes}));width:calc(100% / ${lanes} - 4px)" title="${tip(ev.title, s, e, lanes)}"><i class="rz top" data-rz="top" aria-hidden="true"></i>${ev.endNext ? '' : '<i class="rz bot" data-rz="bot" aria-hidden="true"></i>'}
        <span class="eic">${icon(ev.type, 16, ev.type)}</span><span class="bt"><span class="title">${esc(ev.title)}</span><span class="bm"><span data-part="time">${fromMin(s)}–${ev.endNext || fromMin(e)}</span>${ev.type === 'online' ? ' · online' : ev.place ? ' · ' + esc(ev.place) : ''}</span>${line && n && n.open ? needMark(n) : ''}</span>${line && n && n.open ? '' : needMark(n, { short: true })}${folderMark(ev)}</div>`;
    }
    const [ic, cls] = statusIcon(t), moment = isMoment(t);
    return `<div class="blk${lanes > MANY ? ' many' : ''}${moment ? ` moment${cls === 'overdue' ? ' late' : ''}` : ''}${t.status === 'done' ? ' done' : ''}${h < 38 ? ' short' : ''}"${lanes > MANY ? ` title="${tip(t.title, s, e, lanes)}"` : ''} data-drag-id="${esc(t.id)}" data-open="${esc(t.id)}" tabindex="0" data-kbclick role="group" aria-label="${esc(t.title)}, in the schedule" data-s="${s}" data-e="${e}" style="top:${top}px;height:${h}px;left:calc(${lane} * (100% / ${lanes}));width:calc(100% / ${lanes} - 4px)">${moment ? '' : '<i class="rz top" data-rz="top" aria-hidden="true"></i><i class="rz bot" data-rz="bot" aria-hidden="true"></i>'}
      <button type="button" class="check ${cls}" data-toggle="${esc(t.id)}" aria-label="Complete “${esc(t.title)}”">${icon(ic, 16)}</button>
      <span class="bt"><span class="title">${esc(t.title)}</span><span class="bm"><span data-part="time">${moment ? 'due ' : ''}${fromMin(s)}${moment ? '' : '–' + fromMin(e)}</span>${detailOf(t.id, 'place') ? ' · ' + esc(detailOf(t.id, 'place')) : ''}</span></span>${folderMark(t)}</div>`;
  }).join('');
  let now = '';
  if (sel === state.today) {
    const m = minuteNow();
    if (m >= first * 60 && m <= LAST_HOUR * 60) now = `<div class="now" style="top:${(m - first * 60) / 60 * HOUR_PX}px" aria-hidden="true"></div>`;
  }
  const hols = loadPrefs().holidays === 'off' ? [] : holidaysOn(sel);
  const holChips = hols.map((h) => `<li class="evchip holiday" title="Czech public holiday">${icon('holiday', 16)}<span class="title">${esc(h.title)}</span></li>`).join('');
  // Events of the evening before that go on after midnight: a line with their end. A click opens them on their own day.
  const into = eventsInto(events, sel).map((ev) => `<li class="evchip ${ev.type}" data-open-event="${esc(ev.id)}" data-on="${addDays(sel, -1)}" tabindex="0" data-kbclick>${icon(ev.type, 16, ev.type)}<span class="title">${esc(ev.title)}</span><span class="muted small">until ${ev.endNext}</span></li>`).join('');
  const strip = allDay.length || hols.length || into ? `<ul class="allday">${holChips}${into}${allDay.map((ev) => [ev, needsOn(ev, sel)]).map(([ev, n]) => `<li class="evchip ${ev.type}${needCls(n)}" data-drag-event="${esc(ev.id)}" data-open-event="${esc(ev.id)}" data-on="${sel}" tabindex="0" data-kbclick>${icon(ev.type, 16, ev.type)}<span class="title">${esc(ev.title)}</span>${needMark(n)}${ev.type === 'birthday' ? '' : folderMark(ev)}</li>`).join('')}</ul>` : '';
  return `<div class="sched"><h3>${icon('time', 16)}<span>SCHEDULE</span></h3>${strip}
    <div class="tl" data-tl><div class="tl-grid" data-drop="timeline" data-day="${sel}" data-first="${first}" style="height:${(LAST_HOUR - first) * HOUR_PX}px" aria-label="Schedule for ${formatHeading(sel)}">${hours.join('')}<div class="tl-items">${blocks}</div>${now}<div class="tl-drop" hidden></div></div></div></div>`;
}

// The schedule opens at the current time (today), one hour before the first item (other days) or at 8:00 (a day
// without items) the first time a day is shown,
// and again whenever it becomes visible after being hidden (sign-in screen, another tab on phones).
let scrolledFor = '', dayFirst = null; // dayFirst: start of the first item in minutes
function scrollToStart(tl, sel) {
  const nowMin = minuteNow();
  const target = sel === state.today ? nowMin - 60 : dayFirst != null ? dayFirst - 60 : 8 * 60;
  tl.scrollTop = Math.max(0, target / 60 - firstHour(tl.querySelector('.tl-grid'))) * HOUR_PX;
  if (tl.clientHeight > 0) scrolledFor = sel;
}
let lastVisible = false;
new ResizeObserver(() => {
  const tl = document.querySelector('#p-day [data-tl]');
  const visible = !!tl && tl.clientHeight > 0;
  if (visible && (!lastVisible || scrolledFor !== state.selected)) scrollToStart(tl, state.selected);
  lastVisible = visible;
}).observe(document.getElementById('p-day'));
const dayKeeper = keeper(document.getElementById('p-day'));
// → the panel as a part for drawAll() in draw.js
export function dayPart(s, tasks, events = []) {
  const el = document.getElementById('p-day');
  const keep = el.querySelector('[data-tl]');
  const prevScroll = keep ? keep.scrollTop : null, prevFirst = keep ? firstHour(keep.querySelector('.tl-grid')) : 0;
  const listScroll = el.querySelector('.daylist')?.scrollTop || 0;
  const near = deadlinesNear(tasks, s.today);
  const html = `<div class="phead">
      <h2 id="h-day">${formatHeading(s.selected)}</h2>
      <div class="navgrp"><button type="button" class="btn" data-act="day-today">Today</button>
        <button type="button" class="btn icon" data-act="day-prev" aria-label="Previous day">${icon('left', 16)}</button>
        <button type="button" class="btn icon" data-act="day-next" aria-label="Next day">${icon('right', 16)}</button></div>
      <span class="grow"></span>
      <button type="button" class="chip dl7" aria-haspopup="dialog" aria-expanded="false" aria-controls="dlPop" aria-label="${nearName(near)}" title="Show these deadlines">${icon('deadline', 16)}<span>${nearText(near)}</span></button>
    </div>
    <div class="daybody"><div class="daylist" data-drop="day" data-day="${s.selected}">${waiting()}${lists(tasks, events)}${habitsForDay(s)}</div>${schedule(tasks, events)}</div>`;
  return { keep: dayKeeper, el, html,
    write() { el.innerHTML = html; },
    place() {
      el.querySelector('.daylist').scrollTop = listScroll;
      const tl = el.querySelector('[data-tl]');
      if (prevScroll != null && scrolledFor === s.selected) tl.scrollTop = prevScroll + (prevFirst - firstHour(tl.querySelector('.tl-grid'))) * HOUR_PX; // the same hours stay in view
      else scrollToStart(tl, s.selected);
      lastVisible = tl.clientHeight > 0;
    },
    always() { renderDlBtn(near, s.today); } };
}

/* ---------- the deadline counter, in Day and in the header (phones, 1.0.76) ---------- */
// "2 late · 2 today · 2 next 7 days"; only the parts that are not 0
const nearText = (n) => (!n.late.length && !n.today.length && !n.next.length ? 'No deadlines soon' : !n.late.length && !n.today.length ? `${plural(n.next.length, 'deadline')} in the next 7 days`
  : [n.late.length && `<b class="overdue">${n.late.length} late</b>`, n.today.length && `${n.today.length} today`].filter(Boolean).join(' · ') + (n.next.length ? `<span class="nx"> · ${n.next.length} next 7 days</span>` : ''));
// Phones: narrow ones leave out the third part (app.css .dlbtn .np); the list has them all.
const nearShort = (n) => [n.late.length && `<b class="overdue">${n.late.length} late</b>`, n.today.length && `${n.today.length} today`, n.next.length && `${n.next.length} next 7 days`]
  .filter(Boolean).map((x, i) => `<span class="np">${i ? '&nbsp;· ' : ''}${x}</span>`).join('') || (state.loaded ? 'No deadlines soon' : /^(Offline|Not)/.test(state.sync) ? 'Not loaded' : 'Loading…');
const nearName = (n) => `Deadlines: ${n.late.length} late, ${n.today.length} today, ${n.next.length} in the next 7 days`;
let dlList = [], dlToday = '', dlHtml = '';
function renderDlBtn(near, today) {
  const list = [...near.late, ...near.today, ...near.next];
  const b = document.getElementById('dlBtn'); if (!b) return;
  dlList = list.slice().sort((a, x) => a.due.localeCompare(x.due) || a.title.localeCompare(x.title)); dlToday = today;
  const html = `${icon('deadline', 16)}<span>${nearShort(near)}</span>`;
  if (html !== dlHtml) { b.innerHTML = html; dlHtml = html; }
  b.setAttribute('aria-label', nearName(near));
  b.classList.toggle('none', !list.length);
  if (!dlPop().hidden) paintDl();
}
function dlPop() {
  let p = document.getElementById('dlPop');
  if (p) return p;
  p = document.createElement('div'); p.id = 'dlPop'; p.className = 'pop dlpop'; p.hidden = true; p.tabIndex = -1;
  p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Deadlines');
  document.getElementById('app').appendChild(p);
  p.addEventListener('click', (e) => { const r = e.target.closest('[data-dl]'); if (r) { toggleDl(false); openEditor(r.dataset.dl); } });
  return p;
}
function paintDl() {
  const p = dlPop();
  p.innerHTML = `<p class="dlhead">${icon('deadline', 16)}Deadlines${dlList.some((t) => t.due <= dlToday) ? ' up to' : ' in'} the next 7 days</p>` + (dlList.length
    ? `<ul>${dlList.map((t) => { const f = folderById(t.cat);
        return `<li><button type="button" class="dlrow" data-dl="${esc(t.id)}"><span class="dot" style="background:${esc(f ? f.color : 'var(--accent)')}"></span><span class="t">${esc(t.title)}</span><span class="d ${t.due < dlToday ? 'overdue' : t.due <= addDays(dlToday, 1) ? 'soon' : ''}">${formatDay(t.due, dlToday)}</span></button></li>`; }).join('')}</ul>`
    : `<p class="empty">${wait() || 'Nothing due in the next 7 days.'}</p>`);
}
let dlAnchor = null;
function toggleDl(force, anchor) {
  const p = dlPop();
  if (anchor) dlAnchor = anchor;
  const b = dlAnchor && dlAnchor.isConnected && dlAnchor.getClientRects().length ? dlAnchor : document.getElementById('dlBtn');
  const show = force ?? p.hidden;
  p.hidden = !show; b.setAttribute('aria-expanded', String(show));
  if (show) { const r = b.getBoundingClientRect(); p.style.top = Math.round(r.bottom + 6) + 'px'; paintDl();
    // Stay inside the Day panel sideways (it may run down over the calendar); show 4 deadlines, then scroll (1.0.76)
    const day = b.closest('#p-day')?.getBoundingClientRect();
    const lo = day ? day.left + 8 : 8, hi = day ? day.right - 8 : innerWidth - 8;
    p.style.width = Math.min(360, hi - lo) + 'px';
    p.style.left = Math.round(Math.max(lo, Math.min(r.left, hi - p.offsetWidth))) + 'px';
    const ul = p.querySelector('ul'), rows = ul ? ul.children : [];
    if (ul) ul.style.maxHeight = rows.length > 4 ? (rows[4].offsetTop - rows[0].offsetTop - 4) + 'px' : '';
    p.focus(); }
}
document.getElementById('p-day').addEventListener('click', (e) => { if (e.target.closest('[data-reload]')) location.reload(); });
document.getElementById('dlBtn')?.addEventListener('click', (e) => toggleDl(undefined, e.currentTarget));
document.getElementById('p-day')?.addEventListener('click', (e) => { const c = e.target.closest('.dl7'); if (c) toggleDl(undefined, c); });
document.addEventListener('click', (e) => { const p = document.getElementById('dlPop'); if (p && !p.hidden && !e.target.closest('#dlPop, #dlBtn, .dl7')) toggleDl(false); });
// Escape (app.js decides which layer it closes)
export const deadlinesOpen = () => { const p = document.getElementById('dlPop'); return !!p && !p.hidden; };
export function closeDeadlines() { toggleDl(false); (dlAnchor && dlAnchor.isConnected ? dlAnchor : document.getElementById('dlBtn')).focus(); }
