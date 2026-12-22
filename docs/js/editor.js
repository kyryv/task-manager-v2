// Task editor (side sheet, mockup D). Saves as you go. Steps are full tasks linked by `parent` (v1 format).
import { state, set, subscribe } from './state.js?v=1.0.71';
import { update, updateTime, toggleDone, remove, addTask, setDay, addMinutes } from './actions.js?v=1.0.71';
import { parseQuick } from './parse.js?v=1.0.71';
import { formatDay, formatHeading, stepsOf, progressOf, repeatLabel, parseSpec, isOverdue } from './model.js?v=1.0.71';
import { icon } from './icons.js?v=1.0.71';
import { showToast } from './toast.js?v=1.0.71';
import { reminderChoices, chooseReminder } from './reminders.js?v=1.0.71';

const sheet = document.getElementById('editor');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const find = (id) => state.tasks.find((t) => t.id === id);
const REPEATS = [['', 'Does not repeat'], ['1d', 'Daily'], ['1w:1,2,3,4,5', 'Every weekday'], ['1w', 'Weekly'], ['2w', 'Every 2 weeks'], ['1m', 'Monthly'], ['1y', 'Yearly']];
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
  closeMenu();
  openId = '';
  set({ editing: '' });
  sheet.hidden = true;
  sheet.innerHTML = '';
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
}
export const editorOpen = () => !!openId;

/* ---------- the menus: reminder (bell), repeat, folder ---------- */
const kindOf = (t) => (t.due && !t.date ? 'due' : 'date');
let menu = null; // { name, anchor, el }
function folderChoices(sel) {
  const out = [{ v: '', label: 'Inbox (no folder)', ic: icon('inbox', 16), color: '', depth: 0 }];
  const add = (parent, depth) => state.folders.filter((f) => (f.parent || '') === parent).forEach((f) => {
    out.push({ v: f.id, label: f.name, ic: icon(f.icon || 'folder', 16), color: f.color, depth });
    add(f.id, depth + 1);
  });
  add('', 0);
  return out.map((o) => ({ ...o, on: o.v === (state.folders.some((f) => f.id === sel) ? sel : '') }));
}
function menuItems(name, t) {
  if (name === 'folder') return { title: 'Folder', items: folderChoices(t.cat) };
  if (name === 'repeat') {
    const opts = REPEATS.some(([v]) => v === t.repeat) ? REPEATS : [...REPEATS, [t.repeat, repeatLabel(t.repeat)]];
    return { title: 'Repeat', items: opts.map(([v, label]) => ({ v, label, on: v === t.repeat })) };
  }
  const c = reminderChoices('task', t.id);
  return { title: 'Reminder', items: c.opts.map(([v, label]) => ({ v, label, on: v === c.cur })), at: c };
}
function openMenu(name, anchor) {
  const again = menu && menu.name === name;
  closeMenu();
  const t = find(openId); if (again || !t) return;
  const { title, items, at } = menuItems(name, t);
  const el = document.createElement('div');
  el.className = 'edmenu'; el.setAttribute('role', 'menu'); el.setAttribute('aria-label', title);
  el.innerHTML = `<div class="edmenu-t">${title}</div>` + items.map((o) => `<button type="button" role="menuitemradio" aria-checked="${!!o.on}" data-pick="${esc(o.v)}" style="--depth:${o.depth || 0}">
      ${o.ic ? `<span class="mi"${o.color ? ` style="color:${esc(o.color)}"` : ''}>${o.ic}</span>` : ''}<span class="ml">${esc(o.label)}</span>${o.on ? icon('check', 16) : ''}</button>`).join('')
    + (at ? `<div class="edmenu-at"${at.cur === 'at' ? '' : ' hidden'}><input type="datetime-local" data-remat="task:${esc(t.id)}" value="${esc(at.atVal)}" aria-label="Remind me on"></div>` : '');
  sheet.append(el);
  const s = sheet.getBoundingClientRect(), r = anchor.getBoundingClientRect();
  const top = r.bottom - s.top + 6;
  el.style.top = top + 'px';
  el.style.maxHeight = Math.max(160, s.height - top - 16) + 'px';
  if (name === 'folder') el.style.left = r.left - s.left + 'px'; else el.style.right = s.right - r.right + 'px';
  anchor.setAttribute('aria-expanded', 'true');
  menu = { name, anchor, el };
  (el.querySelector('[aria-checked="true"]') || el.querySelector('button')).focus({ preventScroll: false });
}
function closeMenu(refocus) {
  if (!menu) return;
  const m = menu; menu = null;
  m.el.remove();
  m.anchor.setAttribute('aria-expanded', 'false');
  if (refocus && m.anchor.isConnected) m.anchor.focus();
}
async function pick(v) {
  const id = openId, name = menu.name;
  if (name === 'reminder') {
    if (v === 'at') { // stays open to set the moment
      const box = menu.el.querySelector('.edmenu-at'), inp = box.querySelector('input');
      box.hidden = false;
      menu.el.querySelectorAll('[data-pick]').forEach((b) => { const on = b.dataset.pick === 'at'; b.setAttribute('aria-checked', String(on)); b.querySelector(':scope > svg')?.remove(); if (on) b.insertAdjacentHTML('beforeend', icon('check', 16)); });
      chooseReminder('task', id, 'at', inp.value);
      inp.focus(); inp.scrollIntoView({ block: 'nearest' });
      return;
    }
    closeMenu(true);
    chooseReminder('task', id, v);
    return;
  }
  closeMenu(true);
  await flushText(); // keep a title that is still being typed
  const t = find(id); if (!t) return;
  if (name === 'folder') { if (v !== t.cat) update(id, { cat: v }); }
  else if (v !== t.repeat) update(id, { repeat: parseSpec(v) ? v : '', ...(v && !t.date && !t.due ? { date: state.today } : {}) });
}
// The bell and the repeat icon light up when something is set; the tooltip says what.
function paintTools(t) {
  const rem = t.status === 'active' ? reminderChoices('task', t.id) : null;
  for (const [name, label, val] of [['reminder', 'Reminder', rem && rem.label], ['repeat', 'Repeat', t.repeat ? repeatLabel(t.repeat) : '']]) {
    const b = sheet.querySelector(`.shead [data-menu="${name}"]`); if (!b) continue;
    b.classList.toggle('on', !!val);
    b.title = `${label}: ${val || 'none'}`;
    b.setAttribute('aria-label', b.title);
  }
}

/* ---------- start and end time ---------- */
const toMin = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3);
const fromMin = (n) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
const LAST = 23 * 60 + 59, SHORTEST = 15;
// which = 'start' keeps the length; 'end' changes it. Clearing either one removes the time.
async function setClock(which, v) {
  const id = openId, t = find(id); if (!t) return;
  const cur = state.times[id];
  if (!v) { if (cur) updateTime(id, null); return; }
  let start, minutes;
  if (which === 'start') {
    start = Math.min(toMin(v), LAST - SHORTEST);
    minutes = Math.min((cur && cur.minutes) || 60, LAST - start);
  } else {
    const end = toMin(v);
    start = cur ? toMin(cur.start) : Math.max(0, end - 60);
    if (end <= start) { showToast(cur ? `The end must be after ${cur.start}` : 'The end must be after the start'); render(); return; }
    minutes = Math.max(SHORTEST, end - start);
  }
  if (!t.date && !t.due) await update(id, { date: state.today }); // a time needs a day
  updateTime(id, { start: fromMin(start), minutes });
}

function render() {
  const t = find(openId);
  if (!t) { closeEditor(); return; }
  closeMenu();
  const kind = kindOf(t);
  const day = t[kind] || '';
  const other = kind === 'due' ? t.date : t.due;
  const time = state.times[t.id];
  const f = state.folders.find((x) => x.id === t.cat);
  const parent = t.parent ? find(t.parent) : null;
  const tool = (name) => `<button type="button" class="btn icon tool" data-menu="${name}" id="edTool-${name}" aria-haspopup="menu" aria-expanded="false">${icon(name, 16)}</button>`;
  const chip = f ? `<span style="color:${esc(f.color)}">${icon(f.icon, 16)}</span>${esc(f.name)}` : `${icon('inbox', 16)}Inbox`;
  sheet.innerHTML = `<div class="shead"><span id="edTitleLbl" class="muted">Task</span><span class="muted small">saves automatically</span><span class="grow"></span>
      ${t.status === 'active' ? tool('reminder') : ''}${tool('repeat')}<button type="button" class="btn icon" data-close aria-label="Close editor">${icon('close', 16)}</button></div>
    <div class="sbody">
      <div class="crumbs">${parent ? `<span class="chip" title="Steps live in their main task’s folder">${chip}</span>`
          : `<button type="button" class="chip pickfolder" id="edFolderChip" data-menu="folder" aria-haspopup="menu" aria-expanded="false" title="Change folder">${chip}<span class="caret" aria-hidden="true"></span></button>`}
        ${parent ? `<span class="muted">step of</span><button type="button" class="chip" data-goto="${esc(parent.id)}">${icon('task', 16)}${esc(parent.title)}</button>` : ''}</div>
      <textarea id="edTitle" class="edtitle" rows="2" maxlength="300" aria-label="Title">${esc(t.title)}</textarea>
      <div class="seg" role="radiogroup" aria-label="Kind">
        <button type="button" role="radio" data-kind="date" aria-checked="${kind === 'date'}" aria-selected="${kind === 'date'}">${icon('task', 16)}Task</button>
        <button type="button" role="radio" data-kind="due" aria-checked="${kind === 'due'}" aria-selected="${kind === 'due'}">${icon('deadline', 16)}Deadline</button>
      </div>
      <div class="fld"><div class="whenrow">
        <div class="wcol whenday"><label for="edDay">${kind === 'due' ? 'Due' : 'Do on'}</label><span class="wfields"><input type="date" id="edDay" value="${day}">${day ? `<button type="button" class="clr" data-noday aria-label="No date" title="No date">${icon('close', 12)}</button>` : ''}</span></div>
        <div class="wcol"><label for="edStart">Time</label><span class="wfields"><input type="time" id="edStart" value="${time ? time.start : ''}" aria-label="Start time"><span class="muted" aria-hidden="true">–</span><input type="time" id="edEnd" value="${time ? addMinutes(time.start, time.minutes) : ''}" aria-label="End time"></span></div>
      </div></div>
      ${other ? `<p class="note">${kind === 'due' ? 'Also planned for' : 'Also has a deadline:'} ${formatDay(other, state.today)} · <button type="button" class="linkbtn" data-dropother>Remove</button></p>` : ''}
      ${warnHtml(t, parent)}
      <div class="fld"><span id="stepsLbl">Steps</span><div id="edSteps"></div>
        <input type="text" id="edNewStep" placeholder="Add a step… (Enter; “due fri” works)" aria-labelledby="stepsLbl" autocomplete="off"></div>
      <label class="fld"><span>Notes</span><textarea id="edDesc" rows="4" maxlength="5000">${esc(t.desc)}</textarea></label>
    </div>
    <div class="sfoot"><button type="button" class="btn danger" data-delete>${icon('trash', 16)}Delete</button><span class="grow"></span>
      <button type="button" class="btn primary" data-close>${icon('check', 16)}Done</button></div>`;
  paintTools(t);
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
  return Object.keys(patch).length ? update(openId, patch) : undefined;
}

// Using another control ends typing: while a text field has the focus the sheet is not redrawn (see subscribe below),
// and not every browser moves the focus to a clicked button.
// Returns a promise while the text is being saved: wait for it, or the next change would put the old title back.
function endTyping(target) {
  const a = document.activeElement;
  if (a && a !== target && ['edTitle', 'edDesc', 'edNewStep'].includes(a.id)) { const saved = flushText(); a.blur(); return saved; }
}

export function initEditor() {
  sheet.addEventListener('input', (e) => {
    if (e.target.id === 'edTitle' || e.target.id === 'edDesc') { clearTimeout(timer); timer = setTimeout(flushText, 500); }
  });
  sheet.addEventListener('keydown', (e) => {
    if (menu && menu.el.contains(e.target) || menu && e.key === 'Escape') {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); return; }
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step && e.target.dataset.pick !== undefined) { e.preventDefault(); const all = [...menu.el.querySelectorAll('[data-pick]')]; all[(all.indexOf(e.target) + step + all.length) % all.length].focus(); }
      return;
    }
    if (e.target.id === 'edTitle' && e.key === 'Enter') { e.preventDefault(); flushText(); }
    if (e.target.id === 'edNewStep' && e.key === 'Enter') {
      e.preventDefault();
      const text = e.target.value.trim(); if (!text) return;
      const p = parseQuick(text, { today: state.today, folders: state.folders });
      addTask(p, { parent: openId, date: '' });
      e.target.value = '';
    }
  });
  sheet.addEventListener('change', async (e) => {
    const saving = endTyping(e.target); if (saving) await saving;
    const t = find(openId); if (!t) return;
    const kind = t.due && !t.date ? 'due' : 'date';
    if (e.target.id === 'edDay') setDay(openId, kind, e.target.value || '');
    else if (e.target.id === 'edStart') setClock('start', e.target.value);
    else if (e.target.id === 'edEnd') setClock('end', e.target.value);
  });
  sheet.addEventListener('click', async (e) => {
    const b = e.target.closest('button, [data-goto]'); if (!b) return;
    const saving = endTyping(b); if (saving) await saving;
    const t = find(openId); if (!t) return;
    const kind = t.due && !t.date ? 'due' : 'date';
    if (b.dataset.menu) openMenu(b.dataset.menu, b);
    else if (b.dataset.pick !== undefined) pick(b.dataset.pick);
    else if (b.hasAttribute('data-close')) closeEditor();
    else if (b.dataset.kind && b.dataset.kind !== kind) {
      const day = t[kind];
      update(openId, kind === 'date' ? { due: day || t.due, date: '' } : { date: day || t.date, due: '' });
    } else if (b.hasAttribute('data-noday')) setDay(openId, kind, '');
    else if (b.hasAttribute('data-dropother')) update(openId, kind === 'due' ? { date: '' } : { due: '' });
    else if (b.dataset.fixdue) update(openId, { due: b.dataset.fixdue });
    else if (b.dataset.stepdone) toggleDone(b.dataset.stepdone);
    else if (b.dataset.goto && !e.target.closest('[data-stepdone]')) { flushText(); openEditor(b.dataset.goto); }
    else if (b.hasAttribute('data-delete')) { remove(openId); closeEditor(); }
    else if (b.hasAttribute('data-done')) { flushText(); toggleDone(openId); }
  });
  // a click anywhere else closes an open menu
  document.addEventListener('pointerdown', (e) => { if (menu && !menu.el.contains(e.target) && !menu.anchor.contains(e.target)) closeMenu(); }, true);
  // Keep the sheet in step with changes from elsewhere (other device, v1, Undo) without disturbing typing.
  let lastSig = '';
  subscribe((s) => {
    if (!openId) return;
    const t = find(openId);
    if (!t) { closeEditor(); return; }
    paintTools(t);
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
