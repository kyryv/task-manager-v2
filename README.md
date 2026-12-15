# Task Manager v.2

A one-screen dashboard for tasks, deadlines, events, quests and habits: **Day · Calendar · Folders** (with Quests and Habits),
dark theme. It runs on the **same Firebase project and data as v1**
([kyryv/task-manager](https://github.com/kyryv/task-manager)), so both versions can be used side by side.

- **Web address:** https://kyryv.github.io/task-manager-v2/
- **Design and plan:** Figma file “Task Manager”, page **v2 · Plan & UX** (mockups A–L, boards 01–11)
- **Status:** **version 1.0** — all 7 phases done: Day and Calendar, events, folders, goals (quests and habits), reminders, install and offline. **v2 writes** (same data as v1).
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

## Install and offline

- **Install:** in Chrome or Edge, the install icon in the address bar (or menu → “Install app”); on a phone, “Add to Home screen”. It opens in its own window with its own icon.
- **Offline:** after one visit the app opens without a connection. Your data comes from Firestore’s offline copy; changes made offline are saved on the device and sent when you are back online (the Folders panel shows “Offline · saved here”; “All saved” means everything is in your account).
- **Updates:** a new version takes over on the next reload; an open window says “A new version of v2 is ready · Reload”.
- **v1 and v2 on one site:** both live on kyryv.github.io and share its cache storage. When v1 updates, its service worker deletes every cache that is not its own — including v2’s. v2 refills its cache on the next online visit, so this only matters if v1 updates and you then open v2 offline before opening it online once.

## Checking v2 next to v1

Automated: `tests/v1compat.test.mjs` (tasks keep exactly v1’s 18 fields and values, folders keep v1’s fields, repeating tasks complete the v1 way, backups use v1’s format). By hand, signed in to both in two tabs:

1. Add a task in v2 → it appears in v1 within seconds (and the other way round).
2. Complete a repeating task in v2 → v1 shows the done copy and the next date.
3. Change a deadline in v1 → v2’s reminder for it moves (Upcoming in the bell).
4. Create a count quest in v2 → v1 shows it as a count goal with + / −; +1 in v1 shows in v2.
5. Create a sub-folder in v2, then edit that folder’s name in v1 → the sub-folder and icon survive.
6. Export in v2, import into v1 (or the other way) → nothing is duplicated.

## Files

```
docs/
  index.html          sign-in screen + app shell
  sw.js               offline cache (service worker), manifest.webmanifest, icon.svg, icons/ (app icons; tools/icons.mjs draws them)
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
7. Polish ✓: install + offline, accessibility pass (names, contrast ≥ 4.5:1, keyboard), TASK-OS theme check, v1 compatibility tests (hand check: above)
