// Folders panel (Phase 4): the desktop of folders, and a window for a folder, Inbox, Done, Trash or Settings.
// Folders are v1's categories (meta/categories); v2 adds `parent` (sub-folders, up to 3 levels) and `icon`.
// Every change here has Undo (message for 8 s, or Ctrl+Z), except "Delete forever", which asks first.
import { keeper } from './draw.js?v=1.0.134';
import { state, set, subscribe, loadPrefs, savePrefs } from './state.js?v=1.0.134';
import { lostText } from './backup.js?v=1.0.134';
import { purge, purgeEvents, purgeGoals, exportBackup, setSetting, importSettings, applyTheme } from './sync.js?v=1.0.134';
import { changeFolders, foldersReady, restore, restoreEvent, restoreHabit, importData } from './actions.js?v=1.0.134';
import { formatDay, isActive, isRoot, isOverdue, isDueSoon, progressOf, stepsOf, repeatLabel, newId, ymd, comingEvents, isSeries, nextDayOf, refusedText, waitText } from './model.js?v=1.0.134';
import { icon, FOLDER_ICONS, deskIcon } from './icons.js?v=1.0.134';
import { isGoal, isQuest, isTrophy, isSubQuest, questGoal, questPace, PACE_LABEL, plannedOn, amountOn, weekTotal } from './goals-model.js?v=1.0.134';
import { fold, foldBtn, isFolded, lateMark, needsOn, needCls, needMark, sharedMark, statusIcon } from './needview.js?v=1.0.134';
import { neededBy, notNeeded } from './steps.js?v=1.0.134';
import { hasReminder } from './reminders.js?v=1.0.134';
import { openQuestEditor, openHabitEditor } from './goaleditor.js?v=1.0.134';
import { questsWindow, habitsWindow, questOpen, questLists, habitsOf } from './goals.js?v=1.0.134';
import { showToast, noteToast } from './toast.js?v=1.0.134';
import { startTour, account } from './help.js?v=1.0.134';
import { ask, openWindow, closeWindow } from './ui.js?v=1.0.134';
import { sayKeys } from './focus.js?v=1.0.134';
import { wasDragging, setFolderDrop } from './dnd.js?v=1.0.134';
import { biteFolder, playShark } from './shark.js?v=1.0.134';
import { decodeWindow, keepDecode, stopDecode, swapText } from './decode.js?v=1.0.134';
import { calm, esc, phoneWidth, plural, radios, TABLE_HEAD } from './helpers.js?v=1.0.134';
import { canNest, childrenOf, depthOf, descendants, eventById, folderById, folderIds, goalsById, isInside, MAX_DEPTH, stepsIn, taskById } from './lookup.js?v=1.0.134';

// Folder colours: no status hues (red, yellow, green, blue mean status).
export const COLORS = [['#8B7CF6', 'violet'], ['#22C3E6', 'cyan'], ['#D8B98A', 'sand'], ['#C792EA', 'lilac'], ['#8FA8C8', 'steel'], ['#C9D4DA', 'silver']];
const PALETTE = COLORS.map((c) => c[0]);
const PRESET = { work: '#8B7CF6', uni: '#22C3E6', personal: '#D8B98A' };

// How many open tasks each folder has itself, counted once for each new list: { folder: number }
let counted = {};
function openCounts() {
  const { tasks, events, today, links } = state;
  if (counted.tasks !== tasks || counted.links !== links || counted.events !== events || counted.today !== today) {
    const n = Object.create(null);
    tasks.forEach((t) => { if (isActive(t) && isRoot(t, tasks, events, today, links)) n[t.cat] = (n[t.cat] || 0) + 1; });
    counted = { tasks, events, today, links, n };
  }
  return counted.n;
}
const openIn = (id) => { const n = openCounts(); return [...folderIds(id)].reduce((sum, f) => sum + (n[f] || 0), 0); };
export const folderDisplay = () => loadPrefs().folderDisplay || 'icon';

/* ---------- desktop ---------- */
function tile(f) {
  const on = state.openFolder === f.id || (state.openFolder && isInside(state.openFolder, f.id));
  return `<button type="button" class="dicon" data-openfolder="${esc(f.id)}" data-drag-folder="${esc(f.id)}" data-drop="folder" data-folder-id="${esc(f.id)}" style="--fc:${esc(f.color || 'var(--accent-text)')}"${on ? ' aria-current="true"' : ''} title="${esc(f.name)} · ${openIn(f.id)} open">
    <span style="color:${esc(f.color)}">${deskIcon(f.icon)}</span><span class="nm">${esc(f.name)}</span></button>`;
}
// The Folders "PC screen" (Figma, desktop A): folder icons down the left (Inbox, the folders, New folder), Settings /
// Done / Trash down the right, level with the middle folders; the open window in between (Inbox when none is open).
const PITCH = 68; // one desktop icon (62) + gap (6)
function desktop(win) {
  const inbox = Object.entries(openCounts()).reduce((sum, [cat, n]) => sum + (folderById(cat) ? 0 : n), 0);
  const cur = state.openFolder || 'inbox';
  const sysBtn = (id, ic, label, extra = '') => `<button type="button" class="dicon" data-openfolder="${id}" ${extra} style="--fc:var(--accent-text)"${cur === id ? ' aria-current="true"' : ''}><span>${icon(ic, 32)}</span><span class="nm">${label}</span></button>`;
  const left = [
    `<button type="button" class="dicon" data-openfolder="inbox" data-drop="folder" data-folder-id="" style="--fc:var(--accent-text)"${cur === 'inbox' ? ' aria-current="true"' : ''} title="Inbox · ${inbox} open"><span>${icon('inbox', 32)}</span><span class="nm">Inbox</span></button>`,
    ...childrenOf('').map(tile),
    `<button type="button" class="dicon" data-newfolder=""><span>${deskIcon('plus', { dashed: true })}</span><span class="nm">New folder</span></button>`,
  ];
  const shift = Math.max(0, ((left.length - 5) * PITCH) / 2);
  const t = trashCount();
  const pc = (id, ic, label, n, extra = '', color = '') => `<button type="button" class="pchip" data-openfolder="${id}" ${extra} aria-pressed="${cur === id || (folderById(cur) && isInside(cur, id))}"><span class="pic"${color ? ` style="color:${esc(color)}"` : ''}>${icon(ic, 16)}</span><span>${esc(label)}</span>${n ? `<span class="cnt">${n}</span>` : ''}</button>`;
  const places = `<div class="places" aria-label="Places">${[
    pc('inbox', 'inbox', 'Inbox', inbox, 'data-drop="folder" data-folder-id=""'),
    ...childrenOf('').map((f) => pc(f.id, f.icon || 'folder', f.name, openIn(f.id), `data-drop="folder" data-folder-id="${esc(f.id)}"`, f.color)),
    `<button type="button" class="pchip quiet" data-newfolder="">${icon('plus', 16)}<span>New</span></button>`,
  ].join('')}</div>
    <div class="psys" aria-label="System">${[ // a narrow panel on a PC. A phone has the "⋯" menu instead
    pc('quests', 'quest', 'Quests', 0, 'data-drop="goals" data-goal-kind="quests"'),
    pc('habits', 'habit', 'Habits', 0, 'data-drop="goals" data-goal-kind="habits"'),
    pc('done', 'checkbox', 'Done', 0, 'data-drop="done"'),
    pc('trash', 'trash', 'Trash', t, 'data-drop="trash"'),
    pc('settings', 'gear', 'Settings', 0),
  ].join('')}</div>`;
  return `<div class="desk" data-drop="root">${places}
    <div class="dcol dleft" aria-label="Folders">${left.join('')}</div>
    <div class="dmid">${win}</div>
    <div class="dcol dsys" style="--shift:${shift}px" aria-label="System">${sysBtn('quests', 'quest', 'Quests', 'data-drop="goals" data-goal-kind="quests"')}${sysBtn('habits', 'habit', 'Habits', 'data-drop="goals" data-goal-kind="habits"')}${sysBtn('settings', 'gear', 'Settings')}${sysBtn('done', 'checkbox', 'Done', 'data-drop="done"')}${sysBtn('trash', 'trash', 'Trash', `data-drop="trash" title="Trash${t ? ' · ' + t : ''}"`)}</div>
  </div>`;
}
const deletedHabits = () => state.goals.filter((g) => g.type === 'habit' && g.state === 'deleted');
const trashCount = () => state.tasks.filter((t) => t.status === 'deleted').length + state.events.filter((e) => e.status === 'deleted').length + deletedHabits().length;

/* ---------- "⋯" on a phone: the places that are not folders ---------- */
const PLACES = [['quests', 'quest', 'Quests'], ['habits', 'habit', 'Habits'], ['done', 'checkbox', 'Done'], ['trash', 'trash', 'Trash'], ['settings', 'gear', 'Settings']];
let more = null; // the open menu
export const moreOpen = () => !!more;
const moreBtn = () => document.querySelector('#p-folders [data-more]');
function openMore() {
  if (more) return;
  const count = {
    quests: questLists().active.length, habits: habitsOf().length, trash: trashCount(),
    done: state.tasks.filter((t) => t.status === 'done' && !isTrophy(t, goalsById())).length,
  };
  more = document.createElement('div');
  more.className = 'moreback';
  more.innerHTML = `<div class="moresheet" role="menu" aria-label="More">${PLACES.map(([k, ic, label]) => `<button type="button" role="menuitem" data-place="${k}"${state.openFolder === k ? ' aria-current="true"' : ''}>${icon(ic, 20)}<span>${label}</span>${count[k] ? `<span class="cnt">${count[k]}</span>` : ''}</button>`).join('')}</div>`;
  more.addEventListener('click', (e) => {
    const b = e.target.closest('[data-place]');
    if (!b && e.target !== more) return; // the edge of the menu itself
    closeMore();
    if (b) set({ openFolder: b.dataset.place });
  });
  more.addEventListener('keydown', (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1, Tab: e.shiftKey ? -1 : 1 }[e.key]; if (!step) return;
    e.preventDefault(); e.stopPropagation();
    const all = [...more.querySelectorAll('[data-place]')];
    all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus();
  });
  document.body.append(more);
  moreBtn()?.setAttribute('aria-expanded', 'true');
  more.querySelector('[data-place]').focus({ preventScroll: true });
}
export function closeMore() {
  if (!more) return;
  more.remove(); more = null;
  const b = moreBtn(); if (!b) return;
  b.setAttribute('aria-expanded', 'false');
  b.focus({ preventScroll: true });
}

/* ---------- windows ---------- */
// Path "Folders › Work › Clients": every part opens that folder and takes drops.
// Window header (Figma): icon + name, then Up · + Folder · Show done (n) · Edit.
function head(title, ic, color, { up = true, back = false, edit = '', actions = '' } = {}) {
  // 1.0.76: no Up button — the folder's icon turns into a back arrow on hover and goes up a level.
  const st = color ? ` style="color:${esc(color)}"` : '';
  const here = up
    ? `<button type="button" class="here hereup" data-up aria-label="${back ? 'Back to the last folder' : 'Back: up one level'}" title="Back"${st}><span class="hic">${icon(ic, 16)}</span><span class="hbk">${icon('back', 16)}</span></button>`
    : `<span class="here"${st}>${icon(ic, 16)}</span>`;
  return `<div class="whead">${here}<h3>${edit ? `<button type="button" class="wname" data-editfolder="${esc(edit)}"${color ? ` style="--fc:${esc(color)}"` : ''} aria-label="Edit folder “${esc(title)}”"><span class="wn" data-name="${esc(title)}">${esc(title)}</span>${icon('edit', 16)}</button>` : esc(title)}</h3><span class="grow"></span>${actions}</div>`;
}
const PACE_CLS = { reached: 'ok', ontrack: 'ok', behind: 'soon', overdue: 'overdue', achieved: 'ok', nodate: '' };
// One table row: icon · NAME · WHEN · INFO (Figma window). depth > 0 = a step, indented with a guide line; under = its main task here.
function taskRow(t, depth = 0, { when, under = '', deep = false } = {}) {
  const day = t.due || t.date;
  const lone = !depth && !!t.parent && isSubQuest(t, goalsById()); // a sub-goal left open by a finished goal
  const sub = !!depth && isSubQuest(t, goalsById()); // a sub-goal keeps its goal look under its parent
  const quest = sub || lone || (!depth && isQuest(t, goalsById()));
  const [ic, cls] = quest && t.status !== 'done' ? ['quest', ''] : statusIcon(t);
  const over = isOverdue(t, state.today);
  const time = state.times[t.id];
  let whenText = when != null ? when : day ? formatDay(day, state.today) : '';
  if (when == null && time && day === state.today) whenText = time.start;
  const wcls = when != null ? '' : over ? 'overdue' : t.due && isDueSoon(t, state.today) ? 'soon' : '';
  let info = '', icls = '';
  if (quest && t.status === 'active') {
    const pace = questPace(t, questGoal(t, goalsById()), state.tasks, state.today, state.links);
    const p = progressOf(t, state.tasks, state.links);
    info = `${t.kind === 'count' ? `${t.count}/${t.goal}` : `${p.done}/${p.all}`} · ${PACE_LABEL[pace.status].replace(/^./, (c) => c.toUpperCase())}`;
    icls = PACE_CLS[pace.status];
  } else if (over) { info = 'Overdue'; icls = 'overdue'; }
  else {
    const p = progressOf(t, state.tasks, state.links);
    if (p.all) info = `${p.done}/${p.all} steps`;
    else if (!depth && t.parent) { const p0 = taskById(t.parent); const e0 = !p0 && eventById(t.parent); if (p0 && p0.status === 'done') info = `step of “${esc(p0.title)}”`; else if (e0) info = `for “${esc(e0.title)}”`; }
    else if (t.repeat) info = `${icon('repeat', 16)}<span class="wt">${esc(repeatLabel(t.repeat))}</span>`;
  }
  if (info && !info.startsWith('<')) info = `<span class="wt">${info}</span>`; // long labels shorten with "…"; the bell stays visible
  info += lateMark(t) + sharedMark(t, under);
  if (t.status === 'active' && hasReminder('task', t)) info += `<span class="rb" title="Reminder set">${icon('reminder', 16)}</span>`;
  const open = (quest ? `data-editquest="${esc(t.id)}"` : `data-open="${esc(t.id)}"`)
    + (quest && t.kind !== 'count' && t.status === 'active' ? `${sub ? '' : ' data-drop="quest"'} data-quest-id="${esc(t.id)}"` : '');
  const stepDrop = depth ? ` data-drop="steprow" data-row-id="${esc(t.id)}" data-under="${esc(under)}"` : !quest && t.status === 'active' ? ` data-drop="toprow" data-row-id="${esc(t.id)}"` : '';
  return `<li${stepDrop} class="trow${t.status === 'done' ? ' done' : ''}${depth ? ' step' : ''}${quest ? ' strong' : ''}" data-drag-id="${esc(t.id)}" ${open} style="--depth:${depth}" tabindex="0" data-kbclick>
    ${(quest && !deep && foldBtn(t, cls)) || `<button type="button" class="check ${cls}" data-toggle="${esc(t.id)}" aria-label="${t.status === 'done' ? 'Reopen' : 'Complete'} “${esc(t.title)}”">${icon(ic, 16)}</button>`}
    <span class="title">${esc(t.title)}</span><span class="wc ${wcls}">${whenText}</span><span class="wi ${icls}">${info}</span></li>`;
}
// Without the steps that are done: the Done window has them all. A goal can be folded (needview.js).
function withSteps(t, depth, out, under = '') {
  const last = depth >= 3; // the steps of the third level are only in the editors
  out.push(taskRow(t, depth, { under, deep: last }));
  if (!last && !(isGoal(t, goalsById()) && isFolded(t.id))) stepsIn(t.id).filter((s) => s.status !== 'done').forEach((s) => withSteps(s, depth + 1, out, t.id));
}
function habitRow(h) {
  const r = state.reminders.find((x) => x.id === 'h_' + h.id && !x.off);
  const have = h.per === 'week' ? weekTotal(h, state.logs, state.today) : amountOn(state.logs, h.id, state.today);
  const info = h.per === 'week' ? `${have}/${h.target} this week` : plannedOn(h, state.today) ? `${have}/${h.target} today` : 'not today';
  return `<li class="trow strong" data-edithabit="${esc(h.id)}" tabindex="0" data-kbclick><span class="check muted">${icon('habit', 16)}</span>
    <span class="title">${esc(h.title)}</span><span class="wc">${r && r.time ? r.time : ''}</span><span class="wi ${have >= h.target ? 'ok' : ''}">${info}</span></li>`;
}
// An event in its folder: the next day it happens. Events that are over are in the Calendar only.
function eventRow({ e, day }) {
  const now = day === state.today && e.start, n = needsOn(e, day);
  const needs = stepsOf(e.id, state.tasks).filter(isActive).sort((a, b) => a.order - b.order), under = []; // what it needs: like the steps of a task
  needs.forEach((t) => withSteps(t, 1, under, e.id));
  const info = [n && needMark(n, { short: true }), !now && e.start && `<span class="wt">${e.start}</span>`, e.repeat && `${icon('repeat', 16)}<span class="wt">${esc(repeatLabel(e.repeat))}</span>`,
    hasReminder('event', e) && `<span class="rb" title="Reminder set">${icon('reminder', 16)}</span>`].filter(Boolean).join('');
  return `<li class="trow${needCls(n)}" data-open-event="${esc(e.id)}" data-drag-event="${esc(e.id)}" data-on="${day}" tabindex="0" data-kbclick><span class="check muted" title="Event">${icon(e.type, 16)}</span>
    <span class="title">${esc(e.title)}</span><span class="wc">${now || formatDay(day, state.today)}</span><span class="wi">${info}</span></li>${under.join('')}`;
}
function folderWindow(id) {
  const f = id === 'inbox' ? null : folderById(id);
  if (id !== 'inbox' && !f) return folderWindow('inbox');
  const inThis = (t) => t.status !== 'deleted' && (f ? t.cat === f.id : !folderById(t.cat)) && isRoot(t, state.tasks, state.events, state.today, state.links);
  const all = state.tasks.filter(inThis);
  const quests = all.filter((t) => t.status === 'active' && isQuest(t, goalsById()));
  // Order (user rule): quests → tasks with a date / time, earliest first → tasks without a date in their own order;
  // done ones last. Within the same date the user's drag order decides.
  const when = (t) => (t.due || t.date ? (t.due || t.date) + ' ' + ((state.times[t.id] && state.times[t.id].start) || '99:99') : '');
  const manual = f ? f.sort === 'manual' : loadPrefs().inboxSort === 'manual';
  const main = all.filter((t) => t.status !== 'done')
    .sort((a, b) => isQuest(b, goalsById()) - isQuest(a, goalsById())
      || (manual ? a.order - b.order : (!when(a)) - (!when(b)) || when(a).localeCompare(when(b)) || a.order - b.order));
  const subs = f ? childrenOf(f.id) : [];
  const habits = state.goals.filter((g) => g.type === 'habit' && g.state === 'active' && (f ? g.cat === f.id : !folderById(g.cat)) && questOpen(g.quest));
  const events = f ? comingEvents(state.events, f.id, state.today) : []; // like birthdays, an event without a folder has nothing to sort: it is not in Inbox
  const groups = main.map((t) => { const g = []; withSteps(t, 0, g); return { quest: isQuest(t, goalsById()), html: g.join('') }; });
  const open = all.filter((t) => t.status === 'active' && !isQuest(t, goalsById())).length;
  const subRows = subs.map((s) => `<li class="trow strong" tabindex="0" data-kbclick data-openfolder="${esc(s.id)}" data-drag-folder="${esc(s.id)}" data-drop="folder" data-folder-id="${esc(s.id)}">
      <span class="check" style="color:${esc(s.color)}">${icon(s.icon || 'folder', 16)}</span><span class="title">${esc(s.name)}</span><span class="wc"></span><span class="wi">${openIn(s.id)} open</span></li>`).join('');
  const wait = waitText({ loaded: state.loaded, sync: state.sync, slow: state.syncSlow });
  const sum = [!wait && plural(open, 'open task'), subs.length && plural(subs.length, 'folder'), quests.length && plural(quests.length, 'quest'), habits.length && plural(habits.length, 'habit'), events.length && plural(events.length, 'coming event')].filter(Boolean).join(' · ');
  const actions = `${f && depthOf(f.id) < MAX_DEPTH ? `<button type="button" class="pill" data-newfolder="${esc(f.id)}" aria-label="New folder inside">${icon('plus', 16)}<span class="lbl">Folder</span></button>` : ''}
      ${manual && main.some((t) => t.status === 'active' && when(t)) ? `<button type="button" class="pill quiet" data-sortdate="${f ? esc(f.id) : 'inbox'}" title="Back to: quests, then by date, then the rest"><span class="lbl">Sort by date</span><span class="sh">Sort</span></button>` : ''}
`;
  // each task stays together with its own steps (quests first, then habits, then events, then tasks)
  const body = subRows + groups.filter((g) => g.quest).map((g) => g.html).join('') + habits.map(habitRow).join('') + events.map(eventRow).join('') + groups.filter((g) => !g.quest).map((g) => g.html).join('');
  return `<div class="win" data-drop="folder" data-folder-id="${f ? esc(f.id) : ''}">${head(f ? f.name : 'Inbox', f ? f.icon : 'inbox', f && f.color, { up: true, back: !f || !f.parent, edit: f ? f.id : '', actions })}
    <p class="wsum">${sum}</p>
    ${body ? `${TABLE_HEAD}<ul class="tbl wrows">${body}</ul>` : `<p class="empty">${wait || (f ? 'This folder is empty.' : 'Nothing without a folder.')}</p>`}</div>`;
}
// Done shows the newest tasks. The first rows are drawn at once, the others when the list is scrolled near its end.
const DONE_MAX = 200, DONE_STEP = 40;
let doneRows = DONE_STEP;
const doneTasks = () => state.tasks.filter((t) => t.status === 'done' && !isTrophy(t, goalsById())).sort((a, b) => b.closedAt - a.closedAt).slice(0, DONE_MAX);
const doneRow = (t) => taskRow(t, 0, { when: t.closedAt ? 'done ' + formatDay(ymd(new Date(t.closedAt)), state.today) : 'done' });
function moreDone() {
  const ul = document.querySelector('#p-folders [data-donelist]');
  if (!ul || !ul.clientHeight || ul.children.length < doneRows) return; // all of them are there
  const near = () => ul.scrollHeight - ul.scrollTop - ul.clientHeight < ul.clientHeight + 300;
  if (!near()) return;
  const list = doneTasks();
  if (ul.children.length >= list.length) return;
  while (ul.children.length < list.length && near()) ul.insertAdjacentHTML('beforeend', list.slice(ul.children.length, ul.children.length + DONE_STEP).map(doneRow).join(''));
  doneRows = Math.max(doneRows, ul.children.length);
  sayKeys();
}
function doneWindow() {
  const list = doneTasks();
  return `<div class="win" data-drop="done">${head('Done', 'checkbox', '')}
    <div class="wbar"><span class="wsum">${list.length ? `${plural(list.length, 'task')}, newest first` : 'Nothing done yet.'}</span></div>
    <ul class="rows wrows" data-donelist>${list.slice(0, doneRows).map(doneRow).join('')}</ul></div>`;
}
function trashWindow() {
  const items = [
    ...state.tasks.filter((t) => t.status === 'deleted').map((t) => ({ kind: 'task', id: t.id, title: t.title, at: t.closedAt || t.updated, ic: t.due ? 'deadline' : 'task' })),
    ...state.events.filter((e) => e.status === 'deleted').map((e) => ({ kind: 'event', id: e.id, title: e.title, at: e.updated, ic: e.type, day: `${isSeries(e) ? 'from ' : ''}${formatDay(nextDayOf({ ...e, status: 'active' }, e.date) || e.date, state.today)}` })),
    ...deletedHabits().map((g) => ({ kind: 'habit', id: g.id, title: g.title, at: g.updated, ic: 'habit' })),
  ].sort((a, b) => b.at - a.at);
  return `<div class="win" data-drop="trash">${head('Trash', 'trash', '')}
    <div class="wbar"><span class="wsum">${items.length ? `${plural(items.length, 'deleted item')}` : 'Trash is empty.'}</span><span class="grow"></span>
      ${items.length ? '<button type="button" class="chip danger" data-emptytrash>Empty trash</button>' : ''}</div>
    <ul class="rows wrows">${items.map((x) => `<li class="row wrow"><span class="check muted">${icon(x.ic, 16)}</span><span class="title">${x.day ? `<span class="muted">${x.day} · </span>` : ''}${esc(x.title)}</span>
      <span class="wc">${x.at ? 'deleted ' + formatDay(ymd(new Date(x.at)), state.today) : ''}</span>
      <button type="button" class="chip" data-restore="${esc(x.id)}" data-kind="${x.kind}" aria-label="Restore “${esc(x.title)}”">Restore</button>
      <button type="button" class="chip danger" data-forever="${esc(x.id)}" data-kind="${x.kind}" aria-label="Delete forever: ${esc(x.title)}">Delete forever</button></li>`).join('')}</ul></div>`;
}
const oldColours = () => state.folders.filter((f) => !PALETTE.includes(String(f.color).toUpperCase()));
function settingsWindow() {
  const p = loadPrefs();
  const seg = (name, label, val, opts) => radios(label, opts.map(([v, l]) => [`data-pref="${name}" data-val="${v}"`, val === v, l]));
  const old = oldColours();
  return `<div class="win">${head('Settings', 'gear', '')}
    <div class="sets">
      <section><h4>Look</h4>
        <div class="set"><span>Show folder as</span>${seg('folderDisplay', 'Show folder as', p.folderDisplay || 'icon', [['icon', 'Icon'], ['colour', 'Colour']])}</div>
        <div class="set"><span>Folder colours</span>${old.length
          ? `<span class="muted">${plural(old.length, 'folder')} still ${old.length === 1 ? 'uses' : 'use'} the old colours</span><button type="button" class="btn" data-palette>Switch to the new colours</button>`
          : '<span class="muted">All folders use the new colours</span>'}</div>
        <div class="set"><span>Czech holidays</span>${seg('holidays', 'Czech holidays', p.holidays || 'on', [['on', 'Show'], ['off', 'Hide']])}</div>
        <p class="note">“Show folder as” and holidays follow your account to every device. Holidays are the Czech public holidays, shown in Calendar and Day.</p></section>
      <section class="kbset"><h4>Keyboard</h4>
        <div class="set"><span>Single-letter keys</span>${seg('letterKeys', 'Single-letter keys', p.letterKeys || 'on', [['on', 'On'], ['off', 'Off']])}</div>
        <p class="note">/ and N add or search, 1–3 go to a panel, T goes to today, ? opens Help. Turn them off if you press them by mistake or use voice input. Ctrl+K and the arrow keys always work.</p></section>
      <section><h4>Reminders</h4>
        <div class="set"><span>Deadlines</span>${seg('deadlineReminder', 'Deadlines', p.deadlineReminder || '1440', [['off', 'No reminder'], ['0', 'Same day 09:00'], ['1440', '1 day before']])}</div>
        <div class="set"><span>Notifications</span>${!('Notification' in window) ? '<span class="muted">not supported in this browser</span>'
          : Notification.permission === 'granted' ? '<span class="muted">allowed on this device</span>'
          : Notification.permission === 'denied' ? '<span class="muted">blocked — allow them in the browser’s site settings</span>'
          : '<button type="button" class="btn" data-notify>Allow on this device</button>'}</div>
        <p class="note">Reminders work while the app is open in a tab; anything that fires while it is closed shows up as missed. Set one per task, event or habit in its editor.</p></section>
      <section><h4>Backup</h4>
        <div class="set"><span>Your data</span><button type="button" class="btn" data-export>Export (.json)</button><button type="button" class="btn" data-import>Import (.json)</button>
          <input type="file" id="importFile" accept=".json,application/json" hidden></div>
        <p class="note">Import adds what is not in your list yet (backups from version 1 and version 2). Nothing is overwritten.</p></section>
      <section><h4>Help</h4>
        <div class="set"><span>Tour</span><button type="button" class="btn" data-replaytour>Replay the tour</button></div></section>
      <section><h4>Account</h4>
        <div class="set"><span>${state.demo ? 'Demo' : 'Signed in'}</span><span class="muted">${esc(account.email || (state.demo ? 'example data, nothing is saved' : ''))}</span>
          ${account.signOut ? '<button type="button" class="btn danger" data-signout>Sign out</button>' : ''}</div></section>
    </div></div>`;
}

// What the save status means (shown on hover).
const SYNC_HELP = {
  'All saved': 'Everything is saved to your account. Your other devices (and version 1) get each change within seconds.',
  'Saving…': 'Sending your latest change to your account.',
  'Offline · saved here': 'No connection. Changes are kept on this device and sent as soon as you are back online.',
  'Offline': 'No connection. You see the copy saved on this device; changes are sent when you are back online.',
  'Not saved yet — retrying': 'A change has not reached your account yet. The app keeps trying.',
  'Not everything is loaded': 'The database does not give all your lists. The app keeps trying.',
  'Loading…': 'Getting your data.',
  'Not connected': 'The database does not answer. The app keeps trying. If it takes long, check your connection and reload the app.',
  'Demo data': 'Example data. Nothing is saved.',
};
const SLOW_HELP = {
  'Saving…': 'Saving takes longer than usual. Your change is kept on this device and sent when the connection is better.',
  'Loading…': 'Loading takes longer than usual. The connection is slow.',
};
const syncHelp = (s) => (s.syncSlow && SLOW_HELP[s.sync]) || SYNC_HELP[s.sync] || '';
// The status stands in Folders. Something is wrong: phones also show a sign in the top bar, and a refused change is a line
// above the bar that stays until the change is saved.
function renderSync(s) {
  const b = document.getElementById('syncBtn'), wrong = /^(Offline|Not )/.test(s.sync) || (s.syncSlow && !!SLOW_HELP[s.sync]);
  if (b.hidden === wrong || (wrong && b.dataset.sync !== s.sync)) {
    b.hidden = !wrong;
    b.dataset.sync = s.sync;
    b.classList.toggle('bad', /^Not /.test(s.sync));
    b.innerHTML = icon('cloudoff', 16);
    b.setAttribute('aria-label', `Saving: ${s.sync}`);
  }
  const line = document.getElementById('notSaved'), text = line.querySelector('[role="alert"]');
  const say = s.refused ? `Not saved. ${refusedText(s.refused, s.refusedOf)} Keep this window open; the app tries again.` : lostText(s.lost);
  if (line.hidden === !!say) {
    line.hidden = !say;
    if (say) text.textContent = say;
    if (s.refused) noteToast(' · not saved yet');
    document.getElementById('app').style.setProperty('--notsaved', line.offsetHeight + 'px'); // phones: the message lies below this line
  }
  if (text.textContent !== say) { text.textContent = say; document.getElementById('app').style.setProperty('--notsaved', line.offsetHeight + 'px'); }
  line.querySelector('.btn').hidden = !s.refused; // a copy helps only against a change that is not saved
}
const bellBtn = () => document.querySelector('#bellBtn:not(#cmdbar *)'); // on phones it stays in the top bar
const foldersKeeper = keeper(document.getElementById('p-folders'), (node) => !!(node.nodeType === 1 ? node : node.parentElement)?.closest('#bellBtn')); // the bell has its own number
// The status in the header changes with every save, so it is written on its own and does not count as new content.
function paintSync(s) {
  const n = document.querySelector('#p-folders .phead .sync'); if (!n) return;
  const html = `${icon(document.getElementById('syncBtn').hidden ? 'cloud' : 'cloudoff', 16)}<span>${esc(s.sync)}</span>`;
  if (n._html === html && n.title === syncHelp(s)) return;
  n.title = syncHelp(s); n.innerHTML = n._html = html;
}
// → the panel as a part for drawAll() in draw.js, or null while it must not change
export function foldersPart(s) {
  renderSync(s);
  const el = document.getElementById('p-folders');
  if (el.querySelector('#importFile:focus')) return null; // the file picker is open
  const keep = el.querySelector('.wrows, .sets')?.scrollTop || 0;
  const keepX = el.querySelector('.places')?.scrollLeft || 0;
  const keepOn = el.querySelector('.places')?.dataset.on;
  const o = s.openFolder;
  if (lastOpen !== o) doneRows = DONE_STEP;
  const win = !o ? folderWindow('inbox') : o === 'done' ? doneWindow() : o === 'trash' ? trashWindow() : o === 'settings' ? settingsWindow() : o === 'quests' ? questsWindow(s) : o === 'habits' ? habitsWindow(s) : folderWindow(o);
  const body = desktop(win);
  const html = `<div class="phead"><h2 id="h-folders">Folders</h2><span class="grow"></span>
      <span class="sync"></span><span id="bellSlot"></span>
      <button type="button" class="btn icon pmore${PLACES.some(([k]) => k === o) ? ' on' : ''}" data-more aria-haspopup="menu" aria-expanded="${!!more}" aria-label="More: Quests, Habits, Done, Trash and Settings">${icon('more', 20)}</button></div><div class="pbody">${body}</div>`;
  let was = lastOpen;
  if (was !== o) foldersKeeper.drew(null); // another place: always drawn, because the way back and the animation depend on it
  return { keep: foldersKeeper, el, html,
    write() {
      const bell = bellBtn(); if (bell) bell.remove();
      el.innerHTML = html;
      if (bell) { bell.style.display = ''; el.querySelector('#bellSlot').replaceWith(bell); }
      // Folder ⇄ subfolder: the window's texts decode (1.0.76)
      was = lastOpen; lastOpen = o;
      const hb = el.querySelector('.dmid .whead .hereup');
      if (hb) {
        const cur = folderById(o);
        let dest = cur && cur.parent ? cur.parent : null;
        if (!dest) {
          const k = topOf(o);
          // (history is updated just below for this very change, so peek at what it will hold)
          const h = was !== undefined && !goingBack && topOf(was) !== k ? [...history, topOf(was)] : history;
          const left = h.filter((x) => x !== k);
          dest = left.length ? left[left.length - 1] : null;
        }
        const df = dest && dest !== 'inbox' ? folderById(dest) : null;
        if (dest == null) { // nowhere to go back to: the icon is only a sign
          const sign = Object.assign(document.createElement('span'), { className: 'here', innerHTML: hb.querySelector('.hic').innerHTML });
          sign.style.color = hb.style.color;
          hb.replaceWith(sign);
        } else hb.style.setProperty('--back', dest === 'inbox' ? 'var(--accent-text)' : (df && df.color) || 'var(--text)');
      }
      if (was !== undefined && (was || 'inbox') !== (o || 'inbox')) {
        if (!goingBack && topOf(was) !== topOf(o)) { history.push(topOf(was)); if (history.length > HISTORY_MAX) history.shift(); }
        goingBack = false;
      }
    },
    place() {
      const w = el.querySelector('.wrows, .sets'); if (w) w.scrollTop = keep;
      if (o === 'done') moreDone(); // a very high screen
      const pl = el.querySelector('.places');
      if (pl) {
        pl.scrollLeft = keepX;
        const on = pl.querySelector('[aria-pressed="true"]');
        const moved = pl.dataset.on = on ? on.dataset.openfolder : ''; // only a newly opened place is scrolled into view
        if (on && moved !== keepOn && (on.offsetLeft < pl.scrollLeft || on.offsetLeft + on.offsetWidth > pl.scrollLeft + pl.clientWidth)) pl.scrollLeft = on.offsetLeft - 8;
      }
    },
    always() { paintSync(s); },
    then() {
      keepFold();
      playShark(); // a re-render mid-bite puts the shark back where it was in its timeline
      const nf = folderById(o), pf = folderById(was);
      if (was !== o && ((nf && nf.parent && nf.parent === was) || (pf && pf.parent && pf.parent === o))) decodeWindow(el);
      else if (was !== o) stopDecode();
      else keepDecode(el);
    } };
}
let lastOpen;
// Folders you were on, newest last (1.0.76). Back on a top folder or Inbox walks this; it never
// invents Inbox: Inbox comes back only if you really were there.
const HISTORY_MAX = 5;
const history = []; // top folder ids ('inbox' for Inbox)
// The back button in the window: a subfolder → its parent; a top folder or Inbox → the folder you were on before
// (last 5 remembered). false = there is nothing to go back to.
function goUp() {
  const f = folderById(state.openFolder);
  if (f && f.parent) { set({ openFolder: f.parent }); return true; }
  const cur = topOf(state.openFolder);
  while (history.length && history[history.length - 1] === cur) history.pop();
  if (!history.length) return false;
  goingBack = true;
  const to = history.pop();
  set({ openFolder: to === 'inbox' ? '' : to });
  return true;
}
// The browser's Back does the same, but it stops at Inbox, so it always ends.
export const inFolder = () => !!state.openFolder && state.openFolder !== 'inbox' && document.getElementById('p-folders').getClientRects().length > 0;
export function leaveFolder() { if (!goUp()) { goingBack = true; set({ openFolder: '' }); } }
// the top folder a folder belongs to (subfolders count as their category)
function topOf(id) {
  if (!id || id === 'inbox') return 'inbox';
  let f = folderById(id), guard = 0;
  while (f && f.parent && guard++ < 20) f = folderById(f.parent);
  return f ? f.id : id;
}
let goingBack = false;
// Hover on the window's folder icon: it decodes into the back arrow (and back again) in a few quick frames.
// Where the pointer really is (1.0.76): ':hover' can lag behind a fast pass, so ask the page what is under the last pointer position.
let lastPt = null;
addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') lastPt = { x: e.clientX, y: e.clientY }; }, { passive: true });
addEventListener('pointerout', (e) => { if (!e.relatedTarget) { lastPt = null; document.querySelectorAll('.wname').forEach((n) => syncName(n)); } }); // pointer left the window
const pointerOn = (n) => { if (!lastPt) return false; const el = document.elementFromPoint(lastPt.x, lastPt.y); return !!el && n.contains(el); };
function syncName(n) {
  const w = n.querySelector('.wn'); if (!w || !n.isConnected) return;
  clearTimeout(n._chk);
  const want = pointerOn(n) ? 'Edit' : w.dataset.name;
  if ((w._to ?? w.dataset.name) !== want) {
    w._to = want;
    if (want === 'Edit' && !n.style.minWidth) n.style.minWidth = n.offsetWidth + 'px';
    swapText(w, want, () => { if (want !== 'Edit') n.style.minWidth = ''; syncName(n); }); // re-check once it settles
    return;
  }
  // while "Edit" shows, keep checking that the pointer is still on it
  if (want === 'Edit') n._chk = setTimeout(() => syncName(n), 120);
}
const DECODE_ICON = { frames: 2, every: 65 };
const FOLD_ICON = { frames: 1, every: 45 }; // the button of a goal is pressed often, so it is faster
function decodeIcon(btn, toBack) {
  const show = toBack ? btn.querySelector('.hbk') : btn.querySelector('.hic');
  const hide = toBack ? btn.querySelector('.hic') : btn.querySelector('.hbk');
  if (!show || !hide) return;
  const own = btn.matches('.foldbtn'); // a goal keeps the colour of its state
  if (own) { if (btn._on === toBack) return; btn._on = toBack; }
  clearInterval(btn._dc);
  const final = show.dataset.final || (show.dataset.final = show.innerHTML);
  const folderCol = own ? 'currentColor' : btn.style.color || 'var(--accent-text)', backCol = own ? 'currentColor' : btn.style.getPropertyValue('--back') || 'var(--text)';
  const [from, to] = toBack ? [folderCol, backCol] : [backCol, folderCol];
  const pool = Object.keys(FOLDER_ICONS);
  const { frames: n, every } = own ? FOLD_ICON : DECODE_ICON;
  hide.style.opacity = 0; show.style.opacity = 1;
  const settle = () => { clearInterval(btn._dc); show.innerHTML = final; show.style.color = ''; };
  if (calm()) return settle();
  let i = 0;
  const step = () => {
    if (++i > n) return settle();
    show.innerHTML = icon(pool[(Math.random() * pool.length) | 0], 16);
    show.style.color = `color-mix(in srgb, ${to} ${Math.round(i / (n + 1) * 100)}%, ${from})`;
  };
  step();
  btn._dc = setInterval(step, every);
}

// The list was drawn again while the pointer or the focus is on the button of a goal: it still shows its arrow. After a
// press the new arrow comes with the same animation.
let pressed = '';
function keepFold() {
  const id = pressed; pressed = '';
  document.querySelectorAll('#p-folders .foldbtn').forEach((b) => { if (b.dataset.fold === id ? lastPt || b === document.activeElement : pointerOn(b)) decodeIcon(b, true); });
}

/* ---------- folder list edits (all with Undo) ---------- */
// Put folder `f` (a copy) into `list` under `parent` at position `pos` among its siblings (end if beyond).
function place(list, f, parent, pos = Infinity) {
  const out = list.filter((x) => x.id !== f.id);
  const g = { ...f, parent: parent || '' };
  const sibs = out.filter((x) => (x.parent || '') === g.parent);
  const at = pos < sibs.length ? out.indexOf(sibs[Math.max(0, pos)]) : sibs.length ? out.indexOf(sibs[sibs.length - 1]) + 1 : out.length;
  out.splice(at, 0, g);
  return out;
}
function nestFolder(id, into) {
  const f = folderById(id); if (!f || !canNest(id, into)) return;
  const list = place(state.folders.map((x) => ({ ...x })), f, into);
  changeFolders(list, into ? `Moved folder “${f.name}” into ${folderById(into).name}` : `Moved folder “${f.name}” to the top level`);
}
async function deleteFolder(id) {
  const f = folderById(id); if (!f) return;
  const ids = [id, ...descendants(id)];
  const inside = state.tasks.filter((t) => ids.includes(t.cat) && t.status !== 'deleted');
  const evs = state.events.filter((e) => ids.includes(e.cat) && e.status !== 'deleted');
  const habits = state.goals.filter((g) => g.type === 'habit' && ids.includes(g.cat) && g.state !== 'deleted');
  const target = f.parent || '';
  const where = target ? folderById(target).name : 'Inbox';
  let mode = 'move';
  if (inside.length || evs.length || habits.length || ids.length > 1) {
    const what = [inside.length && plural(inside.filter((t) => !t.parent).length, 'task'), evs.length && plural(evs.length, 'event'), habits.length && plural(habits.length, 'habit'), ids.length > 1 && plural(ids.length - 1, 'folder')].filter(Boolean).join(', ');
    const keep = target ? `Keep contents: they move into ${where}.` : 'Keep contents: tasks move to Inbox, folders to the top level.';
    mode = await ask({
      title: `Delete folder “${f.name}”?`, text: `It holds ${what}.\n${keep}\nDelete everything: all of it goes to Trash.`,
      buttons: [{ label: 'Keep contents', value: 'move', kind: 'primary' }, { label: 'Delete everything', value: 'all', kind: 'danger' }],
    });
    if (!mode) return;
  }
  const now = Date.now();
  let list, tasks, events, goals, msg;
  if (mode === 'move') {
    list = state.folders.filter((x) => x.id !== id).map((x) => (x.parent === id ? { ...x, parent: target } : { ...x }));
    tasks = state.tasks.filter((t) => t.cat === id).map((t) => ({ ...t, cat: target, updated: now }));
    events = state.events.filter((e) => e.cat === id).map((e) => ({ ...e, cat: target, updated: now }));
    goals = habits.filter((g) => g.cat === id).map((g) => ({ ...g, cat: target, updated: now }));
    msg = `Folder “${f.name}” deleted · contents kept in ${where}`;
  } else {
    list = state.folders.filter((x) => !ids.includes(x.id)).map((x) => ({ ...x }));
    const go = new Set(notNeeded(inside, new Set(), taskById, state.links).map((t) => t.id)); // a step that a task of another folder needs stays, in that folder
    tasks = inside.map((t) => { if (go.has(t.id)) return { ...t, status: 'deleted', closedAt: now, updated: now }; const to = neededBy(t, go, taskById, state.links).cat; return { ...t, cat: ids.includes(to) ? target : to, updated: now }; });
    events = evs.map((e) => ({ ...e, status: 'deleted', updated: now }));
    goals = habits.map((g) => ({ ...g, state: 'deleted', updated: now }));
    msg = `Folder “${f.name}” and its contents moved to Trash`;
  }
  closeWindow(dlg());
  if (ids.includes(state.openFolder)) set({ openFolder: target });
  if (ids.includes(state.folderFilter)) set({ folderFilter: '' });
  changeFolders(list, msg, { tasks, events, goals });
}
// v1 folders keep their old colours until switched here (v1 shows the new colours too).
function switchPalette() {
  const list = state.folders.map((f) => ({ ...f }));
  let next = 3;
  const colourOf = {};
  list.filter((f) => !f.parent).forEach((f) => {
    colourOf[f.id] = PRESET[f.id] || (PALETTE.includes(String(f.color).toUpperCase()) ? f.color : PALETTE[next++ % PALETTE.length]);
  });
  const rootOf = (f) => { let r = f; while (r.parent) r = list.find((x) => x.id === r.parent) || { parent: '' }; return r; };
  list.forEach((f) => { f.color = colourOf[rootOf(f).id] || f.color; });
  changeFolders(list, 'Folders now use the new colours');
}

/* ---------- new / edit folder dialog ---------- */
const dlg = () => document.getElementById('folderDlg');
let editing = null; // { id, parent, pos, icon, color, origColor }
function openFolderDialog({ id = '', parent = '' } = {}) {
  if (!foldersReady()) return;
  const f = id ? folderById(id) : null;
  const par = f ? f.parent || '' : parent;
  const sibs = childrenOf(par);
  editing = {
    id, parent: par, pos: f ? sibs.indexOf(f) : sibs.length,
    icon: f ? f.icon : par ? folderById(par).icon : 'folder',
    color: f ? f.color : par ? folderById(par).color : PALETTE[childrenOf('').length % PALETTE.length],
  };
  editing.origColor = editing.color;
  const d = dlg();
  d.querySelector('h2').textContent = f ? 'Edit folder' : par ? `New folder in ${folderById(par).name}` : 'New folder';
  d.querySelector('#fdName').value = f ? f.name : '';
  d.querySelector('[data-fdelete]').hidden = !f;
  paintChoices();
  sayTwin();
  openWindow(d, { typed: () => { const v = d.querySelector('#fdName').value; return v.trim() === (f ? f.name : '') ? '' : v; } });
  // A phone opens its keyboard for a text field, and that hides the icons, the colours and Save. Only a new folder needs it at once.
  const h = d.querySelector('h2');
  if (f && matchMedia('(hover: none)').matches) { h.tabIndex = -1; h.focus(); } else d.querySelector('#fdName').focus();
}
function paintChoices() {
  const d = dlg();
  const options = [['', 'Top level'], ...state.folders.filter((x) => x.id !== editing.id && canNest(editing.id, x.id))
    .map((x) => [x.id, '— '.repeat(depthOf(x.id)) + x.name])];
  d.querySelector('#fdParent').innerHTML = options.map(([v, l]) => `<option value="${esc(v)}"${v === editing.parent ? ' selected' : ''}>${esc(l)}</option>`).join('');
  const sibs = childrenOf(editing.parent).filter((x) => x.id !== editing.id);
  const n = sibs.length + 1;
  editing.pos = Math.max(0, Math.min(editing.pos, n - 1));
  d.querySelector('#fdPos').textContent = `${editing.pos + 1} of ${n}`;
  d.querySelector('[data-fup]').disabled = editing.pos === 0;
  d.querySelector('[data-fdown]').disabled = editing.pos >= n - 1;
  d.querySelector('#fdIcons').innerHTML = Object.entries(FOLDER_ICONS).map(([k, [label]]) =>
    `<button type="button" class="ipick" data-icon-pick="${k}" aria-pressed="${editing.icon === k}" title="${label}" aria-label="${label}" style="color:${editing.icon === k ? esc(editing.color) : 'var(--muted)'}">${icon(k, 20)}</button>`).join('');
  const cols = [...COLORS];
  if (!PALETTE.includes(String(editing.origColor).toUpperCase())) cols.push([editing.origColor, 'current (old) colour']);
  d.querySelector('#fdColors').innerHTML = cols.map(([c, n]) => `<button type="button" class="cpick" data-color-pick="${esc(c)}" aria-pressed="${editing.color === c}" aria-label="${n}" title="${n}" style="background:${esc(c)}"></button>`).join('');
}
// Two folders may have the same name, but usually that is a mistake.
function sayTwin() {
  const v = dlg().querySelector('#fdName').value.trim().toLowerCase(), twin = v && state.folders.find((f) => f.id !== editing.id && f.name.trim().toLowerCase() === v);
  const up = twin && folderById(twin.parent);
  dlg().querySelector('#fdNote').textContent = twin ? `You already have a folder “${twin.name}”${up ? ` in “${up.name}”` : ''}.` : '';
}
async function saveFolder() {
  const d = dlg();
  const name = d.querySelector('#fdName').value.trim().slice(0, 40);
  if (!name) { d.querySelector('#fdName').focus(); d.querySelector('#fdName').setAttribute('aria-invalid', 'true'); return; }
  d.querySelector('#fdName').removeAttribute('aria-invalid');
  const old = editing.id ? folderById(editing.id) : null;
  const f = { ...(old || { id: 'c' + newId() }), name, icon: editing.icon, color: editing.color };
  let list = place(state.folders.map((x) => ({ ...x })), f, editing.parent, editing.pos);
  if (old && old.color !== f.color) { // sub-folders that had the old colour follow
    const sub = new Set(descendants(f.id));
    list = list.map((x) => (sub.has(x.id) && x.color === old.color ? { ...x, color: f.color } : x));
  }
  const saved = await changeFolders(list, old ? `Folder “${name}” saved` : `Folder “${name}” created`);
  if (saved) closeWindow(d); // not saved: Cancel in the backup question, so the name stays
}

/* ---------- import ---------- */
async function importFile(file) {
  if (!state.foldersKnown || state.sync === 'Loading…') { // what is already there decides what is new
    await ask({ title: 'Your data is still loading', text: 'Wait until your tasks are visible, and then import the file again.', buttons: [{ label: 'OK', value: 1, kind: 'primary' }], cancel: null }); return;
  }
  let data;
  try { data = JSON.parse(await file.text()); } catch { data = null; }
  const rep = data && await importData(data, PALETTE);
  if (!rep) { await ask({ title: 'Not a backup file', text: 'Use a .json file made with Export in version 1 or version 2.', buttons: [{ label: 'OK', value: 1, kind: 'primary' }], cancel: null }); return; }
  if (rep.cancelled) { showToast('Nothing was imported'); return; }
  const settings = importSettings(data.settings);
  const lines = [`${plural(rep.inFile, 'task')} in the file: ${rep.added} added, ${rep.skipped} already in your list, ${rep.rejected.length} rejected.`];
  const part = (n, had, one, many) => { if (n || had) lines.push(`${plural(n + had, one, many)} in the file: ${n} added, ${had} already there.`); };
  part(rep.events, rep.hadEvents, 'event', 'events');
  part(rep.folders, rep.hadFolders, 'folder', 'folders');
  part(rep.goals, rep.hadGoals, 'habit or quest detail', 'habits and quest details');
  if (settings) lines.push(`${plural(settings, 'setting')} added.`);
  if (rep.rejected.length) lines.push('Rejected: ' + rep.rejected.slice(0, 6).join('; ') + (rep.rejected.length > 6 ? ` …and ${rep.rejected.length - 6} more` : ''));
  await ask({ title: `Import report · ${file.name}`, text: lines.join('\n'), buttons: [{ label: 'OK', value: 1, kind: 'primary' }], cancel: null });
}

export function initFolders() {
  document.getElementById('p-folders').addEventListener('scroll', moreDone, { capture: true, passive: true }); // the list scrolls, not the panel
  addEventListener('resize', moreDone);
  addEventListener('resize', () => { const h = document.getElementById('notSaved').offsetHeight; if (h) document.getElementById('app').style.setProperty('--notsaved', h + 'px'); });
  document.getElementById('syncBtn').addEventListener('click', () => showToast(`${state.sync}. ${syncHelp(state)}`));
  document.querySelector('#notSaved .btn').addEventListener('click', async () => { await exportBackup(true); showToast('Copy saved as a file. It contains what this window shows.'); });
  window.addEventListener('resize', () => { if (more && !moreBtn()?.getClientRects().length) closeMore(); }); // the phone was turned: no "⋯" here
  applyTheme();
  // On a PC, the open place is still open after a reload. (A phone starts with Day.)
  const phone = phoneWidth();
  if (!phone.matches && !state.openFolder) set({ openFolder: loadPrefs().openFolder || '' });
  subscribe((s) => {
    if (!(s.demo || s.user) || !s.loaded || !s.foldersKnown) return; // the folders have not arrived yet
    const o = s.openFolder;
    if (o && !folderById(o) && o !== 'inbox' && !PLACES.some(([k]) => k === o)) { set({ openFolder: '' }); return; } // deleted meanwhile
    if (!phone.matches && (loadPrefs().openFolder || '') !== o) savePrefs({ openFolder: o });
  });
  setFolderDrop((id, target) => { if (target.kind === 'nest') nestFolder(id, target.into); else if (target.kind === 'trash') deleteFolder(id); });
  const panel = document.getElementById('p-folders');
  // name ⇄ Edit follows where the pointer really is (fast passes used to leave "Edit" behind) (1.0.76)
  const nameHover = (e) => { const n = e.target.closest('.wname'); if (n && e.pointerType !== 'touch') requestAnimationFrame(() => syncName(n)); };
  panel.addEventListener('pointerover', nameHover);
  panel.addEventListener('pointerout', nameHover);
  panel.addEventListener('pointerover', (e) => { const b = e.target.closest('.hereup, .foldbtn'); if (b && !b.contains(e.relatedTarget) && e.pointerType !== 'touch') decodeIcon(b, true); });
  panel.addEventListener('pointerout', (e) => { const b = e.target.closest('.hereup, .foldbtn'); if (b && !b.contains(e.relatedTarget) && e.pointerType !== 'touch') decodeIcon(b, false); });
  panel.addEventListener('focusin', (e) => { const b = e.target.closest('.hereup, .foldbtn'); if (b && b.matches(':focus-visible')) decodeIcon(b, true); });
  panel.addEventListener('focusout', (e) => { const b = e.target.closest('.hereup, .foldbtn'); if (b) decodeIcon(b, false); });
  panel.addEventListener('click', async (e) => {
    const row = e.target.closest('[data-editquest], [data-edithabit]');
    if (row && !e.target.closest('button') && !wasDragging()) { e.stopPropagation(); if (row.dataset.editquest) openQuestEditor(row.dataset.editquest); else openHabitEditor(row.dataset.edithabit); return; }
    const b = e.target.closest('[data-fold], [data-openfolder], [data-newfolder], [data-editfolder], [data-up], [data-sortdate], [data-restore], [data-forever], [data-emptytrash], [data-pref], [data-export], [data-import], [data-palette], [data-replaytour], [data-signout], [data-notify], [data-more]');
    if (!b) return;
    e.stopPropagation();
    if (wasDragging()) return;
    if (b.dataset.fold) { pressed = b.dataset.fold; fold(b.dataset.fold); }
    else if (b.dataset.openfolder != null) {
      // a new folder chosen in the sidebar columns (mouse, touch or keyboard): the shark bites it (not on load, not again)
      if (b.matches('.dcol .dicon') && b.getAttribute('aria-current') !== 'true') biteFolder(b.dataset.openfolder);
      set({ openFolder: b.dataset.openfolder });
    }
    else if (b.hasAttribute('data-more')) openMore();
    else if (b.dataset.newfolder != null) openFolderDialog({ parent: b.dataset.newfolder });
    else if (b.dataset.editfolder) openFolderDialog({ id: b.dataset.editfolder });
    else if (b.hasAttribute('data-up')) goUp();
    else if (b.dataset.editquest) openQuestEditor(b.dataset.editquest);
    else if (b.dataset.edithabit) openHabitEditor(b.dataset.edithabit);
    else if (b.dataset.sortdate) {
      if (b.dataset.sortdate === 'inbox') { savePrefs({ inboxSort: '' }); set({}); }
      else changeFolders(state.folders.map((x) => (x.id === b.dataset.sortdate ? { ...x, sort: '' } : { ...x })), 'Sorted by date again');
    }
    else if (b.dataset.restore) (b.dataset.kind === 'event' ? restoreEvent : b.dataset.kind === 'habit' ? restoreHabit : restore)(b.dataset.restore);
    else if (b.dataset.forever) {
      const isEv = b.dataset.kind === 'event', isHab = b.dataset.kind === 'habit';
      const x = (isEv ? state.events : isHab ? state.goals : state.tasks).find((y) => y.id === b.dataset.forever); if (!x) return;
      const ok = await ask({ title: 'Delete forever?', text: `“${x.title}” will be removed for good${isHab ? ', with all its records' : ''}. This cannot be undone.`, buttons: [{ label: 'Delete forever', value: 1, kind: 'danger' }] });
      if (ok) { (isEv ? purgeEvents : isHab ? purgeGoals : purge)([x.id]); showToast(`“${x.title}” deleted forever`); }
    } else if (b.hasAttribute('data-emptytrash')) {
      const ts = state.tasks.filter((t) => t.status === 'deleted').map((t) => t.id);
      const es = state.events.filter((x) => x.status === 'deleted').map((x) => x.id);
      const hs = deletedHabits().map((g) => g.id);
      const n = ts.length + es.length + hs.length;
      const ok = n && await ask({ title: 'Empty the trash?', text: `${plural(n, 'item')} will be removed for good. This cannot be undone.`, buttons: [{ label: 'Empty trash', value: 1, kind: 'danger' }] });
      if (ok) { if (ts.length) purge(ts); if (es.length) purgeEvents(es); if (hs.length) purgeGoals(hs); showToast(`${plural(n, 'item')} deleted forever`); }
    } else if (b.dataset.pref) setSetting(b.dataset.pref, b.dataset.val);
    else if (b.hasAttribute('data-palette')) switchPalette();
    else if (b.hasAttribute('data-export')) exportBackup();
    else if (b.hasAttribute('data-import')) panel.querySelector('#importFile').click();
    else if (b.hasAttribute('data-notify')) Notification.requestPermission().then(() => set({}));
    else if (b.hasAttribute('data-replaytour')) startTour();
    else if (b.hasAttribute('data-signout') && account.signOut) account.signOut();
  }, true);
  panel.addEventListener('change', (e) => { if (e.target.id === 'importFile') { const f = e.target.files[0]; e.target.value = ''; if (f) importFile(f); } });

  const d = dlg();
  d.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.iconPick) { editing.icon = b.dataset.iconPick; paintChoices(); }
    else if (b.dataset.colorPick) { editing.color = b.dataset.colorPick; paintChoices(); }
    else if (b.hasAttribute('data-fup')) { editing.pos--; paintChoices(); }
    else if (b.hasAttribute('data-fdown')) { editing.pos++; paintChoices(); }
    else if (b.hasAttribute('data-fsave')) saveFolder();
    else if (b.hasAttribute('data-fcancel')) closeWindow(d);
    else if (b.hasAttribute('data-fdelete')) deleteFolder(editing.id);
  });
  d.querySelector('#fdName').addEventListener('input', sayTwin);
  d.querySelector('[data-fup]').innerHTML = icon('left', 16);
  d.querySelector('[data-fdown]').innerHTML = icon('right', 16);
  d.querySelector('#fdParent').addEventListener('change', (e) => { editing.parent = e.target.value; editing.pos = Infinity; paintChoices(); });
  d.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'fdName') { e.preventDefault(); saveFolder(); }
  });
}
// The command bar presets the open folder for new tasks.
export const presetFolder = () => (state.openFolder && folderById(state.openFolder) ? state.openFolder : '');
