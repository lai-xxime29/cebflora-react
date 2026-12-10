import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { supabase } from './supabaseClient';
import { useAuth } from '../context/AuthContext';

// Keeps a Set of the plant ids the signed-in user has bookmarked, and a toggle() that updates the
// screen first, then the database.
//
// The set lives in ONE shared store (not inside each component), so every place that calls
// useBookmarks() sees the same data. Bookmark a plant anywhere (a card, the plant page, the saved
// page) and every other screen that shows bookmarks, like the dashboard's saved plants, updates at
// once, without leaving the page and coming back.

const NO_IDS = new Set(); // one shared empty set, so "nothing yet" is always the same object

let state = { uid: null, ids: NO_IDS };   // replaced (never edited) on every change
let inflight = null;                        // the first read of the bookmarks table, if running
const listeners = new Set();

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => state;
const setState = (next) => {
  state = next;
  listeners.forEach((l) => l());
};

// Reads the user's bookmarks once. Bookmarks changed while this read is running are re-applied on
// top of its result, so a quick tap is never lost.
function load(uid) {
  if (inflight && inflight.uid === uid) return;
  const job = { uid, changes: new Map() };
  inflight = job;
  supabase.from('bookmarks').select('plant_id').eq('user_id', uid).then(({ data, error }) => {
    if (inflight !== job) return;
    inflight = null;
    if (error) { console.error(error); return; }   // state stays unset, so the next screen tries again
    const next = new Set((data ?? []).map((r) => r.plant_id));
    job.changes.forEach((add, plantId) => {
      if (add) next.add(plantId); else next.delete(plantId);
    });
    setState({ uid, ids: next });
  });
}

export default function useBookmarks() {
  const { session } = useAuth();
  const uid = session?.user?.id;
  const store = useSyncExternalStore(subscribe, getSnapshot);

  // never show another account's bookmarks (e.g. right after switching users)
  const ids = uid && store.uid === uid ? store.ids : NO_IDS;

  useEffect(() => {
    if (uid && state.uid !== uid) load(uid);
  }, [uid]);

  const toggle = useCallback(async (plantId) => {
    if (!uid) return;
    const had = state.uid === uid && state.ids.has(plantId);

    const apply = (add) => {
      const next = new Set(state.uid === uid ? state.ids : []);
      if (add) next.add(plantId); else next.delete(plantId);
      if (inflight && inflight.uid === uid) inflight.changes.set(plantId, add);
      setState({ uid, ids: next });
    };

    apply(!had); // instant feedback, on every screen
    const { error } = had
      ? await supabase.from('bookmarks').delete().eq('user_id', uid).eq('plant_id', plantId)
      : await supabase.from('bookmarks').insert({ user_id: uid, plant_id: plantId });
    if (error) {
      console.error(error);
      apply(had); // put it back if the database said no
    }
  }, [uid]);

  return { ids, toggle };
}