// The four panels. Phase 1 = the shell: headers, the shared selected date, the calendar grid,
// the folders desktop and the Goals switch. Lists and editing arrive in later phases.
import { state, set, loadPrefs } from './state.js?v=1.0.125';
import { keepingFocus } from './focus.js?v=1.0.125';
import {
  formatHeading, addDays, moveDay, parseD, monthGrid, eventsOn, holidaysOn, MONTH_NAMES, dayCounts, dayMarkers, deadlinesNext7, openTasksIn, isActive, weekProgress,
} from './model.js?v=1.0.125';
import { icon } from './icons.js?v=1.0.125';
import { needsOn, needCls, needWords } from './needview.js?v=1.0.125';
import { renderDay } from './day.js?v=1.0.125';
import { renderFolders } from './folders.js?v=1.0.125';
import { toggleWithHamster, keepHamster } from './hamster.js?v=1.0.125';
import { openEditor } from './editor.js?v=1.0.125';
import { wasDragging, hold } from './dnd.js?v=1.0.125';
import { showTab } from './layout.js?v=1.0.125';
import { initSwipe } from './swipe.js?v=1.0.125';
import { openEventEditor, newEvent } from './eventeditor.js?v=1.0.125';
import { moveToToday, skipToNow } from './actions.js?v=1.0.125';
import { HOUR_PX, firstHour, fromMin } from './day.js?v=1.0.125';
const EV_ICON = { online: 'online', offline: 'offline', birthday: 'birthday' };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Events in the chosen folder (birthdays have no folder: shown only when no folder is chosen).
export function visibleEvents(s = state) {
  const ev = s.events.filter((e) => e.status !== 'deleted');
  if (!s.folderFilter) return ev;
  const ids = folderIds(s);
  return ev.filter((e) => ids.has(e.cat));
}
function folderIds(s) {
  const ids = new Set([s.folderFilter]);
  let grew = true;
  while (grew) { grew = false; for (const f of s.folders) if (f.parent && ids.has(f.parent) && !ids.has(f.id)) { ids.add(f.id); grew = true; } }
  return ids;
}
// Tasks in the chosen folder (and its sub-folders), or all tasks.
export function visibleTasks(s = state) {
  if (!s.folderFilter) return s.tasks;
  const ids = new Set([s.folderFilter]);
  let grew = true;
  while (grew) { grew = false; for (const f of s.folders) if (f.parent && ids.has(f.parent) && !ids.has(f.id)) { ids.add(f.id); grew = true; } }
  return s.tasks.filter((t) => ids.has(t.cat));
}
const navButtons = (scope) => `<div class="navgrp">
  <button type="button" class="btn" data-act="${scope}-today">Today</button>
  <button type="button" class="btn icon" data-act="${scope}-prev" aria-label="Previous">${icon('left', 16)}</button>
  <button type="button" class="btn icon" data-act="${scope}-next" aria-label="Next">${icon('right', 16)}</button>
</div>`;
let pressTimer = 0;
export function selectDay(d) {
  const dt = parseD(d);
  set({ selected: d, month: { y: dt.getFullYear(), m: dt.getMonth() } });
}

/* ---------- Calendar ---------- */
function renderCalendar(s) {
  const el = document.getElementById('p-calendar');
  const tasks = visibleTasks(s);
  const events = visibleEvents(s);
  const sel = parseD(s.selected);
  const { y, m } = s.month || { y: sel.getFullYear(), m: sel.getMonth() };
  const days = monthGrid(y, m);
  const stop = days.includes(s.selected) ? s.selected : days.find((d) => parseD(d).getMonth() === m); // Tab stops here, the arrow keys do the rest
  const cells = days.map((d) => {
    const dt = parseD(d);
    const other = dt.getMonth() !== m;
    const wd = (dt.getDay() + 6) % 7;
    const mk = dayMarkers(tasks, d, s.today);
    const cls = ['day', other && 'other', !other && d < s.today && 'past', !other && wd > 4 && d >= s.today && 'weekend',
      d === s.today && 'today', d === s.selected && 'sel', !other && holidaysOn(d).length && loadPrefs().holidays !== 'off' && 'holiday'].filter(Boolean).join(' ');
    const marks = [];
    const words = [];
    if (mk) {
      if (mk.overdue) { marks.push(`<span class="overdue">${icon('overdue', 12)}${mk.overdue}</span>`); words.push(plural(mk.overdue, 'overdue item', 'overdue items')); }
      if (mk.tasks) { marks.push(`<span class="muted">${icon('task', 12)}${mk.tasks}</span>`); words.push(plural(mk.tasks, 'task', 'tasks')); }
      if (mk.deadlines) { marks.push(`<span class="soon">${icon('deadline', 12)}${mk.deadlines}</span>`); words.push(plural(mk.deadlines, 'deadline', 'deadlines')); }
    }
    const evs = eventsOn(events, d);
    const hols = loadPrefs().holidays === 'off' ? [] : holidaysOn(d);
    if (hols.length) words.unshift(hols.map((h) => h.title).join(', '));
    const marked = evs.map((ev) => [ev, needsOn(ev, d)]), shut = marked.filter(([, n]) => n && n.open); // not ready: something must be done first
    if (evs.length) words.push(plural(evs.length, 'event', 'events') + (shut.length ? `, ${shut.length} not ready` : ''));
    const label = formatHeading(d) + (words.length ? ': ' + words.join(', ') : '');
    const items = hols.length + evs.length;
    // Events that are not ready come first, so that “+2 more” never hides the lock.
    const evChip = ([ev, n]) => `<span class="evc ${ev.type}${needCls(n)}" data-drag-event="${esc(ev.id)}" data-on="${d}" title="${esc(ev.title)}${n ? ' · ' + needWords(n) : ''}">${icon(n && n.open ? 'lock' : EV_ICON[ev.type], 12)}<span>${esc(ev.title)}</span></span>`;
    const chips = [...shut.map(evChip), ...hols.map((h) => `<span class="evc holiday" title="${esc(h.title)} (Czech public holiday)">${icon('holiday', 12)}<span>${esc(h.title)}</span></span>`), ...marked.filter((x) => !shut.includes(x)).map(evChip)].slice(0, 2).join('') + (items > 2 ? `<span class="evmore">+${items - 2} more</span>` : '') + (items > 1 ? `<span class="evmore short">+${items - 1}</span>` : '');
    return `<button type="button" class="${cls}" data-day="${d}" data-drop="day" aria-label="${label}" aria-pressed="${d === s.selected}" tabindex="${d === stop ? 0 : -1}">
      <span class="num">${dt.getDate()}</span>${marks.length ? `<span class="mk">${marks.join('')}</span>` : ''}${chips ? `<span class="evs${items > 2 ? ' many' : ''}">${chips}</span>` : ''}</button>`;
  }).join('');
  const wk = weekProgress(tasks, s.today);
  el.innerHTML = `<div class="phead">
      <h2 id="h-calendar">${MONTH_NAMES[m]} ${y}</h2>${navButtons('cal')}${s.loaded && (wk.done || wk.left) ? `<p class="wkprog" title="Tasks finished since Monday, and open tasks up to Sunday (late ones too)">This week: <b>${wk.done} done</b> · ${wk.left} left</p>` : ''}<span class="grow"></span>
      <button type="button" class="btn" data-act="new-event" title="Add an event on ${formatHeading(s.selected)}">${icon('plus', 16)}Event</button>
    </div>
    <div class="cal">
      <div class="wk" aria-hidden="true"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div>
      <div class="days" role="group" aria-label="Days. The arrow keys move between them." style="grid-template-rows:repeat(${days.length / 7},1fr)">${cells}</div>
    </div>`;
}

export function renderPanels(s) { keepingFocus(() => { renderDay(s, visibleTasks(s), visibleEvents(s)); renderCalendar(s); renderFolders(s); sayKeys(); }); focusDay(); keepHamster(); }
// A row is a list item that also reacts to keys: screen readers say so.
const sayKeys = () => document.querySelectorAll('#grid [data-kbclick]').forEach((x) => x.setAttribute('aria-description', 'Enter opens, up and down arrows move'));

// Arrow keys in the calendar: ← → a day, ↑ ↓ a week, Home and End the week, Page Up and Page Down the month.
function calendarKey(e) {
  const b = e.target.closest?.('.days .day'); if (!b || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  const d = moveDay(b.dataset.day, e.key); if (!d) return;
  e.preventDefault(); e.stopPropagation();
  goTo = d;
  selectDay(d);
}
let goTo = ''; // the day that gets the focus after the next redraw
function focusDay() {
  if (!goTo) return;
  document.querySelector(`#p-calendar .day[data-day="${goTo}"]`)?.focus({ preventScroll: true });
  goTo = '';
}

// Another month in the calendar: 1 = next, -1 = previous. The selected day stays.
function goMonth(step) {
  const sel = parseD(state.selected), cur = state.month || { y: sel.getFullYear(), m: sel.getMonth() };
  const d = new Date(cur.y, cur.m + step, 1);
  set({ month: { y: d.getFullYear(), m: d.getMonth() } });
}

export function initPanels() {
  const cal = document.getElementById('p-calendar');
  cal.addEventListener('keydown', calendarKey);
  initSwipe(cal, { sheet: () => cal.querySelector('.days'), go: goMonth, hold });
  document.getElementById('grid').addEventListener('click', (e) => {
    if (wasDragging()) return;
    // a click on an empty time in the schedule starts a new event there (half-hour steps)
    const tlg = e.target.closest('.tl-grid');
    if (tlg && !e.target.closest('.blk, [data-open], [data-open-event], button, .now')) {
      const first = firstHour(tlg) * 60, m = first + Math.floor(((e.clientY - tlg.getBoundingClientRect().top) / HOUR_PX) * 2) * 30;
      newEvent({ date: tlg.dataset.day, start: fromMin(Math.max(first, Math.min(22 * 60 + 30, m))) });
      return;
    }
    const tg = e.target.closest('[data-toggle]');
    if (tg) { toggleWithHamster(tg.dataset.toggle); return; }
    if (e.target.closest('[data-showdone]')) { set({ showDone: !state.showDone }); return; }
    if (e.target.closest('[data-moveall]')) { moveToToday(visibleTasks()); return; } // only what the list shows
    const sk = e.target.closest('[data-skipto]');
    if (sk) { skipToNow(sk.dataset.skipto); return; }
    if (e.target.closest('[data-undated]')) { set({ showUndated: !state.showUndated }); return; }
    const at = e.target.closest('[data-part]')?.dataset.part; // the folder or the time of the row was clicked
    const oe = e.target.closest('[data-open-event]');
    if (oe && !e.target.closest('button')) { openEventEditor(oe.dataset.openEvent, oe.dataset.on, at); return; }
    const op = e.target.closest('[data-open]');
    if (op && !e.target.closest('button')) { openEditor(op.dataset.open, at); return; }
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    if (act === 'new-event') newEvent({ date: state.selected });
    else if (act === 'day-today' || act === 'cal-today') selectDay(state.today);
    else if (act === 'day-prev') selectDay(addDays(state.selected, -1));
    else if (act === 'day-next') selectDay(addDays(state.selected, 1));
    else if (act === 'cal-prev' || act === 'cal-next') goMonth(act === 'cal-next' ? 1 : -1);
    else if (b.dataset.day) {
      const inCal = !!b.closest('#p-calendar'), phone = getComputedStyle(document.getElementById('tabs')).display !== 'none';
      if (inCal && !phone && b.dataset.day !== state.selected && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        // PC: the tapped day presses in, then Day changes and the new selected day springs back
        clearTimeout(pressTimer);
        document.querySelectorAll('#p-calendar .day.tapped').forEach((x) => x.classList.remove('tapped'));
        b.classList.add('tapped');
        const d = b.dataset.day;
        pressTimer = setTimeout(() => {
          selectDay(d);
          requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector('#p-calendar .day.sel')?.classList.add('released')));
        }, 60);
      } else {
        selectDay(b.dataset.day);
        // phones: one tap on a calendar day opens it in Day, sliding in (no extra tap on the Day tab)
        if (inCal && phone) showTab('day', { animate: true, forward: false }); // Day moves left to right: in from the left, Calendar out to the right
      }
    }
    else if (b.dataset.folder) set({ folderFilter: state.folderFilter === b.dataset.folder ? '' : b.dataset.folder });
  });
}
