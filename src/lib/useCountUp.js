import { useEffect, useRef, useState } from 'react';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Animates a number from its previous value to `target`.
 * First render counts up from 0; later changes (e.g. a refreshed view count)
 * animate from whatever was last shown. Respects prefers-reduced-motion.
 */
export default function useCountUp(target, duration = 900) {
  const end = Number(target) || 0;
  const [value, setValue] = useState(() => (prefersReducedMotion() ? end : 0));
  const shown = useRef(value);

  useEffect(() => {
    if (prefersReducedMotion() || end === shown.current) {
      shown.current = end;
      setValue(end);
      return undefined;
    }

    const from = shown.current;
    const startedAt = performance.now();
    let frame;

    const tick = (now) => {
      const t = Math.min((now - startedAt) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(from + (end - from) * eased);
      shown.current = next;
      setValue(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [end, duration]);

  return value;
}
