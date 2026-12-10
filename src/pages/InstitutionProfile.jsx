import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, CalendarDays, Leaf, MapPin, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabaseClient'; // adjust if your export has another name
import '../styles/institution.css';

const PAGE_SIZE = 48;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const formatMonthYear = (iso) =>
  iso ? new Date(iso).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : '—';

// The website is user-entered, so only allow http(s) links (blocks javascript: URLs)
const safeHttpUrl = (url) => {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
  } catch {
    return '';
  }
};

const SMALL_WORDS = new Set(['of', 'the', 'and', 'de', 'del', 'at', 'for']);

const initialsOf = (name) =>
  name
    .split(/\s+/)
    .filter((w) => w && !SMALL_WORDS.has(w.toLowerCase()))
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || '?';

// The first photo uploaded is the plant's main photo
const mainPhotoOf = (plant) =>
  (plant.plant_media ?? [])
    .filter((m) => m.media_type === 'image')
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))[0]?.url ?? '';

// Counts from 0 up to `target` once; skips the animation for reduced-motion users
function useCountUp(target, duration = 900) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    const reduce =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduce || !target || target < 1) {
      setValue(target || 0);
      return undefined;
    }

    let frame = 0;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return value;
}

// Loads the institution and its published plants.
// Returns the next page state: ready | notfound | error
async function fetchProfile(id) {
  try {
    const [inst, plants] = await Promise.all([
      // The institution itself (its own table, separate from user profiles)
      supabase
        .from('institutions')
        .select('id, name, location, description, website, logo_url, cover_url, created_at')
        .eq('id', id)
        .maybeSingle(),

      // Published plants assigned to that institution.
      // '*' keeps this working whatever the taxonomy columns are called (phylum, class, order...).
      supabase
        .from('plants')
        .select('*, plant_media(url, media_type, created_at)', { count: 'exact' })
        .eq('status', 'published')
        .eq('institution_id', id)
        .order('created_at', { ascending: false })
        .range(0, PAGE_SIZE - 1),
    ]);

    if (inst.error?.code === '22P02' || (!inst.error && !inst.data)) {
      return { status: 'notfound' };
    }
    const failure = inst.error || plants.error;
    if (failure) {
      console.error('Institution page query failed:', failure);
      return { status: 'error', message: failure.message };
    }

    const row = inst.data;
    return {
      status: 'ready',
      institution: {
        id: row.id,
        name: row.name,
        location: row.location,
        short_description: row.description,
        website: row.website,
        logo_url: row.logo_url,
        cover_url: row.cover_url,
        created_at: row.created_at,
      },
      plants: (plants.data ?? []).map((p) => ({ ...p, image: mainPhotoOf(p) })),
      plantCount: plants.count ?? plants.data?.length ?? 0,
    };
  } catch (err) {
    console.error('Institution page query failed:', err);
    return { status: 'error', message: err?.message || 'Something went wrong.' };
  }
}

// Shine-sweep placeholder rows for the plant list
function PlantSkeleton({ count }) {
  return (
    <ul className="ip-plant-list ip-plant-skeleton" aria-hidden="true">
      {Array.from({ length: count }, (_, n) => (
        <li key={n}>
          <div className="ip-sk ip-sk-plant" />
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export default function InstitutionProfile() {
  const { id } = useParams();
  // status: 'loading' | 'ready' | 'notfound' | 'error'
  const [state, setState] = useState({ status: 'loading' });
  // true while the page re-checks for changes (plants added, removed or edited in admin)
  const [refreshing, setRefreshing] = useState(false);
  const [refreshed, setRefreshed] = useState(false);
  const refreshRef = useRef(null);

  useEffect(() => {
    if (!id) {
      setState({ status: 'notfound' });
      return undefined;
    }

    let cancelled = false;
    let inflight = 0;
    let lastRun = 0;
    let debounce = 0;

    setState({ status: 'loading' });
    setRefreshing(false);
    setRefreshed(false);

    // initial: first load. immediate: show the loading state right away (Refresh button).
    // Otherwise it only shows if the check is slow (over 250 ms), so quick checks never flash.
    const run = async ({ initial = false, immediate = false } = {}) => {
      const ticket = ++inflight;
      lastRun = Date.now();
      let spin = 0;

      if (!initial) {
        if (immediate) {
          setRefreshing(true);
          setRefreshed(true);
        } else {
          spin = setTimeout(() => {
            if (!cancelled && ticket === inflight) {
              setRefreshing(true);
              setRefreshed(true);
            }
          }, 250);
        }
      }

      const [next] = await Promise.all([fetchProfile(id), immediate ? wait(450) : Promise.resolve()]);
      clearTimeout(spin);
      if (cancelled || ticket !== inflight) return; // a newer check took over

      setRefreshing(false);
      // a failed background check keeps the page the person is already looking at
      setState((prev) => (!initial && next.status === 'error' && prev.status === 'ready' ? prev : next));
    };

    refreshRef.current = () => run({ immediate: true });
    run({ initial: true });

    // Coming back to this tab or window re-checks the catalogue
    const soon = () => {
      if (Date.now() - lastRun > 1000) run();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') soon();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', soon);

    // Live updates: when a plant or this institution changes, re-check shortly after.
    // (Needs institutions-realtime.sql; without it the page still updates when you come back to it.)
    const queue = () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => run(), 800);
    };
    let channel = null;
    try {
      channel = supabase
        .channel(`institution-${id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'plants' }, queue)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'institutions', filter: `id=eq.${id}` }, queue)
        .subscribe();
    } catch (err) {
      console.warn('Live updates are unavailable:', err);
    }

    return () => {
      cancelled = true;
      refreshRef.current = null;
      clearTimeout(debounce);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', soon);
      if (channel) supabase.removeChannel(channel);
    };
  }, [id]);

  const institution = state.status === 'ready' ? state.institution : null;
  const websiteUrl = institution ? safeHttpUrl(institution.website) : '';
  const plantCountShown = useCountUp(state.status === 'ready' ? state.plantCount : 0);

  return (
    <div className="ip-page">
      {state.status === 'loading' && (
        <div className="ip-skeleton" role="status">
          <span className="ip-sr">Loading institution…</span>
          <div aria-hidden="true">
            <div className="ip-sk ip-sk-cover" />
            <div className="ip-sk-row">
              <div className="ip-sk ip-sk-logo" />
              <div className="ip-sk-lines">
                <div className="ip-sk ip-sk-line ip-sk-w60" />
                <div className="ip-sk ip-sk-line ip-sk-w40" />
              </div>
            </div>
            <div className="ip-sk-body">
              <div className="ip-sk ip-sk-card" />
              <div className="ip-sk-tiles">
                <div className="ip-sk ip-sk-tile" />
                <div className="ip-sk ip-sk-tile" />
              </div>
            </div>
            <div className="ip-sk ip-sk-head" />
            <PlantSkeleton count={3} />
          </div>
        </div>
      )}

      {state.status === 'notfound' && (
        <div className="ip-state" role="alert">
          <h1>Institution not found</h1>
          <p>This institution doesn’t exist, or the link is wrong.</p>
          <Link to="/curators" className="ip-outline">Back to Community</Link>
        </div>
      )}

      {state.status === 'error' && (
        <div className="ip-state" role="alert">
          <h1>Couldn’t load this institution</h1>
          <p>{state.message}</p>
          <p className="ip-state-hint">
            If this mentions a missing table or column, run institutions.sql in the
            Supabase SQL Editor. If it comes back empty, check the Row Level Security policies.
          </p>
        </div>
      )}

      {state.status === 'ready' && (
        <>
          {/* Hero: cover photo with the logo and name resting on its edge */}
          <header className="ip-hero">
            <div className="ip-cover">
              {institution.cover_url ? (
                <img src={institution.cover_url} alt={`Photo of ${institution.name}`} />
              ) : (
                <div className="ip-cover-empty" aria-hidden="true">
                  <Leaf size={56} strokeWidth={1.25} />
                  <span>No photo added yet</span>
                </div>
              )}
            </div>

            <div className="ip-hero-bar">
              <div className="ip-logo">
                {institution.logo_url ? (
                  <img src={institution.logo_url} alt={`${institution.name} logo`} />
                ) : (
                  <span aria-hidden="true">{initialsOf(institution.name)}</span>
                )}
              </div>

              <div className="ip-hero-text">
                <h1 className="ip-name">{institution.name}</h1>
                {institution.location && (
                  <p className="ip-location">
                    <MapPin size={16} aria-hidden="true" />
                    <span>{institution.location}</span>
                  </p>
                )}
              </div>

              {websiteUrl && (
                <a
                  className="ip-visit"
                  href={websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Visit website
                  <ArrowUpRight size={18} aria-hidden="true" />
                </a>
              )}
            </div>
          </header>

          {/* About + key facts */}
          <div className="ip-body">
            <section className="ip-card ip-about-card" aria-labelledby="ip-about-title">
              <h2 id="ip-about-title" className="ip-card-title">About the institution</h2>
              <p className="ip-about">
                {institution.short_description || 'This institution has not added a description yet.'}
              </p>
            </section>

            <aside className="ip-facts" aria-label="Key facts">
              <dl className="ip-stats">
                <div className="ip-stat">
                  <span className="ip-stat-icon" aria-hidden="true"><Leaf size={20} /></span>
                  <div>
                    <dt>Published plants</dt>
                    <dd>
                      <span aria-hidden="true">{plantCountShown}</span>
                      <span className="ip-sr">{state.plantCount}</span>
                    </dd>
                  </div>
                </div>
                <div className="ip-stat">
                  <span className="ip-stat-icon" aria-hidden="true"><CalendarDays size={20} /></span>
                  <div>
                    <dt>On CebFlora since</dt>
                    <dd>{formatMonthYear(institution.created_at)}</dd>
                  </div>
                </div>
              </dl>
            </aside>
          </div>

          {/* Bottom: plants published by this institution */}
          <section className="ip-plants" aria-labelledby="ip-plants-title" aria-busy={refreshing}>
            <div className="ip-plants-head">
              <h2 id="ip-plants-title" className="ip-heading">Plant Catalogue</h2>
              <span className="ip-count">{state.plantCount}</span>
              <button
                type="button"
                className="ip-refresh"
                aria-label="Refresh plant catalogue"
                title="Refresh"
                disabled={refreshing}
                onClick={() => refreshRef.current && refreshRef.current()}
              >
                <RefreshCw size={16} className={refreshing ? 'ip-spin' : ''} aria-hidden="true" />
              </button>
            </div>
            <p className="ip-sr" role="status" aria-live="polite">
              {refreshing ? 'Updating the plant catalogue…' : ''}
            </p>

            {refreshing ? (
              <PlantSkeleton count={Math.min(Math.max(state.plants.length, 3), 6)} />
            ) : state.plants.length === 0 ? (
              <div className="ip-empty">
                <Leaf size={28} strokeWidth={1.5} aria-hidden="true" />
                <p>There is no plant uploaded by this institution.</p>
              </div>
            ) : (
              <>
                <ul className={`ip-plant-list${refreshed ? ' ip-after-refresh' : ''}`}>
                  {state.plants.map((plant, i) => {
                    // Phylum to ecological zone. The columns are class_name / order_name
                    // ("class" and "order" are not column names in the plants table).
                    const tags = [
                      { rank: 'Phylum', label: plant.phylum },
                      { rank: 'Class', label: plant.class_name ?? plant.class },
                      { rank: 'Order', label: plant.order_name ?? plant.order },
                      { rank: 'Family', label: plant.family },
                      { rank: 'Ecological zone', label: capitalize(plant.ecological_zone) },
                    ].filter((t) => typeof t.label === 'string' && t.label.trim());
                    return (
                      <li key={plant.id} style={{ '--i': Math.min(i, 12) }}>
                        {/* Opens the plant's information page (the /plants/:id route) */}
                        <Link to={`/plants/${plant.id}`} className="ip-plant">
                          <div className="ip-plant-photo">
                            {plant.image ? (
                              <img src={plant.image} alt="" loading="lazy" />
                            ) : (
                              <span aria-hidden="true">🌿</span>
                            )}
                          </div>
                          <div className="ip-plant-body">
                            <strong>{plant.local_name || plant.scientific_name}</strong>
                            {plant.local_name && <em>{plant.scientific_name}</em>}
                            {tags.length > 0 && (
                              <span className="ip-tags">
                                {tags.map((tag) => (
                                  <span key={tag.rank} title={`${tag.rank}: ${tag.label}`}>{tag.label}</span>
                                ))}
                              </span>
                            )}
                          </div>
                          <ArrowRight className="ip-plant-go" size={22} aria-hidden="true" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                {state.plantCount > state.plants.length && (
                  <p className="ip-more">
                    Showing {state.plants.length} of {state.plantCount} plants.
                  </p>
                )}
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}