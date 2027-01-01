// Shared by the task, event, quest and habit editors and by the windows for a new event, quest or habit: the bell, repeat and folder menus, and the
// start – end time rules.
import { timeWaits } from './timepick.js?v=1.0.134';
import { state } from './state.js?v=1.0.134';
import { repeatLabel, parseSpec } from './model.js?v=1.0.134';
import { icon } from './icons.js?v=1.0.134';
import { showToast } from './toast.js?v=1.0.134';
import { leavesOnEnter } from './focus.js?v=1.0.134';
import { reminderChoices, chooseReminder } from './reminders.js?v=1.0.134';
import { esc, fromMin, toMin } from './helpers.js?v=1.0.134';
import { childrenOf, folderById, taskById } from './lookup.js?v=1.0.134';
import { parseQuick } from './parse.js?v=1.0.134';
import { addTask } from './actions.js?v=1.0.134';

const sheet = document.getElementById('editor');
const REPEATS = [['', 'Does not repeat'], ['1d', 'Daily'], ['1w:1,2,3,4,5', 'Every weekday'], ['1w', 'Weekly'], ['2w', 'Every 2 weeks'], ['1m', 'Monthly'], ['1y', 'Yearly']];

/* ---------- the buttons ---------- */
// `pre`: start of the ids, because an editor can be open behind the window of a new item.
export const toolBtn = (name, pre = 'ed') => `<button type="button" class="btn icon tool" data-menu="${name}" id="${pre}Tool-${name}" aria-haspopup="menu" aria-expanded="false">${icon(name, 16)}</button>`;
// The folder at the upper left. `fixed` = a plain label (steps and parts of a quest live in their main item's folder).
export function folderChip(cat, { none = 'Inbox', noneIcon = 'inbox', fixed = '', pre = 'ed' } = {}) {
  const f = folderById(cat);
  const inner = f ? `<span style="color:${esc(f.color)}">${icon(f.icon || 'folder', 16)}</span>${esc(f.name)}` : `${icon(noneIcon, 16)}${esc(none)}`;
  return fixed ? `<span class="chip" title="${esc(fixed)}">${inner}</span>`
    : `<button type="button" class="chip pickfolder" id="${pre}FolderChip" data-menu="folder" aria-haspopup="menu" aria-expanded="false" title="Change folder">${inner}<span class="caret" aria-hidden="true"></span></button>`;
}
// The bell and the repeat icon light up when something is set; the tooltip says what.
// `host` and `draft`: see openMenu. → the two texts, '' = not set
export function paintTools(kind, id, repeat = '', { host = sheet, draft } = {}) {
  const rem = reminderChoices(kind, id, draft), set = { reminder: (rem && rem.label) || '', repeat: repeat ? repeatLabel(repeat) : '' };
  for (const [name, label] of [['reminder', 'Reminder'], ['repeat', 'Repeat']]) {
    const b = host.querySelector(`.shead [data-menu="${name}"]`), val = set[name]; if (!b) continue;
    b.classList.toggle('on', !!val);
    b.title = `${label}: ${val || 'none'}`;
    b.setAttribute('aria-label', b.title);
  }
  return set;
}

/* ---------- the menus ---------- */
let menu = null; // { name, anchor, el, spec, host }
function folderChoices(sel, none, noneIcon) {
  const out = [{ v: '', label: none, ic: icon(noneIcon, 16), color: '', depth: 0 }];
  const add = (parent, depth) => childrenOf(parent).forEach((f) => {
    out.push({ v: f.id, label: f.name, ic: icon(f.icon || 'folder', 16), color: f.color, depth });
    add(f.id, depth + 1);
  });
  add('', 0);
  const cur = state.folders.some((f) => f.id === sel) ? sel : '';
  return out.map((o) => ({ ...o, on: o.v === cur }));
}
function menuItems(name, spec) {
  if (spec.items) return { title: spec.title, items: spec.items };
  if (name === 'folder') return { title: 'Folder', items: folderChoices(spec.cat, spec.none || 'Inbox (no folder)', spec.noneIcon || 'inbox') };
  if (name === 'repeat') {
    const opts = spec.repeats || (REPEATS.some(([v]) => v === spec.repeat) ? REPEATS : [...REPEATS, [spec.repeat, repeatLabel(spec.repeat)]]);
    return { title: 'Repeat', items: opts.map(([v, label]) => ({ v, label, on: v === spec.repeat })) };
  }
  const c = reminderChoices(spec.kind, spec.id, spec.draft);
  return { title: 'Reminder', items: c.opts.map(([v, label]) => ({ v, label, on: v === c.cur })), at: c };
}
// spec: { kind: 'task' | 'event' | 'habit', id, cat, repeat, none, noneIcon, repeats (own choices), onFolder(v), onRepeat(v) }
// A menu of its own: title, items [{ v, label, ic, note, off }], onPick(v), find: with a field that searches the items (find(text, item) → how well it fits, 0 = not).
// For an item that is not saved yet also: host (the card of its window), draft (see reminderChoices), onReminder(v, at)
export function openMenu(name, anchor, spec) {
  const again = menu && menu.name === name && menu.anchor === anchor;
  closeMenu();
  if (again || !anchor) return;
  const host = spec.host || sheet;
  const { title, items, at } = menuItems(name, spec);
  const el = document.createElement('div');
  el.className = 'edmenu'; el.setAttribute('role', 'menu'); el.setAttribute('aria-label', title);
  const rows = (list) => list.map((o) => `<button type="button" ${spec.items ? 'role="menuitem"' : `role="menuitemradio" aria-checked="${!!o.on}"`} data-pick="${esc(o.v)}" style="--depth:${o.depth || 0}"${o.off ? ' aria-disabled="true"' : ''}>
      ${o.ic ? `<span class="mi"${o.color ? ` style="color:${esc(o.color)}"` : ''}>${o.ic}</span>` : ''}<span class="ml">${esc(o.label)}</span>${o.note ? `<span class="muted small">${esc(o.note)}</span>` : ''}${o.on ? icon('check', 16) : ''}</button>`).join('');
  const found = (text) => rows((text.trim() ? items.map((o) => [spec.find(text, o), o]).filter(([fit]) => fit).sort((a, b) => b[0] - a[0]).map(([, o]) => o) : items).slice(0, 60)) || '<p class="empty">Nothing found</p>';
  el.innerHTML = `<div class="edmenu-t">${title}</div>` + (spec.find ? `<input type="text" class="edmenu-find" placeholder="Search" aria-label="Search" autocomplete="off"><div class="edmenu-list">${found('')}</div>` : rows(items))
    + (at ? `<div class="edmenu-at"${at.cur === 'at' ? '' : ' hidden'}>${spec.kind === 'habit'
      ? `<input type="time"${spec.onReminder ? '' : ` data-remtime="${esc(spec.id)}"`} value="${esc(at.atVal)}" aria-label="Remind me at"><span class="muted small">unless already done</span>`
      : `<input type="datetime-local"${spec.onReminder ? '' : ` data-remat="${spec.kind}:${esc(spec.id)}"`} value="${esc(at.atVal)}" aria-label="Remind me on">`}</div><p class="edmenu-n">Reminders appear only while the app is open. If it is closed, you see them the next time.</p>` : '');
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pick]'); if (!b) return;
    e.stopPropagation(); // not a button of the editor itself
    if (!b.hasAttribute('aria-disabled')) pick(b.dataset.pick);
  });
  el.addEventListener('change', (e) => {
    if (spec.kind === 'habit' && !e.target.value) setTimeout(() => closeMenu(true)); // time cleared = no reminder
    if (spec.onReminder && (e.target.value || spec.kind === 'habit')) spec.onReminder(e.target.value ? 'at' : '', e.target.value);
  });
  const field = el.querySelector('.edmenu-find');
  if (field) field.addEventListener('input', (e) => { e.stopPropagation(); el.querySelector('.edmenu-list').innerHTML = found(field.value); });
  host.append(el);
  host.addEventListener('keydown', menuKeys, true);
  const s = host.getBoundingClientRect(), r = anchor.getBoundingClientRect();
  const top = r.bottom - s.top + 6;
  el.style.top = top + 'px';
  el.style.maxHeight = Math.max(160, (host === sheet ? s.height - top : innerHeight - r.bottom - 6) - 16) + 'px';
  if (name === 'folder' || spec.items) el.style.left = Math.max(12, Math.min(r.left - s.left, s.width - el.offsetWidth - 14)) + 'px'; else el.style.right = Math.max(12, Math.min(s.right - r.right, s.width - el.offsetWidth - 14)) + 'px'; // never past the left edge
  anchor.setAttribute('aria-expanded', 'true');
  menu = { name, anchor, el, spec, host };
  (field && matchMedia('(hover: hover)').matches ? field : el.querySelector('[aria-checked="true"]') || el.querySelector('button') || field).focus({ preventScroll: false }); // on a phone the keyboard would hide the list
}
export const menuOpen = () => !!menu;
export function closeMenu(refocus) {
  if (!menu) return;
  const m = menu; menu = null;
  m.el.remove();
  m.host.removeEventListener('keydown', menuKeys, true);
  m.anchor.setAttribute('aria-expanded', 'false');
  if (refocus && m.anchor.isConnected) m.anchor.focus();
}
function pick(v) {
  const { name, spec, el } = menu;
  if (spec.onPick) { closeMenu(true); spec.onPick(v); return; }
  const remind = spec.onReminder || ((choice, at) => chooseReminder(spec.kind, spec.id, choice, at));
  if (name === 'reminder' && v === 'at') { // stays open to set the moment
    const box = el.querySelector('.edmenu-at'), inp = box.querySelector('input');
    box.hidden = false;
    el.querySelectorAll('[data-pick]').forEach((b) => { const on = b.dataset.pick === 'at'; b.setAttribute('aria-checked', String(on)); b.querySelector(':scope > svg')?.remove(); if (on) b.insertAdjacentHTML('beforeend', icon('check', 16)); });
    remind('at', inp.value);
    inp.focus(); inp.scrollIntoView({ block: 'nearest' });
    return;
  }
  closeMenu(true);
  if (name === 'reminder') remind(v);
  else if (name === 'folder') { if (v !== spec.cat) spec.onFolder(v); }
  else if (v !== spec.repeat) spec.onRepeat(parseSpec(v) ? v : '');
}
function menuKeys(e) {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); return; }
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], field = e.target.classList.contains('edmenu-find');
  if (field && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); menu.el.querySelector('[data-pick]')?.click(); return; }
  if (step && (field || e.target.dataset.pick !== undefined)) {
    e.preventDefault();
    const all = [...menu.el.querySelectorAll('.edmenu-find, [data-pick]')];
    all[(all.indexOf(e.target) + step + all.length) % all.length].focus();
  }
}
export function initEditorMenus() {
  // A click anywhere else closes an open menu (after the time picker had its turn to save).
  document.addEventListener('pointerdown', (e) => {
    const m = menu;
    if (m && !m.el.contains(e.target) && !m.anchor.contains(e.target)) setTimeout(() => { if (menu === m) closeMenu(); });
  }, true);
  initEnter();
}

/* ---------- Enter ---------- */
// The first Enter leaves the field, which saves it, and goes to "Close". So the second Enter closes the editor.
let left = '', held = false; // left: the field that Enter left. held: Enter is still down since it was used in the editor
function initEnter() {
  const notes = (el) => el.tagName === 'TEXTAREA' && !el.classList.contains('edtitle');
  // One long press is one Enter: it must not also close the editor, or open the item behind it again.
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const here = sheet.contains(e.target) && !notes(e.target);
      if (e.repeat && (held || here)) { e.preventDefault(); e.stopImmediatePropagation(); } else if (!e.repeat) held = here;
    } else if (e.key === 'Tab' && left && document.activeElement?.id === 'edClose') sheet.querySelector('#' + left)?.focus({ preventScroll: true }); // Tab goes on from the field
  }, true);
  document.addEventListener('focusin', (e) => { if (e.target.id !== 'edClose') left = ''; });
  document.addEventListener('keydown', (e) => { // after the editors: Enter in "Add a step" adds the step
    const el = e.target;
    if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing || !sheet.contains(document.activeElement) || !sheet.contains(el) && el.isConnected) return;
    if (el.closest('.edmenu') || !leavesOnEnter({ tagName: el.tagName, type: el.type, title: el.classList.contains('edtitle') })) return;
    e.preventDefault();
    sheet.querySelector('#edClose')?.focus({ preventScroll: true });
    left = el.id;
  });
}

/* ---------- typing ---------- */
// A field's defaultValue is the text it was drawn with (or the last saved text), so a field that differs from it
// holds something the user typed. Only that is ever saved: an editor left open must not write old text over newer
// text from another device.
const lf = (s) => String(s).replace(/\r\n?/g, '\n');
export const oneLine = (s) => s.replace(/\s*[\r\n]+\s*/g, ' ').trim();
// A title field is left: pasted line breaks become spaces, and an empty title gets its old text back.
export function titleLeft(el) {
  if (!/Title$/.test(el.id) || !typed(el)) return;
  const text = oneLine(el.value), v = text || el.defaultValue;
  if (el.value !== v) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); } // it fits its height again
  if (!text) showToast('A title cannot be empty. The old title is back.');
}
export const typed = (el) => !!el && lf(el.value) !== lf(el.defaultValue);
// The stored text changed (saved here, or on another device): show it, unless the user is typing something else.
export function follow(el, v) {
  if (!el) return;
  if (lf(el.value).trim() === lf(v).trim()) { if (typed(el)) keepCaret(el, () => { el.defaultValue = el.value; }); return; }
  if (typed(el)) return;
  keepCaret(el, () => { el.defaultValue = v; el.value = v; });
  el.dispatchEvent(new Event('input', { bubbles: true })); // the title fits its height
}
function keepCaret(el, fn) {
  const a = el.selectionStart, b = el.selectionEnd;
  fn();
  if (document.activeElement === el) try { el.setSelectionRange(a, b); } catch {}
}

// Leaving a field saves it, and that can redraw the sheet. While a button of the sheet is held down, the redraw waits:
// the button would be replaced under the mouse, and the click would be lost.
let pressed = false, release = 0;
const waiting = new Set();
const down = (e) => { if (e.target.closest?.('#editor')) { clearTimeout(release); pressed = true; } };
const up = () => { clearTimeout(release); release = setTimeout(() => { pressed = false; const l = [...waiting]; waiting.clear(); l.forEach((fn) => fn()); }); }; // after the click
for (const type of ['pointerdown', 'mousedown']) window.addEventListener(type, down, true);
for (const type of ['pointerup', 'mouseup', 'click', 'pointercancel']) window.addEventListener(type, () => { if (pressed) up(); }, true);
window.addEventListener('pointermove', (e) => { if (pressed && !e.buttons && e.pointerType === 'mouse') up(); }, true); // released outside the window
// → true: `fn` runs after the press
export function afterPress(fn) { if (pressed) waiting.add(fn); return pressed; }

// Using another control ends typing in a text field; `flush` saves the text. Wait for the promise (if any),
// or the next change would put the old text back.
export function endTyping(target, flush) {
  const a = document.activeElement;
  if (!a || a === target || !sheet.contains(a) || !(a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type === 'text' && !a.dataset.tp))) return undefined;
  const saved = flush();
  a.blur();
  return saved;
}

// Something in the open editor that is not complete yet: a new step or requirement, or a time that is being typed.
export const unfinished = (newItem) => !!sheet.querySelector(newItem)?.value.trim() || timeWaits();

/* ---------- "Add a step", in the editors of a task and a quest ---------- */
// What is typed there becomes a step of `id`: with Enter, "Add", or when the field or the editor is left. → a promise, if it does
export function addStep(id) {
  const el = sheet.querySelector('#edNewStep, #qNewStep'), text = el ? el.value.trim() : '', finds = sheet.querySelector('.finds');
  if (!text || !taskById(id)) return undefined;
  const p = parseQuick(text, { today: state.today, folders: state.folders });
  if (!(p.asTask || p).title) return undefined; // only a date: it stays in the field
  el.value = '';
  if (finds) { finds.hidden = true; el.setAttribute('aria-expanded', 'false'); }
  return addTask(p.asTask || p, { parent: id, date: '' });
}

/* ---------- start and end time ---------- */
const LAST = 23 * 60 + 59, SHORTEST = 15;
// cur = { start, minutes } or null. 'start' keeps the length, 'end' changes it. → { start, minutes } | { error }
export function clockChange(which, v, cur) {
  if (which === 'start') {
    const start = Math.min(toMin(v), LAST - SHORTEST);
    return { start: fromMin(start), minutes: Math.min((cur && cur.minutes) || 60, LAST - start) };
  }
  const end = toMin(v), start = cur ? toMin(cur.start) : Math.max(0, end - 60);
  if (end <= start) return { error: cur ? `The end must be after ${cur.start}` : 'The end must be after the start' };
  return { start: fromMin(start), minutes: Math.max(SHORTEST, end - start) };
}
