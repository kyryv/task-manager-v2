// Folders panel (Phase 4): the desktop of folders, and a window for a folder, Inbox, Done, Trash or Settings.
// Folders are v1's categories (meta/categories); v2 adds `parent` (sub-folders, up to 3 levels) and `icon`.
import { state, set, loadPrefs, savePrefs } from './state.js?v=0.5.0';
import { setFolders, apply, purge, exportBackup } from './sync.js?v=0.5.0';
import { formatDay, isActive, isOverdue, isDueSoon, progressOf, stepsOf, repeatLabel, newId, openTasksIn } from './model.js?v=0.5.0';
import { icon, FOLDER_ICONS } from './icons.js?v=0.5.0';
import { showToast } from './toast.js?v=0.5.0';
import { startTour, account } from './help.js?v=0.5.0';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLORS = [['#8B7CF6', 'violet'], ['#22C3E6', 'cyan'], ['#D8B98A', 'sand'], ['#C792EA', 'lilac'], ['#8FA8C8', 'steel'], ['#C9D4DA', 'silver']];
const folderById = (id) => state.folders.find((f) => f.id === id);
const childrenOf = (id) => state.folders.filter((f) => (f.parent || '') === (id || ''));
const depthOf = (f) => { let d = 0, p = f; while (p && p.parent) { p = folderById(p.parent); d++; } return d; };
export const folderDisplay = () => loadPrefs().folderDisplay || 'icon';

/* ---------- desktop ---------- */
function tile(f) {
  return `<button type="button" class="dicon" data-openfolder="${esc(f.id)}"><span style="color:${esc(f.color)}">${icon(f.icon, 32)}</span><span>${esc(f.name)}</span><span class="cnt">${openTasksIn(f.id, state.tasks)} open</span></button>`;
}
function desktop() {
  const inbox = state.tasks.filter((t) => isActive(t) && !t.parent && !folderById(t.cat)).length;
  return `<div class="desk">${childrenOf('').map(tile).join('')}
    <button type="button" class="dicon" data-openfolder="inbox"><span>${icon('inbox', 32)}</span><span>Inbox</span><span class="cnt">${inbox} open</span></button>
    <button type="button" class="dicon" data-newfolder=""><span>${icon('plus', 32)}</span><span>New folder</span></button>
    <button type="button" class="dicon" data-openfolder="settings"><span>${icon('gear', 32)}</span><span>Settings</span></button>
    <button type="button" class="dicon" data-openfolder="done"><span>${icon('checkbox', 32)}</span><span>Done</span></button>
    <button type="button" class="dicon" data-openfolder="trash"><span>${icon('trash', 32)}</span><span>Trash</span></button></div>`;
}

/* ---------- windows ---------- */
function statusIc(t) {
  if (t.status === 'done') return ['done', 'ok'];
  if (isOverdue(t, state.today)) return ['overdue', 'overdue'];
  if (t.due) return ['deadline', isDueSoon(t, state.today) ? 'soon' : ''];
  return ['task', 'muted'];
}
function taskRow(t, depth = 0) {
  const [ic, cls] = statusIc(t);
  const when = t.due || t.date;
  const p = progressOf(t, state.tasks);
  const info = [t.repeat && `${icon('repeat', 16)}${esc(repeatLabel(t.repeat))}`, p.all && `${p.done}/${p.all} steps`].filter(Boolean).join(' · ');
  return `<li class="row wrow${t.status === 'done' ? ' done' : ''}" data-drag-id="${esc(t.id)}" data-open="${esc(t.id)}" style="padding-left:${4 + depth * 22}px">
    <button type="button" class="check ${cls}" data-toggle="${esc(t.id)}" aria-label="${t.status === 'done' ? 'Reopen' : 'Complete'} “${esc(t.title)}”">${icon(ic, 16)}</button>
    <span class="title">${esc(t.title)}</span><span class="wc ${isOverdue(t, state.today) ? 'overdue' : t.due && isDueSoon(t, state.today) ? 'soon' : ''}">${when ? (t.due ? 'due ' : '') + formatDay(when, state.today) : ''}</span><span class="wc wi">${info}</span></li>`;
}
function withSteps(t, depth, showDone, out) {
  out.push(taskRow(t, depth));
  if (depth < 3) stepsOf(t.id, state.tasks).filter((s) => showDone || s.status !== 'done').sort((a, b) => a.order - b.order).forEach((s) => withSteps(s, depth + 1, showDone, out));
}
function folderWindow(id) {
  const f = id === 'inbox' ? null : folderById(id);
  if (id !== 'inbox' && !f) return desktop();
  const showDone = state.showFolderDone;
  const inThis = (t) => (f ? t.cat === f.id : !folderById(t.cat)) && !t.parent;
  const main = state.tasks.filter((t) => inThis(t) && t.status !== 'deleted' && (showDone || t.status !== 'done')).sort((a, b) => (a.status === 'done') - (b.status === 'done') || a.order - b.order);
  const done = state.tasks.filter((t) => inThis(t) && t.status === 'done').length;
  const subs = f ? childrenOf(f.id) : [];
  const rows = [];
  main.forEach((t) => withSteps(t, 0, showDone, rows));
  const open = main.filter((t) => t.status === 'active').length;
  const head = f
    ? `<span style="color:${esc(f.color)}">${icon(f.icon, 16)}</span><h3>${esc(f.name)}</h3>`
    : `<span>${icon('inbox', 16)}</span><h3>Inbox</h3>`;
  return `<div class="win"><div class="whead">${head}<span class="grow"></span>
      ${f && f.parent ? `<button type="button" class="chip" data-openfolder="${esc(f.parent)}">${icon('left', 12)}Up</button>` : ''}
      ${f && depthOf(f) < 2 ? `<button type="button" class="chip" data-newfolder="${esc(f.id)}">${icon('plus', 12)}Folder</button>` : ''}
      ${f ? `<button type="button" class="chip" data-editfolder="${esc(f.id)}">Edit</button>` : ''}
      ${done ? `<button type="button" class="chip" data-folderdone aria-pressed="${showDone}">${showDone ? 'Hide done' : `Show done (${done})`}</button>` : ''}
      <button type="button" class="btn icon" data-closefolder aria-label="Close">${icon('close', 16)}</button></div>
    <p class="wsum">${open} open ${open === 1 ? 'task' : 'tasks'}${subs.length ? ` · ${subs.length} ${subs.length === 1 ? 'folder' : 'folders'}` : ''}</p>
    <ul class="rows wrows">${subs.map((s) => `<li class="row wrow" data-openfolder="${esc(s.id)}"><span class="check" style="color:${esc(s.color)}">${icon(s.icon, 16)}</span><span class="title"><b>${esc(s.name)}</b></span><span class="wc"></span><span class="wc wi">${openTasksIn(s.id, state.tasks)} open</span></li>`).join('')}${rows.join('')}</ul>
    ${!rows.length && !subs.length ? '<p class="empty">Empty. Add here from the bar above — the folder is preset while this window is open.</p>' : ''}</div>`;
}
function doneWindow() {
  const list = state.tasks.filter((t) => t.status === 'done').sort((a, b) => b.closedAt - a.closedAt).slice(0, 200);
  return `<div class="win"><div class="whead"><span>${icon('checkbox', 16)}</span><h3>Done</h3><span class="grow"></span><button type="button" class="btn icon" data-closefolder aria-label="Close">${icon('close', 16)}</button></div>
    <p class="wsum">${list.length} most recent · click the circle to reopen</p><ul class="rows wrows">${list.map((t) => taskRow(t)).join('')}</ul></div>`;
}
function trashWindow() {
  const list = state.tasks.filter((t) => t.status === 'deleted').sort((a, b) => b.closedAt - a.closedAt);
  return `<div class="win"><div class="whead"><span>${icon('trash', 16)}</span><h3>Trash</h3><span class="grow"></span>
      ${list.length ? '<button type="button" class="chip" data-emptytrash>Empty trash</button>' : ''}<button type="button" class="btn icon" data-closefolder aria-label="Close">${icon('close', 16)}</button></div>
    <p class="wsum">${list.length} deleted ${list.length === 1 ? 'task' : 'tasks'} · restore them, or delete forever</p>
    <ul class="rows wrows">${list.map((t) => `<li class="row wrow"><span class="check muted">${icon('trash', 16)}</span><span class="title">${esc(t.title)}</span>
      <button type="button" class="chip" data-restore="${esc(t.id)}">Restore</button><button type="button" class="chip danger" data-forever="${esc(t.id)}">Delete forever</button></li>`).join('')}</ul></div>`;
}
function settingsWindow() {
  const p = loadPrefs();
  const seg = (name, val, opts) => `<div class="seg" role="radiogroup">${opts.map(([v, l]) => `<button type="button" role="radio" data-pref="${name}" data-val="${v}" aria-checked="${val === v}" aria-selected="${val === v}">${l}</button>`).join('')}</div>`;
  return `<div class="win"><div class="whead"><span>${icon('gear', 16)}</span><h3>Settings</h3><span class="grow"></span><button type="button" class="btn icon" data-closefolder aria-label="Close">${icon('close', 16)}</button></div>
    <div class="sets">
      <div class="set"><span>Theme</span>${seg('theme', p.theme || 'teal', [['teal', 'Teal'], ['taskos', 'TASK-OS']])}</div>
      <div class="set"><span>Show folder as</span>${seg('folderDisplay', p.folderDisplay || 'icon', [['icon', 'Icon'], ['colour', 'Colour']])}</div>
      <div class="set"><span>Backup</span><button type="button" class="btn" data-export>Export (.json)</button></div>
      <div class="set"><span>Help</span><button type="button" class="btn" data-replaytour>Replay the tour</button></div>
      <div class="set"><span>Account</span><span class="muted">${esc(account.email || '')}</span>${account.signOut ? '<button type="button" class="btn danger" data-signout>Sign out</button>' : ''}</div>
    </div></div>`;
}

export function renderFolders(s) {
  const el = document.getElementById('p-folders');
  const keep = el.querySelector('.wrows')?.scrollTop || 0;
  const o = s.openFolder;
  const body = !o ? desktop() : o === 'done' ? doneWindow() : o === 'trash' ? trashWindow() : o === 'settings' ? settingsWindow() : folderWindow(o);
  el.innerHTML = `<div class="phead"><h2 id="h-folders">Folders</h2><span class="grow"></span>
      <span class="sync">${icon('cloud', 16)}<span>${esc(s.sync)}</span></span></div><div class="pbody">${body}</div>`;
  const w = el.querySelector('.wrows'); if (w) w.scrollTop = keep;
}

/* ---------- new / edit folder dialog ---------- */
const dlg = () => document.getElementById('folderDlg');
let editing = null; // { id?, parent }
function openFolderDialog({ id = '', parent = '' } = {}) {
  const f = id ? folderById(id) : null;
  editing = { id, parent: f ? f.parent || '' : parent, icon: f ? f.icon : 'briefcase', color: f ? f.color : (folderById(parent) || {}).color || COLORS[0][0] };
  if (!f && parent) editing.icon = folderById(parent).icon;
  const d = dlg();
  d.querySelector('h2').textContent = f ? 'Edit folder' : parent ? `New folder in ${folderById(parent).name}` : 'New folder';
  d.querySelector('#fdName').value = f ? f.name : '';
  d.querySelector('[data-fdelete]').hidden = !f;
  paintChoices();
  d.hidden = false;
  d.querySelector('#fdName').focus();
}
function paintChoices() {
  const d = dlg();
  d.querySelector('#fdIcons').innerHTML = Object.entries(FOLDER_ICONS).map(([k, [label]]) =>
    `<button type="button" class="ipick" data-icon-pick="${k}" aria-pressed="${editing.icon === k}" title="${label}" aria-label="${label}" style="color:${editing.icon === k ? esc(editing.color) : 'var(--muted)'}">${icon(k, 20)}</button>`).join('');
  d.querySelector('#fdColors').innerHTML = COLORS.map(([c, n]) => `<button type="button" class="cpick" data-color-pick="${c}" aria-pressed="${editing.color === c}" aria-label="${n}" style="background:${c}"></button>`).join('');
}
function saveFolder() {
  const d = dlg();
  const name = d.querySelector('#fdName').value.trim().slice(0, 40);
  if (!name) { d.querySelector('#fdName').focus(); return; }
  const list = state.folders.map((f) => ({ ...f }));
  if (editing.id) {
    const f = list.find((x) => x.id === editing.id);
    Object.assign(f, { name, icon: editing.icon, color: editing.color });
    // sub-folders that had the old colour follow the new one
    list.forEach((x) => { if (x.parent === f.id && x.color === folderById(f.id).color) x.color = editing.color; });
    setFolders(list);
    showToast(`Folder “${name}” saved`);
  } else {
    list.push({ id: 'c' + newId(), name, color: editing.color, icon: editing.icon, parent: editing.parent || '' });
    setFolders(list);
    showToast(`Folder “${name}” created`);
  }
  d.hidden = true;
}
function deleteFolder() {
  const f = folderById(editing.id); if (!f) return;
  const target = f.parent || '';
  const moved = state.tasks.filter((t) => t.cat === f.id).map((t) => ({ ...t, cat: target, updated: Date.now() }));
  const list = state.folders.filter((x) => x.id !== f.id).map((x) => (x.parent === f.id ? { ...x, parent: target } : { ...x }));
  if (moved.length) apply({ tasks: moved });
  setFolders(list);
  dlg().hidden = true;
  set({ openFolder: target || '' });
  showToast(`Folder “${f.name}” deleted · ${moved.length} ${moved.length === 1 ? 'task' : 'tasks'} moved to ${target ? folderById(target).name : 'Inbox'}`);
}

export function initFolders() {
  const panel = document.getElementById('p-folders');
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('[data-openfolder], [data-newfolder], [data-editfolder], [data-closefolder], [data-folderdone], [data-restore], [data-forever], [data-emptytrash], [data-pref], [data-export], [data-replaytour], [data-signout]');
    if (!b) return;
    e.stopPropagation();
    if (b.dataset.openfolder != null) set({ openFolder: b.dataset.openfolder, showFolderDone: false, folderFilter: /^(inbox|done|trash|settings)$/.test(b.dataset.openfolder) ? state.folderFilter : state.folderFilter });
    else if (b.dataset.newfolder != null) openFolderDialog({ parent: b.dataset.newfolder });
    else if (b.dataset.editfolder) openFolderDialog({ id: b.dataset.editfolder });
    else if (b.hasAttribute('data-closefolder')) set({ openFolder: '' });
    else if (b.hasAttribute('data-folderdone')) set({ showFolderDone: !state.showFolderDone });
    else if (b.dataset.restore) { const t = state.tasks.find((x) => x.id === b.dataset.restore); if (t) { apply({ tasks: [{ ...t, status: 'active', closedAt: 0, updated: Date.now() }] }); showToast(`Restored “${t.title}”`); } }
    else if (b.dataset.forever) { const t = state.tasks.find((x) => x.id === b.dataset.forever); if (t && confirm(`Delete “${t.title}” forever? This cannot be undone.`)) purge([t.id]); }
    else if (b.hasAttribute('data-emptytrash')) {
      const ids = state.tasks.filter((t) => t.status === 'deleted').map((t) => t.id);
      if (ids.length && confirm(`Delete ${ids.length} ${ids.length === 1 ? 'task' : 'tasks'} forever? This cannot be undone.`)) purge(ids);
    } else if (b.dataset.pref) {
      savePrefs({ [b.dataset.pref]: b.dataset.val });
      if (b.dataset.pref === 'theme') document.documentElement.dataset.theme = b.dataset.val;
      set({});
    } else if (b.hasAttribute('data-export')) exportBackup();
    else if (b.hasAttribute('data-replaytour')) startTour();
    else if (b.hasAttribute('data-signout') && account.signOut) account.signOut();
  }, true);
  const d = dlg();
  d.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.iconPick) { editing.icon = b.dataset.iconPick; paintChoices(); }
    else if (b.dataset.colorPick) { editing.color = b.dataset.colorPick; paintChoices(); }
    else if (b.hasAttribute('data-fsave')) saveFolder();
    else if (b.hasAttribute('data-fcancel')) d.hidden = true;
    else if (b.hasAttribute('data-fdelete') && confirm('Delete this folder? Its tasks move up to the parent folder (or Inbox).')) deleteFolder();
  });
  d.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'fdName') { e.preventDefault(); saveFolder(); } if (e.key === 'Escape') { e.stopPropagation(); d.hidden = true; } });
  const th = loadPrefs().theme; if (th) document.documentElement.dataset.theme = th;
}
// The command bar presets the open folder for new tasks.
export const presetFolder = () => (state.openFolder && folderById(state.openFolder) ? state.openFolder : '');
