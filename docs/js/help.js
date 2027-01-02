// Help (?) — the only legend in the app — and the first-run tour. Rules are explained here once,
// instead of helper sentences inside the panels.
import { canWriteNew } from './lookup.js?v=1.0.135';
import { icon } from './icons.js?v=1.0.135';
import { loadPrefs, savePrefs, subscribe } from './state.js?v=1.0.135';
import { showTab } from './layout.js?v=1.0.135';
import { exportBackup } from './sync.js?v=1.0.135';

const VERSION = new URL(import.meta.url).searchParams.get('v') || ''; // every import carries it, so it is always right
const pop = document.getElementById('helpPop');
const btn = document.getElementById('helpBtn');

const ICONS = [['task', 'Task', ''], ['deadline', 'Deadline', ''], ['overdue', 'Overdue', 'overdue'], ['done', 'Done', 'ok'],
  ['repeat', 'Repeating task', ''], ['habit', 'Habit', ''], ['quest', 'Part of a quest', ''], ['reminder', 'Reminder set', ''],
  ['time', 'Has a time', ''], ['online', 'Online event', ''], ['offline', 'Offline event', ''], ['birthday', 'Birthday', '']];

const PHONE_DRAG = `<h3>DRAG AND DROP</h3><p>Hold a task until it lifts, then drag it: onto a folder to move it, onto Done to complete it, onto Trash to delete it. In Folders, Quests, Habits, Done and Trash appear at the bottom while you drag. Drop it on Quests to make it a quest, on Habits to make it a habit, on another task or a quest to make it one of its steps, or between steps to put it in that place. In Day, drag it onto the schedule to give it a time. Drop it on “Tomorrow” at the bottom to move it to the next day, or on “No date” to take its day away. In Calendar, hold the icon of an event and drag it to another day. In a folder, quests come first, then tasks with a date (earliest first), then the rest; after you drag a task to another place, the folder keeps your order (“Sort” returns to dates).</p>`;
function renderHelp() {
  const ph = onPhone(), or = (pc, phone) => (ph ? phone : pc); // a phone has no borders, no Shift and no shortcuts
  pop.innerHTML = `<div class="hhead"><h2 id="helpTitle">Help</h2><span class="grow"></span>
      <button type="button" class="btn" data-tour>Replay the tour</button>
      <button type="button" class="btn icon" data-close aria-label="Close help">${icon('close', 16)}</button></div>
    <h3>ICONS</h3><div class="icons">${ICONS.map(([k, l, c]) => `<div><span class="${c}">${icon(k, 16)}</span>${l}</div>`).join('')}</div>
    <p class="muted" style="margin-top:8px">Each folder has its own icon in its own colour.</p>
    <h3>COLOURS</h3><div class="cols">
      <div><span class="sw" style="background:var(--overdue)"></span>Red — overdue, missed</div>
      <div><span class="sw" style="background:var(--soon)"></span>Yellow — due today or tomorrow, behind, slipping</div>
      <div><span class="sw" style="background:var(--ok)"></span>Green — done, on track</div>
      <div><span class="sw" style="background:var(--accent-text)"></span>Blue — buttons, today, now, unread</div></div>
    <h3>DATES</h3><p>today · tomorrow · Thu (this week) · 17 Dec</p>
    <h3>LAYOUT</h3><p>${or('Drag the borders between panels (or the dot where they meet). Double-click a border to reset it. Double-click a panel title to maximise it; Esc returns.', 'The tabs at the bottom switch between Day, Calendar and Folders. In Folders, “⋯” opens Quests, Habits, Done, Trash and Settings. In Calendar, swipe left or right to change the month. The Back button of the phone closes what is open, then returns to Day.')}</p>
    <h3>ADDING</h3><p>${or('Type in the bar', 'Tap + and type one line')}: “Essay due fri #uni”, “Gym tomorrow 17:00”. Days can also be “in two weeks” or “end of month”, and times “6pm”, “at 5” (17:00), “at noon”, “mon 10-11” or “14:00 for 2 hours”. “Monday morning” means 9:00, “afternoon” 14:00, “evening” 19:00 and “night” 20:00. An end before the start is on the next day: “Party 22:00-02:00”. Repeats: “every mon wed fri”, “weekdays”, “every other tue”, “1st of every month”. A time range, a link, “online” or “offline” with a time, or a name with “bday” and a date makes an event (“Team call 10:00 online”, “Anna bday 5 may”); ${or('press ↓ to add it as a task instead', 'tap the line below it to add it as a task instead')}. If a name loses a word, such as “Watch Friday Night Lights”, the list also offers the full text. Paste several lines to add one item for each line.</p>
    <h3>EDITING</h3><p>An editor saves while you type. In a time field, “5” means 17:00; type “05” for the morning. <b>Close</b> keeps your changes.${or(' Enter leaves a field, and Enter again closes the editor.', '')} The <b>×</b> at the top closes without them; Undo brings them back. ${or('Drag', 'Swipe')} a message to the left or right to put it away.</p>
    <h3>SEARCH</h3><p>Type words from a title, the notes or the place, in any order. Enter adds a new item; if the text is the full name of something that exists, Enter opens it. “Trash”, “Done” and “Settings” open those windows.</p>
    <h3>STEPS</h3><p>Open a task and type under Steps: Enter adds a new step, or choose a task that you already have from the list below the field. “Step of…” at the top does the same from the other side.${canWriteNew() ? ' A step can belong to several tasks (two circles). It is done once for all of them, and it is in the folder of the first one.' : ''} In Folders, the round button of a task or quest with open steps hides or shows them; to complete it, open it or drag it onto Done. A yellow triangle means that a step is planned or due after the day of its main task.</p>
    <h3>QUESTS AND HABITS</h3><p>Both live in Folders${or(' (right column)', ', behind “⋯”')}. <b>Quests</b> are achieved once; then the app asks whether to place them on the Trophy shelf or in Done. Progress is steps done or a number (+1). A word shows the pace: on track (green), behind (yellow) or overdue (red). Keep at most 3 in Focus. <b>Habits</b> are kept up: an amount per day or per week. The chart shows last week and this week, Monday to Sunday; the dashed line is the target. Missing one day in a week still counts as a good week. Paused days do not count. If you change the amount, the days before keep the old one. On Sundays a 2-minute check-in helps you pick the next steps.</p>
    <h3>EVENTS</h3><p>Add one with <b>+ Event</b> in the Calendar, by ${or('clicking', 'tapping')} an empty time in the Day schedule${or(' (press and slide down or up to set the start and the end)', '')}, or by typing in the bar (“Team call 10:00-11:00 online”, or pick “New event…”). Online events can hold a link, offline ones a place; the map button beside it opens the place in Google Maps; birthdays repeat every year and have no folder. If something must be done before the event, add it under Requirements: “Register 3 weeks before”, “Buy a gift due fri”. A requirement is a task: it shows in Day and Calendar and can have a reminder. Until all are done, the event has a lock and a dashed yellow border; the border is red when one is late. “3 weeks before” moves with the event. For a repeating event, the requirements come back for each date. If you know the day but not the time or the place, press “Time not known yet” or “Place not known yet”: the event gets a task such as “Schedule “Dinner””, which is done by itself when you fill in the time. When you change, move or delete a repeating event, the app asks which dates: only this one, this and later ones, or all.</p>
    <h3>REMINDERS</h3><p>Set a reminder in any editor: before a task, deadline or event, on a date and time, or daily for a habit (skipped once it is done). Deadlines get one by default (Settings). The bell lists Unread, Upcoming and Read; read on one device is read on all. Reminders go off while the app is open in a tab — anything that went off while it was closed shows as missed.</p>
    ${ph ? PHONE_DRAG : `<h3>DRAG AND DROP</h3><p>Drag a task onto the schedule to give it a time, or onto a calendar day to plan it (hold Shift: deadline). Drop it on “No date”, at the top of Day, to take its day away. Drag an event in the calendar to another day. Drag it onto a folder (on the Folders desktop, in a folder window, or a folder chip in the bar) to move it, onto Done to complete it, onto Trash to delete it. Drop it on Quests to make it a quest (on Habits: a habit), on another task or a quest to make it one of its steps, or between steps to put it in that place — steps can be reordered the same way. In a folder, quests come first, then tasks with a date (earliest first), then the rest. Drag any task to another place: from then on that folder keeps your order (“Sort by date” in its header switches back). Drag a folder onto another folder to put it inside (3 levels at most), onto the empty space below the folder icons to bring it back to the top. On phones, hold a moment before dragging, or use the editor.</p>`}
    ${ph ? '' : `<h3>KEYS</h3><p>Ctrl+K, / or N add or search · 1–3 panels · T today · ← → day · ↑ ↓ next item · arrow keys in the calendar · Ctrl+Z undo (the last 20 changes, until you close or reload the page) · ? help · Esc close. Settings can turn off the single-letter keys.</p>`}
    <h3>ACCOUNT</h3><div class="cols"><div><span class="grow">${account.email || ''}</span>
      <button type="button" class="btn" data-export>Export (.json)</button>${account.signOut ? `<button type="button" class="btn" data-signout>${icon('signout', 16)}Sign out</button>` : ''}</div></div>
    <p class="muted" style="margin-top:14px">Task Manager v.2 · version ${VERSION} · same data as version 1 · works offline; install it from the browser menu (“Install app”)</p>`;
}
export const account = { email: '', signOut: null };
export function setAccount(email, signOut) { account.email = email; account.signOut = signOut; }
export const helpOpen = () => !pop.hidden;
export function toggleHelp(force) {
  const open = force ?? pop.hidden;
  if (!open && pop.contains(document.activeElement)) btn.focus(); // Escape, Back or ×: the focus goes back to where Help was opened
  if (open) renderHelp();
  pop.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
  if (open) pop.querySelector('[data-close]').focus();
}
pop.addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) toggleHelp(false);
  else if (e.target.closest('[data-tour]')) { toggleHelp(false); startTour(); }
  else if (e.target.closest('[data-signout]') && account.signOut) account.signOut();
  else if (e.target.closest('[data-export]')) exportBackup();
});
btn.addEventListener('click', () => toggleHelp());
document.addEventListener('click', (e) => { if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) toggleHelp(false); });

/* ---------- first-run tour ---------- */
const tour = document.getElementById('tour');
const STEPS = [
  ['#cmdBox', 'day', 'One bar for everything', 'Type to add a task, deadline or event (“Essay due fri #uni”, “Call 15:00-15:30 online”), start a quest or a habit, or search. Ctrl+K opens it from anywhere.'],
  ['#p-day', 'day', 'Your day', 'Shows the day you pick in the calendar. ‹ › move a day, Today jumps back. The counter on the right shows late deadlines, today’s, and those in the next 7 days.'],
  ['#p-calendar', 'calendar', 'Calendar', 'Click a day to open it in Day. Icons show tasks, deadlines and overdue items; past days are darker.'],
  ['#p-folders', 'folders', 'Folders', 'Open a folder to see its tasks and sub-folders. Drag tasks onto a folder, onto Done or onto Trash. Settings live here too.'],
  ['#p-folders :is(.dsys, .psys)', 'folders', 'Quests and habits', 'Quests (achieve once) and Habits (keep doing) live here with Settings, Done and Trash. Drag a task onto Quests to make it a quest.'],
  ['#bellBtn', 'day', 'Reminders', 'The bell lists unread, upcoming and read reminders. Set one in any editor; deadlines get one by default.'],
  ['#helpBtn', 'day', 'Help is always here', 'Every icon, colour and shortcut is explained under Help. Drag the borders between panels to resize them.'],
];
// Phones: the same seven steps, for fingers and for what a phone shows. (The same number, so a step survives a resize.)
const PHONE_STEPS = [
  ['#cmdOpen', 'day', 'One bar for everything', 'Tap + and type one line to add a task, deadline or event (“Essay due fri #uni”, “Call 15:00-15:30 online”), or to search.'],
  ['#p-day', 'day', 'Your day', 'Tap a circle to complete a task, or its name to open it. ‹ › move a day, Today jumps back.'],
  ['#p-calendar', 'calendar', 'Calendar', 'Tap a day to open it in Day. Icons show tasks, deadlines and overdue items; past days are darker.'],
  ['#p-folders :is(.places, .dleft)', 'folders', 'Folders', 'Tap a folder to see its tasks. Hold a task until it lifts, then drag it onto a folder, Done or Trash.'],
  ['#p-folders :is(.pmore, .psys, .dsys)', 'folders', 'Quests, habits and more', 'Here you find Quests (achieve once), Habits (keep doing) and Settings. Done and Trash keep finished and deleted items, so you can bring them back.'],
  ['#bellBtn', 'day', 'Reminders', 'The bell lists unread, upcoming and read reminders. Set one in any editor; deadlines get one by default.'],
  ['#helpBtn', 'day', 'Help is always here', 'Every icon and colour is explained here. The tour is here too.'],
];
let step = -1, lit = null;
const onPhone = () => getComputedStyle(document.getElementById('tabs')).display !== 'none';
function light(sel) {
  const all = [...document.querySelectorAll(sel)], target = all.find((x) => x.getClientRects().length) || all[0]; // the one this width shows
  lit?.classList.remove('tour-hl');
  lit = target; target.classList.add('tour-hl');
  return target;
}
// A panel that is drawn again loses the frame around its part. (A microtask: after all panels, before the screen shows it.)
subscribe(() => { if (step >= 0) queueMicrotask(() => { if (step >= 0 && !lit.isConnected) light((onPhone() ? PHONE_STEPS : STEPS)[step][0]); }); });
function place() {
  const phone = onPhone();
  const [sel, tab, title, text] = (phone ? PHONE_STEPS : STEPS)[step];
  if (phone) showTab(tab);
  const target = light(sel);
  tour.innerHTML = `<h3 id="tourTitle">${title}</h3><p>${text}</p><div class="tnav"><span class="grow">${step + 1} of ${STEPS.length}</span>
    <button type="button" class="btn" data-skip>Skip</button>${step ? '<button type="button" class="btn" data-back>Back</button>' : ''}
    <button type="button" class="btn primary" data-next>${step === STEPS.length - 1 ? 'Done' : 'Next'}</button></div>`;
  tour.hidden = false;
  const r = target.getBoundingClientRect(), w = tour.offsetWidth, h = tour.offsetHeight;
  let top = r.bottom + 10 + h < innerHeight ? r.bottom + 10 : Math.max(10, r.top - h - 10);
  if (r.height > innerHeight * 0.4) top = Math.min(innerHeight - h - 10, r.top + 40);
  const left = Math.min(innerWidth - w - 10, Math.max(10, r.left + (r.width > w * 1.5 ? 20 : 0)));
  tour.style.top = top + 'px'; tour.style.left = left + 'px';
  tour.querySelector('[data-next]').focus();
}
export function startTour() { step = 0; place(); }
export function endTour() { tour.hidden = true; lit?.classList.remove('tour-hl'); lit = null; step = -1; savePrefs({ tourDone: true }); }
export const tourOpen = () => step >= 0;
tour.addEventListener('click', (e) => {
  if (e.target.closest('[data-skip]')) endTour();
  else if (e.target.closest('[data-back]')) { step--; place(); }
  else if (e.target.closest('[data-next]')) { if (step === STEPS.length - 1) endTour(); else { step++; place(); } }
});
addEventListener('resize', () => { if (step >= 0) place(); });
export function maybeStartTour() { if (!loadPrefs().tourDone) setTimeout(startTour, 400); }
