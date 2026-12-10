import { useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Bookmark } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import useBookmarks from '../lib/useBookmarks';
import useBookmarkedPlants from '../lib/useBookmarkedPlants';
import useFlipGrid from '../lib/useFlipGrid';
import PlantCard from '../components/PlantCard';
import PlantCardPending from '../components/PlantCardPending';
import '../styles/bookmarks.css';

export default function SavedPlants() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  // Came from the profile page? Go back there. Otherwise (sidebar etc.) go home.
  const backTo = location.state?.from === 'profile' ? '/profile' : '/dashboard';
  const { ids, toggle } = useBookmarks();

  // Follows the live bookmark ids: add a bookmark anywhere and it shows up here at once
  // (with a loading card for a moment if its details are still arriving).
  const { items, count, ready, error, retry } = useBookmarkedPlants({ userId: profile.id, ids });

  // cards glide into place when one is added or removed
  const gridRef = useRef(null);
  useFlipGrid(gridRef, items.map((i) => `${i.id}${i.leaving ? '!' : ''}`).join(','));

  return (
    <div className="bm-page">

      {error && (
        <p className="bm-error" role="alert">
          <span>{error}</span>
          <button type="button" className="bm-retry" onClick={retry}>Try again</button>
        </p>
      )}

      {!ready ? (
        <>
          <p className="bm-count bm-count-loading" role="status">Loading your bookmarks…</p>
          <div className="plant-grid" aria-busy="true">
            {Array.from({ length: 4 }, (_, i) => <PlantCardPending key={i} />)}
          </div>
        </>
      ) : (
        <>
          <p className="bm-count" aria-live="polite">
            <Bookmark size={16} strokeWidth={2.25} aria-hidden="true" />
            <span>
              <span className="bm-num" key={count}>{count}</span>{' '}
              {count === 1 ? 'specimen' : 'specimens'} bookmarked
            </span>
          </p>

          {items.length === 0 && !error ? (
            <div className="bm-empty">
              <span className="bm-empty-icon" aria-hidden="true"><Bookmark size={30} strokeWidth={2} /></span>
              <div className="bm-empty-text">
                <p>You haven't bookmarked any plants yet.</p>
                <small>Tap the bookmark on any plant to keep it here.</small>
                <Link to="/dashboard" className="bm-browse">Browse specimens</Link>
              </div>
            </div>
          ) : (
            <div className="plant-grid" ref={gridRef}>
              {items.map(({ id, plant, leaving }) =>
                plant ? (
                  <div
                    key={id}
                    className={`bm-slot${leaving ? ' bm-leaving' : ''}`}
                    data-flip={id}
                    aria-hidden={leaving ? 'true' : undefined}
                  >
                    <PlantCard plant={plant} saved={ids.has(id)} onToggleSave={toggle} />
                  </div>
                ) : (
                  <PlantCardPending key={id} />
                ),
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}