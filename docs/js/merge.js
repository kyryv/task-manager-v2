// Two devices, one account: what is sent, and how changes from both sides come together (pure: no screen, no saving).
// An item is not saved as a whole but as a patch: only the fields that differ from the version the database has. So a new
// note from the phone and a new date from the PC both stay.
//   patch = { set: { field: value }, gone: [fields to remove], inc: { field: difference }, add: { field: [values] }, drop: { field: [values] } }
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const empty = (v) => v === undefined || (Array.isArray(v) && !v.length);

// Fields that only make sense together are sent together. Amounts are sent as a difference, so +5 on the phone and
// +10 on the PC give 15. Lists of dates are sent as the dates that came or went.
const RULES = {
  tasks: { groups: [['date', 'due'], ['status', 'closedAt']], inc: ['count'], list: [] },
  events: { groups: [['start', 'end', 'endNext']], inc: [], list: ['skip'] },
  goals: { groups: [], inc: [], list: [] },
  reminders: { groups: [['before', 'at', 'time', 'off']], inc: [], list: [] },
};

// The same item with the same content?
export function sameItem(a, b) {
  if (a === b) return true;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => k in b && same(a[k], b[k]));
}
// What changed from `was` to `now`, or null. `updated` alone is not a change.
export function diff(kind, was, now) {
  const { groups, inc, list } = RULES[kind];
  const keys = new Set([...Object.keys(was), ...Object.keys(now)].filter((k) => k !== 'id' && k !== 'updated' && !same(was[k], now[k]) && !(empty(was[k]) && empty(now[k]))));
  if (!keys.size) return null;
  groups.forEach((g) => { if (g.some((k) => keys.has(k))) g.forEach((k) => { if (k in was || k in now) keys.add(k); }); });
  const p = { set: { updated: now.updated }, gone: [], inc: {}, add: {}, drop: {} };
  keys.forEach((k) => {
    if (inc.includes(k)) p.inc[k] = now[k] - was[k];
    else if (list.includes(k) && now.repeat) {
      const a = was[k] || [], b = now[k] || [];
      const came = b.filter((x) => !a.includes(x)), went = a.filter((x) => !b.includes(x));
      if (came.length) p.add[k] = came;
      if (went.length) p.drop[k] = went;
    } else if (now[k] === undefined) p.gone.push(k);
    else p.set[k] = now[k];
  });
  return p;
}
export function patched(item, p) {
  const out = { ...item, ...p.set };
  p.gone.forEach((k) => { delete out[k]; });
  Object.entries(p.inc).forEach(([k, n]) => { out[k] = Math.max(0, (item[k] || 0) + n); });
  Object.entries(p.drop).forEach(([k, l]) => { out[k] = (out[k] || []).filter((x) => !l.includes(x)); });
  Object.entries(p.add).forEach(([k, l]) => { out[k] = [...new Set([...(out[k] || []), ...l])].sort(); });
  return out;
}
export const fieldsOf = (p) => [...Object.keys(p.set).filter((k) => k !== 'updated'), ...p.gone, ...Object.keys(p.inc), ...Object.keys(p.add), ...Object.keys(p.drop)];
// The database has a newer version while a change made here is not sent yet: the change goes on top of it.
export function rebase(kind, was, mine, theirs) {
  const p = diff(kind, was, mine);
  return p ? patched(theirs, p) : theirs;
}
// Does this patch set or remove the field, whatever it was before? Then an earlier value of it does not count any more.
const decides = (p, k) => k in p.set || p.gone.includes(k);
// The fields of `p` that no patch of `later` decides.
export const openFields = (p, later = []) => fieldsOf(p).filter((k) => !later.some((l) => decides(l, k)));
// The database refused patch `p` of an item. `prior` = the version before it, `later` = the patches of the same item that
// were sent after it: what they say is newer and stays. `base` = what the app believes the database has, `cur` = the item
// on the screen. The library takes a refused change out of its memory before or after it says so: if `base` has the
// patch still, it is taken out there; if not, the screen has lost it too, and gets it back. → { base, cur }
export function takenBack(base, cur, prior, p, later = []) {
  const b = { ...base }, c = { ...cur }, put = (to, k, v) => { if (v === undefined) delete to[k]; else to[k] = v; };
  const without = later.reduce(patched, prior), full = later.reduce(patched, patched(prior, p));
  openFields(p, later).forEach((k) => {
    if (p.add[k] || p.drop[k]) { // a list of dates: each date for itself
      const old = (x) => !later.some((l) => [...(l.add[k] || []), ...(l.drop[k] || [])].includes(x));
      const came = (p.add[k] || []).filter(old), went = (p.drop[k] || []).filter(old), has = base[k] || [];
      const list = (all, more, less) => [...new Set([...(all || []), ...more])].filter((x) => !less.includes(x)).sort();
      if (came.every((x) => has.includes(x)) && !went.some((x) => has.includes(x))) b[k] = list(has, went, came); else c[k] = list(cur[k], came, went);
    } else if (same(base[k], full[k])) put(b, k, without[k]);
    else if (k in p.inc) c[k] = Math.max(0, (cur[k] || 0) + p.inc[k]);
    else if (same(cur[k], base[k])) put(c, k, full[k]); // a field that was changed here since then stays
  });
  return { base: b, cur: c };
}

/* ---------- records in another form ---------- */
// Fields that the app reads in another way than they are written (an old format, a missing field, an impossible amount).
// The next patch of such a record writes them too, or the rest of it would be read differently afterwards.
// Dates in another order are no other form: the database keeps them in the order in which they were added.
const DATES = new Set(Object.values(RULES).flatMap((r) => r.list));
const sameDates = (k, a, b) => DATES.has(k) && Array.isArray(a) && Array.isArray(b) && same([...a].sort(), b);
export const oddKeys = (raw, n) => [...new Set([...Object.keys(raw), ...Object.keys(n)])].filter((k) => k !== 'id' && !same(raw[k], n[k]) && !sameDates(k, raw[k], n[k]) && !(n[k] === undefined && empty(raw[k])));
// Perhaps only a patch, without its item: the item was deleted for good on one device while another one, offline, changed it.
export const isPart = (raw) => raw.created === undefined;
// Can it be shown, if no item is known for it?
const NEEDS = { tasks: 'title', events: 'title', goals: 'type', reminders: 'target' };
export const canShow = (kind, raw) => raw[NEEDS[kind]] !== undefined;

/* ---------- folders: one record with a list ---------- */
export function mergeFolders(was, mine, theirs) {
  const w = new Map(was.map((f) => [f.id, f])), m = new Map(mine.map((f) => [f.id, f])), t = new Map(theirs.map((f) => [f.id, f]));
  const out = theirs.filter((f) => !(w.has(f.id) && !m.has(f.id))).map((f) => {
    const a = w.get(f.id), b = m.get(f.id);
    if (!b) return f;
    const x = { ...f };
    Object.keys(b).forEach((k) => { if (!a || !same(a[k], b[k])) x[k] = b[k]; });
    return x;
  });
  mine.forEach((f) => { if (!w.has(f.id) && !t.has(f.id)) out.push(f); });
  const ids = (l, other) => l.filter((f) => other.has(f.id)).map((f) => f.id);
  if (same(ids(was, m), ids(mine, w)) && !mine.some((f) => !w.has(f.id))) return out;
  const at = new Map(mine.map((f, i) => [f.id, i])); // sorted here: the order of here, folders of the other device at the end
  return out.map((f, i) => [at.has(f.id) ? at.get(f.id) : mine.length + i, f]).sort((a, b) => a[0] - b[0]).map(([, f]) => f);
}
// Only new folders, and each one last among its neighbours: they can be added without sending the list. → the new ones, or null
export function addedFolders(was, now) {
  const w = new Set(was.map((f) => f.id)), fresh = now.filter((f) => !w.has(f.id));
  if (!fresh.length || !same(was, now.filter((f) => w.has(f.id)))) return null;
  const last = (f) => !now.slice(now.indexOf(f) + 1).some((x) => w.has(x.id) && (x.parent || '') === (f.parent || ''));
  return fresh.every(last) ? fresh : null;
}

/* ---------- both devices changed the same field ---------- */
// Each device keeps a journal of its own changes: { 'tasks/id': { title: [value, time] } }. A device that saves without a
// connection adds a note for the others: { k: kind, id, at: time of the change, seen: the version it knew, f: { field: mark of the
// new value }, was: { field: mark of the value it knew } }. The note holds no text. With both, a device can tell that its change was not known to the other one.
const QUIET = ['order', 'q', 'subs', 'count', 'skip', 'closedAt', 'readUntil', 'snoozeUntil', 'auto', 'focus', 'rules', 'pauses', 'created', 'updated', 'kind', 'measure'];
const isQuiet = (k) => QUIET.includes(k) || /^need./.test(k); // need…: see needs.js
export function mark(v) {
  const s = JSON.stringify(v ?? '');
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36) + '.' + s.length;
}
export const DAYS_KEPT = 30;
const MAX_ITEMS = 300, MAX_CHARS = 300000;
export function remember(journal, key, item, fields, at) {
  const f = Object.fromEntries(fields.filter((k) => !isQuiet(k) || (k === 'closedAt' && fields.includes('status'))).map((k) => [k, [item[k] ?? '', at]]));
  return Object.keys(f).length ? { ...journal, [key]: { ...journal[key], ...f } } : journal;
}
const newest = (e) => Math.max(...Object.values(e).map(([, t]) => t));
export function tidy(journal, now = Date.now()) {
  let room = MAX_CHARS;
  return Object.fromEntries(Object.entries(journal).filter(([, e]) => newest(e) > now - DAYS_KEPT * 864e5).sort((a, b) => newest(b[1]) - newest(a[1])).slice(0, MAX_ITEMS)
    .filter(([, e]) => (room -= JSON.stringify(e).length) > 0));
}
// `known` = { seen, was } from the first change without a connection on.
export const loud = (fields) => fields.filter((k) => !isQuiet(k));
export function noteFor(kind, id, item, fields, at, known) {
  const f = Object.fromEntries(loud(fields).map((k) => [k, mark(item[k])]));
  return Object.keys(f).length ? { k: kind, id, at, seen: known.seen, f, was: Object.fromEntries(Object.keys(f).map((k) => [k, known.was[k]])) } : null;
}
// `cur`: the item as it is now. → the fields that both devices changed: [{ field, mine, other, newer: 'mine' | 'other' }]
export function clashes(entry, note, cur) {
  if (!entry || !cur) return [];
  return Object.entries(note.f).filter(([k, m]) => k !== 'closedAt' && entry[k] && mark(cur[k]) === m && mark(entry[k][0]) !== m && mark(entry[k][0]) !== note.was[k] && note.seen < entry[k][1])
    .map(([k]) => ({ field: k, mine: entry[k][0], other: cur[k] ?? '', newer: entry[k][1] > note.at ? 'mine' : 'other' }));
}
export const forget = (journal, key, fields) => {
  const e = Object.fromEntries(Object.entries(journal[key] || {}).filter(([k]) => !fields.includes(k))), { [key]: _, ...rest } = journal;
  return Object.keys(e).length ? { ...rest, [key]: e } : rest;
};
// Notes from both devices: the newer text, and below it the lines that only the older one has. null = too long
export function joinNotes(newer, older, max = 5000) {
  const has = new Set(newer.split('\n').map((l) => l.trim()));
  const more = older.split('\n').filter((l) => l.trim() && !has.has(l.trim()));
  const text = more.length ? `${newer.trimEnd()}${newer.trim() ? '\n' : ''}${more.join('\n')}` : newer;
  return text.length > max ? null : text;
}
// ?v=1.0.135 (sw.js checks it)
