// The search rules of the bar. Pure: no page, no state.
const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
// The titles and notes stay the same from one typed letter to the next: each one is prepared once.
const KEEP = 20000, folded = new Map();
function foldOnce(s) {
  if (!s) return '';
  let f = folded.get(s);
  if (f === undefined) { if (folded.size >= KEEP) folded.clear(); folded.set(s, f = fold(s)); }
  return f;
}

// Every typed word must be in the title or in one of the other texts, in any order.
//   more: [[label, text], …] — for example [['notes', t.desc]]. A label can come more than once.
// Returns null, or { rank, where }: 4 = the full title, 3 = the title starts with the text, 2 = each word starts a word of
// the title, 1 = in the title, 0 = only with another text; `where` is then its label.
export function matchItem(query, title, more = []) {
  const q = fold(query), t = foldOnce(title);
  if (!q) return null;
  if (t === q) return { rank: 4, where: '' };
  if (t.startsWith(q)) return { rank: 3, where: '' };
  const words = q.split(' ');
  const missing = words.filter((w) => !t.includes(w));
  if (!missing.length) return { rank: words.every((w) => (' ' + t).includes(' ' + w)) ? 2 : 1, where: '' };
  if (q.length < 2) return null; // one letter is in almost every note
  const texts = more.map(([label, text]) => [label, foldOnce(text)]).filter((x) => x[1]);
  if (!missing.every((w) => texts.some((x) => x[1].includes(w)))) return null;
  return { rank: 0, where: texts.find((x) => x[1].includes(missing[0]))[0] };
}

// The windows of the Folders panel, with other words that people type for them.
export const PLACES = [
  ['inbox', 'Inbox', 'inbox', []],
  ['quests', 'Quests', 'quest', ['goals', 'trophy shelf']],
  ['habits', 'Habits', 'habit', []],
  ['done', 'Done', 'checkbox', ['completed', 'finished', 'archive']],
  ['trash', 'Trash', 'trash', ['deleted', 'bin', 'restore']],
  ['settings', 'Settings', 'gear', ['options', 'preferences', 'backup', 'export', 'import', 'sign out', 'holidays']],
];
// → [{ id, name, icon, exact }]. From two letters on, the text must be the start of a name or of one of the other words.
export function findPlaces(query) {
  const q = fold(query);
  if (q.length < 2) return [];
  return PLACES.filter(([, name, , words]) => [name, ...words].some((w) => fold(w).startsWith(q)))
    .map(([id, name, icon]) => ({ id, name, icon, exact: fold(name) === q }));
}

// Open items first, then the best rank, then the date: the nearest open one, the latest closed one.
// Items: { closed, rank, day }; day is '' without a date.
export const byFit = (a, b) => a.closed - b.closed || b.rank - a.rank
  || (a.closed ? (b.day || '0').localeCompare(a.day || '0') : (a.day || '9').localeCompare(b.day || '9'));
// ?v=1.0.133 (sw.js checks it)
