import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '../lib/supabaseClient'; // adjust if your export has another name
import '../styles/institution.css';
import citLogo from '../assets/images/sealnew-copy.svg';
import citCampus from '../assets/images/sunstar_2025-10-20_4pwzqq0c_CIT-U-campus.svg';

const PAGE_SIZE = 48;


const DEMO = {
  institution: {
    id: 'demo',
    name: 'Cebu Institute of Technology – University',
    location: 'N. Bacalso Avenue, Cebu City, Philippines',
    short_description:
      'Cebu Institute of Technology – University (CIT-U) is a private, non-sectarian university in Cebu City, known for its engineering, architecture and computer studies programs. Its main campus sits along N. Bacalso Avenue, where students and faculty take part in teaching, research and community projects, including documenting and caring for the plants found around Cebu.',
    website: 'https://cit.edu',
    logo_url: citLogo,
    cover_url: citCampus,
    created_at: '2025-06-01T00:00:00Z',
  },
  // No sample plants: the catalogue shows its empty message. Add plant objects here to preview cards.
  plants: [],
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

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

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export default function InstitutionProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  // go back one page; if the page was opened directly, fall back to Community
  const goBack = () => (window.history.length > 1 ? navigate(-1) : navigate('/curators'));
  // status: 'loading' | 'ready' | 'notfound' | 'error'
  const [state, setState] = useState({ status: 'loading' });

  useEffect(() => {
    const isMock = !id || id === 'demo';
    if (isMock) {
      setState({
        status: 'ready',
        institution: DEMO.institution,
        plants: DEMO.plants,
        plantCount: DEMO.plants.length,
      });
      return undefined;
    }

    let cancelled = false;
    setState({ status: 'loading' });

    (async () => {
      const [inst, plants] = await Promise.all([
        // The institution account: a curator/admin profile with an institution name
        supabase
          .from('profiles')
          .select(
            'id, avatar_url, created_at, institution_name, institution_location, institution_description, institution_website, institution_cover_url'
          )
          .eq('id', id)
          .not('institution_name', 'is', null)
          .in('role', ['curator', 'admin'])
          .maybeSingle(),

        // Plants that account has published
        supabase
          .from('plants')
          .select(
            'id, scientific_name, local_name, family, ecological_zone, plant_media(url, media_type)',
            { count: 'exact' }
          )
          .eq('status', 'published')
          .eq('created_by', id)
          .order('created_at', { ascending: false })
          .range(0, PAGE_SIZE - 1),
      ]);

      if (cancelled) return;
      if (inst.error?.code === '22P02' || (!inst.error && !inst.data)) {
        setState({ status: 'notfound' });
        return;
      }
      const failure = inst.error || plants.error;
      if (failure) {
        console.error('Institution page query failed:', failure);
        setState({ status: 'error', message: failure.message });
        return;
      }

      const row = inst.data;
      setState({
        status: 'ready',
        institution: {
          id: row.id,
          name: row.institution_name,
          location: row.institution_location,
          short_description: row.institution_description,
          website: row.institution_website,
          logo_url: row.avatar_url,
          cover_url: row.institution_cover_url,
          created_at: row.created_at,
        },
        plants: (plants.data ?? []).map((p) => ({
          ...p,
          image: p.plant_media?.find((m) => m.media_type === 'image')?.url ?? '',
        })),
        plantCount: plants.count ?? plants.data?.length ?? 0,
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [id]);

  const institution = state.status === 'ready' ? state.institution : null;

  return (
    <div className="ip-page">
      <button type="button" className="circle-btn ip-back" aria-label="Go back" onClick={goBack}>
        <ArrowLeft size={22} />
      </button>

      {state.status === 'loading' && (
        <p className="ip-state" role="status">Loading institution…</p>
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
            If this mentions a missing table or column, run institution-columns.sql in the
            Supabase SQL Editor. If it comes back empty, check the Row Level Security policies.
          </p>
        </div>
      )}

      {state.status === 'ready' && (
        <>
          <div className="ip-grid">
            {/* Left: logo and key facts */}
            <aside className="ip-summary">
              <div className="ip-logo">
                {institution.logo_url ? (
                  <img src={institution.logo_url} alt={`${institution.name} logo`} />
                ) : (
                  <span aria-hidden="true">{initialsOf(institution.name)}</span>
                )}
              </div>

              <h2 className="ip-name">{institution.name}</h2>
              {institution.location && <p className="ip-location">{institution.location}</p>}

              <dl className="ip-stats">
                <div>
                  <dt>Published plants</dt>
                  <dd>{state.plantCount}</dd>
                </div>
                <div>
                  <dt>On CebFlora since</dt>
                  <dd>{formatMonthYear(institution.created_at)}</dd>
                </div>
              </dl>

              {safeHttpUrl(institution.website) && (
                <a
                  className="ip-outline ip-block"
                  href={safeHttpUrl(institution.website)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Visit website
                </a>
              )}
            </aside>

            {/* Right: short information and the institution picture */}
            <section className="ip-details" aria-labelledby="ip-title">
              <h1 id="ip-title" className="ip-heading">Institution Profile</h1>

              <div className="ip-card">
                <h2 className="ip-card-title">About the institution</h2>

                <figure className="ip-cover">
                  {institution.cover_url ? (
                    <img src={institution.cover_url} alt={`${institution.name}`} />
                  ) : (
                    <div className="ip-cover-empty">No photo added yet</div>
                  )}
                </figure>

                <p className="ip-about">
                  {institution.short_description || 'This institution has not added a description yet.'}
                </p>
              </div>
            </section>
          </div>

          {/* Bottom: plants published by this institution */}
          <section className="ip-plants" aria-labelledby="ip-plants-title">
            <h2 id="ip-plants-title" className="ip-heading">Plant Catalogue</h2>

            {state.plants.length === 0 ? (
              <p className="ip-empty">There is no plant uploaded by this institution.</p>
            ) : (
              <>
                <ul className="ip-plant-grid">
                  {state.plants.map((plant) => (
                    <li key={plant.id}>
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
                          <span className="ip-tags">
                            <span>{plant.family}</span>
                            <span>{capitalize(plant.ecological_zone)}</span>
                          </span>
                        </div>
                      </Link>
                    </li>
                  ))}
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