// Drawing the panels. Replacing a part of the page and working out its layout again is the slow part of a redraw, so:
// - a panel is left alone if its HTML is the same as last time and nothing has touched it since (an animation, a drag, a
//   hover …). Then a new drawing could not look different.
// - all panels are written first, and only then measured or scrolled: one layout instead of one for each panel.

// Watches one part of the page. `ignore(node)`: changes in there do not count.
export function keeper(el, ignore = () => false) {
  let html = null, touched = false;
  const note = (list) => { if (list.some((r) => !ignore(r.target))) touched = true; };
  const seen = new MutationObserver(note);
  seen.observe(el, { subtree: true, childList: true, attributes: true, characterData: true });
  ['input', 'change'].forEach((type) => el.addEventListener(type, () => { touched = true; }, true)); // a typed text or a choice does not change the HTML
  return {
    same(next) { note(seen.takeRecords()); return next === html && !touched; },
    drew(next) { seen.takeRecords(); html = next; touched = false; },
  };
}

// A part of the page: { keep: its keeper, html, write(): put it into the page, place(): scroll positions and the like,
// always(): also when it is left alone, then(): animations that go on. They count as touching it }
export function drawAll(parts) {
  const changed = parts.filter((p) => !p.keep.same(p.html));
  changed.forEach((p) => p.write());
  changed.forEach((p) => p.place?.());
  parts.forEach((p) => p.always?.());
  parts.forEach((p) => p.keep.drew(p.html)); // what was done up to here is part of the drawing
  changed.forEach((p) => p.then?.());
}
// ?v=1.0.133 (sw.js checks it)
