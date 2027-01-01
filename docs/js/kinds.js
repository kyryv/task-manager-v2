// Every kind of data that an account has, in one table (pure: no screen, no saving). Saving (sync.js, jobs.js), the
// database (store.js), Undo (undo.js, actions.js), export and import (backup.js, actions.js) all work from it.
// A new kind needs an entry here, a name in backup.js and a place in state.js.
// The folders and the settings are not here: each of them is one record of its own.
import { norm, normEvent, normMonthDay } from './model.js?v=1.0.134';
import { normGoal, round2 } from './goals-model.js?v=1.0.134';
import { normReminder } from './reminders-model.js?v=1.0.134';
import { isTime } from './helpers.js?v=1.0.134';
import { linkKey, mainOf, stepOf } from './steps.js?v=1.0.134';

// Items: records with an id and fields. In `state` as a list, in the database as one record each; merge.js saves only the
// fields that changed. col = the collection, word = what reminders (`kind`) and recordsOf() call it.
export const ITEMS = {
  tasks: { col: 'tasks', word: 'task', norm },
  events: { col: 'events', word: 'event', norm: normEvent },
  goals: { col: 'goals', word: 'habit', norm: normGoal }, // habits, and the details of quests
  reminders: { col: 'reminders', word: '', norm: normReminder },
};

// Values: something small that belongs to an item, saved as a whole. In `state` as { id: value }.
//   col, part     the collection, and its name in the backup file and for lists that cannot be read
//   of            the kinds of items that it belongs to; it is deleted for good together with them
//   owner(id)     the item that a value belongs to
//   also(id)      another item that it cannot be without
//   none          what "no value" is
//   same(a, b)    is it the same value?
//   plain(v)      the value as the app uses it, without what only saving needs
//   read(d)       a record of the database → value, or nothing when it says nothing
//   write(v, id)  a value → the fields of its record (`updated` is added when it is sent)
//   fromFile(x)   an entry of a backup file → value, or nothing when it is not valid
//   told          two devices can change it without a connection: then the app says so (merge.js)
//   adds          an amount. What two devices add is added up, so only the difference is sent
const sameId = (id) => id;
const ownerOfLog = (key) => key.slice(0, key.lastIndexOf('_')); // 'goalId_YYYY-MM-DD', see logKey()
const time = (v) => (v ? { start: v.start, minutes: v.minutes } : null);
const minutesOf = (x) => Math.max(15, +x.minutes || 60);
const place = (v) => (v && Number.isFinite(+v.order) ? { order: +v.order } : null);
const words = (v) => (v && typeof v.text === 'string' && v.text.trim() ? { text: v.text.slice(0, 1000) } : null);
export const VALUES = {
  times: { // a task's time of day
    col: 'tasktimes', part: 'times', of: ['task'], owner: sameId, none: null, told: true,
    same: (a, b) => (a && b ? a.start === b.start && a.minutes === b.minutes : !a && !b),
    plain: time, write: time,
    read: (d) => (/^\d\d:\d\d$/.test(d.start || '') ? { start: d.start, minutes: minutesOf(d), updated: +d.updated || 0 } : null),
    fromFile: (x) => (isTime(x.start) ? { start: x.start, minutes: minutesOf(x) } : null),
  },
  logs: { // the amount of a habit or quest on one day
    col: 'goallog', part: 'goallog', of: ['task', 'habit'], owner: ownerOfLog, none: 0, adds: true,
    same: (a, b) => (a || 0) === (b || 0),
    plain: (n) => n || 0,
    write: (n, id) => ({ goal: ownerOfLog(id), date: id.slice(id.lastIndexOf('_') + 1), amount: n }),
    read: (d) => (+d.amount ? round2(+d.amount) : 0),
    fromFile: (x) => Math.max(0, round2(+x.amount)) || 0,
  },
  monthDays: { // the day of the month that a monthly task is meant for (model.js, normMonthDay)
    col: 'taskdays', part: 'monthDays', of: ['task'], owner: sameId, none: null,
    same: (a, b) => (a && b ? a.day === b.day && a.at === b.at : !a && !b),
    plain: normMonthDay, read: normMonthDay, fromFile: normMonthDay,
    write: (v) => ({ day: v.day, at: v.at }),
  },
  links: { // a further main task of a step (steps.js)
    col: 'steplinks', part: 'stepLinks', of: ['task'], owner: stepOf, also: mainOf, none: null,
    same: (a, b) => (a && b ? a.order === b.order : !a && !b),
    plain: place, read: place, fromFile: place,
    write: (v, id) => ({ step: stepOf(id), task: mainOf(id), order: v.order }),
  },
  details: { // more about a task, one record for each: 'taskId~place' and 'taskId~link'
    col: 'taskdetails', part: 'taskDetails', of: ['task'], owner: stepOf, none: null, told: true,
    same: (a, b) => (a ? a.text : '') === (b ? b.text : ''),
    plain: words, write: (v, id) => ({ task: stepOf(id), what: mainOf(id), text: v.text }),
    read: (d) => words(d) && { ...words(d), updated: +d.updated || 0 },
    fromFile: words,
  },
};
// The app reads `links` and `details` since 1.0.135 and writes them one release later, so that no old window that is still
// open meets data it does not know. The demo saves nothing and can have them at once (lookup.js, canWriteNew).
export const WRITE_NEW = false;
export const DETAILS = { place: 300, link: 1000 }; // and how long they can be
export const detailKey = (id, what) => linkKey(id, what);
export const LISTS = Object.keys(ITEMS), MAPS = Object.keys(VALUES);
// { kind: make(kind) } for the lists, the maps, or both
export const forEachOf = (kinds, make) => Object.fromEntries(kinds.map((kind) => [kind, make(kind)]));

// A map with one value changed; nothing (null, 0) takes the entry out.
export function withValue(map, id, value) {
  if (value) return { ...map, [id]: value };
  const { [id]: _, ...rest } = map;
  return rest;
}

// What else is stored for these items and goes with them: the ids of their values, reminders and quest details.
// word: 'task' | 'event' | 'habit'. A quest is a task with a goal document of the same id; steps are items of their own.
export function recordsOf(word, ids, st) {
  const own = new Set(ids);
  return {
    ...forEachOf(MAPS, (kind) => (VALUES[kind].of.includes(word) ? Object.keys(st[kind] || {}).filter((id) => own.has(VALUES[kind].owner(id)) || (VALUES[kind].also && own.has(VALUES[kind].also(id)))) : [])),
    reminders: st.reminders.filter((r) => r.kind === word && own.has(r.target)).map((r) => r.id),
    goals: word === 'task' ? st.goals.filter((g) => g.type === 'quest' && own.has(g.id)).map((g) => g.id) : [],
  };
}
