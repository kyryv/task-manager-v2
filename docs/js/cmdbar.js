// One bar for adding and searching (Ctrl+K). Enter adds the typed task (preview first); arrows pick a match instead.
import { state, set } from './state.js?v=1.0.120';
import { formatHeading, formatDay, isOverdue, newItemDay, typedDay, endOf, timeSpan, fitChips } from './model.js?v=1.0.120';
import { icon } from './icons.js?v=1.0.120';
import { showToast } from './toast.js?v=1.0.120';
import { parseQuick, parseHabit, parseQuest, saidKind, splitLines } from './parse.js?v=1.0.120';
import { matchItem, findPlaces, byFit } from './search.js?v=1.0.120';
import { addTask, addEvent, addMany } from './actions.js?v=1.0.120';
import { presetFolder } from './folders.js?v=1.0.120';
import { showTab, focusPanel, onScreen, maximise } from './layout.js?v=1.0.120';
import { windowOpen } from './ui.js?v=1.0.120';
import { openEventEditor, newEvent, BIRTHDAY_REMINDER } from './eventeditor.js?v=1.0.120';
import { occursOn, addDays } from './model.js?v=1.0.120';
const newDay = () => newItemDay(state.selected, state.today); // the day of an item typed without one
// The folder of a new item: the typed one, else the folder that is open in Folders (only while that panel is on the
// screen), else the filter. The preview shows its name.
const newFolder = (p) => p.cat || (onScreen('folders') && presetFolder()) || state.folderFilter;
const TYPE_LABEL = { online: 'online event', offline: 'event', birthday: 'birthday' };
const TYPE_ICON = { online: 'online', offline: 'offline', birthday: 'birthday' };
function eventHtml(p) {
  const ev = p.event; const f = ev.type === 'birthday' ? null : folderOf(newFolder(p));
  const day = typedDay(p, noDate ? state.today : newDay(), state.today);
  const bits = f ? [folderBit(f)] : [];
  bits.push(`<span>${formatDay(day, state.today)}</span>`);
  if (p.time && ev.type !== 'birthday') bits.push(`<span>${icon('time', 16)}${p.time.start}–${endOf(timeSpan(p.time.start, p.time.minutes))}${timeSpan(p.time.start, p.time.minutes).endNext > '00:00' ? ' next day' : ''}</span>`);
  if (ev.type === 'birthday') bits.push('<span>every year</span>', `<span title="Reminder 1 day before">${icon('reminder', 16, 'Reminder 1 day before')}</span>`); else if (p.repeat) bits.push(repeatBit(p));
  return `<span class="muted">${icon(TYPE_ICON[ev.type], 16)}</span><span class="t">New ${TYPE_LABEL[ev.type]} “${esc(p.title)}”</span><span class="m">${bits.join('')}</span>${badEndHtml(p)}${ev.type === 'birthday' ? '' : pastHtml(p)}`;
}
// "15:00-14:00", or a task (not an event) over midnight: say what the item gets instead, on a line of its own.
const badEndHtml = (p) => {
  const span = p.time && timeSpan(p.time.start, p.time.minutes), typed = p.badEnd || (span && !p.event && span.endNext && p.time.minutes !== 60 ? span.endNext : '');
  return typed && p.event?.type !== 'birthday' ? `<span class="bad">Ends at ${p.event ? endOf(span) : addMinutesLabel(p.time)}, not at ${esc(typed)}</span>` : '';
};
// "Pay 31 feb", "Vacation 28 dec - 3 jan": what looks like a date, time or repeat but stayed in the title.
const unusedHtml = (p) => (p.unused.length ? `<span class="bad">${p.unused.slice(0, 2).map((u) => (u.kind === 'end' ? `“${esc(u.text)}” does not end the repeat` : `“${esc(u.text)}” is not ${u.wrong ? '' : 'used as '}a ${u.kind}`)).join(' · ')}</span>` : '');
// "Report 5 dec" on 26 December: this December is meant, but it can also be a mistake.
const pastHtml = (p) => { const d = [p.date, p.due].find((x) => x && x < state.today); return d && !p.repeat ? `<span class="bad">${formatDay(d, state.today)} is in the past</span>` : ''; };
const repeatBit = (p) => `<span>${icon('repeat', 16)}${esc(p.tokens.find((x) => x.kind === 'repeat').label)}</span>`;
const addMinutesLabel = (t) => { const [h, m] = t.start.split(':').map(Number); const x = Math.min(1439, h * 60 + m + t.minutes); return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
import { openEditor } from './editor.js?v=1.0.120';
import { newQuest, newHabit, openQuestEditor, openHabitEditor } from './goaleditor.js?v=1.0.120';
import { isQuest, isSubQuest, unitFor } from './goals-model.js?v=1.0.120';

let noDate = false; // the "for <day>" chip was switched off: add without a date

const input = document.getElementById('cmd');
const box = document.getElementById('cmdBox');
const pop = document.getElementById('cmdPop');
const list = document.getElementById('cmdList');
const chips = document.getElementById('cmdChips');
const hint = pop.querySelector('.pophint');
const legend = document.getElementById('legend');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let options = [];
let active = -1;

const folderBit = (f) => `<span class="infolder"><i style="color:${esc(f.color)}">${icon(f.icon, 16)}</i><span class="fn">${esc(f.name)}</span></span>`;
const folderOf = (id) => state.folders.find((f) => f.id === id);
function taskIcon(t) {
  if (t.status === 'done') return `<span class="ok">${icon('done', 16)}</span>`;
  if (isOverdue(t, state.today)) return `<span class="overdue">${icon('overdue', 16)}</span>`;
  if (t.due) return `<span class="soon">${icon('deadline', 16)}</span>`;
  return `<span class="muted">${icon('task', 16)}</span>`;
}

function createHtml(p) {
  const f = folderOf(newFolder(p));
  const day = p.due || typedDay(p, noDate ? '' : newDay(), state.today); // a repeating task always gets a day
  const bits = f ? [folderBit(f)] : [];
  if (p.due && p.date) bits.push(`<span>${formatDay(p.date, state.today)}</span>`);
  if (p.due) bits.push(`<span>${icon('deadline', 16)}due ${formatDay(p.due, state.today)}</span>`);
  else if (day) bits.push(`<span>${formatDay(day, state.today)}</span>`);
  else bits.push('<span>no date</span>');
  if (p.time) bits.push(`<span>${icon('time', 16)}${p.time.start}</span>`);
  if (p.repeat) bits.push(repeatBit(p));
  if (p.unknownFolder) bits.push(`<span title="There is no folder with this name">no folder #${esc(p.unknownFolder)}</span>`);
  return `<span class="muted">${icon('plus', 16)}</span><span class="t">New ${p.due ? 'deadline' : 'task'} “${esc(p.title)}”</span><span class="m">${bits.join('')}</span>${badEndHtml(p)}${pastHtml(p)}`;
}

const plainAmount = (h) => (h.target ? `${h.target} ${unitFor(h.target, h.unit)} a ${h.per}` : 'keep doing');
const MAX_MATCHES = 12;
// Items that fit the text, the best first. `full`: the text is the full title of an item that is still open.
function findItems(text) {
  const goals = new Map(state.goals.map((g) => [g.id, g])), found = [];
  const add = (hit, closed, day, option, meta) => {
    if (!hit) return;
    const where = hit.where && `<span class="where">in ${esc(hit.where)}</span>`;
    found.push({ ...option, rank: hit.rank, closed, day, full: hit.rank === 4 && !closed, html: `${option.icon}<span class="t">${esc(option.title)}</span><span class="m">${where}${meta}</span>` });
  };
  for (const g of state.goals) {
    if (g.type !== 'habit' || g.state === 'deleted') continue;
    add(matchItem(text, g.title), g.state !== 'active', '', { kind: 'habit', goal: g, title: g.title, icon: `<span class="muted">${icon('habit', 16)}</span>` }, `<span>${g.target} ${esc(unitFor(g.target, g.unit))} a ${g.per}</span>`);
  }
  for (const e of state.events) {
    const hit = e.status !== 'deleted' && matchItem(text, e.title, [['the place', e.place], ['notes', e.desc], ['the link', e.link]]);
    if (!hit) continue;
    let when = e.date < state.today ? state.today : e.date;
    for (let i = 0; i < 400 && !occursOn(e, when); i++) when = addDays(when, 1);
    const past = !occursOn(e, when); if (past) when = e.date;
    add(hit, past, when, { kind: 'event', event: e, on: when, title: e.title, icon: `<span class="muted">${icon(TYPE_ICON[e.type], 16)}</span>` }, `<span>${formatDay(when, state.today)}${e.start ? ' ' + e.start : ''}</span>`);
  }
  for (const t of state.tasks) {
    if (t.status === 'deleted') continue;
    const g = goals.get(t.id), f = folderOf(t.cat), when = t.due || t.date;
    add(matchItem(text, t.title, [['notes', [t.desc, g && g.doneWhen, g && g.why, g && g.obstacle, g && g.plan].filter(Boolean).join(' ')]]), t.status === 'done', when, { kind: 'task', task: t, title: t.title, icon: taskIcon(t) },
      `${f ? `<span style="color:${esc(f.color)}" title="${esc(f.name)}">${icon(f.icon, 16, f.name)}</span>` : ''}${when ? `<span>${formatDay(when, state.today)}</span>` : ''}`);
  }
  return found.sort((a, b) => b.full - a.full || byFit(a, b)).slice(0, MAX_MATCHES);
}
// Several pasted lines: one item for each line, or all of them as one item.
let pasted = null; // { value: the text in the field, lines }
const clockNow = () => new Date().toTimeString().slice(0, 5);
const parse = (text) => parseQuick(text, { today: state.today, folders: state.folders, day: noDate || newDay() === state.today ? '' : newDay(), now: clockNow() });
function linesOption() {
  const list = pasted.lines.map((line) => { const p = parse(line); return p.title ? p : { ...p, title: line }; });
  const row = (p) => { const day = p.due || typedDay(p, noDate && !p.event ? '' : newDay(), state.today); return `<span><b>${esc(p.title)}</b> ${p.due ? 'due ' : ''}${day ? formatDay(day, state.today) : 'no date'}${p.time ? ' ' + p.time.start : ''}${p.repeat ? ', repeats' : ''}</span>`; };
  return { kind: 'lines', list, html: `<span class="muted">${icon('plus', 16)}</span><span class="t">Add ${list.length} items</span><span class="lines">${list.slice(0, 5).map(row).join('')}${list.length > 5 ? `<span>and ${list.length - 5} more</span>` : ''}</span>` };
}
// What Enter does: it opens an item, folder or place if the text is its full name; else it adds. The first row is that one.
function build(q) {
  const text = q.trim();
  options = [];
  if (!text) return;
  const p = parse(text);
  const asTask = p.asTask || p; // as a task, "online", "birthday" and a link stay in the title
  const create = [], more = [], go = [];
  const many = pasted && pasted.value === input.value;
  if (many) create.push(linesOption()); else pasted = null;
  if (p.title && p.event) create.push({ kind: 'create', ev: true, parsed: p, html: eventHtml(p) + unusedHtml(p) });
  if (asTask.title) create.push({ kind: 'create', parsed: asTask, html: createHtml(asTask) + (p.title && p.event ? '' : unusedHtml(p)) });
  if (p.full && !many) create.push({ kind: 'create', parsed: p.full, html: createHtml(p.full) });
  if (p.title && !p.event && !many) more.push({ kind: 'newevent', parsed: p, html: `<span class="muted">${icon(TYPE_ICON[p.maybe?.type || 'offline'], 16)}</span><span class="t">New ${TYPE_LABEL[p.maybe?.type || 'offline']} “${esc(p.maybe?.title || p.title)}”…</span><span class="m"><span>${formatDay(typedDay(p, newDay(), state.today), state.today)}${p.time ? ' ' + p.time.start : ''}</span></span>` });
  if (p.title && !many) {
    const at = { today: state.today, folders: state.folders }, said = saidKind(text);
    const quest = parseQuest(said?.kind === 'quest' ? said.text : text, at), habit = parseHabit(said?.kind === 'habit' ? said.text : text, at);
    more.push({ kind: 'newquest', parsed: quest, html: `<span class="muted">${icon('quest', 16)}</span><span class="t">New quest “${esc(quest.title)}”…</span><span class="m"><span>${quest.due ? 'by ' + formatDay(quest.due, state.today) : 'achieve once'}</span></span>` });
    more.push({ kind: 'newhabit', parsed: habit, html: `<span class="muted">${icon('habit', 16)}</span><span class="t">New habit “${esc(habit.title)}”…</span><span class="m"><span>${esc(plainAmount(habit))}</span></span>` });
    if (said) create.unshift(...more.splice(more.findIndex((o) => o.kind === 'new' + said.kind), 1)); // "habit Stretch"
  } else if (p.tokens.length && !p.title) {
    create.push({ kind: 'info', disabled: true, html: `<span class="muted">${icon('plus', 16)}</span><span class="t">Type a name too, for example “Call Eva ${esc(text.length < 30 ? text : 'tomorrow')}”</span>` });
    const f = folderOf(p.cat); if (f) go.push({ kind: 'folder', folder: f, html: `<span style="color:${esc(f.color)}">${icon(f.icon, 16)}</span><span class="t">Show folder ${esc(f.name)}</span>` });
  }
  const items = findItems(text);
  for (const place of findPlaces(text)) go.push({ kind: 'place', place, full: place.exact, html: `<span class="muted">${icon(place.icon, 16)}</span><span class="t">Open ${esc(place.name)}</span>` });
  for (const f of state.folders) {
    const hit = matchItem(text, f.name);
    if (hit) go.push({ kind: 'folder', folder: f, full: hit.rank === 4, html: `<span style="color:${esc(f.color)}">${icon(f.icon, 16)}</span><span class="t">Show folder ${esc(f.name)}</span>` });
  }
  go.sort((a, b) => b.full - a.full);
  const group = (sec, list) => options.push(...list.map((o) => ({ ...o, sec })));
  const parts = [['Create', create], ['Matches', items], [items.length ? 'Create something else' : 'Create', more], ['Go to', go.slice(0, 5)]];
  // The part with the full name comes first; an item goes before a place.
  const first = parts.findIndex(([, list]) => list.some((o) => o.full));
  if (first > 0) parts.unshift(...parts.splice(first, 1));
  parts.forEach(([sec, list]) => group(sec, list));
}

function paint() {
  if (!options.length) { pop.hidden = true; box.setAttribute('aria-expanded', 'false'); return; }
  let html = '', sec = '';
  options.forEach((o, i) => {
    if (o.sec !== sec) { sec = o.sec; html += `<li class="sec" role="presentation">${sec}</li>`; }
    html += `<li class="opt" role="option" id="opt${i}" data-i="${i}" aria-selected="${i === active}" ${o.disabled ? 'aria-disabled="true"' : ''}>${o.html}</li>`;
  });
  list.innerHTML = html;
  hint.textContent = active < 0 ? 'Esc close' : `Enter ${['create', 'lines'].includes(options[active].kind) ? 'adds' : 'opens'} · ↑↓ pick a match · Esc close`;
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
  if (o.kind === 'create' || o.kind === 'lines') {
    const text = input.value, was = pasted;
    const reminderFor = (p) => (p.event?.type === 'birthday' ? BIRTHDAY_REMINDER : null);
    const cat = o.parsed && newFolder(o.parsed);
    const added = o.list ? addMany(o.list.map((p) => ({ p: { ...p, reminder: reminderFor(p) }, ctx: { date: noDate ? (p.event ? state.today : '') : newDay(), cat: newFolder(p) } })))
      : o.ev ? addEvent({ ...o.parsed, reminder: reminderFor(o.parsed) }, { date: noDate ? state.today : newDay(), cat })
      : addTask(o.parsed, { date: noDate ? '' : newDay(), cat });
    input.value = ''; options = []; active = -1; paint();
    if (!windowOpen()) input.focus();
    // Cancel in the backup question: nothing was added, so the typed line comes back.
    Promise.resolve(added).then((ok) => { if (!ok && !input.value) { input.value = text; pasted = was; openBar(); refresh(); } });
    return;
  }
  close();
  if (o.kind === 'newquest') { newQuest(o.parsed.title, { ...o.parsed, cat: newFolder(o.parsed) }); return; }
  if (o.kind === 'newevent') { const p = o.parsed; newEvent({ title: p.title, ...p.maybe, date: typedDay(p, newDay(), state.today), ...(p.time ? timeSpan(p.time.start, p.time.minutes) : {}), repeat: p.repeat || '', cat: newFolder(p) }); return; }
  if (o.kind === 'newhabit') { newHabit(o.parsed.title, '', { ...o.parsed, cat: newFolder(o.parsed) }); return; }
  if (o.kind === 'place') {
    set({ openFolder: o.place.id });
    if (phone.matches) showTab('folders', { animate: true });
    else { if (!onScreen('folders')) maximise(null); focusPanel('folders'); }
    return;
  }
  if (o.kind === 'habit') { set({ openFolder: 'habits' }); openHabitEditor(o.goal.id); return; }
  if (o.kind === 'task' && [isQuest, isSubQuest].some((is) => is(o.task, new Map(state.goals.map((g) => [g.id, g]))))) { set({ openFolder: 'quests' }); openQuestEditor(o.task.id); return; }
  // Day stays where it is: new items get the day it shows, and looking something up must not change that.
  if (o.kind === 'event') { openEventEditor(o.event.id, o.on); return; }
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
export function leaveBar() { clear(); foldBar(); }
// Escape or Back deletes the text. A longer one can be brought back.
function clear() {
  const text = input.value, was = pasted;
  close();
  if (text.trim().split(/\s+/).length > 2) showToast('Text deleted', () => { input.value = text; pasted = was; openBar(); refresh(); });
}
function foldBar() { if (input.value || document.activeElement === input) return; bar.classList.remove('open'); openBtn.setAttribute('aria-expanded', 'false'); }

export function renderBar(s) {
  chips.innerHTML = `<button type="button" class="chip" data-nodate aria-pressed="${!noDate}" title="New tasks get this day. Click for no date.">${noDate ? 'no date' : 'for ' + formatHeading(newItemDay(s.selected, s.today))}</button>` +
    '';
  const top = s.folders.filter((x) => !x.parent);
  roots = top.map((x) => ({ id: x.id, html: `<button type="button" class="chip" data-folder="${esc(x.id)}" data-drop="folder" data-folder-id="${esc(x.id)}" title="${esc(x.name)}" aria-pressed="${s.folderFilter === x.id}"><span style="color:${esc(x.color)}">${icon(x.icon, 16)}</span><span class="fn">${esc(x.name)}</span></button>` }));
  fitFolders();
}

/* ---------- the folder filter: the chips that fit, the others behind "+3" ---------- */
const FIELD = 270; // the text field with its icon keeps at least this
const folderPop = document.getElementById('legendPop');
let roots = [], drawn = '', focusOn = ''; // focusOn: the folder whose chip gets the focus after the next redraw
function fitFolders() {
  if (!legend.getClientRects().length) { drawn = ''; return; } // phones have no filter in the bar
  const css = getComputedStyle(bar), help = document.getElementById('helpBtn');
  const room = bar.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - 2 * parseFloat(css.columnGap) - help.offsetWidth - chips.offsetWidth - FIELD;
  const now = JSON.stringify([room, state.folderFilter, roots]);
  if (now === drawn) return; // nothing new: the buttons stay, with their focus
  drawn = now;
  const had = focusOn || (legend.contains(document.activeElement) && document.activeElement.dataset.folder); focusOn = '';
  const label = '<span class="lbl">Folders:</span>', more = (n) => `<button type="button" class="chip" data-morefolders aria-haspopup="dialog" aria-expanded="${!folderPop.hidden}" aria-controls="legendPop" aria-label="${n} more folders">+${n}</button>`;
  legend.innerHTML = label + roots.map((x) => x.html).join('') + more(roots.length);
  const els = [...legend.children], w = (el) => el.getBoundingClientRect().width, gap = parseFloat(getComputedStyle(legend).columnGap);
  const show = fitChips(els.slice(1, -1).map(w), room - (w(els[0]) ? w(els[0]) + gap : 0), { more: w(els.at(-1)), gap, chosen: roots.findIndex((x) => x.id === state.folderFilter) });
  const rest = roots.filter((_, i) => !show.includes(i));
  legend.innerHTML = label + show.map((i) => roots[i].html).join('') + (rest.length ? more(rest.length) : '');
  folderPop.innerHTML = `<p>More folders</p><div>${rest.map((x) => x.html).join('')}</div>`;
  if (!rest.length) folderPop.hidden = true;
  if (had) legend.querySelector(`[data-folder="${CSS.escape(had)}"]`)?.focus({ preventScroll: true });
}
export const foldersOpen = () => !folderPop.hidden && folderPop.getClientRects().length > 0;
const moreBtn = () => legend.querySelector('[data-morefolders]');
function toggleFolders(show) {
  const b = moreBtn(); if (!b) return;
  folderPop.hidden = !show; b.setAttribute('aria-expanded', String(show));
  if (!show) return;
  folderPop.style.right = Math.round(bar.getBoundingClientRect().right - b.getBoundingClientRect().right) + 'px';
  folderPop.querySelector('button').focus();
}
export function closeFolders() { toggleFolders(false); moreBtn()?.focus(); }

// Text in the bar survives the reload for a new version. It stays in this tab only, and only until the page is back.
const KEPT = 'tm2.bar';
export function keepBarText() { try { if (input.value.trim()) sessionStorage.setItem(KEPT, input.value); } catch {} }
function textBack() {
  let text = '';
  try { text = sessionStorage.getItem(KEPT) || ''; sessionStorage.removeItem(KEPT); } catch {}
  if (!text) return;
  input.value = text;
  bar.classList.add('open'); openBtn.setAttribute('aria-expanded', 'true');
}

export function initBar() {
  textBack();
  input.addEventListener('input', refresh);
  input.addEventListener('paste', (e) => {
    const lines = splitLines(e.clipboardData?.getData('text/plain') || ''), other = input.value.slice(0, input.selectionStart) + input.value.slice(input.selectionEnd);
    if (lines.length < 2 || lines.length > 100 || other.trim()) return; // as usual: one line
    e.preventDefault();
    input.value = lines.join(' '); pasted = { value: input.value, lines };
    refresh();
  });
  input.addEventListener('keydown', (e) => {
    const closed = !options.length && input.value.trim(); // text, but the list was closed: show it again first
    if (e.key === 'ArrowDown') { e.preventDefault(); if (closed) refresh(); else move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (closed) refresh(); else move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (closed) refresh(); else if (active >= 0) choose(active); }
    // Escape closes the list and keeps the text; the second one clears it. app.js leaves the panels alone then.
    else if (e.key === 'Escape') { e.preventDefault(); if (options.length) closeList(); else clear(); }
  });
  list.addEventListener('mousedown', (e) => { const li = e.target.closest('.opt'); if (li) { e.preventDefault(); choose(+li.dataset.i); } });
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) { options = []; paint(); foldBar(); } }, 100));
  openBtn.addEventListener('click', openBar);
  // a tap anywhere outside the bar folds it back to the icon (when nothing is typed). Not a tap on Undo: folding moves
  // the message, and the tap would miss the button.
  document.getElementById('toast').addEventListener('mousedown', (e) => { if (document.activeElement === input) e.preventDefault(); });
  document.addEventListener('pointerdown', (e) => { if (bar.classList.contains('open') && !input.value && !e.target.closest('#cmdbar, #toast')) { input.blur(); options = []; paint(); bar.classList.remove('open'); openBtn.setAttribute('aria-expanded', 'false'); } });
  chips.addEventListener('click', (e) => {
    if (e.target.closest('[data-clear]')) set({ folderFilter: '' });
    else if (e.target.closest('[data-nodate]')) { noDate = !noDate; renderBar(state); if (input.value) { build(input.value); paint(); } input.focus(); }
  });
  const pick = (e) => {
    if (e.target.closest('[data-morefolders]')) { toggleFolders(folderPop.hidden); return; }
    const b = e.target.closest('[data-folder]'); if (!b) return;
    toggleFolders(false);
    focusOn = b.dataset.folder;
    set({ folderFilter: state.folderFilter === b.dataset.folder ? '' : b.dataset.folder });
  };
  legend.addEventListener('click', pick);
  folderPop.addEventListener('click', pick);
  document.addEventListener('pointerdown', (e) => { if (!folderPop.hidden && !e.target.closest('#legendPop, [data-morefolders]')) toggleFolders(false); });
  new ResizeObserver(fitFolders).observe(bar);
  document.fonts?.ready.then(() => { drawn = ''; fitFolders(); });
}
