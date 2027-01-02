// Everything the user can do to tasks. Each change goes through `change()`, which keeps the old
// versions so it can be undone (the Undo message, or Ctrl+Z for the last 20 changes; the rules are in undo.js).
import { state, savePrefs } from './state.js?v=1.0.135';
import { apply, purge, purgeEvents, purgeGoals, setFolders, beforeFirstChange, madeHere, purgedHere } from './sync.js?v=1.0.135';
import { planChange, scopesOf, hasOtherDates, shownDay } from './series.js?v=1.0.135';
import { norm, normEvent, newId, splitTitle, TITLE_MAX, NOTES_MAX, completeChanges, stepsOf, formatDay, repeatLabel, isSeries, occursOn, nextDayOf, formatHeading, typedDay, movableToToday, skipChanges, isMoment, changedEvent, endOf, movedTime, timeSpan, newMonthDay, ymd } from './model.js?v=1.0.135';
import { ask as askFor, askKind, askOf, asksFor, ASK_KINDS, canAsk, attach, comesBack, completeNeed, follow, gone, missedNeed, needFor, repeatFor, split, waitsFor, wentWith, withNeed, NEEDS_MAX } from './needs.js?v=1.0.135';
import { parseNeed } from './parse.js?v=1.0.135';
import { joinNotes } from './merge.js?v=1.0.135';
import { showToast } from './toast.js?v=1.0.135';
import { history, planUndo, planDiscard } from './undo.js?v=1.0.135';
import { VALUES, MAPS, DETAILS, detailKey, forEachOf } from './kinds.js?v=1.0.135';
import { canLink, dayOf, isAbove, linkKey, mainOf, mainsOf, notNeeded, orderIn, stepOf } from './steps.js?v=1.0.135';
import { ask, askTrophyPlace, isAsking, openWindow, closeWindow, windowOpen } from './ui.js?v=1.0.135';
import { normGoal, newQuestGoal, isGoal, isQuest, isSubQuest, questGoal, questProgress, logKey, weekTotal, unitFor, round2, ruleOn, weekRule, withRule, withPause } from './goals-model.js?v=1.0.135';
import { normReminder } from './reminders-model.js?v=1.0.135';
import { addMinutes, plural, short, toMin } from './helpers.js?v=1.0.135';
import { canWriteNew, eventById, folderById, goalById, goalsById, isInside, mainTasks, stepsIn, taskById, tooLateFor } from './lookup.js?v=1.0.135';

const topOrder = () => state.tasks.reduce((m, x) => Math.min(m, x.order), Date.now()) - 1;
// New steps go to the end of their task's list.
const endOrder = (parentId) => stepsIn(parentId).reduce((m, x) => Math.max(m, orderIn(x, parentId, state.links)), 0) + 1;

// Steps that come after their main task through this change, in words for its message. `was`: the ones from before.
const lateSteps = () => state.tasks.filter((t) => t.status === 'active' && mainsOf(t, state.links).length && tooLateFor(t));
function lateNote(was, changed) {
  const now = lateSteps().filter((t) => !was.has(t.id) || (changed.has(t.id) && dayOf(t) !== was.get(t.id))); if (!now.length) return '';
  const m = tooLateFor(now[0]); // one step: say which task; if that one was moved, the step is the news
  return now.length > 1 ? ` · ${now.length} steps are after their main task` : changed.has(now[0].id) ? ` · that is after “${short(m.title, 30)}” (${formatDay(dayOf(m), state.today)})` : ` · its step “${short(now[0].title, 30)}” is later (${formatDay(dayOf(now[0]), state.today)})`;
}
// Run `make()` → { tasks: [new versions], times, monthDays: {id: value|null}, added: [task ids], events, addedEvents: [ids],
// folders: [whole new folder list], goals, goalsWere: [goals that were not saved before, as they looked], logs, reminders }
// and show `msg` with Undo. Without `msg` it is a quiet save, which Ctrl+Z still takes back: `label` says what it was,
// and saves in a row with the same `key` are one step (`pause`: how long the row can pause, see undo.js). → { ...what make() gave, step }
async function change(make, msg, extra, { label = msg, key = '', pause } = {}) {
  if (!(await beforeFirstChange())) return null;
  const res = make();
  if (!res) return null;
  if (res.folders && !foldersReady()) return null;
  const { tasks = [], added = [], events = [], addedEvents = [], folders = null, goals = [], goalsWere = [], reminders = [] } = res;
  const remsBefore = reminders.map((r) => state.reminders.find((x) => x.id === r.id) || normReminder({ ...r, off: true }));
  // Undoing a new habit removes it; it must not turn up in the Trash.
  const newHabits = goals.filter((g) => g.type === 'habit' && !state.goals.some((x) => x.id === g.id)).map((g) => g.id);
  const goalsBefore = goals.filter((g) => !newHabits.includes(g.id)).map((g) => state.goals.find((x) => x.id === g.id) || goalsWere.find((x) => x.id === g.id) || normGoal({ ...g, state: 'deleted' }));
  const before = tasks.filter((t) => !added.includes(t.id)).map((t) => taskById(t.id)).filter(Boolean);
  const valuesBefore = forEachOf(MAPS, (kind) => Object.fromEntries(Object.keys(res[kind] || {}).map((id) => [id, state[kind][id] || VALUES[kind].none])));
  const eventsBefore = events.filter((e) => !addedEvents.includes(e.id)).map((e) => eventById(e.id) || normEvent({ ...e, status: 'deleted' }));
  const foldersBefore = folders ? state.folders.map((f) => ({ ...f })) : null;
  const lateWas = msg && (tasks.length || res.links) ? new Map(lateSteps().map((t) => [t.id, dayOf(t)])) : null;
  if (folders) setFolders(folders);
  apply(res);
  const shown = lateWas ? msg + lateNote(lateWas, new Set([...tasks.map((t) => t.id), ...Object.keys(res.links || {}).map(stepOf)])) : msg;
  // Pairs of [before, after] per item; at Undo each one is compared with the item as it is then.
  const pairs = (list, all) => list.map((b) => [b, all.find((x) => x.id === b.id)]).filter(([, a]) => a);
  const pick = (ids, all) => ids.map((id) => all.find((x) => x.id === id)).filter(Boolean);
  const step = history.push({
    label, key, pause,
    tasks: pairs(before, state.tasks), events: pairs(eventsBefore, state.events), goals: pairs(goalsBefore, state.goals), reminders: pairs(remsBefore, state.reminders),
    ...forEachOf(MAPS, (kind) => Object.fromEntries(Object.entries(valuesBefore[kind]).map(([id, v]) => [id, [v, state[kind][id] || VALUES[kind].none]]))),
    folders: folders ? [foldersBefore, state.folders.map((f) => ({ ...f }))] : null,
    added: { tasks: pick(added, state.tasks), events: pick(addedEvents, state.events), goals: pick(newHabits, state.goals) },
  });
  if (msg) showToast(state.refused ? `${shown} · not saved yet` : shown, step && (() => undoStep(step)), extra);
  return { ...res, step };
}

/* ---------- Undo ---------- */
// Take one step back and say which one. An item that was changed since then stays as it is (undo.js).
function undoStep(step) {
  if (!history.take(step)) return;
  let text = `Undone: ${step.label}`;
  if (step.run) step.run();
  else {
    const p = planUndo(step, state);
    if (p.gone.tasks.length) purge(p.gone.tasks);
    if (p.gone.events.length) purgeEvents(p.gone.events);
    if (p.gone.goals.length) purgeGoals(p.gone.goals);
    if (p.folders) setFolders(p.folders);
    apply(p);
    if (!p.did) text = `Not undone, because it was changed later: ${step.label}`;
    else if (p.kept) text += ` · ${p.kept} ${p.kept === 1 ? 'item was' : 'items were'} changed later and ${p.kept === 1 ? 'stays' : 'stay'}`;
    else if (p.trashed) text += ' · moved to Trash, because it was changed later';
  }
  const before = history.last();
  showToast(text, before && (() => undoStep(before)), null, 'Undo one more');
}
// Ctrl+Z: the newest step, also when its message is gone.
export function undoLast() {
  const step = history.last();
  if (step) undoStep(step); else showToast('Nothing to undo');
}

/* ---------- an editor: "Close" keeps the changes, × takes them back ---------- */
export const startEdits = (id) => history.begin(id);
export const keepEdits = () => { history.end(); };
// `flush` saves what is still being typed, so that Undo can bring that back too. `close` closes the editor.
export async function discardEdits(flush, close) {
  await flush();
  const ok = await beforeFirstChange(), e = history.end();
  close();
  if (!ok || !e) return;
  const plan = planDiscard(e.id, e.steps, state);
  if (!plan.did) { if (plan.later) showToast('Your changes stay, because they were changed again later'); return; }
  const all = (s) => [...s.tasks, ...s.events, ...s.goals], x = all(plan).find((i) => i.id === e.id) || all(state).find((i) => i.id === e.id);
  await change(() => plan, `Closed without your changes${x ? ` · “${short(x.title)}”` : ''}${plan.later ? ' · what was changed later stays' : ''}`, null, { label: `closed “${x ? short(x.title) : 'editor'}” without changes` });
}

/* ---------- add ---------- */
// The folder filter hides items of other folders, and birthdays. Say so, or a new item seems to be lost.
function hiddenNote(cat) {
  const filter = folderById(state.folderFilter);
  if (!filter) return '';
  if (isInside(cat, filter.id)) return '';
  return ` · hidden by the filter “${short(filter.name)}”`;
}
// p = parseQuick result; ctx = { date (selected day or ''), cat (folder filter or ''), parent }
// The time of a task ends before midnight; only an event can go on after it.
const inOneDay = ({ start, minutes }) => ({ start, minutes: Math.max(15, Math.min(minutes, 1439 - toMin(start))) });
// The folder list is saved as a whole. Before the account's own list has arrived, saving one would replace it.
export function foldersReady() {
  if (!state.foldersKnown) showToast('Your folders are still loading. Try again in a moment.');
  return state.foldersKnown;
}
const TOO_LONG = `This text is too long: a title and its notes hold ${TITLE_MAX + NOTES_MAX} characters.`;
const REST = ' · the rest is in the notes';
function makeTask(p, ctx, order) {
  const { title, rest } = splitTitle(p.title);
  if (rest.length > NOTES_MAX) return null;
  const now = Date.now();
  const id = newId();
  let date = p.date || '', due = p.due || '';
  if (!date && !due) date = typedDay(p, ctx.date || '', state.today);
  const parent = ctx.parent ? taskById(ctx.parent) || ctx.event || null : null;
  return norm({
    id, title, desc: rest, cat: parent ? parent.cat : p.cat || ctx.cat || '', date, due,
    repeat: p.repeat || '', parent: parent ? parent.id : '', order: parent ? endOrder(parent.id) : order, created: now, updated: now,
  });
}
const timeOf = (p, t) => (p.time ? { [t.id]: inOneDay(p.time) } : {});
export function addTask(p, ctx = {}) {
  if (!p.title.trim()) return null;
  const t = makeTask(p, ctx, topOrder());
  if (!t) { showToast(TOO_LONG); return null; }
  const where = [t.date && formatDay(t.date, state.today), t.due && 'due ' + formatDay(t.due, state.today)].filter(Boolean).join(', ') || 'no date';
  return change(() => ({ tasks: [t], added: [t.id], times: timeOf(p, t) }), `Added “${short(t.title)}” · ${where}${t.desc ? REST : ''}${hiddenNote(t.cat)}`);
}

// A goal was accomplished (or a habit met): hamster.js listens and sends the hamster (it imports this file, so no import back).
const goalDone = (t) => document.dispatchEvent(new CustomEvent('tm:goal-done', { detail: t }));

/* ---------- complete / reopen ---------- */
export async function toggleDone(id, { withSteps } = {}) {
  const t = taskById(id); if (!t) return;
  if (t.status === 'done') {
    return change(() => ({ tasks: [{ ...t, status: 'active', closedAt: 0, updated: Date.now() }] }), `Reopened “${short(t.title)}”`);
  }
  const asked = eventOf(t) && asksFor(eventOf(t), t);
  if (asked) { // the time or the place is the answer: the editor of the event asks for it
    document.getElementById('editor').dispatchEvent(new CustomEvent('open-event', { detail: { id: t.parent, day: '', ask: asked } }));
    return null;
  }
  const open = stepsIn(id).filter((s) => s.status === 'active');
  if (open.length && withSteps === undefined) {
    const choice = await askSteps(t, open.length);
    if (choice === null) return;
    return toggleDone(id, { withSteps: choice });
  }
  const now = Date.now(), ev = eventOf(t), round = ev && comesBack(ev, t) ? completeNeed(ev, t, state.tasks, { now, today: state.today, links: state.links }) : null;
  const changes = round ? round.tasks : completeChanges(t, state.tasks, { now, today: state.today, rec: state.monthDays[t.id], withSteps, links: state.links });
  let msg = `Completed “${short(t.title)}”`;
  const monthDays = round ? {} : keepDay(t, changes[0]), kept = monthDays[id];
  if (ev) {
    const day = waitsFor(ev, t, state.today), left = stepsOf(ev.id, state.tasks).filter((x) => x.id !== id && x.status === 'active' && waitsFor(ev, x, state.today) === day).length;
    if (!left) msg += ` · “${short(ev.title)}” is ready`;
    if (round && round.next) msg += ` · again for ${formatDay(round.next, state.today)}`;
  } else if (t.repeat) { const next = changes[0].date || changes[0].due; msg = `Done. Next: ${formatDay(next, state.today)} (${repeatLabel(t.repeat)}${kept ? ' on day ' + kept.day : ''})`; }
  const quest = !t.repeat && isQuest(t, goalsById());
  if (quest) msg = null; // the Undo message comes after "Trophy shelf or Done?" is answered
  // Last open step of a main task: offer to complete the main task too.
  let extra = null;
  const parent = t.repeat ? null : mainTasks(t).find((m) => m.status === 'active' && !stepsIn(m.id).some((s) => s.status === 'active' && s.id !== id));
  if (parent) extra = { label: `Complete “${short(parent.title)}”`, fn: () => toggleDone(parent.id) };
  // Done is the default place, also when a trophy was reopened and is achieved again
  const g = goalById(id);
  const goals = g && g.trophy ? [{ ...g, trophy: false, updated: now }] : [];
  const res = await change(() => ({ monthDays, tasks: changes, goals, events: round && round.event ? [round.event] : [], added: round ? round.added : t.repeat ? [changes[1].id] : [] }), msg, extra, { label: msg || `Completed “${short(t.title)}”` });
  if (res && (isQuest(t, goalsById()) || isSubQuest(t, goalsById()))) goalDone(t);
  if (res && quest) trophyAsk = trophyAsk.then(() => askTrophy(id, res.step)).catch(() => {});
  return res;
}
// "Trophy shelf or Done?" in the middle of the screen, one goal at a time. The goal is already in Done; only a yes moves
// it. It opens a moment later, so a double click on the checkbox cannot answer it.
let trophyAsk = Promise.resolve();
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function askTrophy(id, doneStep) {
  await pause(400);
  while (isAsking()) await pause(200);
  const won = () => { const t = taskById(id); return t && t.status === 'done' ? t : null; };
  const t = won(); if (!t) return; // reopened meanwhile
  const yes = await askTrophyPlace(t.title, wonFacts(t));
  const now = won(); if (!now) return;
  let step = doneStep;
  if (yes) {
    const g = questGoal(now, goalsById());
    const res = await change(() => ({ goals: [{ ...g, state: g.state === 'deleted' ? 'active' : g.state, trophy: true, updated: Date.now() }] }), null, null, { label: `Completed “${short(now.title)}”` });
    step = history.join(doneStep, res && res.step);
  }
  // One Undo for both: the goal is open again.
  showToast(yes ? `“${short(now.title)}” is on the Trophy shelf` : `“${short(now.title)}” is in Done`, step && (() => undoStep(step)));
}
// What it took: "20 / 20 clients", "6 steps", "25 days".
function wonFacts(t) {
  const g = questGoal(t, goalsById()), p = questProgress(t, state.tasks, state.links), out = [];
  if (t.kind === 'count') out.push(`${t.count} / ${t.goal || 1}${g.unit ? ' ' + g.unit : ''}`);
  else if (p.all) out.push(p.done < p.all ? `${p.done} of ${p.all} steps` : plural(p.done, 'step'));
  const days = g.start ? Math.round((Date.parse(state.today) - Date.parse(g.start)) / 864e5) + 1 : 0;
  if (days > 0) out.push(plural(days, 'day'));
  return out;
}
function askSteps(t, n) {
  const dlg = document.getElementById('stepsDlg');
  dlg.querySelector('[data-msg]').textContent = `“${short(t.title)}” has ${plural(n, 'open step')}.`;
  dlg.querySelector('[data-only]').textContent = isQuest(t, goalsById()) ? 'Only this quest' : 'Only this task';
  return new Promise((resolve) => {
    openWindow(dlg, { onLeave: () => resolve(null) });
    dlg.querySelector('[data-all]').focus();
    dlg.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      closeWindow(dlg);
      resolve(b.hasAttribute('data-all') ? true : b.hasAttribute('data-only') ? false : null);
    };
  });
}

/* ---------- dates and times ---------- */
// One date per task (v1 rule): setting a "do on" day clears the deadline and the other way round.
// `both`: a planned day and a deadline stay together ("Tomorrow" moves only the planned day).
export function setDay(id, field, day, both = false) {
  const t = taskById(id); if (!t) return;
  const other = field === 'due' ? 'date' : 'due';
  const next = { ...t, [field]: day || '', updated: Date.now() };
  if (day && !both) next[other] = '';
  const msg = !day ? (field === 'due' ? 'Deadline removed' : 'Date removed') : `${field === 'due' ? 'Deadline' : 'Planned for'} ${formatDay(day, state.today)} · “${short(t.title)}”`;
  return change(() => ({ tasks: [next], times: !day && state.times[id] ? { [id]: null } : {} }), msg, null, inARow('day', id));
}
// Give a task a time on `day`. Its "do on" day becomes `day`; a deadline on another day is kept (plan it before).
// Old plans → today, in one change with one Undo. Only `date` changes: deadlines, times, steps and amounts stay.
export function moveToToday(list) {
  const today = state.today, tasks = movableToToday(list, today, state.monthDays).map((t) => ({ ...t, date: today, updated: Date.now() }));
  if (!tasks.length) return null;
  return change(() => ({ tasks }), tasks.length === 1 ? `Moved to today · “${short(tasks[0].title)}”` : `${tasks.length} tasks moved to today`);
}
// A late repeating task → its first date from today on. The missed days are not written to Done.
// A monthly task that lands on a shorter month: remember the day that is meant (model.js meantDay). → { id: record } or {}
const keepDay = (t, moved) => { const v = t.repeat ? newMonthDay(t, state.monthDays[t.id], moved.date || moved.due) : null; return v ? { [t.id]: v } : {}; };
export function skipToNow(id) {
  const t = taskById(id); if (!t) return null;
  const ev = eventOf(t), to = ev && missedNeed(ev, t, state.today);
  if (to) return change(() => { const r = needFor(ev, t, state.tasks, to.day, { today: state.today }); return { tasks: r.tasks, events: [r.event] }; }, `Skipped to ${formatDay(to.day, state.today)} · “${short(t.title)}”`);
  const tasks = skipChanges(t, state.tasks, { today: state.today, rec: state.monthDays[t.id], links: state.links });
  if (!tasks.length) return null;
  return change(() => ({ tasks, monthDays: keepDay(t, tasks[0]) }), `Skipped to ${formatDay(tasks[0].date || tasks[0].due, state.today)} · “${short(t.title)}”`);
}
export function setTime(id, day, start, minutes) {
  const t = taskById(id); if (!t) return;
  const next = { ...t, updated: Date.now() };
  if (t.due !== day) next.date = day;
  const old = state.times[id];
  const keep = minutes || (old && old.minutes) || 60;
  return change(() => ({ tasks: [next], times: { [id]: { start, minutes: keep } } }), `${short(t.title)} · ${formatDay(day, state.today)} ${clockText(next, { start, minutes: keep })}`);
}
export function clearTime(id) {
  const t = taskById(id); if (!t || !state.times[id]) return;
  return change(() => ({ tasks: [], times: { [id]: null } }), `Time removed · “${short(t.title)}”`);
}

/* ---------- edit, delete ---------- */
// Changes in the editors. With `msg` they show it with Undo. Typed text is saved quietly, after each short pause;
// Ctrl+Z takes it back in pieces of a minute at most.
// A date, time or number changed step by step with the arrow keys or the wheel is one step.
const inARow = (kind, id, patch = {}) => ({ key: `${kind}:${id}:${Object.keys(patch).join()}!`, pause: 1500 });
const typedText = (kind, id, title, patch) => ({ label: `text of “${short(title)}”`, key: `${kind}:${id}:${Object.keys(patch).join()}` });
// Steps follow their main task's folder (v1 rule): all steps below a task, at any depth, for the folder `cat`.
const allSteps = (id) => stepsOf(id, state.tasks).flatMap((k) => [k, ...allSteps(k.id)]);
const stepsInto = (id, cat, now) => allSteps(id).map((k) => ({ ...k, cat, updated: now }));
// `more`: { place, link } of a task, which are records of their own (kinds.js)
export async function update(id, patch, msg = null, more = {}) {
  if (!taskById(id)) return null;
  const details = Object.fromEntries(Object.entries(more).map(([what, text]) => [detailKey(id, what), text.trim() ? { text: text.trim().slice(0, DETAILS[what]) } : null]));
  if (!Object.keys(patch).length) return change(() => (taskById(id) ? { details } : null), msg, null, typedText('task', id, taskById(id).title, more));
  return change(() => {
    const t = taskById(id); if (!t) return null; // read after the wait: another edit may have been saved meanwhile
    const now = Date.now();
    const out = [{ ...t, ...patch, updated: now }];
    if ('cat' in patch && patch.cat !== t.cat) out.push(...stepsInto(id, patch.cat, now));
    return { tasks: out, details };
  }, msg, null, msg ? inARow('task', id, patch) : typedText('task', id, taskById(id).title, { ...patch, ...more }));
}
// The start and end from the editor. A task without a day also gets one (`patch`), in the same step.
export function updateTime(id, value, patch = null) {
  const t = taskById(id); if (!t) return null;
  const next = { ...t, ...patch, updated: Date.now() };
  return change(() => ({ tasks: patch ? [next] : [], times: { [id]: value } }),
    value ? `${short(t.title)} · ${formatDay(next.date || next.due, state.today)} ${clockText(next, value)}` : `Time removed · “${short(t.title)}”`, null, inARow('time', id));
}
const clockText = (t, { start, minutes }) => (isMoment(t) ? start : `${start}–${addMinutes(start, minutes)}`);
export const repeatMsg = (title, repeat) => (repeat ? `Repeats: ${repeatLabel(repeat)} · “${short(title)}”` : `Does not repeat any more · “${short(title)}”`);
export const folderMsg = (title, cat, none = 'Inbox') => `Moved “${short(title)}” to ${cat ? folderName(cat) : none}`;
// Everything under a task, at any depth, that passes `keep`.
function under(id, keep) {
  const out = [], seen = new Set([id]);
  const walk = (pid) => state.tasks.filter((x) => mainsOf(x, state.links).includes(pid)).forEach((k) => { if (seen.has(k.id)) return; seen.add(k.id); if (keep(k)) out.push(k); walk(k.id); });
  walk(id);
  return out;
}
// What goes to Trash together with these tasks: their open steps, without the ones that another open task still needs.
const goesWith = (id) => notNeeded(under(id, (k) => k.status === 'active'), new Set([id]), taskById, state.links);
// The same for a finished plan: what it would put into Trash, although another task needs it, stays.
function keepNeeded(tasks) {
  const go = tasks.filter((t) => t.status === 'deleted' && taskById(t.id)?.status === 'active'); if (!go.length) return tasks;
  const gone = new Set(notNeeded(go, new Set(), taskById, state.links).map((t) => t.id));
  return tasks.filter((t) => !go.includes(t) || gone.has(t.id));
}
// Asks what to do with open steps. Resolves to null / false when nothing was deleted (cancelled).
export async function remove(id) {
  let t = taskById(id); if (!t) return false;
  const n = goesWith(id).length, word = n === 1 ? 'step' : 'steps';
  let all = false;
  if (n) {
    const choice = await ask({ title: `Delete “${short(t.title)}”?`, text: `It has ${n} open ${word}.\nKeep steps: ${n === 1 ? 'it stays' : 'they stay'} in the folder as ${n === 1 ? 'a normal task' : 'normal tasks'}.\nDelete all: everything goes to Trash.`,
      buttons: [{ label: 'Keep steps', value: 'keep', kind: 'primary' }, { label: 'Delete all', value: 'all', kind: 'danger' }] });
    if (!choice) return false;
    all = choice === 'all';
    t = taskById(id); if (!t) return false;
  }
  const msg = `Deleted “${short(t.title)}”` + (n ? (all ? ` and ${n} ${word}` : ` · ${n} ${word} kept`) : '');
  // the same moment for all: Restore brings back the steps that went with it
  return change(() => { const now = Date.now(); return { tasks: [taskById(id), ...(all ? goesWith(id) : [])].map((x) => ({ ...x, status: 'deleted', closedAt: now, updated: now })) }; }, msg);
}

/* ---------- events ---------- */
export const TYPE_WORD = { online: 'online event', offline: 'event', birthday: 'birthday' };
function makeEvent(p, ctx) {
  const { title, rest } = splitTitle(p.title);
  return rest.length > NOTES_MAX ? null : normEvent({
    id: p.id || newId(), title, type: (p.event && p.event.type) || 'offline', link: (p.event && p.event.link) || '',
    date: typedDay(p, ctx.date || state.today, state.today),
    ...(!p.time ? { start: '', end: '' } : p.time.end ? { start: p.time.start, end: p.time.end, endNext: p.time.endNext } : timeSpan(p.time.start, p.time.minutes)),
    cat: p.cat || ctx.cat || '', repeat: p.repeat || '', place: p.place || '', desc: [p.desc, rest].filter(Boolean).join('\n'),
  });
}
const reminderOf = (p, e, now = Date.now()) => (p.reminder ? [{ id: 'e_' + e.id, kind: 'event', target: e.id, ...p.reminder, created: now, readUntil: now, updated: now }] : []); // p.reminder: { before, at }
export function addEvent(p, ctx = {}) {
  if (!p.title.trim()) return null;
  const e = makeEvent(p, ctx), { rest } = splitTitle(p.title);
  if (!e) { showToast(TOO_LONG); return null; }
  const asks = ASK_KINDS.filter((k) => p.ask && p.ask[k] && canAsk(e, k)).map((k, i) => askFor(e, k, state.tasks, { order: i })); // time or place not known yet
  const needs = needsFor(e, p.needs || []);
  needs.tasks = [...asks, ...needs.tasks.map((t, i) => ({ ...t, order: asks.length + i }))];
  return change(() => ({ events: [needs.event], addedEvents: [e.id], tasks: needs.tasks, added: needs.tasks.map((t) => t.id), times: needs.times, reminders: reminderOf(p, e) }), `Added ${TYPE_WORD[e.type]} “${short(e.title)}” · ${formatDay(e.date, state.today)}${e.start ? ' ' + e.start : ''}${rest ? REST : ''}${hiddenNote(e.cat)}`);
}
// Several items at once (pasted lines), in the typed order; one Undo takes all of them back. list: [{ p, ctx }]
export function addMany(list) {
  const top = topOrder() - list.length, tasks = [], events = [], reminders = [], times = {};
  for (const [i, { p, ctx }] of list.entries()) {
    const x = p.event ? makeEvent(p, ctx) : makeTask(p, ctx, top + i);
    if (!x) { showToast(TOO_LONG); return null; }
    if (p.event) { events.push(x); reminders.push(...reminderOf(p, x)); } else { tasks.push(x); Object.assign(times, timeOf(p, x)); }
  }
  const all = [...tasks, ...events], hidden = all.map((x) => hiddenNote(x.cat)).find(Boolean) || '';
  return change(() => ({ tasks, added: tasks.map((t) => t.id), times, events, addedEvents: events.map((e) => e.id), reminders }), `Added ${all.length} items${hidden}`);
}
export async function updateEvent(id, patch, msg = null) {
  const e = eventById(id); if (!e) return false;
  return !!(await change(() => patched(id, patch), msg, null, msg ? inARow('event', id, patch) : typedText('event', id, e.title, patch)));
}
// The event as it is after the question (another device can change it meanwhile), with the change; null = it is gone.
const patched = (id, patch, keep = false) => {
  const e = eventById(id); if (!e) return null;
  const now = Date.now(), n = normEvent({ ...changedEvent(e, patch), updated: now });
  if (n.status === 'deleted') return { events: [n], tasks: keepNeeded(gone(n, state.tasks, { keep })) };
  const r = follow(e, n, state.tasks, { today: state.today, now }); // its requirements go along
  return { events: [r.event], tasks: r.tasks };
};
const onDay = (d) => `${formatHeading(d)}${d.slice(0, 4) === state.today.slice(0, 4) ? '' : ' ' + d.slice(0, 4)}`;
// A change to the date `day` of an event. A repeating one asks first which dates: only this one, this and later ones,
// or all (series.js has the rules). `said(which)` = the message; `which` names these dates. One Undo takes everything back.
// → { id, day } = the event and the date with the change, or null: nothing changed, for example after Cancel
async function changeDates(id, day, patch, { title, said, text = '', step = {}, keep = false }) {
  const e = eventById(id); if (!e) return null;
  day = shownDay(e, day, state.today);
  const scopes = scopesOf(e, day, patch);
  if (!scopes.length) {
    const done = await change(() => patched(id, patch, keep), said(''), null, step);
    return done && { id, day: patch.date || day };
  }
  let scope = scopes[0];
  if (hasOtherDates(e, day)) {
    const del = patch.status === 'deleted', past = scopes.includes('all') && firstDayOf(e) < state.today && !text;
    const label = { one: `Only ${onDay(day)}`, later: 'This and later dates', all: 'All dates' };
    scope = await ask({
      title, card: 'choices', cancel: null,
      text: [`It repeats ${repeatLabel(e.repeat)}.`, text, past && `“All dates” also ${del ? 'deletes' : 'changes'} the past ones.`].filter(Boolean).join('\n'),
      buttons: [...scopes.map((s, i) => ({ label: label[s], value: s, kind: del && s !== 'one' ? 'danger' : i ? '' : 'primary' })), { label: 'Cancel', value: null }],
    });
    if (!scope) return null;
  }
  const which = hasOtherDates(e, day) ? { one: ` · only ${onDay(day)}`, later: ` · from ${onDay(day)} on`, all: ' · all dates' }[scope] : '', fresh = newId();
  let plan = null;
  const done = await change(() => {
    const now = eventById(id); plan = now && planChange(now, day, scope, patch, fresh);
    if (!plan) { showToast(`Not changed: “${short(e.title)}” was changed on another device`); return null; }
    // A new record gets the same reminder. One for a fixed moment belongs to the series and must not ring twice.
    const now0 = Date.now(), r = plan.added.length && state.reminders.find((x) => x.kind === 'event' && x.target === id && !x.off && !x.at);
    const way = { day, to: plan.day, today: state.today, now: now0 }, [n] = plan.events;
    const needs = plan.added.length ? split(now, plan.events, state.tasks, way) : n.status === 'deleted' ? { events: [n], tasks: gone(n, state.tasks, { keep }), added: [] } : follow(now, n, state.tasks, way);
    return { events: needs.events || [needs.event], tasks: keepNeeded(needs.tasks), added: needs.added, addedEvents: plan.added, reminders: r ? [{ ...r, id: 'e_' + fresh, target: fresh, snoozeUntil: 0, updated: now0 }] : [] };
  }, said(which));
  return done && { id: plan.id, day: plan.day };
}
const firstDayOf = (e) => nextDayOf(e, e.date) || e.date;
const says = (e, before, rest) => (which) => `${before}“${short(e.title)}”${which}${rest ? ' · ' + rest : ''}`;
const clock = (e) => (e.start ? `${e.start}${e.end ? '–' + endOf(e) : ''}` : 'all day');
// Date, time, kind and repeat from the editor, which shows the date `day`. → { id, day } or null, as above
export async function changeEvent(id, day, patch) {
  const e = eventById(id); if (!e) return null;
  if (isSeries(e) && patch.date && patch.date !== day && occursOn(e, patch.date)) { showToast(`“${short(e.title)}” is already on ${onDay(patch.date)}`); return null; }
  const n = { ...e, ...patch }, stop = isSeries(e) && patch.repeat === '', q = short(e.title);
  const said = patch.type ? () => `“${q}” is now ${/^o/.test(patch.type) ? 'an' : 'a'} ${patch.type === 'offline' ? 'offline event' : TYPE_WORD[patch.type]}`
    : 'repeat' in patch ? (which) => repeatMsg(e.title, n.repeat) + which
      : says(e, '', isSeries(e) && !patch.date ? clock(n) : `${formatDay(patch.date || (isSeries(e) ? day : n.date), state.today)} ${clock(n)}`);
  const text = patch.type === 'birthday' ? `As a birthday it is only once a year, first on ${onDay(e.date)}, without a time and a folder.`
    : stop ? `Only ${onDay(day)} stays.${scopesOf(e, day, patch).includes('later') ? '\nWith “This and later dates”, the dates before it stay too.' : ''}` : '';
  return changeDates(id, day, patch, { title: patch.date ? `Move “${q}” to ${onDay(patch.date)}?` : stop ? `Stop repeating “${q}”?` : `Change “${q}”?`, said, text, step: inARow('event', id, patch) });
}
// Drag: the date `from` of an event goes to another day and/or time.
export async function moveEvent(id, to, start, from) {
  const e = eventById(id); if (!e) return null;
  // a day that the event already has: only the time changes there
  const stays = !to || occursOn(e, to), day = isSeries(e) ? (stays && to) || from : e.date;
  if (stays && (!start || start === e.start)) return null; // it is already there
  const patch = stays ? {} : { date: to };
  if (start) Object.assign(patch, movedTime(e, start));
  const said = says(e, 'Moved ', (isSeries(e) ? 'to ' : '') + [stays && isSeries(e) ? '' : formatDay(patch.date || e.date, state.today), patch.start || e.start].filter(Boolean).join(' '));
  return changeDates(id, day, patch, { title: `Move “${short(e.title)}”${stays ? ` to ${start}` : ` to ${onDay(to)}`}?`, said });
}
export async function removeEvent(id, day) {
  const e = eventById(id); if (!e) return null;
  const n = stepsOf(id, state.tasks).filter((t) => t.status === 'active' && !askKind(t)).length, word = n === 1 ? 'requirement' : 'requirements';
  let keep = false;
  if (n && !hasOtherDates(e, shownDay(e, day, state.today))) { // the same question as for a task with open steps
    const choice = await ask({ title: `Delete “${short(e.title)}”?`, text: `It has ${n} open ${word}.\nKeep: ${n === 1 ? 'it stays as a normal task' : 'they stay as normal tasks'}.\nDelete all: everything goes to Trash.`,
      buttons: [{ label: `Keep ${word}`, value: 'keep', kind: 'primary' }, { label: 'Delete all', value: 'all', kind: 'danger' }] });
    if (!choice) return null;
    keep = choice === 'keep';
  }
  return changeDates(id, day, { status: 'deleted' }, { title: `Delete “${short(e.title)}”?`, said: says(e, 'Deleted ', n && keep ? `${n} ${word} kept` : ''), keep, text: n ? 'Requirements of deleted dates go to Trash too.' : '' });
}
/* ---------- what an event needs (needs.js) ---------- */
const eventOf = (t) => (t && t.parent && !taskById(t.parent) ? eventById(t.parent) : null);
// Typed lines → { tasks, times, event: with their fields }. day: the date of a repeating event that is on the screen.
function needsFor(e, texts, day = '') {
  const tasks = [], times = {}; let event = e;
  texts.forEach((text, i) => {
    const at = e.repeat ? (day >= state.today && day) || nextDayOf(e, state.today) || e.date : e.date;
    const p = parseNeed(text, at, { today: state.today, folders: state.folders }); if (!p) return;
    const made = makeTask(p, { parent: e.id, event: e, date: '' }, 0); if (!made) return;
    const { task, value } = attach(e, { ...made, order: endOrder(e.id) + i }, { lead: p.lead, day: at, today: state.today });
    tasks.push(task); Object.assign(times, timeOf(p, task));
    event = withNeed(event, task.id, value, i ? null : state.tasks);
  });
  return { tasks, times, event };
}
export function addNeed(id, text, day = '') {
  const e = eventById(id); if (!e) return null;
  if (stepsOf(id, state.tasks).length >= NEEDS_MAX) { showToast(`An event holds ${NEEDS_MAX} requirements`); return null; }
  const { tasks: [t], times, event } = needsFor(e, [text], day); if (!t) return null;
  const when = t.due ? `due ${formatDay(t.due, state.today)}` : t.date ? formatDay(t.date, state.today) : '';
  return change(() => ({ tasks: [t], added: [t.id], times, events: event === e ? [] : [{ ...event, updated: Date.now() }] }), `Added “${short(t.title)}” to “${short(e.title)}”${when ? ' · ' + when : ''}`);
}
// "Time not known yet" / "Place not known yet" on or off
export function setAsk(id, kind, on) {
  const e = eventById(id), was = e && askOf(e, kind, state.tasks); if (!e || !canAsk(e, kind) || !!was === on) return null;
  if (on && stepsOf(id, state.tasks).length >= NEEDS_MAX) { showToast(`An event holds ${NEEDS_MAX} requirements`); return null; }
  const said = on ? `The ${kind} of “${short(e.title)}” is not known yet` : kind === 'time' ? `“${short(e.title)}” is all day` : `“${short(e.title)}” has no place`;
  return change(() => {
    const now = Date.now(), t = on ? askFor(e, kind, state.tasks, { order: endOrder(id), now }) : { ...was, status: 'deleted', closedAt: now, updated: now };
    return { tasks: [t], added: on && !taskById(t.id) ? [t.id] : [] };
  }, said);
}
// A tick in the editor of a repeating event, for its date `day`, is taken back.
export function reopenNeed(taskId, day) {
  const t = taskById(taskId), e = eventOf(t); if (!t || !e) return null;
  return change(() => { const r = needFor(e, t, state.tasks, day, { today: state.today }); return { tasks: r.tasks, events: [r.event] }; }, `Reopened “${short(t.title)}”`);
}
// Once, or for every date of the event?
export function repeatNeed(taskId, on) {
  const t = taskById(taskId), e = eventOf(t); if (!t || !e) return null;
  return change(() => {
    const now = Date.now(), { task, value } = on ? attach(e, { ...t, repeat: '' }, { today: state.today }) : { task: { ...t, repeat: '' } };
    return { tasks: [{ ...task, updated: now }], events: [{ ...withNeed(e, t.id, value), updated: now }] };
  }, on ? `Needed for every date · “${short(t.title)}”` : `Needed only once · “${short(t.title)}”`);
}
export const needRepeat = (e, t) => t.repeat || repeatFor(e.repeat);
// A task (or a step) becomes a requirement: the parent and the folder change, the date stays.
function joinEvent(t, e) {
  if (t.parent !== e.id && stepsOf(e.id, state.tasks).length >= NEEDS_MAX) { showToast(`An event holds ${NEEDS_MAX} requirements`); return null; }
  if (isQuest(t, goalsById()) || isSubQuest(t, goalsById())) { showToast('A quest cannot be a requirement of an event'); return null; }
  return attach(e, t, { today: state.today });
}
// Some dates of a series get their own title, notes, place, folder and reminder: they become an event of their own.
export async function separateDates(id, day) {
  const e = eventById(id); if (!e) return null;
  return changeDates(id, day, {}, { title: `Edit only some dates of “${short(e.title)}”?`, said: says(e, 'Separated ', ''), text: 'The dates that you choose become an event of their own, with their own title, notes, place and reminder.' });
}

/* ---------- folders ---------- */
const folderName = (id) => (id ? (folderById(id) || {}).name || 'folder' : 'Inbox');
// Replace the folder list (and optionally tasks / events in the same step), with Undo.
export function changeFolders(list, msg, { tasks = [], events = [], goals = [] } = {}) {
  return change(() => ({ folders: list, tasks, events, goals }), msg);
}
// Move a task (with its steps) into a folder. A step moved on its own becomes a task of its own.
export function moveToFolder(id, cat) {
  const t = taskById(id); if (!t) return;
  if (t.cat === cat && !mainsOf(t, state.links).length) { showToast(`“${short(t.title)}” is already in ${folderName(cat)}`); return; }
  const now = Date.now();
  const out = [{ ...t, cat, parent: '', updated: now }, ...stepsInto(id, cat, now)];
  return change(() => ({ tasks: out, links: noLinks(t) }), `Moved “${short(t.title)}” to ${folderName(cat)}${mainsOf(t, state.links).length ? ' · no longer a step' : ''}`);
}
export function moveEventToFolder(id, cat) {
  const e = eventById(id); if (!e || e.type === 'birthday') return;
  return change(() => patched(id, { cat }), `Moved “${short(e.title)}” to ${folderName(cat)}`);
}
export function restore(id) {
  const t = taskById(id); if (!t) return;
  const steps = t.closedAt ? under(id, (k) => k.status === 'deleted' && k.closedAt === t.closedAt) : []; // also shared ones that went with it
  return change(() => ({ tasks: [t, ...steps].map((x) => ({ ...x, status: 'active', closedAt: 0, updated: Date.now() })) }),
    `Restored “${short(t.title)}”${steps.length ? ` and ${plural(steps.length, 'step')}` : ''}`);
}
// The item in an open editor was deleted somewhere else. The editor has saved the typed text and closed; x = the item, or
// undefined when it is gone for good. `reopen` opens the editor again.
export const deletedElsewhere = (x) => x && (x.status || x.state) === 'deleted' && !madeHere(x);
export async function askRestore(x, giveBackItem, reopen) {
  const said = `“${short(x.title)}” was deleted on another device`;
  const back = async () => { await giveBackItem(x.id); reopen(); };
  if (windowOpen()) { showToast(said, back, null, 'Restore'); return; }
  if (await ask({ title: said, text: 'It is in Trash, with everything that you typed here.', cancel: 'Leave it in Trash', buttons: [{ label: 'Restore', value: 1, kind: 'primary' }] })) back();
}
// Two devices changed the same field, and one of them had no connection, so it did not know about the other change. The
// newer change stays; notes keep the text of both. list = [{ kind, id, at, fields: [{ field, mine, other, newer }], closedAt }] (sync.js)
const FIELD_WORDS = { title: 'Title', desc: 'Notes', date: 'Date', due: 'Deadline', repeat: 'Repeat', cat: 'Folder', parent: 'Part of', status: 'State', state: 'State', t: 'Time', start: 'Time', end: 'Time', endNext: 'Time',
  goal: 'Goal', place: 'Place', link: 'Link', target: 'Amount', unit: 'Unit', before: 'Reminder', at: 'Reminder', time: 'Reminder', off: 'Reminder' };
const STATE_WORDS = { active: 'open', done: 'completed', deleted: 'in Trash', paused: 'paused' };
function inWords(field, v) {
  if (field === 't') return !v ? 'none' : v.start || `“${short(v.text)}”`;
  if (field === 'date' || field === 'due') return v ? formatDay(v, state.today) : 'none';
  if (field === 'repeat') return v ? repeatLabel(v) : 'none';
  if (field === 'cat') return folderName(v);
  if (field === 'status' || field === 'state') return STATE_WORDS[v] || v;
  if (['title', 'place', 'start', 'goal', 'target', 'unit'].includes(field)) return v === '' ? 'none' : `“${short(String(v))}”`;
  return '';
}
// The question waits until nobody is typing and no window or editor is open.
const busy = () => windowOpen() || !!document.querySelector('.sheet:not([hidden])') || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName);
let clashAsk = Promise.resolve();
export async function bothChanged(list) {
  const isValue = (c) => !!VALUES[c.kind]; // a time, a place, a link: saved as a whole
  const itemOf = (c) => (isValue(c) ? taskById(VALUES[c.kind].owner(c.id)) : state[c.kind].find((x) => x.id === c.id));
  const wordOf = (c, f) => (c.kind === 'details' ? FIELD_WORDS[mainOf(c.id)] : FIELD_WORDS[f.field]) || 'Details';
  const nameOf = (c) => { const x = itemOf(c) || {}, of = x.target ? taskById(x.target) || eventById(x.target) || goalById(x.target) : c.kind === 'goals' && !x.title ? taskById(c.id) : x; return (of && of.title) || 'An item'; };
  // The versions to save: `older` = with the changes that lost.
  const build = (older, updated) => {
    const out = { tasks: [], events: [], goals: [], reminders: [], ...forEachOf(MAPS, () => ({})) };
    list.forEach((c) => {
      const x = itemOf(c); if (!x) return;
      if (isValue(c)) { const f = c.fields[0]; out[c.kind][c.id] = ((f.newer === 'mine') !== older ? f.mine : f.other) || null; return; }
      const v = { ...x };
      c.fields.forEach((f) => {
        const [a, b] = f.newer === 'mine' ? [f.mine, f.other] : [f.other, f.mine];
        v[f.field] = f.field === 'desc' ? joinNotes(a, b, NOTES_MAX) ?? a : older ? b : a;
        if (f.field === 'status') v.closedAt = v.status === 'active' ? 0 : x.closedAt || (c.closedAt && c.closedAt[0]) || c.at;
      });
      if (c.fields.some((f) => v[f.field] !== f.other)) out[c.kind].push({ ...v, updated: updated || Math.max(x.updated, c.at) });
    });
    return out;
  };
  list = list.filter(itemOf); if (!list.length) return;
  const order = Object.keys(FIELD_WORDS);
  list.forEach((c) => c.fields.sort((a, b) => order.indexOf(a.field) - order.indexOf(b.field)));
  const now = build(false);
  if (now.tasks.length + now.events.length + now.goals.length + now.reminders.length || MAPS.some((kind) => Object.keys(now[kind]).length)) apply(now);
  clashAsk = clashAsk.then(async () => {
    while (busy()) await pause(1000);
    // A field that was changed again meanwhile is settled.
    const stays = (c, f) => { const cur = isValue(c) ? state[c.kind][c.id] || '' : itemOf(c)[f.field] ?? '', a = f.newer === 'mine' ? f.mine : f.other; return f.field === 'desc' || JSON.stringify(cur) === JSON.stringify(a || ''); };
    list = list.filter(itemOf).map((c) => ({ ...c, fields: c.fields.filter((f) => stays(c, f)) })).filter((c) => c.fields.length);
    if (!list.length) return;
    const lines = [], choice = list.some((c) => c.fields.some((f) => f.field !== 'desc'));
    list.forEach((c) => {
      const said = new Set();
      c.fields.forEach((f) => {
        const word = wordOf(c, f); if (said.has(word)) return; said.add(word);
        const [a, b] = (f.newer === 'mine' ? [f.mine, f.other] : [f.other, f.mine]).map((v) => inWords(f.field, v));
        lines.push(`${list.length > 1 ? `“${short(nameOf(c))}” · ` : ''}${word}: ${f.field === 'desc' ? 'the texts of both devices are kept.' : a && b ? `${a} is newer and stays. The other change was ${b}.` : 'the newer change stays.'}`);
      });
    });
    const title = list.length === 1 ? `“${short(nameOf(list[0]))}” was changed on two devices` : `${list.length} items were changed on two devices`;
    const text = [...lines.slice(0, 6), ...(lines.length > 6 ? [`… and ${lines.length - 6} more`] : [])].join('\n');
    const older = await ask({ title, text, cancel: '', buttons: choice ? [{ label: 'Use the older one', value: 1 }, { label: 'Keep the newer one', value: 0, kind: 'primary' }] : [{ label: 'OK', value: 0, kind: 'primary' }] });
    if (older) await change(() => build(true, Date.now()), `The older change is back${list.length === 1 ? `: “${short(nameOf(list[0]))}”` : ''}`);
  }).catch(() => {});
}
export const sayGone = (id, title) => { if (!purgedHere(id)) showToast(`“${short(title)}” was deleted for good on another device`); };
export function restoreHabit(id) {
  const g = goalById(id); if (!g) return;
  return change(() => ({ goals: [{ ...g, ...withPause(g, false, state.today), updated: Date.now() }] }), `Restored habit “${short(g.title)}”`);
}
export function restoreEvent(id) {
  const e = eventById(id); if (!e) return;
  return change(() => { const now = Date.now(); return { events: [{ ...e, status: 'active', updated: now }], tasks: wentWith(e, state.tasks).map((t) => ({ ...t, status: 'active', closedAt: 0, updated: now })) }; }, `Restored “${short(e.title)}”`);
}
// Import a backup (v1 or v2 export). Same rules as v1: the same id is the same item, so it is skipped
// (importing twice never duplicates); unknown folders are created. Returns a report, or null.
// `cancelled`: the question about a backup was cancelled, so nothing was added.
export async function importData(data, palette) {
  const list = Array.isArray(data) ? data : data && data.tasks;
  if (!Array.isArray(list)) return null;
  const have = new Set(state.tasks.map((t) => t.id));
  const haveEv = new Set(state.events.map((e) => e.id));
  const folders = state.folders.map((f) => ({ ...f }));
  const known = new Set(folders.map((f) => f.id));
  const addFolder = (f) => { folders.push(f); known.add(f.id); };
  (Array.isArray(data.categories) ? data.categories : []).forEach((c) => {
    if (!c || c.id == null || !c.name || known.has(String(c.id))) return;
    addFolder({ ...c, id: String(c.id), name: String(c.name).slice(0, 40), color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : palette[folders.length % palette.length] });
  });
  const tasks = [], rejected = []; let skipped = 0;
  list.forEach((raw, i) => {
    const id = raw && typeof raw === 'object' && raw.id != null ? String(raw.id) : '';
    const why = !raw || typeof raw !== 'object' ? 'not a task' : !id ? 'no id'
      : typeof raw.title !== 'string' || !raw.title.trim() ? 'no title'
      : id.includes('/') || id.length > 200 || id === '.' || id === '..' ? 'id cannot be stored' : '';
    if (why) { rejected.push(`#${i + 1}: ${why}`); return; }
    if (have.has(id)) { skipped++; return; }
    const t = norm({ ...raw, id });
    if (t.cat && !known.has(t.cat)) addFolder({ id: t.cat, name: t.cat.charAt(0).toUpperCase() + t.cat.slice(1), color: palette[folders.length % palette.length] });
    tasks.push(t); have.add(id);
  });
  const events = (Array.isArray(data.events) ? data.events : []).filter((e) => e && e.id != null && typeof e.title === 'string' && !String(e.id).includes('/') && !haveEv.has(String(e.id)))
    .map((e) => normEvent({ ...e, id: String(e.id) }));
  const haveGoal = new Set(state.goals.map((g) => g.id));
  const goals = (Array.isArray(data.goals) ? data.goals : []).filter((g) => g && g.id != null && !String(g.id).includes('/') && !haveGoal.has(String(g.id))).map((g) => normGoal({ ...g, id: String(g.id) }));
  // Times of day, reminders … of the items that are added now (nothing of an item you already have is changed). Amounts
  // of a day that has none yet are added for all.
  const fresh = new Set([...tasks, ...events, ...goals].map((x) => x.id));
  const values = forEachOf(MAPS, (kind) => {
    const { part, adds, fromFile } = VALUES[kind], all = Array.isArray(data[part]) ? data[part] : [];
    return Object.fromEntries(all.filter(Boolean).map((x) => [String(x.id || (x.goal && x.date ? logKey(x.goal, x.date) : '')), fromFile(x)])
      .filter(([id, v]) => id && v && !id.includes('/') && (adds ? !state[kind][id] : fresh.has(VALUES[kind].owner(id)))));
  });
  const haveRem = new Set(state.reminders.map((r) => r.id));
  const reminders = (Array.isArray(data.reminders) ? data.reminders : []).filter((r) => r && r.id != null && !String(r.id).includes('/') && fresh.has(String(r.target)) && !haveRem.has(String(r.id))).map((r) => normReminder(r));
  const newFolders = folders.length - state.folders.length;
  const cats = (Array.isArray(data.categories) ? data.categories : []).filter((c) => c && state.folders.some((f) => f.id === String(c.id))).length;
  const report = { hadFolders: cats, hadEvents: (Array.isArray(data.events) ? data.events : []).filter((e) => e && haveEv.has(String(e.id))).length, hadGoals: (Array.isArray(data.goals) ? data.goals : []).filter((g) => g && haveGoal.has(String(g.id))).length,
    inFile: list.length, added: tasks.length, skipped, rejected, events: events.length, folders: newFolders, goals: goals.length };
  if (!tasks.length && !events.length && !newFolders && !goals.length && !Object.keys(values.logs).length) return report;
  const done = await change(() => ({ tasks, added: tasks.map((t) => t.id), events, addedEvents: events.map((e) => e.id), folders: newFolders ? folders : null, goals, ...values, reminders }),
    `Imported ${plural(tasks.length, 'task')}${events.length ? ` · ${plural(events.length, 'event')}` : ''}${newFolders ? ` · ${plural(newFolders, 'folder')}` : ''}`);
  return done ? report : { ...report, cancelled: true };
}

/* ---------- goals ---------- */
// The details of a quest; one without them started on the day it was made.
const detailsOf = (t) => goalById(t.id) || newQuestGoal(t, { start: ymd(new Date(t.created || Date.now())) });
export const FOCUS_MAX = 3;
const inFocus = () => state.goals.filter((g) => g.type === 'quest' && g.focus && g.state === 'active' && (taskById(g.id) || {}).status === 'active' && !taskById(g.id).parent);

// The reminder chosen in the window of a new item: { before, at } or { time } for a habit. null = none, also not the
// default one of a deadline; undefined = nothing chosen.
function newReminder(kind, target, r) {
  if (r === undefined || (r === null && kind === 'habit')) return [];
  const now = Date.now();
  return [{ id: remIdOf(kind, target), kind, target, ...(r || { off: true }), created: now, readUntil: now, updated: now }];
}
// A quest is a v1 main task + a v2 goal document with the same id.
export async function addQuest({ title, cat = '', due = '', measure = 'steps', goal = 10, unit = '', focus, reminder } = {}) {
  if (!title || !title.trim()) return null;
  const now = Date.now(), id = newId(), { title: name, rest } = splitTitle(title);
  if (rest.length > NOTES_MAX) { showToast(TOO_LONG); return null; }
  const t = norm({ id, title: name, desc: rest, cat, due, kind: measure === 'count' ? 'count' : '', goal: measure === 'count' ? goal : 0,
    order: topOrder(), created: now, updated: now });
  const g = normGoal({ id, type: 'quest', measure, unit, focus: focus === undefined ? inFocus().length < FOCUS_MAX : focus, start: state.today });
  const res = await change(() => ({ tasks: [t], added: [id], goals: [g], reminders: newReminder('task', id, reminder) }), `New quest “${short(t.title)}”${g.focus ? ' · in Focus' : ''}${rest ? REST : ''}`);
  return res && id;
}
// Changes in the quest editor. taskPatch → the v1 task, goalPatch → the v2 goal document.
export async function updateQuest(id, taskPatch = {}, goalPatch = {}, msg = null) {
  if (!taskById(id)) return null;
  // "Now" or "Target" was typed, and the number is at its target now: the message offers to complete the quest.
  const is = { ...taskById(id), ...taskPatch }, full = ('goal' in taskPatch || 'count' in taskPatch) && is.kind === 'count' && is.status === 'active' && is.goal > 0 && is.count >= is.goal;
  if (full) msg = `Target reached: ${is.count} / ${is.goal}! Complete “${short(is.title)}”?`;
  return change(() => {
    const t = taskById(id); if (!t) return null;
    const g = detailsOf(t);
    const tp = { ...taskPatch };
    if (goalPatch.measure) { tp.kind = goalPatch.measure === 'count' ? 'count' : ''; if (goalPatch.measure === 'count' && !t.goal && !tp.goal) tp.goal = 10; }
    return { tasks: Object.keys(tp).length ? [{ ...t, ...tp, updated: Date.now() }] : [], goals: [{ ...g, ...goalPatch, updated: Date.now() }], goalsWere: [g] };
  }, msg, full ? { label: 'Complete the quest', fn: () => toggleDone(id) } : null, (msg ? inARow('quest', id, { ...taskPatch, ...goalPatch }) : typedText('quest', id, taskById(id).title, { ...taskPatch, ...goalPatch })));
}
export function setFocus(id, on) {
  const t = taskById(id); if (!t) return;
  if (on && inFocus().length >= FOCUS_MAX) { showToast(`Focus holds ${FOCUS_MAX} quests. Take one out first.`); return; }
  const g = detailsOf(t);
  return change(() => ({ goals: [{ ...g, focus: on, updated: Date.now() }] }), on ? `“${short(t.title)}” is in Focus` : `“${short(t.title)}” left Focus`);
}
export function pauseGoal(id, paused) {
  const t = taskById(id), base = goalById(id) || (t && detailsOf(t));
  if (!base) return;
  const name = base.type === 'habit' ? base.title : t ? t.title : '';
  const next = base.type === 'habit' ? withPause(base, paused, state.today) : { state: paused ? 'paused' : 'active', focus: paused ? false : base.focus };
  return change(() => ({ goals: [{ ...base, ...next, updated: Date.now() }] }),
    `${paused ? 'Paused' : 'Resumed'} “${short(name)}”`);
}
// +1 / −1 on a count quest (v1's count field). Reaching the target offers to complete it, like v1.
export async function bumpQuest(id, delta) {
  const t = taskById(id); if (!t || t.kind !== 'count') return;
  const count = Math.max(0, t.count + delta);
  if (count === t.count) return;
  const key = logKey(id, state.today);
  const reached = t.goal && t.count < t.goal && count >= t.goal;
  const extra = reached ? { label: 'Complete the quest', fn: () => toggleDone(id) } : null;
  const res = await change(() => ({ tasks: [{ ...t, count, updated: Date.now() }], logs: { [key]: Math.max(0, (state.logs[key] || 0) + (count - t.count)) } }),
    reached ? `Target reached: ${count} / ${t.goal}! Complete “${short(t.title)}”?` : `${short(t.title)}: ${count} / ${t.goal}`, extra);
  if (res && reached) goalDone(t);
  return res;
}
export async function addHabit({ title, target = 1, unit = 'times', per = 'day', days, cat = '', quest = '', reminder } = {}) {
  if (!title || !title.trim()) return null;
  const g = normGoal({ id: newId(), type: 'habit', title: title.trim(), target, unit, per, days, cat, quest, start: state.today });
  const res = await change(() => ({ goals: [g], reminders: newReminder('habit', g.id, reminder) }), `New habit “${short(g.title)}”`);
  return res && g.id;
}
export async function updateHabit(id, patch, msg = null) {
  const h = goalById(id); if (!h) return null;
  return change(() => { const g = goalById(id); return g ? { goals: [{ ...g, ...withRule(g, patch, state.today), updated: Date.now() }] } : null; }, msg, null, msg ? inARow('habit', id, patch) : typedText('habit', id, h.title, patch));
}
export function removeGoal(id) {
  const g = goalById(id); if (!g) return;
  return change(() => ({ goals: [{ ...g, state: 'deleted', updated: Date.now() }] }), `Deleted habit “${short(g.title)}” · it is in Trash`);
}
// Set the amount for a habit on a day (default: today). Message with Undo.
export async function logHabit(id, amount, date = state.today) {
  const g = goalById(id); if (!g) return;
  const a = Math.max(0, Math.min(100000, round2(amount) || 0)), rule = g.per === 'week' || ruleOn(g, date).per === 'week' ? weekRule(g, date) : ruleOn(g, date);
  const key = logKey(id, date);
  if ((state.logs[key] || 0) === a) return;
  const was = state.logs[key] || 0;
  const daily = rule.per === 'day'; // the amount that counted on that day
  const met = daily && was < rule.target && a >= rule.target;
  const week = daily ? 0 : weekTotal(g, state.logs, date);
  const weekMet = !daily && week < rule.target && round2(week - was + a) >= rule.target;
  const when = date === state.today ? 'today' : formatDay(date, state.today);
  const res = await change(() => ({ logs: { [key]: a } }), `${short(g.title)}: ${a}${daily ? ' / ' + rule.target : ''} ${unitFor(daily ? rule.target : a, g.unit)} ${when}${met ? ' · done' : ''}`);
  if (res && (met || weekMet)) goalDone(g);
  return res;
}

/* ---------- reminders ---------- */
const BEFORE_WORDS = { 0: 'at the time', 15: '15 minutes before', 60: '1 hour before', 180: '3 hours before', 1440: '1 day before', 2880: '2 days before', 10080: '1 week before', 43200: '1 month before' };
// Set (or switch off) the reminder of an item. kind: 'task' | 'event' | 'habit'. With Undo.
export function setReminder(kind, target, patch) {
  const id = remIdOf(kind, target);
  const old = state.reminders.find((r) => r.id === id);
  const now = Date.now();
  const next = { ...(old || { id, kind, target, created: now }), auto: false, ...patch, updated: now, readUntil: Math.max((old && old.readUntil) || 0, now), snoozeUntil: 0 };
  if (!old || old.off || old.auto) next.created = now; // a new rule never fires for moments already past
  const msg = next.off ? 'Reminder off' : next.at ? `Reminder: ${formatDay(next.at.slice(0, 10), state.today)} ${next.at.slice(11)}`
    : next.time ? `Reminder: every planned day at ${next.time}` : `Reminder: ${BEFORE_WORDS[next.before] || next.before + ' minutes before'}`;
  return change(() => ({ reminders: [next] }), msg);
}
const remIdOf = (kind, target) => `${kind[0]}_${target}`;
// Read / snooze: quiet (no Undo message), synced to every device.
export async function readReminders(list, { snoozeFor = 0 } = {}) {
  if (!list.length || !(await beforeFirstChange())) return;
  const now = Date.now();
  apply({ reminders: list.map((r) => ({ ...r, readUntil: now, snoozeUntil: snoozeFor ? now + snoozeFor : 0, updated: now })) });
}

// Drag a task onto Goals → it becomes a quest (it keeps its steps; a step dragged alone becomes its own task).
export function makeQuest(id) {
  const t = taskById(id); if (!t || t.status !== 'active') return;
  const now = Date.now();
  const focus = inFocus().length < FOCUS_MAX;
  const old = goalById(id); // a sub-goal pulled out again keeps its details (why, plan, unit, start…)
  const g = old && old.type === 'quest' && old.state !== 'deleted' ? { ...old, focus, updated: now }
    : newQuestGoal(t, { focus, start: state.today });
  return change(() => ({ tasks: t.parent ? [{ ...t, parent: '', updated: now }] : [], links: noLinks(t), goals: [g] }), `“${short(t.title)}” is now a quest${g.focus ? ' · in Focus' : ''}`);
}
/* ---------- a step of one or several tasks (steps.js) ---------- */
// All further main tasks of `t` are taken away.
const noLinks = (t) => Object.fromEntries(mainsOf(t, state.links).filter((m) => state.links[linkKey(t.id, m)]).map((m) => [linkKey(t.id, m), null]));
const inside = (id, mainId) => isAbove(id, mainId, taskById, state.links); // is `id` the task `mainId`, or something above it?
const wordFor = (t) => (isGoal(t, goalsById()) ? 'part' : 'step');
// The step leaves `from` (if it is there) and goes to `to`, at the place `order`. from = its first main task, or a further
// one. → { task, links }: the new version of the task (or null: it does not change) and of the links
function moved(t, from, to, order, now) {
  const links = {}, was = from !== t.parent && state.links[linkKey(t.id, from)], there = state.links[linkKey(t.id, to.id)];
  if (was) return { task: null, links: { [linkKey(t.id, from)]: null, ...(t.parent === to.id ? {} : { [linkKey(t.id, to.id)]: { order } }) } };
  if (there) links[linkKey(t.id, to.id)] = null;
  return { task: { ...t, parent: to.id, cat: to.cat, order, updated: now }, links };
}
// Drag a task onto a quest card or a task → it becomes one of its steps, and moves to its folder (v1 rule). `from`: the main
// task under which it was dragged. It leaves that one; the message offers to keep both.
export function makeStep(id, parentId, from = '') {
  const t = taskById(id), q = taskById(parentId) || eventById(parentId); if (!t || !q || t.id === q.id) return;
  if (!taskById(parentId)) {
    const j = t.parent !== q.id && joinEvent(t, q); if (!j) return;
    const now = Date.now(), out = [{ ...j.task, order: endOrder(q.id), updated: now }, ...stepsInto(id, q.cat, now)];
    return change(() => ({ tasks: out, events: [{ ...withNeed(q, id, j.value, state.tasks), updated: now }] }), `“${short(q.title)}” needs “${short(t.title)}”`);
  }
  if (inside(id, parentId)) return; // never inside itself
  const old = taskById(from || t.parent), now = Date.now(), m = moved(t, from || t.parent, q, t.parent === q.id ? t.order : endOrder(q.id), now); // the last step
  const out = m.task ? [m.task, ...stepsInto(id, q.cat, now)] : [], sub = wordFor(t) === 'part';
  const both = canWriteNew() && old && old.status === 'active' && old.id !== q.id && canLink(id, old.id) && { label: `Keep it in “${short(old.title, 20)}” too`, fn: () => addMain(id, old.id) };
  const g = goalById(id);
  return change(() => ({ tasks: out, links: m.links, goals: sub && g && g.focus ? [{ ...g, focus: false, updated: now }] : [] }), // Focus holds main quests only
    `Added “${short(t.title)}” as a ${wordFor(t)} of “${short(q.title)}”`, both || null);
}
// The task gets one more main task and keeps the others.
export function addMain(id, mainId) {
  const t = taskById(id), q = taskById(mainId); if (!t || !q || inside(id, mainId)) return undefined;
  const has = mainTasks(t), ev = t.parent && eventById(t.parent);
  if (has.some((m) => m.id === mainId)) { showToast(`“${short(t.title)}” is already a ${wordFor(t)} of “${short(q.title)}”`); return undefined; }
  if (!canWriteNew() || !canLink(id, mainId) || (!has.length && !ev)) return makeStep(id, mainId);
  return change(() => ({ links: { [linkKey(id, mainId)]: { order: endOrder(mainId) } } }), `“${short(t.title)}” is now a ${wordFor(t)} of ${has.length ? `“${short(has[0].title)}” and ` : ''}“${short(q.title)}”${has.length > 1 ? ` and ${has.length - 1} more` : ''}`);
}
// … and one main task less. If it was the first one, the next one takes its place, or the task stands on its own in its folder.
export function dropMain(id, mainId) {
  const t = taskById(id); if (!t) return undefined;
  const key = linkKey(id, mainId), now = Date.now(), name = (taskById(mainId) || eventById(mainId) || { title: '' }).title;
  const msg = `“${short(t.title)}” is no longer a ${wordFor(t)} of “${short(name)}”`;
  if (t.parent !== mainId) return state.links[key] ? change(() => ({ links: { [key]: null } }), msg) : undefined;
  const next = mainTasks(t).find((m) => m.id !== mainId); if (!next) return moveToFolder(id, t.cat);
  const k = linkKey(id, next.id);
  return change(() => ({ tasks: [{ ...t, parent: next.id, cat: next.cat, order: orderIn(t, next.id, state.links), updated: now }, ...(next.cat === t.cat ? [] : stepsInto(id, next.cat, now))], links: { [k]: null } }), msg);
}

// Drag a step onto another step: put it above or below that step (and, from another list, make it a step of
// that task — moving into its folder, v1 rule). Siblings are renumbered in their new order. With Undo.
// main: the task in whose list the target stands; from: the one in whose list the step stood (a step can have several).
export function placeStep(id, targetId, below, { main = '', from = '' } = {}) {
  const t = taskById(id), r = taskById(targetId); if (!t || !r || t.id === r.id || !(main || r.parent)) return;
  const ev = main && taskById(main) ? null : eventOf(r), parent = ev || taskById(main || r.parent); if (!parent) return;
  const joins = ev && t.parent !== ev.id ? joinEvent(t, ev) : null; if (ev && t.parent !== ev.id && !joins) return;
  if (!ev && inside(id, parent.id)) return; // never inside itself
  const now = Date.now(), links = {}, tasks = [], here = mainsOf(t, state.links).includes(parent.id);
  const sibs = stepsIn(parent.id).filter((x) => x.id !== id);
  const was = sibs.map((x) => orderIn(x, parent.id, state.links)), base = Math.min(...was, here ? orderIn(t, parent.id, state.links) : 1, 1);
  sibs.splice(sibs.findIndex((x) => x.id === r.id) + (below ? 1 : 0), 0, t);
  sibs.forEach((x, i) => {
    const order = base + i;
    if (x.id === id && !here) {
      const m = joins ? { task: { ...joins.task, order, cat: parent.cat, updated: now }, links: {} } : moved(t, from || t.parent, parent, order, now);
      if (m.task) tasks.push(m.task); Object.assign(links, m.links);
    } else if (orderIn(x, parent.id, state.links) === order) return;
    else if (x.parent === parent.id) tasks.push({ ...x, order, updated: now });
    else links[linkKey(x.id, parent.id)] = { order };
  });
  if (!here && tasks.some((x) => x.id === id && x.cat !== t.cat)) tasks.push(...stepsInto(id, parent.cat, now).filter((k) => taskById(k.id).cat !== parent.cat));
  return change(() => ({ tasks, links, events: joins ? [{ ...withNeed(ev, id, joins.value, state.tasks), updated: now }] : [] }), joins ? `“${short(ev.title)}” needs “${short(t.title)}”` : here ? `Moved “${short(t.title)}” ${below ? 'below' : 'above'} “${short(r.title)}”` : `Added “${short(t.title)}” as a step of “${short(parent.title)}”`);
}

// Resize an event in the schedule of `day` (start and end in 15-minute steps).
export async function resizeEvent(id, start, end, day) {
  const e = eventById(id); if (!e) return null;
  if (e.start === start && e.end === end) return null;
  return changeDates(id, day, { start, end }, { title: `Change the time of “${short(e.title)}”?`, said: says(e, '', clock(normEvent({ ...e, start, end }))) });
}

// Drag a task to a place in a folder list. The list (ids in the order shown) becomes the folder's own order;
// the folder is switched to "your order" (folder field sort: 'manual'; the Inbox remembers it on this device).
export function placeInList(id, targetId, below, visibleIds, cat) {
  const t = taskById(id); if (!t || id === targetId) return;
  const ids = visibleIds.filter((x) => x !== id);
  const at = ids.indexOf(targetId); if (at < 0) return;
  ids.splice(at + (below ? 1 : 0), 0, id);
  const now = Date.now();
  const out = [];
  ids.forEach((x, i) => {
    const k = x === id ? { ...t, cat, parent: '' } : taskById(x); if (!k) return;
    if (k.order !== i + 1 || x === id) out.push({ ...k, order: i + 1, updated: now });
  });
  if (t.cat !== cat) out.push(...stepsInto(id, cat, now));
  const f = folderById(cat);
  const folders = f && f.sort !== 'manual' ? state.folders.map((x) => (x.id === cat ? { ...x, sort: 'manual' } : { ...x })) : null;
  if (!f && cat === '') savePrefs({ inboxSort: 'manual' });
  const r = taskById(targetId);
  return change(() => ({ tasks: out, links: noLinks(t), folders }), `Moved “${short(t.title)}” ${below ? 'below' : 'above'} “${short(r ? r.title : '')}”${folders || (!f && cat === '') ? ' · this folder keeps your order now' : ''}`);
}
