import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './supabaseClient';

const LIMIT = 20;
const COLUMNS = 'id, title, message, is_read, created_at';

const byNewest = (a, b) => new Date(b.created_at) - new Date(a.created_at);

export function timeAgo(iso) {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const seconds = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });
}

// Loads the signed-in user's notifications, listens for new ones in real time,
// and lets the bell mark them as read.
export function useNotifications(userId, onInsert) {
  // always calls the latest callback without resubscribing
  const onInsertRef = useRef(onInsert);
  useEffect(() => { onInsertRef.current = onInsert; }, [onInsert]);

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!userId) {
      setItems([]);
      setError('');
      return undefined;
    }

    let cancelled = false;

    async function load() {
      setLoading(true);
      setError('');
      try {
        const { data, error: loadError } = await supabase
          .from('notifications')
          .select(COLUMNS)
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(LIMIT);
        if (cancelled) return;
        if (loadError) {
          setError(`Notifications couldn't be loaded: ${loadError.message}`);
        } else {
          setItems(data || []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(`Notifications couldn't be loaded: ${err && err.message ? err.message : 'unknown error'}`);
        }
      }
      if (!cancelled) setLoading(false);
    }
    load();

    // Random suffix keeps the channel name unique if React mounts this twice in dev.
    const channelName = `notifications-${userId}-${Math.random().toString(36).slice(2)}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        (payload) => {
          const row = payload.new;
          if (!row || !row.id) return;
          setItems((prev) =>
            prev.some((i) => i.id === row.id) ? prev : [row, ...prev].slice(0, LIMIT)
          );
          if (typeof onInsertRef.current === 'function') onInsertRef.current(row);
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        (payload) => {
          const row = payload.new;
          if (!row || !row.id) return;
          setItems((prev) => prev.map((i) => (i.id === row.id ? { ...i, ...row } : i)));
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [userId]);

  const unreadCount = useMemo(() => items.filter((i) => !i.is_read).length, [items]);

  const markRead = useCallback(
    async (id) => {
      const target = items.find((i) => i.id === id);
      if (!target || target.is_read || !userId) return;
      setItems((prev) => prev.map((i) => (i.id === id ? { ...i, is_read: true } : i)));
      const { error: updateError } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', id)
        .eq('user_id', userId);
      if (updateError) {
        setItems((prev) => prev.map((i) => (i.id === id ? { ...i, is_read: false } : i)));
        setError(`That notification couldn't be marked as read: ${updateError.message}`);
      }
    },
    [items, userId]
  );

  const markAllRead = useCallback(async () => {
    if (!userId) return;
    const ids = items.filter((i) => !i.is_read).map((i) => i.id);
    if (ids.length === 0) return;
    setItems((prev) => prev.map((i) => (ids.includes(i.id) ? { ...i, is_read: true } : i)));
    const { error: updateError } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .in('id', ids)
      .eq('user_id', userId);
    if (updateError) {
      setItems((prev) => prev.map((i) => (ids.includes(i.id) ? { ...i, is_read: false } : i)));
      setError(`Notifications couldn't be marked as read: ${updateError.message}`);
    }
  }, [items, userId]);

  // Deletes one notification. It disappears at once; if the database refuses (or deletes nothing,
  // e.g. no delete permission), it is put back and an error is shown.
  const deleteNotification = useCallback(
    async (id) => {
      const target = items.find((i) => i.id === id);
      if (!target || !userId) return;
      setItems((prev) => prev.filter((i) => i.id !== id));
      const { data, error: deleteError } = await supabase
        .from('notifications')
        .delete()
        .eq('id', id)
        .eq('user_id', userId)
        .select('id');
      if (deleteError || !data || data.length === 0) {
        setItems((prev) => (prev.some((i) => i.id === id) ? prev : [...prev, target].sort(byNewest)));
        setError(
          deleteError
            ? `That notification couldn't be deleted: ${deleteError.message}`
            : "That notification couldn't be deleted. You may not have permission to delete notifications."
        );
      }
    },
    [items, userId]
  );

  // Deletes every notification currently in the list (same rollback rules as above).
  const deleteAll = useCallback(async () => {
    if (!userId) return;
    const removed = items;
    const ids = removed.map((i) => i.id);
    if (ids.length === 0) return;
    setItems((prev) => prev.filter((i) => !ids.includes(i.id)));
    const { data, error: deleteError } = await supabase
      .from('notifications')
      .delete()
      .in('id', ids)
      .eq('user_id', userId)
      .select('id');
    const deletedIds = new Set(deleteError ? [] : (data || []).map((r) => r.id));
    const failed = removed.filter((i) => !deletedIds.has(i.id));
    if (failed.length > 0) {
      setItems((prev) => [...prev, ...failed.filter((f) => !prev.some((p) => p.id === f.id))].sort(byNewest));
      setError(
        deleteError
          ? `Notifications couldn't be deleted: ${deleteError.message}`
          : "Some notifications couldn't be deleted. You may not have permission to delete notifications."
      );
    }
  }, [items, userId]);

  return { items, loading, error, unreadCount, markRead, markAllRead, deleteNotification, deleteAll };
}