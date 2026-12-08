import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Landmark, Mail, ShieldCheck, User } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { monthYear, photosOf } from '../lib/plants';
import useCountUp from '../lib/useCountUp';
import '../styles/curator.css';

const PREVIEW_COUNT = 2;

// Ignore a repeat visit to the same profile within this window (guards against
// double-fired effects and rapid back/forward clicks inflating the counter).
const VISIT_COOLDOWN_MS = 3000;
const recentVisits = new Map();

const fmtDate = (value) =>
  value
    ? new Date(value).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })
    : '';

const joinParts = (parts, sep) => parts.filter(Boolean).join(sep);

// Same check the Community page uses, so a bad avatar value never shows a broken image.
const hasImage = (url) => Boolean(url) && /^(https?:|\/|data:)/.test(String(url));

// profiles.profile_views is added by profile_views.sql; fall back if it isn't there yet.
const PROFILE_SELECTS = [
  'id, full_name, email, role, avatar_url, created_at, profile_views',
  'id, full_name, email, role, avatar_url, created_at',
];

async function fetchProfile(id) {
  let result;
  for (const columns of PROFILE_SELECTS) {
    result = await supabase.from('profiles').select(columns).eq('id', id).maybeSingle();
    if (!result.error) break;
    console.warn('Profile query failed, retrying with fewer columns:', result.error.message);
  }
  return result;
}

// Verified-curator badge (the supplied SVG, without its white background square).
function VerifiedIcon() {
  return (
    <svg viewBox="0.4 0 206.2 206.2" aria-hidden="true" focusable="false">
      <circle cx="103.5" cy="103.1" r="103.1" fill="#669933" />
      <g fill="#fff">
        <path d="M 81.7 123.9 C 79.1 121.4 76.1 119 72.4 117 C 49.2 104.2 42.9 102.6 34.4 82.6 C 25.9 62.6 16.6 64 16.6 64 C 16.6 64 47.7 52.7 68.1 65 C 77 70.4 82.8 78.9 86.4 87.6 C 85 94 83.9 100.4 83.1 106.9 C 74.8 96.8 60.5 81.2 49.2 77.1 C 49.2 77.1 70.9 92.6 82.8 109.8 C 82.3 114.6 81.9 119.3 81.7 123.9 Z M 81.7 123.9 " />
        <path d="M 92.2 205.8 C 92.2 205.8 84.5 165 116.8 138.8 C 149 112.6 158.3 108.4 165.9 75.3 C 173.6 42.1 188.3 41.7 188.3 41.7 C 188.3 41.7 137.2 32.8 109.1 57.4 C 81 82 82 127.6 89 142 C 89 142 116.8 85.2 141.7 70.8 C 141.7 70.8 100.8 112.6 93.1 146.8 C 85.5 180.9 89.5 193.4 92.2 205.8 Z M 92.2 205.8 " />
        <path d="M 83.6 164.6 C 83.6 164.6 82.7 153 72 148.3 C 61.4 143.6 58.6 143.2 54.1 134.8 C 49.7 126.4 45.7 127.4 45.7 127.4 C 45.7 127.4 58.8 121.2 68.2 125.8 C 77.6 130.4 80.6 142.8 79.8 147.2 C 79.8 147.2 68.1 133.9 60.4 131.8 C 60.4 131.8 74.4 140.1 79 148.8 C 83.6 157.4 83.4 161.1 83.6 164.6 Z M 83.6 164.6 " />
      </g>
    </svg>
  );
}

// Sky, cloud and hill shown when a curator has no photo.
function DefaultAvatar() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="cpSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b6dff9" />
          <stop offset="1" stopColor="#f1f9fe" />
        </linearGradient>
      </defs>
      <rect width="100" height="100" fill="url(#cpSky)" />
      <g fill="#fff">
        <circle cx="30" cy="27" r="9" />
        <circle cx="43" cy="21" r="12" />
        <circle cx="56" cy="28" r="9" />
        <rect x="29" y="27" width="28" height="10" rx="5" />
      </g>
      <ellipse cx="64" cy="96" rx="74" ry="38" fill="#9db300" />
      <ellipse cx="18" cy="104" rx="62" ry="26" fill="#7e9500" />
    </svg>
  );
}

function Stat({ value, label }) {
  const shown = useCountUp(value);
  return (
    <div className="cp-stat">
      <strong>{Number(shown || 0).toLocaleString('en-US')}</strong>
      <span>{label}</span>
    </div>
  );
}

export default function CuratorProfile() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [curator, setCurator] = useState(null);
  const [application, setApplication] = useState(null); // latest approved curator_applications row
  const [published, setPublished] = useState([]);
  const [verifiedRows, setVerifiedRows] = useState([]);
  const [state, setState] = useState('loading'); // loading | ready | missing | error
  const [showAll, setShowAll] = useState(false);
  const [tab, setTab] = useState('intro'); // intro | about

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    setShowAll(false);
    setTab('intro');

    (async () => {
      const [prof, made, checked, app] = await Promise.all([
        fetchProfile(id),
        supabase
          .from('plants')
          .select('*, plant_media(*)')
          .eq('created_by', id)
          .eq('status', 'published')
          .order('created_at', { ascending: false }),
        supabase
          .from('plants')
          .select('id, scientific_name, verified_at')
          .eq('verified_by', id)
          .order('verified_at', { ascending: false }),
        supabase
          .from('curator_applications')
          .select('affiliation, status, reviewed_at')
          .eq('user_id', id)
          .eq('status', 'approved')
          .order('reviewed_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      if (cancelled) return;

      // Non-critical: if RLS hides the application, the page still renders.
      if (app.error) console.error(app.error);

      const failure = prof.error || made.error || checked.error;
      if (failure) { console.error(failure); setState('error'); return; }
      if (!prof.data) { setState('missing'); return; }

      setCurator(prof.data);
      setApplication(app.data ?? null);
      setPublished(made.data ?? []);
      setVerifiedRows(checked.data ?? []);
      setState('ready');

      // Count this visit. The database function does the +1 atomically, and the
      // Community page reads the same counter, so both pages always agree.
      const lastVisit = recentVisits.get(id) || 0;
      if (Date.now() - lastVisit > VISIT_COOLDOWN_MS) {
        recentVisits.set(id, Date.now());
        const { error } = await supabase.rpc('increment_profile_views', { curator_id: id });
        if (error) {
          console.warn('Could not record this profile view (has profile_views.sql been run?):', error.message);
        }
      }
    })();

    return () => { cancelled = true; };
  }, [id]);

  const stats = useMemo(() => {
    const families = new Set(published.map((p) => p.family).filter(Boolean));
    const times = published.map((p) => new Date(p.created_at).getTime()).filter(Number.isFinite);
    const since = times.length ? new Date(Math.min(...times)).toISOString() : null;
    return { families: families.size, since };
  }, [published]);

  // Recent activity is built from the plants themselves (no extra table needed).
  const activity = useMemo(() => {
    const events = [];
    published.forEach((p) => {
      events.push({ at: p.created_at, text: `Published ${p.scientific_name}` });
      const edited = new Date(p.updated_at) - new Date(p.created_at) > 24 * 60 * 60 * 1000;
      if (edited) events.push({ at: p.updated_at, text: `Updated ${p.scientific_name}` });
    });
    verifiedRows.forEach((p) => {
      if (p.verified_at) events.push({ at: p.verified_at, text: `Verified ${p.scientific_name}` });
    });
    return events.sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 3);
  }, [published, verifiedRows]);

  if (state === 'loading') {
    return (
      <div className="curator" role="status" aria-live="polite">
        <span className="cp-sr">Loading profile…</span>
        <div className="cp-sk cp-sk-hero" aria-hidden="true" />
        <div className="cp-bottom-row" aria-hidden="true">
          <div className="cp-sk cp-sk-block" />
          <div className="cp-sk cp-sk-block" />
        </div>
      </div>
    );
  }

  if (state !== 'ready') {
    return (
      <>
        <button type="button" className="circle-btn" aria-label="Go back" onClick={() => navigate(-1)}>
          <ArrowLeft size={22} />
        </button>
        <p className="muted-note" style={{ marginTop: 24 }}>
          {state === 'missing'
            ? 'This curator could not be found.'
            : 'Something went wrong loading this profile. Please try again.'}
        </p>
      </>
    );
  }

  const name = curator.full_name || 'Unnamed member';
  const affiliation = application?.affiliation;
  const subtitle = joinParts(
    [stats.since && `Publishing since ${monthYear(stats.since)}`, `Member since ${monthYear(curator.created_at)}`],
    ' | ',
  );
  const isVerifiedCurator = curator.role === 'curator' || Boolean(application);
  const roleLabel = curator.role ? curator.role.charAt(0).toUpperCase() + curator.role.slice(1) : 'None';
  const about = joinParts(
    [
      `${name} contributes to the platform as a curator${affiliation ? ` at ${affiliation}` : ''}.`,
      published.length
        ? `${published.length} published ${published.length === 1 ? 'record' : 'records'} across ${stats.families} plant ${stats.families === 1 ? 'family' : 'families'}.`
        : '',
    ],
    ' ',
  );
  const rows = showAll ? published : published.slice(0, PREVIEW_COUNT);

  return (
    <div className="curator">
      <button type="button" className="circle-btn cp-back" aria-label="Go back" onClick={() => navigate(-1)}>
        <ArrowLeft size={22} />
      </button>

      {/* ---------- header, stats and details ---------- */}
      <section className="cp-card cp-hero" aria-label={`${name}'s profile`}>
        <header className="cp-top">
          <div className="cp-avatar">
            {hasImage(curator.avatar_url) ? <img src={curator.avatar_url} alt="" /> : <DefaultAvatar />}
          </div>

          <div className="cp-header-info">
            <div className="cp-name-row">
              <h1>{name}</h1>
              {isVerifiedCurator && (
                <span className="cp-badge" role="img" aria-label="Verified curator" title="Verified curator">
                  <VerifiedIcon />
                </span>
              )}
            </div>
            {subtitle && <p className="cp-subtitle">{subtitle}</p>}
          </div>

          {curator.email ? (
            <a className="cp-contact-btn" href={`mailto:${curator.email}`}>Contact</a>
          ) : (
            <button type="button" className="cp-contact-btn" disabled>Contact</button>
          )}
        </header>

        <div className="cp-stats">
          <Stat value={published.length} label="Records published" />
          <Stat value={stats.families} label="Plant families covered" />
        </div>

        <div className="cp-details">
          <div className="cp-details-nav">
            <h2 className="cp-details-title">Details</h2>
            <div className="cp-tabs" role="tablist" aria-label="Profile details">
              <button
                type="button"
                role="tab"
                id="cp-tab-intro"
                aria-selected={tab === 'intro'}
                aria-controls="cp-panel"
                className={`cp-tab${tab === 'intro' ? ' active' : ''}`}
                onClick={() => setTab('intro')}
              >
                Introduction
              </button>
              <button
                type="button"
                role="tab"
                id="cp-tab-about"
                aria-selected={tab === 'about'}
                aria-controls="cp-panel"
                className={`cp-tab${tab === 'about' ? ' active' : ''}`}
                onClick={() => setTab('about')}
              >
                About User
              </button>
            </div>
          </div>

          <div className="cp-panel" id="cp-panel" role="tabpanel" aria-labelledby={`cp-tab-${tab}`} key={tab}>
            {tab === 'intro' ? (
              <>
                <h3 className="cp-panel-title">Bio</h3>
                <p>{about}</p>
              </>
            ) : (
              <ul className="cp-facts">
                <li>
                  <Landmark aria-hidden="true" strokeWidth={1.75} />
                  <span>Affiliation: {affiliation || 'None'}</span>
                </li>
                <li>
                  <User aria-hidden="true" strokeWidth={1.75} />
                  <span>Role: {roleLabel}</span>
                </li>
                <li>
                  <ShieldCheck aria-hidden="true" strokeWidth={1.75} />
                  <span>Verified by Platform on: {fmtDate(application?.reviewed_at) || 'None'}</span>
                </li>
                <li>
                  <Mail aria-hidden="true" strokeWidth={1.75} />
                  {curator.email
                    ? <a href={`mailto:${curator.email}`}>{curator.email}</a>
                    : <span>None</span>}
                </li>
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* ---------- records / recent activity ---------- */}
      <div className="cp-bottom-row">
        <section className="cp-card cp-records" aria-labelledby="cp-records-title">
          <div className="cp-records-head">
            <h2 className="cp-card-title" id="cp-records-title">Records</h2>
            <span className="cp-pill">Published</span>
          </div>

          {published.length === 0 ? (
            <p className="empty-text cp-empty">No published records yet.</p>
          ) : (
            <ul className="cp-record-list">
              {rows.map((p) => {
                const thumb = photosOf(p)[0]?.url;
                return (
                  <li key={p.id} className="cp-record">
                    <div className="cp-thumb">{thumb && <img src={thumb} alt="" />}</div>
                    <div className="cp-record-text">
                      <strong>{p.scientific_name}</strong>
                      <span>{joinParts([p.local_name, p.family], ' • ')}</span>
                    </div>
                    <Link
                      className="cp-link cp-record-link"
                      to={`/plants/${p.id}`}
                      aria-label={`View record: ${p.scientific_name}`}
                    >
                      View <span className="cp-hide-sm">Record</span> <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}

          {published.length > PREVIEW_COUNT && (
            <button type="button" className="cp-link cp-see-all" onClick={() => setShowAll((v) => !v)}>
              {showAll ? 'Show fewer records' : 'See all records'}
            </button>
          )}
        </section>

        <section className="cp-card cp-activity" aria-labelledby="cp-activity-title">
          <h2 className="cp-card-title" id="cp-activity-title">Recent Activity</h2>
          {activity.length === 0 ? (
            <p className="empty-text cp-empty">No activity yet.</p>
          ) : (
            <ul className="cp-timeline">
              {activity.map((a) => (
                <li key={`${a.at}-${a.text}`}>
                  <span>{a.text}</span>
                  <time dateTime={a.at}>{fmtDate(a.at)}</time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
