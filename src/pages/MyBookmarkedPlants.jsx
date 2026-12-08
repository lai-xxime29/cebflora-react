import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../context/AuthContext';
import useBookmarks from '../lib/useBookmarks';
import PlantCard from '../components/PlantCard';
import { CARD_FIELDS } from '../lib/plants';
import '../styles/plants.css';
import '../styles/style.css';
import '../styles/dashboard.css';
import '../styles/bookmarks.css';

// Looks like "Saved plants" on the dashboard: the very same PlantCard in the very same .plant-grid.
// Bookmarks come from the bookmarks table through useBookmarks, so a plant you bookmark anywhere
// shows up here, and un-bookmarking a card removes it from this page right away.

export default function MyBookmarkedPlants() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const { ids: savedIds, toggle } = useBookmarks();

  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const { data, error: err } = await supabase.from('bookmarks')
          .select(`created_at, plants!inner(${CARD_FIELDS}, status)`)
          .eq('user_id', profile.id)
          .eq('plants.status', 'published')
          .order('created_at', { ascending: false });
        if (cancelled) return;
        if (err) throw err;
        setRows((data ?? []).map((r) => r.plants).filter(Boolean));
      } catch (e) {
        if (!cancelled) setError(e.message || 'Something went wrong loading your bookmarks.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [profile.id]);

  // follows the live bookmark state, so a removed bookmark disappears immediately
  const items = useMemo(() => rows.filter((p) => savedIds.has(p.id)), [rows, savedIds]);

  return (
    <div className="bm-page">
      <div className="bm-top">
        <button
          type="button"
          className="bm-back"
          aria-label="Back to dashboard"
          title="Back to dashboard"
          onClick={() => navigate('/dashboard')}
        >
          <svg viewBox="0 0 40 40" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="20" cy="20" r="16" />
            <path d="M28 20H12" />
            <path d="M19 12l-8 8 8 8" />
          </svg>
        </button>
        <h1 className="bm-heading">My Bookmarked Plants</h1>
      </div>

      {loading ? (
        <p className="bm-note">Loading…</p>
      ) : error ? (
        <p className="bm-error" role="alert">{error}</p>
      ) : (
        <>
          <p className="bm-count">
            {items.length} {items.length === 1 ? 'specimen' : 'specimens'} bookmarked
          </p>

          {items.length === 0 ? (
            <div className="bm-empty">
              <p>You haven't bookmarked any plants yet.</p>
              <Link to="/dashboard" className="bm-browse">Browse specimens</Link>
            </div>
          ) : (
            <div className="plant-grid">
              {items.map((p) => (
                <PlantCard key={p.id} plant={p} saved={savedIds.has(p.id)} onToggleSave={toggle} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
