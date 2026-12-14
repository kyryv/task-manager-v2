// One bar for adding and searching (Ctrl+K). Phase 1: search and "go to"; adding arrives in Phase 2.
import { state, set } from './state.js?v=0.2.0';
import { formatHeading, formatDay, isOverdue, isDueSoon } from './model.js?v=0.2.0';
import { icon } from './icons.js?v=0.2.0';
import { selectDay } from './panels.js?v=0.2.0';
import { showToast } from './toast.js?v=0.2.0';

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
  if (t.due) return `<span class="${isDueSoon(t, state.today) ? 'soon' : ''}">${icon('deadline', 16)}</span>`;
  return `<span class="muted">${icon('task', 16)}</span>`;
}

function build(q) {
  const text = q.trim();
  options = [];
  if (!text) return;
  const low = text.toLowerCase();
  options.push({ kind: 'create', html: `<span class="muted">${icon('plus', 16)}</span><span class="t">Add “${esc(text)}”</span><span class="m">Adding arrives in Phase 2</span>`, disabled: true });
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
    const s = o.kind === 'create' ? 'Create' : o.kind === 'task' ? 'Matches' : 'Go to';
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
  close();
  if (o.kind === 'task') {
    const t = o.task, when = t.date || t.due;
    if (when) selectDay(when);
    else { const f = folderOf(t.cat); showToast(`“${t.title}” has no date — it lives in ${f ? f.name : 'Inbox'}.`); }
  } else if (o.kind === 'folder') set({ folderFilter: o.folder.id });
}
export function close() { options = []; active = -1; input.value = ''; paint(); input.blur(); }
export function focusBar() { input.focus(); input.select(); }

export function renderBar(s) {
  const f = folderOf(s.folderFilter);
  chips.innerHTML = `<span class="chip">for ${formatHeading(s.selected)}</span>` +
    (f ? `<button type="button" class="chip" data-clear title="Show all folders">in ${esc(f.name)} ${icon('close', 12)}</button>` : '<span class="chip">in All folders</span>');
  const top = s.folders.filter((x) => !x.parent);
  legend.innerHTML = `<span class="lbl">Folders:</span>` + top.map((x) =>
    `<button type="button" class="chip" data-folder="${esc(x.id)}" aria-pressed="${s.folderFilter === x.id}"><span style="color:${esc(x.color)}">${icon(x.icon, 16)}</span>${esc(x.name)}</button>`).join('');
}

export function initBar() {
  input.addEventListener('input', () => { build(input.value); active = options.findIndex((o) => !o.disabled); paint(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (active >= 0) choose(active); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  list.addEventListener('mousedown', (e) => { const li = e.target.closest('.opt'); if (li) { e.preventDefault(); choose(+li.dataset.i); } });
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input) { options = []; paint(); } }, 100));
  chips.addEventListener('click', (e) => { if (e.target.closest('[data-clear]')) set({ folderFilter: '' }); });
  legend.addEventListener('click', (e) => { const b = e.target.closest('[data-folder]'); if (b) set({ folderFilter: state.folderFilter === b.dataset.folder ? '' : b.dataset.folder }); });
}
