// Task editor (side sheet, mockup D). Saves as you go. Steps are full tasks linked by `parent` (v1 format).
import { state, set, subscribe } from './state.js?v=1.0.47';
import { update, updateTime, toggleDone, remove, addTask, setDay } from './actions.js?v=1.0.47';
import { parseQuick } from './parse.js?v=1.0.47';
import { formatDay, formatHeading, addDays, stepsOf, progressOf, repeatLabel, parseSpec, isOverdue } from './model.js?v=1.0.47';
import { icon } from './icons.js?v=1.0.47';
import { reminderField } from './reminders.js?v=1.0.47';

const sheet = document.getElementById('editor');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const find = (id) => state.tasks.find((t) => t.id === id);
const REPEATS = [['', 'Does not repeat'], ['1d', 'Daily'], ['1w:1,2,3,4,5', 'Every weekday'], ['1w', 'Weekly'], ['2w', 'Every 2 weeks'], ['1m', 'Monthly'], ['1y', 'Yearly']];
const DURATIONS = [15, 30, 45, 60, 90, 120, 180];
let openId = '', lastFocus = null, timer = 0;

export function openEditor(id) {
  if (!find(id)) return;
  sheet.dispatchEvent(new CustomEvent('sheet-open', { detail: 'task' })); // the event editor lets go of the sheet
  lastFocus = document.activeElement;
  openId = id;
  set({ editing: id });
  render();
  sheet.hidden = false;
  sheet.querySelector('#edTitle').focus();
}
export function closeEditor() {
  if (!openId) return;
  flushText();
  openId = '';
  set({ editing: '' });
  sheet.hidden = true;
  sheet.innerHTML = '';
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
}
export const editorOpen = () => !!openId;

function folderOptions(sel) {
  const out = [`<option value=""${!sel ? ' selected' : ''}>Inbox (no folder)</option>`];
  const add = (parent, depth) => state.folders.filter((f) => (f.parent || '') === parent).forEach((f) => {
    out.push(`<option value="${esc(f.id)}"${f.id === sel ? ' selected' : ''}>${'— '.repeat(depth)}${esc(f.name)}</option>`);
    add(f.id, depth + 1);
  });
  add('', 0);
  if (sel && !state.folders.some((f) => f.id === sel)) out.push(`<option value="${esc(sel)}" selected>(unknown folder)</option>`);
  return out.join('');
}

function render() {
  const t = find(openId);
  if (!t) { closeEditor(); return; }
  const kind = t.due && !t.date ? 'due' : 'date';
  const day = t[kind] || '';
  const other = kind === 'due' ? t.date : t.due;
  const time = state.times[t.id];
  const f = state.folders.find((x) => x.id === t.cat);
  const parent = t.parent ? find(t.parent) : null;
  const repeatOpts = REPEATS.some(([v]) => v === t.repeat) ? REPEATS : [...REPEATS, [t.repeat, repeatLabel(t.repeat)]];
  sheet.innerHTML = `<div class="shead"><span id="edTitleLbl" class="muted">Task</span><span class="muted small">saves automatically</span><span class="grow"></span>
      <button type="button" class="btn icon" data-close aria-label="Close editor">${icon('close', 16)}</button></div>
    <div class="sbody">
      <div class="crumbs">${f ? `<span class="chip"><span style="color:${esc(f.color)}">${icon(f.icon, 16)}</span>${esc(f.name)}</span>` : '<span class="chip">Inbox</span>'}
        ${parent ? `<span class="muted">step of</span><button type="button" class="chip" data-goto="${esc(parent.id)}">${icon('task', 16)}${esc(parent.title)}</button>` : ''}</div>
      <textarea id="edTitle" class="edtitle" rows="2" maxlength="300" aria-label="Title">${esc(t.title)}</textarea>
      <div class="seg" role="radiogroup" aria-label="Kind">
        <button type="button" role="radio" data-kind="date" aria-checked="${kind === 'date'}" aria-selected="${kind === 'date'}">${icon('task', 16)}Task</button>
        <button type="button" role="radio" data-kind="due" aria-checked="${kind === 'due'}" aria-selected="${kind === 'due'}">${icon('deadline', 16)}Deadline</button>
      </div>
      <label class="fld"><span>${kind === 'due' ? 'Due' : 'Do on'}</span>
        <span class="frow"><input type="date" id="edDay" value="${day}">
          <button type="button" class="chip" data-quick="0">Today</button><button type="button" class="chip" data-quick="1">Tomorrow</button>
          <button type="button" class="chip" data-quick="7">In a week</button>${day ? '<button type="button" class="chip" data-quick="none">No date</button>' : ''}</span></label>
      ${other ? `<p class="note">${kind === 'due' ? 'Also planned for' : 'Also has a deadline:'} ${formatDay(other, state.today)} · <button type="button" class="linkbtn" data-dropother>Remove</button></p>` : ''}
      ${day ? `<label class="fld"><span>Time</span><span class="frow"><input type="time" id="edTime" step="900" value="${time ? time.start : ''}">
        <select id="edDur" aria-label="Duration" ${time ? '' : 'disabled'}>${DURATIONS.map((m) => `<option value="${m}"${time && time.minutes === m ? ' selected' : ''}>${m < 60 ? m + ' min' : m / 60 + ' h'}</option>`).join('')}</select>
        ${time ? '<button type="button" class="chip" data-notime>No time</button>' : ''}</span></label>` : ''}
      ${t.status === 'active' ? reminderField('task', t.id) : ''}
      ${warnHtml(t, parent)}
      <label class="fld"><span>Repeat</span><select id="edRepeat">${repeatOpts.map(([v, l]) => `<option value="${v}"${v === t.repeat ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <label class="fld"><span>Folder</span><select id="edFolder" ${parent ? 'disabled title="Steps live in their main task’s folder"' : ''}>${folderOptions(t.cat)}</select></label>
      <div class="fld"><span id="stepsLbl">Steps</span><div id="edSteps"></div>
        <input type="text" id="edNewStep" placeholder="Add a step… (Enter; “due fri” works)" aria-labelledby="stepsLbl" autocomplete="off"></div>
      <label class="fld"><span>Notes</span><textarea id="edDesc" rows="4" maxlength="5000">${esc(t.desc)}</textarea></label>
    </div>
    <div class="sfoot"><button type="button" class="btn danger" data-delete>${icon('trash', 16)}Delete</button><span class="grow"></span>
      <button type="button" class="btn primary" data-close>${icon('check', 16)}Done</button></div>`;
  renderSteps();
}
function warnHtml(t, parent) {
  if (!parent || !parent.due || !t.due || t.due <= parent.due) return '';
  return `<div class="warn" role="note">${icon('help', 16)}<span>This is due after its main task (“${esc(parent.title)}”, due ${formatDay(parent.due, state.today)}).</span>
    <button type="button" class="chip" data-fixdue="${parent.due}">Set to ${formatDay(parent.due, state.today)}</button></div>`;
}
function renderSteps() {
  const box = sheet.querySelector('#edSteps');
  if (!box) return;
  const steps = stepsOf(openId, state.tasks).sort((a, b) => a.order - b.order);
  const p = progressOf(find(openId), state.tasks);
  box.innerHTML = (p.all ? `<div class="prog"><span>${p.done} / ${p.all} done</span><span class="bar"><i style="width:${(p.done / p.all) * 100}%"></i></span></div>` : '')
    + `<ul class="rows">${steps.map((s) => `<li class="row${s.status === 'done' ? ' done' : ''}" data-goto="${esc(s.id)}" data-drag-id="${esc(s.id)}" data-drop="steprow" data-row-id="${esc(s.id)}" tabindex="0" data-kbclick>
      <button type="button" class="check ${s.status === 'done' ? 'ok' : isOverdue(s, state.today) ? 'overdue' : 'muted'}" data-stepdone="${esc(s.id)}" aria-label="${s.status === 'done' ? 'Reopen' : 'Complete'} “${esc(s.title)}”">${icon(s.status === 'done' ? 'done' : 'task', 16)}</button>
      <span class="title">${esc(s.title)}</span><span class="meta">${s.due ? `<span class="m">due ${formatDay(s.due, state.today)}</span>` : s.date ? `<span class="m">${formatDay(s.date, state.today)}</span>` : ''}</span></li>`).join('')}</ul>`;
}

function flushText() {
  clearTimeout(timer);
  const t = find(openId); if (!t) return;
  const title = sheet.querySelector('#edTitle'), desc = sheet.querySelector('#edDesc');
  const patch = {};
  if (title && title.value.trim() && title.value.trim() !== t.title) patch.title = title.value.trim().slice(0, 300);
  if (desc && desc.value !== t.desc) patch.desc = desc.value.slice(0, 5000);
  if (Object.keys(patch).length) update(openId, patch);
}

export function initEditor() {
  sheet.addEventListener('input', (e) => {
    if (e.target.id === 'edTitle' || e.target.id === 'edDesc') { clearTimeout(timer); timer = setTimeout(flushText, 500); }
  });
  sheet.addEventListener('keydown', (e) => {
    if (e.target.id === 'edTitle' && e.key === 'Enter') { e.preventDefault(); flushText(); }
    if (e.target.id === 'edNewStep' && e.key === 'Enter') {
      e.preventDefault();
      const text = e.target.value.trim(); if (!text) return;
      const p = parseQuick(text, { today: state.today, folders: state.folders });
      addTask(p, { parent: openId, date: '' });
      e.target.value = '';
    }
  });
  sheet.addEventListener('change', (e) => {
    const t = find(openId); if (!t) return;
    const kind = t.due && !t.date ? 'due' : 'date';
    if (e.target.id === 'edDay') setDay(openId, kind, e.target.value || '');
    else if (e.target.id === 'edTime') {
      if (!e.target.value) updateTime(openId, null);
      else updateTime(openId, { start: e.target.value, minutes: (state.times[openId] && state.times[openId].minutes) || 60 });
    } else if (e.target.id === 'edDur') { const cur = state.times[openId]; if (cur) updateTime(openId, { ...cur, minutes: +e.target.value }); }
    else if (e.target.id === 'edRepeat') update(openId, { repeat: parseSpec(e.target.value) ? e.target.value : '', ...(e.target.value && !t.date && !t.due ? { date: state.today } : {}) });
    else if (e.target.id === 'edFolder') update(openId, { cat: e.target.value });
  });
  sheet.addEventListener('click', (e) => {
    const b = e.target.closest('button, [data-goto]'); if (!b) return;
    const t = find(openId); if (!t) return;
    const kind = t.due && !t.date ? 'due' : 'date';
    if (b.hasAttribute('data-close')) closeEditor();
    else if (b.dataset.kind && b.dataset.kind !== kind) {
      const day = t[kind];
      update(openId, kind === 'date' ? { due: day || t.due, date: '' } : { date: day || t.date, due: '' });
    } else if (b.dataset.quick) setDay(openId, kind, b.dataset.quick === 'none' ? '' : addDays(state.today, +b.dataset.quick));
    else if (b.hasAttribute('data-dropother')) update(openId, kind === 'due' ? { date: '' } : { due: '' });
    else if (b.hasAttribute('data-notime')) updateTime(openId, null);
    else if (b.dataset.fixdue) update(openId, { due: b.dataset.fixdue });
    else if (b.dataset.stepdone) toggleDone(b.dataset.stepdone);
    else if (b.dataset.goto && !e.target.closest('[data-stepdone]')) { flushText(); openEditor(b.dataset.goto); }
    else if (b.hasAttribute('data-delete')) { remove(openId); closeEditor(); }
    else if (b.hasAttribute('data-done')) { flushText(); toggleDone(openId); }
  });
  // Keep the sheet in step with changes from elsewhere (other device, v1, Undo) without disturbing typing.
  let lastSig = '';
  subscribe((s) => {
    if (!openId) return;
    const t = find(openId);
    if (!t) { closeEditor(); return; }
    const kids = stepsOf(openId, s.tasks).map((k) => k.id + k.status + k.title + k.date + k.due).join('|');
    const sig = [t.date, t.due, t.repeat, t.cat, t.status, t.parent, JSON.stringify(s.times[openId] || null), kids, s.folders.length].join('·');
    if (sig === lastSig) return;
    lastSig = sig;
    const focus = document.activeElement && sheet.contains(document.activeElement) ? document.activeElement.id : '';
    if (focus === 'edTitle' || focus === 'edDesc' || focus === 'edNewStep') { renderSteps(); return; }
    render();
    if (focus) sheet.querySelector('#' + focus)?.focus();
  });
}
// For the heading of the sheet when opened from search etc.
export const editorLabel = (t) => `${t.title} · ${t.date ? formatHeading(t.date) : t.due ? 'due ' + formatHeading(t.due) : 'no date'}`;
