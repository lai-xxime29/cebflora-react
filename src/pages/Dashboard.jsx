import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Leaf } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../context/AuthContext';
import useBookmarks from '../lib/useBookmarks';
import useBookmarkedPlants from '../lib/useBookmarkedPlants';
import useFlipGrid from '../lib/useFlipGrid';
import PlantCard from '../components/PlantCard';
import PlantCardPending from '../components/PlantCardPending';
import SpecimenOfTheDay from '../components/SpecimenOfTheDay';
import { PlantGridSkeleton, SpecimenSkeleton } from '../components/Skeletons';
import { CARD_FIELDS, SPECIMEN_FIELDS } from '../lib/plants';
import useSwipe from '../lib/useSwipe';
import '../styles/style.css';
import '../styles/dashboard.css';
import '../styles/bookmarks.css'; // .bm-error / .bm-retry for the saved-plants error line

const PAGE_SIZE = 8; // cards per page in "Continue where you left off"


export default function Dashboard() {
  
  const { profile } = useAuth();
  const navigate = useNavigate();
  const { ids: savedIds, toggle } = useBookmarks();
  // "Saved plants" follows the live bookmark ids, so a new bookmark shows up here immediately
  const bm = useBookmarkedPlants({ userId: profile.id, ids: savedIds, limit: 4 });
  // saved cards glide into place when one is added or removed
  const savedGridRef = useRef(null);
  useFlipGrid(savedGridRef, bm.items.map((i) => `${i.id}${i.leaving ? '!' : ''}`).join(','));

  const [specimens, setSpecimens] = useState([]);
  const [recents, setRecents] = useState([]);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function load() {
      // 1) the two specimens of the day (same two for everyone, all day)
      const picks = await supabase.rpc('specimens_of_the_day');
      if (picks.error) throw picks.error;
      const pickIds = (picks.data ?? []).map((p) => p.id);

      // 2) their details + the user's recent views, in parallel
      const [spec, rec] = await Promise.all([
        pickIds.length
          ? supabase.from('plants').select(SPECIMEN_FIELDS).in('id', pickIds)
          : Promise.resolve({ data: [] }),
        supabase.from('plant_views')
          .select(`viewed_at, plants(${CARD_FIELDS})`)
          .eq('user_id', profile.id)
          .order('viewed_at', { ascending: false })
          .limit(PAGE_SIZE * 3),
      ]);
      for (const r of [spec, rec]) if (r.error) throw r.error;

      if (cancelled) return;
      setSpecimens(pickIds.map((id) => spec.data.find((p) => p.id === id)).filter(Boolean));
      setRecents((rec.data ?? []).map((r) => r.plants).filter(Boolean));
    }

    load()
      .catch((e) => !cancelled && setError(e.message || 'Something went wrong loading your dashboard.'))
      .finally(() => !cancelled && setLoading(false));

    return () => { cancelled = true; };
  }, [profile.id, profile.role]);

  const pageCount = Math.ceil(recents.length / PAGE_SIZE);
  const visibleRecents = recents.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

  // swipe left = next page, swipe right = previous page (touch screens)
  const swipe = useSwipe({
    onLeft: () => setPage((p) => Math.min(p + 1, pageCount - 1)),
    onRight: () => setPage((p) => Math.max(p - 1, 0)),
  });

  return (
    <>
      <h1 className="welcome">
        <span>Nice to see you, {profile.first_name || 'Anonymous'}</span>
        <Leaf className="welcome-leaf" size={38} strokeWidth={1.75} aria-hidden="true" />
      </h1>

      {error && (
        <p className="error-banner">
          Could not load everything: {error}. If this mentions a missing function or column,
          run <code>sql/002_plants_update.sql</code> in Supabase.
        </p>
      )}

      {loading ? <SpecimenSkeleton /> : <SpecimenOfTheDay items={specimens} />}

      <div className="section-head">
        <h2 className="section-title">Continue where you left off</h2>
      </div>
      {loading ? (
        <PlantGridSkeleton count={4} />
      ) : recents.length === 0 ? (
        <p className="muted-note">Plants you open will show up here so you can pick up where you stopped.</p>
      ) : (
        <>
          <div className="swipe-area" {...swipe}>
            <div className="plant-grid" key={page}>
              {visibleRecents.map((p) => (
                <PlantCard key={p.id} plant={p} saved={savedIds.has(p.id)} onToggleSave={toggle} />
              ))}
            </div>
          </div>
          {pageCount > 1 && (
            <div className="dots">
              {Array.from({ length: pageCount }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  className={i === page ? 'active' : ''}
                  aria-label={`Page ${i + 1}`}
                  onClick={() => setPage(i)}
                />
              ))}
            </div>
          )}
        </>
      )}

      <div className="section-head">
        <h2 className="section-title">Saved plants</h2>
        <button type="button" className="circle-btn" aria-label="See all saved plants" onClick={() => navigate('/saved')}>
          <ArrowRight size={22} />
        </button>
      </div>
      {bm.error && (
        <p className="bm-error" role="alert">
          <span>Could not load your saved plants.</span>
          <button type="button" className="bm-retry" onClick={bm.retry}>Try again</button>
        </p>
      )}
      {loading || !bm.ready ? <PlantGridSkeleton count={4} /> : bm.items.length === 0 ? (
        !bm.error && <p className="muted-note">Tap the bookmark on any plant to keep it here.</p>
      ) : (
        <div className="plant-grid" ref={savedGridRef}>
          {bm.items.map(({ id, plant, leaving }) =>
            plant ? (
              <div
                key={id}
                className={`bm-slot${leaving ? ' bm-leaving' : ''}`}
                data-flip={id}
                aria-hidden={leaving ? 'true' : undefined}
              >
                <PlantCard plant={plant} saved={savedIds.has(id)} onToggleSave={toggle} />
              </div>
            ) : (
              <PlantCardPending key={id} />
            ),
          )}
        </div>
      )}

    </>
  );
}