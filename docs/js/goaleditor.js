// Quest and habit editors.
//   New quest: a short guided dialog with the 3 questions that matter (what · how you'll know it's done · by when),
//   then the side sheet for the rest (steps, done-when, deadline, folder, Focus, reminder).
//   New habit: a dialog (what · how much · how often); the sheet edits it later and fixes past days.
// Both save as you go, like the task and event editors.
import { toggleWithHamster } from './hamster.js?v=1.0.134';
import { state } from './state.js?v=1.0.134';
import {
  startEdits, addQuest, updateQuest, setFocus, pauseGoal, addHabit, updateHabit, removeGoal, logHabit, toggleDone, remove, update, folderMsg, FOCUS_MAX, restore, restoreHabit,
} from './actions.js?v=1.0.134';
import { formatDay, addDays, stepsOf } from './model.js?v=1.0.134';
import { isSubQuest, UNITS, amountOn, weekday, round2, newQuestGoal } from './goals-model.js?v=1.0.134';
import { icon } from './icons.js?v=1.0.134';
import { showToast } from './toast.js?v=1.0.134';
import { addStep, toolBtn, folderChip, paintTools, openMenu, closeMenu, menuOpen } from './edmenu.js?v=1.0.134';
import { makeEditor, onlyTyped, sheetHead, typedIn, typedNew, typedTitle } from './sheet.js?v=1.0.134';
import { defaultBefore } from './reminders.js?v=1.0.134';
import { taskReminder } from './reminders-model.js?v=1.0.134';
import { habitChart, habitStats } from './goals.js?v=1.0.134';
import { openWindow, closeWindow } from './ui.js?v=1.0.134';
import { openEditor } from './editor.js?v=1.0.134';
import { chooseRadio, esc, radios, short } from './helpers.js?v=1.0.134';
import { goalById, goalsById, taskById } from './lookup.js?v=1.0.134';

const sheet = document.getElementById('editor');
const DAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [7, 'Sun']];
let kind = ''; // 'quest' | 'habit': what the sheet shows, or showed last
const itemOf = (id) => (kind === 'quest' ? taskById(id) : goalById(id));

const questGoalOf = (t) => goalById(t.id) || newQuestGoal(t);
// The message after a change in the sheet
const say = (what, x) => `${what} · “${short(x.title)}”`;
const unitList = `<datalist id="unitList">${UNITS.map((u) => `<option value="${u}">`).join('')}</datalist>`;

/* ---------- side sheet ---------- */
export const openQuestEditor = (id) => { if (taskById(id)) { kind = 'quest'; ed.open(id, kind); } };
export const openHabitEditor = (id) => { if (goalById(id)) { kind = 'habit'; ed.open(id, kind); } };
export const goalEditorOpen = () => ed.isOpen();
export const closeGoalEditor = () => ed.close();

function sigOf(x) {
  const quest = kind === 'quest';
  return JSON.stringify([x, quest ? questGoalOf(x) : x, quest ? stepsOf(x.id, state.tasks) : Object.keys(state.logs).filter((k) => k.startsWith(x.id + '_')).map((k) => k + state.logs[k]), state.folders.length,
    state.goals.filter((h) => h.quest === x.id).map((h) => h.id + h.state)]);
}
const NONE = { none: 'No folder', noneIcon: 'folder' };
function menuFor(name, anchor) {
  const id = ed.id(), x = itemOf(id); if (!x) return;
  openMenu(name, anchor, { kind: kind === 'quest' ? 'task' : 'habit', id, cat: x.cat, ...NONE,
    onFolder: (v) => (kind === 'quest' ? update : updateHabit)(id, { cat: v }, folderMsg(x.title, v, 'no folder')) }); // update() moves the steps too
}
function questHtml(t) {
  const g = questGoalOf(t);
  const count = g.measure === 'count';
  const steps = stepsOf(t.id, state.tasks).sort((a, b) => (a.status === 'done') - (b.status === 'done') || a.order - b.order);
  const won = t.status === 'done';
  return `${sheetHead(`${icon('quest', 16)} ${t.parent && taskById(t.parent) ? `Part of “${esc(taskById(t.parent).title)}”` : 'Quest'}`, won ? '' : toolBtn('reminder'))}
    <div class="sbody">
      <div class="crumbs">${folderChip(t.cat, { ...NONE, fixed: t.parent && taskById(t.parent) ? 'The parts of a quest are in the folder of the quest' : '' })}</div>
      <label class="fld"><span>1 · What do you want to achieve?</span><textarea id="qTitle" class="edtitle" rows="2" enterkeyhint="done" maxlength="300">${esc(t.title)}</textarea></label>
      <div class="fld"${!count && !won ? ` data-drop="quest" data-quest-id="${esc(t.id)}"` : ''}><span>2 · How will you know it is done?</span>
        ${radios('Measure', [['data-measure="steps"', !count, `${icon('task', 16)}Steps`], ['data-measure="count"', count, `${icon('plus', 16)}A number`]])}
        ${count ? `<div class="frow3"><label class="fld"><span>Now</span><input type="number" id="qCount" min="0" value="${t.count}"></label>
            <label class="fld"><span>Target</span><input type="number" id="qGoal" min="1" value="${t.goal || 10}"></label>
            <label class="fld"><span>Unit</span><input type="text" id="qUnit" value="${esc(g.unit)}" placeholder="clients, km, books…" maxlength="30"></label></div>`
          : `<ul class="rows qsteps">${steps.map((s) => `<li class="row${s.status === 'done' ? ' done' : ''}" data-open="${esc(s.id)}" data-drag-id="${esc(s.id)}" data-drop="steprow" data-row-id="${esc(s.id)}" tabindex="0" data-kbclick>
              <button type="button" class="check ${s.status === 'done' ? 'ok' : 'muted'}" data-steptoggle="${esc(s.id)}" aria-label="${s.status === 'done' ? 'Reopen' : 'Complete'} “${esc(s.title)}”">${icon(s.status === 'done' ? 'done' : 'task', 16)}</button>
              <span class="title">${esc(s.title)}</span><span class="meta">${s.due || s.date ? `<span class="m">${formatDay(s.due || s.date, state.today)}</span>` : ''}</span></li>`).join('')}</ul>
            <div class="frow"><input type="text" id="qNewStep" enterkeyhint="done" placeholder="Add a step, e.g. “Outline due fri”" maxlength="300" aria-label="New step"><button type="button" class="btn" id="qAddStep" data-addline>${icon('plus', 16)}Add</button></div>`}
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
function habitHtml(h) {
  const quests = state.tasks.filter((t) => t.status === 'active' && !t.parent && (t.kind === 'count' || state.goals.some((g) => g.id === t.id && g.type === 'quest')));
  const past = Array.from({ length: 7 }, (_, i) => addDays(state.today, -i));
  return `${sheetHead(`${icon('habit', 16)} Habit`, toolBtn('reminder'))}
    <div class="sbody">
      <div class="crumbs">${folderChip(h.cat, NONE)}</div>
      <label class="fld"><span>Habit</span><textarea id="hTitle" class="edtitle" rows="2" enterkeyhint="done" maxlength="300">${esc(h.title)}</textarea></label>
      <div class="hchartbox">${habitChart(h)}${habitStats(h)}</div>
      <div class="frow3"><label class="fld"><span>Amount</span><input type="number" id="hTarget" min="0" step="any" value="${h.target}"></label>
        <label class="fld"><span>Unit</span><input type="text" id="hUnit" list="unitList" value="${esc(h.unit)}" maxlength="30">${unitList}</label>
        <div class="fld"><span>Per</span>${radios('Per', ['day', 'week'].map((v) => [`data-per="${v}"`, h.per === v, v]))}</div></div>
      ${h.per === 'day' ? `<div class="fld"><span>On these days</span><div class="hdays">${DAYS.map(([n, l]) => `<button type="button" class="chip" data-hday="${n}" aria-pressed="${h.days.includes(n)}">${l}</button>`).join('')}</div></div>` : ''}
      <label class="fld"><span>For a quest</span><select id="hQuest"><option value="">—</option>${quests.map((t) => `<option value="${esc(t.id)}"${t.id === h.quest ? ' selected' : ''}>${esc(t.title)}</option>`).join('')}</select></label>
      <div class="fld"><span>The last 7 days (${esc(h.unit)})</span><div class="pastlog">${past.map((d) => `<label><span class="${weekday(d) >= 6 ? 'we' : ''}">${formatDay(d, state.today)}</span><input type="number" min="0" step="any" data-past="${d}" value="${amountOn(state.logs, h.id, d) || ''}" placeholder="0"></label>`).join('')}</div></div>
    </div>
    <div class="sfoot"><button type="button" class="btn danger" data-hdelete>${icon('trash', 16)}Delete</button>
      <button type="button" class="btn" data-hpause>${h.state === 'paused' ? 'Resume' : 'Pause'}</button><span class="grow"></span>
      <button type="button" class="btn primary" id="edClose" data-close>Close</button></div>`;
}
// → { task, goal }: the typed text that is not saved yet, or null
function newText() {
  const x = itemOf(ed.id()); if (!x) return null;
  if (kind === 'habit') {
    const unit = typedIn('hUnit')?.trim().slice(0, 30);
    const goal = onlyTyped({ title: typedTitle('hTitle', x.title), unit: unit && unit !== x.unit ? unit : undefined });
    return goal && { goal };
  }
  const g = questGoalOf(x), task = onlyTyped({ title: typedTitle('qTitle', x.title) }), goal = onlyTyped({ doneWhen: typedNew('qDoneWhen', g.doneWhen), unit: typedNew('qUnit', g.unit) });
  return task || goal ? { task: task || {}, goal: goal || {} } : null;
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
    <div class="fld"><span>2 · How will you know it is done?</span>${radios('Measure', [['data-m="steps"', !count, `${icon('task', 16)}Steps`], ['data-m="count"', count, `${icon('plus', 16)}A number`]])}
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
    const { set } = await import('./state.js?v=1.0.134'); set({ openFolder: 'quests' }); openQuestEditor(id);
  };
  d.onclick = (e) => {
    if (opt.click(e)) return;
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-x')) { closeWindow(d); return; }
    if (b.dataset.m) {
      measure = b.dataset.m;
      chooseRadio(b);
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
      ${radios('Per', ['day', 'week'].map((v) => [`data-per="${v}"`, per === v, 'a ' + v]))}</div></div>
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
    const { set } = await import('./state.js?v=1.0.134'); set({ openFolder: 'habits' });
  };
  d.onclick = (e) => {
    if (opt.click(e)) return;
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-x')) { closeWindow(d); return; }
    if (b.dataset.per) {
      per = b.dataset.per;
      chooseRadio(b);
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

/* ---------- what a change or a click in the sheet does ---------- */
async function changeQuest(el, t) {
  const { id, value: val } = el;
  if (id === 'qDue') updateQuest(t.id, { due: val, date: val ? '' : t.date }, {}, val ? say(`Deadline ${formatDay(val, state.today)}`, t) : say('Deadline removed', t));
  else if (id === 'qStart') updateQuest(t.id, {}, { start: val }, say(val ? `Started ${formatDay(val, state.today)}` : 'No start day', t));
  else if (id === 'qGoal') { const n = Math.max(1, Math.round(+val) || 1); updateQuest(t.id, { goal: n }, {}, say(`Target ${n}`, t)); }
  else if (id === 'qCount') { const n = Math.max(0, Math.round(+val) || 0); updateQuest(t.id, { count: n }, {}, say(`Now ${n}`, t)); }
  else if (id === 'qFocus') { await setFocus(t.id, el.checked); el.checked = !!goalById(t.id)?.focus; } // Focus can be full
}
function changeHabit(el, h) {
  const { id, value: val } = el;
  if (id === 'hTarget') {
    const n = Math.min(100000, round2(+val));
    if (!(n > 0)) { el.value = h.target; showToast('The amount must be more than 0'); return; }
    const old = !h.start || h.start < state.today;
    if (n !== h.target) updateHabit(h.id, { target: n }, say(`Amount ${n}${old ? ` from ${h.per === 'week' ? 'this week' : 'today'} on` : ''}`, h));
    el.value = n;
  } else if (id === 'hQuest') updateHabit(h.id, { quest: val }, say(val && taskById(val) ? `For the quest “${short(taskById(val).title)}”` : 'For no quest', h));
  else if (el.dataset.past) { // the field shows what is saved
    const day = el.dataset.past, n = Math.min(100000, round2(+val || 0)), bad = n < 0 || el.validity.badInput;
    if (bad) showToast('An amount cannot be less than 0');
    else logHabit(h.id, n, day);
    el.value = (bad ? amountOn(state.logs, h.id, day) : n) || '';
  }
}
async function clickQuest(b, t) {
  const { id } = t;
  if (b.dataset.measure) updateQuest(id, {}, { measure: b.dataset.measure }, say(b.dataset.measure === 'count' ? 'Measured by a number' : 'Measured in steps', t));
  else if (b.hasAttribute('data-nodue')) updateQuest(id, { due: '' }, {}, say('Deadline removed', t));
  else if (b.dataset.steptoggle) toggleWithHamster(b.dataset.steptoggle);
  else if (b.hasAttribute('data-qpause')) pauseGoal(id, questGoalOf(t).state !== 'paused');
  else if (b.hasAttribute('data-qdone')) { if ((await toggleDone(id)) && ed.id() === id) startEdits(id); } // as "Complete" for a task: × does not take it back
  else if (b.hasAttribute('data-qdelete')) { if (await remove(id) && ed.id() === id) closeGoalEditor(); }
}
function clickHabit(b, h) {
  const { id } = h;
  if (b.dataset.per) updateHabit(id, { per: b.dataset.per }, say(`Amount per ${b.dataset.per}`, h));
  else if (b.dataset.hday) {
    const n = +b.dataset.hday;
    const days = h.days.includes(n) ? h.days.filter((x) => x !== n) : [...h.days, n];
    if (days.length) updateHabit(id, { days }, say(`On ${DAYS.filter(([d]) => days.includes(d)).map(([, l]) => l).join(', ')}`, h));
  } else if (b.hasAttribute('data-hpause')) pauseGoal(id, h.state !== 'paused');
  else if (b.hasAttribute('data-hdelete')) { removeGoal(id); closeGoalEditor(); }
}
const ed = makeEditor({
  name: 'goal', over: ['task', 'event'], whole: true, press: '[data-open]',
  item: itemOf, html: (x) => (kind === 'quest' ? questHtml(x) : habitHtml(x)), sig: sigOf, menu: menuFor,
  restore: (id) => (kind === 'quest' ? restore : restoreHabit)(id), how: () => [kind], opening(what) { kind = what; },
  texts: ['qTitle', 'qDoneWhen', 'qUnit', 'hTitle', 'hUnit'],
  line: 'qNewStep', takeLine: (id) => addStep(id),
  paint: (x) => { paintTools(kind === 'quest' ? 'task' : 'habit', x.id); },
  newText, save: (id, p) => (p.task ? updateQuest(id, p.task, p.goal) : updateHabit(id, p.goal)),
  change: (el) => (kind === 'quest' ? changeQuest : changeHabit)(el, itemOf(ed.id())),
  click(b) {
    const x = itemOf(ed.id()), id = b.dataset.open;
    if (id) { closeGoalEditor(); if (isSubQuest(taskById(id), goalsById())) openQuestEditor(id); else openEditor(id); }
    else (kind === 'quest' ? clickQuest : clickHabit)(b, x);
  },
});
export const goalTyping = ed.leaving;
export const initGoalEditor = () => ed.init();
