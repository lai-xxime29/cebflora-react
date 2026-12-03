import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../context/AuthContext';
import useBookmarks from '../lib/useBookmarks';
import { CARD_FIELDS, cap, displayName, photosOf } from '../lib/plants';
import '../styles/bookmarks.css';

// Reads the same bookmarks as the dashboard (useBookmarks + the bookmarks table), so a plant you
// bookmark anywhere shows up here, and removing one here un-bookmarks it everywhere.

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
        <p className="bm-count">Loading…</p>
      ) : error ? (
        <p className="bm-count" role="alert">{error}</p>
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
            <ul className="bm-grid">
              {items.map((p) => {
                const name = displayName(p);
                const imageUrl = photosOf(p)[0]?.url;
                return (
                  <li key={p.id} className="bm-card">
                    <Link to={`/plants/${p.id}`} className="bm-link">
                      <div className="bm-img">
                        {imageUrl ? <img src={imageUrl} alt={name} /> : <div className="bm-img-placeholder" />}
                      </div>
                      <div className="bm-body">
                        <h3>{name}</h3>
                        <p className="bm-sci">{p.scientific_name}</p>
                        <div className="bm-tags">
                          {p.family && <span>{p.family}</span>}
                          {p.ecological_zone && <span>{cap(p.ecological_zone)}</span>}
                        </div>
                      </div>
                    </Link>
                    <button
                      type="button"
                      className="bm-remove"
                      aria-label={`Remove ${name} from bookmarks`}
                      title="Remove bookmark"
                      onClick={() => toggle(p.id)}
                    >
                      ✕
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
