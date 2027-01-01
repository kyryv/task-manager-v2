# Task Manager v.2

A one-screen dashboard for tasks, deadlines, events, quests and habits. It runs on PCs and phones, can be installed as an app, and works offline.

- **Open the app:** https://kyryv.github.io/task-manager-v2/ (needs access, see below)
- **Try the demo:** https://kyryv.github.io/task-manager-v2/?demo (example data, no sign-in, nothing is saved)

## What it does

- **Add with one line:** `Essay due fri #uni`, `Gym tomorrow 17:00`, `Team call 10:00-11:00 online`. You see the result before you press Enter. The same bar also searches.
- **Day:** late items, deadlines, tasks and habits of a day, next to a schedule with times.
- **Calendar:** a month with tasks, deadlines, events and Czech public holidays.
- **Folders:** your folders in up to 3 levels, and Inbox, Quests, Habits, Done, Trash and Settings.
- **Steps:** a task can have steps, and steps of steps, shown as a tree.
- **Quests:** goals that you finish once, with steps or a number (12 / 20 clients). Up to 3 in Focus, and a Trophy shelf.
- **Habits:** an amount per day or per week, with a chart.
- **Events:** online, offline and birthdays.
- **Repeating tasks, reminders, drag and drop, and Undo** (8 seconds, or `Ctrl+Z`).

Reminders work only while the app is open. Missed ones show when you come back.

**Keys:** `Ctrl+K`, `/` or `N` add or search · `1`–`3` go to a panel · `T` today · `←` `→` change the day · `?` help · `Esc` close

## Get access

Sign in with Google. The owner must first add your email address:

1. Open the [Firebase console](https://console.firebase.google.com/) → project `task-manager-vkyry` → Firestore Database.
2. Open the collection `allowed` and select **Add document**.
3. Document ID: the email address in lowercase. Add any field, for example `name`. Save.

To remove a person, delete their document. Each person sees only their own data. The owner can technically see stored data in the console.

## Install and offline

- **PC (Chrome, Edge):** the install icon in the address bar.
- **Android (Chrome):** menu → Install app.
- **iPhone (Safari):** Share → Add to Home Screen.

After the first visit the app opens without a connection. Changes are kept on the device and sent when you are online again. When a new version is out, reload the page.

## Backup

Settings → **Export (.json)** saves all your data in one file. **Import (.json)** adds what is missing and never overwrites anything. Backups made before version 1.0.77 do not contain times of day.

## Version 1

[Version 1](https://github.com/kyryv/task-manager) uses the same account and database, so both can be used side by side. Tasks and folders show in both. Events, habits, times of day, reminders and quest details show only here.

## For developers

Plain HTML, CSS and JavaScript modules, without a build step or npm packages. Firebase Authentication and Firestore (SDK 10.14.1). GitHub Pages serves `docs/`.

```
npm test                 # Node 20 or newer
node tools/serve.mjs     # http://localhost:5173/?demo
```

Google sign-in does not work on localhost, so use the demo.

| Path | Content |
|---|---|
| `docs/js/` | The app. Rules without page code: `model.js`, `goals-model.js`, `reminders-model.js`, `parse.js`, `merge.js` (two devices) |
| `docs/css/` | `tokens.css` (colors, sizes) and `app.css` |
| `docs/sw.js` | Fast and offline start. Its `VERSION` must equal every `?v=` in `docs/`, and every script and style needs one |
| `firestore.rules` | Access rules. Publish changes in the Firebase console |
| `tests/` | Automatic tests |

**Do not change the 18 fields of a task:** version 1 uses the same documents. New data belongs in its own collection, as `tasktimes` does.
