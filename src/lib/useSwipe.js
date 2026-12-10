import { useRef } from 'react';

// Returns event handlers. Spread them on any element to page left/right with:
//  - touch swipes (phones/tablets)
//  - mouse click-and-drag (laptop/desktop)
//  - horizontal trackpad scroll / shift + mouse wheel (laptop/desktop)
// Vertical scrolling still works; only mostly-horizontal gestures count.
export default function useSwipe({ onLeft, onRight, threshold = 50 } = {}) {
  const start = useRef(null);
  const dragged = useRef(false);
  const wheelAcc = useRef(0);
  const wheelLast = useRef(0);
  const wheelLockUntil = useRef(0);

  return {
    onPointerDown(e) {
      dragged.current = false;
      if (e.button !== 0) { start.current = null; return; }
      start.current = { x: e.clientX, y: e.clientY };
    },
    onPointerUp(e) {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      dragged.current = true; // so the click that follows a drag doesn't open a card
      if (dx < 0) onLeft?.();   // drag/swipe left  -> next
      else onRight?.();         // drag/swipe right -> previous
    },
    onPointerCancel() { start.current = null; },
    // swallow the click that a mouse drag would otherwise trigger on a card/link
    onClickCapture(e) {
      if (dragged.current) {
        dragged.current = false;
        e.preventDefault();
        e.stopPropagation();
      }
    },
    // stop the browser's ghost-image drag (images/links) from cancelling our drag
    onDragStart(e) { e.preventDefault(); },
    onWheel(e) {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; // vertical scroll: ignore
      const now = Date.now();
      if (now < wheelLockUntil.current) return;
      if (now - wheelLast.current > 200) wheelAcc.current = 0; // new gesture
      wheelLast.current = now;
      wheelAcc.current += e.deltaX;
      if (Math.abs(wheelAcc.current) < 60) return;
      const goNext = wheelAcc.current > 0;
      wheelAcc.current = 0;
      wheelLockUntil.current = now + 500; // trackpad inertia fires many events; page once
      if (goNext) onLeft?.();
      else onRight?.();
    },
  };
}