// Goals (Phase 5): pure rules, no DOM. Two kinds:
//   Quest — achieve once, then it goes to Done, or to the trophy shelf if the user says so. A quest IS a v1 main task (title, folder, deadline,
//           steps = its v1 sub-tasks, or a v1 count goal: kind 'count', goal, count), so v1 keeps showing it.
//           Extra v2 details live in users/{uid}/goals/{taskId} { type: 'quest', ... }, which v1 never reads.
//           A v1 count goal without such a document is a quest too.
//   Habit — keep doing: an amount (+ unit) per day or per week. v2 only: users/{uid}/goals/{id} { type: 'habit' }.
// Daily amounts: users/{uid}/goallog/{goalId}_{YYYY-MM-DD} { goal, date, amount } (habits; for count quests the
// net change of that day, as history — the total stays on the v1 task).
import { addDays, parseD, ymd, daysBetween, stepsOf, stepsInOrder } from './model.js?v=1.0.134';
import { isDay } from './helpers.js?v=1.0.134';

const okDate = (s) => (isDay(s) ? s : '');
const str = (s, n) => (typeof s === 'string' ? s.slice(0, n) : '');
export const UNITS = ['minutes', 'times', 'pages', 'km', 'glasses', 'hours', 'steps', 'words'];
// "1 time", "2 times". Only our own units change; a unit that the user typed stays as it is.
export const unitFor = (n, unit) => (n === 1 && UNITS.includes(unit) && unit !== 'km' ? (unit === 'glasses' ? 'glass' : unit.slice(0, -1)) : unit);

// Amounts can have two decimals: 7.5 km. (0.1 + 0.2 is not exactly 0.3 in a computer, so every sum is rounded too.)
export const round2 = (n) => Math.round(n * 100) / 100;
const MAX_AMOUNT = 100000;
const okTarget = (n) => { const t = round2(+n); return t > 0 ? Math.min(MAX_AMOUNT, t) : 1; };
const okDays = (l) => { const days = Array.isArray(l) ? [...new Set(l.map(Number).filter((d) => d >= 1 && d <= 7))].sort() : []; return days.length ? days : [1, 2, 3, 4, 5, 6, 7]; };
const list = (l, f) => (Array.isArray(l) ? l.filter((x) => x && typeof x === 'object').map(f).filter(Boolean) : []);
// A habit remembers what it was before, so old weeks are not judged by a new amount. Keys in the order of the alphabet, as the database returns them.
//   rules:  [{ days, per, target, to }] the amount that counted up to and including the day `to`, oldest first
//   pauses: [{ from, to }] paused days; to '' = still paused
const normRules = (l) => list(l, (r) => okDate(r.to) && { days: okDays(r.days), per: r.per === 'week' ? 'week' : 'day', target: okTarget(r.target), to: r.to }).sort((a, b) => a.to.localeCompare(b.to)).slice(-60);
const normPauses = (l) => list(l, (p) => okDate(p.from) && { from: p.from, to: okDate(p.to) }).sort((a, b) => a.from.localeCompare(b.from)).slice(-60);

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
  const rules = normRules(g.rules), pauses = normPauses(g.pauses);
  return {
    ...base, state,
    title: str(g.title, 300) || 'Habit',
    cat: g.cat != null ? String(g.cat) : '',
    target: okTarget(g.target),
    unit: str(g.unit, 30) || 'times',
    per: g.per === 'week' ? 'week' : 'day',
    days: okDays(g.days),
    quest: g.quest ? String(g.quest) : '',
    start: okDate(g.start),
    ...(rules.length ? { rules } : {}),
    ...(pauses.length ? { pauses } : {}),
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
  return !!t && !!t.parent && isGoal(t, goalsById);
}
// Either of them: on its own, or a part of something
export const isGoal = (t, goalsById) => !!t && isQuest({ ...t, parent: '' }, goalsById);
// Where an achieved quest is kept: Done, unless the user chose the Trophy shelf for it (trophy: true).
export function isTrophy(t, goalsById) {
  if (!t || t.status !== 'done' || !isQuest(t, goalsById)) return false;
  const g = goalsById.get(t.id);
  return !!g && g.state !== 'deleted' && g.trophy === true;
}
// The quest's goal document, or the defaults for a v1 count goal that has none yet.
// The details of a quest that has none stored yet
export const newQuestGoal = (t, more = {}) => normGoal({ id: t.id, type: 'quest', measure: t.kind === 'count' ? 'count' : 'steps', ...more });
export const questGoal = (t, goalsById) => goalsById.get(t.id) || newQuestGoal(t);

export function questProgress(t, tasks, links = null) {
  if (t.kind === 'count') {
    const all = Math.max(1, t.goal || 1);
    return { done: Math.min(t.count, all), all, count: t.count, ratio: Math.min(1, t.count / all) };
  }
  const steps = stepsOf(t.id, tasks, links);
  const done = steps.filter((s) => s.status === 'done').length;
  return { done, all: steps.length, count: done, ratio: steps.length ? done / steps.length : t.status === 'done' ? 1 : 0 };
}
// The first open step, in the order the user set (a step with a date that has passed comes first).
export function nextStep(t, tasks, links = null) {
  const open = stepsInOrder(t.id, tasks, links).filter((s) => s.status === 'active');
  return open.sort((a, b) => (a.due || a.date || '9999') .localeCompare(b.due || b.date || '9999'))[0] || null;
}
// Pace: compare progress with the share of time that has passed between the start and the deadline.
//   achieved · reached (the number is at its target, not completed yet) · overdue (deadline passed) · behind (progress < time passed) · ontrack · nodate (no deadline)
export function questPace(t, g, tasks, today, links = null) {
  const p = questProgress(t, tasks, links);
  if (t.status === 'done') return { status: 'achieved', progress: 1, expected: 1 };
  if (t.kind === 'count' && t.goal > 0 && t.count >= t.goal) return { status: 'reached', progress: 1, expected: null };
  const due = t.due || t.date;
  if (!due) return { status: 'nodate', progress: p.ratio, expected: null };
  const start = g.start || ymd(new Date(t.created));
  if (due < today) return { status: 'overdue', progress: p.ratio, expected: 1 };
  const span = Math.max(1, daysBetween(start, due));
  const expected = Math.max(0, Math.min(1, daysBetween(start, today) / span));
  return { status: p.ratio + 1e-9 >= expected ? 'ontrack' : 'behind', progress: p.ratio, expected };
}
export const PACE_LABEL = { achieved: 'achieved', reached: 'target reached', overdue: 'overdue', behind: 'behind', ontrack: 'on track', nodate: 'no deadline' };

/* ---------- habits ---------- */
// What counted on a day: { target, per, days }. A week goes by the rule of its Sunday.
export const ruleOn = (h, date) => (h.rules || []).find((r) => r.to >= date) || h;
export const weekRule = (h, date) => ruleOn(h, addDays(weekStart(date), 6));
const RULE = ['target', 'per', 'days'];
const sameRule = (a, b) => RULE.every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
// The user changes the amount, "per" or the days: it counts from today on, and the days before keep what they had.
// A second change on the same day replaces the first one. A habit from today has no days before.
export function withRule(h, patch, today) {
  const next = { ...h, ...patch }, yesterday = addDays(today, -1);
  if (sameRule(h, next)) return patch;
  let rules = h.rules || [];
  if (!rules.some((r) => r.to >= yesterday) && (!h.start || h.start <= yesterday)) rules = [...rules, { days: h.days, per: h.per, target: h.target, to: yesterday }];
  const last = rules[rules.length - 1];
  if (last && last.to === yesterday && sameRule(last, next)) rules = rules.slice(0, -1); // changed back
  return { ...patch, rules: rules.length ? rules : undefined };
}
// Since when a paused habit is paused. A pause from before 1.0.114 has no day; its last change is the best guess.
const pausedSince = (h) => { const p = (h.pauses || []).find((x) => !x.to); return p ? p.from : ymd(new Date(h.updated)); };
export const isPaused = (h, date) => (h.pauses || []).some((p) => p.to && date >= p.from && date <= p.to) || (h.state === 'paused' && date >= pausedSince(h));
// Pause or resume. The day of the pause does not count any more, the day of "Resume" counts again.
export function withPause(h, paused, today) {
  const all = h.pauses || [], closed = all.filter((p) => p.to), yesterday = addDays(today, -1);
  const was = h.state === 'paused' || all.length > closed.length; // the second one: deleted while it was paused, and restored now
  const pauses = paused ? [...closed, { from: today, to: '' }] : was && pausedSince(h) <= yesterday ? [...closed, { from: pausedSince(h), to: yesterday }] : closed;
  return { state: paused ? 'paused' : 'active', pauses: pauses.length ? pauses : undefined };
}
const inRule = (r, date) => r.per === 'week' || r.days.includes(weekday(date));
export const plannedOn = (h, date) => inRule(ruleOn(h, date), date) && !isPaused(h, date);
const started = (h, date) => !h.start || date >= h.start;
const metOn = (h, logs, date) => amountOn(logs, h.id, date) >= ruleOn(h, date).target;
// met · partial · missed · today · coming · off (not planned, or paused) · before (before the habit started)
export function dayStatus(h, logs, date, today) {
  const a = amountOn(logs, h.id, date), r = ruleOn(h, date), paused = isPaused(h, date);
  if (!started(h, date) && !a) return 'before';
  if (r.per === 'week') {
    if (date > today) return 'coming';
    if (a > 0) return 'met';
    return date === today && !paused ? 'today' : 'off';
  }
  if (!inRule(r, date)) return a > 0 ? 'met' : 'off';
  if (a >= r.target) return 'met';
  if (paused) return a > 0 ? 'partial' : 'off';
  if (date > today) return 'coming';
  if (date === today) return a > 0 ? 'partial' : 'today';
  return a > 0 ? 'partial' : 'missed';
}
export const weekTotal = (h, logs, date) => round2(weekDays(date).reduce((s, d) => s + amountOn(logs, h.id, d), 0));
// Does this day of a daily habit count? A day before the start counts when the user entered an amount for it. A paused day
// counts only when it was done anyway.
function counts(h, logs, date) {
  const r = ruleOn(h, date);
  if (r.per === 'week' || !inRule(r, date)) return false;
  if (!started(h, date)) return amountOn(logs, h.id, date) > 0;
  return !isPaused(h, date) || metOn(h, logs, date);
}
// hit · miss · paused (neither good nor bad). For daily habits one missed planned day is fine
// (missing once does not hurt habit forming — Lally et al., 2009).
export function weekState(h, logs, date, today) {
  const days = weekDays(date), pause = days.some((d) => started(h, d) && isPaused(h, d)), rule = weekRule(h, date);
  if (rule.per === 'week') return weekTotal(h, logs, date) >= rule.target ? 'hit' : pause ? 'paused' : 'miss';
  const planned = days.filter((d) => counts(h, logs, d));
  if (!planned.length) return pause ? 'paused' : 'miss';
  const met = planned.filter((d) => d <= today && metOn(h, logs, d)).length;
  return met >= Math.max(1, planned.length - (planned.length >= 3 ? 1 : 0)) ? 'hit' : 'miss';
}
export const weekHit = (h, logs, date, today) => weekState(h, logs, date, today) === 'hit';
// Weeks in a row with the target hit, ending last week (this week counts once it is hit). A paused week does not end the row.
export function streakWeeks(h, logs, today) {
  let n = 0, wk = weekStart(today);
  if (weekHit(h, logs, wk, today)) n++;
  for (let i = 0; i < 520; i++) {
    wk = addDays(wk, -7);
    const s = weekState(h, logs, wk, today);
    if (s === 'miss') break;
    if (s === 'hit') n++;
  }
  return n;
}
// Share of the last 4 weeks done, without pauses: daily → planned days met (today only if met); weekly → weeks hit.
const LOOK_BACK = 400; // days
export function consistency(h, logs, today) {
  if (h.per === 'week') {
    let hit = 0, all = 0;
    for (let i = 0, seen = 0; seen < 4 && i < LOOK_BACK / 7; i++) {
      const wk = addDays(weekStart(today), -7 * i), s = weekState(h, logs, wk, today);
      if (s === 'paused') continue;
      seen++;
      if (s === 'miss' && (i === 0 || !started(h, addDays(wk, 6)))) continue; // this week is not over yet
      all++; if (s === 'hit') hit++;
    }
    return all ? hit / all : null;
  }
  let met = 0, planned = 0;
  for (let i = 0, seen = 0; seen < 28 && i < LOOK_BACK; i++) {
    const d = addDays(today, -i), c = counts(h, logs, d), ok = c && metOn(h, logs, d);
    if (!c && started(h, d) && isPaused(h, d)) continue;
    seen++;
    if (!c || (d === today && !ok)) continue;
    planned++; if (ok) met++;
  }
  return planned ? met / planned : null;
}
export const pausedLately = (h, today) => Array.from({ length: 28 }, (_, i) => addDays(today, -i)).some((d) => started(h, d) && isPaused(h, d));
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
  if (h.target < 1) return h.target;
  if (t <= 10) return 1;
  const q = t / 4;
  return q <= 5 ? 5 : Math.round(q / 5) * 5;
}
