// src/lib/useFlipGrid.js
// When cards are added to or removed from a grid, the cards that move glide to their new
// place instead of jumping. Give every card's outer element a  data-flip="<unique id>"  attribute.
//   const gridRef = useRef(null);
//   useFlipGrid(gridRef, keyThatChangesWhenTheCardsChange);
//   <div className="plant-grid" ref={gridRef}> ...
import { useLayoutEffect, useRef } from 'react';

export default function useFlipGrid(ref, key) {
  const last = useRef({ width: 0, pos: new Map() });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) {
      last.current = { width: 0, pos: new Map() };
      return;
    }
    const calm = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const width = el.clientWidth;
    const pos = new Map();

    for (const child of el.children) {
      const id = child.dataset ? child.dataset.flip : undefined;
      if (!id) continue;
      // layout position inside the grid (not affected by hover lifts or entrance animations)
      const now = child.offsetParent === el
        ? { x: child.offsetLeft, y: child.offsetTop }
        : { x: child.offsetLeft - el.offsetLeft, y: child.offsetTop - el.offsetTop };
      pos.set(id, now);

      const before = last.current.pos.get(id);
      const moved = before && (before.x !== now.x || before.y !== now.y);
      // only animate when the grid kept its width (a window resize is not a removal)
      if (moved && !calm && last.current.width === width && typeof child.animate === 'function') {
        child.animate(
          [{ transform: `translate(${before.x - now.x}px, ${before.y - now.y}px)` }, { transform: 'translate(0, 0)' }],
          { duration: 320, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
        );
      }
    }
    last.current = { width, pos };
  }, [ref, key]);
}
