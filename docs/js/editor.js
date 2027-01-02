// Task editor (side sheet, mockup D; what all editors share is in sheet.js). × takes the changes back, "Close" keeps them. Steps are full tasks (steps.js).
import { state, set } from './state.js?v=1.0.135';
import { update, updateTime, remove, setDay, repeatMsg, folderMsg, addMain, dropMain, makeStep, placeStep, repeatNeed, needRepeat, restore } from './actions.js?v=1.0.135';
import { formatDay, isMoment, homesFor, nextDayOf } from './model.js?v=1.0.135';
import { leadOf, leadText, waitsFor, comesBack, asksFor } from './needs.js?v=1.0.135';
import { paintFinds, paintSteps, stepsField, takeFound } from './stepfield.js?v=1.0.135';
import { linkRow, linkWaits, placeRow, showLink, showMap, typedLink } from './placelink.js?v=1.0.135';
import { matchItem } from './search.js?v=1.0.135';
import { icon } from './icons.js?v=1.0.135';
import { showToast } from './toast.js?v=1.0.135';
import { isGoal } from './goals-model.js?v=1.0.135';
import { toggleWithHamster } from './hamster.js?v=1.0.135';
import { addStep, toolBtn, folderChip, paintTools, openMenu, clockChange } from './edmenu.js?v=1.0.135';
import { makeEditor, onlyTyped, sheetHead, typedNew, typedTitle } from './sheet.js?v=1.0.135';
import { addMinutes, esc, radios, short } from './helpers.js?v=1.0.135';
import { canWriteNew, detailOf, eventById, folderById, goalsById, mainTasks, neededFor, stepsIn, taskById, tooLateFor } from './lookup.js?v=1.0.135';
import { dayOf, lateFields } from './steps.js?v=1.0.135';
import { mainDay } from './needview.js?v=1.0.135';

const sheet = document.getElementById('editor');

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
  if (name === 'main') { mainMenu(t, anchor); return; }
  if (name === 'addmain') { chooseMain(t, anchor); return; }
  const ev = neededFor(t);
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

/* ---------- what it is a step of ---------- */
// A chip for each main task, and for the event that needs it: the name opens it, the arrow has the rest.
function mainsHtml(t) {
  const ev = neededFor(t), all = mainTasks(t), gm = goalsById();
  const chip = (x, ic, attr) => `<span class="chip mainchip"><button type="button" ${attr}="${esc(x.id)}" title="Open “${esc(x.title)}”">${icon(ic, 16)}<span>${esc(x.title)}</span></button><button type="button" id="edMain${esc(x.id)}" data-menu="main" data-main="${esc(x.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="More for “${esc(x.title)}”: order, change, remove"><span class="caret" aria-hidden="true"></span></button></span>`;
  const more = t.status === 'deleted' || ((ev || all.length) && !canWriteNew()) ? '' : `<button type="button" class="chip" id="edAddMain" data-menu="addmain" aria-haspopup="menu" aria-expanded="false"${ev || all.length ? ' aria-label="Also a step of another task" title="Also a step of another task"' : ''}>${icon('plus', 12)}${ev || all.length ? '' : 'Step of…'}</button>`;
  return `${ev ? `<span class="muted">needed for</span>${chip(ev, ev.type, 'data-gotoevent')}` : ''}${all.length ? `<span class="muted">${ev ? 'and ' : ''}step of</span>${all.map((m) => chip(m, isGoal(m, gm) ? 'quest' : 'task', 'data-goto')).join('')}` : ''}${more}`;
}
const placeOf = (t, main) => { const all = stepsIn(main); return { all, at: all.findIndex((x) => x.id === t.id) }; };
function mainMenu(t, anchor) {
  const main = anchor.dataset.main, { all, at } = placeOf(t, main), title = (taskById(main) || eventById(main)).title;
  openMenu('main', anchor, { title: all.length > 1 ? `Step ${at + 1} of ${all.length}` : 'Step', items: [
    ...(all.length > 1 ? [{ v: 'up', label: 'Move up', ic: icon('up', 16), off: !at }, { v: 'down', label: 'Move down', ic: icon('down', 16), off: at === all.length - 1 }] : []),
    { v: 'change', label: 'Choose another main task…', ic: icon('search', 16) }, { v: 'drop', label: `Remove from “${short(title, 24)}”`, ic: icon('close', 16) }],
    onPick(v) {
      if (v === 'drop') dropMain(t.id, main);
      else if (v === 'change') chooseMain(t, sheet.querySelector('#' + CSS.escape(anchor.id)) || anchor, main);
      else { const { all: now, at: i } = placeOf(t, main), to = now[i + (v === 'up' ? -1 : 1)]; if (to) placeStep(t.id, to.id, v === 'down', { main }); }
    } });
}
// The list to choose from, with a search field: quests, tasks (this folder first), and events that can need the task.
// from: the main task that it leaves; '' = it gets one more
function chooseMain(t, anchor, from = '') {
  const gm = goalsById(), has = new Set(mainTasks(t).map((m) => m.id)), ev = neededFor(t), day = (e) => nextDayOf(e, state.today), part = isGoal(t, gm);
  const homes = homesFor(t.id, state.tasks, state.links).filter((x) => x.status === 'active' && !has.has(x.id)), quest = (x) => isGoal(x, gm);
  homes.sort((a, b) => quest(b) - quest(a) || (b.cat === t.cat) - (a.cat === t.cat) || a.title.localeCompare(b.title));
  const events = part || has.size + !!ev > (from ? 1 : 0) ? [] : state.events.filter((e) => e.status !== 'deleted' && e.id !== t.parent && day(e)).sort((a, b) => day(a).localeCompare(day(b)) || a.title.localeCompare(b.title));
  const under = (x) => { const m = mainTasks(x)[0], f = folderById(x.cat); return m ? `in “${short(m.title, 24)}”` : f ? f.name : ''; };
  openMenu('choosemain', anchor, { title: from || !(has.size || ev) ? 'Step of…' : 'Also a step of…', find: (text, o) => { const hit = matchItem(text, o.label); return hit ? hit.rank + 1 : 0; },
    items: [...homes.map((x) => ({ v: x.id, label: x.title, ic: icon(quest(x) ? 'quest' : 'task', 16), note: under(x) })), ...events.map((e) => ({ v: e.id, label: e.title, ic: icon(e.type, 16), note: formatDay(day(e), state.today) }))],
    onPick(v) { if (from) makeStep(t.id, v, from); else addMain(t.id, v); } });
}

/* ---------- place and link: a chip until there is one ---------- */
let asked = new Set(); // opened with the chip, still empty
const MORE = [['place', 'offline', 'Place'], ['link', 'link', 'Link']];
const showsMore = (id, what) => !!detailOf(id, what) || asked.has(what);
function moreHtml(t) {
  const chips = canWriteNew() ? MORE.filter(([what]) => !showsMore(t.id, what)) : [];
  return `${showsMore(t.id, 'place') ? placeRow('ed', detailOf(t.id, 'place'), 'Where?') : ''}${showsMore(t.id, 'link') ? linkRow('ed', detailOf(t.id, 'link')) : ''}
    ${chips.length ? `<div class="morechips">${chips.map(([what, ic, label]) => `<button type="button" class="chip" id="edMore-${what}" data-more="${what}">${icon(ic, 12)}${label}</button>`).join('')}</div>` : ''}`;
}

function sigOf(t) {
  const mark = (k) => k.id + k.status + k.title + k.date + k.due, tree = (id, depth) => stepsIn(id).map((k) => mark(k) + mainTasks(k).length + (depth ? tree(k.id, depth - 1) : '')).join('|');
  const ev = neededFor(t);
  return [ev ? [asksFor(ev, t), ev.title, ev.date, ev.repeat, waitsFor(ev, t, state.today), leadOf(ev, t, state.today)].join() : '', t.date, t.due, t.repeat, t.cat, t.status, mainTasks(t).map(mark).join('|'), dayOf(tooLateFor(t) || t), JSON.stringify(state.times[t.id] || null), tree(t.id, 2), state.folders.length, !!detailOf(t.id, 'place'), !!detailOf(t.id, 'link')].join('·');
}
function html(t) {
  if (t.date || t.due) wantDue = '';
  const kind = kindOf(t);
  const day = t[kind] || '';
  const other = kind === 'due' ? t.date : t.due;
  const time = state.times[t.id];
  const mains = mainTasks(t), ev = neededFor(t);
  return `${sheetHead('Task', `${t.status === 'active' ? toolBtn('reminder') : ''}${ev && (!ev.repeat || asksFor(ev, t)) ? '' : toolBtn('repeat')}`)}
    <div class="sbody">
      <div class="crumbs">${folderChip(t.cat, { fixed: mains.length ? `Steps live in the folder of their main task${mains.length > 1 ? ', the first one' : ''}` : ev ? 'Requirements live in the folder of their event' : '', ...(ev ? { none: 'No folder', noneIcon: 'folder' } : {}) })}
        ${mainsHtml(t)}</div>
      <textarea id="edTitle" class="edtitle" rows="2" enterkeyhint="done" maxlength="300" aria-label="Title">${esc(t.title)}</textarea>
      ${radios('Kind', [['data-kind="date"', kind === 'date', `${icon('task', 16)}Task`], ['data-kind="due"', kind === 'due', `${icon('deadline', 16)}Deadline`]])}
      <div class="fld"><div class="whenrow">
        <div class="wcol whenday"><label for="edDay">${kind === 'due' ? 'Due' : 'Do on'}</label><span class="wfields"><input type="date" id="edDay" value="${day}"${asksDue(t) ? ' class="need" aria-describedby="edNeed"' : ''}>${day ? `<button type="button" class="clr" data-noday aria-label="No date" title="No date">${icon('close', 12)}</button>` : ''}</span></div>
        <div class="wcol"><label for="edStart">Time</label><span class="wfields"><input type="time" id="edStart" value="${time ? time.start : ''}" aria-label="${kind === 'due' ? 'Due at' : 'Start time'}">${kind === 'due' ? '' : `<span class="muted" aria-hidden="true">–</span><input type="time" id="edEnd" data-from="edStart" value="${time ? addMinutes(time.start, time.minutes) : ''}" aria-label="End time">`}</span></div>
      </div></div>
      ${asksDue(t) ? '<p class="note need" id="edNeed" role="status">Pick a due date to make this a deadline.</p>' : ''}
      ${other ? `<p class="note">${kind === 'due' ? 'Also planned for' : 'Also has a deadline:'} ${formatDay(other, state.today)} · <button type="button" class="linkbtn" data-dropother>Remove</button></p>` : ''}
      ${ev ? eventHtml(t, ev) : ''}${warnHtml(t)}
      ${moreHtml(t)}
      <div class="fld"><span id="stepsLbl">Steps</span>${stepsField('ed', 'aria-labelledby="stepsLbl"')}</div>
      <label class="fld"><span>Notes</span><textarea id="edDesc" rows="4" maxlength="5000">${esc(t.desc)}</textarea></label>
    </div>
    <div class="sfoot"><button type="button" class="btn danger" data-delete>${icon('trash', 16)}Delete</button><span class="grow"></span>
      ${t.status === 'deleted' ? '' : `<button type="button" class="btn" data-done>${t.status === 'done' ? 'Reopen' : ev && asksFor(ev, t) ? `${icon(asksFor(ev, t) === 'time' ? 'time' : 'offline', 16)}Set the ${asksFor(ev, t)}` : `${icon('check', 16)}Complete`}</button>`}
      <button type="button" class="btn primary" id="edClose" data-close>Close</button></div>`;
}
// The step is after its main task. No button for a day that is over: the main task itself is late then.
function warnHtml(t) {
  const m = tooLateFor(t); if (!m) return '';
  const day = dayOf(m), when = formatDay(day, state.today), due = t.due > day;
  return `<div class="warn after" role="note">${icon('after', 16)}<span>This is ${due ? 'due' : 'planned'} after its main task (“${esc(m.title)}”, ${mainDay(m)}).</span>
    ${day < state.today ? '' : `<button type="button" class="chip" data-fixlate="${day}">Set to ${when}</button>`}</div>`;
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
const renderSteps = (t) => paintSteps('ed', t.id, 'data-goto');

async function click(b, e) {
  const id = ed.id(), t = taskById(id), kind = kindOf(t);
  if (b.dataset.usestep) takeFound('ed', id, b.dataset.usestep);
  else if (b.dataset.more) { // an empty field for the place or the link
    asked.add(b.dataset.more);
    ed.flush();
    ed.render();
    sheet.querySelector(b.dataset.more === 'place' ? '#edPlace' : '#edLink').focus();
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
  else if (b.dataset.fixlate) { const day = b.dataset.fixlate; update(id, Object.fromEntries(lateFields(t, day).map((k) => [k, day])), `${t.due > day ? 'Deadline' : 'Planned for'} ${formatDay(day, state.today)} · “${short(t.title)}”`); }
  else if (b.dataset.fixdue) setDay(id, kind, b.dataset.fixdue);
  else if (b.dataset.gotoevent) { const ev = neededFor(t); if (ev) sheet.dispatchEvent(new CustomEvent('open-event', { detail: { id: ev.id, day: waitsFor(ev, t, state.today) || '' } })); }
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
  texts: ['edTitle', 'edDesc', 'edPlace', 'edLink'], shown: (t) => [t.title, t.desc, detailOf(t.id, 'place'), detailOf(t.id, 'link')],
  days: (t) => [t.date, t.due],
  line: 'edNewStep', takeLine: addStep,
  opening() { wantDue = ''; asked = new Set(); set({ editing: ed.id() }); },
  closed() { set({ editing: '' }); },
  start(at) {
    const chip = at === 'folder' && sheet.querySelector('#edFolderChip');
    if (chip) { menuFor('folder', chip); return null; }
    return sheet.querySelector(at === 'time' ? '#edStart' : '#edTitle');
  },
  paint(t, drawn) { paintTools('task', t.id, t.repeat); if (drawn) renderSteps(t); showMap(sheet, 'ed'); showLink(sheet, 'ed'); },
  half: renderSteps,
  input(el) { if (el.id === 'edPlace') showMap(sheet, 'ed'); else if (el.id === 'edLink') showLink(sheet, 'ed'); else if (el.id === 'edNewStep') paintFinds('ed', ed.id()); },
  waits: () => linkWaits('edLink', detailOf(ed.id(), 'link')),
  newText(typing) { // → { task, more }: the fields of the task, and its place and link
    const t = taskById(ed.id()); if (!t) return null;
    const task = onlyTyped({ title: typedTitle('edTitle', t.title), desc: typedNew('edDesc', t.desc)?.slice(0, 5000) });
    const more = onlyTyped({ place: typedNew('edPlace', detailOf(t.id, 'place')), link: typedLink('edLink', detailOf(t.id, 'link'), typing) });
    return task || more ? { task: task || {}, more: more || {} } : null;
  },
  save: (id, { task, more }) => update(id, task, null, more),
  change(el) {
    const id = ed.id(), t = taskById(id);
    if (el.id === 'edDay') setDay(id, kindOf(t), el.value || '');
    else if (el.id === 'edStart') setClock('start', el.value);
    else if (el.id === 'edEnd') setClock('end', el.value);
  },
});
export const taskTyping = ed.leaving;
export const initEditor = () => ed.init();
