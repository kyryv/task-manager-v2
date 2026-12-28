// Task editor (side sheet, mockup D). Saves as you go; × takes the changes back, "Close" keeps them. Steps are full tasks linked by `parent` (v1 format).
import { state, set, subscribe } from './state.js?v=1.0.126';
import { startEdits, keepEdits, discardEdits, update, updateTime, remove, addTask, setDay, addMinutes, repeatMsg, folderMsg, makeStep, placeStep, moveToFolder, repeatNeed, needRepeat, restore, deletedElsewhere, askRestore, sayGone } from './actions.js?v=1.0.126';
import { parseQuick } from './parse.js?v=1.0.126';
import { formatDay, formatHeading, stepsOf, isMoment, homesFor, nextDayOf } from './model.js?v=1.0.126';
import { leadOf, leadText, waitsFor, comesBack, asksFor } from './needs.js?v=1.0.126';
import { stepRows } from './needview.js?v=1.0.126';
import { icon } from './icons.js?v=1.0.126';
import { showToast } from './toast.js?v=1.0.126';
import { halfTyped } from './timepick.js?v=1.0.126';
import { isQuest, isSubQuest } from './goals-model.js?v=1.0.126';
import { toggleWithHamster } from './hamster.js?v=1.0.126';
import { remember, giveBack } from './focus.js?v=1.0.126';
import { toolBtn, folderChip, paintTools, openMenu, closeMenu, endTyping, clockChange, typed, follow, afterPress, oneLine, titleLeft } from './edmenu.js?v=1.0.126';

const sheet = document.getElementById('editor');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const find = (id) => state.tasks.find((t) => t.id === id);
const eventOf = (t) => (t.parent && !find(t.parent) ? state.events.find((e) => e.id === t.parent && e.status !== 'deleted') : null); // the task is a requirement of this event
let openId = '', lastFocus = null, timer = 0, alive = null; // alive: the open task as it was before somebody deleted it

// at: 'folder' = with the list of folders open, 'time' = with the start time selected
export function openEditor(id, at = '') {
  if (!find(id)) return;
  sheet.dispatchEvent(new CustomEvent('sheet-open', { detail: 'task' })); // the event editor lets go of the sheet
  lastFocus = remember();
  openId = id;
  alive = find(id).status === 'deleted' ? null : find(id);
  startEdits(id);
  wantDue = '';
  set({ editing: id });
  render();
  sheet.hidden = false;
  const chip = at === 'folder' && sheet.querySelector('#edFolderChip');
  if (chip) menuFor('folder', chip); else sheet.querySelector(at === 'time' ? '#edStart' : '#edTitle').focus();
}
export function closeEditor() {
  if (!openId) return;
  flushText();
  addStep();
  keepEdits();
  closeMenu();
  openId = '';
  set({ editing: '' });
  sheet.hidden = true;
  sheet.innerHTML = '';
  giveBack(lastFocus);
}
export const editorOpen = () => !!openId;

// "Deadline" chosen for a task that has no date yet: the sheet shows a deadline and asks for the date.
// Nothing is saved until a date is given, so closing the sheet leaves it a task.
let wantDue = '';
const asksDue = (t) => wantDue === t.id && !t.date && !t.due;
const kindOf = (t) => ((t.due && !t.date) || asksDue(t) ? 'due' : 'date');
function menuFor(name, anchor) {
  const id = openId, t = find(id); if (!t) return;
  const ev = eventOf(t);
  openMenu(name, anchor, { kind: 'task', id, cat: t.cat, repeat: t.repeat, repeats: ev && ev.repeat ? [['', 'Only once'], [needRepeat(ev, t), 'For every date of the event']] : null, onFolder: (v) => update(id, { cat: v }, folderMsg(t.title, v)),
    onRepeat: (v) => { const x = find(id); if (ev) { repeatNeed(id, !!v); return; } update(id, { repeat: v, ...(v && !x.date && !x.due ? { [kindOf(x)]: state.today } : {}) }, repeatMsg(x.title, v)); } });
}
const paint = (t) => paintTools('task', t.id, t.repeat);

/* ---------- start and end time ---------- */
// which = 'start' keeps the length; 'end' changes it. Clearing either one removes the time. A deadline has one time.
function setClock(which, v) {
  const id = openId, t = find(id); if (!t) return;
  const cur = state.times[id];
  if (!v) { if (cur) updateTime(id, null); return; }
  const day = !t.date && !t.due ? { [kindOf(t)]: state.today } : null; // a time needs a day
  const next = isMoment({ ...t, ...day }) ? { start: v, minutes: (cur && cur.minutes) || 60 } : clockChange(which, v, cur);
  if (next.error) { showToast(next.error); const at = document.activeElement?.id; render(); if (at) sheet.querySelector('#' + at)?.focus(); return; }
  updateTime(id, next, day);
}

/* ---------- part of a quest or task, and the order of steps (the same as dragging, for the keyboard) ---------- */
const siblings = (t) => stepsOf(t.parent, state.tasks).sort((a, b) => a.order - b.order);
function partHtml(t, parent) {
  const gm = new Map(state.goals.map((g) => [g.id, g])), cut = (s) => (s.length > 60 ? s.slice(0, 58) + '…' : s);
  const homes = homesFor(t.id, state.tasks).sort((a, b) => a.title.localeCompare(b.title));
  const quests = homes.filter((x) => isQuest(x, gm) || isSubQuest(x, gm)), tasks = homes.filter((x) => !quests.includes(x));
  const group = (label, list) => (list.length ? `<optgroup label="${label}">${list.map((x) => `<option value="${esc(x.id)}"${x.id === t.parent ? ' selected' : ''}>${esc(cut(x.title))}</option>`).join('')}</optgroup>` : '');
  const mine = eventOf(t), day = (e) => nextDayOf(e, state.today) || (e === mine ? e.date : '');
  const events = quests.some((x) => x.id === t.parent) ? [] : state.events.filter((e) => e.status !== 'deleted' && day(e)).sort((a, b) => day(a).localeCompare(day(b)) || a.title.localeCompare(b.title));
  const all = parent || mine ? siblings(t) : [], at = all.findIndex((x) => x.id === t.id);
  const move = (id, label, off) => `<button type="button" class="btn" id="${id}" aria-disabled="${off}">${label}</button>`;
  return `<div class="fld"><span id="partLbl">Part of</span><div class="partrow"><select id="edPart" aria-labelledby="partLbl"><option value="">Nothing – a task of its own</option>${group('Quests', quests)}${group('Tasks', tasks)}${group('Events (needed before)', events.map((e) => ({ id: e.id, title: `${cut(e.title)} · ${formatDay(day(e), state.today)}` })))}</select>
    ${all.length > 1 ? `<span class="moves" role="group" aria-label="Order: ${at + 1} of ${all.length}">${move('edUp', 'Move up', at === 0)}${move('edDown', 'Move down', at === all.length - 1)}</span>` : ''}</div></div>`;
}

// What the sheet shows, as one string: it is redrawn only when this changes.
let lastSig = '';
function sigOf(t) {
  const kids = stepsOf(t.id, state.tasks).map((k) => k.id + k.status + k.title + k.date + k.due).join('|');
  const order = t.parent ? siblings(t).findIndex((x) => x.id === t.id) + '/' + siblings(t).length : '';
  const ev = eventOf(t);
  return [ev ? [asksFor(ev, t), ev.title, ev.date, ev.repeat, waitsFor(ev, t, state.today), leadOf(ev, t, state.today)].join() : '', t.date, t.due, t.repeat, t.cat, t.status, t.parent, order, JSON.stringify(state.times[t.id] || null), kids, state.folders.length].join('·');
}
function render() {
  const t = find(openId);
  if (!t) { closeEditor(); return; }
  closeMenu();
  if (t.date || t.due) wantDue = '';
  const kind = kindOf(t);
  const day = t[kind] || '';
  const other = kind === 'due' ? t.date : t.due;
  const time = state.times[t.id];
  const parent = t.parent ? find(t.parent) : null, ev = eventOf(t);
  sheet.innerHTML = `<div class="shead"><span id="edTitleLbl" class="muted">Task</span><span class="muted small">saves automatically</span><span class="grow"></span>
      ${t.status === 'active' ? toolBtn('reminder') : ''}${ev && (!ev.repeat || asksFor(ev, t)) ? '' : toolBtn('repeat')}<button type="button" class="btn icon" data-discard aria-label="Close without changes" title="Close without changes">${icon('close', 16)}</button></div>
    <div class="sbody">
      <div class="crumbs">${folderChip(t.cat, { fixed: parent ? 'Steps live in their main task’s folder' : ev ? 'Requirements live in the folder of their event' : '', ...(ev ? { none: 'No folder', noneIcon: 'folder' } : {}) })}
        ${parent ? `<span class="muted">step of</span><button type="button" class="chip" data-goto="${esc(parent.id)}">${icon('task', 16)}${esc(parent.title)}</button>` : ''}${ev ? `<span class="muted">needed for</span><button type="button" class="chip" data-gotoevent="${esc(ev.id)}">${icon(ev.type, 16)}${esc(ev.title)}</button>` : ''}</div>
      <textarea id="edTitle" class="edtitle" rows="2" enterkeyhint="done" maxlength="300" aria-label="Title">${esc(t.title)}</textarea>
      <div class="seg" role="radiogroup" aria-label="Kind">
        <button type="button" role="radio" data-kind="date" aria-checked="${kind === 'date'}" aria-selected="${kind === 'date'}" tabindex="${kind === 'date' ? 0 : -1}">${icon('task', 16)}Task</button>
        <button type="button" role="radio" data-kind="due" aria-checked="${kind === 'due'}" aria-selected="${kind === 'due'}" tabindex="${kind === 'due' ? 0 : -1}">${icon('deadline', 16)}Deadline</button>
      </div>
      <div class="fld"><div class="whenrow">
        <div class="wcol whenday"><label for="edDay">${kind === 'due' ? 'Due' : 'Do on'}</label><span class="wfields"><input type="date" id="edDay" value="${day}"${asksDue(t) ? ' class="need" aria-describedby="edNeed"' : ''}>${day ? `<button type="button" class="clr" data-noday aria-label="No date" title="No date">${icon('close', 12)}</button>` : ''}</span></div>
        <div class="wcol"><label for="edStart">Time</label><span class="wfields"><input type="time" id="edStart" value="${time ? time.start : ''}" aria-label="${kind === 'due' ? 'Due at' : 'Start time'}">${kind === 'due' ? '' : `<span class="muted" aria-hidden="true">–</span><input type="time" id="edEnd" data-from="edStart" value="${time ? addMinutes(time.start, time.minutes) : ''}" aria-label="End time">`}</span></div>
      </div></div>
      ${asksDue(t) ? '<p class="note need" id="edNeed" role="status">Pick a due date to make this a deadline.</p>' : ''}
      ${other ? `<p class="note">${kind === 'due' ? 'Also planned for' : 'Also has a deadline:'} ${formatDay(other, state.today)} · <button type="button" class="linkbtn" data-dropother>Remove</button></p>` : ''}
      ${ev ? eventHtml(t, ev) : warnHtml(t, parent)}
      <div class="fld"><span id="stepsLbl">Steps</span><div id="edSteps"></div>
        <div class="frow addstep"><input type="text" id="edNewStep" enterkeyhint="done" placeholder="Add a step, e.g. “Buy paint due fri”" aria-labelledby="stepsLbl" autocomplete="off"><button type="button" class="btn" id="edAddStep" data-addstep>Add</button></div></div>
      ${partHtml(t, parent)}
      <label class="fld"><span>Notes</span><textarea id="edDesc" rows="4" maxlength="5000">${esc(t.desc)}</textarea></label>
    </div>
    <div class="sfoot"><button type="button" class="btn danger" data-delete>${icon('trash', 16)}Delete</button><span class="grow"></span>
      ${t.status === 'deleted' ? '' : `<button type="button" class="btn" data-done>${t.status === 'done' ? 'Reopen' : ev && asksFor(ev, t) ? `${icon(asksFor(ev, t) === 'time' ? 'time' : 'offline', 16)}Set the ${asksFor(ev, t)}` : `${icon('check', 16)}Complete`}</button>`}
      <button type="button" class="btn primary" id="edClose" data-close>Close</button></div>`;
  lastSig = sigOf(t);
  paint(t);
  renderSteps();
}
function warnHtml(t, parent) {
  if (!parent || !parent.due || !t.due || t.due <= parent.due) return '';
  return `<div class="warn" role="note">${icon('help', 16)}<span>This is due after its main task (“${esc(parent.title)}”, due ${formatDay(parent.due, state.today)}).</span>
    <button type="button" class="chip" data-fixdue="${parent.due}">Set to ${formatDay(parent.due, state.today)}</button></div>`;
}
// A requirement: how its day belongs to the event.
function eventHtml(t, ev) {
  const day = waitsFor(ev, t, state.today), own = t.due || t.date, lead = leadOf(ev, t, state.today), when = formatDay(day || ev.date, state.today);
  if (t.status !== 'active' || !day) return '';
  if (own > day) return `<div class="warn" role="note">${icon('help', 16)}<span>This is after the event (“${esc(ev.title)}”, ${when}).</span>
    <button type="button" class="chip" data-fixdue="${day}">Set to ${when}</button></div>`;
  const ask = asksFor(ev, t), done = ask ? ` This is done when the event has a ${ask}.` : '';
  return `<p class="note">${lead === null ? `The event is on ${when}.` : `${leadText(lead).replace(/^./, (c) => c.toUpperCase())}: the event is on ${when}. ${comesBack(ev, t) ? 'It comes back for each date.' : 'This date moves with the event.'}`}${done}</p>`;
}
function renderSteps() {
  const box = sheet.querySelector('#edSteps');
  if (!box) return;
  box.innerHTML = stepRows(openId);
}

function flushText() {
  clearTimeout(timer);
  const t = find(openId); if (!t) return;
  const title = sheet.querySelector('#edTitle'), desc = sheet.querySelector('#edDesc');
  const patch = {};
  if (typed(title) && oneLine(title.value) && oneLine(title.value) !== t.title) patch.title = oneLine(title.value).slice(0, 300);
  if (typed(desc) && desc.value !== t.desc) patch.desc = desc.value.slice(0, 5000);
  return Object.keys(patch).length ? update(openId, patch) : undefined;
}

// What is typed in "Add a step" becomes a step: with Enter, "Add", or when the field or the editor is left.
function addStep() {
  const el = sheet.querySelector('#edNewStep'), text = el ? el.value.trim() : '';
  if (!text || !find(openId)) return;
  const p = parseQuick(text, { today: state.today, folders: state.folders });
  if (!(p.asTask || p).title) return; // only a date: it stays in the field
  el.value = '';
  addTask(p.asTask || p, { parent: openId, date: '' });
}
export function initEditor() {
  // A press on × keeps the focus in its field (all editors): leaving the field would save it, or ask about a series.
  sheet.addEventListener('mousedown', (e) => { if (e.target.closest('[data-discard]')) e.preventDefault(); });
  // The keyboard of a phone can have "Next" instead of Enter: a step is also added when its field is left.
  sheet.addEventListener('focusout', (e) => { if (openId && ['edTitle', 'edDesc'].includes(e.target.id)) { titleLeft(e.target); flushText(); } else if (openId && e.target.id === 'edNewStep') addStep(); });
  sheet.addEventListener('input', (e) => {
    if (e.target.id === 'edTitle' || e.target.id === 'edDesc') { clearTimeout(timer); timer = setTimeout(flushText, 500); }
  });
  sheet.addEventListener('keydown', (e) => {
    if (e.target.id === 'edNewStep' && e.key === 'Enter' && e.target.value.trim()) { e.preventDefault(); addStep(); } // without text, Enter leaves the field (edmenu.js)
  });
  sheet.addEventListener('change', async (e) => {
    if (!openId) return; // the event or goal editor has the sheet
    const saving = endTyping(e.target, flushText); if (saving) await saving;
    const t = find(openId); if (!t) return;
    const kind = kindOf(t);
    if (e.target.id === 'edPart') { if (e.target.value) makeStep(openId, e.target.value); else if (t.parent) moveToFolder(openId, t.cat); }
    else if (e.target.id === 'edDay') setDay(openId, kind, e.target.value || '');
    else if (e.target.id === 'edStart') setClock('start', e.target.value);
    else if (e.target.id === 'edEnd') setClock('end', e.target.value);
  });
  sheet.addEventListener('click', async (e) => {
    const b = e.target.closest('button, [data-goto]'); if (!b) return;
    if (!openId) return;
    const saving = endTyping(b, flushText); if (saving) await saving;
    const t = find(openId); if (!t) return;
    const kind = kindOf(t);
    if (b.id === 'edUp' || b.id === 'edDown') {
      const all = siblings(t), to = all[all.findIndex((x) => x.id === t.id) + (b.id === 'edUp' ? -1 : 1)];
      if (to) placeStep(openId, to.id, b.id === 'edDown');
    } else if (b.dataset.menu) menuFor(b.dataset.menu, b);
    else if (b.hasAttribute('data-close')) closeEditor();
    else if (b.hasAttribute('data-discard')) discardEdits(() => { addStep(); return flushText(); }, closeEditor);
    else if (b.dataset.kind && b.dataset.kind !== kind) {
      if (!t.date && !t.due) { // no date yet: switch, and ask for one
        wantDue = b.dataset.kind === 'due' ? openId : '';
        flushText();
        render();
        const f = sheet.querySelector(wantDue ? '#edDay' : '[data-kind="date"]');
        f.focus();
        if (wantDue) try { f.showPicker(); } catch {}
        return;
      }
      const day = t[kind];
      update(openId, kind === 'date' ? { due: day || t.due, date: '' } : { date: day || t.date, due: '' }, `“${t.title.length > 40 ? t.title.slice(0, 38) + '…' : t.title}” is now a ${kind === 'date' ? 'deadline' : 'task'}`);
    } else if (b.hasAttribute('data-noday')) setDay(openId, kind, '');
    else if (b.hasAttribute('data-dropother')) update(openId, kind === 'due' ? { date: '' } : { due: '' }, kind === 'due' ? 'Date removed' : 'Deadline removed');
    else if (b.dataset.fixdue) setDay(openId, kind, b.dataset.fixdue);
    else if (b.dataset.gotoevent) { const ev = eventOf(t); if (ev) sheet.dispatchEvent(new CustomEvent('open-event', { detail: { id: ev.id, day: waitsFor(ev, t, state.today) || '' } })); }
    else if (b.hasAttribute('data-addstep')) { addStep(); sheet.querySelector('#edNewStep')?.focus(); }
    else if (b.dataset.stepdone) toggleWithHamster(b.dataset.stepdone);
    else if (b.dataset.goto && !e.target.closest('[data-stepdone]')) { flushText(); openEditor(b.dataset.goto); }
    else if (b.hasAttribute('data-delete')) { const id = openId; if (await remove(id) && openId === id) closeEditor(); }
    else if (b.hasAttribute('data-done')) { // a completed task closes the sheet, unless the user cancelled the question about its steps
      const id = openId, wasDone = t.status === 'done';
      if ((await toggleWithHamster(id)) && !wasDone && openId === id) closeEditor();
    }
  });
  // Keep the sheet in step with changes from elsewhere (other device, v1, Undo) without disturbing typing.
  subscribe(function sync() {
    if (!openId || afterPress(sync)) return;
    const t = find(openId);
    if (!t) { const id = openId; closeEditor(); if (alive) sayGone(id, alive.title); return; }
    if (alive && deletedElsewhere(t)) {
      const el = sheet.querySelector('#edNewStep'), step = el ? el.value : '';
      if (el) el.value = ''; // no new step in a deleted task
      closeEditor();
      askRestore(t, restore, () => { openEditor(t.id); const n = sheet.querySelector('#edNewStep'); if (n) n.value = step; });
      return;
    }
    alive = t.status === 'deleted' ? null : t;
    paint(t);
    follow(sheet.querySelector('#edTitle'), t.title);
    follow(sheet.querySelector('#edDesc'), t.desc);
    const sig = sigOf(t);
    if (sig === lastSig) return;
    lastSig = sig;
    const focus = document.activeElement && sheet.contains(document.activeElement) ? document.activeElement.id : '';
    if (focus === 'edTitle' || focus === 'edDesc' || focus === 'edNewStep') { renderSteps(); return; }
    const half = halfTyped();
    render();
    const f = focus && sheet.querySelector('#' + focus);
    if (f) { f.focus(); half(f); }
  });
}
// For the heading of the sheet when opened from search etc.
export const editorLabel = (t) => `${t.title} · ${t.date ? formatHeading(t.date) : t.due ? 'due ' + formatHeading(t.due) : 'no date'}`;
