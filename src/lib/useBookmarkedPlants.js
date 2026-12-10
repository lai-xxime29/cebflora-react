// src/lib/useBookmarkedPlants.js
// Keeps a list of the user's bookmarked plants in sync with the live bookmark ids from useBookmarks.
//
//  - The ids from useBookmarks are the source of truth for WHICH plants are bookmarked, so a plant you
//    bookmark appears right away and a plant you un-bookmark disappears right away (no page change needed).
//  - Plant details are fetched by id (not through the bookmarks table), so it does not matter whether the
//    bookmark row has finished saving yet. While details load, the item is returned with plant: null
//    so the page can show a loading card in its place.
//  - The bookmarks table is read once for the order (newest bookmark first).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './supabaseClient';
import { CARD_FIELDS } from './plants';

const EMPTY_IDS = new Set();
const NEWEST = Number.MAX_SAFE_INTEGER; // bookmarks we have no timestamp for yet are brand new
const LEAVE_MS = 380;                   // how long a removed plant stays so it can fade out

export default function useBookmarkedPlants({ userId, ids = EMPTY_IDS, limit }) {
  const [rows, setRows] = useState([]);              // [{ id, ts }] from the database, newest first
  const [ready, setReady] = useState(false);         // first read of the bookmarks table is done
  const [details, setDetails] = useState(() => new Map());
  const [unavailable, setUnavailable] = useState(() => new Set()); // bookmarked but not published
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  const mounted = useRef(false);
  const prevIds = useRef(null);
  const removed = useRef(new Set());
  const requested = useRef(new Set());

  const idsKey = useMemo(() => [...ids].sort().join(','), [ids]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // Notice un-bookmarked plants before the browser paints, so they vanish instantly.
  useLayoutEffect(() => {
    const current = new Set(ids);
    const prev = prevIds.current;
    prevIds.current = current;
    for (const id of current) removed.current.delete(id);
    if (!prev) return;
    const gone = [...prev].filter((id) => !current.has(id));
    if (gone.length) {
      gone.forEach((id) => removed.current.add(id));
      setRows((list) => list.filter((r) => !removed.current.has(r.id)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);

  // Read the bookmarks table (for the order).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data, error: err } = await supabase
          .from('bookmarks')
          .select('created_at, plants(id)')
          .eq('user_id', userId)
          .order('created_at', { ascending: false });
        if (cancelled) return;
        if (err) throw err;
        setRows(
          (data ?? [])
            .map((r) => ({ id: r.plants?.id, ts: Date.parse(r.created_at) || 0 }))
            .filter((r) => r.id != null && !removed.current.has(r.id)),
        );
      } catch (e) {
        if (cancelled) return;
        console.error(e);
        setError(e.message || 'Could not load your bookmarks.');
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => { cancelled = true; };
  }, [userId, tick]);

  // Every bookmarked id, newest first.
  const effectiveIds = useMemo(() => {
    const ts = new Map(rows.map((r) => [r.id, r.ts]));
    const all = new Set([...ids, ...rows.map((r) => r.id)]);
    return [...all].sort((a, b) => (ts.get(b) ?? NEWEST) - (ts.get(a) ?? NEWEST));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, rows]);

  const wanted = useMemo(
    () => (ready ? (limit ? effectiveIds.slice(0, limit) : effectiveIds) : []),
    [ready, effectiveIds, limit],
  );
  const wantedKey = wanted.join(',');

  // Fetch the details of any wanted plant we do not have yet.
  useEffect(() => {
    const need = wanted.filter((id) => !requested.current.has(id));
    if (!need.length) return;
    need.forEach((id) => requested.current.add(id));

    (async () => {
      try {
        const { data, error: err } = await supabase
          .from('plants')
          .select(CARD_FIELDS)
          .in('id', need)
          .eq('status', 'published'); // published only, so the count matches the profile page
        if (err) throw err;
        if (!mounted.current) return;
        const found = new Map((data ?? []).map((p) => [p.id, p]));
        setDetails((old) => {
          const next = new Map(old);
          found.forEach((p, id) => next.set(id, p));
          return next;
        });
        const missing = need.filter((id) => !found.has(id));
        if (missing.length) setUnavailable((old) => new Set([...old, ...missing]));
        setError('');
      } catch (e) {
        console.error(e);
        need.forEach((id) => requested.current.delete(id)); // allow a retry
        if (mounted.current) setError(e.message || 'Could not load your bookmarked plants.');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedKey, tick]);

  // A plant that was just un-bookmarked stays in the list for a moment (leaving: true),
  // so the page can fade it out before it is gone.
  const [ghosts, setGhosts] = useState([]);
  const [seen, setSeen] = useState({ key: '', ids: [] });
  if (seen.key !== wantedKey) {
    const stillWanted = new Set(wanted);
    const fresh = seen.ids
      .map((gid, index) => ({ id: gid, index }))
      .filter((g) => !stillWanted.has(g.id) && details.has(g.id));
    setSeen({ key: wantedKey, ids: wanted });
    if (fresh.length) {
      setGhosts((old) => [...old.filter((o) => !fresh.some((f) => f.id === o.id)), ...fresh]);
    }
  }
  useEffect(() => {
    if (!ghosts.length) return undefined;
    const timer = setTimeout(() => setGhosts([]), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [ghosts]);

  // In order; plant is null while its details are still loading.
  const baseItems = useMemo(
    () =>
      wanted
        .filter((id) => details.has(id) || (!unavailable.has(id) && !error))
        .map((id) => ({ id, plant: details.get(id) ?? null, leaving: false })),
    [wanted, details, unavailable, error],
  );

  const items = useMemo(() => {
    if (!ghosts.length) return baseItems;
    const present = new Set(baseItems.map((i) => i.id));
    const out = [...baseItems];
    ghosts
      .filter((g) => !present.has(g.id) && details.has(g.id))
      .sort((a, b) => a.index - b.index)
      .forEach((g) => out.splice(Math.min(g.index, out.length), 0, { id: g.id, plant: details.get(g.id), leaving: true }));
    return out;
  }, [baseItems, ghosts, details]);

  const retry = useCallback(() => {
    setError('');
    setTick((t) => t + 1);
  }, []);

  return { items, count: items.filter((i) => i.plant && !i.leaving).length, ready, error, retry };
}