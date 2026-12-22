// Time picker (1.0.70): one picker for every time field, on phones and PCs, instead of the browser's own
// (Chrome's hour/minute columns on PC, the round clock on Android).
// Every <input type="time"> in the app is turned into a small text field (same name, same "HH:MM" value), so the
// editors keep working unchanged. Clicking it opens a panel right under the field: the 24 hours in a grid, then the
// minutes in 5-minute steps. Picking a minute (or Done) saves; Esc puts the old value back.
// PC: you can also type — 9 · 930 · 9:30 · 9.30 · 21 — Enter or leaving the field saves.
// Phone: the field does not open the keyboard; the panel is all you need.
// The editors only ever see a finished value: one `input` + `change` pair, sent when the time is set.
const pad = (n) => String(n).padStart(2, '0');
const coarse = () => matchMedia('(pointer: coarse)').matches;
const MARK = Symbol('timepick');

// "9" → 09:00 · "930" / "0930" → 09:30 · "9:30" / "9.30" / "9 30" / "9h30" → 09:30. '' = empty, null = not a time.
export function parseTime(s) {
  s = String(s || '').trim();
  if (!s) return '';
  let h, m;
  let x = s.match(/^(\d{1,2})(?:\s*[:.,h ]\s*(\d{1,2}))?$/i);
  if (x) { h = +x[1]; m = x[2] != null ? +x[2] : 0; if (x[2] && x[2].length === 1) m *= 10; }
  else if ((x = s.match(/^(\d{1,2})(\d{2})$/))) { h = +x[1]; m = +x[2]; }
  else return null;
  if (h > 23 || m > 59) return null;
  return `${pad(h)}:${pad(m)}`;
}

let cur = null; // { input, panel, before }

function send(input) {
  const v = input.value;
  if (v === input.dataset.prev) return;
  input.dataset.prev = v;
  for (const type of ['input', 'change']) { const ev = new Event(type, { bubbles: true }); ev[MARK] = true; input.dispatchEvent(ev); }
}
function close(save = true) {
  if (!cur) return;
  const { input, panel, before } = cur;
  cur = null;
  panel.remove();
  input.removeAttribute('aria-expanded');
  if (!save) { input.value = before; return; }
  send(input);
}
function paint() {
  const { input, panel } = cur;
  const [h, m] = input.value ? input.value.split(':').map(Number) : [null, null];
  panel.querySelectorAll('[data-h]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.h === h)));
  panel.querySelectorAll('[data-m]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.m === m)));
  panel.querySelector('.tpk-now').textContent = input.value || '--:--';
}
function open(input) {
  if (input.disabled) return;
  if (cur && cur.input === input) return;
  close();
  const panel = document.createElement('div');
  panel.className = 'tpk';
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Pick a time');
  const hours = Array.from({ length: 24 }, (_, h) => `<button type="button" data-h="${h}"${h < 6 ? ' class="night"' : ''}>${pad(h)}</button>`).join('');
  const mins = Array.from({ length: 12 }, (_, i) => `<button type="button" data-m="${i * 5}">:${pad(i * 5)}</button>`).join('');
  panel.innerHTML = `<div class="tpk-top"><span class="tpk-now"></span><span class="grow"></span>
      <button type="button" class="linkbtn" data-tclear>Clear</button><button type="button" class="btn primary" data-tdone>Done</button></div>
    <div class="tpk-lbl">Hour</div><div class="tpk-grid">${hours}</div>
    <div class="tpk-lbl">Minutes</div><div class="tpk-grid">${mins}</div>`;
  (input.closest('.fld') || input.parentElement).after(panel);
  input.setAttribute('aria-expanded', 'true');
  cur = { input, panel, before: input.value };
  paint();
  panel.addEventListener('pointerdown', (e) => e.preventDefault()); // keep focus (and the PC caret) where it is
  panel.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    const b = e.target.closest('button'); if (!b || !cur) return;
    const v = input.value ? input.value.split(':').map(Number) : [null, null];
    if (b.dataset.h != null) { input.value = `${pad(+b.dataset.h)}:${pad(v[1] ?? 0)}`; paint(); }
    else if (b.dataset.m != null) { input.value = `${pad(v[0] ?? 9)}:${pad(+b.dataset.m)}`; close(); }
    else if (b.hasAttribute('data-tclear')) { input.value = ''; close(); }
    else if (b.hasAttribute('data-tdone')) close();
  });
  panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function enhance(input) {
  input.type = 'text';
  input.dataset.tp = '1';
  input.classList.add('tp');
  input.inputMode = 'numeric';
  input.autocomplete = 'off';
  input.placeholder = '--:--';
  input.maxLength = 5;
  input.spellcheck = false;
  if (coarse()) input.readOnly = true; // phones: no keyboard, the panel is the picker
  input.dataset.prev = input.value;
}
// Typed on PC: tidy it up ("930" → 09:30), or put the last good value back.
function typed(input) {
  const p = parseTime(input.value);
  input.value = p === null ? input.dataset.prev || '' : p;
  if (cur && cur.input === input) paint();
}

export function initTimePicker() {
  const scan = (root) => root.querySelectorAll?.('input[type="time"]').forEach(enhance);
  scan(document);
  new MutationObserver((list) => list.forEach((r) => r.addedNodes.forEach((n) => { if (n.nodeType === 1) { if (n.matches('input[type="time"]')) enhance(n); else scan(n); } })))
    .observe(document.body, { childList: true, subtree: true });
  // The editors must not see half-typed text: hold back the field's own input/change events, send our own.
  window.addEventListener('input', (e) => { if (e.target.dataset?.tp && !e[MARK]) e.stopImmediatePropagation(); }, true);
  window.addEventListener('change', (e) => {
    if (!e.target.dataset?.tp || e[MARK]) return;
    e.stopImmediatePropagation();
    typed(e.target);
    if (!cur || cur.input !== e.target) send(e.target);
  }, true);
  document.addEventListener('click', (e) => { const i = e.target.closest?.('input[data-tp]'); if (i) open(i); });
  document.addEventListener('focusin', (e) => { const i = e.target.closest?.('input[data-tp]'); if (i && !coarse()) open(i); });
  // tap or click anywhere else: keep what was picked and close
  document.addEventListener('pointerdown', (e) => { if (cur && !cur.panel.contains(e.target) && e.target !== cur.input) { typed(cur.input); close(); } }, true);
  document.addEventListener('keydown', (e) => {
    if (!cur) return;
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(false); }
    else if (e.key === 'Enter' && e.target === cur.input) { e.preventDefault(); typed(cur.input); close(); }
    else if (e.key === 'Tab' && e.target === cur.input) { typed(cur.input); close(); }
  }, true);
}
