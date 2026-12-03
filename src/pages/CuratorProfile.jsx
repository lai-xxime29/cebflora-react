import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { monthYear, photosOf } from '../lib/plants';
import '../styles/curator.css';

const PREVIEW_COUNT = 2;

const fmtDate = (value) =>
  value
    ? new Date(value).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })
    : '';

const joinParts = (parts, sep) => parts.filter(Boolean).join(sep);

function Card({ title, className = '', children }) {
  return (
    <section className={`cp-card ${className}`}>
      <h2 className="cp-card-title">{title}</h2>
      {children}
    </section>
  );
}

function Stat({ value, label }) {
  return (
    <div className="cp-stat">
      <strong>{value}</strong>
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
  const [verified, setVerified] = useState({ count: 0, rows: [] });
  const [state, setState] = useState('loading'); // loading | ready | missing | error
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    setShowAll(false);

    (async () => {
      const [prof, made, checked, app] = await Promise.all([
        supabase.from('profiles').select('id, full_name, email, role, avatar_url, created_at').eq('id', id).maybeSingle(),
        supabase
          .from('plants')
          .select('id, scientific_name, local_name, family, created_at, updated_at, plant_media(*)')
          .eq('created_by', id)
          .eq('status', 'published')
          .order('created_at', { ascending: false }),
        supabase
          .from('plants')
          .select('id, scientific_name, verified_at', { count: 'exact' })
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
      setVerified({ count: checked.count ?? 0, rows: checked.data ?? [] });
      setState('ready');
    })();

    return () => { cancelled = true; };
  }, [id]);

  const stats = useMemo(() => {
    const families = new Set(published.map((p) => p.family).filter(Boolean));
    const first = published.length
      ? Math.min(...published.map((p) => new Date(p.created_at).getFullYear()))
      : null;
    return { families: families.size, since: first };
  }, [published]);

  // Recent activity is built from the plants themselves (no extra table needed).
  const activity = useMemo(() => {
    const events = [];
    published.forEach((p) => {
      events.push({ at: p.created_at, text: `Published ${p.scientific_name}` });
      const edited = new Date(p.updated_at) - new Date(p.created_at) > 24 * 60 * 60 * 1000;
      if (edited) events.push({ at: p.updated_at, text: `Updated ${p.scientific_name}` });
    });
    verified.rows.forEach((p) => {
      if (p.verified_at) events.push({ at: p.verified_at, text: `Verified ${p.scientific_name}` });
    });
    return events.sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 3);
  }, [published, verified.rows]);

  if (state === 'loading') return <p className="muted-note">Loading…</p>;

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

  const name = curator.full_name;
  const affiliation = application?.affiliation;
  const subtitle = joinParts([affiliation, `Member since ${monthYear(curator.created_at)}`], ' · ');
  const isVerifiedCurator = curator.role === 'curator' || Boolean(application);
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

      {/* ---------- header ---------- */}
      <header className="cp-card cp-header">
        <div className="cp-avatar">
          {curator.avatar_url && <img src={curator.avatar_url} alt={name} />}
        </div>

        <div className="cp-header-info">
          <div className="cp-name-row">
            <h1>{name}</h1>
            {isVerifiedCurator && <span className="cp-verified">✓ Verified Curator</span>}
          </div>
          {subtitle && <p className="cp-subtitle">{subtitle}</p>}
          {curator.email ? (
            <a className="cp-contact-btn" href={`mailto:${curator.email}`}>Contact</a>
          ) : (
            <button type="button" className="cp-contact-btn" disabled>Contact</button>
          )}
        </div>
      </header>

      {/* ---------- stats ---------- */}
      <div className="cp-stats">
        <Stat value={published.length} label="Records published" />
        <Stat value={verified.count} label="Records verified" />
        <Stat value={stats.families} label="Plant families covered" />
        <Stat value={stats.since ?? '—'} label="Publishing since" />
      </div>

      {/* ---------- about / contacts / credentials ---------- */}
      <div className="cp-info-row">
        <Card title="About">
          <p>{about}</p>
        </Card>

        <Card title="Contacts">
          <ul className="cp-lines">
            {curator.email
              ? <li><a href={`mailto:${curator.email}`}>{curator.email}</a></li>
              : <li className="empty-text">Not provided yet.</li>}
          </ul>
        </Card>

        <Card title="Credentials">
          <ul className="cp-lines">
            <li>Affiliation: {affiliation || '—'}</li>
            <li>Role: {curator.role ? curator.role.charAt(0).toUpperCase() + curator.role.slice(1) : '—'}</li>
            <li>Verified by Platform on: {fmtDate(application?.reviewed_at) || '—'}</li>
          </ul>
        </Card>
      </div>

      {/* ---------- records / recent activity ---------- */}
      <div className="cp-bottom-row">
        <section className="cp-card cp-records">
          <div className="cp-records-head">
            <h2 className="cp-card-title">Records</h2>
            <span className="cp-pill">Published</span>
          </div>

          {published.length === 0 ? (
            <p className="empty-text">No published records yet.</p>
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
                    <Link className="cp-link" to={`/plants/${p.id}`}>View Record</Link>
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

        <Card title="Recent Activity" className="cp-activity">
          {activity.length === 0 ? (
            <p className="empty-text">No activity yet.</p>
          ) : (
            <ul className="cp-lines">
              {activity.map((a, i) => (
                <li key={i}>{fmtDate(a.at)} • {a.text}</li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}