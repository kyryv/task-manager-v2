// Goals panel (Phase 5): Quests | Habits.
//   Quests: Focus (3 at most) · All (active and paused) · Trophy shelf (achieved). A card shows one bar and one
//           number (no ring), the pace marker, a status word with an icon, the next step or the + / − buttons,
//           the deadline and this week's weekly action.
//   Habits: a card per habit with today's amount, + / done buttons, and a Mon→Sun chart of last week and this
//           week (amount up the side, dashed target line, today highlighted), 4-week consistency and streak.
// Also: the habits section of the Day panel and the weekly check-in (Sundays).
import { state, set } from './state.js?v=1.0.6';
import { formatDay, daysBetween, addDays } from './model.js?v=1.0.6';
import {
  isQuest, questGoal, questProgress, questPace, nextStep, PACE_LABEL, weekDays, weekStart, dayStatus, amountOn, weekTotal,
  consistency, streakWeeks, habitLabel, stepFor, plannedOn, weekHit,
} from './goals-model.js?v=1.0.6';
import { icon } from './icons.js?v=1.0.6';
import { folderDisplay } from './folders.js?v=1.0.6';
import { bumpQuest, setFocus, logHabit, toggleDone, FOCUS_MAX, pauseGoal } from './actions.js?v=1.0.6';
import { openQuestEditor, openHabitEditor, newQuest, newHabit } from './goaleditor.js?v=1.0.6';
import { setSetting } from './sync.js?v=1.0.6';
import { loadPrefs } from './state.js?v=1.0.6';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const PACE_IC = { achieved: ['trophy', 'ok'], ontrack: ['check', 'ok'], behind: ['time', 'soon'], overdue: ['overdue', 'overdue'], nodate: ['quest', 'muted'] };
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
    trophies: all.filter((x) => x.t.status === 'done').sort((a, b) => b.t.closedAt - a.t.closedAt),
  };
}
// A quest's weekly action ends with its quest (achieved or deleted).
const questOpen = (id) => !id || s0().tasks.some((t) => t.id === id && t.status === 'active');
const s0 = () => state;
export const habitsOf = (s = state, which = 'active') => s.goals.filter((g) => g.type === 'habit' && g.state === which && inFolder(g.cat) && questOpen(g.quest));

/* ---------- quests ---------- */
function weekDots(h) {
  if (!h) return '';
  const days = weekDays(state.today);
  const total = weekTotal(h, state.logs, state.today);
  return `<div class="wdots" aria-label="Weekly action this week">${icon('habit', 16)}<span class="wt">${esc(h.title)}</span>
    ${h.per === 'week' ? `<span class="wnum">${total} / ${h.target} ${esc(h.unit)} this week</span>` : ''}
    <span class="dots">${days.map((d, i) => { const st = dayStatus(h, state.logs, d, state.today); return `<span class="dot ${st}${d === state.today ? ' isnow' : ''}" title="${formatDay(d, state.today)}: ${st}"><b>${DAY_LETTERS[i]}</b>${dotIcon(st)}</span>`; }).join('')}</span></div>`;
}
function dotIcon(st) {
  if (st === 'met') return icon('done', 12);
  if (st === 'missed') return icon('close', 12);
  if (st === 'partial') return icon('time', 12);
  if (st === 'today' || st === 'coming') return '<i class="ring"></i>';
  return '<i class="dash"></i>';
}
function questCard({ t, g }) {
  const p = questProgress(t, state.tasks);
  const pace = questPace(t, g, state.tasks, state.today);
  const [pic, pcls] = PACE_IC[pace.status];
  const due = t.due || t.date;
  const left = due ? daysBetween(state.today, due) : null;
  const dueText = !due ? '' : t.status === 'done' ? '' : left < 0 ? `due ${formatDay(due, state.today)} · ${plural(-left, 'day')} late` : `due ${formatDay(due, state.today)} · ${left === 0 ? 'today' : plural(left, 'day') + ' left'}`;
  const label = t.kind === 'count' ? `${t.count} / ${t.goal}${g.unit ? ' ' + esc(g.unit) : ''}` : p.all ? `${p.done} / ${p.all} steps` : 'no steps yet';
  const marker = pace.expected != null && t.status === 'active' ? `<i class="pace" style="left:${(pace.expected * 100).toFixed(1)}%" title="Where you should be by today"></i>` : '';
  const ns = t.kind !== 'count' && t.status === 'active' ? nextStep(t, state.tasks) : null;
  const action = state.goals.find((h) => h.type === 'habit' && h.state === 'active' && h.quest === t.id);
  const controls = t.status !== 'active' ? '' : t.kind === 'count'
    ? `<div class="qbtns"><button type="button" class="btn icon" data-bump="-1" data-q="${esc(t.id)}" aria-label="One less: ${esc(t.title)}">${icon('minus', 16)}</button>
        <button type="button" class="btn primary" data-bump="1" data-q="${esc(t.id)}" aria-label="One more: ${esc(t.title)}">${icon('plus', 16)}1</button></div>`
    : ns ? `<div class="next" data-open="${esc(ns.id)}" tabindex="0" data-kbclick><button type="button" class="check muted" data-toggle="${esc(ns.id)}" aria-label="Complete step “${esc(ns.title)}”">${icon('task', 16)}</button>
        <span class="lbl">Next</span><span class="title">${esc(ns.title)}</span>${ns.due || ns.date ? `<span class="m">${formatDay(ns.due || ns.date, state.today)}</span>` : ''}</div>`
    : p.all ? `<button type="button" class="btn" data-complete="${esc(t.id)}">${icon('trophy', 16)}All steps done — complete the quest</button>`
    : `<button type="button" class="chip" data-editquest="${esc(t.id)}">${icon('plus', 12)}Add the first step</button>`;
  const dropStep = t.status === 'active' && t.kind !== 'count' ? ` data-drop="quest" data-quest-id="${esc(t.id)}"` : '';
  return `<article class="qcard${t.status === 'done' ? ' won' : ''}"${dropStep} data-editquest="${esc(t.id)}" tabindex="0" data-kbclick aria-label="Quest: ${esc(t.title)}, ${PACE_LABEL[pace.status]}, ${label}">
    <div class="qtop">${fmark(t.cat)}<h4>${esc(t.title)}</h4><span class="grow"></span>
      ${t.status === 'active' && g.state === 'active' ? `<button type="button" class="btn icon star" data-focus="${esc(t.id)}" aria-pressed="${g.focus}" aria-label="${g.focus ? 'Take out of Focus' : 'Put in Focus'}" title="${g.focus ? 'In Focus' : 'Put in Focus'}">${icon('quest', 16)}</button>` : ''}
      <span class="stat ${pcls}">${icon(pic, 16)}${g.state === 'paused' && t.status === 'active' ? 'paused' : PACE_LABEL[pace.status]}</span></div>
    <div class="qbar"><span class="bar"><i class="${pcls}" style="width:${(p.ratio * 100).toFixed(1)}%"></i>${marker}</span><span class="num">${label}</span></div>
    <div class="qmeta">${dueText ? `<span class="${pace.status === 'overdue' ? 'overdue' : ''}">${dueText}</span>` : ''}${t.status === 'done' ? `<span>achieved ${formatDay(new Date(t.closedAt).toISOString().slice(0, 10), state.today)}</span>` : ''}</div>
    ${controls}${t.status === 'active' ? weekDots(action) : ''}</article>`;
}
function questsView(s) {
  const L = questLists(s);
  const tab = s.questTab;
  const tabs = [['focus', `Focus ${L.focus.length}/${FOCUS_MAX}`], ['all', `All ${L.active.length + L.paused.length}`], ['trophies', `Trophy shelf ${L.trophies.length}`]];
  let body = '';
  if (tab === 'focus') {
    body = L.focus.length ? L.focus.map(questCard).join('')
      : `<div class="empty"><p>${L.active.length ? `No quest in Focus. Pick up to ${FOCUS_MAX} under All — the ones that matter most now.` : 'No quests yet. A quest is something you achieve once: “Get 20 clients”, “Submit the thesis”.'}</p>
         ${L.active.length ? '<button type="button" class="btn" data-qtab="all">Open All</button>' : '<button type="button" class="btn primary" data-newquest>New quest</button>'}</div>`;
  } else if (tab === 'all') {
    body = (L.active.length ? L.active.map(questCard).join('') : '<p class="empty">No active quests.</p>')
      + (L.paused.length ? `<h5 class="subh">Paused</h5>${L.paused.map(questCard).join('')}` : '');
  } else {
    body = L.trophies.length ? `<div class="shelf">${L.trophies.map(questCard).join('')}</div>` : '<p class="empty">Achieved quests land here — never lost.</p>';
  }
  return `<div class="qtabs" role="tablist">${tabs.map(([k, l]) => `<button type="button" role="tab" class="chip" data-qtab="${k}" aria-selected="${tab === k}" aria-pressed="${tab === k}">${k === 'trophies' ? icon('trophy', 12) : ''}${l}</button>`).join('')}</div>
    <div class="qlist">${body}</div>`;
}

/* ---------- habits ---------- */
// Two weeks Mon → Sun: bars for the amount, a dashed target line, today's column highlighted.
export function habitChart(h, today = state.today) {
  const days = [...weekDays(addDays(today, -7)), ...weekDays(today)];
  const amounts = days.map((d) => amountOn(state.logs, h.id, d));
  const daily = h.per === 'day';
  const max = Math.max(daily ? h.target * 1.25 : 1, ...amounts, 1);
  const W = 300, H = 96, top = 8, base = 72, left = 30, gap = 10, colW = (W - left - gap) / 14;
  const y = (v) => base - (v / max) * (base - top);
  const cols = days.map((d, i) => {
    const x = left + i * colW + (i >= 7 ? gap : 0);
    const st = dayStatus(h, state.logs, d, today);
    const a = amounts[i];
    const bw = colW * 0.56, bx = x + (colW - bw) / 2;
    let mark = '';
    if (a > 0) mark = `<rect class="b ${daily ? st : 'met wk'}" x="${bx.toFixed(1)}" y="${y(a).toFixed(1)}" width="${bw.toFixed(1)}" height="${(base - y(a)).toFixed(1)}" rx="2"/>`;
    else if (st === 'missed') mark = `<path class="x" d="M${(bx + 2).toFixed(1)} ${base - 9} l${(bw - 4).toFixed(1)} 6 M${(bx + bw - 2).toFixed(1)} ${base - 9} l-${(bw - 4).toFixed(1)} 6"/>`;
    else if (st === 'coming' || st === 'today') mark = `<circle class="c ${st}" cx="${(x + colW / 2).toFixed(1)}" cy="${base - 5}" r="3.5"/>`;
    const hl = d === today ? `<rect class="todaycol" x="${x.toFixed(1)}" y="2" width="${colW.toFixed(1)}" height="${H - 4}" rx="4"/>` : '';
    return `${hl}${mark}<text class="dl${d === today ? ' isnow' : ''}${st === 'off' || st === 'before' ? ' off' : ''}" x="${(x + colW / 2).toFixed(1)}" y="${H - 6}">${DAY_LETTERS[i % 7]}</text>`;
  }).join('');
  const target = daily ? `<line class="tgt" x1="${left}" x2="${W}" y1="${y(h.target).toFixed(1)}" y2="${y(h.target).toFixed(1)}"/><text class="yl" x="${left - 4}" y="${(y(h.target) + 4).toFixed(1)}">${h.target}</text>` : `<text class="yl" x="${left - 4}" y="${top + 8}">${Math.round(max)}</text>`;
  const desc = days.map((d, i) => `${formatDay(d, today)} ${amounts[i]}`).join(', ');
  return `<svg class="hchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(h.title)}, last week and this week (${esc(h.unit)}): ${esc(desc)}">
    <text class="wk" x="${left}" y="9">last week</text><text class="wk" x="${left + 7 * colW + gap}" y="9">this week</text>
    <line class="axis" x1="${left}" x2="${W}" y1="${base}" y2="${base}"/><text class="yl" x="${left - 4}" y="${base + 4}">0</text>${target}${cols}</svg>`;
}
function habitCard(h) {
  const a = amountOn(state.logs, h.id, state.today);
  const lab = habitLabel(h, state.logs, state.today);
  const [lic, lcls] = HAB_IC[lab.key];
  const c = consistency(h, state.logs, state.today);
  const streak = streakWeeks(h, state.logs, state.today);
  const step = stepFor(h);
  const quest = h.quest ? state.tasks.find((t) => t.id === h.quest) : null;
  const wk = weekTotal(h, state.logs, state.today);
  const today = h.per === 'day'
    ? (plannedOn(h, state.today) ? `<span class="num">${a} / ${h.target} ${esc(h.unit)} today</span>` : `<span class="num muted">not planned today${a ? ` · ${a} ${esc(h.unit)}` : ''}</span>`)
    : `<span class="num">${wk} / ${h.target} ${esc(h.unit)} this week</span>`;
  const paused = h.state === 'paused';
  return `<article class="hcard${paused ? ' paused' : ''}" data-edithabit="${esc(h.id)}" tabindex="0" data-kbclick aria-label="Habit: ${esc(h.title)}">
    <div class="qtop"><span class="hic">${icon('habit', 16)}</span>${fmark(h.cat)}<h4>${esc(h.title)}</h4><span class="grow"></span>
      <span class="stat ${paused ? 'muted' : lcls}">${icon(paused ? 'habit' : lic, 16)}${paused ? 'paused' : lab.text}</span></div>
    <div class="hrow">${today}<span class="grow"></span>${paused ? `<button type="button" class="btn" data-resume="${esc(h.id)}">Resume</button>` : `
      <button type="button" class="btn icon" data-log="${esc(h.id)}" data-delta="-${step}" aria-label="${step} less" ${a ? '' : 'disabled'}>${icon('minus', 16)}</button>
      <button type="button" class="btn" data-log="${esc(h.id)}" data-delta="${step}" aria-label="Add ${step} ${esc(h.unit)}">${icon('plus', 16)}${step}</button>
      ${h.per === 'day' && a < h.target ? `<button type="button" class="btn primary" data-log="${esc(h.id)}" data-set="${h.target}" aria-label="Mark done today: ${h.target} ${esc(h.unit)}">${icon('check', 16)}Done</button>` : ''}`}</div>
    ${habitChart(h)}
    <div class="hstats"><span>${c === null ? 'first days' : `${Math.round(c * 100)}% of the last 4 weeks`}</span><span>${streak ? plural(streak, 'week') + ' in a row' : 'no streak yet'}</span>
      ${quest ? `<span>${icon('quest', 12)}for “${esc(quest.title)}”</span>` : ''}</div></article>`;
}
function habitsView(s) {
  const act = habitsOf(s), paused = habitsOf(s, 'paused');
  if (!act.length && !paused.length) return `<div class="empty"><p>No habits yet. A habit is something you keep doing: “Read 20 minutes a day”, “Gym 3 times a week”.</p><button type="button" class="btn primary" data-newhabit>New habit</button></div>`;
  return `<div class="qlist">${act.map(habitCard).join('')}${paused.length ? `<h5 class="subh">Paused</h5>${paused.map(habitCard).join('')}` : ''}</div>`;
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
        <span class="muted">${h.per === 'week' ? `${weekTotal(h, state.logs, state.today)} / ${h.target} ${esc(h.unit)}` : `${weekDays(state.today).filter((d) => dayStatus(h, state.logs, d, state.today) === 'met').length} of ${weekDays(state.today).filter((d) => plannedOn(h, d)).length} days`}</span>
        <label class="ckopt"><input type="checkbox" data-ckpause="${esc(h.id)}"> Pause it for now</label></div>`).join('')}` : ''}`;
  dlg.hidden = false;
  dlg.querySelector('[data-ckdone]').focus();
  dlg.onclick = async (e) => {
    if (e.target.closest('[data-ckcancel]') || e.target === dlg) { dlg.hidden = true; return; }
    if (!e.target.closest('[data-ckdone]')) return;
    const { addTask } = await import('./actions.js?v=1.0.6');
    for (const inp of dlg.querySelectorAll('[data-ckstep]')) if (inp.value.trim()) await addTask({ title: inp.value.trim() }, { parent: inp.dataset.ckstep, date: '' });
    for (const cb of dlg.querySelectorAll('[data-ckfocus]')) { const g = goalsById().get(cb.dataset.ckfocus); if (!!(g && g.focus) !== cb.checked) await setFocus(cb.dataset.ckfocus, cb.checked); }
    for (const cb of dlg.querySelectorAll('[data-ckpause]')) if (cb.checked) await pauseGoal(cb.dataset.ckpause, true);
    setSetting('checkin', wk);
    dlg.hidden = true;
  };
}

/* ---------- panel ---------- */
export function renderGoals(s) {
  const el = document.getElementById('p-goals');
  const keep = el.querySelector('.pbody')?.scrollTop || 0;
  const tab = s.goalsTab;
  el.innerHTML = `<div class="phead">
      <h2 id="h-goals">Goals</h2>
      <div class="seg" role="tablist" aria-label="Goals">
        <button type="button" role="tab" data-goals="quests" aria-selected="${tab === 'quests'}">${icon('quest', 16)}Quests</button>
        <button type="button" role="tab" data-goals="habits" aria-selected="${tab === 'habits'}">${icon('habit', 16)}Habits</button>
      </div><span class="grow"></span>
      <button type="button" class="btn" ${tab === 'quests' ? 'data-newquest' : 'data-newhabit'}>${icon('plus', 16)}${tab === 'quests' ? 'Quest' : 'Habit'}</button>
    </div>
    <div class="pbody" data-drop="goals">${checkinBanner(s)}${tab === 'quests' ? questsView(s) : habitsView(s)}</div>`;
  el.querySelector('.pbody').scrollTop = keep;
}

/* ---------- habits in the Day panel (for the selected day, up to today) ---------- */
export function habitsForDay(s) {
  const day = s.selected;
  if (day > s.today) return '';
  const list = habitsOf(s).filter((h) => (!h.start || day >= h.start) && (h.per === 'week' || plannedOn(h, day)));
  if (!list.length) return '';
  const rows = list.map((h) => {
    const a = amountOn(s.logs, h.id, day);
    const goal = h.per === 'day' ? h.target : h.target;
    const have = h.per === 'day' ? a : weekTotal(h, s.logs, day);
    const ok = have >= goal;
    const step = stepFor(h);
    return `<li class="row hrowday${ok ? ' done' : ''}" data-edithabit="${esc(h.id)}" tabindex="0" data-kbclick>
      <button type="button" class="check ${ok ? 'ok' : 'muted'}" data-log="${esc(h.id)}" data-logday="${day}" ${ok ? `data-set="${h.per === 'day' ? 0 : a}"` : `data-set="${h.per === 'day' ? h.target : a + step}"`} aria-label="${ok ? 'Undo' : 'Log'} “${esc(h.title)}”">${icon(ok ? 'done' : 'habit', 16)}</button>
      <span class="title">${esc(h.title)}</span>
      <span class="meta"><span class="hbar"><i style="width:${Math.min(100, (have / goal) * 100).toFixed(0)}%"></i></span><span class="m">${have}/${goal} ${esc(h.unit)}${h.per === 'week' ? ' this week' : ''}</span>
      <button type="button" class="btn icon sm" data-log="${esc(h.id)}" data-logday="${day}" data-delta="${step}" aria-label="Add ${step} ${esc(h.unit)} to “${esc(h.title)}”">${icon('plus', 16)}</button>${fmark(h.cat)}</span></li>`;
  }).join('');
  return `<section class="sec" aria-label="Habits"><h3 class="muted">${icon('habit', 16)}<span>HABITS · ${list.length}</span></h3><ul class="rows">${rows}</ul></section>`;
}

export function initGoals() {
  const handler = (e) => {
    let b = e.target.closest('[data-bump], [data-focus], [data-log], [data-resume], [data-complete], [data-qtab], [data-newquest], [data-newhabit], [data-checkin], [data-skipcheckin], button[data-editquest]');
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
  document.getElementById('p-goals').addEventListener('click', handler, true);
  document.getElementById('p-day').addEventListener('click', (e) => { if (e.target.closest('.hrowday')) handler(e); }, true);
}
