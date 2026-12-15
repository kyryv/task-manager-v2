# Task Manager v.2

A one-screen dashboard for tasks, deadlines, events, quests and habits: **Day · Folders · Calendar · Goals**,
dark theme. It runs on the **same Firebase project and data as v1**
([kyryv/task-manager](https://github.com/kyryv/task-manager)), so both versions can be used side by side.

- **Web address:** https://kyryv.github.io/task-manager-v2/
- **Design and plan:** Figma file “Task Manager”, page **v2 · Plan & UX** (mockups A–L, boards 01–11)
- **Status:** Phase 6: Reminders on tasks, deadlines, quests, events and habits — bell with Unread · Upcoming · Read (synced), snooze, alerts while open (and system notifications if allowed), missed ones on return, default deadline reminder. Goals (Phase 5), Folders, Events, Day/Calendar before. **v2 writes** (same data as v1).
- **Try it without signing in:** https://kyryv.github.io/task-manager-v2/?demo (example data from the plan, nothing saved)

## How it fits with v1

| | |
|---|---|
| Firebase project | `task-manager-vkyry`, Google sign-in, the same `allowed` list and Firestore rules |
| Tasks | `users/{uid}/tasks/{id}`: exactly v1’s 18 fields, always written whole (`docs/js/model.js` → `norm`) |
| Folders | `users/{uid}/meta/categories`; v2 adds `parent` (sub-folders) and `icon`, which v1 keeps when it saves |
| New, v2 only | `tasktimes` (a task’s time of day), `events` { title, type online/offline/birthday, date, start, end, place, link, cat, repeat }, `meta/v2prefs` { theme, folderDisplay, checkin }, `goals` { type quest (details of a v1 main task / count goal) or habit }, `goallog` { goal, date, amount }; `reminders` { kind, target, before / at / time, off, readUntil, snoozeUntil }. v1 ignores them. |
| SDK | Firebase JS 10.14.1, like v1: both apps share one offline cache on kyryv.github.io |
| Hosting | GitHub Pages from `docs/`. `kyryv.github.io` is already an authorised domain and allowed by the API key, so no Google Cloud change is needed. |

Before v2 changes anything on an account for the first time, it offers to download a backup in v1’s export format (v1 can import it). Help → Export (.json) makes one any time.

## Files

```
docs/
  index.html          sign-in screen + app shell
  firebase-config.js  public Firebase web config (same as v1)
  css/tokens.css      colours, type, the optional TASK-OS theme
  css/app.css
  js/model.js         task format, repeat rules, dates, statuses and counts (pure, tested)
  js/store.js         sign-in, allowed-list check, Firestore listeners and writes
  js/icons.js         the icon set (types, statuses, 26 folder icons)
  js/app.js           start-up, keyboard shortcuts, demo mode (?demo)
  js/state.js         the one in-memory store every panel reads
  js/layout.js        2×2 grid, splitters, maximise, phone tabs
  js/panels.js        Day, Calendar, Folders, Goals
  js/cmdbar.js        command bar: add (with preview), search, go to
  js/parse.js         quick add, same rules as v1 + times ("15:00–16:00")
  js/day.js           Day list and schedule
  js/editor.js        task editor (side sheet) with steps
  js/eventeditor.js   event editor (online link, offline place, birthdays)
  js/folders.js       Folders panel: windows, new/edit folder, Done, Trash, Settings, import
  js/goals-model.js   quest pace, habit days, streaks, consistency (pure, tested)
  js/goals.js         Goals panel, habits in Day, weekly check-in
  js/goaleditor.js    guided new quest / habit, quest and habit editors
  js/reminders-model.js  when a reminder fires, read / snooze state (pure, tested)
  js/reminders.js     bell, alerts, missed reminders, the reminder field in editors
  js/ui.js            styled question dialog (instead of the browser's confirm)
  js/actions.js       add, complete (v1 repeat rules), dates, times, delete — all with Undo
  js/sync.js          batched saving, "your unsaved edits win", backup prompt, export
  js/dnd.js           drag to the schedule or a calendar day
  js/help.js          Help (?) and the first-run tour
  js/toast.js         Undo message (5 s, Ctrl+Z)
  js/demo.js          example data for ?demo
tests/*.test.mjs      run: npm test   (Node 20+)
tools/serve.mjs       local server: node tools/serve.mjs → http://localhost:5173/?demo
firestore.rules       same rules as v1 (paste into the Firebase console if they ever change)
```

## Local testing

The API key only accepts requests from `kyryv.github.io` and `task-manager-vkyry.firebaseapp.com`.
To test from `localhost`, add `http://localhost:*/*` to the key’s website list in Google Cloud → Credentials.
Without it, test on the GitHub Pages address.

## Roadmap

0. Setup: repo, Pages, sign-in, shared data store ✓
1. Shell: command bar (Ctrl+K), Help (?), first-run tour, 2×2 grid with splitters, Undo toast, mobile tabs ✓
2. Day + Calendar: statuses, collapsed done, schedule with timed tasks, drag to timeline / calendar, task editor ✓
3. Events: online / offline / birthday, repeat rules, schedule + calendar chips, event editor ✓
4. Folders: sub-folders, folder icons, windows, Settings / Done / Trash ✓
5. Goals: quests and habits (amount + unit, charts) ✓
6. Reminders: unread / upcoming / read ✓
7. Polish ← **next**: TASK-OS theme, accessibility check, offline / install, test side by side with v1
