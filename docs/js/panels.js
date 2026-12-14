// The four panels. Phase 1 = the shell: headers, the shared selected date, the calendar grid,
// the folders desktop and the Goals switch. Lists and editing arrive in later phases.
import { state, set } from './state.js?v=0.4.0';
import {
  formatHeading, addDays, parseD, monthGrid, eventsOn, MONTH_NAMES, dayCounts, dayMarkers, deadlinesNext7, openTasksIn, isActive,
} from './model.js?v=0.4.0';
import { icon } from './icons.js?v=0.4.0';
import { renderDay } from './day.js?v=0.4.0';
import { toggleDone } from './actions.js?v=0.4.0';
import { openEditor } from './editor.js?v=0.4.0';
import { wasDragging } from './dnd.js?v=0.4.0';
import { openEventEditor } from './eventeditor.js?v=0.4.0';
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
  const cells = days.map((d) => {
    const dt = parseD(d);
    const other = dt.getMonth() !== m;
    const wd = (dt.getDay() + 6) % 7;
    const mk = other ? null : dayMarkers(tasks, d, s.today);
    const cls = ['day', other && 'other', !other && d < s.today && 'past', !other && wd > 4 && d >= s.today && 'weekend',
      d === s.today && 'today', d === s.selected && 'sel'].filter(Boolean).join(' ');
    const marks = [];
    const words = [];
    if (mk) {
      if (mk.overdue) { marks.push(`<span class="overdue">${icon('overdue', 12)}${mk.overdue}</span>`); words.push(plural(mk.overdue, 'overdue item', 'overdue items')); }
      if (mk.tasks) { marks.push(`<span class="muted">${icon('task', 12)}${mk.tasks}</span>`); words.push(plural(mk.tasks, 'task', 'tasks')); }
      if (mk.deadlines) { marks.push(`<span class="${mk.soon ? 'soon' : ''}">${icon('deadline', 12)}${mk.deadlines}</span>`); words.push(plural(mk.deadlines, 'deadline', 'deadlines')); }
    }
    const evs = other ? [] : eventsOn(events, d);
    if (evs.length) words.push(plural(evs.length, 'event', 'events'));
    const label = formatHeading(d) + (words.length ? ': ' + words.join(', ') : '');
    const chips = evs.slice(0, 2).map((ev) => `<span class="evc" data-drag-event="${esc(ev.id)}">${icon(EV_ICON[ev.type], 12)}<span>${esc(ev.title)}</span></span>`).join('') + (evs.length > 2 ? `<span class="evmore">+${evs.length - 2} more</span>` : '');
    return `<button type="button" class="${cls}" data-day="${d}" data-drop="day" aria-label="${label}" aria-pressed="${d === s.selected}">
      <span class="num">${dt.getDate()}</span>${marks.length ? `<span class="mk">${marks.join('')}</span>` : ''}${chips ? `<span class="evs">${chips}</span>` : ''}</button>`;
  }).join('');
  el.innerHTML = `<div class="phead">
      <h2 id="h-calendar">${MONTH_NAMES[m]} ${y}</h2>${navButtons('cal')}
    </div>
    <div class="cal">
      <div class="wk" aria-hidden="true"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div>
      <div class="days" style="grid-template-rows:repeat(${days.length / 7},1fr)">${cells}</div>
    </div>`;
}

/* ---------- Folders ---------- */
function folderTile(f, s) {
  const open = openTasksIn(f.id, s.tasks);
  const pressed = s.folderFilter === f.id;
  return `<button type="button" class="dicon" data-folder="${esc(f.id)}" aria-pressed="${pressed}" title="Show only ${esc(f.name)}">
    <span style="color:${esc(f.color)}">${icon(f.icon, 32)}</span><span>${esc(f.name)}</span><span class="cnt">${open} open</span></button>`;
}
function renderFolders(s) {
  const el = document.getElementById('p-folders');
  const top = s.folders.filter((f) => !f.parent);
  const inbox = s.tasks.filter((t) => isActive(t) && !t.parent && !s.folders.some((f) => f.id === t.cat)).length;
  el.innerHTML = `<div class="phead">
      <h2 id="h-folders">Folders</h2><span class="grow"></span>
      <span class="sync">${icon('cloud', 16)}<span>${esc(s.sync)}</span></span>
      <button type="button" class="bell" aria-label="Reminders (Phase 6)" title="Reminders arrive in Phase 6">${icon('reminder', 20)}</button>
    </div>
    <div class="pbody">
      <div class="desk">
        ${top.map((f) => folderTile(f, s)).join('')}
        <button type="button" class="dicon" disabled title="Inbox opens in Phase 4"><span>${icon('inbox', 32)}</span><span>Inbox</span><span class="cnt">${inbox} open</span></button>
        <button type="button" class="dicon" disabled title="New folders in Phase 4"><span>${icon('plus', 32)}</span><span>New folder</span></button>
        <button type="button" class="dicon" disabled title="Settings in Phase 4"><span>${icon('gear', 32)}</span><span>Settings</span></button>
        <button type="button" class="dicon" disabled title="Done in Phase 4"><span>${icon('checkbox', 32)}</span><span>Done</span></button>
        <button type="button" class="dicon" disabled title="Trash in Phase 4"><span>${icon('trash', 32)}</span><span>Trash</span></button>
      </div>
      <p class="empty">Click a folder to filter Day and Calendar. Folder windows, sub-folders and Settings arrive in <b>Phase 4</b>.</p>
    </div>`;
}

/* ---------- Goals ---------- */
function renderGoals(s) {
  const el = document.getElementById('p-goals');
  const counts = s.tasks.filter((t) => isActive(t) && t.kind === 'count').length;
  const tab = s.goalsTab;
  el.innerHTML = `<div class="phead">
      <h2 id="h-goals">Goals</h2>
      <div class="seg" role="tablist" aria-label="Goals">
        <button type="button" role="tab" data-goals="quests" aria-selected="${tab === 'quests'}">${icon('quest', 16)}Quests</button>
        <button type="button" role="tab" data-goals="habits" aria-selected="${tab === 'habits'}">${icon('habit', 16)}Habits</button>
      </div>
    </div>
    <div class="pbody"><p class="empty">${tab === 'quests'
      ? `Quests arrive in <b>Phase 5</b>. Your v1 data has ${plural(counts, 'count goal', 'count goals')}; they will show up here as quests.`
      : 'Habits — counted in minutes, times, km… with a chart per habit — arrive in <b>Phase 5</b>.'}</p></div>`;
}

export function renderPanels(s) { renderDay(s, visibleTasks(s), visibleEvents(s)); renderCalendar(s); renderFolders(s); renderGoals(s); }

export function initPanels() {
  document.getElementById('grid').addEventListener('click', (e) => {
    if (wasDragging()) return;
    const tg = e.target.closest('[data-toggle]');
    if (tg) { toggleDone(tg.dataset.toggle); return; }
    if (e.target.closest('[data-showdone]')) { set({ showDone: !state.showDone }); return; }
    const oe = e.target.closest('[data-open-event]');
    if (oe && !e.target.closest('button')) { openEventEditor(oe.dataset.openEvent); return; }
    const op = e.target.closest('[data-open]');
    if (op && !e.target.closest('button')) { openEditor(op.dataset.open); return; }
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    if (act === 'day-today' || act === 'cal-today') selectDay(state.today);
    else if (act === 'day-prev') selectDay(addDays(state.selected, -1));
    else if (act === 'day-next') selectDay(addDays(state.selected, 1));
    else if (act === 'cal-prev' || act === 'cal-next') {
      const cur = state.month || { y: parseD(state.selected).getFullYear(), m: parseD(state.selected).getMonth() };
      const d = new Date(cur.y, cur.m + (act === 'cal-next' ? 1 : -1), 1);
      set({ month: { y: d.getFullYear(), m: d.getMonth() } });
    } else if (b.dataset.day) selectDay(b.dataset.day);
    else if (b.dataset.folder) set({ folderFilter: state.folderFilter === b.dataset.folder ? '' : b.dataset.folder });
    else if (b.dataset.goals) set({ goalsTab: b.dataset.goals });
  });
}
