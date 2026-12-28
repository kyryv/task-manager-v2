// Event editor (uses the same side sheet as the task editor). Saves as you go.
// Online events can hold a link ("Join"), offline events a place (with a button that opens it in Google Maps). Birthdays are all-day, yearly and have no folder.
import { state, subscribe } from './state.js?v=1.0.123';
import { startEdits, keepEdits, discardEdits, updateEvent, changeEvent, removeEvent, separateDates, addMinutes, addEvent, folderMsg, restoreEvent, deletedElsewhere, askRestore, sayGone, addNeed, tickNeed, removeNeed, renameNeeds } from './actions.js?v=1.0.123';
import { webLink, mapLink, isSeries, occursOn, seriesText, endOf, movedTime, timeSpan, timesTo, nextDayOf, needsOf, needText, NEED_MAX, NEEDS_MAX } from './model.js?v=1.0.123';
import { shownDay, hasOtherDates } from './series.js?v=1.0.123';
import { putTime, notATime, halfTyped } from './timepick.js?v=1.0.123';
import { icon } from './icons.js?v=1.0.123';
import { showToast } from './toast.js?v=1.0.123';
import { remember, giveBack } from './focus.js?v=1.0.123';
import { toolBtn, folderChip, paintTools, openMenu, closeMenu, menuOpen, endTyping, clockChange, typed, follow, afterPress, oneLine, titleLeft } from './edmenu.js?v=1.0.123';
import { openWindow, closeWindow } from './ui.js?v=1.0.123';
import { closeEditor, editorOpen } from './editor.js?v=1.0.123';

const sheet = document.getElementById('editor');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const find = (id) => state.events.find((e) => e.id === id);
const TYPES = [['online', 'online', 'Online'], ['offline', 'offline', 'Offline'], ['birthday', 'birthday', 'Birthday']];
// openDay = the date of a repeating event that the editor shows. cameFrom = the event and the date before the last
// change: after Undo the editor goes back there.
let openId = '', openDay = '', cameFrom = null, lastFocus = null, timer = 0, title = ''; // title: for the message when the event is gone

/* ---------- date and time: the same row and the same rules in the editor (ids ev…) and in "New event" (ids ne…) ---------- */
// An empty time means all day.
const whenRow = (pre, { date, start, end, endNext }, bday) => `<div class="whenrow">
        <div class="wcol whenday"><label for="${pre}Date">${bday ? 'Date (every year)' : 'Date'}</label><span class="wfields"><input type="date" id="${pre}Date" value="${date}"></span></div>
        ${bday ? '' : `<div class="wcol"><label for="${pre}Start">Time</label><span class="wfields"><input type="time" id="${pre}Start" value="${start}" aria-label="Start time"><span class="muted" aria-hidden="true">–</span><input type="time" id="${pre}End" data-from="${pre}Start" value="${endOf({ end, endNext })}" aria-label="End time"><button type="button" class="clr" data-allday aria-label="All day" title="All day"${start ? '' : ' hidden'}>${icon('close', 12)}</button></span></div>`}
      </div><span class="muted small" data-alldaynote${bday || start ? ' hidden' : ''}>All day</span><span class="muted small" data-nextday${!bday && endNext ? '' : ' hidden'}>Ends on the next day</span>`;
// The place, and beside it a link to Google Maps that follows the text while you type. Nothing goes to Google before a click.
const placeRow = (pre, place, hint) => `<label class="fld"><span>Place</span><span class="frow addstep"><input type="text" id="${pre}Place" value="${esc(place)}" placeholder="${hint}" autocomplete="off" aria-label="Place">
        <a class="btn icon" id="${pre}Map" target="_blank" rel="noopener noreferrer" title="Open in Google Maps" hidden>${icon('map', 16)}</a></span></label>`;
function showMap(host, pre) {
  const a = host.querySelector(`#${pre}Map`); if (!a) return;
  const place = host.querySelector(`#${pre}Place`).value, to = mapLink(place);
  a.hidden = !to;
  if (to) { a.href = to; a.setAttribute('aria-label', `Open “${place.trim()}” in Google Maps`); } else a.removeAttribute('href');
}
// A new start keeps the length, a new end changes it, an empty field makes it all day.
// An end that is not after the start is on the next day (up to 12 hours).
// → { start, end, endNext, note } (note: the time is not exactly what was typed) or { error }
const LAST_START = '23:45';
function whenChange(which, v, ev) {
  const { start } = ev;
  if (!v) return { start: '', end: '', endNext: '' };
  if (which === 'start') {
    const from = v > LAST_START ? LAST_START : v;
    return { ...movedTime(ev, from), note: from !== v ? `An event can start at ${from} at the latest` : '' };
  }
  if (start) {
    const next = timesTo(start, v);
    if (!next) return { error: `The end must be after ${start}. On the next day, 12 hours are the limit` };
    if (next.endNext) return next;
  }
  const next = clockChange(which, v, start ? { start, minutes: 60 } : null); // at least 15 minutes
  return next.error ? { error: next.error } : { start: next.start, end: addMinutes(next.start, next.minutes), endNext: '' };
}

/* ---------- requirements ---------- */
const NEED_HINT = 'e.g. Register, or Bring a gift';
const addNeedRow = (pre) => `<div class="frow addstep"><input type="text" id="${pre}NewNeed" enterkeyhint="done" maxlength="${NEED_MAX}" placeholder="${NEED_HINT}" aria-labelledby="${pre}NeedsLbl" autocomplete="off"><button type="button" class="btn" data-addneed>Add</button></div>`;
// The date that the ticks are for. `dayOf` is not enough: for a birthday that is its first date.
const needDay = (e) => (e.type !== 'birthday' ? dayOf(e) : openDay && occursOn(e, openDay) ? openDay : nextDayOf(e, state.today) || e.date);
const needSig = (e) => needDay(e) + needsOf(e, needDay(e)).map((n) => n.key + n.done).join() + !!e.repeat;
let lastNeeds = '';
// Only the list is drawn again, so "Add" keeps its field. A text that is being typed in the list stays.
function renderNeeds(e) {
  const box = sheet.querySelector('#evNeeds'); if (!box) return;
  const list = needsOf(e, needDay(e)), done = list.filter((n) => n.done).length, a = document.activeElement, had = box.contains(a);
  const was = had && { id: a.id, text: typed(a) ? a.value : null, at: a.selectionStart, end: a.selectionEnd };
  lastNeeds = needSig(e);
  box.innerHTML = list.length ? `<div class="prog"><span>${done} / ${list.length} ready</span><span class="bar"><i style="width:${(done / list.length) * 100}%"></i></span></div>
    <ul class="rows">${list.map((n) => `<li class="row need${n.done ? ' done' : ''}"><button type="button" class="check ${n.done ? 'ok' : 'muted'}" id="tick-${n.key}" data-tick="${n.key}" aria-pressed="${n.done}" aria-label="Ready: “${esc(n.text)}”">${icon(n.done ? 'done' : 'task', 16)}</button>
      <input type="text" id="text-${n.key}" data-need="${n.key}" enterkeyhint="done" maxlength="${NEED_MAX}" value="${esc(n.text)}" aria-label="Requirement" autocomplete="off"><button type="button" class="clr" id="del-${n.key}" data-delneed="${n.key}" aria-label="Remove “${esc(n.text)}”" title="Remove">${icon('close', 12)}</button></li>`).join('')}</ul>
    ${e.repeat ? `<span class="muted small">${e.type === 'birthday' ? 'The ticks start again every year.' : 'The list is the same for all dates. Each date has its own ticks.'}</span>` : ''}` : '';
  sheet.querySelector('#evAddNeed').hidden = list.length >= NEEDS_MAX;
  if (!had) return;
  const f = (was.id && sheet.querySelector('#' + was.id)) || sheet.querySelector('#evNewNeed');
  if (f.id === was.id && was.text !== null) f.value = was.text;
  f.focus({ preventScroll: true });
  if (f.id === was.id && was.at != null) try { f.setSelectionRange(was.at, was.end); } catch {}
}
// What is typed in the last field becomes a requirement: with Enter, "Add", or when the field or the editor is left.
function addTypedNeed() {
  const el = sheet.querySelector('#evNewNeed'), e = find(openId);
  if (!e || !el || !needText(el.value)) return undefined;
  const text = el.value; el.value = '';
  return addNeed(openId, needDay(e), text);
}
const typedNeeds = () => Object.fromEntries([...sheet.querySelectorAll('[data-need]')].filter(typed).map((el) => [el.dataset.need, el.value]));

export function openEventEditor(id, day = '') {
  if (!find(id)) return;
  if (editorOpen()) closeEditor();
  sheet.dispatchEvent(new CustomEvent('sheet-open', { detail: 'event' })); // the goal editor lets go of the sheet
  lastFocus = remember();
  openId = id; openDay = day; cameFrom = null; title = find(id).title;
  startEdits(id);
  render();
  sheet.hidden = false;
  sheet.querySelector('#evTitle').focus();
}
export function closeEventEditor() {
  if (!openId) return;
  flushText();
  addTypedNeed();
  keepEdits();
  closeMenu();
  openId = '';
  sheet.hidden = true;
  sheet.innerHTML = '';
  giveBack(lastFocus);
}
export const eventEditorOpen = () => !!openId;

// What the sheet shows, as one string: it is redrawn only when this changes.
let lastSig = '';
function dayOf(e) {
  if (cameFrom && cameFrom.id === e.id && !occursOn(e, openDay)) openDay = cameFrom.day;
  return shownDay(e, openDay, state.today);
}
const sigOf = (e) => [e.id, dayOf(e), e.type, e.date, e.start, e.end, e.endNext, e.repeat, e.skip, e.until, e.cat, state.folders.length].join('·');
function render() {
  const e = find(openId);
  if (!e) { closeEventEditor(); return; }
  const bday = e.type === 'birthday';
  closeMenu();
  sheet.innerHTML = `<div class="shead"><span id="edTitleLbl" class="muted">Event</span><span class="muted small">saves automatically</span><span class="grow"></span>
      ${toolBtn('reminder')}${bday ? '' : toolBtn('repeat')}<button type="button" class="btn icon" data-discard aria-label="Close without changes" title="Close without changes">${icon('close', 16)}</button></div>
    <div class="sbody">
      ${bday ? '' : `<div class="crumbs">${folderChip(e.cat, NONE)}</div>`}
      <textarea id="evTitle" class="edtitle" rows="2" enterkeyhint="done" maxlength="300" aria-label="Title">${esc(e.title)}</textarea>
      <div class="seg" role="radiogroup" aria-label="Kind of event">${TYPES.map(([v, ic, l]) =>
        `<button type="button" role="radio" data-type="${v}" aria-checked="${e.type === v}" aria-selected="${e.type === v}" tabindex="${e.type === v ? 0 : -1}">${icon(ic, 16)}${l}</button>`).join('')}</div>
      <div class="fld">${whenRow('ev', { ...e, date: dayOf(e) }, bday)}
        ${isSeries(e) ? `<span class="muted small" id="evSeries">${esc(seriesText(e, state.today))}${hasOtherDates(e, dayOf(e)) ? ' The title, notes, folder and reminder are the same for all its dates.' : ''}</span>
          ${hasOtherDates(e, dayOf(e)) ? '<span class="frow"><button type="button" class="chip" data-separate>Edit only some dates…</button></span>' : ''}` : ''}</div>
      ${e.type === 'online' ? `<label class="fld"><span>Link</span><span class="frow"><input type="text" id="evLink" value="${esc(e.link)}" placeholder="https://…" autocomplete="off">
        ${e.link ? `<a class="btn primary" href="${esc(e.link)}" target="_blank" rel="noopener noreferrer">Join</a>` : ''}</span></label>` : ''}
      ${e.type === 'offline' ? placeRow('ev', e.place, 'Where?') : ''}
      <div class="fld"><span id="evNeedsLbl">Requirements</span><div id="evNeeds"></div><div id="evAddNeed">${addNeedRow('ev')}</div></div>
      <label class="fld"><span>Notes</span><textarea id="evDesc" rows="4" maxlength="5000">${esc(e.desc)}</textarea></label>
    </div>
    <div class="sfoot"><button type="button" class="btn danger" data-delete>${icon('trash', 16)}Delete</button><span class="grow"></span>
      <button type="button" class="btn primary" id="edClose" data-close>Close</button></div>`;
  showMap(sheet, 'ev');
  lastSig = sigOf(e);
  paint(e);
  renderNeeds(e);
}
const NONE = { none: 'No folder', noneIcon: 'folder' };
const paint = (e) => paintTools('event', e.id, e.type === 'birthday' ? '' : e.repeat);
function menuFor(name, anchor) {
  const id = openId, e = find(id); if (!e) return;
  openMenu(name, anchor, { kind: 'event', id, cat: e.cat, repeat: e.repeat, ...NONE, onFolder: (v) => updateEvent(id, { cat: v }, folderMsg(e.title, v, 'no folder')), onRepeat: (v) => change({ repeat: v }, 'edTool-repeat') });
}
// Date, time, kind and repeat. A repeating event asks first; after Cancel the fields show the saved values again.
async function change(patch, field = '') { return follows(changeEvent(openId, dayOf(find(openId)), patch), field); }
// The editor goes with the date that was changed: to the new event, or to its new day.
async function follows(doing, field) {
  const id = openId, day = dayOf(find(id));
  const at = await doing;
  if (openId !== id) return;
  if (at) { cameFrom = { id, day }; openId = at.id; openDay = at.day; }
  const e = find(openId);
  if (!at || (e && sigOf(e) !== lastSig)) { if (!afterPress(() => { if (openId) redraw(field); })) redraw(field); }
  else if (field && document.activeElement === document.body) sheet.querySelector('#' + field)?.focus();
}
function redraw(field = '') {
  const at = sheet.contains(document.activeElement) ? document.activeElement.id : field;
  render();
  if (at) sheet.querySelector('#' + at)?.focus();
}
function setClock(which, v) {
  const { error, note, ...times } = whenChange(which, v, find(openId));
  if (error || note) showToast(error || note);
  if (error) redraw(); else change(times, which === 'start' ? 'evStart' : 'evEnd');
}
// `typing`: a pause while the field is still in use. A link without https:// is completed when the field is left.
function flushText(typing = false) {
  clearTimeout(timer);
  const e = find(openId); if (!e) return;
  const patch = {};
  const v = (id) => { const el = sheet.querySelector('#' + id); return typed(el) ? el.value : undefined; }; // only what was typed
  if (v('evTitle') != null && oneLine(v('evTitle')) && oneLine(v('evTitle')) !== e.title) patch.title = oneLine(v('evTitle')).slice(0, 300);
  if (v('evDesc') != null && v('evDesc') !== e.desc) patch.desc = v('evDesc');
  if (v('evPlace') != null && v('evPlace') !== e.place) patch.place = v('evPlace');
  if (v('evLink') != null && v('evLink').trim() !== e.link) {
    const text = v('evLink').trim(), link = webLink(text);
    if (link === null) { if (!typing) showToast(`Not saved: “${text.slice(0, 40)}” is not a web link`); }
    else if (link !== e.link && !(typing && link !== text)) patch.link = link;
  }
  const needs = renameNeeds(openId, needDay(e), typedNeeds());
  const rest = Object.keys(patch).length ? updateEvent(openId, patch) : undefined;
  return needs && rest ? Promise.all([needs, rest]) : needs || rest;
}

export function initEventEditor() {
  sheet.addEventListener('sheet-open', (ev) => { if (ev.detail === 'task') { clearTimeout(timer); openId = ''; } });
  sheet.addEventListener('focusout', (e) => { if (openId && ['evTitle', 'evDesc', 'evPlace', 'evLink'].includes(e.target.id)) { titleLeft(e.target); flushText(); }
    else if (openId && e.target.id === 'evNewNeed') addTypedNeed();
    else if (openId && e.target.dataset.need) { if (!needText(e.target.value)) e.target.value = e.target.defaultValue; flushText(); } }); // an empty one gets its text back
  sheet.addEventListener('keydown', (e) => { if (openId && e.target.id === 'evNewNeed' && e.key === 'Enter' && !e.isComposing && needText(e.target.value)) { e.preventDefault(); addTypedNeed(); } }); // without text, Enter leaves the field (edmenu.js)
  sheet.addEventListener('input', (ev) => {
    if (!openId) return;
    if (ev.target.id === 'evPlace') showMap(sheet, 'ev');
    if (['evTitle', 'evDesc', 'evPlace', 'evLink'].includes(ev.target.id) || ev.target.dataset.need) { clearTimeout(timer); timer = setTimeout(() => flushText(true), 500); }
  });
  sheet.addEventListener('change', async (ev) => {
    if (!openId) return;
    const saving = endTyping(ev.target, flushText); if (saving) await saving;
    const e = find(openId); if (!e) return;
    const id = ev.target.id, val = ev.target.value;
    if (id === 'evDate' && val) change({ date: val }, 'evDate');
    else if (id === 'evStart') setClock('start', val);
    else if (id === 'evEnd') setClock('end', val);
  });
  sheet.addEventListener('click', async (ev) => {
    if (!openId) return;
    const b = ev.target.closest('button'); if (!b) return;
    const saving = endTyping(b, flushText); if (saving) await saving;
    if (!find(openId)) return;
    if (b.dataset.menu) menuFor(b.dataset.menu, b);
    else if (b.hasAttribute('data-close')) closeEventEditor();
    else if (b.hasAttribute('data-discard')) discardEdits(() => Promise.all([flushText(), addTypedNeed()]), closeEventEditor);
    else if (b.dataset.type && b.dataset.type !== find(openId).type) change({ type: b.dataset.type });
    else if (b.hasAttribute('data-allday')) change({ start: '', end: '', endNext: '' }, 'evDate');
    else if (b.hasAttribute('data-addneed')) { addTypedNeed(); sheet.querySelector('#evNewNeed').focus(); }
    else if (b.dataset.tick) tickNeed(openId, needDay(find(openId)), b.dataset.tick);
    else if (b.dataset.delneed) removeNeed(openId, needDay(find(openId)), b.dataset.delneed);
    else if (b.hasAttribute('data-separate')) follows(separateDates(openId, dayOf(find(openId))), 'evTitle');
    else if (b.hasAttribute('data-delete')) { const id = openId; if ((await removeEvent(id, dayOf(find(id)))) && openId === id) closeEventEditor(); }
  });
  subscribe(function sync() {
    if (!openId || afterPress(sync)) return;
    let e = find(openId);
    if (!e && cameFrom && find(cameFrom.id)) { openId = cameFrom.id; openDay = cameFrom.day; cameFrom = null; e = find(openId); }
    if (!e || e.status === 'deleted') {
      const id = openId, day = openDay, was = title;
      closeEventEditor();
      if (!e) sayGone(id, was); else if (deletedElsewhere(e)) askRestore(e, restoreEvent, () => openEventEditor(id, day));
      return;
    }
    title = e.title;
    paint(e);
    [['evTitle', e.title], ['evDesc', e.desc], ['evPlace', e.place], ['evLink', e.link]].forEach(([id, val]) => follow(sheet.querySelector('#' + id), val));
    showMap(sheet, 'ev');
    if (needSig(e) !== lastNeeds) renderNeeds(e);
    needsOf(e, needDay(e)).forEach((n) => follow(sheet.querySelector('#text-' + n.key), n.text));
    const sig = sigOf(e);
    if (sig === lastSig) return;
    lastSig = sig;
    const focus = document.activeElement && sheet.contains(document.activeElement) ? document.activeElement.id : '';
    if (['evTitle', 'evDesc', 'evPlace', 'evLink', 'evNewNeed'].includes(focus) || focus.startsWith('text-')) return;
    const half = halfTyped();
    render();
    const f = focus && sheet.querySelector('#' + focus);
    if (f) { f.focus(); half(f); }
  });
}

/* ---------- New event (Calendar "+ Event", a click on the schedule, the command bar) ---------- */
// Folder, repeat and reminder: the same chip, icons and menus as in the editors. Nothing is saved before "Add event".
export const BIRTHDAY_REMINDER = { before: 1440, at: '' }; // a birthday has a reminder from the start
export function newEvent({ title = '', date = state.selected, start = '', end = '', endNext = '', type = 'offline', repeat = '', cat = state.folderFilter } = {}) {
  let d = document.getElementById('eventDlg');
  if (!d) {
    d = document.createElement('div');
    d.className = 'modal'; d.id = 'eventDlg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-labelledby', 'neTitle');
    document.getElementById('app').appendChild(d);
    d.addEventListener('notatime', (e) => d.wrongTime(e));
  }
  const dayBefore = BIRTHDAY_REMINDER;
  const st = { type, reminder: type === 'birthday' ? dayBefore : null, place: '', link: '', repeat, cat, needs: [], need: '' };
  if (start && !end) ({ end, endNext } = timeSpan(start, 60));
  // Text that is not a time, or an end that is not possible, stays in its field, with the reason, until it is right.
  let badStart = '', badEnd = '', msg = '';
  d.wrongTime = (e) => {
    e.preventDefault();
    if (e.target.id === 'neStart') badStart = e.detail; else badEnd = e.detail;
    msg = notATime(e.detail);
    showTimes();
  };
  const draw = () => {
    const bday = st.type === 'birthday';
    closeMenu();
    d.innerHTML = `<div class="modalcard">
      <div class="shead"><h2 id="neTitle">${icon(st.type, 20)} New ${bday ? 'birthday' : 'event'}</h2><span class="grow"></span>${toolBtn('reminder', 'ne')}${bday ? '' : toolBtn('repeat', 'ne')}</div>
      ${bday ? '' : '<div class="crumbs"></div>'}
      <label class="fld"><span>${bday ? 'Whose birthday?' : 'What?'}</span><input type="text" id="neName" maxlength="300" autocomplete="off" placeholder="${bday ? 'e.g. Anna' : 'e.g. Team call'}"></label>
      <div class="seg" role="radiogroup" aria-label="Kind of event">${TYPES.map(([v, ic, l]) =>
        `<button type="button" role="radio" data-netype="${v}" aria-checked="${st.type === v}" aria-selected="${st.type === v}" tabindex="${st.type === v ? 0 : -1}">${icon(ic, 16)}${l}</button>`).join('')}</div>
      <div class="fld">${whenRow('ne', { date, start, end, endNext }, bday)}<span class="whenmsg" id="neWhenMsg" role="alert"></span><span class="muted small" id="neOptions"></span></div>
      ${bday ? '' : `${st.type === 'online' ? `<label class="fld"><span>Link</span><input type="text" id="neLink" placeholder="https://…" autocomplete="off" value="${esc(st.link)}"><span class="note need" id="neLinkNote" role="status"></span></label>` : placeRow('ne', st.place, 'Where? (optional)')}`}
      <div class="fld"><span id="neNeedsLbl">Requirements</span><ul class="rows" id="neNeeds"></ul>${addNeedRow('ne')}</div>
      <div class="modalbtns"><span class="grow"></span><button type="button" class="btn" data-x>Cancel</button><button type="button" class="btn primary" data-ok>Add ${bday ? 'birthday' : 'event'}</button></div></div>`;
    d.querySelector('#neName').value = title;
    d.querySelector('#neNewNeed').value = st.need;
    showNeeds();
    showMap(d, 'ne');
    showTimes();
    if (badStart || badEnd) queueMicrotask(showTimes); // the new fields can hold such text only after timepick.js has seen them
    showOptions();
  };
  const showNeeds = () => {
    d.querySelector('#neNeeds').innerHTML = st.needs.map((t, i) => `<li class="row need"><span class="title">${esc(t)}</span><button type="button" class="clr" data-delneed="${i}" aria-label="Remove “${esc(t)}”" title="Remove">${icon('close', 12)}</button></li>`).join('');
    d.querySelector('#neNewNeed').parentElement.hidden = st.needs.length >= NEEDS_MAX;
  };
  const addTyped = () => { // what is typed in the last field goes into the list
    const el = d.querySelector('#neNewNeed'), text = needText(el.value);
    if (!text || st.needs.length >= NEEDS_MAX) return;
    st.needs.push(text); el.value = ''; showNeeds();
  };
  const draft = () => ({ item: { type: st.type, date }, r: st.reminder });
  // The icons light up as in the editor. A line says what is set, because a phone shows no tooltip.
  const showOptions = () => {
    const chip = d.querySelector('.crumbs'), had = chip && chip.contains(document.activeElement);
    if (chip) { chip.innerHTML = folderChip(st.cat, { ...NONE, pre: 'ne' }); if (had) chip.firstElementChild.focus(); }
    const bday = st.type === 'birthday', set = paintTools('event', '', bday ? '' : st.repeat, { host: d, draft: draft() });
    d.querySelector('#neOptions').textContent = [set.repeat && 'Repeats ' + set.repeat, set.reminder && 'Reminder: ' + set.reminder].filter(Boolean).join(' · ');
  };
  const openOptions = (name, anchor) => {
    keep();
    openMenu(name, anchor, { kind: 'event', id: '', cat: st.cat, repeat: st.repeat, ...NONE, host: d.querySelector('.modalcard'), draft: draft(),
      onFolder: (v) => { st.cat = v; showOptions(); }, onRepeat: (v) => { st.repeat = v; showOptions(); },
      onReminder: (v, at) => { st.reminder = v === '' ? null : v === 'at' ? { before: null, at: at.slice(0, 16) } : { before: +v, at: '' }; showOptions(); } });
  };
  // The fields are filled in place, not drawn again: Tab and a click on "Add event" keep their target.
  const showTimes = () => {
    const s = d.querySelector('#neStart'), n = d.querySelector('#neEnd'); if (!s) return;
    for (const [el, v, bad] of [[s, start, badStart], [n, endOf({ end, endNext }), badEnd]]) {
      putTime(el, bad || v);
      if (bad) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
    }
    const allDay = !(start || badStart || badEnd);
    d.querySelector('[data-allday]').hidden = allDay;
    d.querySelector('[data-alldaynote]').hidden = !allDay;
    d.querySelector('[data-nextday]').hidden = !endNext || !!(badStart || badEnd);
    d.querySelector('#neWhenMsg').textContent = msg;
  };
  const setTime = (which, v) => {
    const next = whenChange(which, v, { start, end, endNext });
    badStart = ''; badEnd = next.error ? v : ''; msg = next.error || next.note || '';
    if (!next.error) ({ start, end, endNext } = next);
    showTimes();
  };
  const keep = () => { // keep what was typed and chosen when the kind changes: the form is drawn again
    const v = (id, old) => d.querySelector('#' + id)?.value ?? old;
    title = v('neName', title); date = v('neDate') || date;
    st.place = v('nePlace', st.place); st.link = v('neLink', st.link); st.need = v('neNewNeed', st.need);
  };
  draw();
  openWindow(d, { typed: () => { keep(); return title.trim() || st.place.trim() || st.link || st.needs.length || st.need.trim(); } });
  d.querySelector('#neName').focus();
  let saving = false;
  const go = async () => {
    if (saving) return;
    const name = d.querySelector('#neName');
    if (!name.value.trim()) { name.setAttribute('aria-invalid', 'true'); name.focus(); return; }
    const v = (id) => d.querySelector('#' + id)?.value || '';
    if (!v('neDate')) { const f = d.querySelector('#neDate'); f.setAttribute('aria-invalid', 'true'); f.focus(); d.querySelector('#neWhenMsg').textContent = 'Choose a day'; return; }
    const timed = st.type !== 'birthday';
    if (timed && (badStart || badEnd)) { d.querySelector(badStart ? '#neStart' : '#neEnd').focus(); return; }
    const link = webLink(v('neLink')), linkField = d.querySelector('#neLink');
    if (link === null) { linkField.setAttribute('aria-invalid', 'true'); d.querySelector('#neLinkNote').textContent = 'This is not a web link. Example: meet.google.com/abc'; linkField.focus(); return; }
    closeMenu();
    addTyped();
    saving = true;
    const added = await addEvent({ title: name.value, event: { type: st.type, link }, date: v('neDate'), time: timed && start ? { start, end, endNext } : null,
      place: v('nePlace').trim(), needs: st.needs, repeat: timed ? st.repeat : '', cat: timed ? st.cat : '', reminder: st.reminder }, {});
    saving = false;
    if (added) closeWindow(d); // not added: Cancel in the backup question, so the text stays
  };
  let hadMenu = false; // a click beside the card closes only the open menu
  d.onpointerdown = () => { hadMenu = menuOpen(); };
  d.onclick = (e) => {
    if (e.target === d && hadMenu) { e.stopPropagation(); return; }
    const b = e.target.closest('button');
    if (b && b.dataset.menu) { openOptions(b.dataset.menu, b); return; }
    if (b && b.hasAttribute('data-x')) { closeWindow(d); return; }
    if (b && b.hasAttribute('data-addneed')) { addTyped(); d.querySelector('#neNewNeed').focus(); return; }
    if (b && b.dataset.delneed) { st.needs.splice(+b.dataset.delneed, 1); showNeeds(); d.querySelector('#neNewNeed').focus(); return; }
    if (b && b.hasAttribute('data-allday')) { setTime('start', ''); d.querySelector('#neDate').focus(); return; }
    if (b && b.dataset.netype && b.dataset.netype !== st.type) { keep(); if (b.dataset.netype === 'birthday' && !st.reminder) st.reminder = dayBefore; st.type = b.dataset.netype; draw(); d.querySelector('[data-netype="' + st.type + '"]').focus(); }
    else if (b && b.hasAttribute('data-ok')) go();
  };
  d.onchange = (e) => {
    if (e.target.id === 'neDate' && e.target.value) { e.target.removeAttribute('aria-invalid'); d.querySelector('#neWhenMsg').textContent = ''; showTimes(); }
    if (e.target.id === 'neStart') setTime('start', e.target.value);
    else if (e.target.id === 'neEnd') setTime('end', e.target.value);
  };
  d.oninput = (e) => { if (e.target.id === 'nePlace') showMap(d, 'ne'); };
  d.onkeydown = (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && !e.target.closest('.edmenu')) { e.preventDefault(); if (e.target.id === 'neNewNeed' && needText(e.target.value)) addTyped(); else go(); } };
}
