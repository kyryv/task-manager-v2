// Task editor (side sheet, mockup D). Saves as you go; × takes the changes back, "Close" keeps them. Steps are full tasks linked by `parent` (v1 format).
import { state, set } from './state.js?v=1.0.134';
import { update, updateTime, remove, setDay, repeatMsg, folderMsg, makeStep, placeStep, moveToFolder, repeatNeed, needRepeat, restore } from './actions.js?v=1.0.134';
import { formatDay, stepsOf, isMoment, homesFor, nextDayOf } from './model.js?v=1.0.134';
import { leadOf, leadText, waitsFor, comesBack, asksFor } from './needs.js?v=1.0.134';
import { stepRows } from './needview.js?v=1.0.134';
import { icon } from './icons.js?v=1.0.134';
import { showToast } from './toast.js?v=1.0.134';
import { isQuest, isSubQuest } from './goals-model.js?v=1.0.134';
import { toggleWithHamster } from './hamster.js?v=1.0.134';
import { addStep, toolBtn, folderChip, paintTools, openMenu, clockChange } from './edmenu.js?v=1.0.134';
import { makeEditor, onlyTyped, sheetHead, typedNew, typedTitle } from './sheet.js?v=1.0.134';
import { addMinutes, esc, radios, short } from './helpers.js?v=1.0.134';
import { goalsById, taskById } from './lookup.js?v=1.0.134';

const sheet = document.getElementById('editor');
const eventOf = (t) => (t.parent && !taskById(t.parent) ? state.events.find((e) => e.id === t.parent && e.status !== 'deleted') : null); // the task is a requirement of this event

// at: 'folder' = with the list of folders open, 'time' = with the start time selected
export const openEditor = (id, at = '') => ed.open(id, at);
export const closeEditor = () => ed.close();
export const editorOpen = () => ed.isOpen();

// "Deadline" chosen for a task that has no date yet: the sheet shows a deadline and asks for the date.
// Nothing is saved until a date is given, so closing the sheet leaves it a task.
let wantDue = '';
const asksDue = (t) => wantDue === t.id && !t.date && !t.due;
const kindOf = (t) => ((t.due && !t.date) || asksDue(t) ? 'due' : 'date');
function menuFor(name, anchor) {
  const id = ed.id(), t = taskById(id); if (!t) return;
  const ev = eventOf(t);
  openMenu(name, anchor, { kind: 'task', id, cat: t.cat, repeat: t.repeat, repeats: ev && ev.repeat ? [['', 'Only once'], [needRepeat(ev, t), 'For every date of the event']] : null, onFolder: (v) => update(id, { cat: v }, folderMsg(t.title, v)),
    onRepeat: (v) => { const x = taskById(id); if (ev) { repeatNeed(id, !!v); return; } update(id, { repeat: v, ...(v && !x.date && !x.due ? { [kindOf(x)]: state.today } : {}) }, repeatMsg(x.title, v)); } });
}

/* ---------- start and end time ---------- */
// which = 'start' keeps the length; 'end' changes it. Clearing either one removes the time. A deadline has one time.
function setClock(which, v) {
  const id = ed.id(), t = taskById(id); if (!t) return;
  const cur = state.times[id];
  if (!v) { if (cur) updateTime(id, null); return; }
  const day = !t.date && !t.due ? { [kindOf(t)]: state.today } : null; // a time needs a day
  const next = isMoment({ ...t, ...day }) ? { start: v, minutes: (cur && cur.minutes) || 60 } : clockChange(which, v, cur);
  if (next.error) { showToast(next.error); ed.redraw(); return; }
  updateTime(id, next, day);
}

/* ---------- part of a quest or task, and the order of steps (the same as dragging, for the keyboard) ---------- */
const siblings = (t) => stepsOf(t.parent, state.tasks).sort((a, b) => a.order - b.order);
function partHtml(t, parent) {
  const gm = goalsById();
  const homes = homesFor(t.id, state.tasks).sort((a, b) => a.title.localeCompare(b.title));
  const quests = homes.filter((x) => isQuest(x, gm) || isSubQuest(x, gm)), tasks = homes.filter((x) => !quests.includes(x));
  const group = (label, list) => (list.length ? `<optgroup label="${label}">${list.map((x) => `<option value="${esc(x.id)}"${x.id === t.parent ? ' selected' : ''}>${esc(short(x.title, 60))}</option>`).join('')}</optgroup>` : '');
  const mine = eventOf(t), day = (e) => nextDayOf(e, state.today) || (e === mine ? e.date : '');
  const events = quests.some((x) => x.id === t.parent) ? [] : state.events.filter((e) => e.status !== 'deleted' && day(e)).sort((a, b) => day(a).localeCompare(day(b)) || a.title.localeCompare(b.title));
  const all = parent || mine ? siblings(t) : [], at = all.findIndex((x) => x.id === t.id);
  const move = (id, label, off) => `<button type="button" class="btn" id="${id}" aria-disabled="${off}">${label}</button>`;
  return `<div class="fld"><span id="partLbl">Part of</span><div class="partrow"><select id="edPart" aria-labelledby="partLbl"><option value="">Nothing – a task of its own</option>${group('Quests', quests)}${group('Tasks', tasks)}${group('Events (needed before)', events.map((e) => ({ id: e.id, title: `${short(e.title, 60)} · ${formatDay(day(e), state.today)}` })))}</select>
    ${all.length > 1 ? `<span class="moves" role="group" aria-label="Order: ${at + 1} of ${all.length}">${move('edUp', 'Move up', at === 0)}${move('edDown', 'Move down', at === all.length - 1)}</span>` : ''}</div></div>`;
}

function sigOf(t) {
  const kids = stepsOf(t.id, state.tasks).map((k) => k.id + k.status + k.title + k.date + k.due).join('|');
  const order = t.parent ? siblings(t).findIndex((x) => x.id === t.id) + '/' + siblings(t).length : '';
  const ev = eventOf(t);
  return [ev ? [asksFor(ev, t), ev.title, ev.date, ev.repeat, waitsFor(ev, t, state.today), leadOf(ev, t, state.today)].join() : '', t.date, t.due, t.repeat, t.cat, t.status, t.parent, order, JSON.stringify(state.times[t.id] || null), kids, state.folders.length].join('·');
}
function html(t) {
  if (t.date || t.due) wantDue = '';
  const kind = kindOf(t);
  const day = t[kind] || '';
  const other = kind === 'due' ? t.date : t.due;
  const time = state.times[t.id];
  const parent = t.parent ? taskById(t.parent) : null, ev = eventOf(t);
  return `${sheetHead('Task', `${t.status === 'active' ? toolBtn('reminder') : ''}${ev && (!ev.repeat || asksFor(ev, t)) ? '' : toolBtn('repeat')}`)}
    <div class="sbody">
      <div class="crumbs">${folderChip(t.cat, { fixed: parent ? 'Steps live in their main task’s folder' : ev ? 'Requirements live in the folder of their event' : '', ...(ev ? { none: 'No folder', noneIcon: 'folder' } : {}) })}
        ${parent ? `<span class="muted">step of</span><button type="button" class="chip" data-goto="${esc(parent.id)}">${icon('task', 16)}${esc(parent.title)}</button>` : ''}${ev ? `<span class="muted">needed for</span><button type="button" class="chip" data-gotoevent="${esc(ev.id)}">${icon(ev.type, 16)}${esc(ev.title)}</button>` : ''}</div>
      <textarea id="edTitle" class="edtitle" rows="2" enterkeyhint="done" maxlength="300" aria-label="Title">${esc(t.title)}</textarea>
      ${radios('Kind', [['data-kind="date"', kind === 'date', `${icon('task', 16)}Task`], ['data-kind="due"', kind === 'due', `${icon('deadline', 16)}Deadline`]])}
      <div class="fld"><div class="whenrow">
        <div class="wcol whenday"><label for="edDay">${kind === 'due' ? 'Due' : 'Do on'}</label><span class="wfields"><input type="date" id="edDay" value="${day}"${asksDue(t) ? ' class="need" aria-describedby="edNeed"' : ''}>${day ? `<button type="button" class="clr" data-noday aria-label="No date" title="No date">${icon('close', 12)}</button>` : ''}</span></div>
        <div class="wcol"><label for="edStart">Time</label><span class="wfields"><input type="time" id="edStart" value="${time ? time.start : ''}" aria-label="${kind === 'due' ? 'Due at' : 'Start time'}">${kind === 'due' ? '' : `<span class="muted" aria-hidden="true">–</span><input type="time" id="edEnd" data-from="edStart" value="${time ? addMinutes(time.start, time.minutes) : ''}" aria-label="End time">`}</span></div>
      </div></div>
      ${asksDue(t) ? '<p class="note need" id="edNeed" role="status">Pick a due date to make this a deadline.</p>' : ''}
      ${other ? `<p class="note">${kind === 'due' ? 'Also planned for' : 'Also has a deadline:'} ${formatDay(other, state.today)} · <button type="button" class="linkbtn" data-dropother>Remove</button></p>` : ''}
      ${ev ? eventHtml(t, ev) : warnHtml(t, parent)}
      <div class="fld"><span id="stepsLbl">Steps</span><div id="edSteps"></div>
        <div class="frow addstep"><input type="text" id="edNewStep" enterkeyhint="done" placeholder="Add a step, e.g. “Buy paint due fri”" aria-labelledby="stepsLbl" autocomplete="off"><button type="button" class="btn" id="edAddStep" data-addline>Add</button></div></div>
      ${partHtml(t, parent)}
      <label class="fld"><span>Notes</span><textarea id="edDesc" rows="4" maxlength="5000">${esc(t.desc)}</textarea></label>
    </div>
    <div class="sfoot"><button type="button" class="btn danger" data-delete>${icon('trash', 16)}Delete</button><span class="grow"></span>
      ${t.status === 'deleted' ? '' : `<button type="button" class="btn" data-done>${t.status === 'done' ? 'Reopen' : ev && asksFor(ev, t) ? `${icon(asksFor(ev, t) === 'time' ? 'time' : 'offline', 16)}Set the ${asksFor(ev, t)}` : `${icon('check', 16)}Complete`}</button>`}
      <button type="button" class="btn primary" id="edClose" data-close>Close</button></div>`;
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
const renderSteps = (t) => { const box = sheet.querySelector('#edSteps'); if (box) box.innerHTML = stepRows(t.id); };

async function click(b, e) {
  const id = ed.id(), t = taskById(id), kind = kindOf(t);
  if (b.id === 'edUp' || b.id === 'edDown') {
    const all = siblings(t), to = all[all.findIndex((x) => x.id === t.id) + (b.id === 'edUp' ? -1 : 1)];
    if (to) placeStep(id, to.id, b.id === 'edDown');
  } else if (b.dataset.kind && b.dataset.kind !== kind) {
    if (!t.date && !t.due) { // no date yet: switch, and ask for one
      wantDue = b.dataset.kind === 'due' ? id : '';
      ed.flush();
      ed.render();
      const f = sheet.querySelector(wantDue ? '#edDay' : '[data-kind="date"]');
      f.focus();
      if (wantDue) try { f.showPicker(); } catch {}
      return;
    }
    const day = t[kind];
    update(id, kind === 'date' ? { due: day || t.due, date: '' } : { date: day || t.date, due: '' }, `“${short(t.title)}” is now a ${kind === 'date' ? 'deadline' : 'task'}`);
  } else if (b.hasAttribute('data-noday')) setDay(id, kind, '');
  else if (b.hasAttribute('data-dropother')) update(id, kind === 'due' ? { date: '' } : { due: '' }, kind === 'due' ? 'Date removed' : 'Deadline removed');
  else if (b.dataset.fixdue) setDay(id, kind, b.dataset.fixdue);
  else if (b.dataset.gotoevent) { const ev = eventOf(t); if (ev) sheet.dispatchEvent(new CustomEvent('open-event', { detail: { id: ev.id, day: waitsFor(ev, t, state.today) || '' } })); }
  else if (b.dataset.stepdone) toggleWithHamster(b.dataset.stepdone);
  else if (b.dataset.goto && !e.target.closest('[data-stepdone]')) { ed.flush(); openEditor(b.dataset.goto); }
  else if (b.hasAttribute('data-delete')) { if (await remove(id) && ed.id() === id) closeEditor(); }
  else if (b.hasAttribute('data-done')) { // a completed task closes the sheet, unless the user cancelled the question about its steps
    const wasDone = t.status === 'done';
    if ((await toggleWithHamster(id)) && !wasDone && ed.id() === id) closeEditor();
  }
}
const ed = makeEditor({
  name: 'task', over: [], trash: true, press: '[data-goto]',
  item: taskById, html, sig: sigOf, restore, click, menu: menuFor,
  texts: ['edTitle', 'edDesc'], shown: (t) => [t.title, t.desc],
  line: 'edNewStep', takeLine: addStep,
  opening() { wantDue = ''; set({ editing: ed.id() }); },
  closed() { set({ editing: '' }); },
  start(at) {
    const chip = at === 'folder' && sheet.querySelector('#edFolderChip');
    if (chip) { menuFor('folder', chip); return null; }
    return sheet.querySelector(at === 'time' ? '#edStart' : '#edTitle');
  },
  paint(t, drawn) { paintTools('task', t.id, t.repeat); if (drawn) renderSteps(t); },
  half: renderSteps,
  newText() { const t = taskById(ed.id()); return t ? onlyTyped({ title: typedTitle('edTitle', t.title), desc: typedNew('edDesc', t.desc)?.slice(0, 5000) }) : null; },
  save: (id, patch) => update(id, patch),
  change(el) {
    const id = ed.id(), t = taskById(id);
    if (el.id === 'edPart') { if (el.value) makeStep(id, el.value); else if (t.parent) moveToFolder(id, t.cat); }
    else if (el.id === 'edDay') setDay(id, kindOf(t), el.value || '');
    else if (el.id === 'edStart') setClock('start', el.value);
    else if (el.id === 'edEnd') setClock('end', el.value);
  },
});
export const taskTyping = ed.leaving;
export const initEditor = () => ed.init();
