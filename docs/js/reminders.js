// Reminders (Phase 6): the bell (Unread · Upcoming · Read), alerts while the app is open, "missed" ones on return,
// and the reminder field the editors show. Reminders work while v2 is open in a tab (no push server); whatever
// fired while it was closed shows up as missed. Read and snoozed state follows the account to every device.
import { state, set, subscribe, loadPrefs } from './state.js?v=1.0.71';
import { formatDay, addDays } from './model.js?v=1.0.71';
import { allReminders, status as remStatus, taskReminder, remId, BEFORE_OPTIONS, MONTH_OPTION, choiceOf, fromMs, DAY_START } from './reminders-model.js?v=1.0.71';
import { isQuest } from './goals-model.js?v=1.0.71';
import { setReminder, readReminders } from './actions.js?v=1.0.71';
import { setSetting } from './sync.js?v=1.0.71';
import { icon } from './icons.js?v=1.0.71';
import { openEditor } from './editor.js?v=1.0.71';
import { openEventEditor } from './eventeditor.js?v=1.0.71';
import { openQuestEditor, openHabitEditor } from './goaleditor.js?v=1.0.71';
import { selectDay } from './panels.js?v=1.0.71';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const openedAt = Date.now();
const KIND_ICON = { task: 'task', event: 'offline', habit: 'habit' };

export const defaultBefore = () => { const v = loadPrefs().deadlineReminder; return v === 'off' ? null : v === undefined || v === '' ? 1440 : +v; };
const since = () => +loadPrefs().remindersSince || openedAt;
const ctx = () => ({ tasks: state.tasks, events: state.events, goals: state.goals, times: state.times, logs: state.logs, reminders: state.reminders });
export const current = () => allReminders(ctx(), Date.now(), { defaultBefore: defaultBefore(), since: since() });

/* ---------- describing a reminder ---------- */
function itemIcon(x) {
  if (x.kind === 'event') return x.item.type;
  if (x.kind === 'habit') return 'habit';
  if (isQuest(x.item, new Map(state.goals.map((g) => [g.id, g])))) return 'quest';
  return x.item.due ? 'deadline' : 'task';
}
const clock = (ms) => fromMs(ms).slice(11);
function when(ms, now = Date.now()) {
  const day = fromMs(ms).slice(0, 10);
  const mins = Math.round((ms - now) / 6e4);
  if (mins > 0 && mins < 60) return `in ${mins} min`;
  if (mins <= 0 && mins > -60) return mins > -2 ? 'now' : `${-mins} min ago`;
  return `${formatDay(day, state.today)} ${clock(ms)}`;
}
function why(x) {
  const r = x.r;
  if (x.kind === 'habit') { const h = x.item; return `${h.target} ${h.unit} ${h.per === 'day' ? 'today' : 'this week'}`; }
  const day = x.kind === 'event' ? null : x.item.due || x.item.date;
  const what = x.kind === 'event' ? (x.item.start ? `starts ${x.item.start}` : 'all day') : x.item.due ? `due ${formatDay(x.item.due, state.today)}` : day ? formatDay(day, state.today) : '';
  if (r.at) return what;
  const lbl = ([...BEFORE_OPTIONS, MONTH_OPTION].find(([m]) => m === r.before) || [0, `${r.before} min before`])[1].toLowerCase();
  return `${lbl}${r.auto ? ' (default)' : ''} · ${what}`;
}

/* ---------- the bell ---------- */
let tab = 'unread';
const bellBtn = () => document.getElementById('bellBtn');
const pop = () => document.getElementById('bellPop');
function lists(now = Date.now()) {
  const all = current();
  return {
    unread: all.filter((x) => x.st.unread).sort((a, b) => b.st.unread - a.st.unread),
    upcoming: all.filter((x) => x.st.next && x.st.next - now < 7 * 864e5).sort((a, b) => a.st.next - b.st.next),
    read: all.filter((x) => x.st.lastRead).sort((a, b) => b.st.lastRead - a.st.lastRead).slice(0, 30),
  };
}
function itemRow(x, mode) {
  const ms = mode === 'unread' ? x.st.unread : mode === 'upcoming' ? x.st.next : x.st.lastRead;
  const missed = mode === 'unread' && ms < openedAt;
  return `<li class="rem${mode === 'unread' ? ' unread' : ''}" data-rem="${esc(x.r.id)}" data-kind="${x.kind}" data-target="${esc(x.item.id)}">
    <span class="ric">${icon(itemIcon(x), 16)}</span>
    <span class="rtxt"><span class="title">${esc(x.item.title)}</span><span class="rwhy">${esc(why(x))}</span></span>
    <span class="rwhen ${missed ? 'overdue' : ''}">${missed ? 'missed · ' : x.st.snoozed ? 'snoozed · ' : ''}${when(ms)}</span>
    <span class="racts"><button type="button" class="btn sm2" data-ropen>Open</button>
    ${mode === 'unread' ? `<button type="button" class="btn sm2" data-rsnooze="600000" title="Remind me again in 10 minutes">10 min</button>
      <button type="button" class="btn sm2" data-rsnooze="tomorrow" title="Remind me again tomorrow at ${DAY_START}">Tomorrow</button>
      <button type="button" class="btn icon sm" data-rread aria-label="Mark as read">${icon('check', 16)}</button>` : ''}</span></li>`;
}
function renderBell() {
  const b = bellBtn(); if (!b) return;
  const L = lists();
  const n = L.unread.length;
  b.innerHTML = `${icon('reminder', 16)}<span class="lbl">Reminders</span>${n ? `<span class="badge">${n > 99 ? '99+' : n}</span>` : ''}`;
  b.setAttribute('aria-label', n ? `Reminders, ${n} unread` : 'Reminders');
  b.classList.toggle('has', !!n);
  const p = pop();
  if (!p || p.hidden) return;
  const list = L[tab];
  const empty = { unread: 'Nothing unread.', upcoming: 'Nothing in the next 7 days.', read: 'Nothing read in the last 7 days.' }[tab];
  p.innerHTML = `<div class="phead"><h2 id="bellTitle">${icon('reminder', 20)}Reminders</h2><span class="grow"></span>
      ${tab === 'unread' && n ? '<button type="button" class="btn" data-rallread>Mark all read</button>' : ''}
      <button type="button" class="btn icon" data-rclose aria-label="Close">${icon('close', 16)}</button></div>
    <div class="qtabs" role="tablist">${[['unread', `Unread ${n}`], ['upcoming', 'Upcoming'], ['read', 'Read']].map(([k, l]) =>
      `<button type="button" role="tab" class="chip" data-rtab="${k}" aria-selected="${tab === k}" aria-pressed="${tab === k}">${l}</button>`).join('')}</div>
    ${list.length ? `<ul class="rems">${list.map((x) => itemRow(x, tab)).join('')}</ul>` : `<p class="empty">${empty}</p>`}
    ${notifyHint()}`;
}
function notifyHint() {
  if (!('Notification' in window) || Notification.permission !== 'default') return '';
  return '<p class="note">Want reminders as system notifications when this tab is in the background? <button type="button" class="linkbtn" data-rnotify>Allow notifications</button></p>';
}
export function toggleBell(force) {
  const p = pop();
  const show = force ?? p.hidden;
  p.hidden = !show;
  bellBtn().setAttribute('aria-expanded', String(show));
  // open under the bell when it is on screen (the Folders header); otherwise at the top right
  const r = bellBtn().getBoundingClientRect();
  if (show && r.width) { p.style.top = Math.round(r.bottom + 8) + 'px'; p.style.right = Math.max(8, Math.round(innerWidth - r.right - 4)) + 'px'; }
  else if (show) { p.style.top = ''; p.style.right = ''; }
  if (show) { renderBell(); (p.querySelector('[data-rtab][aria-selected="true"]') || p).focus(); }
}
export const bellOpen = () => !pop().hidden;

/* ---------- acting on a reminder ---------- */
function findX(id) { return current().find((x) => x.r.id === id); }
function openItem(x) {
  if (x.kind === 'task') {
    if (isQuest(x.item, new Map(state.goals.map((g) => [g.id, g])))) { set({ openFolder: 'quests' }); openQuestEditor(x.item.id); }
    else { if (x.item.due || x.item.date) selectDay(x.item.date || x.item.due); openEditor(x.item.id); }
  } else if (x.kind === 'event') { const d = x.st.unread || x.st.next || x.st.lastRead; if (d) selectDay(fromMs(d).slice(0, 10)); openEventEditor(x.item.id); }
  else { set({ openFolder: 'habits' }); openHabitEditor(x.item.id); }
}
const tomorrowAt9 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d.getTime() - Date.now(); };
function act(e) {
  const b = e.target.closest('button'); if (!b) return false;
  const li = b.closest('[data-rem]');
  const x = li && findX(li.dataset.rem);
  if (b.hasAttribute('data-ropen') && x) { readReminders([x.r]); dismissAlert(x.r.id); toggleBell(false); openItem(x); }
  else if (b.dataset.rsnooze && x) { readReminders([x.r], { snoozeFor: b.dataset.rsnooze === 'tomorrow' ? tomorrowAt9() : +b.dataset.rsnooze }); dismissAlert(x.r.id); }
  else if (b.hasAttribute('data-rread')) { if (x) readReminders([x.r]); if (li) dismissAlert(li.dataset.rem); }
  else if (b.hasAttribute('data-rallread')) { readReminders(lists().unread.map((y) => y.r)); clearAlerts(); }
  else if (b.dataset.rtab) { tab = b.dataset.rtab; renderBell(); }
  else if (b.hasAttribute('data-rclose')) { toggleBell(false); bellBtn().focus(); }
  else if (b.hasAttribute('data-rnotify')) Notification.requestPermission().then(renderBell);
  else if (b.hasAttribute('data-rmissed')) { clearAlerts(); tab = 'unread'; toggleBell(true); }
  else return false;
  return true;
}

/* ---------- alerts while the app is open ---------- */
const alerted = new Set();   // `${id}@${firedAt}` already shown in this tab
let missedShown = 0;
const box = () => document.getElementById('remAlerts');
function dismissAlert(id) { box().querySelectorAll(`[data-rem="${CSS.escape(id)}"]`).forEach((n) => n.remove()); }
function clearAlerts() { box().innerHTML = ''; }
function alertCard(x) {
  const div = document.createElement('div');
  div.innerHTML = `<div class="ralert rcard" role="alert" data-rem="${esc(x.r.id)}" title="Open">${icon('reminder', 16)}<span class="rtxt"><b>${esc(x.item.title)}</b><span class="rwhy">${esc(why(x))}</span></span>
    <span class="racts"><button type="button" class="btn sm2 primary" data-rread>Read</button>
    <button type="button" class="btn icon sm rx" data-rhide aria-label="Hide (stays unread under the bell)" title="Hide · stays unread under the bell">${icon('close', 16)}</button></span></div>`;
  return div.firstElementChild;
}
function check() {
  renderBell();
  const unread = lists().unread;
  // A card disappears once its reminder is read anywhere (another device, the bell, Mark all read).
  const open = new Set(unread.map((x) => x.r.id));
  box().querySelectorAll('.rcard[data-rem]').forEach((n) => { if (!open.has(n.dataset.rem)) n.remove(); });
  const live = [], missed = [];
  unread.forEach((x) => {
    const key = `${x.r.id}@${x.st.unread}`;
    if (alerted.has(key)) return;
    alerted.add(key);
    (x.st.unread >= openedAt ? live : missed).push(x);
  });
  live.slice(0, 3).forEach((x) => {
    dismissAlert(x.r.id);
    box().prepend(alertCard(x));
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try { const n = new Notification(x.item.title, { body: why(x), tag: x.r.id }); n.onclick = () => { focus(); openItem(x); readReminders([x.r]); n.close(); }; } catch {}
    }
  });
  while (box().children.length > 4) box().lastElementChild.remove();
  const missedNow = unread.filter((x) => x.st.unread < openedAt).length;
  if (missed.length && missedNow > missedShown) {
    missedShown = missedNow;
    box().querySelector('.rmissed')?.remove();
    const d = document.createElement('div');
    d.className = 'ralert rmissed'; d.setAttribute('role', 'status');
    d.innerHTML = `${icon('reminder', 16)}<span class="rtxt"><b>${missedNow} missed ${missedNow === 1 ? 'reminder' : 'reminders'}</b><span class="rwhy">while v2 was closed</span></span>
      <span class="racts"><button type="button" class="btn sm2 primary" data-rmissed>Show</button><button type="button" class="btn icon sm" data-rdismiss aria-label="Dismiss">${icon('close', 16)}</button></span>`;
    box().append(d);
  }
}

/* ---------- the reminder field in the editors ---------- */
// kind 'task' (tasks, deadlines, quests) | 'event' | 'habit'
// What a task, deadline or event can choose from, and what is set now: { opts: [[value, label]], cur, atVal, next, label }.
export function reminderChoices(kind, id) {
  const byId = new Map(state.reminders.map((r) => [r.id, r]));
  const item = kind === 'task' ? state.tasks.find((t) => t.id === id) : state.events.find((e) => e.id === id);
  if (!item) return null;
  const r = kind === 'task' ? taskReminder(item, byId, defaultBefore()) : byId.get(remId('event', id));
  const hasDay = kind === 'event' || !!(item.due || item.date);
  const cur = r && r.auto ? String(r.before) : choiceOf(r);
  const before = kind === 'event' && item.type === 'birthday' ? [...BEFORE_OPTIONS, MONTH_OPTION] : BEFORE_OPTIONS;
  const opts = [['', 'None'], ...(hasDay ? before.map(([m, l]) => [String(m), l + (r && r.auto && r.before === m ? ' (default)' : '')]) : []), ['at', 'On a date and time…']];
  const atVal = r && r.at ? r.at : `${(kind === 'task' ? item.due || item.date : item.date) || state.today}T${DAY_START}`;
  const st = r ? remStatus(r, ctx(), Date.now(), 0) : null;
  const next = st && st.next ? when(st.next) : '';
  return { opts, cur, atVal, next, label: cur === '' ? '' : cur === 'at' ? next || 'on a date and time' : (opts.find(([v]) => v === cur) || ['', 'set'])[1] };
}
export function chooseReminder(kind, id, v, at) {
  return setReminder(kind, id, v === '' ? { off: true, before: null, at: '' } : v === 'at' ? { off: false, before: null, at, time: '' } : { off: false, before: +v, at: '', time: '' });
}
export function reminderField(kind, id) {
  const byId = new Map(state.reminders.map((r) => [r.id, r]));
  if (kind === 'habit') {
    const r = byId.get(remId('habit', id));
    return `<label class="fld"><span>Reminder</span><span class="frow"><input type="time" data-remtime="${esc(id)}" value="${r && !r.off ? r.time : ''}" aria-label="Remind me at">
      <span class="muted">on planned days, unless already done</span>${r && !r.off && r.time ? `<button type="button" class="chip" data-remoff="habit:${esc(id)}">Off</button>` : ''}</span></label>`;
  }
  const c = reminderChoices(kind, id);
  if (!c) return '';
  const { opts, cur, atVal, next } = c;
  return `<label class="fld"><span>Reminder</span><span class="frow">
      <select data-remsel="${kind}:${esc(id)}" aria-label="Reminder">${opts.map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
      <input type="datetime-local" data-remat="${kind}:${esc(id)}" value="${atVal}" ${cur === 'at' ? '' : 'hidden'} aria-label="Remind me on">
      ${next ? `<span class="muted small">next ${next}</span>` : ''}</span></label>`;
}
function onFieldChange(e) {
  const sel = e.target.closest('[data-remsel]'), at = e.target.closest('[data-remat]'), tm = e.target.closest('[data-remtime]');
  if (sel) {
    const [kind, id] = sel.dataset.remsel.split(/:(.*)/s);
    const v = sel.value;
    const inp = sel.parentElement.querySelector('[data-remat]');
    if (v === 'at') { inp.hidden = false; chooseReminder(kind, id, 'at', inp.value); inp.focus(); }
    else { if (inp) inp.hidden = true; chooseReminder(kind, id, v); }
  } else if (at && at.value) {
    const [kind, id] = at.dataset.remat.split(/:(.*)/s);
    setReminder(kind, id, { off: false, before: null, at: at.value.slice(0, 16), time: '' });
  } else if (tm) {
    setReminder('habit', tm.dataset.remtime, tm.value ? { off: false, time: tm.value, before: null, at: '' } : { off: true, time: '' });
  }
}
// Does an item have a reminder? (for the bell icon on rows)
// Rows show the bell only for reminders the user set (the default deadline reminder would put it on every deadline).
export function hasReminder(kind, item) {
  const r = state.reminders.find((x) => x.id === remId(kind, item.id));
  return !!(r && !r.off && !r.auto);
}

export function initReminders() {
  const bar = document.getElementById('helpBtn');
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn bell'; b.id = 'bellBtn';
  b.setAttribute('aria-haspopup', 'dialog'); b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'bellPop');
  // The bell lives in the Folders panel header (Figma); the panel puts it into its #bellSlot on every render.
  const slot = document.getElementById('bellSlot');
  if (slot) slot.replaceWith(b); else { b.hidden = false; document.body.appendChild(b); b.style.display = 'none'; }
  void bar;
  const p = document.createElement('div');
  p.className = 'pop bellpop'; p.id = 'bellPop'; p.hidden = true; p.tabIndex = -1;
  p.setAttribute('role', 'dialog'); p.setAttribute('aria-labelledby', 'bellTitle');
  document.getElementById('app').appendChild(p);
  const a = document.createElement('div');
  a.id = 'remAlerts'; a.className = 'remalerts'; a.setAttribute('aria-live', 'polite');
  document.getElementById('app').appendChild(a);
  b.addEventListener('click', () => toggleBell());
  p.addEventListener('click', (e) => { act(e); });
  a.addEventListener('click', (e) => {
    if (e.target.closest('[data-rdismiss], [data-rhide]')) { e.target.closest('.ralert').remove(); return; }
    if (act(e) !== false) return;
    const card = !e.target.closest('button') && e.target.closest('.rcard[data-rem]');
    if (card) { const x = findX(card.dataset.rem); card.remove(); if (x) { readReminders([x.r]); openItem(x); } }
  });
  document.addEventListener('click', (e) => { if (bellOpen() && document.contains(e.target) && !e.target.closest('#bellPop, #bellBtn, #remAlerts')) toggleBell(false); });
  document.addEventListener('change', onFieldChange);
  // Remember when v2 started reminding, once per account, so old deadlines do not all show up as missed.
  setTimeout(() => { if (!loadPrefs().remindersSince) setSetting('remindersSince', String(openedAt)); }, 6000);
  let last = '';
  subscribe(() => {
    const sig = [state.tasks.length, state.reminders.map((r) => r.id + r.readUntil + r.snoozeUntil + r.updated).join(), state.events.length, state.goals.length, Object.keys(state.logs).length, state.today].join('|');
    if (sig !== last) { last = sig; check(); }
  });
  setInterval(check, 20000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
}
