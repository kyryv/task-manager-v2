// Starts the saving part of the app on a pretended device, like app.js does it, without panels and editors.
export async function startApp(world, name, options) {
  const d = await world.device(name, options);
  const [{ state, set, loadPrefs }, sync, store, model, goals] = await Promise.all(['state', 'sync', 'store', 'model', 'goals-model'].map(d.load));
  const app = Object.assign(d, { state, set, loadPrefs, sync, backend: store, model, goals, clashes: [], user: null });
  store.ready.then((user) => {
    app.user = user;
    sync.useBackend({ write: store.write, readAll: store.readAll, dropNotes: store.dropNotes });
    set({ user, foldersKnown: false, loaded: false });
    sync.openJournal((found) => app.clashes.push(...found));
    if (sync.receivers) store.listen(sync.receivers);
    else store.listen(sync.receiveTasks, sync.receiveFolders, sync.receiveTimes, sync.receiveEvents, sync.receiveSettings, sync.receiveGoals, sync.receiveLogs, sync.receiveReminders, sync.receiveMonthDays, sync.receiveNotes, sync.receiveLost);
  });
  await world.run(300);
  return app;
}
const byId = (list) => Object.fromEntries([...list].sort((a, b) => (a.id < b.id ? -1 : 1)).map(({ updated, ...x }) => [x.id, x]));
const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
// What the app shows, without the order in which it came, and without `updated`: choosing the same value again
// gives the item a new time on this device only, because that alone is not a change (merge.js, diff)
export const shown = ({ state: s }) => JSON.parse(JSON.stringify({ tasks: byId(s.tasks), events: byId(s.events), goals: byId(s.goals), reminders: byId(s.reminders), times: sorted(s.times), logs: sorted(s.logs), monthDays: sorted(s.monthDays), links: sorted(s.links || {}), details: sorted(s.details || {}), folders: s.folders }));
