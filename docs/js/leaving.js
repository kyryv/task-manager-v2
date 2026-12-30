// The app is hidden or closed. A phone can end a hidden app without another word, so what is typed is saved now, and not
// after the pause that waits for the next letter. When the page closes, the browser also asks if something is not saved yet.
//   editors: [{ typing: () => typed text or a time is not saved yet, saveTyping: () => save it, the editor stays open }]
//   saves: is there a database? (not in the demo)   unsaved: is a change not sent yet?   saveNow: send without the pause
export function initLeaving({ editors, saves, unsaved, saveNow, win = window, doc = document }) {
  const typing = () => editors.some((e) => e.typing());
  const save = () => {
    if (!saves()) return;
    saveNow(); // first: from here on, each change is sent at once
    editors.forEach((e) => { if (e.typing()) e.saveTyping(); });
  };
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) save(); });
  win.addEventListener('pagehide', save);
  win.addEventListener('beforeunload', (e) => {
    if (saves() && (unsaved() || typing())) { e.preventDefault(); e.returnValue = ''; }
    save();
  });
}
// ?v=1.0.130 (sw.js checks it)
