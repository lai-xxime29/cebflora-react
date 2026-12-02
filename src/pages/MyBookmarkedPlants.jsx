import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import '../styles/bookmarks.css';

// Bookmarks come from profile.bookmarks (or a fetch once that exists). Each item:
// { id, localName, scientificName, family, location, imageUrl }
// If there are none, the empty-state message is shown (no placeholder cards).

export default function MyBookmarkedPlants() {
  const { profile } = useAuth();
  const navigate = useNavigate();

  const [items, setItems] = useState(profile?.bookmarks ?? []);

  // Local only for now: hook this up to your bookmark API to persist removals.
  const removeBookmark = (id) => setItems((list) => list.filter((p) => p.id !== id));

  return (
    <div className="bm-page">
      <div className="bm-top">
        <button
          type="button"
          className="bm-back"
          aria-label="Back to profile"
          title="Back to profile"
          onClick={() => navigate('/profile')}
        >
          <svg viewBox="0 0 40 40" width="40" height="40" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="20" cy="20" r="16" />
            <path d="M28 20H12" />
            <path d="M19 12l-8 8 8 8" />
          </svg>
        </button>
        <h1 className="bm-heading">My Bookmarked Plants</h1>
      </div>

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
          {items.map((p) => (
            <li key={p.id} className="bm-card">
              <Link to={`/plants/${p.id}`} className="bm-link">
                <div className="bm-img">
                  {p.imageUrl ? <img src={p.imageUrl} alt={p.localName} /> : <div className="bm-img-placeholder" />}
                </div>
                <div className="bm-body">
                  <h3>{p.localName}</h3>
                  <p className="bm-sci">{p.scientificName}</p>
                  <div className="bm-tags">
                    <span>{p.family}</span>
                    <span>{p.location}</span>
                  </div>
                </div>
              </Link>
              <button
                type="button"
                className="bm-remove"
                aria-label={`Remove ${p.localName} from bookmarks`}
                title="Remove bookmark"
                onClick={() => removeBookmark(p.id)}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}