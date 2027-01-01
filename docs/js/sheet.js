// The side sheet: what the editors of tasks, events, quests and habits have in common. They all draw into #editor, save as
// you go, and only one of them has the sheet at a time. An editor says what is different about it:
//   name            'task' | 'event' | 'goal'
//   over            the editors that it closes when it opens; any other one only lets go of the sheet
//   item(id)        the item that it shows, or undefined
//   html(item)      the sheet. sig(item): everything in it that is not typed text, as one string: it is drawn again only when this changes
//   paint(item, drawn)   small parts that are always brought up to date; drawn: the sheet is new
//   texts           ids of the fields that are saved while you type, the title first. shown(item): their saved values, in the same order
//   line            id of the field for a new step or requirement. takeLine(id): add what is typed there → a promise, if it does
//   newText(typing) what is typed and not saved yet, or null (typing: the field is still in use). save(id, text)
//   days(item)      its days in the calendar, for the highlight there (openmark.js)
//   restore(id)     take the item out of Trash. how(): what to give to open() to get the same view again
// and if it needs them: opening(...how), closed(), start(...how) (→ the field that gets the focus), input(field), change(field),
// click(button, e), press (what can be clicked besides buttons), menu(name, button), half(item) (draw only what may change while
// somebody types), instead() (→ id of another item, when this one is gone), waits() (typed text that is not complete),
//   trash           it can show an item that is in Trash
//   whole           it is drawn again also while somebody types; the text and the cursor stay
import { set, state, subscribe } from './state.js?v=1.0.134';
import { startEdits, keepEdits, discardEdits, deletedElsewhere, askRestore, sayGone } from './actions.js?v=1.0.134';
import { icon } from './icons.js?v=1.0.134';
import { remember, giveBack } from './focus.js?v=1.0.134';
import { halfTyped, saveTime } from './timepick.js?v=1.0.134';
import { afterPress, closeMenu, endTyping, follow, oneLine, titleLeft, typed, unfinished } from './edmenu.js?v=1.0.134';

const sheet = document.getElementById('editor');
const editors = [];

/* ---------- parts that look the same ---------- */
const CLOSE = 'Close without changes';
export const sheetHead = (label, tools) => `<div class="shead"><span id="edTitleLbl" class="muted">${label}</span><span class="muted small">saves automatically</span><span class="grow"></span>
      ${tools}<button type="button" class="btn icon" data-discard aria-label="${CLOSE}" title="${CLOSE}">${icon('close', 16)}</button></div>`;

/* ---------- typed text ---------- */
// Only what the user typed is ever saved (see `typed` in edmenu.js). undefined = nothing is typed there
export const typedIn = (id) => { const el = sheet.querySelector('#' + id); return typed(el) ? el.value : undefined; };
export const typedNew = (id, old) => { const v = typedIn(id); return v === old ? undefined : v; };
export function typedTitle(id, old) {
  const text = oneLine(typedIn(id) ?? '');
  return text && text !== old ? text.slice(0, 300) : undefined;
}
// { a: 1, b: undefined } → { a: 1 }; nothing left → null
export function onlyTyped(patch) {
  const list = Object.entries(patch).filter(([, v]) => v !== undefined);
  return list.length ? Object.fromEntries(list) : null;
}
const focusIn = () => { const a = document.activeElement; return a && sheet.contains(a) ? a : null; };

export function makeEditor(spec) {
  let id = '', back = null, timer = 0, sig = '', alive = null; // back: where the focus was. alive: the item as it was before somebody deleted it
  const item = () => spec.item(id);
  const isLine = (el) => !!spec.line && el.id === spec.line;
  const takeLine = () => (spec.takeLine ? spec.takeLine(id) : undefined);
  function flush(typing = false) {
    clearTimeout(timer);
    const text = spec.newText(typing);
    return text ? spec.save(id, text) : undefined;
  }

  function open(next, ...how) {
    if (!spec.item(next)) return;
    editors.forEach((other) => { if (other !== me && other.isOpen()) { if (spec.over.includes(other.name)) other.close(); else other.letGo(); } });
    if (!id || !spec.whole) back = remember();
    id = next;
    alive = dead(item()) ? null : item();
    startEdits(id);
    spec.opening?.(...how);
    render();
    sheet.hidden = false;
    const at = spec.start ? spec.start(...how) : sheet.querySelector('.edtitle');
    if (at) at.focus();
  }
  function close() {
    if (!id) return;
    flush();
    takeLine();
    keepEdits();
    closeMenu();
    id = '';
    spec.closed?.();
    set({ opened: null });
    sheet.hidden = true;
    sheet.innerHTML = '';
    giveBack(back);
  }
  function letGo() { clearTimeout(timer); id = ''; }

  const dead = (x) => (x.status || x.state) === 'deleted';
  function render() {
    const x = item();
    if (!x || (dead(x) && !spec.trash)) { close(); return; }
    closeMenu();
    sheet.innerHTML = spec.html(x);
    sig = spec.sig(x);
    spec.paint(x, true);
    tell(x);
  }
  // The panels highlight the item that is open.
  function tell(x) {
    const days = spec.days(x).filter(Boolean), was = state.opened;
    if (!was || was.id !== id || was.days.join() !== days.join()) set({ opened: { id, days } });
  }
  // Draw again and keep the focus. `field`: where it goes if it is not in the sheet.
  function redraw(field = '') {
    const at = focusIn() ? focusIn().id : field;
    render();
    if (at) sheet.querySelector('#' + at)?.focus();
  }

  // Keep the sheet in step with changes from elsewhere (other device, v1, Undo) without disturbing typing.
  function sync() {
    if (!id || afterPress(sync)) return;
    let x = item();
    if (!x && spec.instead) { const other = spec.instead(); if (other) { id = other; x = item(); } }
    if (!x || (dead(x) && (!spec.trash || (alive && deletedElsewhere(x))))) { leave(x); return; }
    alive = dead(x) ? null : x;
    spec.paint(x, false);
    tell(x);
    if (!spec.whole) spec.shown(x).forEach((v, i) => follow(sheet.querySelector('#' + spec.texts[i]), v));
    const now = spec.sig(x);
    if (now === sig) return;
    sig = now;
    const a = focusIn(), at = a ? a.id : '';
    if (spec.whole) { drawAround(a, at); return; }
    if (spec.texts.includes(at) || at === spec.line) { spec.half?.(x); return; }
    const half = halfTyped();
    render();
    const f = at && sheet.querySelector('#' + at);
    if (f) { f.focus(); half(f); }
  }
  // Unsaved text is saved first, and the focused field keeps its text and caret.
  function drawAround(a, at) {
    const text = at && (typed(a) || a.selectionStart != null) && typeof a.value === 'string' && a.type !== 'number' && a.type !== 'date' ? { v: a.value, typed: typed(a), from: a.selectionStart, to: a.selectionEnd } : null;
    if (timer) flush();
    render();
    const n = at && sheet.querySelector('#' + at);
    if (n) { n.focus(); if (text) { if (text.typed) n.value = text.v; try { n.setSelectionRange(text.from, text.to); } catch {} } }
  }
  // The item was deleted. Somewhere else: say so, and offer to bring it back with everything that is typed here.
  function leave(x) {
    const was = id, title = alive && alive.title, elsewhere = x && deletedElsewhere(x), how = spec.how?.() || [];
    const el = spec.line && sheet.querySelector('#' + spec.line), line = el ? el.value : '';
    if (el) el.value = ''; // nothing new in a deleted item
    close();
    if (!x) { if (title != null) sayGone(was, title); } else if (elsewhere) askRestore(x, spec.restore, () => { open(was, ...how); const n = line && sheet.querySelector('#' + spec.line); if (n) n.value = line; });
  }

  function init() {
    editors.push(me);
    // The keyboard of a phone can have "Next" instead of Enter: a new step is also added when its field is left.
    sheet.addEventListener('focusout', (e) => { if (!id) return; if (spec.texts.includes(e.target.id)) { titleLeft(e.target); flush(); } else if (isLine(e.target) && !e.relatedTarget?.closest?.('.finds')) takeLine(); });
    sheet.addEventListener('input', (e) => {
      if (!id) return;
      spec.input?.(e.target);
      if (spec.texts.includes(e.target.id)) { clearTimeout(timer); timer = setTimeout(() => flush(true), 500); }
    });
    sheet.addEventListener('keydown', (e) => { // without text, Enter leaves the field (edmenu.js)
      if (id && isLine(e.target) && e.key === 'Enter' && !e.isComposing && !e.defaultPrevented && e.target.value.trim()) { e.preventDefault(); takeLine(); }
    });
    sheet.addEventListener('change', async (e) => {
      if (!id) return;
      const saving = endTyping(e.target, flush); if (saving) await saving;
      if (id && item()) spec.change(e.target);
    });
    sheet.addEventListener('click', async (e) => {
      if (!id) return;
      const b = e.target.closest(`button${spec.press ? ', ' + spec.press : ''}`); if (!b) return;
      const was = id;
      // A sheet that is drawn again while a step is being added would lose it.
      const saving = b.closest('.finds') || (spec.whole && (b.tagName !== 'BUTTON' || isLine(document.activeElement || b))) ? undefined : endTyping(b, flush);
      if (saving) { await saving; if (spec.whole) await new Promise((r) => { requestAnimationFrame(r); }); } // saved text draws it again
      if (!id || (spec.whole && id !== was) || !item()) return;
      if (b.dataset.menu) spec.menu(b.dataset.menu, (b.id && sheet.querySelector('#' + b.id)) || b);
      else if (b.hasAttribute('data-close')) close();
      else if (b.hasAttribute('data-discard')) discardEdits(() => Promise.all([takeLine(), flush()]), close);
      else if (b.hasAttribute('data-addline')) { takeLine(); sheet.querySelector('#' + spec.line)?.focus(); }
      else spec.click(b, e);
    });
    subscribe(sync);
  }
  const me = { name: spec.name, open, close, letGo, render, redraw, flush, init, id: () => id, isOpen: () => !!id,
    turnTo(next) { id = next; }, // the same change goes on in another record (one date of a series)
    stale: () => !!item() && spec.sig(item()) !== sig,
    // For leaving.js: a time, a step or a link that is not complete only counts, it is not saved half typed.
    leaving: { typing: () => !!id && !!(spec.newText(true) || spec.waits?.() || unfinished('#' + (spec.line || 'none'))), saveTyping: () => { saveTime(); flush(true); } } };
  return me;
}
// A press on × keeps the focus in its field: leaving the field would save it, or ask about a series.
export const initSheet = () => sheet.addEventListener('mousedown', (e) => { if (e.target.closest('[data-discard]')) e.preventDefault(); });
