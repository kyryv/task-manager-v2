// Keeps listening to one list of the database. After an error Firestore stops for good, so listen again, with longer and
// longer pauses. One error alone is not worth a message: `onLost(true)` comes when the next try fails too.
//   start(ok, failed) starts listening and returns a function that stops it. ok() = the database itself has answered.
const PAUSES = [2, 10, 30, 60, 120];
export function watch(start, onLost, { later = (f, s) => setTimeout(f, s * 1000), cancel = clearTimeout } = {}) {
  let errors = 0, timer = null, stop = () => {}, turn = 0;
  const go = () => {
    const mine = ++turn; timer = null;
    stop = start(() => { if (mine !== turn) return; if (errors > 1) onLost(false); errors = 0; }, () => {
      if (mine !== turn) return;
      errors++;
      if (errors === 2) onLost(true);
      timer = later(go, PAUSES[Math.min(errors, PAUSES.length) - 1]);
    });
  };
  go();
  return { now() { if (timer !== null) { cancel(timer); go(); } }, stop() { turn++; if (timer !== null) cancel(timer); timer = null; stop(); } };
}
// ?v=1.0.133 (sw.js checks it)
