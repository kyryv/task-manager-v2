// Swipe the calendar with a finger: to the left = next month, to the right = previous month.
// The buttons ‹ › do the same. A finger that holds an event for 0.35 s drags it instead (dnd.js).

// How far and how fast was the swipe? → 1 = next, -1 = previous, 0 = not a swipe, the month stays.
// A slow swipe must cross a fifth of the width. A quick flick of 30 px is enough.
export function swipeStep(dx, dy, width, ms) {
  const far = Math.abs(dx);
  if (far < 30 || far < Math.abs(dy) * 1.5) return 0;
  if (far < width / 5 && far / Math.max(ms, 1) < 0.4) return 0;
  return dx < 0 ? 1 : -1;
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// panel = the element that takes the swipe. sheet() = the part that moves with the finger (new after each redraw).
// go(step) shows the other month. hold(on) stops redraws while the finger moves: they would end the touch.
export function initSwipe(panel, { sheet, go, hold }) {
  let s = null, swiped = false; // swiped = the click that may follow this touch is not a tap
  const shift = (x) => { const el = sheet(); if (el) { el.style.transition = ''; el.style.transform = x ? `translateX(${x}px)` : ''; } };
  const stop = () => {
    if (!s) return;
    const was = s; s = null;
    if (!was.on) return;
    const el = sheet();
    if (el && el.style.transform) { el.style.transition = 'transform .16s ease-out'; el.style.transform = ''; }
    hold(false);
  };
  panel.addEventListener('pointerdown', (e) => {
    swiped = false;
    if (e.pointerType === 'mouse') return;
    if (!e.isPrimary) { stop(); return; } // a second finger: zoom
    if ((visualViewport?.scale || 1) > 1.01) return; // on a zoomed page, a finger moves the page
    s = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), on: false };
  });
  document.addEventListener('pointermove', (e) => {
    if (!s || e.pointerId !== s.id) return;
    if (document.body.classList.contains('is-dragging')) { s = null; return; }
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.on) {
      if (Math.hypot(dx, dy) <= 10) return;
      if (Math.abs(dx) <= Math.abs(dy)) { s = null; return; } // up or down: a scroll
      s.on = swiped = true;
    }
    hold(true);
    if (!calm()) shift(dx);
  });
  document.addEventListener('pointerup', (e) => {
    if (!s || e.pointerId !== s.id) return;
    const step = s.on ? swipeStep(e.clientX - s.x, e.clientY - s.y, panel.clientWidth, Date.now() - s.t) : 0;
    if (!step) { stop(); return; }
    s = null;
    shift(0); hold(false); go(step);
    if (!calm()) sheet()?.classList.add(step > 0 ? 'from-right' : 'from-left');
  });
  document.addEventListener('pointercancel', (e) => { if (s && e.pointerId === s.id) stop(); });
  // The browser must not scroll with the same finger: it would then ignore a tap right after the swipe.
  panel.addEventListener('touchmove', (e) => { if (s && s.on && e.cancelable) e.preventDefault(); }, { passive: false });
  // The day under the finger must not open at the end of a swipe.
  panel.addEventListener('click', (e) => { if (swiped) { swiped = false; e.preventDefault(); e.stopPropagation(); } }, true);
  // On a zoomed page the browser moves the page in all directions again.
  globalThis.visualViewport?.addEventListener('resize', () => { panel.style.touchAction = visualViewport.scale > 1.01 ? 'auto' : ''; });
}
