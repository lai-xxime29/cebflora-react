import { useEffect, useState } from 'react';

// true while the page is "loading": for at least `minMs` (so the shine is seen and nothing flashes)
// and until the web fonts are ready (never longer than 3 seconds in total).
export default function usePageLoading(minMs = 700) {
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const timers = [];
    const after = (ms) => new Promise((resolve) => { timers.push(setTimeout(resolve, ms)); });

    const fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();

    Promise.all([after(minMs), Promise.race([fontsReady, after(3000)])])
      .catch(() => {})
      .then(() => { if (alive) setLoading(false); });

    return () => {
      alive = false;
      timers.forEach(clearTimeout);
    };
  }, [minMs]);

  return loading;
}
