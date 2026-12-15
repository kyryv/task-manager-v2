// Event editor (uses the same side sheet as the task editor). Saves as you go.
// Online events can hold a link ("Join"), offline events a place. Birthdays are all-day, yearly and have no folder.
import { state, subscribe } from './state.js?v=1.0.0';
import { updateEvent, removeEvent, addMinutes } from './actions.js?v=1.0.0';
import { formatHeading, repeatLabel, parseSpec } from './model.js?v=1.0.0';
import { icon } from './icons.js?v=1.0.0';
import { reminderField } from './reminders.js?v=1.0.0';
import { closeEditor, editorOpen } from './editor.js?v=1.0.0';

const sheet = document.getElementById('editor');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const find = (id) => state.events.find((e) => e.id === id);
const REPEATS = [['', 'Does not repeat'], ['1d', 'Daily'], ['1w:1,2,3,4,5', 'Every weekday'], ['1w', 'Weekly'], ['2w', 'Every 2 weeks'], ['1m', 'Monthly'], ['1y', 'Yearly']];
const TYPES = [['online', 'online', 'Online'], ['offline', 'offline', 'Offline'], ['birthday', 'birthday', 'Birthday']];
let openId = '', lastFocus = null, timer = 0;

export function openEventEditor(id) {
  if (!find(id)) return;
  if (editorOpen()) closeEditor();
  sheet.dispatchEvent(new CustomEvent('sheet-open', { detail: 'event' })); // the goal editor lets go of the sheet
  lastFocus = document.activeElement;
  openId = id;
  render();
  sheet.hidden = false;
  sheet.querySelector('#evTitle').focus();
}
export function closeEventEditor() {
  if (!openId) return;
  flushText();
  openId = '';
  sheet.hidden = true;
  sheet.innerHTML = '';
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
}
export const eventEditorOpen = () => !!openId;

function folderOptions(sel) {
  const out = [`<option value=""${!sel ? ' selected' : ''}>No folder</option>`];
  const add = (parent, depth) => state.folders.filter((f) => (f.parent || '') === parent).forEach((f) => {
    out.push(`<option value="${esc(f.id)}"${f.id === sel ? ' selected' : ''}>${'— '.repeat(depth)}${esc(f.name)}</option>`);
    add(f.id, depth + 1);
  });
  add('', 0);
  return out.join('');
}
function render() {
  const e = find(openId);
  if (!e) { closeEventEditor(); return; }
  const bday = e.type === 'birthday';
  const repeatOpts = REPEATS.some(([v]) => v === e.repeat) ? REPEATS : [...REPEATS, [e.repeat, repeatLabel(e.repeat)]];
  sheet.innerHTML = `<div class="shead"><span id="edTitleLbl" class="muted">Event</span><span class="muted small">saves automatically</span><span class="grow"></span>
      <button type="button" class="btn icon" data-close aria-label="Close editor">${icon('close', 16)}</button></div>
    <div class="sbody">
      <textarea id="evTitle" class="edtitle" rows="2" maxlength="300" aria-label="Title">${esc(e.title)}</textarea>
      <div class="seg" role="radiogroup" aria-label="Kind of event">${TYPES.map(([v, ic, l]) =>
        `<button type="button" role="radio" data-type="${v}" aria-checked="${e.type === v}" aria-selected="${e.type === v}">${icon(ic, 16)}${l}</button>`).join('')}</div>
      <label class="fld"><span>${bday ? 'Date (every year)' : 'Date'}</span><span class="frow"><input type="date" id="evDate" value="${e.date}"><span class="muted">${formatHeading(e.date)}</span></span></label>
      ${bday ? '' : `<label class="fld"><span>Time</span><span class="frow">
        <input type="time" id="evStart" step="900" value="${e.start}" aria-label="Starts"><span class="muted">to</span>
        <input type="time" id="evEnd" step="900" value="${e.end}" aria-label="Ends" ${e.start ? '' : 'disabled'}>
        ${e.start ? '<button type="button" class="chip" data-allday>All day</button>' : '<span class="muted">all day</span>'}</span></label>`}
      ${reminderField('event', e.id)}
      ${e.type === 'online' ? `<label class="fld"><span>Link</span><span class="frow"><input type="text" id="evLink" value="${esc(e.link)}" placeholder="https://…" autocomplete="off">
        ${e.link ? `<a class="btn primary" href="${esc(e.link)}" target="_blank" rel="noopener noreferrer">Join</a>` : ''}</span></label>` : ''}
      ${e.type === 'offline' ? `<label class="fld"><span>Place</span><input type="text" id="evPlace" value="${esc(e.place)}" placeholder="Where?" autocomplete="off"></label>` : ''}
      ${bday ? '' : `<label class="fld"><span>Repeat</span><select id="evRepeat">${repeatOpts.map(([v, l]) => `<option value="${v}"${v === e.repeat ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label class="fld"><span>Folder</span><select id="evFolder">${folderOptions(e.cat)}</select></label>`}
      <label class="fld"><span>Notes</span><textarea id="evDesc" rows="4" maxlength="5000">${esc(e.desc)}</textarea></label>
    </div>
    <div class="sfoot"><button type="button" class="btn danger" data-delete>${icon('trash', 16)}Delete</button><span class="grow"></span>
      <button type="button" class="btn" data-close>Done</button></div>`;
}
function flushText() {
  clearTimeout(timer);
  const e = find(openId); if (!e) return;
  const patch = {};
  const v = (id) => sheet.querySelector('#' + id)?.value;
  if (v('evTitle') != null && v('evTitle').trim() && v('evTitle').trim() !== e.title) patch.title = v('evTitle').trim().slice(0, 300);
  if (v('evDesc') != null && v('evDesc') !== e.desc) patch.desc = v('evDesc');
  if (v('evPlace') != null && v('evPlace') !== e.place) patch.place = v('evPlace');
  if (v('evLink') != null && v('evLink').trim() !== e.link && (/^https?:\/\//i.test(v('evLink').trim()) || !v('evLink').trim())) patch.link = v('evLink').trim();
  if (Object.keys(patch).length) updateEvent(openId, patch);
}

export function initEventEditor() {
  sheet.addEventListener('sheet-open', (ev) => { if (ev.detail === 'task') { clearTimeout(timer); openId = ''; } });
  sheet.addEventListener('input', (ev) => {
    if (!openId) return;
    if (['evTitle', 'evDesc', 'evPlace', 'evLink'].includes(ev.target.id)) { clearTimeout(timer); timer = setTimeout(flushText, 500); }
  });
  sheet.addEventListener('change', (ev) => {
    if (!openId) return;
    const e = find(openId); if (!e) return;
    const id = ev.target.id, val = ev.target.value;
    if (id === 'evDate' && val) updateEvent(openId, { date: val });
    else if (id === 'evStart') updateEvent(openId, val ? { start: val, end: e.end && e.end > val ? e.end : addMinutes(val, 60) } : { start: '', end: '' });
    else if (id === 'evEnd') updateEvent(openId, { end: val && val > e.start ? val : addMinutes(e.start, 60) });
    else if (id === 'evRepeat') updateEvent(openId, { repeat: parseSpec(val) ? val : '' });
    else if (id === 'evFolder') updateEvent(openId, { cat: val });
  });
  sheet.addEventListener('click', (ev) => {
    if (!openId) return;
    const b = ev.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-close')) closeEventEditor();
    else if (b.dataset.type && b.dataset.type !== find(openId).type) { flushText(); updateEvent(openId, { type: b.dataset.type }); }
    else if (b.hasAttribute('data-allday')) updateEvent(openId, { start: '', end: '' });
    else if (b.hasAttribute('data-delete')) { removeEvent(openId); closeEventEditor(); }
  });
  let lastSig = '';
  subscribe(() => {
    if (!openId) return;
    const e = find(openId);
    if (!e || e.status === 'deleted') { closeEventEditor(); return; }
    const sig = [e.type, e.date, e.start, e.end, e.repeat, e.cat, state.folders.length].join('·');
    if (sig === lastSig) return;
    lastSig = sig;
    const focus = document.activeElement && sheet.contains(document.activeElement) ? document.activeElement.id : '';
    if (['evTitle', 'evDesc', 'evPlace', 'evLink'].includes(focus)) return;
    render();
    if (focus) sheet.querySelector('#' + focus)?.focus();
  });
}
