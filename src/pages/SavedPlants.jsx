import { useEffect, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../context/AuthContext';
import useBookmarks from '../lib/useBookmarks';
import { cap, displayName, photosOf } from '../lib/plants';
import '../styles/bookmarks.css';

export default function SavedPlants() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // Came from the profile page? Go back there. Otherwise (sidebar etc.) go home.
  const backTo = location.state?.from === 'profile' ? '/profile' : '/dashboard';
  const { toggle } = useBookmarks();

  const [plants, setPlants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    supabase
      .from('bookmarks')
      .select('created_at, plants(id, scientific_name, local_name, family, ecological_zone, status, plant_media(*))')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false })
      .then(({ data, error: loadError }) => {
        if (cancelled) return;
        if (loadError) {
          console.error(loadError);
          setError(loadError.message);
        } else {
          // Published plants only, so the count matches the number on the profile page
          setPlants((data ?? []).map((r) => r.plants).filter((p) => p && p.status === 'published'));
        }
        setLoading(false);
      });

    return () => { cancelled = true; };
  }, [profile.id]);

  const removeBookmark = async (id) => {
    await toggle(id); // removes the bookmark in the database
    setPlants((list) => list.filter((p) => p.id !== id));
  };

  return (
    <div className="bm-page">
      <div className="bm-top">
        <button
          type="button"
          className="bm-back"
          aria-label={backTo === '/profile' ? 'Back to profile' : 'Back to home'}
          title={backTo === '/profile' ? 'Back to profile' : 'Back to home'}
          onClick={() => navigate(backTo)}
        >
          <svg viewBox="0 0 40 40" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="20" cy="20" r="16" />
            <path d="M28 20H12" />
            <path d="M19 12l-8 8 8 8" />
          </svg>
        </button>
        <h1 className="bm-heading">My Bookmarked Plants</h1>
      </div>

      {error && <p className="ps-notice error" role="alert" style={{ marginTop: 16 }}>{error}</p>}

      {loading ? (
        <p className="bm-count" role="status">Loading…</p>
      ) : (
        <>
          <p className="bm-count">
            {plants.length} {plants.length === 1 ? 'specimen' : 'specimens'} bookmarked
          </p>

          {plants.length === 0 ? (
            <div className="bm-empty">
              <p>You haven't bookmarked any plants yet.</p>
              <Link to="/dashboard" className="bm-browse">Browse specimens</Link>
            </div>
          ) : (
            <ul className="bm-grid">
              {plants.map((p) => {
                const imageUrl = photosOf(p)[0]?.url;
                const name = displayName(p);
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
                      onClick={() => removeBookmark(p.id)}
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