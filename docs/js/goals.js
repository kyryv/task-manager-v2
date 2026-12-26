// Goals panel (Phase 5): Quests | Habits.
//   Quests: Focus (3 at most) · All (active and paused) · Trophy shelf (achieved). A card shows one bar and one
//           number (no ring), the pace marker, a status word with an icon, the next step or the + / − buttons,
//           the deadline and this week's weekly action.
//   Habits: a card per habit with today's amount, + / done buttons, and a Mon→Sun chart of last week and this
//           week (amount up the side, dashed target line, today highlighted), 4-week consistency and streak.
// Also: the habits section of the Day panel and the weekly check-in (Sundays).
import { state, set } from './state.js?v=1.0.116';
import { formatDay, ymd, daysBetween, addDays, stepsOf } from './model.js?v=1.0.116';
import {
  isQuest, isSubQuest, isTrophy, questGoal, questProgress, questPace, nextStep, PACE_LABEL, weekDays, weekStart, dayStatus, amountOn, weekTotal,
  consistency, streakWeeks, habitLabel, stepFor, plannedOn, weekHit, unitFor, ruleOn, weekRule, pausedLately, round2,
} from './goals-model.js?v=1.0.116';
import { icon } from './icons.js?v=1.0.116';
import { folderDisplay } from './folders.js?v=1.0.116';
import { bumpQuest, setFocus, logHabit, toggleDone, FOCUS_MAX, pauseGoal } from './actions.js?v=1.0.116';
import { openQuestEditor, openHabitEditor, newQuest, newHabit } from './goaleditor.js?v=1.0.116';
import { setSetting } from './sync.js?v=1.0.116';
import { openWindow, closeWindow, leaveWindow } from './ui.js?v=1.0.116';
import { loadPrefs } from './state.js?v=1.0.116';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const PACE_IC = { achieved: ['trophy', 'ok'], reached: ['check', 'ok'], ontrack: ['check', 'ok'], behind: ['time', 'soon'], overdue: ['overdue', 'overdue'], nodate: ['quest', 'muted'] };
const HAB_IC = { auto: ['check', 'ok'], steady: ['check', 'ok'], slipping: ['time', 'soon'], new: ['habit', 'muted'] };

const folderOf = (id) => state.folders.find((f) => f.id === id);
function fmark(cat) {
  const f = folderOf(cat); if (!f) return '';
  if (folderDisplay() === 'colour') return `<span class="fbar" style="background:${esc(f.color)}" title="${esc(f.name)}"></span>`;
  return `<span class="fic" style="color:${esc(f.color)}" title="${esc(f.name)}">${icon(f.icon, 16, f.name)}</span>`;
}
const goalsById = () => new Map(state.goals.map((g) => [g.id, g]));
const inFolder = (cat) => {
  if (!state.folderFilter) return true;
  let f = folderOf(cat);
  while (f) { if (f.id === state.folderFilter) return true; f = folderOf(f.parent); }
  return false;
};
export function questLists(s = state) {
  const gm = goalsById();
  const all = s.tasks.filter((t) => isQuest(t, gm) && inFolder(t.cat)).map((t) => ({ t, g: questGoal(t, gm) }));
  const open = all.filter((x) => x.t.status === 'active');
  return {
    focus: open.filter((x) => x.g.focus && x.g.state === 'active').sort((a, b) => (a.t.due || '9999').localeCompare(b.t.due || '9999')),
    active: open.filter((x) => x.g.state === 'active').sort((a, b) => (a.t.due || '9999').localeCompare(b.t.due || '9999')),
    paused: open.filter((x) => x.g.state === 'paused'),
    trophies: all.filter((x) => isTrophy(x.t, gm)).sort((a, b) => b.t.closedAt - a.t.closedAt),
  };
}
// A quest's weekly action ends when its quest is achieved. If the quest is deleted, the habit stays.
export const questOpen = (id) => !id || !s0().tasks.some((t) => t.id === id && t.status === 'done');
const s0 = () => state;
export const habitsOf = (s = state, which = 'active') => s.goals.filter((g) => g.type === 'habit' && g.state === which && inFolder(g.cat) && questOpen(g.quest));

/* ---------- Quests and Habits as windows of the Folders panel (1.0.7) ---------- */
const DAY_WORDS = { met: 'done', partial: 'partly done', missed: 'missed', today: 'open today', coming: 'coming', before: 'before the start', off: 'not planned' };
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const weekWords = (h) => 'This week: ' + weekDays(state.today).map((d, i) => { const st = dayStatus(h, state.logs, d, state.today); return `${DAY_NAMES[i]} ${DAY_WORDS[st] || st}`; }).join(', '); // for screen readers
const DAY_DOTS = (h) => weekDays(state.today).map((d, i) => { const st = dayStatus(h, state.logs, d, state.today); return `<span class="dot ${st}${d === state.today ? ' isnow' : ''}" title="${formatDay(d, state.today)}: ${st}"><b>${DAY_LETTERS[i]}</b>${dotIcon(st)}</span>`; }).join('');
function dotIcon(st) {
  if (st === 'met') return icon('done', 12);
  if (st === 'missed') return icon('close', 12);
  if (st === 'partial') return icon('time', 12);
  if (st === 'today' || st === 'coming') return '<i class="ring"></i>';
  return '<i class="dash"></i>';
}
const whead = (ic, title, actions) => `<div class="whead"><span class="here">${icon(ic, 16)}</span><h3>${title}</h3><span class="grow"></span>${actions}</div>`;
const TABLE_HEAD = '<div class="thead" aria-hidden="true"><span></span><span>Name</span><span>When</span><span>Info</span></div>';
// One quest = one row (Figma table style), its open steps right under it. A step that is itself a quest
// (a sub-goal) gets the same row, indented, with its own progress, "+1" and steps.
function questRow({ t, g }, depth = 0) {
  const p = questProgress(t, state.tasks);
  const pace = questPace(t, g, state.tasks, state.today);
  const [pic, pcls] = PACE_IC[pace.status];
  const due = t.due || t.date;
  const won = t.status === 'done';
  const paused = g.state === 'paused' && !won;
  const when = won ? formatDay(ymd(new Date(t.closedAt)), state.today) : due ? formatDay(due, state.today) : '';
  const num = t.kind === 'count' ? `${t.count}/${t.goal}${g.unit ? ' ' + esc(g.unit) : ''}` : p.all ? `${p.done}/${p.all}` : '0 steps';
  const info = paused ? `${num} · paused` : `${num} · ${PACE_LABEL[pace.status].replace(/^./, (c) => c.toUpperCase())}`;
  const bump = !won && !paused && t.kind === 'count' ? `<button type="button" class="mini" data-bump="1" data-q="${esc(t.id)}" aria-label="One more: ${esc(t.title)}">${icon('plus', 12)}1</button>` : '';
  const drop = depth ? ` data-drop="steprow" data-row-id="${esc(t.id)}"${t.kind !== 'count' ? ` data-quest-id="${esc(t.id)}"` : ''}`
    : !won ? ` data-drop="quest" data-quest-id="${esc(t.id)}"` : '';
  const rows = [`<li class="trow strong${depth ? ' step' : ''}${paused ? ' muted' : ''}${won ? ' won' : ''}" data-editquest="${esc(t.id)}" data-drag-id="${esc(t.id)}"${drop} style="--depth:${depth}" tabindex="0" data-kbclick>
    ${won ? `<span class="check ok" title="${PACE_LABEL[pace.status]}">${icon('trophy', 16)}</span>`
      : `<button type="button" class="check ${pcls}" data-toggle="${esc(t.id)}" aria-label="Complete “${esc(t.title)}”">${icon('quest', 16)}</button>`}
    <span class="title">${fmark(t.cat)}${esc(t.title)}</span><span class="wc ${pace.status === 'overdue' ? 'overdue' : ''}">${when}</span>
    <span class="wi ${paused ? '' : pcls}"><span class="wt">${info}</span>${bump}</span></li>`];
  if (!won && t.kind !== 'count' && depth < 4) {
    stepsOf(t.id, state.tasks).filter((x) => x.status === 'active').sort((x, y) => x.order - y.order).forEach((st) => {
      if (isSubQuest(st, goalsById())) { rows.push(questRow({ t: st, g: questGoal(st, goalsById()) }, depth + 1)); return; }
      const d = st.due || st.date;
      rows.push(`<li class="trow step" style="--depth:${depth + 1}" data-open="${esc(st.id)}" data-drag-id="${esc(st.id)}" data-drop="steprow" data-row-id="${esc(st.id)}" tabindex="0" data-kbclick>
        <button type="button" class="check ${st.due ? 'soon' : 'muted'}" data-toggle="${esc(st.id)}" aria-label="Complete step “${esc(st.title)}”">${icon(st.due ? 'deadline' : 'task', 16)}</button>
        <span class="title">${esc(st.title)}</span><span class="wc">${d ? formatDay(d, state.today) : ''}</span><span class="wi"></span></li>`);
    });
  }
  return rows.join('');
}
export function questsWindow(s = state) {
  const L = questLists(s);
  const tab = s.questTab;
  const pills = [['focus', `Focus ${L.focus.length}/${FOCUS_MAX}`], ['all', `All ${L.active.length + L.paused.length}`], ['trophies', `Trophy shelf ${L.trophies.length}`]]
    .map(([k, l]) => `<button type="button" class="pill quiet" data-qtab="${k}" aria-pressed="${tab === k}">${k === 'trophies' ? icon('trophy', 16) : ''}${l}</button>`).join('')
    + '<button type="button" class="pill" data-newquest>' + icon('plus', 16) + 'Quest</button>';
  let list = tab === 'focus' ? L.focus : tab === 'all' ? [...L.active, ...L.paused] : L.trophies;
  const body = list.map((x) => questRow(x)).join('');
  const empty = tab === 'focus'
    ? (L.active.length ? `No quest in Focus. Pick up to ${FOCUS_MAX} under All (in the quest’s editor), or drag a task onto Quests.` : 'No quests yet. A quest is something you achieve once — drag a task onto Quests, or add one.')
    : tab === 'all' ? 'No active quests.' : 'When you achieve a quest, you can place it here.';
  const sum = [plural(L.focus.length, 'in Focus', 'in Focus'), plural(L.active.length, 'active quest'), L.paused.length && plural(L.paused.length, 'paused', 'paused')].filter(Boolean).join(' · ');
  return `<div class="win qwin" data-drop="goals" data-goal-kind="quests">${whead('quest', 'Quests', pills)}${checkinBanner(s)}<p class="wsum">${sum}</p>
    ${body ? `${TABLE_HEAD}<ul class="tbl wrows">${body}</ul>` : `<p class="empty">${empty}</p>`}</div>`;
}
// Habits: one compact row each — name, this week Mon→Sun, today's amount, + and Done. The chart is in the editor.
function habitRow(h) {
  const paused = h.state === 'paused';
  const a = amountOn(state.logs, h.id, state.today);
  const have = h.per === 'week' ? weekTotal(h, state.logs, state.today) : a;
  const step = stepFor(h);
  const lab = habitLabel(h, state.logs, state.today);
  const [lic, lcls] = HAB_IC[lab.key];
  const amount = paused ? 'paused' : h.per === 'week' ? `${have}/${h.target} ${esc(unitFor(h.target, h.unit))} this week` : plannedOn(h, state.today) ? `${have}/${h.target} ${esc(unitFor(h.target, h.unit))}` : 'not today';
  const ok = have >= h.target;
  return `<li class="hrow2${paused ? ' muted' : ''}" data-edithabit="${esc(h.id)}" tabindex="0" data-kbclick>
    <span class="check ${paused ? 'muted' : lcls}" title="${paused ? 'paused' : lab.text}">${icon(paused ? 'habit' : lic, 16)}</span>
    <span class="title">${fmark(h.cat)}${esc(h.title)}</span><span class="dots" role="img" aria-label="${weekWords(h)}">${DAY_DOTS(h)}</span>
    <span class="amt ${ok ? 'ok' : ''}">${amount}</span>
    <span class="acts">${paused ? `<button type="button" class="mini" data-resume="${esc(h.id)}">Resume</button>`
      : `<button type="button" class="mini" data-log="${esc(h.id)}" data-delta="${step}" aria-label="Add ${step} ${esc(unitFor(step, h.unit))} to ${esc(h.title)}">${icon('plus', 12)}${step}</button>${h.per === 'day' && !ok && plannedOn(h, state.today) ? `<button type="button" class="mini ok" data-log="${esc(h.id)}" data-set="${h.target}" aria-label="Done today: ${esc(h.title)}">${icon('check', 12)}</button>` : ''}`}</span></li>`;
}
export function habitsWindow(s = state) {
  const act = habitsOf(s), paused = habitsOf(s, 'paused');
  const sum = [plural(act.length, 'habit'), paused.length && plural(paused.length, 'paused', 'paused')].filter(Boolean).join(' · ');
  const body = [...act, ...paused].map(habitRow).join('');
  return `<div class="win" data-drop="goals" data-goal-kind="habits">${whead('habit', 'Habits', '<button type="button" class="pill" data-newhabit>' + icon('plus', 16) + 'Habit</button>')}
    <p class="wsum">${sum}</p>${body ? `<ul class="hlist wrows">${body}</ul>` : '<p class="empty">No habits yet. A habit is something you keep doing: “Read 20 minutes a day”, “Gym 3 times a week”.</p>'}</div>`;
}

// Two weeks Mon → Sun: bars for the amount, a dashed target line, today's column highlighted (shown in the habit editor).
export function habitChart(h, today = state.today) {
  const days = [...weekDays(addDays(today, -7)), ...weekDays(today)];
  const amounts = days.map((d) => amountOn(state.logs, h.id, d));
  const daily = h.per === 'day';
  const goals = days.map((d) => { const r = ruleOn(h, d); return r.per === 'day' ? r.target : 0; }); // the amount can have changed in these two weeks
  const max = Math.max(...(daily ? goals.map((g) => g * 1.25) : [1]), ...amounts, daily ? 0 : 1);
  const W = 300, H = 96, top = 8, base = 72, left = 30, gap = 10, colW = (W - left - gap) / 14;
  const y = (v) => base - (v / max) * (base - top);
  const cols = days.map((d, i) => {
    const x = left + i * colW + (i >= 7 ? gap : 0);
    const st = dayStatus(h, state.logs, d, today);
    const a = amounts[i], perWeek = ruleOn(h, d).per === 'week';
    const bw = colW * 0.56, bx = x + (colW - bw) / 2;
    let mark = '';
    if (a > 0) mark = `<rect class="b ${perWeek ? 'met wk' : st}" x="${bx.toFixed(1)}" y="${y(a).toFixed(1)}" width="${bw.toFixed(1)}" height="${(base - y(a)).toFixed(1)}" rx="2"/>`;
    else if (st === 'missed') mark = `<path class="x" d="M${(bx + 2).toFixed(1)} ${base - 9} l${(bw - 4).toFixed(1)} 6 M${(bx + bw - 2).toFixed(1)} ${base - 9} l-${(bw - 4).toFixed(1)} 6"/>`;
    else if (st === 'coming' || st === 'today') mark = `<circle class="c ${st}" cx="${(x + colW / 2).toFixed(1)}" cy="${base - 5}" r="3.5"/>`;
    const hl = d === today ? `<rect class="todaycol" x="${x.toFixed(1)}" y="2" width="${colW.toFixed(1)}" height="${H - 4}" rx="4"/>` : '';
    return `${hl}${mark}<text class="dl${d === today ? ' isnow' : ''}${st === 'off' || st === 'before' ? ' off' : ''}" x="${(x + colW / 2).toFixed(1)}" y="${H - 6}">${DAY_LETTERS[i % 7]}</text>`;
  }).join('');
  const runs = []; // days with the same amount: one piece of the dashed line
  if (daily) goals.forEach((g, i) => { const r = runs[runs.length - 1], x = left + i * colW + (i >= 7 ? gap : 0); if (!g) return; if (r && r.g === g && r.i === i - 1) { r.i = i; r.to = x + colW; } else runs.push({ g, i, from: r && r.i === i - 1 ? r.to : i ? x : left, to: x + colW }); });
  const label = (g, cls = '') => `<text class="yl${cls}" x="${left - 4}" y="${(y(g) + 4).toFixed(1)}">${g}</text>`;
  const old = runs.find((r) => r.g !== h.target && Math.abs(y(r.g) - y(h.target)) >= 11 && y(r.g) < base - 11);
  const target = daily ? runs.map((r) => `<line class="tgt" x1="${r.from.toFixed(1)}" x2="${r.to.toFixed(1)}" y1="${y(r.g).toFixed(1)}" y2="${y(r.g).toFixed(1)}"/>`).join('') + label(h.target) + (old ? label(old.g) : '')
    : `<text class="yl" x="${left - 4}" y="${top + 8}">${Math.round(max)}</text>`;
  const desc = days.map((d, i) => `${formatDay(d, today)} ${amounts[i]}`).join(', ');
  return `<svg class="hchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(h.title)}, last week and this week (${esc(h.unit)}): ${esc(desc)}">
    <text class="wk" x="${left}" y="9">last week</text><text class="wk" x="${left + 7 * colW + gap}" y="9">this week</text>
    <line class="axis" x1="${left}" x2="${W}" y1="${base}" y2="${base}"/><text class="yl" x="${left - 4}" y="${base + 4}">0</text>${target}${cols}</svg>`;
}
export function habitStats(h) {
  const c = consistency(h, state.logs, state.today), streak = streakWeeks(h, state.logs, state.today), lab = habitLabel(h, state.logs, state.today);
  return `<div class="hstats"><span>${lab.text}</span><span>${c === null ? 'first days' : `${Math.round(c * 100)}% of ${pausedLately(h, state.today) ? '4 unpaused weeks' : 'the last 4 weeks'}`}</span><span>${streak ? plural(streak, 'week') + ' in a row' : 'no streak yet'}</span></div>`;
}

/* ---------- weekly check-in (Sunday, or later in the week if it was skipped) ---------- */
const checkinDue = (s) => {
  const wk = weekStart(s.today);
  const last = loadPrefs().checkin || '';
  const day = (new Date(s.today + 'T12:00').getDay() + 6) % 7; // Mon 0 … Sun 6
  return day === 6 && last < wk && (questLists(s).active.length || habitsOf(s).length);
};
function checkinBanner(s) {
  if (!checkinDue(s)) return '';
  return `<div class="checkin">${icon('reminder', 16)}<span><b>Weekly check-in</b> · 2 minutes: look back, pick next steps.</span><span class="grow"></span>
    <button type="button" class="btn primary" data-checkin>Start</button><button type="button" class="btn" data-skipcheckin>Not now</button></div>`;
}
function openCheckin() {
  const dlg = document.getElementById('checkinDlg');
  const L = questLists(state);
  const qs = (L.focus.length ? L.focus : L.active.slice(0, FOCUS_MAX));
  const hs = habitsOf(state);
  const wk = weekStart(state.today);
  dlg.querySelector('.ckbody').innerHTML = `
    ${qs.length ? `<h3>${icon('quest', 16)}Quests</h3>${qs.map(({ t, g }) => {
      const pace = questPace(t, g, state.tasks, state.today); const [pic, pcls] = PACE_IC[pace.status];
      return `<div class="ckq"><div class="ckline"><b>${esc(t.title)}</b><span class="stat ${pcls}">${icon(pic, 16)}${PACE_LABEL[pace.status]}</span></div>
        ${t.kind === 'count' ? `<span class="muted">${t.count} / ${t.goal}${g.unit ? ' ' + esc(g.unit) : ''}</span>` : `<label class="fld"><span>Next step</span><input type="text" data-ckstep="${esc(t.id)}" placeholder="${esc((nextStep(t, state.tasks) || {}).title || 'What is the next small step?')}" maxlength="300"></label>`}
        <label class="ckopt"><input type="checkbox" data-ckfocus="${esc(t.id)}" ${g.focus ? 'checked' : ''}> Keep in Focus</label></div>`; }).join('')}` : ''}
    ${hs.length ? `<h3>${icon('habit', 16)}Habits this week</h3>${hs.map((h) => `<div class="ckq"><div class="ckline"><b>${esc(h.title)}</b>
        <span class="stat ${weekHit(h, state.logs, wk, state.today) ? 'ok' : 'soon'}">${icon(weekHit(h, state.logs, wk, state.today) ? 'check' : 'time', 16)}${weekHit(h, state.logs, wk, state.today) ? 'target hit' : 'not yet'}</span></div>
        <span class="muted">${h.per === 'week' ? `${weekTotal(h, state.logs, state.today)} / ${h.target} ${esc(unitFor(h.target, h.unit))}` : `${weekDays(state.today).filter((d) => dayStatus(h, state.logs, d, state.today) === 'met').length} of ${weekDays(state.today).filter((d) => plannedOn(h, d)).length} days`}</span>
        <label class="ckopt"><input type="checkbox" data-ckpause="${esc(h.id)}"> Pause it for now</label></div>`).join('')}` : ''}`;
  openWindow(dlg, { typed: () => [...dlg.querySelectorAll('[data-ckstep]')].map((x) => x.value.trim()).filter(Boolean).join(' · ') });
  dlg.querySelector('[data-ckdone]').focus();
  let saving = false; // a second click while the first one saves must not add the steps again
  dlg.onclick = async (e) => {
    if (e.target.closest('[data-ckcancel]')) { leaveWindow(); return; } // "Later" does not say that typed steps go, so it asks
    if (!e.target.closest('[data-ckdone]') || saving) return;
    saving = true;
    try { if (await finish()) closeWindow(dlg); } finally { saving = false; }
  };
  const finish = async () => {
    const { addTask } = await import('./actions.js?v=1.0.116');
    for (const inp of dlg.querySelectorAll('[data-ckstep]')) if (inp.value.trim() && !(await addTask({ title: inp.value.trim() }, { parent: inp.dataset.ckstep, date: '' }))) return false; // Cancel in the backup question
    for (const cb of dlg.querySelectorAll('[data-ckfocus]')) { const g = goalsById().get(cb.dataset.ckfocus); if (!!(g && g.focus) !== cb.checked) await setFocus(cb.dataset.ckfocus, cb.checked); }
    for (const cb of dlg.querySelectorAll('[data-ckpause]')) if (cb.checked) await pauseGoal(cb.dataset.ckpause, true);
    setSetting('checkin', wk);
    return true;
  };
}

/* ---------- habits in the Day panel (for the selected day, up to today) ---------- */
export function habitsForDay(s) {
  const day = s.selected;
  if (day > s.today) return '';
  const list = habitsOf(s).filter((h) => ((!h.start || day >= h.start) && plannedOn(h, day)) || amountOn(s.logs, h.id, day) > 0);
  if (!list.length) return '';
  const rows = list.map((h) => {
    const a = amountOn(s.logs, h.id, day);
    const daily = ruleOn(h, day).per === 'day', rule = daily ? ruleOn(h, day) : weekRule(h, day); // the amount that counted then
    const goal = rule.target, weekly = !daily;
    const have = daily ? a : weekTotal(h, s.logs, day);
    const ok = have >= goal;
    const step = stepFor({ ...h, target: goal, per: rule.per, days: rule.days });
    // one tap = one step, like "+". On a finished habit it takes one step back, if that opens the habit again. Someone
    // who did more than the amount would only lose a step, so there it opens the editor.
    const back = ok && a > 0 && round2(have - Math.min(a, step)) < goal;
    const one = ok && !back ? `Open “${esc(h.title)}”: ${have} of ${goal} ${esc(unitFor(goal, h.unit))}` : `${ok ? 'Take back' : 'Add'} ${step} ${esc(unitFor(step, h.unit))} ${ok ? 'from' : 'to'} “${esc(h.title)}”`;
    return `<li class="row hrowday${ok ? ' done' : ''}" data-edithabit="${esc(h.id)}" tabindex="0" data-kbclick>
      <button type="button" class="check ${ok ? 'ok' : 'muted'}" ${ok && !back ? `data-edithabit="${esc(h.id)}"` : `data-log="${esc(h.id)}" data-logday="${day}" data-delta="${ok ? -step : step}"`} aria-label="${one}" title="${one}">${icon(ok ? 'done' : 'habit', 16)}</button>
      <span class="title">${esc(h.title)}</span>
      <span class="meta"><span class="hbar"><i style="width:${Math.min(100, (have / goal) * 100).toFixed(0)}%"></i></span><span class="m"><span>${have}/${goal}${weekly ? `<span class="hu"> ${esc(unitFor(goal, h.unit))}</span> this week` : ` ${esc(unitFor(goal, h.unit))}`}</span></span>
      <button type="button" class="btn icon sm" data-log="${esc(h.id)}" data-logday="${day}" data-delta="${step}" aria-label="Add ${step} ${esc(unitFor(step, h.unit))} to “${esc(h.title)}”">${icon('plus', 16)}</button>${fmark(h.cat)}</span></li>`;
  }).join('');
  return `<section class="sec" aria-label="Habits"><h3 class="muted">${icon('habit', 16)}<span>HABITS · ${list.length}</span></h3><ul class="rows">${rows}</ul></section>`;
}

export function initGoals() {
  const handler = (e) => {
    let b = e.target.closest('[data-bump], [data-focus], [data-log], [data-resume], [data-complete], [data-qtab], [data-newquest], [data-newhabit], [data-checkin], [data-skipcheckin], button[data-editquest], button[data-edithabit]');
    if (!b) {
      if (e.target.closest('button, a, input, [data-open]')) return; // steps: the panels' own handler opens / completes them
      b = e.target.closest('[data-editquest], [data-edithabit]');
      if (!b) return;
    }
    if (b.disabled) return;
    e.stopPropagation();
    if (b.dataset.bump) bumpQuest(b.dataset.q, +b.dataset.bump);
    else if (b.dataset.focus) { const g = goalsById().get(b.dataset.focus); setFocus(b.dataset.focus, !(g && g.focus)); }
    else if (b.dataset.log) {
      const id = b.dataset.log, day = b.dataset.logday || state.today;
      const a = amountOn(state.logs, id, day);
      logHabit(id, b.dataset.set != null ? +b.dataset.set : a + +b.dataset.delta, day);
    } else if (b.dataset.resume) pauseGoal(b.dataset.resume, false);
    else if (b.dataset.complete) toggleDone(b.dataset.complete);
    else if (b.dataset.qtab) set({ questTab: b.dataset.qtab });
    else if (b.hasAttribute('data-newquest')) newQuest();
    else if (b.hasAttribute('data-newhabit')) newHabit();
    else if (b.hasAttribute('data-checkin')) openCheckin();
    else if (b.hasAttribute('data-skipcheckin')) setSetting('checkin', weekStart(state.today));
    else if (b.dataset.editquest) openQuestEditor(b.dataset.editquest);
    else if (b.dataset.edithabit) openHabitEditor(b.dataset.edithabit);
  };
  document.getElementById('p-folders').addEventListener('click', (e) => { if (e.target.closest('[data-bump], [data-log], [data-resume], [data-qtab], [data-newquest], [data-newhabit], [data-checkin], [data-skipcheckin]')) handler(e); }, true);
  document.getElementById('p-day').addEventListener('click', (e) => { if (e.target.closest('.hrowday')) handler(e); }, true);
}
