// Quest and habit editors.
//   New quest: a short guided dialog with the 3 questions that matter (what · how you'll know it's done · by when),
//   then the side sheet for the rest (steps, done-when, deadline, folder, Focus, reminder).
//   New habit: a dialog (what · how much · how often); the sheet edits it later and fixes past days.
// Both save as you go, like the task and event editors.
import { toggleWithHamster } from './hamster.js?v=1.0.124';
import { state, subscribe } from './state.js?v=1.0.124';
import {
  startEdits, keepEdits, discardEdits, addQuest, updateQuest, setFocus, pauseGoal, addHabit, updateHabit, removeGoal, logHabit, addTask, toggleDone, remove, update, FOCUS_MAX, restore, restoreHabit, deletedElsewhere, askRestore, sayGone,
} from './actions.js?v=1.0.124';
import { formatDay, addDays, stepsOf } from './model.js?v=1.0.124';
import { normGoal, isSubQuest, UNITS, amountOn, weekday, round2 } from './goals-model.js?v=1.0.124';
import { parseQuick } from './parse.js?v=1.0.124';
import { icon } from './icons.js?v=1.0.124';
import { remember, giveBack } from './focus.js?v=1.0.124';
import { showToast } from './toast.js?v=1.0.124';
import { toolBtn, folderChip, paintTools, openMenu, closeMenu, menuOpen, endTyping, typed, afterPress, oneLine, titleLeft } from './edmenu.js?v=1.0.124';
import { defaultBefore } from './reminders.js?v=1.0.124';
import { taskReminder } from './reminders-model.js?v=1.0.124';
import { habitChart, habitStats } from './goals.js?v=1.0.124';
import { openWindow, closeWindow } from './ui.js?v=1.0.124';
import { closeEditor, editorOpen, openEditor } from './editor.js?v=1.0.124';
import { closeEventEditor, eventEditorOpen } from './eventeditor.js?v=1.0.124';

const sheet = document.getElementById('editor');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [7, 'Sun']];
let open = null; // { kind: 'quest' | 'habit', id }
let lastFocus = null, timer = 0, lastSig = '', title = ''; // title: for the message when the item is gone

const task = (id) => state.tasks.find((t) => t.id === id);
const goal = (id) => state.goals.find((g) => g.id === id);
const questGoalOf = (t) => goal(t.id) || normGoal({ id: t.id, type: 'quest', measure: t.kind === 'count' ? 'count' : 'steps' });
// The message after a change in the sheet
const cut = (s) => (s.length > 40 ? s.slice(0, 38) + '…' : s);
const say = (what, x) => `${what} · “${cut(x.title)}”`;
const unitList = `<datalist id="unitList">${UNITS.map((u) => `<option value="${u}">`).join('')}</datalist>`;

/* ---------- side sheet ---------- */
function takeSheet(kind, id) {
  if (editorOpen()) closeEditor();
  if (eventEditorOpen()) closeEventEditor();
  sheet.dispatchEvent(new CustomEvent('sheet-open', { detail: 'goal' }));
  if (!open) lastFocus = remember();
  open = { kind, id };
  title = (kind === 'quest' ? task(id) : goal(id)).title;
  startEdits(id);
  render();
  sheet.hidden = false;
  sheet.querySelector('.edtitle')?.focus();
}
export const openQuestEditor = (id) => { if (task(id)) takeSheet('quest', id); };
export const openHabitEditor = (id) => { if (goal(id)) takeSheet('habit', id); };
export const goalEditorOpen = () => !!open;
export function closeGoalEditor() {
  if (!open) return;
  flushText();
  addStep();
  keepEdits();
  closeMenu();
  open = null;
  sheet.hidden = true;
  sheet.innerHTML = '';
  giveBack(lastFocus);
}

// What the sheet shows, as one string: it is redrawn only when this changes.
function sigOf(x) {
  if (!x) return '';
  const quest = open.kind === 'quest';
  return JSON.stringify([x, quest ? questGoalOf(x) : x, quest ? stepsOf(x.id, state.tasks) : Object.keys(state.logs).filter((k) => k.startsWith(x.id + '_')).map((k) => k + state.logs[k]), state.folders.length,
    state.goals.filter((h) => h.quest === open.id).map((h) => h.id + h.state)]);
}
function render() {
  if (!open) return;
  closeMenu();
  if (open.kind === 'quest') renderQuest(); else renderHabit();
  if (!open) return;
  lastSig = sigOf(open.kind === 'quest' ? task(open.id) : goal(open.id));
  paint();
}
const NONE = { none: 'No folder', noneIcon: 'folder' };
const paint = () => { if (open) paintTools(open.kind === 'quest' ? 'task' : 'habit', open.id); };
function menuFor(name, anchor) {
  const { kind, id } = open, x = kind === 'quest' ? task(id) : goal(id); if (!x) return;
  openMenu(name, anchor, { kind: kind === 'quest' ? 'task' : 'habit', id, cat: x.cat, ...NONE,
    onFolder: (v) => (kind === 'quest' ? update : updateHabit)(id, { cat: v }, folderMsg(x.title, v, 'no folder')) }); // update() moves the steps too
}
function renderQuest() {
  const t = task(open.id);
  if (!t || t.status === 'deleted') { closeGoalEditor(); return; }
  const g = questGoalOf(t);
  const count = g.measure === 'count';
  const steps = stepsOf(t.id, state.tasks).sort((a, b) => (a.status === 'done') - (b.status === 'done') || a.order - b.order);
  const action = state.goals.find((h) => h.type === 'habit' && h.state !== 'deleted' && h.quest === t.id);
  const won = t.status === 'done';
  sheet.innerHTML = `<div class="shead"><span id="edTitleLbl" class="muted">${icon('quest', 16)} ${t.parent && task(t.parent) ? `Part of “${esc(task(t.parent).title)}”` : 'Quest'}</span><span class="muted small">saves automatically</span><span class="grow"></span>
      ${won ? '' : toolBtn('reminder')}<button type="button" class="btn icon" data-discard aria-label="Close without changes" title="Close without changes">${icon('close', 16)}</button></div>
    <div class="sbody">
      <div class="crumbs">${folderChip(t.cat, { ...NONE, fixed: t.parent && task(t.parent) ? 'The parts of a quest are in the folder of the quest' : '' })}</div>
      <label class="fld"><span>1 · What do you want to achieve?</span><textarea id="qTitle" class="edtitle" rows="2" enterkeyhint="done" maxlength="300">${esc(t.title)}</textarea></label>
      <div class="fld"${!count && !won ? ` data-drop="quest" data-quest-id="${esc(t.id)}"` : ''}><span>2 · How will you know it is done?</span>
        <div class="seg" role="radiogroup" aria-label="Measure">
          <button type="button" role="radio" data-measure="steps" aria-checked="${!count}" aria-selected="${!count}" tabindex="${!count ? 0 : -1}">${icon('task', 16)}Steps</button>
          <button type="button" role="radio" data-measure="count" aria-checked="${count}" aria-selected="${count}" tabindex="${count ? 0 : -1}">${icon('plus', 16)}A number</button></div>
        ${count ? `<div class="frow3"><label class="fld"><span>Now</span><input type="number" id="qCount" min="0" value="${t.count}"></label>
            <label class="fld"><span>Target</span><input type="number" id="qGoal" min="1" value="${t.goal || 10}"></label>
            <label class="fld"><span>Unit</span><input type="text" id="qUnit" value="${esc(g.unit)}" placeholder="clients, km, books…" maxlength="30"></label></div>`
          : `<ul class="rows qsteps">${steps.map((s) => `<li class="row${s.status === 'done' ? ' done' : ''}" data-open="${esc(s.id)}" data-drag-id="${esc(s.id)}" data-drop="steprow" data-row-id="${esc(s.id)}" tabindex="0" data-kbclick>
              <button type="button" class="check ${s.status === 'done' ? 'ok' : 'muted'}" data-steptoggle="${esc(s.id)}" aria-label="${s.status === 'done' ? 'Reopen' : 'Complete'} “${esc(s.title)}”">${icon(s.status === 'done' ? 'done' : 'task', 16)}</button>
              <span class="title">${esc(s.title)}</span><span class="meta">${s.due || s.date ? `<span class="m">${formatDay(s.due || s.date, state.today)}</span>` : ''}</span></li>`).join('')}</ul>
            <div class="frow"><input type="text" id="qNewStep" enterkeyhint="done" placeholder="Add a step, e.g. “Outline due fri”" maxlength="300" aria-label="New step"><button type="button" class="btn" id="qAddStep" data-addstep>${icon('plus', 16)}Add</button></div>`}
        <input type="text" id="qDoneWhen" value="${esc(g.doneWhen)}" placeholder="Done when… (optional, e.g. “signed contract with the 20th client”)" maxlength="300" aria-label="Done when"></div>
      <div class="fld"><span>3 · By when?</span><div class="whenrow">
        <div class="wcol whenday"><label for="qDue">Deadline</label><span class="wfields"><input type="date" id="qDue" value="${t.due || ''}">${t.due
          ? `<button type="button" class="clr" data-nodue aria-label="No deadline" title="No deadline">${icon('close', 12)}</button>` : ''}</span></div>
        <div class="wcol whenday"><label for="qStart">Started</label><span class="wfields"><input type="date" id="qStart" value="${g.start || ''}" title="The pace runs from this day to the deadline"></span></div>
      </div>${t.due ? '' : '<span class="muted small">No deadline, so no pace is shown</span>'}</div>
      ${!won && !t.parent ? `<label class="ckopt"><input type="checkbox" id="qFocus" ${g.focus ? 'checked' : ''}> In Focus (${FOCUS_MAX} at most)</label>` : ''}
    </div>
    <div class="sfoot"><button type="button" class="btn danger" data-qdelete>${icon('trash', 16)}Delete</button>
      ${won ? '' : `<button type="button" class="btn" data-qpause>${g.state === 'paused' ? 'Resume' : 'Pause'}</button>`}<span class="grow"></span>
      <button type="button" class="btn${won ? '' : ' primary'}" data-qdone>${won ? 'Reopen' : `${icon('trophy', 16)}Achieved`}</button>
      <button type="button" class="btn" id="edClose" data-close>Close</button></div>`;
}
function renderHabit() {
  const h = goal(open.id);
  if (!h || h.state === 'deleted') { closeGoalEditor(); return; }
  const quests = state.tasks.filter((t) => t.status === 'active' && !t.parent && (t.kind === 'count' || state.goals.some((g) => g.id === t.id && g.type === 'quest')));
  const past = Array.from({ length: 7 }, (_, i) => addDays(state.today, -i));
  sheet.innerHTML = `<div class="shead"><span id="edTitleLbl" class="muted">${icon('habit', 16)} Habit</span><span class="muted small">saves automatically</span><span class="grow"></span>
      ${toolBtn('reminder')}<button type="button" class="btn icon" data-discard aria-label="Close without changes" title="Close without changes">${icon('close', 16)}</button></div>
    <div class="sbody">
      <div class="crumbs">${folderChip(h.cat, NONE)}</div>
      <label class="fld"><span>Habit</span><textarea id="hTitle" class="edtitle" rows="2" enterkeyhint="done" maxlength="300">${esc(h.title)}</textarea></label>
      <div class="hchartbox">${habitChart(h)}${habitStats(h)}</div>
      <div class="frow3"><label class="fld"><span>Amount</span><input type="number" id="hTarget" min="0" step="any" value="${h.target}"></label>
        <label class="fld"><span>Unit</span><input type="text" id="hUnit" list="unitList" value="${esc(h.unit)}" maxlength="30">${unitList}</label>
        <div class="fld"><span>Per</span><div class="seg" role="radiogroup" aria-label="Per"><button type="button" role="radio" data-per="day" aria-checked="${h.per === 'day'}" aria-selected="${h.per === 'day'}" tabindex="${h.per === 'day' ? 0 : -1}">day</button>
          <button type="button" role="radio" data-per="week" aria-checked="${h.per === 'week'}" aria-selected="${h.per === 'week'}" tabindex="${h.per === 'week' ? 0 : -1}">week</button></div></div></div>
      ${h.per === 'day' ? `<div class="fld"><span>On these days</span><div class="hdays">${DAYS.map(([n, l]) => `<button type="button" class="chip" data-hday="${n}" aria-pressed="${h.days.includes(n)}">${l}</button>`).join('')}</div></div>` : ''}
      <label class="fld"><span>For a quest</span><select id="hQuest"><option value="">—</option>${quests.map((t) => `<option value="${esc(t.id)}"${t.id === h.quest ? ' selected' : ''}>${esc(t.title)}</option>`).join('')}</select></label>
      <div class="fld"><span>The last 7 days (${esc(h.unit)})</span><div class="pastlog">${past.map((d) => `<label><span class="${weekday(d) >= 6 ? 'we' : ''}">${formatDay(d, state.today)}</span><input type="number" min="0" step="any" data-past="${d}" value="${amountOn(state.logs, h.id, d) || ''}" placeholder="0"></label>`).join('')}</div></div>
    </div>
    <div class="sfoot"><button type="button" class="btn danger" data-hdelete>${icon('trash', 16)}Delete</button>
      <button type="button" class="btn" data-hpause>${h.state === 'paused' ? 'Resume' : 'Pause'}</button><span class="grow"></span>
      <button type="button" class="btn primary" id="edClose" data-close>Close</button></div>`;
}
function flushText() {
  clearTimeout(timer);
  if (!open) return;
  const v = (id) => { const el = sheet.querySelector('#' + id); return typed(el) ? el.value : undefined; }; // only what was typed
  if (open.kind === 'quest') {
    const t = task(open.id); if (!t) return;
    const g = questGoalOf(t);
    const tp = {}, gp = {};
    if (v('qTitle') != null && oneLine(v('qTitle')) && oneLine(v('qTitle')) !== t.title) tp.title = oneLine(v('qTitle')).slice(0, 300);
    for (const [id, key] of [['qDoneWhen', 'doneWhen'], ['qWhy', 'why'], ['qObstacle', 'obstacle'], ['qPlan', 'plan'], ['qUnit', 'unit']]) if (v(id) != null && v(id) !== g[key]) gp[key] = v(id);
    if (Object.keys(tp).length || Object.keys(gp).length) return updateQuest(open.id, tp, gp);
  } else {
    const h = goal(open.id); if (!h) return;
    const p = {};
    if (v('hTitle') != null && oneLine(v('hTitle')) && oneLine(v('hTitle')) !== h.title) p.title = oneLine(v('hTitle')).slice(0, 300);
    if (v('hUnit') != null && v('hUnit').trim() && v('hUnit').trim() !== h.unit) p.unit = v('hUnit').trim().slice(0, 30);
    if (Object.keys(p).length) return updateHabit(open.id, p);
  }
  return undefined;
}

// What is typed in "Add a step" becomes a step: with Enter, "Add", or when the field or the editor is left.
function addStep() {
  const el = sheet.querySelector('#qNewStep'), text = el ? el.value.trim() : '';
  if (!text || !open || !task(open.id)) return;
  const p = parseQuick(text, { today: state.today, folders: state.folders });
  if (!(p.asTask || p).title) return; // only a date: it stays in the field
  el.value = '';
  addTask(p.asTask || p, { parent: open.id, date: '' });
}

/* ---------- guided "new" dialogs ---------- */
const STEPS_HINT = 'You add the steps next. Progress = steps done.', COUNT_HINT = 'Count up with +1 on the card. Version 1 shows it as a count goal.';
// `text` finds the typed text that is not saved yet (see openWindow).
function dialog(html, text) {
  closeMenu();
  let d = document.getElementById('goalDlg');
  if (!d) {
    d = document.createElement('div');
    d.className = 'modal'; d.id = 'goalDlg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'gdTitle');
    document.getElementById('app').appendChild(d);
  }
  d.innerHTML = `<div class="modalcard">${html}</div>`;
  openWindow(d, { typed: () => text(d) });
  return d;
}
// Folder and reminder of an item that is not saved yet: the same chip, icon and menus as in the editors and in "New event".
// st = { cat, reminder }; pre = start of the ids; draft() → what the reminder menu needs (see reminderChoices).
const dlgHead = (ic, title, pre) => `<div class="shead"><h2 id="gdTitle">${icon(ic, 20)} ${title}</h2><span class="grow"></span>${toolBtn('reminder', pre)}</div><div class="crumbs"></div>`;
function options(d, kind, pre, st, draft) {
  const show = () => {
    const chip = d.querySelector('.crumbs'), had = chip.contains(document.activeElement);
    chip.innerHTML = folderChip(st.cat, { ...NONE, pre });
    if (had) chip.firstElementChild.focus();
    const { reminder } = paintTools(kind, '', '', { host: d, draft: draft() });
    d.querySelector('.optline').textContent = reminder ? 'Reminder: ' + reminder : ''; // a phone shows no tooltip
  };
  const open = (b) => openMenu(b.dataset.menu, b, { kind, id: '', cat: st.cat, repeat: '', ...NONE, host: d.querySelector('.modalcard'), draft: draft(),
    onFolder: (v) => { st.cat = v; show(); },
    onReminder: (v, at) => { st.reminder = v === '' ? null : kind === 'habit' ? { time: at } : v === 'at' ? { before: null, at: at.slice(0, 16) } : { before: +v, at: '' }; show(); } });
  let hadMenu = false; // a click beside the card closes only the open menu
  d.onpointerdown = () => { hadMenu = menuOpen(); };
  show();
  // → true: the click was for a menu
  return { show, click(e) {
    if (e.target === d && hadMenu) { e.stopPropagation(); return true; }
    const b = e.target.closest('[data-menu]'); if (!b) return false;
    open(b); return true;
  } };
}
// The bar fills in what the typed line says: due, goal and unit (a number instead of steps), cat.
export function newQuest(title = '', { due = '', goal = 0, unit = '', cat = state.folderFilter } = {}) {
  const count = goal > 0;
  const d = dialog(`${dlgHead('quest', 'New quest', 'nq')}
    <label class="fld"><span>1 · What do you want to achieve?</span><input type="text" id="nqTitle" value="${esc(title)}" placeholder="e.g. Get 20 clients" maxlength="300" autocomplete="off"></label>
    <div class="fld"><span>2 · How will you know it is done?</span><div class="seg" role="radiogroup" aria-label="Measure">
      <button type="button" role="radio" data-m="steps" aria-checked="${!count}" aria-selected="${!count}" tabindex="${!count ? 0 : -1}">${icon('task', 16)}Steps</button>
      <button type="button" role="radio" data-m="count" aria-checked="${count}" aria-selected="${count}" tabindex="${count ? 0 : -1}">${icon('plus', 16)}A number</button></div>
      <div class="frow" id="nqCount"${count ? '' : ' hidden'}><input type="number" id="nqGoal" min="1" value="${goal || 10}" aria-label="Target" class="num"><input type="text" id="nqUnit" value="${esc(unit)}" placeholder="unit, e.g. clients" maxlength="30" aria-label="Unit"></div>
      <p class="muted small" id="nqHint">${count ? COUNT_HINT : STEPS_HINT}</p></div>
    <label class="fld"><span>3 · By when?</span><input type="date" id="nqDue" value="${due || addDays(state.today, 30)}"><span class="muted small optline"></span></label>
    <div class="modalbtns"><span class="grow"></span><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn primary" data-ok>Create quest</button></div>`, (el) => el.querySelector('#nqTitle').value.trim() || el.querySelector('#nqUnit').value);
  let measure = count ? 'count' : 'steps', saving = false;
  // The default reminder of a deadline shows from the start. "1 day before" needs a deadline.
  const st = { cat, reminder: undefined }, dueNow = () => d.querySelector('#nqDue').value;
  const chosen = () => (st.reminder && st.reminder.at === '' && !dueNow() ? undefined : st.reminder);
  const opt = options(d, 'task', 'nq', st, () => { const item = { id: '', due: dueNow(), date: '' }, r = chosen(); return { item, r: r === undefined ? taskReminder(item, new Map(), defaultBefore()) : r }; });
  d.onchange = (e) => { if (e.target.id === 'nqDue') opt.show(); };
  d.querySelector('#nqTitle').focus();
  const go = async () => {
    if (saving) return;
    const t = d.querySelector('#nqTitle');
    if (!t.value.trim()) { t.setAttribute('aria-invalid', 'true'); t.focus(); return; }
    closeMenu();
    saving = true;
    const id = await addQuest({ title: t.value, measure, goal: +d.querySelector('#nqGoal').value || 10, unit: d.querySelector('#nqUnit').value.trim(),
      due: dueNow(), cat: st.cat, reminder: chosen() });
    saving = false;
    if (!id) return; // Cancel in the backup question: the text stays
    closeWindow(d);
    const { set } = await import('./state.js?v=1.0.124'); set({ openFolder: 'quests' }); openQuestEditor(id);
  };
  d.onclick = (e) => {
    if (opt.click(e)) return;
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-x')) { closeWindow(d); return; }
    if (b.dataset.m) {
      measure = b.dataset.m;
      d.querySelectorAll('[data-m]').forEach((x) => { x.setAttribute('aria-checked', x === b); x.setAttribute('aria-selected', x === b); x.tabIndex = x === b ? 0 : -1; });
      d.querySelector('#nqCount').hidden = measure !== 'count';
      d.querySelector('#nqHint').textContent = measure === 'count' ? COUNT_HINT : STEPS_HINT;
    } else if (b.hasAttribute('data-ok')) go();
  };
  d.onkeydown = (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.target.closest('.edmenu')) { e.preventDefault(); go(); } };
}
export function newHabit(title = '', quest = '', { target = 20, unit = 'minutes', per = 'day', days = null, cat = state.folderFilter } = {}) {
  const d = dialog(`${dlgHead('habit', 'New habit', 'nh')}
    <label class="fld"><span>What will you keep doing?</span><input type="text" id="nhTitle" value="${esc(title)}" placeholder="e.g. Read" maxlength="300" autocomplete="off"></label>
    <div class="fld"><span>How much?</span><div class="frow"><input type="number" id="nhTarget" min="0" step="any" value="${target}" class="num" aria-label="Amount">
      <input type="text" id="nhUnit" list="unitList2" value="${esc(unit)}" maxlength="30" aria-label="Unit"><datalist id="unitList2">${UNITS.map((u) => `<option value="${u}">`).join('')}</datalist>
      <div class="seg" role="radiogroup" aria-label="Per"><button type="button" role="radio" data-per="day" aria-checked="${per === 'day'}" aria-selected="${per === 'day'}" tabindex="${per === 'day' ? 0 : -1}">a day</button><button type="button" role="radio" data-per="week" aria-checked="${per === 'week'}" aria-selected="${per === 'week'}" tabindex="${per === 'week' ? 0 : -1}">a week</button></div></div></div>
    <div class="fld" id="nhDaysF"${per === 'week' ? ' hidden' : ''}><span>On these days</span><div class="hdays">${DAYS.map(([n, l]) => `<button type="button" class="chip" data-d="${n}" aria-pressed="${!days || days.includes(n)}">${l}</button>`).join('')}</div></div>
    <span class="muted small optline"></span>
    <div class="modalbtns"><span class="grow"></span><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn primary" data-ok>Create habit</button></div>`, (el) => el.querySelector('#nhTitle').value);
  let saving = false;
  const st = { cat, reminder: null }, opt = options(d, 'habit', 'nh', st, () => ({ r: st.reminder }));
  d.onchange = null;
  d.querySelector('#nhTitle').focus();
  const go = async () => {
    if (saving) return;
    const t = d.querySelector('#nhTitle');
    if (!t.value.trim()) { t.setAttribute('aria-invalid', 'true'); t.focus(); return; }
    const much = d.querySelector('#nhTarget');
    if (!(round2(+much.value) > 0)) { much.setAttribute('aria-invalid', 'true'); much.focus(); return; }
    const days = [...d.querySelectorAll('[data-d][aria-pressed="true"]')].map((b) => +b.dataset.d);
    closeMenu();
    saving = true;
    const id = await addHabit({ title: t.value, target: +much.value, unit: d.querySelector('#nhUnit').value.trim() || 'times', per, days, cat: st.cat, quest, reminder: st.reminder });
    saving = false;
    if (!id) return;
    closeWindow(d);
    const { set } = await import('./state.js?v=1.0.124'); set({ openFolder: 'habits' });
  };
  d.onclick = (e) => {
    if (opt.click(e)) return;
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-x')) { closeWindow(d); return; }
    if (b.dataset.per) {
      per = b.dataset.per;
      d.querySelectorAll('[data-per]').forEach((x) => { x.setAttribute('aria-checked', x === b); x.setAttribute('aria-selected', x === b); x.tabIndex = x === b ? 0 : -1; });
      d.querySelector('#nhDaysF').hidden = per === 'week';
      if (per === 'week' && d.querySelector('#nhTarget').value === '20') { d.querySelector('#nhTarget').value = 3; d.querySelector('#nhUnit').value = 'times'; }
    } else if (b.dataset.d) {
      const on = b.getAttribute('aria-pressed') !== 'true';
      if (!on && d.querySelectorAll('[data-d][aria-pressed="true"]').length === 1) return; // at least one day
      b.setAttribute('aria-pressed', on);
    } else if (b.hasAttribute('data-ok')) go();
  };
  d.onkeydown = (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.target.closest('.edmenu')) { e.preventDefault(); go(); } };
}

export function initGoalEditor() {
  sheet.addEventListener('sheet-open', (ev) => { if (ev.detail !== 'goal') { clearTimeout(timer); open = null; } });
  sheet.addEventListener('focusout', (e) => { if (open && ['qTitle', 'qDoneWhen', 'qUnit', 'hTitle', 'hUnit'].includes(e.target.id)) { titleLeft(e.target); flushText(); } else if (open && e.target.id === 'qNewStep') addStep(); });
  sheet.addEventListener('input', (ev) => {
    if (!open) return;
    if (['qTitle', 'qDoneWhen', 'qWhy', 'qObstacle', 'qPlan', 'qUnit', 'hTitle', 'hUnit'].includes(ev.target.id)) { clearTimeout(timer); timer = setTimeout(flushText, 500); }
  });
  sheet.addEventListener('change', async (ev) => {
    if (!open) return;
    const id = ev.target.id, val = ev.target.value;
    const saving = endTyping(ev.target, flushText); if (saving) await saving;
    if (!open) return;
    if (open.kind === 'quest') {
      const t = task(open.id); if (!t) return;
      if (id === 'qDue') updateQuest(open.id, { due: val, date: val ? '' : t.date }, {}, val ? say(`Deadline ${formatDay(val, state.today)}`, t) : say('Deadline removed', t));
      else if (id === 'qStart') updateQuest(open.id, {}, { start: val }, say(val ? `Started ${formatDay(val, state.today)}` : 'No start day', t));
      else if (id === 'qGoal') { const n = Math.max(1, Math.round(+val) || 1); updateQuest(open.id, { goal: n }, {}, say(`Target ${n}`, t)); }
      else if (id === 'qCount') { const n = Math.max(0, Math.round(+val) || 0); updateQuest(open.id, { count: n }, {}, say(`Now ${n}`, t)); }
      else if (id === 'qFocus') { await setFocus(t.id, ev.target.checked); ev.target.checked = !!goal(t.id)?.focus; } // Focus can be full
    } else {
      const h = goal(open.id); if (!h) return;
      if (id === 'hTarget') {
        const n = Math.min(100000, round2(+val));
        if (!(n > 0)) { ev.target.value = h.target; showToast('The amount must be more than 0'); return; }
        const old = !h.start || h.start < state.today;
        if (n !== h.target) updateHabit(open.id, { target: n }, say(`Amount ${n}${old ? ` from ${h.per === 'week' ? 'this week' : 'today'} on` : ''}`, h));
        ev.target.value = n;
      }
      else if (id === 'hQuest') updateHabit(open.id, { quest: val }, say(val && task(val) ? `For the quest “${cut(task(val).title)}”` : 'For no quest', h));
      else if (ev.target.dataset.past) { // the field shows what is saved
        const day = ev.target.dataset.past, n = Math.min(100000, round2(+val || 0)), bad = n < 0 || ev.target.validity.badInput;
        if (bad) showToast('An amount cannot be less than 0');
        else logHabit(open.id, n, day);
        ev.target.value = (bad ? amountOn(state.logs, open.id, day) : n) || '';
      }
    }
  });
  sheet.addEventListener('keydown', (ev) => {
    if (!open || ev.key !== 'Enter' || !ev.target.value?.trim()) return; // without text, Enter leaves the field (edmenu.js)
    if (ev.target.id === 'qNewStep') { ev.preventDefault(); addStep(); }
    if (ev.target.id === 'qAction') { ev.preventDefault(); sheet.querySelector('[data-addaction]').click(); }
  });
  sheet.addEventListener('click', async (ev) => {
    if (!open) return;
    const b = ev.target.closest('button');
    if (!b) {
      const row = ev.target.closest('[data-open]');
      if (row) { const id = row.dataset.open; closeGoalEditor(); if (isSubQuest(task(id), new Map(state.goals.map((g) => [g.id, g])))) openQuestEditor(id); else openEditor(id); }
      return;
    }
    const id = open.id;
    const saving = document.activeElement?.id === 'qNewStep' ? undefined : endTyping(b, flushText); // keep a step that is being added
    if (saving) { await saving; await new Promise((r) => { requestAnimationFrame(r); }); if (!open || open.id !== id) return; } // saved text redraws the sheet
    if (b.dataset.menu) menuFor(b.dataset.menu, sheet.querySelector('#' + b.id));
    else if (b.hasAttribute('data-close')) closeGoalEditor();
    else if (b.hasAttribute('data-discard')) discardEdits(() => { addStep(); return flushText(); }, closeGoalEditor);
    else if (open.kind === 'quest') {
      if (b.dataset.measure) updateQuest(id, {}, { measure: b.dataset.measure }, say(b.dataset.measure === 'count' ? 'Measured by a number' : 'Measured in steps', task(id)));
      else if (b.hasAttribute('data-nodue')) updateQuest(id, { due: '' }, {}, say('Deadline removed', task(id)));
      else if (b.dataset.steptoggle) toggleWithHamster(b.dataset.steptoggle);
      else if (b.hasAttribute('data-addstep')) { addStep(); sheet.querySelector('#qNewStep')?.focus(); }
      else if (b.hasAttribute('data-addaction')) {
        const t = task(id), name = sheet.querySelector('#qAction').value.trim();
        if (!name) { sheet.querySelector('#qAction').focus(); return; }
        addHabit({ title: name, target: Math.max(1, Math.min(7, +sheet.querySelector('#qActionN').value || 1)), unit: 'times', per: 'week', cat: t.cat, quest: id });
      } else if (b.dataset.openhabit) openHabitEditor(b.dataset.openhabit);
      else if (b.hasAttribute('data-qpause')) { const g = questGoalOf(task(id)); pauseGoal(id, g.state !== 'paused'); }
      else if (b.hasAttribute('data-qdone')) { if ((await toggleDone(id)) && open && open.id === id) startEdits(id); } // as "Complete" for a task: × does not take it back
      else if (b.hasAttribute('data-qdelete')) { if (await remove(id) && open && open.id === id) closeGoalEditor(); }
    } else {
      const h = goal(id);
      if (b.dataset.per) updateHabit(id, { per: b.dataset.per }, say(`Amount per ${b.dataset.per}`, h));
      else if (b.dataset.hday) {
        const n = +b.dataset.hday;
        const days = h.days.includes(n) ? h.days.filter((x) => x !== n) : [...h.days, n];
        if (days.length) updateHabit(id, { days }, say(`On ${DAYS.filter(([d]) => days.includes(d)).map(([, l]) => l).join(', ')}`, h));
      } else if (b.hasAttribute('data-hpause')) pauseGoal(id, h.state !== 'paused');
      else if (b.hasAttribute('data-hdelete')) { removeGoal(id); closeGoalEditor(); }
    }
  });
  subscribe(function sync() {
    if (!open || afterPress(sync)) return;
    paint();
    const x = open.kind === 'quest' ? task(open.id) : goal(open.id);
    if (!x || deletedElsewhere(x)) {
      const { kind, id } = open, el = sheet.querySelector('#qNewStep'), step = el ? el.value : '', was = title;
      if (el) el.value = ''; // no new step in a deleted quest
      closeGoalEditor();
      if (!x) sayGone(id, was);
      else askRestore(x, kind === 'quest' ? restore : restoreHabit, () => { takeSheet(kind, id); const n = sheet.querySelector('#qNewStep'); if (n) n.value = step; });
      return;
    }
    title = x.title;
    const sig = sigOf(x);
    if (sig === lastSig) return;
    lastSig = sig;
    // Redraw, keeping what is being typed: unsaved text is saved first, and the focused field keeps its text and caret.
    const ae = document.activeElement;
    const focus = ae && sheet.contains(ae) && ae.id ? ae.id : '';
    const typing = focus && (typed(ae) || ae.selectionStart != null) && typeof ae.value === 'string' && ae.type !== 'number' && ae.type !== 'date' ? { v: ae.value, typed: typed(ae), a: ae.selectionStart, b: ae.selectionEnd } : null;
    if (timer) flushText();
    render();
    const n = focus && sheet.querySelector('#' + focus);
    if (n) { n.focus(); if (typing) { if (typing.typed) n.value = typing.v; try { n.setSelectionRange(typing.a, typing.b); } catch {} } }
  });
}
