// Folders panel (Phase 4): the desktop of folders, and a window for a folder, Inbox, Done, Trash or Settings.
// Folders are v1's categories (meta/categories); v2 adds `parent` (sub-folders, up to 3 levels) and `icon`.
// Every change here has Undo (message for 5 s, or Ctrl+Z), except "Delete forever", which asks first.
import { state, set, loadPrefs } from './state.js?v=1.0.1';
import { purge, purgeEvents, exportBackup, setSetting, applyTheme } from './sync.js?v=1.0.1';
import { changeFolders, restore, restoreEvent, importData } from './actions.js?v=1.0.1';
import { formatDay, isActive, isOverdue, isDueSoon, progressOf, stepsOf, repeatLabel, newId, ymd } from './model.js?v=1.0.1';
import { icon, FOLDER_ICONS } from './icons.js?v=1.0.1';
import { showToast } from './toast.js?v=1.0.1';
import { startTour, account } from './help.js?v=1.0.1';
import { ask } from './ui.js?v=1.0.1';
import { wasDragging, setFolderDrop } from './dnd.js?v=1.0.1';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
// Folder colours: no status hues (red, yellow, green, blue mean status).
export const COLORS = [['#8B7CF6', 'violet'], ['#22C3E6', 'cyan'], ['#D8B98A', 'sand'], ['#C792EA', 'lilac'], ['#8FA8C8', 'steel'], ['#C9D4DA', 'silver']];
const PALETTE = COLORS.map((c) => c[0]);
const PRESET = { work: '#8B7CF6', uni: '#22C3E6', personal: '#D8B98A' };
const MAX_DEPTH = 2; // 0 = top level → 3 levels

const folderById = (id) => state.folders.find((f) => f.id === id);
const childrenOf = (id) => state.folders.filter((f) => (f.parent || '') === (id || ''));
const depthOf = (id) => { let d = 0, f = folderById(id); while (f && f.parent) { f = folderById(f.parent); d++; } return d; };
const heightOf = (id) => 1 + Math.max(0, ...childrenOf(id).map((f) => heightOf(f.id)));
const descendants = (id) => childrenOf(id).flatMap((f) => [f.id, ...descendants(f.id)]);
const isInside = (id, anc) => { let f = folderById(id); while (f) { if (f.id === anc) return true; f = folderById(f.parent); } return false; };
const canNest = (id, into) => !into || (!(id && isInside(into, id)) && depthOf(into) + (id ? heightOf(id) : 1) <= MAX_DEPTH);
const pathOf = (id) => { const out = []; let f = folderById(id); while (f) { out.unshift(f); f = folderById(f.parent); } return out; };
const openIn = (id) => { const ids = new Set([id, ...descendants(id)]); return state.tasks.filter((t) => isActive(t) && !t.parent && ids.has(t.cat)).length; };
export const folderDisplay = () => loadPrefs().folderDisplay || 'icon';

/* ---------- desktop ---------- */
function tile(f) {
  const on = state.openFolder === f.id || (state.openFolder && isInside(state.openFolder, f.id));
  return `<button type="button" class="dicon" data-openfolder="${esc(f.id)}" data-drag-folder="${esc(f.id)}" data-drop="folder" data-folder-id="${esc(f.id)}" aria-pressed="${!!on}">
    <span style="color:${esc(f.color)}">${icon(f.icon, 32)}</span><span class="nm">${esc(f.name)}</span><span class="cnt">${openIn(f.id)} open</span></button>`;
}
// The Folders "PC screen" (Figma, desktop A): folders down the left (Inbox, the folders, New folder), Settings / Done /
// Trash down the right, centred on the folder column, and the open window in between.
const PITCH = 72; // height of one desktop icon + gap
function desktop(win) {
  const inbox = state.tasks.filter((t) => isActive(t) && !t.parent && !folderById(t.cat)).length;
  const sysBtn = (id, ic, label, extra = '', cnt = '') => `<button type="button" class="dicon" data-openfolder="${id}" ${extra} aria-pressed="${state.openFolder === id}"><span>${icon(ic, 32)}</span><span class="nm">${label}</span>${cnt}</button>`;
  const left = [
    `<button type="button" class="dicon" data-openfolder="inbox" data-drop="folder" data-folder-id="" aria-pressed="${state.openFolder === 'inbox'}"><span>${icon('inbox', 32)}</span><span class="nm">Inbox</span><span class="cnt">${inbox} open</span></button>`,
    ...childrenOf('').map(tile),
    `<button type="button" class="dicon" data-newfolder=""><span>${icon('plus', 32)}</span><span class="nm">New folder</span></button>`,
  ];
  const shift = Math.max(0, ((left.length - 3) * PITCH) / 2);
  const t = trashCount();
  return `<div class="desk${win ? ' has-win' : ''}" data-drop="root">
    <div class="dcol dleft" aria-label="Folders">${left.join('')}</div>
    <div class="dmid">${win || ''}</div>
    <div class="dcol dsys" style="--shift:${shift}px" aria-label="System">${sysBtn('settings', 'gear', 'Settings')}${sysBtn('done', 'checkbox', 'Done', 'data-drop="done"')}${sysBtn('trash', 'trash', 'Trash', 'data-drop="trash"', t ? `<span class="cnt">${t}</span>` : '')}</div>
  </div>`;
}
const trashCount = () => state.tasks.filter((t) => t.status === 'deleted').length + state.events.filter((e) => e.status === 'deleted').length;

/* ---------- windows ---------- */
// Path "Folders › Work › Clients": every part opens that folder and takes drops.
function head(title, ic, color, f) {
  const crumbs = f ? pathOf(f.id).slice(0, -1).map((p) => `<span class="sep">›</span><button type="button" class="crumb" data-openfolder="${esc(p.id)}" data-drop="folder" data-folder-id="${esc(p.id)}">${esc(p.name)}</button>`).join('') : '';
  return `<div class="whead"><nav class="path" aria-label="Folder path"><button type="button" class="crumb" data-closefolder data-drop="root">Folders</button>${crumbs}<span class="sep">›</span>
      <span class="here"${color ? ` style="color:${esc(color)}"` : ''}>${icon(ic, 16)}</span><h3>${esc(title)}</h3></nav><span class="grow"></span>
    <span class="dock"><button type="button" class="btn icon" data-openfolder="done" data-drop="done" aria-label="Done" title="Done">${icon('checkbox', 16)}</button>
    <button type="button" class="btn icon" data-openfolder="trash" data-drop="trash" aria-label="Trash" title="Trash">${icon('trash', 16)}</button>
    <button type="button" class="btn icon" data-closefolder aria-label="Close" title="Close (Esc)">${icon('close', 16)}</button></span></div>`;
}
function statusIc(t) {
  if (t.status === 'done') return ['done', 'ok'];
  if (isOverdue(t, state.today)) return ['overdue', 'overdue'];
  if (t.due) return ['deadline', isDueSoon(t, state.today) ? 'soon' : ''];
  return ['task', 'muted'];
}
function taskRow(t, depth = 0, { when } = {}) {
  const [ic, cls] = statusIc(t);
  const day = t.due || t.date;
  const p = progressOf(t, state.tasks);
  const info = [t.repeat && `${icon('repeat', 16)}${esc(repeatLabel(t.repeat))}`, p.all && `${p.done}/${p.all} steps`].filter(Boolean).join(' · ');
  const whenText = when != null ? when : day ? (t.due ? 'due ' : '') + formatDay(day, state.today) : '';
  const wcls = when != null ? '' : isOverdue(t, state.today) ? 'overdue' : t.due && isDueSoon(t, state.today) ? 'soon' : '';
  return `<li class="row wrow${t.status === 'done' ? ' done' : ''}${depth ? ' step' : ''}" data-drag-id="${esc(t.id)}" data-open="${esc(t.id)}" style="--depth:${depth}" tabindex="0" data-kbclick>
    <button type="button" class="check ${cls}" data-toggle="${esc(t.id)}" aria-label="${t.status === 'done' ? 'Reopen' : 'Complete'} “${esc(t.title)}”">${icon(ic, 16)}</button>
    <span class="title">${esc(t.title)}</span><span class="wc ${wcls}">${whenText}</span><span class="wc wi">${info}</span></li>`;
}
function withSteps(t, depth, showDone, out) {
  out.push(taskRow(t, depth));
  if (depth < 3) stepsOf(t.id, state.tasks).filter((s) => s.status !== 'deleted' && (showDone || s.status !== 'done')).sort((a, b) => a.order - b.order).forEach((s) => withSteps(s, depth + 1, showDone, out));
}
function folderWindow(id) {
  const f = id === 'inbox' ? null : folderById(id);
  if (id !== 'inbox' && !f) return '';
  const showDone = state.showFolderDone;
  const inThis = (t) => (f ? t.cat === f.id : !folderById(t.cat)) && (!t.parent || !state.tasks.some((x) => x.id === t.parent && x.status !== 'deleted'));
  const main = state.tasks.filter((t) => inThis(t) && t.status !== 'deleted' && (showDone || t.status !== 'done'))
    .sort((a, b) => (a.status === 'done') - (b.status === 'done') || a.order - b.order);
  const done = state.tasks.filter((t) => inThis(t) && t.status === 'done').length;
  const subs = f ? childrenOf(f.id) : [];
  const rows = [];
  main.forEach((t) => withSteps(t, 0, showDone, rows));
  const open = main.filter((t) => t.status === 'active').length;
  const subRows = subs.map((s) => `<li class="row wrow sub" tabindex="0" data-kbclick data-openfolder="${esc(s.id)}" data-drag-folder="${esc(s.id)}" data-drop="folder" data-folder-id="${esc(s.id)}">
      <span class="check" style="color:${esc(s.color)}">${icon(s.icon, 16)}</span><span class="title"><b>${esc(s.name)}</b></span><span class="wc"></span><span class="wc wi">${openIn(s.id)} open</span></li>`).join('');
  return `<div class="win" data-drop="folder" data-folder-id="${f ? esc(f.id) : ''}">${head(f ? f.name : 'Inbox', f ? f.icon : 'inbox', f && f.color, f)}
    <div class="wbar"><span class="wsum">${plural(open, 'open task')}${subs.length ? ` · ${plural(subs.length, 'folder')}` : ''}</span><span class="grow"></span>
      ${f && depthOf(f.id) < MAX_DEPTH ? `<button type="button" class="chip" data-newfolder="${esc(f.id)}">${icon('plus', 12)}Folder</button>` : ''}
      ${f ? `<button type="button" class="chip" data-editfolder="${esc(f.id)}">Edit</button>` : ''}
      ${done ? `<button type="button" class="chip" data-folderdone aria-pressed="${showDone}">${showDone ? 'Hide done' : `Show done (${done})`}</button>` : ''}</div>
    <ul class="rows wrows">${subRows}${rows.join('')}</ul>
    ${!rows.length && !subs.length ? `<p class="empty">${f ? 'This folder is empty.' : 'Nothing without a folder.'}</p>` : ''}</div>`;
}
function doneWindow() {
  const list = state.tasks.filter((t) => t.status === 'done').sort((a, b) => b.closedAt - a.closedAt).slice(0, 200);
  return `<div class="win" data-drop="done">${head('Done', 'checkbox', '', null)}
    <div class="wbar"><span class="wsum">${list.length ? `${plural(list.length, 'task')}, newest first` : 'Nothing done yet.'}</span></div>
    <ul class="rows wrows">${list.map((t) => taskRow(t, 0, { when: t.closedAt ? 'done ' + formatDay(ymd(new Date(t.closedAt)), state.today) : 'done' })).join('')}</ul></div>`;
}
function trashWindow() {
  const items = [
    ...state.tasks.filter((t) => t.status === 'deleted').map((t) => ({ kind: 'task', id: t.id, title: t.title, at: t.closedAt || t.updated, ic: t.due ? 'deadline' : 'task' })),
    ...state.events.filter((e) => e.status === 'deleted').map((e) => ({ kind: 'event', id: e.id, title: e.title, at: e.updated, ic: e.type })),
  ].sort((a, b) => b.at - a.at);
  return `<div class="win" data-drop="trash">${head('Trash', 'trash', '', null)}
    <div class="wbar"><span class="wsum">${items.length ? `${plural(items.length, 'deleted item')}` : 'Trash is empty.'}</span><span class="grow"></span>
      ${items.length ? '<button type="button" class="chip danger" data-emptytrash>Empty trash</button>' : ''}</div>
    <ul class="rows wrows">${items.map((x) => `<li class="row wrow"><span class="check muted">${icon(x.ic, 16)}</span><span class="title">${esc(x.title)}</span>
      <span class="wc">${x.at ? 'deleted ' + formatDay(ymd(new Date(x.at)), state.today) : ''}</span>
      <button type="button" class="chip" data-restore="${esc(x.id)}" data-kind="${x.kind}">Restore</button>
      <button type="button" class="chip danger" data-forever="${esc(x.id)}" data-kind="${x.kind}">Delete forever</button></li>`).join('')}</ul></div>`;
}
const oldColours = () => state.folders.filter((f) => !PALETTE.includes(String(f.color).toUpperCase()));
function settingsWindow() {
  const p = loadPrefs();
  const seg = (name, val, opts) => `<div class="seg" role="radiogroup" aria-label="${name}">${opts.map(([v, l]) =>
    `<button type="button" role="radio" data-pref="${name}" data-val="${v}" aria-checked="${val === v}" aria-selected="${val === v}">${l}</button>`).join('')}</div>`;
  const old = oldColours();
  return `<div class="win">${head('Settings', 'gear', '', null)}
    <div class="sets">
      <section><h4>Look</h4>
        <div class="set"><span>Theme</span>${seg('theme', p.theme || 'teal', [['teal', 'Teal'], ['taskos', 'TASK-OS']])}</div>
        <div class="set"><span>Show folder as</span>${seg('folderDisplay', p.folderDisplay || 'icon', [['icon', 'Icon'], ['colour', 'Colour']])}</div>
        <div class="set"><span>Folder colours</span>${old.length
          ? `<span class="muted">${plural(old.length, 'folder')} still ${old.length === 1 ? 'uses' : 'use'} v1 colours</span><button type="button" class="btn" data-palette>Switch to the v2 colours</button>`
          : '<span class="muted">All folders use the v2 colours</span>'}</div>
        <p class="note">Theme and “Show folder as” follow your account to every device.</p></section>
      <section><h4>Reminders</h4>
        <div class="set"><span>Deadlines</span>${seg('deadlineReminder', p.deadlineReminder || '1440', [['off', 'No reminder'], ['0', 'Same day 09:00'], ['1440', '1 day before']])}</div>
        <div class="set"><span>Notifications</span>${!('Notification' in window) ? '<span class="muted">not supported in this browser</span>'
          : Notification.permission === 'granted' ? '<span class="muted">allowed on this device</span>'
          : Notification.permission === 'denied' ? '<span class="muted">blocked — allow them in the browser’s site settings</span>'
          : '<button type="button" class="btn" data-notify>Allow on this device</button>'}</div>
        <p class="note">Reminders work while v2 is open in a tab; anything that fires while it is closed shows up as missed. Set one per task, event or habit in its editor.</p></section>
      <section><h4>Backup</h4>
        <div class="set"><span>Your data</span><button type="button" class="btn" data-export>Export (.json)</button><button type="button" class="btn" data-import>Import (.json)</button>
          <input type="file" id="importFile" accept=".json,application/json" hidden></div>
        <p class="note">Import adds what is not in your list yet (v1 and v2 backups). Nothing is overwritten.</p></section>
      <section><h4>Help</h4>
        <div class="set"><span>Tour</span><button type="button" class="btn" data-replaytour>Replay the tour</button></div></section>
      <section><h4>Account</h4>
        <div class="set"><span>${state.demo ? 'Demo' : 'Signed in'}</span><span class="muted">${esc(account.email || (state.demo ? 'example data, nothing is saved' : ''))}</span>
          ${account.signOut ? '<button type="button" class="btn danger" data-signout>Sign out</button>' : ''}</div></section>
    </div></div>`;
}

export function renderFolders(s) {
  const el = document.getElementById('p-folders');
  if (el.querySelector('#importFile:focus')) return; // the file picker is open
  const keep = el.querySelector('.wrows, .sets')?.scrollTop || 0;
  const o = s.openFolder;
  const win = !o ? '' : o === 'done' ? doneWindow() : o === 'trash' ? trashWindow() : o === 'settings' ? settingsWindow() : folderWindow(o);
  const body = desktop(win);
  el.innerHTML = `<div class="phead"><h2 id="h-folders">Folders</h2><span class="grow"></span>
      <span class="sync">${icon('cloud', 16)}<span>${esc(s.sync)}</span></span></div><div class="pbody">${body}</div>`;
  const w = el.querySelector('.wrows, .sets'); if (w) w.scrollTop = keep;
}

/* ---------- folder list edits (all with Undo) ---------- */
// Put folder `f` (a copy) into `list` under `parent` at position `pos` among its siblings (end if beyond).
function place(list, f, parent, pos = Infinity) {
  const out = list.filter((x) => x.id !== f.id);
  const g = { ...f, parent: parent || '' };
  const sibs = out.filter((x) => (x.parent || '') === g.parent);
  const at = pos < sibs.length ? out.indexOf(sibs[Math.max(0, pos)]) : sibs.length ? out.indexOf(sibs[sibs.length - 1]) + 1 : out.length;
  out.splice(at, 0, g);
  return out;
}
function nestFolder(id, into) {
  const f = folderById(id); if (!f || !canNest(id, into)) return;
  const list = place(state.folders.map((x) => ({ ...x })), f, into);
  changeFolders(list, into ? `Moved folder “${f.name}” into ${folderById(into).name}` : `Moved folder “${f.name}” to the top level`);
}
async function deleteFolder(id) {
  const f = folderById(id); if (!f) return;
  const ids = [id, ...descendants(id)];
  const inside = state.tasks.filter((t) => ids.includes(t.cat) && t.status !== 'deleted');
  const evs = state.events.filter((e) => ids.includes(e.cat) && e.status !== 'deleted');
  const target = f.parent || '';
  const where = target ? folderById(target).name : 'Inbox';
  let mode = 'move';
  if (inside.length || evs.length || ids.length > 1) {
    const what = [inside.length && plural(inside.filter((t) => !t.parent).length, 'task'), evs.length && plural(evs.length, 'event'), ids.length > 1 && plural(ids.length - 1, 'folder')].filter(Boolean).join(', ');
    const keep = target ? `Keep contents: they move into ${where}.` : 'Keep contents: tasks move to Inbox, folders to the top level.';
    mode = await ask({
      title: `Delete folder “${f.name}”?`, text: `It holds ${what}.\n${keep}\nDelete everything: all of it goes to Trash.`,
      buttons: [{ label: 'Keep contents', value: 'move', kind: 'primary' }, { label: 'Delete everything', value: 'all', kind: 'danger' }],
    });
    if (!mode) return;
  }
  const now = Date.now();
  let list, tasks, events, msg;
  if (mode === 'move') {
    list = state.folders.filter((x) => x.id !== id).map((x) => (x.parent === id ? { ...x, parent: target } : { ...x }));
    tasks = state.tasks.filter((t) => t.cat === id).map((t) => ({ ...t, cat: target, updated: now }));
    events = state.events.filter((e) => e.cat === id).map((e) => ({ ...e, cat: target, updated: now }));
    msg = `Folder “${f.name}” deleted · contents kept in ${where}`;
  } else {
    list = state.folders.filter((x) => !ids.includes(x.id)).map((x) => ({ ...x }));
    tasks = inside.map((t) => ({ ...t, status: 'deleted', closedAt: now, updated: now }));
    events = evs.map((e) => ({ ...e, status: 'deleted', updated: now }));
    msg = `Folder “${f.name}” and its contents moved to Trash`;
  }
  dlg().hidden = true;
  if (ids.includes(state.openFolder)) set({ openFolder: target });
  if (ids.includes(state.folderFilter)) set({ folderFilter: '' });
  changeFolders(list, msg, { tasks, events });
}
// v1 folders keep their old colours until switched here (v1 shows the new colours too).
function switchPalette() {
  const list = state.folders.map((f) => ({ ...f }));
  let next = 3;
  const colourOf = {};
  list.filter((f) => !f.parent).forEach((f) => {
    colourOf[f.id] = PRESET[f.id] || (PALETTE.includes(String(f.color).toUpperCase()) ? f.color : PALETTE[next++ % PALETTE.length]);
  });
  const rootOf = (f) => { let r = f; while (r.parent) r = list.find((x) => x.id === r.parent) || { parent: '' }; return r; };
  list.forEach((f) => { f.color = colourOf[rootOf(f).id] || f.color; });
  changeFolders(list, 'Folders now use the v2 colours');
}

/* ---------- new / edit folder dialog ---------- */
const dlg = () => document.getElementById('folderDlg');
let editing = null; // { id, parent, pos, icon, color, origColor }
function openFolderDialog({ id = '', parent = '' } = {}) {
  const f = id ? folderById(id) : null;
  const par = f ? f.parent || '' : parent;
  const sibs = childrenOf(par);
  editing = {
    id, parent: par, pos: f ? sibs.indexOf(f) : sibs.length,
    icon: f ? f.icon : par ? folderById(par).icon : 'folder',
    color: f ? f.color : par ? folderById(par).color : PALETTE[childrenOf('').length % PALETTE.length],
  };
  editing.origColor = editing.color;
  const d = dlg();
  d.querySelector('h2').textContent = f ? 'Edit folder' : par ? `New folder in ${folderById(par).name}` : 'New folder';
  d.querySelector('#fdName').value = f ? f.name : '';
  d.querySelector('[data-fdelete]').hidden = !f;
  paintChoices();
  d.hidden = false;
  d.querySelector('#fdName').focus();
}
function paintChoices() {
  const d = dlg();
  const options = [['', 'Top level'], ...state.folders.filter((x) => x.id !== editing.id && canNest(editing.id, x.id))
    .map((x) => [x.id, '— '.repeat(depthOf(x.id)) + x.name])];
  d.querySelector('#fdParent').innerHTML = options.map(([v, l]) => `<option value="${esc(v)}"${v === editing.parent ? ' selected' : ''}>${esc(l)}</option>`).join('');
  const sibs = childrenOf(editing.parent).filter((x) => x.id !== editing.id);
  const n = sibs.length + 1;
  editing.pos = Math.max(0, Math.min(editing.pos, n - 1));
  d.querySelector('#fdPos').textContent = `${editing.pos + 1} of ${n}`;
  d.querySelector('[data-fup]').disabled = editing.pos === 0;
  d.querySelector('[data-fdown]').disabled = editing.pos >= n - 1;
  d.querySelector('#fdIcons').innerHTML = Object.entries(FOLDER_ICONS).map(([k, [label]]) =>
    `<button type="button" class="ipick" data-icon-pick="${k}" aria-pressed="${editing.icon === k}" title="${label}" aria-label="${label}" style="color:${editing.icon === k ? esc(editing.color) : 'var(--muted)'}">${icon(k, 20)}</button>`).join('');
  const cols = [...COLORS];
  if (!PALETTE.includes(String(editing.origColor).toUpperCase())) cols.push([editing.origColor, 'current (v1) colour']);
  d.querySelector('#fdColors').innerHTML = cols.map(([c, n]) => `<button type="button" class="cpick" data-color-pick="${esc(c)}" aria-pressed="${editing.color === c}" aria-label="${n}" title="${n}" style="background:${esc(c)}"></button>`).join('');
}
function saveFolder() {
  const d = dlg();
  const name = d.querySelector('#fdName').value.trim().slice(0, 40);
  if (!name) { d.querySelector('#fdName').focus(); d.querySelector('#fdName').setAttribute('aria-invalid', 'true'); return; }
  d.querySelector('#fdName').removeAttribute('aria-invalid');
  const old = editing.id ? folderById(editing.id) : null;
  const f = { ...(old || { id: 'c' + newId() }), name, icon: editing.icon, color: editing.color };
  let list = place(state.folders.map((x) => ({ ...x })), f, editing.parent, editing.pos);
  if (old && old.color !== f.color) { // sub-folders that had the old colour follow
    const sub = new Set(descendants(f.id));
    list = list.map((x) => (sub.has(x.id) && x.color === old.color ? { ...x, color: f.color } : x));
  }
  d.hidden = true;
  changeFolders(list, old ? `Folder “${name}” saved` : `Folder “${name}” created`);
}

/* ---------- import ---------- */
async function importFile(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { data = null; }
  const rep = data && importData(data, PALETTE);
  if (!rep) { await ask({ title: 'Not a backup file', text: 'Use a .json file made with Export in v1 or v2.', buttons: [{ label: 'OK', value: 1, kind: 'primary' }], cancel: null }); return; }
  const lines = [`${plural(rep.inFile, 'task')} in the file: ${rep.added} added, ${rep.skipped} already in your list, ${rep.rejected.length} rejected.`];
  if (rep.events) lines.push(`${plural(rep.events, 'event')} added.`);
  if (rep.folders) lines.push(`${plural(rep.folders, 'new folder')} created.`);
  if (rep.goals) lines.push(`${plural(rep.goals, 'goal')} added (quests' details and habits).`);
  if (rep.rejected.length) lines.push('Rejected: ' + rep.rejected.slice(0, 6).join('; ') + (rep.rejected.length > 6 ? ` …and ${rep.rejected.length - 6} more` : ''));
  await ask({ title: `Import report · ${file.name}`, text: lines.join('\n'), buttons: [{ label: 'OK', value: 1, kind: 'primary' }], cancel: null });
}

export function initFolders() {
  applyTheme();
  setFolderDrop((id, target) => { if (target.kind === 'nest') nestFolder(id, target.into); else if (target.kind === 'trash') deleteFolder(id); });
  const panel = document.getElementById('p-folders');
  panel.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-openfolder], [data-newfolder], [data-editfolder], [data-closefolder], [data-folderdone], [data-restore], [data-forever], [data-emptytrash], [data-pref], [data-export], [data-import], [data-palette], [data-replaytour], [data-signout], [data-notify]');
    if (!b) return;
    e.stopPropagation();
    if (wasDragging()) return;
    if (b.dataset.openfolder != null) set({ openFolder: b.dataset.openfolder, showFolderDone: false });
    else if (b.dataset.newfolder != null) openFolderDialog({ parent: b.dataset.newfolder });
    else if (b.dataset.editfolder) openFolderDialog({ id: b.dataset.editfolder });
    else if (b.hasAttribute('data-closefolder')) set({ openFolder: '' });
    else if (b.hasAttribute('data-folderdone')) set({ showFolderDone: !state.showFolderDone });
    else if (b.dataset.restore) (b.dataset.kind === 'event' ? restoreEvent : restore)(b.dataset.restore);
    else if (b.dataset.forever) {
      const isEv = b.dataset.kind === 'event';
      const x = (isEv ? state.events : state.tasks).find((y) => y.id === b.dataset.forever); if (!x) return;
      const ok = await ask({ title: 'Delete forever?', text: `“${x.title}” will be removed for good. This cannot be undone.`, buttons: [{ label: 'Delete forever', value: 1, kind: 'danger' }] });
      if (ok) { (isEv ? purgeEvents : purge)([x.id]); showToast(`“${x.title}” deleted forever`); }
    } else if (b.hasAttribute('data-emptytrash')) {
      const ts = state.tasks.filter((t) => t.status === 'deleted').map((t) => t.id);
      const es = state.events.filter((x) => x.status === 'deleted').map((x) => x.id);
      const n = ts.length + es.length;
      const ok = n && await ask({ title: 'Empty the trash?', text: `${plural(n, 'item')} will be removed for good. This cannot be undone.`, buttons: [{ label: 'Empty trash', value: 1, kind: 'danger' }] });
      if (ok) { if (ts.length) purge(ts); if (es.length) purgeEvents(es); showToast(`${plural(n, 'item')} deleted forever`); }
    } else if (b.dataset.pref) setSetting(b.dataset.pref, b.dataset.val);
    else if (b.hasAttribute('data-palette')) switchPalette();
    else if (b.hasAttribute('data-export')) exportBackup();
    else if (b.hasAttribute('data-import')) panel.querySelector('#importFile').click();
    else if (b.hasAttribute('data-notify')) Notification.requestPermission().then(() => set({}));
    else if (b.hasAttribute('data-replaytour')) startTour();
    else if (b.hasAttribute('data-signout') && account.signOut) account.signOut();
  }, true);
  panel.addEventListener('change', (e) => { if (e.target.id === 'importFile') { const f = e.target.files[0]; e.target.value = ''; if (f) importFile(f); } });

  const d = dlg();
  d.addEventListener('click', (e) => {
    if (e.target === d) { d.hidden = true; return; }
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.iconPick) { editing.icon = b.dataset.iconPick; paintChoices(); }
    else if (b.dataset.colorPick) { editing.color = b.dataset.colorPick; paintChoices(); }
    else if (b.hasAttribute('data-fup')) { editing.pos--; paintChoices(); }
    else if (b.hasAttribute('data-fdown')) { editing.pos++; paintChoices(); }
    else if (b.hasAttribute('data-fsave')) saveFolder();
    else if (b.hasAttribute('data-fcancel')) d.hidden = true;
    else if (b.hasAttribute('data-fdelete')) deleteFolder(editing.id);
  });
  d.querySelector('[data-fup]').innerHTML = icon('left', 16);
  d.querySelector('[data-fdown]').innerHTML = icon('right', 16);
  d.querySelector('#fdParent').addEventListener('change', (e) => { editing.parent = e.target.value; editing.pos = Infinity; paintChoices(); });
  d.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'fdName') { e.preventDefault(); saveFolder(); }
    if (e.key === 'Escape') { e.stopPropagation(); d.hidden = true; }
  });
}
// The command bar presets the open folder for new tasks.
export const presetFolder = () => (state.openFolder && folderById(state.openFolder) ? state.openFolder : '');
