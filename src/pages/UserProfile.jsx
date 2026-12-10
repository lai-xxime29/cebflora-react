import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Landmark, Mail, ShieldCheck, User } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { CARD_FIELDS, monthYear } from '../lib/plants';
import useBookmarks from '../lib/useBookmarks';
import PlantCard from '../components/PlantCard';
import '../styles/plants.css';
import '../styles/style.css';
import '../styles/dashboard.css';
import '../styles/curator.css';      // shared look: header, Details box, cards
import '../styles/userprofile.css';  // the few extra rules for the bookmarks box

// A member's public profile. It uses the same layout as the curator profile, but the
// "Records" box is replaced by the plants this member bookmarked, shown with the very same
// PlantCard + .plant-grid as "My Bookmarked Plants". There are no stats and no recent activity.

const PREVIEW_COUNT = 6;

const fmtDate = (value) =>
  value
    ? new Date(value).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' })
    : '';

const joinParts = (parts, sep) => parts.filter(Boolean).join(sep);

// Same check the Community page uses, so a bad avatar value never shows a broken image.
const hasImage = (url) => Boolean(url) && /^(https?:|\/|data:)/.test(String(url));

// profiles.about is the bio the member wrote. If that column can't be read, load the profile without it.
async function fetchMember(id) {
  const withAbout = await supabase
    .from('profiles')
    .select('id, full_name, email, role, avatar_url, created_at, about')
    .eq('id', id)
    .maybeSingle();
  if (!withAbout.error) return withAbout;
  console.warn('Profile query failed, retrying without the about column:', withAbout.error.message);
  return supabase
    .from('profiles')
    .select('id, full_name, email, role, avatar_url, created_at')
    .eq('id', id)
    .maybeSingle();
}

// Sky, cloud and hill shown when a member has no photo.
function DefaultAvatar() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="upSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b6dff9" />
          <stop offset="1" stopColor="#f1f9fe" />
        </linearGradient>
      </defs>
      <rect width="100" height="100" fill="url(#upSky)" />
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

export default function UserProfile() {
  const { id } = useParams();
  const navigate = useNavigate();

  // The heart on each card reflects the person VIEWING the page, not the profile's owner.
  const { ids: savedIds, toggle } = useBookmarks();

  const [member, setMember] = useState(null);
  const [application, setApplication] = useState(null); // latest approved curator_applications row, if any
  const [bookmarks, setBookmarks] = useState([]);
  const [bookmarksFailed, setBookmarksFailed] = useState(false);
  const [state, setState] = useState('loading'); // loading | ready | missing | error
  const [showAll, setShowAll] = useState(false);
  const [tab, setTab] = useState('intro'); // intro | about

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    setShowAll(false);
    setTab('intro');
    setBookmarksFailed(false);

    (async () => {
      const [prof, saved, app] = await Promise.all([
        fetchMember(id),
        supabase
          .from('bookmarks')
          .select(`created_at, plants!inner(${CARD_FIELDS}, status)`)
          .eq('user_id', id)
          .eq('plants.status', 'published')
          .order('created_at', { ascending: false }),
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

      if (prof.error) { console.error(prof.error); setState('error'); return; }
      if (!prof.data) { setState('missing'); return; }

      // Non-critical too: if the bookmarks can't be read, only that box shows a message.
      if (saved.error) {
        console.error(saved.error);
        setBookmarksFailed(true);
        setBookmarks([]);
      } else {
        setBookmarks((saved.data ?? []).map((r) => r.plants).filter(Boolean));
      }

      setMember(prof.data);
      setApplication(app.data ?? null);
      setState('ready');
    })();

    return () => { cancelled = true; };
  }, [id]);

  const rows = useMemo(
    () => (showAll ? bookmarks : bookmarks.slice(0, PREVIEW_COUNT)),
    [bookmarks, showAll],
  );

  if (state === 'loading') {
    return (
      <div className="curator up" role="status" aria-live="polite">
        <span className="cp-sr">Loading profile…</span>
        <div className="cp-sk up-sk-hero" aria-hidden="true" />
        <div className="cp-sk up-sk-block" aria-hidden="true" />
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
            ? 'This member could not be found.'
            : 'Something went wrong loading this profile. Please try again.'}
        </p>
      </>
    );
  }

  const name = member.full_name || 'Unnamed member';
  const affiliation = application?.affiliation;
  const count = bookmarks.length;
  const subtitle = `Member since ${monthYear(member.created_at)}`;
  // the bio the member wrote themselves; the generated summary below is only a fallback
  const aboutSaved = typeof member.about === 'string' ? member.about.trim() : '';
  const roleLabel = member.role ? member.role.charAt(0).toUpperCase() + member.role.slice(1) : 'None';
  const about = joinParts(
    [
      `${name} explores and saves plant records on Cebflora.`,
      count ? `${count} bookmarked ${count === 1 ? 'plant' : 'plants'}.` : '',
    ],
    ' ',
  );

  return (
    <div className="curator up">
      

      {/* ---------- header and details ---------- */}
      <section className="cp-card cp-hero" aria-label={`${name}'s profile`}>
        <header className="cp-top">
          <div className="cp-avatar">
            {hasImage(member.avatar_url) ? <img src={member.avatar_url} alt="" /> : <DefaultAvatar />}
          </div>

          <div className="cp-header-info">
            <div className="cp-name-row">
              <h1>{name}</h1>
            </div>
            <p className="cp-subtitle">{subtitle}</p>
          </div>

          {member.email ? (
            <a className="cp-contact-btn" href={`mailto:${member.email}`}>Contact</a>
          ) : (
            <button type="button" className="cp-contact-btn" disabled>Contact</button>
          )}
        </header>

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
                <p className="cp-about">{aboutSaved || about}</p>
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
                  {member.email
                    ? <a href={`mailto:${member.email}`}>{member.email}</a>
                    : <span>None</span>}
                </li>
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* ---------- bookmarked plants ---------- */}
      <section className="cp-card cp-records up-bookmarks" aria-labelledby="up-bm-title">
        <div className="cp-records-head">
          <h2 className="cp-card-title" id="up-bm-title">Bookmarked Plants</h2>
          {!bookmarksFailed && (
            <span className="cp-pill">
              {count} {count === 1 ? 'specimen' : 'specimens'}
            </span>
          )}
        </div>

        {bookmarksFailed ? (
          <p className="empty-text up-msg">Bookmarked plants couldn’t be loaded right now.</p>
        ) : count === 0 ? (
          <p className="empty-text up-msg">No bookmarked plants yet.</p>
        ) : (
          <div className="up-grid">
            <div className="plant-grid">
              {rows.map((p) => (
                <PlantCard key={p.id} plant={p} saved={savedIds.has(p.id)} onToggleSave={toggle} />
              ))}
            </div>
          </div>
        )}

        {!bookmarksFailed && count > PREVIEW_COUNT && (
          <button type="button" className="cp-link cp-see-all" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'Show fewer plants' : 'See all bookmarked plants'}
          </button>
        )}
      </section>
    </div>
  );
}