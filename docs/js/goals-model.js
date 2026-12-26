// Goals (Phase 5): pure rules, no DOM. Two kinds:
//   Quest — achieve once, then it goes to Done, or to the trophy shelf if the user says so. A quest IS a v1 main task (title, folder, deadline,
//           steps = its v1 sub-tasks, or a v1 count goal: kind 'count', goal, count), so v1 keeps showing it.
//           Extra v2 details live in users/{uid}/goals/{taskId} { type: 'quest', ... }, which v1 never reads.
//           A v1 count goal without such a document is a quest too.
//   Habit — keep doing: an amount (+ unit) per day or per week. v2 only: users/{uid}/goals/{id} { type: 'habit' }.
// Daily amounts: users/{uid}/goallog/{goalId}_{YYYY-MM-DD} { goal, date, amount } (habits; for count quests the
// net change of that day, as history — the total stays on the v1 task).
import { addDays, parseD, ymd, daysBetween, stepsOf } from './model.js?v=1.0.113';

const okDate = (s) => (typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) ? s : '');
const str = (s, n) => (typeof s === 'string' ? s.slice(0, n) : '');
export const UNITS = ['minutes', 'times', 'pages', 'km', 'glasses', 'hours', 'steps', 'words'];
// "1 time", "2 times". Only our own units change; a unit that the user typed stays as it is.
export const unitFor = (n, unit) => (n === 1 && UNITS.includes(unit) && unit !== 'km' ? (unit === 'glasses' ? 'glass' : unit.slice(0, -1)) : unit);

export function normGoal(g, now = Date.now()) {
  const base = { id: String(g.id), type: g.type === 'habit' ? 'habit' : 'quest', updated: +g.updated || now, created: +g.created || now };
  const state = ['active', 'paused', 'deleted'].includes(g.state) ? g.state : 'active';
  if (base.type === 'quest') {
    return {
      ...base, state,
      measure: g.measure === 'count' ? 'count' : 'steps',
      unit: str(g.unit, 30),
      doneWhen: str(g.doneWhen, 300), why: str(g.why, 1000), obstacle: str(g.obstacle, 1000), plan: str(g.plan, 1000),
      focus: !!g.focus,
      ...(typeof g.trophy === 'boolean' ? { trophy: g.trophy } : {}),
      start: okDate(g.start),
    };
  }
  const days = Array.isArray(g.days) ? [...new Set(g.days.map(Number).filter((d) => d >= 1 && d <= 7))].sort() : [];
  return {
    ...base, state,
    title: str(g.title, 300) || 'Habit',
    cat: g.cat != null ? String(g.cat) : '',
    target: Math.max(1, Math.min(100000, Math.round(+g.target) || 1)),
    unit: str(g.unit, 30) || 'times',
    per: g.per === 'week' ? 'week' : 'day',
    days: days.length ? days : [1, 2, 3, 4, 5, 6, 7],
    quest: g.quest ? String(g.quest) : '',
    start: okDate(g.start),
  };
}
export const logKey = (goal, date) => `${goal}_${date}`;
export const amountOn = (logs, goal, date) => +(logs[logKey(goal, date)] || 0);

/* ---------- dates: weeks run Monday → Sunday ---------- */
export const weekday = (date) => { const d = parseD(date).getDay(); return d === 0 ? 7 : d; }; // Mon 1 … Sun 7
export const weekStart = (date) => addDays(date, 1 - weekday(date));
export const weekDays = (date) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(date), i));

/* ---------- quests ---------- */
export function isQuest(t, goalsById) {
  if (!t || t.parent || t.status === 'deleted') return false;
  const g = goalsById.get(t.id);
  return (g && g.type === 'quest' && g.state !== 'deleted') || t.kind === 'count';
}
// A sub-goal: a quest that is a step of another quest or task. It keeps its own progress, pace and steps,
// and counts as one step of its parent. It is not a quest of its own (Focus, "All n", trophies).
export function isSubQuest(t, goalsById) {
  return !!t && !!t.parent && isQuest({ ...t, parent: '' }, goalsById);
}
// Where an achieved quest is kept: Done, unless the user chose the Trophy shelf for it (trophy: true).
export function isTrophy(t, goalsById) {
  if (!t || t.status !== 'done' || !isQuest(t, goalsById)) return false;
  const g = goalsById.get(t.id);
  return !!g && g.state !== 'deleted' && g.trophy === true;
}
// The quest's goal document, or the defaults for a v1 count goal that has none yet.
export const questGoal = (t, goalsById) => goalsById.get(t.id) || normGoal({ id: t.id, type: 'quest', measure: t.kind === 'count' ? 'count' : 'steps' });

export function questProgress(t, tasks) {
  if (t.kind === 'count') {
    const all = Math.max(1, t.goal || 1);
    return { done: Math.min(t.count, all), all, count: t.count, ratio: Math.min(1, t.count / all) };
  }
  const steps = stepsOf(t.id, tasks).filter((s) => s.status !== 'deleted');
  const done = steps.filter((s) => s.status === 'done').length;
  return { done, all: steps.length, count: done, ratio: steps.length ? done / steps.length : t.status === 'done' ? 1 : 0 };
}
// The first open step, in the order the user set (a step with a date that has passed comes first).
export function nextStep(t, tasks) {
  const open = stepsOf(t.id, tasks).filter((s) => s.status === 'active');
  return open.sort((a, b) => (a.due || a.date || '9999') .localeCompare(b.due || b.date || '9999') || a.order - b.order)[0] || null;
}
// Pace: compare progress with the share of time that has passed between the start and the deadline.
//   achieved · overdue (deadline passed) · behind (progress < time passed) · ontrack · nodate (no deadline)
export function questPace(t, g, tasks, today) {
  const p = questProgress(t, tasks);
  if (t.status === 'done') return { status: 'achieved', progress: 1, expected: 1 };
  const due = t.due || t.date;
  if (!due) return { status: 'nodate', progress: p.ratio, expected: null };
  const start = g.start || ymd(new Date(t.created));
  if (due < today) return { status: 'overdue', progress: p.ratio, expected: 1 };
  const span = Math.max(1, daysBetween(start, due));
  const expected = Math.max(0, Math.min(1, daysBetween(start, today) / span));
  return { status: p.ratio + 1e-9 >= expected ? 'ontrack' : 'behind', progress: p.ratio, expected };
}
export const PACE_LABEL = { achieved: 'achieved', overdue: 'overdue', behind: 'behind', ontrack: 'on track', nodate: 'no deadline' };

/* ---------- habits ---------- */
export const plannedOn = (h, date) => h.per === 'week' || h.days.includes(weekday(date));
const started = (h, date) => !h.start || date >= h.start;
// met · partial · missed · today · coming · off (not planned) · before (before the habit started)
export function dayStatus(h, logs, date, today) {
  const a = amountOn(logs, h.id, date);
  if (!started(h, date)) return 'before';
  if (h.per === 'week') {
    if (date > today) return 'coming';
    if (a > 0) return 'met';
    return date === today ? 'today' : 'off';
  }
  if (!plannedOn(h, date)) return a > 0 ? 'met' : 'off';
  if (a >= h.target) return 'met';
  if (date > today) return 'coming';
  if (date === today) return a > 0 ? 'partial' : 'today';
  return a > 0 ? 'partial' : 'missed';
}
export const weekTotal = (h, logs, date) => weekDays(date).reduce((s, d) => s + amountOn(logs, h.id, d), 0);
// A week counts when the target is hit; for daily habits one missed planned day is fine
// (missing once does not hurt habit forming — Lally et al., 2009).
export function weekHit(h, logs, date, today) {
  if (h.per === 'week') return weekTotal(h, logs, date) >= h.target;
  const days = weekDays(date).filter((d) => d <= today && started(h, d) && plannedOn(h, d));
  if (!days.length) return false;
  const met = days.filter((d) => amountOn(logs, h.id, d) >= h.target).length;
  const plannedAll = weekDays(date).filter((d) => started(h, d) && plannedOn(h, d)).length;
  return met >= Math.max(1, plannedAll - (plannedAll >= 3 ? 1 : 0));
}
// Weeks in a row with the target hit, ending last week (this week counts once it is hit).
export function streakWeeks(h, logs, today) {
  let n = 0, wk = weekStart(today);
  if (weekHit(h, logs, wk, today)) n++;
  wk = addDays(wk, -7);
  for (let i = 0; i < 520 && weekHit(h, logs, wk, today); i++) { n++; wk = addDays(wk, -7); }
  return n;
}
// Share of the last 4 weeks done: daily → planned days met (today only if met); weekly → weeks hit.
export function consistency(h, logs, today) {
  if (h.per === 'week') {
    let hit = 0, all = 0;
    for (let i = 0; i < 4; i++) {
      const wk = addDays(weekStart(today), -7 * i);
      if (!started(h, addDays(wk, 6))) continue;
      const ok = weekHit(h, logs, wk, today);
      if (i === 0 && !ok) continue; // this week is not over yet
      all++; if (ok) hit++;
    }
    return all ? hit / all : null;
  }
  let met = 0, planned = 0;
  for (let i = 0; i < 28; i++) {
    const d = addDays(today, -i);
    if (!started(h, d) || !plannedOn(h, d)) continue;
    const ok = amountOn(logs, h.id, d) >= h.target;
    if (d === today && !ok) continue;
    planned++; if (ok) met++;
  }
  return planned ? met / planned : null;
}
// Habits take about 66 days on average to feel automatic (Lally et al., 2009).
export function habitLabel(h, logs, today) {
  const c = consistency(h, logs, today);
  if (c === null) return { key: 'new', text: 'just started' };
  const age = h.start ? daysBetween(h.start, today) : 0;
  if (age >= 66 && c >= 0.8) return { key: 'auto', text: 'almost automatic' };
  if (c >= 0.7) return { key: 'steady', text: 'steady' };
  return { key: 'slipping', text: 'slipping' };
}
// A sensible step for the "+" button: 1 for small targets, else about a quarter of the target (5, 10, 15 …).
export function stepFor(h) {
  const t = h.per === 'week' ? h.target / Math.max(1, h.days.length) : h.target;
  if (t <= 10) return 1;
  const q = t / 4;
  return q <= 5 ? 5 : Math.round(q / 5) * 5;
}
