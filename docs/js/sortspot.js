// Where does a dragged task go in a folder list? The middle of another task takes it as a step. The edges put it above or
// below that task. A step puts it above or below that step.
//   units = the tasks in the list in their order, each with its rows: { rows: [{ id, top, h }] }; the first row is the task,
//           the others are its steps. All positions are those from before the drag, so a row that has made way does not count.
//   from  = the place of the dragged task in units. y = the pointer.
// → { idx, into, row, below }: idx = its place among the other tasks; into = the task that takes it as a step;
//   row + below = the step beside which it goes. into and row are '' if it stays a task of its own.
export function sortSpot(units, from, y) {
  let idx = 0;
  const spot = { into: '', row: '', below: false };
  units.forEach((u, i) => {
    if (i === from) return;
    const head = u.rows[0], last = u.rows[u.rows.length - 1];
    const top = head.top + head.h / 4, bottom = last.top + last.h * 3 / 4;
    if (i < from ? y >= top : y > bottom) idx++;
    if (y < top || y > bottom) return;
    if (y <= head.top + head.h * 3 / 4) { spot.into = head.id; return; }
    const next = u.rows.slice(1).find((r) => y < r.top + r.h) || last;
    if (next === head) return;
    spot.row = next.id; spot.below = y > next.top + next.h / 2;
  });
  return { idx, ...spot };
}
// ?v=1.0.135 (sw.js checks it)
