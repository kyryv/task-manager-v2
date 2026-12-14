// Task Manager v2 — Phase 0 preview: sign in, then show what the shared data layer reads.
// Read-only on purpose: nothing is written until the editing UI exists (Phase 2) and a v1 backup is made.
import { ready, listen, logOut } from './store.js?v=0.1.1';
import { todayStr, formatHeading, dayCounts, openTasksIn } from './model.js?v=0.1.1';
import { icon } from './icons.js?v=0.1.1';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

$('signOut').innerHTML = icon('signout', 16) + '<span>Sign out</span>';
$('signOut').onclick = () => logOut();

let tasks = [];
let folders = [];
let syncState = 'Loading…';

function render() {
  const today = todayStr();
  $('todayLabel').textContent = formatHeading(today);
  const c = dayCounts(tasks, today);
  $('todayStats').innerHTML = [
    ['overdue', 'overdue', 'Overdue', c.overdue],
    ['deadline', 'soon', 'Due today', c.dueToday],
    ['task', '', 'To do today', c.toDo],
    ['done', 'ok', 'Done today', c.doneToday],
    ['deadline', '', 'Deadlines in the next 7 days', c.deadlines7],
  ].map(([ic, cls, label, n]) => `<li><span class="${cls}">${icon(ic, 16)}</span><span>${label}</span><span class="n">${n}</span></li>`).join('');

  // Folders: top level first, sub-folders under their parent (v2 adds `parent`; v1 data has none yet).
  const top = folders.filter((f) => !f.parent);
  const rows = [];
  const add = (f, depth) => {
    rows.push(`<li class="${depth ? 'sub' : ''}"><span style="color:${esc(f.color)}">${icon(f.icon, 16, f.name)}</span><span>${esc(f.name)}</span><span class="n">${openTasksIn(f.id, tasks)} open</span></li>`);
    folders.filter((s) => s.parent === f.id).forEach((s) => add(s, depth + 1));
  };
  top.forEach((f) => add(f, 0));
  const inbox = tasks.filter((t) => t.status === 'active' && !t.parent && !folders.some((f) => f.id === t.cat)).length;
  rows.push(`<li><span class="muted">${icon('inbox', 16, 'Inbox')}</span><span>Inbox (no folder)</span><span class="n">${inbox} open</span></li>`);
  $('folders').innerHTML = rows.join('');

  const by = (s) => tasks.filter((t) => t.status === s).length;
  $('dataStats').innerHTML = [
    ['Tasks in your account', tasks.length],
    ['Active', by('active')],
    ['Done', by('done')],
    ['Deleted (restorable in v1)', by('deleted')],
    ['Subtasks (steps)', tasks.filter((t) => t.parent).length],
    ['Repeating', tasks.filter((t) => t.repeat && t.status === 'active').length],
    ['Folders', folders.length],
  ].map(([label, n]) => `<li><span>${label}</span><span class="n">${n}</span></li>`).join('');

  $('sync').innerHTML = icon('cloud', 16) + `<span>${esc(syncState)}</span>`;
}

const user = await ready;
$('who').textContent = user.email;
$('page').hidden = false;
render();

listen((list, info) => {
  if (!list) { syncState = 'Could not reach your account: ' + (info.error && (info.error.code || info.error.message)); render(); return; }
  tasks = list;
  syncState = info.fromCache ? (navigator.onLine ? 'Loading…' : 'Offline (saved copy)') : 'Synced';
  render();
}, (items) => { folders = items; render(); });

// Keep "today" correct after midnight.
let day = todayStr();
setInterval(() => { if (todayStr() !== day) { day = todayStr(); render(); } }, 60000);
