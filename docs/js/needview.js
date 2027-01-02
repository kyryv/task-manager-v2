// How steps and requirements look: one row for both editors, and the mark on an event that is not ready yet
// (Day, Calendar, Folders and its editor). The rules are in needs.js.
import { loadPrefs, savePrefs, set, state } from './state.js?v=1.0.134';
import { formatDay, isDueSoon, isOverdue, progressOf, stepsOf } from './model.js?v=1.0.134';
import { ASK_KINDS, asksFor, askOf, doneFor, leadOf, leadText, needState, waitsFor } from './needs.js?v=1.0.134';
import { icon } from './icons.js?v=1.0.134';
import { esc } from './helpers.js?v=1.0.134';
import { eventById, mainTasks, stepsIn, taskById, tooLateFor } from './lookup.js?v=1.0.134';
import { dayOf } from './steps.js?v=1.0.134';

const inOrder = (list) => list.sort((a, b) => a.order - b.order);

/* ---------- is the event ready? ---------- */
export const asksOn = (e) => ASK_KINDS.filter((k) => askOf(e, k, state.tasks)); // ['time', 'place']: not known yet
export function needsOn(e, day) { // null = it needs nothing (now)
  const n = needState(e, day, state.tasks, state.today), asks = n && n.open ? asksOn(e) : [];
  return asks.length && asks.length === n.open ? { ...n, no: asks.join(' or ') } : n; // no: only this is missing
}
// The icon of a task, if it is there to find a time or a place
export const askIcon = (t) => { const e = t.parent && eventById(t.parent), k = e && asksFor(e, t); return k === 'time' ? 'time' : k ? 'offline' : ''; };
// How far a task is → [icon, colour, what its button does]. asks = false: without the icon of a missing time or place.
export function statusIcon(t, asks = true) {
  if (t.status === 'done') return ['done', 'ok', 'Reopen'];
  if (isOverdue(t, state.today)) return ['overdue', 'overdue', 'Complete'];
  if (t.due) return ['deadline', 'soon', 'Complete']; // deadline flags are always yellow (user request)
  return [(asks && askIcon(t)) || 'task', 'muted', 'Complete'];
}
export const needCls = (n) => (!n ? '' : n.state === 'ready' ? ' isready' : n.state === 'late' ? ' notready toolate' : ' notready');
export const needWords = (n) => (!n ? '' : n.state === 'ready' ? 'Ready' : `${n.no ? `no ${n.no} yet` : `${n.open} to do first`}${n.state === 'late' ? ', late' : ''}`);
// "🔒 2 to do first"; short: "🔒 2"; ready: a green check
export function needMark(n, { short = false } = {}) {
  if (!n) return '';
  if (n.state === 'ready') return `<span class="needs" title="Ready: everything is done">${icon('check', 12, 'Ready')}</span>`;
  return `<span class="needs" title="Not ready: ${needWords(n)}">${icon('lock', 12, short ? 'Not ready,' : '')}<span>${short ? n.open : n.no ? `No ${n.no} yet` : `${n.open} to do first`}</span></span>`;
}
// The line under the title in the editor of the event.
export function needBanner(n) {
  if (!n) return '';
  if (n.state === 'ready') return `<div class="needban isready">${icon('done', 16)}<span>Ready: everything is done</span></div>`;
  return `<div class="needban${needCls(n)}">${icon('lock', 16)}<span>Not ready yet: ${n.no ? `no ${n.no}` : `${n.open} to do first`}${n.state === 'late' ? '. Something is late' : ''}</span></div>`;
}

/* ---------- a task or a goal with open steps: its button folds them ---------- */
// Which ones are folded is a matter of this device, like the sizes of the panels.
export const isFolded = (id) => (loadPrefs().folded || []).includes(id);
export function fold(id) {
  const was = loadPrefs().folded || [], now = was.includes(id) ? was.filter((x) => x !== id) : [...was.filter(taskById), id];
  savePrefs({ folded: now });
  set({});
}
// → the button, or '' when there is nothing to fold: then it completes the task. ic = its icon. folders.js moves the icons.
export function foldBtn(t, cls, ic = 'quest') {
  const n = stepsIn(t.id).filter((s) => s.status === 'active').length; if (!n || t.status !== 'active' || t.kind === 'count') return '';
  const shut = isFolded(t.id), label = `${shut ? 'Show' : 'Hide'} ${n === 1 ? 'the open step' : `the ${n} open steps`} of “${t.title}”`;
  return `<button type="button" class="check foldbtn ${cls}" data-fold="${esc(t.id)}" aria-expanded="${!shut}" aria-label="${esc(label)}" title="${shut ? 'Show' : 'Hide'} the steps"><span class="hic">${icon(ic, 16)}</span><span class="hbk">${icon(shut ? 'right' : 'unfold', 16)}</span></button>`;
}

/* ---------- the rows ---------- */
const progress = (done, all, word) => (all ? `<div class="prog"><span>${done} / ${all} ${word}</span><span class="bar"><i style="width:${(done / all) * 100}%"></i></span></div>` : '');
const stepRow = (s, done, extra = '') => `<li class="row${done ? ' done' : ''}" data-goto="${esc(s.id)}" data-drag-id="${esc(s.id)}" data-drop="steprow" data-row-id="${esc(s.id)}" data-under="${esc(s.parent)}" tabindex="0" data-kbclick>
      <button type="button" class="check ${done ? 'ok' : isOverdue(s, state.today) ? 'overdue' : 'muted'}" data-stepdone="${esc(s.id)}" aria-label="${done ? 'Reopen' : 'Complete'} “${esc(s.title)}”">${icon(done ? 'done' : askIcon(s) || 'task', 16)}</button>
      <span class="title">${esc(s.title)}</span><span class="meta">${extra}${s.due ? `<span class="m">due ${formatDay(s.due, state.today)}</span>` : s.date ? `<span class="m">${formatDay(s.date, state.today)}</span>` : ''}</span></li>`;
// A step that several tasks need: two circles, and their names as a tooltip. main: the task under which it stands here
export function sharedMark(t, main) {
  const others = mainTasks(t).filter((m) => m.id !== main); if (!main || !others.length) return '';
  const text = `Also a step of ${others.map((m) => `“${m.title}”`).join(' and ')}`;
  return `<span class="rb" title="${esc(text)}">${icon('shared', 16, esc(text))}</span>`;
}
// "due Fri" or "planned for Fri": the day of a main task
export const mainDay = (m) => `${m.due ? 'due' : 'planned for'} ${formatDay(dayOf(m), state.today)}`;
// A step whose day is after the day of its main task
export function lateMark(t) {
  const m = tooLateFor(t); if (!m) return '';
  const text = `After its main task “${m.title}” (${mainDay(m)})`;
  return `<span class="rb after" title="${esc(text)}">${icon('after', 16, esc(text))}</span>`;
}
// The steps of a task as a folder shows them: a line each, the steps of a step below it, what is done at the end.
// open: the attribute with which a row opens its task
export function stepTree(id, open = 'data-goto') {
  const steps = stepsIn(id), isDone = (s) => s.status === 'done', out = [];
  const add = (s, main, depth) => {
    const [ic, cls, verb] = statusIcon(s), p = progressOf(s, state.tasks, state.links), day = s.due || s.date, done = isDone(s);
    out.push(`<li class="trow${done ? ' done' : ''}${depth ? ' step' : ''}" ${open}="${esc(s.id)}" data-drag-id="${esc(s.id)}" data-drop="steprow" data-row-id="${esc(s.id)}" data-under="${esc(main)}" style="--depth:${depth}" tabindex="0" data-kbclick>
      <button type="button" class="check ${cls}" data-stepdone="${esc(s.id)}" aria-label="${verb} “${esc(s.title)}”">${icon(ic, 16)}</button>
      <span class="title">${esc(s.title)}</span><span class="wc${done ? '' : isOverdue(s, state.today) ? ' overdue' : isDueSoon(s, state.today) ? ' soon' : ''}">${day && !done ? formatDay(day, state.today) : ''}</span><span class="wi">${p.all ? `<span class="wt">${p.done}/${p.all}</span>` : ''}${lateMark(s)}${sharedMark(s, main)}</span></li>`);
    if (!done && depth < 2) stepsIn(s.id).filter((x) => !isDone(x)).forEach((x) => add(x, s.id, depth + 1));
  };
  [...steps.filter((s) => !isDone(s)), ...steps.filter(isDone)].forEach((s) => add(s, id, 0));
  const late = steps.filter(tooLateFor), m = late.length && tooLateFor(late[0]);
  const warn = m ? `<div class="warn after" role="note">${icon('after', 16)}<span>${late.length === 1 ? `“${esc(late[0].title)}” is` : `${late.length} steps are`} after ${m.id === id ? 'this task' : `“${esc(m.title)}”`} (${mainDay(m)}).</span></div>` : '';
  return progress(steps.filter(isDone).length, steps.length, 'done') + warn + (out.length ? `<ul class="tbl steptree">${out.join('')}</ul>` : '');
}
// The requirements of an event, for its date `day`.
export function needRows(e, day) {
  const list = inOrder(stepsOf(e.id, state.tasks)); if (!list.length) return '';
  const { today } = state, done = list.filter((t) => doneFor(e, t, day, today)).length;
  const first = list.filter((t) => t.status === 'active' && !doneFor(e, t, day, today)).map((t) => waitsFor(e, t, today)).filter((d) => d && d < day).sort()[0];
  return progress(done, list.length, 'done') + `<ul class="rows">${list.map((t) => {
    const lead = t.status === 'active' ? leadText(leadOf(e, t, today)) : '', is = doneFor(e, t, day, today);
    return stepRow(is && t.status === 'active' ? { ...t, due: '', date: '' } : t, is, lead && !is ? `<span class="m lead">${lead}</span>` : ''); // its date is already the one for the next time
  }).join('')}</ul>${e.repeat ? `<span class="muted small">${first && day >= today ? `Still open for ${formatDay(first, today)}. After that, they come back for this date.` : 'They come back for each date of the event.'}</span>` : ''}`;
}
