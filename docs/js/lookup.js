// Finds things in the store by their id, and the rules for folders inside folders. It reads the store and changes nothing.
import { state } from './state.js?v=1.0.132';
import { findIn } from './model.js?v=1.0.132';

/* ---------- by id (undefined = there is none) ---------- */
export const taskById = (id) => findIn(state.tasks, id);
export const eventById = (id) => findIn(state.events, id);
export const goalById = (id) => findIn(state.goals, id);
export const folderById = (id) => findIn(state.folders, id);
// All goals as a map, for the questions in goals-model.js (isQuest, questGoal …)
let goalsMap = new Map(), mapOf = null; // made again when the list of goals is a new one
export function goalsById() {
  if (mapOf !== state.goals) { goalsMap = new Map(state.goals.map((g) => [g.id, g])); mapOf = state.goals; }
  return goalsMap;
}

/* ---------- folders inside folders ---------- */
export const MAX_DEPTH = 2; // 0 = top level → 3 levels
export const childrenOf = (id) => state.folders.filter((f) => (f.parent || '') === (id || ''));
export const depthOf = (id) => { let d = 0, f = folderById(id); while (f && f.parent) { f = folderById(f.parent); d++; } return d; };
const heightOf = (id) => 1 + Math.max(0, ...childrenOf(id).map((f) => heightOf(f.id)));
// Every folder below this one. `seen`: folders that contain each other by mistake must not stop the app.
export const descendants = (id, seen = new Set([id])) => childrenOf(id).filter((f) => !seen.has(f.id)).flatMap((f) => { seen.add(f.id); return [f.id, ...descendants(f.id, seen)]; });
// Is folder `id` the folder `anc`, or somewhere inside it?
export const isInside = (id, anc) => { let f = folderById(id); while (f) { if (f.id === anc) return true; f = folderById(f.parent); } return false; };
// Can folder `id` ('' = a new one) go into the folder `into` ('' = the top level)?
export const canNest = (id, into) => !into || (!(id && isInside(into, id)) && depthOf(into) + (id ? heightOf(id) : 1) <= MAX_DEPTH);
// The folder with everything below it
export const folderIds = (id) => new Set([id, ...descendants(id)]);
