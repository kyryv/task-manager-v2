// One bar for adding and searching (Ctrl+K). Enter adds the typed task (preview first); arrows pick a match instead.
import { state, set } from './state.js?v=1.0.89';
import { formatHeading, formatDay, isOverdue, isDueSoon, newItemDay, typedDay } from './model.js?v=1.0.89';
import { icon } from './icons.js?v=1.0.89';
import { showToast } from './toast.js?v=1.0.89';
import { parseQuick } from './parse.js?v=1.0.89';
import { addTask, addEvent } from './actions.js?v=1.0.89';
import { presetFolder } from './folders.js?v=1.0.89';
import { showTab } from './layout.js?v=1.0.89';
import { windowOpen } from './ui.js?v=1.0.89';
import { openEventEditor, newEvent } from './eventeditor.js?v=1.0.89';
import { occursOn, addDays } from './model.js?v=1.0.89';
const newDay = () => newItemDay(state.selected, state.today); // the day of an item typed without one
const TYPE_LABEL = { online: 'online event', offline: 'event', birthday: 'birthday' };
const TYPE_ICON = { online: 'online', offline: 'offline', birthday: 'birthday' };
function eventHtml(p) {
  const ev = p.event; const f = ev.type === 'birthday' ? null : folderOf(p.cat || presetFolder() || state.folderFilter);
  const day = typedDay(p, noDate ? state.today : newDay(), state.today);
  const bits = [];
  if (f) bits.push(`<span style="color:${esc(f.color)}" title="${esc(f.name)}">${icon(f.icon, 16, f.name)}</span>`);
  bits.push(`<span>${formatDay(day, state.today)}</span>`);
  if (p.time && ev.type !== 'birthday') bits.push(`<span>${icon('time', 16)}${p.time.start}–${addMinutesLabel(p.time)}</span>`);
  if (ev.type === 'birthday') bits.push('<span>every year</span>'); else if (p.repeat) bits.push(repeatBit(p));
  return `<span class="muted">${icon(TYPE_ICON[ev.type], 16)}</span><span class="t">New ${TYPE_LABEL[ev.type]} “${esc(p.title)}”</span><span class="m">${bits.join('')}</span>${badEndHtml(p)}`;
}
// "23:00-02:00": the end must be after the start, on the same day. Say what the item gets instead, on a line of its own.
const badEndHtml = (p) => (p.badEnd && p.event?.type !== 'birthday' ? `<span class="bad">Ends at ${addMinutesLabel(p.time)}, not at ${esc(p.badEnd)}</span>` : '');
// "Pay 31 feb", "Vacation 28 dec - 3 jan": what looks like a date, time or repeat but stayed in the title.
const unusedHtml = (p) => (p.unused.length ? `<span class="bad">${p.unused.slice(0, 2).map((u) => `“${esc(u.text)}” is not ${u.wrong ? '' : 'used as '}a ${u.kind}`).join(' · ')}</span>` : '');
const repeatBit = (p) => `<span>${icon('repeat', 16)}${esc(p.tokens.find((x) => x.kind === 'repeat').label)}</span>`;
const addMinutesLabel = (t) => { const [h, m] = t.start.split(':').map(Number); const x = Math.min(1439, h * 60 + m + t.minutes); return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
import { openEditor } from './editor.js?v=1.0.89';
import { newQuest, newHabit, openQuestEditor, openHabitEditor } from './goaleditor.js?v=1.0.89';
import { isQuest, isSubQuest, unitFor } from './goals-model.js?v=1.0.89';

let noDate = false; // the "for <day>" chip was switched off: add without a date

const input = document.getElementById('cmd');
const box = document.getElementById('cmdBox');
const pop = document.getElementById('cmdPop');
const list = document.getElementById('cmdList');
const chips = document.getElementById('cmdChips');
const legend = document.getElementById('legend');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let options = [];
let active = -1;

const folderOf = (id) => state.folders.find((f) => f.id === id);
function taskIcon(t) {
  if (t.status === 'done') return `<span class="ok">${icon('done', 16)}</span>`;
  if (isOverdue(t, state.today)) return `<span class="overdue">${icon('overdue', 16)}</span>`;
  if (t.due) return `<span class="soon">${icon('deadline', 16)}</span>`;
  return `<span class="muted">${icon('task', 16)}</span>`;
}

function createHtml(p) {
  const f = folderOf(p.cat || presetFolder() || state.folderFilter);
  const day = p.due || typedDay(p, noDate ? '' : newDay(), state.today); // a repeating task always gets a day
  const bits = [];
  if (f) bits.push(`<span style="color:${esc(f.color)}" title="${esc(f.name)}">${icon(f.icon, 16, f.name)}</span>`);
  if (p.due) bits.push(`<span>${icon('deadline', 16)}due ${formatDay(p.due, state.today)}</span>`);
  else if (day) bits.push(`<span>${formatDay(day, state.today)}</span>`);
  else bits.push('<span>no date</span>');
  if (p.time) bits.push(`<span>${icon('time', 16)}${p.time.start}</span>`);
  if (p.repeat) bits.push(repeatBit(p));
  if (p.unknownFolder) bits.push(`<span title="There is no folder with this name">no folder #${esc(p.unknownFolder)}</span>`);
  return `<span class="muted">${icon('plus', 16)}</span><span class="t">New ${p.due ? 'deadline' : 'task'} “${esc(p.title)}”</span><span class="m">${bits.join('')}</span>${badEndHtml(p)}`;
}

function build(q) {
  const text = q.trim();
  options = [];
  if (!text) return;
  const low = text.toLowerCase();
  const p = parseQuick(text, { today: state.today, folders: state.folders, day: noDate || newDay() === state.today ? '' : newDay() });
  const asTask = p.asTask || p; // as a task, "online", "birthday" and a link stay in the title
  if (p.title && p.event) options.push({ kind: 'create', ev: true, parsed: p, html: eventHtml(p) + unusedHtml(p) });
  if (asTask.title) options.push({ kind: 'create', parsed: asTask, html: createHtml(asTask) + (p.title && p.event ? '' : unusedHtml(p)) });
  if (p.title && !p.event) options.push({ kind: 'newevent', parsed: p, html: `<span class="muted">${icon(TYPE_ICON[p.maybe?.type || 'offline'], 16)}</span><span class="t">New ${TYPE_LABEL[p.maybe?.type || 'offline']} “${esc(p.maybe?.title || p.title)}”…</span><span class="m"><span>${formatDay(typedDay(p, newDay(), state.today), state.today)}${p.time ? ' ' + p.time.start : ''}</span></span>` });
  if (p.title) {
    options.push({ kind: 'newquest', title: text, html: `<span class="muted">${icon('quest', 16)}</span><span class="t">New quest “${esc(text)}”</span><span class="m"><span>achieve once</span></span>` });
    options.push({ kind: 'newhabit', title: text, html: `<span class="muted">${icon('habit', 16)}</span><span class="t">New habit “${esc(text)}”</span><span class="m"><span>keep doing</span></span>` });
  }
  state.goals.filter((g) => g.type === 'habit' && g.state !== 'deleted' && g.title.toLowerCase().includes(low)).slice(0, 3).forEach((g) => {
    options.push({ kind: 'habit', goal: g, html: `<span class="muted">${icon('habit', 16)}</span><span class="t">${esc(g.title)}</span><span class="m"><span>${g.target} ${esc(unitFor(g.target, g.unit))} a ${g.per}</span></span>` });
  });
  state.events.filter((e) => e.status !== 'deleted' && e.title.toLowerCase().includes(low)).slice(0, 4).forEach((e) => {
    let next = e.date; for (let i = 0; i < 400 && !occursOn(e, next < state.today ? state.today : next); i++) next = addDays(next < state.today ? state.today : next, 1);
    const when = next < state.today ? state.today : next;
    options.push({ kind: 'event', event: e, html: `<span class="muted">${icon(TYPE_ICON[e.type], 16)}</span><span class="t">${esc(e.title)}</span><span class="m"><span>${formatDay(occursOn(e, when) ? when : e.date, state.today)}${e.start ? ' ' + e.start : ''}</span></span>` });
  });
  const hits = state.tasks.filter((t) => t.status !== 'deleted' && t.title.toLowerCase().includes(low))
    .sort((a, b) => (a.status === 'done') - (b.status === 'done') || (a.date || a.due || '9').localeCompare(b.date || b.due || '9'))
    .slice(0, 8);
  hits.forEach((t) => {
    const f = folderOf(t.cat);
    const when = t.due || t.date;
    const meta = `${f ? `<span style="color:${esc(f.color)}" title="${esc(f.name)}">${icon(f.icon, 16, f.name)}</span>` : ''}${when ? `<span>${formatDay(when, state.today)}</span>` : ''}`;
    options.push({ kind: 'task', task: t, html: `${taskIcon(t)}<span class="t">${esc(t.title)}</span><span class="m">${meta}</span>` });
  });
  state.folders.filter((f) => f.name.toLowerCase().includes(low)).slice(0, 3).forEach((f) => {
    options.push({ kind: 'folder', folder: f, html: `<span style="color:${esc(f.color)}">${icon(f.icon, 16)}</span><span class="t">Show folder ${esc(f.name)}</span>` });
  });
}

function paint() {
  if (!options.length) { pop.hidden = true; box.setAttribute('aria-expanded', 'false'); return; }
  let html = '', sec = '';
  options.forEach((o, i) => {
    const s = ['create', 'newevent', 'newquest', 'newhabit'].includes(o.kind) ? 'Create' : ['task', 'event', 'habit'].includes(o.kind) ? 'Matches' : 'Go to';
    if (s !== sec) { sec = s; html += `<li class="sec" role="presentation">${s}</li>`; }
    html += `<li class="opt" role="option" id="opt${i}" data-i="${i}" aria-selected="${i === active}" ${o.disabled ? 'aria-disabled="true"' : ''}>${o.html}</li>`;
  });
  list.innerHTML = html;
  pop.hidden = false;
  box.setAttribute('aria-expanded', 'true');
  input.setAttribute('aria-activedescendant', active >= 0 ? 'opt' + active : '');
}
function move(d) {
  const usable = options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0);
  if (!usable.length) return;
  const at = usable.indexOf(active);
  active = usable[(at + d + usable.length) % usable.length] ?? usable[0];
  paint();
  document.getElementById('opt' + active)?.scrollIntoView({ block: 'nearest' });
}
function choose(i) {
  const o = options[i];
  if (!o || o.disabled) return;
  if (o.kind === 'create') {
    const text = input.value;
    const added = o.ev ? addEvent(o.parsed, { date: noDate ? state.today : newDay(), cat: presetFolder() || state.folderFilter })
      : addTask(o.parsed, { date: noDate ? '' : newDay(), cat: presetFolder() || state.folderFilter });
    input.value = ''; options = []; active = -1; paint();
    if (!windowOpen()) input.focus();
    // Cancel in the backup question: nothing was added, so the typed line comes back.
    Promise.resolve(added).then((ok) => { if (!ok && !input.value) { input.value = text; openBar(); refresh(); } });
    return;
  }
  close();
  if (o.kind === 'newquest') { newQuest(o.title); return; }
  if (o.kind === 'newevent') { const p = o.parsed; newEvent({ title: p.title, ...p.maybe, date: typedDay(p, newDay(), state.today), start: p.time ? p.time.start : '', end: p.time ? addMinutesLabel(p.time) : '', repeat: p.repeat || '', ...(p.cat ? { cat: p.cat } : {}) }); return; }
  if (o.kind === 'newhabit') { newHabit(o.title); return; }
  if (o.kind === 'habit') { set({ openFolder: 'habits' }); openHabitEditor(o.goal.id); return; }
  if (o.kind === 'task' && [isQuest, isSubQuest].some((is) => is(o.task, new Map(state.goals.map((g) => [g.id, g]))))) { set({ openFolder: 'quests' }); openQuestEditor(o.task.id); return; }
  // Day stays where it is: new items get the day it shows, and looking something up must not change that.
  if (o.kind === 'event') { openEventEditor(o.event.id); return; }
  if (o.kind === 'task') openEditor(o.task.id);
  else if (o.kind === 'folder') {
    // Phones have no folder chips to clear a filter with, so the folder itself opens.
    if (phone.matches) { set({ openFolder: o.folder.id }); showTab('folders', { animate: true }); }
    else set({ folderFilter: o.folder.id });
  }
}
const phone = matchMedia('(max-width: 899px)');
phone.addEventListener('change', () => { if (phone.matches && state.folderFilter) set({ folderFilter: '' }); });
function refresh() { build(input.value); active = options.findIndex((o) => !o.disabled); paint(); }
export const listOpen = () => options.length > 0;
export function closeList() { options = []; active = -1; paint(); }
export function close() { options = []; active = -1; input.value = ''; paint(); input.blur(); }
export function focusBar() { openBar(); input.select(); }
// Phones: the bar is only a search icon until it is tapped (1.0.76).
const bar = document.getElementById('cmdbar');
const openBtn = document.getElementById('cmdOpen');
function openBar() { bar.classList.add('open'); openBtn.setAttribute('aria-expanded', 'true'); input.focus(); }
// Text in the bar, or on phones the open bar.
export const barOpen = () => !!input.value || (phone.matches && bar.classList.contains('open'));
export function leaveBar() { close(); foldBar(); }
function foldBar() { if (input.value || document.activeElement === input) return; bar.classList.remove('open'); openBtn.setAttribute('aria-expanded', 'false'); }

export function renderBar(s) {
  chips.innerHTML = `<button type="button" class="chip" data-nodate aria-pressed="${!noDate}" title="New tasks get this day. Click for no date.">${noDate ? 'no date' : 'for ' + formatHeading(newItemDay(s.selected, s.today))}</button>` +
    '';
  const top = s.folders.filter((x) => !x.parent);
  legend.innerHTML = `<span class="lbl">Folders:</span>` + top.map((x) =>
    `<button type="button" class="chip" data-folder="${esc(x.id)}" data-drop="folder" data-folder-id="${esc(x.id)}" aria-pressed="${s.folderFilter === x.id}"><span style="color:${esc(x.color)}">${icon(x.icon, 16)}</span>${esc(x.name)}</button>`).join('');
}

export function initBar() {
  input.addEventListener('input', refresh);
  input.addEventListener('keydown', (e) => {
    const closed = !options.length && input.value.trim(); // text, but the list was closed: show it again first
    if (e.key === 'ArrowDown') { e.preventDefault(); if (closed) refresh(); else move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (closed) refresh(); else move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (closed) refresh(); else if (active >= 0) choose(active); }
    // Escape closes the list and keeps the text; the second one clears it. app.js leaves the panels alone then.
    else if (e.key === 'Escape') { e.preventDefault(); if (options.length) closeList(); else close(); }
  });
  list.addEventListener('mousedown', (e) => { const li = e.target.closest('.opt'); if (li) { e.preventDefault(); choose(+li.dataset.i); } });
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) { options = []; paint(); foldBar(); } }, 100));
  openBtn.addEventListener('click', openBar);
  // a tap anywhere outside the bar folds it back to the icon (when nothing is typed)
  document.addEventListener('pointerdown', (e) => { if (bar.classList.contains('open') && !input.value && !e.target.closest('#cmdbar')) { input.blur(); options = []; paint(); bar.classList.remove('open'); openBtn.setAttribute('aria-expanded', 'false'); } });
  chips.addEventListener('click', (e) => {
    if (e.target.closest('[data-clear]')) set({ folderFilter: '' });
    else if (e.target.closest('[data-nodate]')) { noDate = !noDate; renderBar(state); if (input.value) { build(input.value); paint(); } input.focus(); }
  });
  legend.addEventListener('click', (e) => { const b = e.target.closest('[data-folder]'); if (b) set({ folderFilter: state.folderFilter === b.dataset.folder ? '' : b.dataset.folder }); });
}
