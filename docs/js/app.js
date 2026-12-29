// Task Manager v2 — app start. Phase 3: events (online, offline, birthdays) on top of Phase 2 (tasks).
// Open with ?demo to try it on the example data from the Figma plan without signing in.
import { state, set, subscribe , loadPrefs, savePrefs } from './state.js?v=1.0.130';
import { todayStr, addDays, dayChange } from './model.js?v=1.0.130';
import { icon } from './icons.js?v=1.0.130';
import { initLayout, maximise, isMaximised, focusPanel, awayFromDay, showTab } from './layout.js?v=1.0.130';
import { initPanels, renderPanels, selectDay } from './panels.js?v=1.0.130';
import { initBar, renderBar, focusBar, listOpen, closeList, barOpen, leaveBar, keepBarText, foldersOpen, closeFolders } from './cmdbar.js?v=1.0.130';
import { toggleHelp, helpOpen, maybeStartTour, tourOpen, endTour, setAccount } from './help.js?v=1.0.130';
import { showToast } from './toast.js?v=1.0.130';
import { nextRow } from './focus.js?v=1.0.130';
import { undoLast, bothChanged } from './actions.js?v=1.0.130';
import { initWindows, windowOpen, leaveWindow, initSheetMove, initMarquee, initAutoGrow, initSheetGrow } from './ui.js?v=1.0.130';
import { initTimePicker, notATime } from './timepick.js?v=1.0.130';
import { initDnd, touchHeld, onRelease } from './dnd.js?v=1.0.130';
import { initEditorMenus, menuOpen, closeMenu } from './edmenu.js?v=1.0.130';
import { initEditor, closeEditor, editorOpen, taskTyping } from './editor.js?v=1.0.130';
import { useBackend, unsaved, saves, saveNow, receiveTasks, receiveTimes, receiveEvents, receiveFolders, receiveSettings, receiveGoals, receiveLogs, receiveReminders, receiveMonthDays, receiveNotes, receiveLost, openJournal, applyTheme } from './sync.js?v=1.0.130';
import { initEventEditor, closeEventEditor, eventEditorOpen, eventTyping } from './eventeditor.js?v=1.0.130';
import { initFolders, inFolder, leaveFolder, moreOpen, closeMore } from './folders.js?v=1.0.130';
import { initGoals } from './goals.js?v=1.0.130';
import { deadlinesOpen, closeDeadlines } from './day.js?v=1.0.130';
import { initReminders, bellOpen, toggleBell } from './reminders.js?v=1.0.130';
import { initGoalEditor, goalEditorOpen, closeGoalEditor, goalTyping } from './goaleditor.js?v=1.0.130';
import { initBack } from './back.js?v=1.0.130';
import { initLeaving } from './leaving.js?v=1.0.130';
import { initUpdate } from './update.js?v=1.0.130';

document.querySelectorAll('[data-icon]').forEach((n) => { n.innerHTML = icon(n.dataset.icon, 16); });

initLayout();
initPanels();
initBar();
initDnd();
initEditorMenus();
initEditor();
initEventEditor();
applyTheme();
initFolders();
initGoals();
initGoalEditor();
initReminders();
initWindows();
initSheetMove(loadPrefs, savePrefs);
initMarquee();
initAutoGrow();
initTimePicker();
document.addEventListener('notatime', (e) => { if (!e.defaultPrevented) showToast(notATime(e.detail)); }); // the field has its old time again
initSheetGrow();
// A finger that holds an item keeps its element: the panels are drawn when it lets go.
let waiting = false;
subscribe((s) => { if (touchHeld()) waiting = true; else renderPanels(s); renderBar(s); });
onRelease(() => { if (waiting) { waiting = false; renderPanels(state); } });

// Everything that lies on top of the main screen: [is it open?, close it], the top one first.
// One Escape, or one Back, closes one of them.
const LAYERS = [
  [windowOpen, () => leaveWindow()],
  [tourOpen, endTour],
  [moreOpen, closeMore],
  [bellOpen, () => toggleBell(false)],
  [deadlinesOpen, closeDeadlines],
  [foldersOpen, closeFolders],
  [editorOpen, closeEditor], // an editor lies in front of Help
  [eventEditorOpen, closeEventEditor],
  [goalEditorOpen, closeGoalEditor],
  [helpOpen, () => toggleHelp(false)],
  [isMaximised, () => maximise(null)],
];
// Back also closes what handles Escape itself (a menu, the bar), and goes back in Folders and from a phone tab to Day.
// A time that is typed but not yet saved: leaving the field saves it, as a click on × does.
const leaveField = () => { const a = document.activeElement; if (a && a.closest('#editor')) a.blur(); };
const saveFirst = ([open, close]) => [open, () => { leaveField(); close(); }];
const BACK = [
  [menuOpen, () => closeMenu(true)],
  [listOpen, closeList],
  ...LAYERS.map(saveFirst),
  [barOpen, leaveBar],
  [inFolder, leaveFolder],
  [awayFromDay, () => showTab('day', { animate: true })],
];
const typing = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
// Ctrl+Z belongs to a text field while the last thing in it was typing: the browser takes back the letters. In a date, a
// list or a box, and after the app has changed the text, it belongs to the app.
let lastTyped = null; // { el, value }
document.addEventListener('input', (e) => { lastTyped = e.isTrusted ? { el: e.target, value: e.target.value } : null; }, true);
document.addEventListener('focusout', () => { lastTyped = null; }, true);
const isText = (el) => el.tagName === 'TEXTAREA' || el.isContentEditable || (el.tagName === 'INPUT' && /^(text|search|email|number)$/.test(el.type));
const ownUndo = (el) => typing(el) && ((isText(el) && !!lastTyped && lastTyped.el === el && lastTyped.value === el.value)
  || (!!el.dataset.tp && el.value !== el.dataset.prev)); // a time that is not complete yet
const KEY_PANELS = ['day', 'folders', 'calendar']; // reading order on screen
// Rows and cards that open on click also open with Enter / Space (keyboard users).
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-kbclick]')) { e.preventDefault(); e.target.click(); }
});
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === 'Escape') {
    // One Escape closes one layer: the top one. A menu, a time field or the bar has already used it when defaultPrevented.
    if (e.defaultPrevented) return;
    const layer = LAYERS.find(([open]) => open());
    if (layer) layer[1]();
    else if (state.openFolder) set({ openFolder: '' });
    return;
  }
  // The other keys are for the app itself, not for what lies behind a window.
  if (windowOpen()) { if (mod && e.key.toLowerCase() === 'k') e.preventDefault(); return; }
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); focusBar(); return; }
  if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey && !e.altKey && !ownUndo(e.target)) { e.preventDefault(); if (!e.repeat) undoLast(); return; }
  if (mod || e.altKey || typing(e.target) || e.target.getAttribute?.('role') === 'separator') return;
  if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && nextRow(e.target, e.key === 'ArrowUp' ? -1 : 1)) { e.preventDefault(); return; }
  if (e.key === 'ArrowLeft') selectDay(addDays(state.selected, -1));
  else if (e.key === 'ArrowRight') selectDay(addDays(state.selected, 1));
  else if (loadPrefs().letterKeys === 'off') return; // Settings: a key pressed by mistake, or by voice input, does nothing
  else if (e.key === '/' || e.key.toLowerCase() === 'n') { e.preventDefault(); focusBar(); }
  else if (e.key === '?') { e.preventDefault(); toggleHelp(); }
  else if (/^[1-4]$/.test(e.key)) focusPanel(KEY_PANELS[+e.key - 1]);
  else if (e.key.toLowerCase() === 't') selectDay(state.today);
});

// Keep "today" right after midnight. Also redraw each minute so the schedule's “now” line moves.
setInterval(() => set(dayChange(state, todayStr())), 60000);
// Coming back to a tab or computer that was asleep: do not wait for the next minute. Only a new day may redraw here,
// because a redraw at focus would swallow the click that brought the user back.
const wake = () => { if (todayStr() !== state.today) set(dayChange(state, todayStr())); };
document.addEventListener('visibilitychange', wake);
window.addEventListener('focus', wake);

function show() { document.getElementById('app').hidden = false; initBack(BACK); maybeStartTour(); }

if (new URLSearchParams(location.search).has('demo')) {
  const { demoData } = await import('./demo.js?v=1.0.130');
  const { tasks, folders, events, goals, logs, reminders } = demoData();
  setAccount('Demo — example data, nothing is saved', null);
  set({ demo: true, tasks, folders, events, goals, logs, reminders, sync: 'Demo data', times: { d7: { start: '17:00', minutes: 60 }, d14: { start: '10:00', minutes: 30 } } });
  show();
} else {
  const store = await import('./store.js?v=1.0.130').catch(() => { // the first start without a connection: nothing is stored on this device yet
    const again = document.getElementById('gateRetry');
    document.getElementById('gate').hidden = again.hidden = false;
    document.getElementById('gateMsg').textContent = 'No connection. The app could not be loaded completely.';
    again.onclick = () => location.reload();
    return new Promise(() => {});
  });
  const user = await store.ready; // the sign-in screen stays up until then
  setAccount(user.email, () => store.logOut());
  useBackend({ write: store.write, readAll: store.readAll, dropNotes: store.dropNotes });
  set({ user, foldersKnown: false, loaded: false });
  openJournal(bothChanged);
  show();
  store.listen(receiveTasks, receiveFolders, receiveTimes, receiveEvents, receiveSettings, receiveGoals, receiveLogs, receiveReminders, receiveMonthDays, receiveNotes, receiveLost);
}

initLeaving({ editors: [taskTyping, eventTyping, goalTyping], saves, unsaved, saveNow });
// A new version: save what is typed, then reload. The editors save when they close; the add bar keeps its text.
initUpdate({
  beforeReload: () => { [[editorOpen, closeEditor], [eventEditorOpen, closeEventEditor], [goalEditorOpen, closeGoalEditor]].map(saveFirst).forEach(([open, close]) => { if (open()) close(); }); keepBarText(); },
  unsaved,
});
