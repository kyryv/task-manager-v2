// How steps and requirements look: one row for both editors, and the mark on an event that is not ready yet
// (Day, Calendar, Folders and its editor). The rules are in needs.js.
import { state } from './state.js?v=1.0.126';
import { formatDay, isOverdue, stepsOf } from './model.js?v=1.0.126';
import { ASK_KINDS, asksFor, askOf, doneFor, leadOf, leadText, needState, waitsFor } from './needs.js?v=1.0.126';
import { icon } from './icons.js?v=1.0.126';
import { esc } from './helpers.js?v=1.0.126';
import { eventById } from './lookup.js?v=1.0.126';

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

/* ---------- the rows ---------- */
const progress = (done, all, word) => (all ? `<div class="prog"><span>${done} / ${all} ${word}</span><span class="bar"><i style="width:${(done / all) * 100}%"></i></span></div>` : '');
const stepRow = (s, done, extra = '') => `<li class="row${done ? ' done' : ''}" data-goto="${esc(s.id)}" data-drag-id="${esc(s.id)}" data-drop="steprow" data-row-id="${esc(s.id)}" tabindex="0" data-kbclick>
      <button type="button" class="check ${done ? 'ok' : isOverdue(s, state.today) ? 'overdue' : 'muted'}" data-stepdone="${esc(s.id)}" aria-label="${done ? 'Reopen' : 'Complete'} “${esc(s.title)}”">${icon(done ? 'done' : askIcon(s) || 'task', 16)}</button>
      <span class="title">${esc(s.title)}</span><span class="meta">${extra}${s.due ? `<span class="m">due ${formatDay(s.due, state.today)}</span>` : s.date ? `<span class="m">${formatDay(s.date, state.today)}</span>` : ''}</span></li>`;
export function stepRows(id) {
  const steps = inOrder(stepsOf(id, state.tasks));
  return progress(steps.filter((s) => s.status === 'done').length, steps.length, 'done') + `<ul class="rows">${steps.map((s) => stepRow(s, s.status === 'done')).join('')}</ul>`;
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
