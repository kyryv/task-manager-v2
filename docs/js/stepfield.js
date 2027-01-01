// "Steps" in the editors of a task and a quest: the list, the field for a new step, and below it the tasks that are already
// there and fit what is typed, so a task can become a step without leaving the editor.
import { state } from './state.js?v=1.0.134';
import { isActive } from './model.js?v=1.0.134';
import { isGoal } from './goals-model.js?v=1.0.134';
import { askKind } from './needs.js?v=1.0.134';
import { canLink, isAbove } from './steps.js?v=1.0.134';
import { matchItem } from './search.js?v=1.0.134';
import { addMain } from './actions.js?v=1.0.134';
import { statusIcon, stepTree } from './needview.js?v=1.0.134';
import { icon } from './icons.js?v=1.0.134';
import { esc } from './helpers.js?v=1.0.134';
import { canWriteNew, folderById, goalsById, mainTasks, neededFor, stepsIn, taskById } from './lookup.js?v=1.0.134';

const sheet = document.getElementById('editor');
const SHOWN = 4;
// pre: start of the ids. open: the attribute with which a row opens its task
export const stepsField = (pre, label) => `<div class="stepbox"><div id="${pre}Steps"></div>
        <div class="frow addstep"><input type="text" id="${pre}NewStep" enterkeyhint="done" maxlength="300" placeholder="New step, or find a task…" ${label} autocomplete="off" role="combobox" aria-expanded="false" aria-controls="${pre}Finds"><button type="button" class="btn" id="${pre}AddStep" data-addline>Add</button></div>
        <ul class="finds" id="${pre}Finds" aria-label="Tasks that you already have" hidden></ul></div>`;
export function paintSteps(pre, id, open) { const box = sheet.querySelector(`#${pre}Steps`); if (box) box.innerHTML = stepTree(id, open); }

// The open tasks that can become a step of `mainId`, the best ones first.
export function findsFor(mainId, text) {
  const main = taskById(mainId); if (!main || text.trim().length < 2) return [];
  const gm = goalsById(), quest = (t) => isGoal(t, gm), has = new Set(stepsIn(mainId).map((t) => t.id));
  const free = (t) => (canWriteNew() ? canLink(t.id, mainId) : !mainTasks(t).length && !neededFor(t));
  return state.tasks.filter((t) => isActive(t) && t.id !== mainId && !has.has(t.id)).map((t) => ({ t, hit: matchItem(text, t.title) })).filter((x) => x.hit)
    .sort((a, b) => b.hit.rank - a.hit.rank || (b.t.cat === main.cat) - (a.t.cat === main.cat) || a.t.title.localeCompare(b.t.title))
    .filter(({ t }) => !askKind(t) && (quest(main) || !quest(t)) && free(t) && !isAbove(t.id, mainId, taskById, state.links)).slice(0, SHOWN).map((x) => x.t);
}
const whereIs = (t) => { const m = mainTasks(t)[0] || neededFor(t), f = folderById(t.cat); return m ? `step of “${m.title}”` : f ? f.name : 'Inbox'; };
export function paintFinds(pre, mainId) {
  const field = sheet.querySelector(`#${pre}NewStep`), box = sheet.querySelector(`#${pre}Finds`); if (!field || !box) return;
  const list = findsFor(mainId, field.value);
  box.hidden = !list.length;
  field.setAttribute('aria-expanded', String(!!list.length));
  box.innerHTML = '<li class="cap" aria-hidden="true">Use a task that you already have</li>' + list.map((t) => { const [ic, cls] = statusIcon(t);
    return `<li><button type="button" data-usestep="${esc(t.id)}"><span class="check ${cls}">${icon(ic, 16)}</span><span class="title">${esc(t.title)}</span><span class="muted small">${esc(whereIs(t))}</span></button></li>`; }).join('');
}
// A found task becomes a step; the typed text was only for finding it.
export function takeFound(pre, mainId, id) {
  const field = sheet.querySelector(`#${pre}NewStep`);
  field.value = ''; paintFinds(pre, mainId);
  field.focus();
  return addMain(id, mainId);
}
export function initStepField() {
  sheet.addEventListener('mousedown', (e) => { if (e.target.closest('.finds')) e.preventDefault(); }); // the field keeps the focus, or its text would be added
  sheet.addEventListener('keydown', (e) => {
    const box = e.target.closest('.stepbox')?.querySelector('.finds:not([hidden])'); if (!box) return;
    const field = box.parentElement.querySelector('input'), all = [field, ...box.querySelectorAll('button')], at = all.indexOf(e.target); if (at < 0) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) { e.preventDefault(); all[(at + step + all.length) % all.length].focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); field.focus(); box.hidden = true; field.setAttribute('aria-expanded', 'false'); }
  });
}
