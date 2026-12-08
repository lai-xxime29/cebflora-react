import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, Crown, Eye, Search, Shuffle, UserCheck, Users } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import useCountUp from '../lib/useCountUp';
import '../styles/community.css';
import citLogo from '../assets/images/sealnew-copy.svg';

const PODIUM_SIZE = 3; // the top 3 always get a podium card

// Placeholder shown in the Institutions tab until real institution accounts exist.
// It opens the demo institution page. Delete this block when you go live.
const DEMO_INSTITUTIONS = [
  {
    id: 'demo',
    isDemo: true,
    institution_name: 'Cebu Institute of Technology – University',
    institution_location: 'Cebu City, Philippines',
    institution_description:
      'A private, non-sectarian university in Cebu City, known for engineering, architecture and computer studies.',
    avatar_url: citLogo,
    created_at: '2025-06-01T00:00:00Z',
    plants: 0,
    views: 0,
    verified: 0,
  },
];

// Demo opens the existing /institution-profile route (placeholder data);
// real institutions open /institutions/:id.
const institutionPath = (inst) => (inst.isDemo ? '/institution-profile' : `/institutions/${inst.id}`);
const PAGE_SIZE = 9;

// Views live on the plants table. Different schemas name the column differently,
// so read whichever one exists instead of crashing on a missing column.
const viewsOf = (plant) => Number(plant.view_count ?? plant.views ?? plant.views_count ?? 0) || 0;

const fmt = (n) => Number(n || 0).toLocaleString('en-US');
const keyOf = (text) => String(text || '').trim().toLowerCase();

const SMALL_WORDS = new Set(['of', 'the', 'and', 'de', 'del', 'at', 'for']);
const initialsOf = (name) =>
  name
    .split(/\s+/)
    .filter((w) => w && !SMALL_WORDS.has(w.toLowerCase()))
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || '?';

// Same seed -> same order, so the list does not jump around on every re-render.
function shuffled(items, seed) {
  const a = [...items];
  let s = seed >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const yearOf = (iso) => (iso ? new Date(iso).getFullYear() : '—');
const dot = (...parts) => parts.filter(Boolean).join(' • ');

// profiles.profile_views is added by profile_views.sql. If it (or the institution
// columns) don't exist yet, fall back to fewer columns so the page still loads.
const PROFILE_SELECTS = [
  'id, full_name, role, avatar_url, created_at, institution_name, institution_location, profile_views',
  'id, full_name, role, avatar_url, created_at, institution_name, institution_location',
  'id, full_name, role, avatar_url, created_at, profile_views',
  'id, full_name, role, avatar_url, created_at',
];

async function fetchProfiles() {
  let result;
  for (const columns of PROFILE_SELECTS) {
    result = await supabase.from('profiles').select(columns);
    if (!result.error) break;
    console.warn('Profiles query failed, retrying with fewer columns:', result.error.message);
  }
  return result;
}

function CountUp({ value }) {
  return <>{fmt(useCountUp(value))}</>;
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

function Avatar({ person, className = '' }) {
  const hasImage = person.avatar_url && /^(https?:|\/|data:)/.test(String(person.avatar_url));
  return (
    <div className={`cm-avatar ${className}`} aria-hidden="true">
      {hasImage ? <img src={person.avatar_url} alt="" /> : <span>{initialsOf(person.name)}</span>}
    </div>
  );
}

function PodiumCard({ person, rank }) {
  return (
    <Link
      to={`/curators/${person.id}`}
      className={`cm-pod rank-${rank}`}
      aria-label={`Rank ${rank}: ${person.name}, ${fmt(person.views)} views. Open profile`}
    >
      {rank === 1 && (
        <span className="cm-pod-label">
          <Crown size={16} aria-hidden="true" /> Leading Curator
        </span>
      )}
      <div className="cm-pod-card">
        {rank !== 1 && <span className="cm-pod-rank">{rank}</span>}
        <Avatar person={person} className="cm-pod-avatar" />
        <strong className="cm-pod-name">{person.name}</strong>
        <span className="cm-pod-sub">{person.affiliation || 'Independent curator'}</span>
        <span className="cm-pod-views"><CountUp value={person.views} /></span>
        <span className="cm-pod-unit">views</span>
      </div>
    </Link>
  );
}

// Large card used in the "Platform Curators" directory
function PlatformCard({ to, avatar, logo = false, name, role, desc, chips, verified = true }) {
  const body = (
    <>
      <Avatar person={avatar} className={`cm-pc-avatar${logo ? ' cm-avatar-logo' : ''}`} />
      <div className="cm-pc-body">
        <div className="cm-pc-head">
          <h3 className="cm-pc-name">{name}</h3>
          {verified && (
            <span className="cm-badge" role="img" aria-label="Verified" title="Verified">
              <VerifiedIcon />
            </span>
          )}
        </div>
        <p className="cm-pc-role">{role}</p>
        <p className="cm-pc-desc">{desc}</p>
        <div className="cm-pc-foot">
          <ul className="cm-chips">
            {chips.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          {to && (
            <span className="cm-pc-go">
              View Profile <ArrowRight size={16} aria-hidden="true" />
            </span>
          )}
        </div>
      </div>
    </>
  );
  return to ? (
    <Link to={to} className="cm-pc" aria-label={`${name}. View profile`}>{body}</Link>
  ) : (
    <div className="cm-pc cm-pc-static">{body}</div>
  );
}

const curatorSubtitle = (p) => dot(`Curator since ${yearOf(p.created_at)}`, p.affiliation);

export default function Community() {
  const [data, setData] = useState({ profiles: [], plants: [], apps: [] });
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [errorMsg, setErrorMsg] = useState('');
  const [tab, setTab] = useState('curators'); // curators | institutions | members
  const [search, setSearch] = useState('');
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9));
  const [limit, setLimit] = useState(PAGE_SIZE);

  useEffect(() => {
    let cancelled = false;

    // `silent` refreshes keep the page on screen and never switch it to the error state.
    const load = async (silent) => {
      const [prof, plants, apps] = await Promise.all([
        fetchProfiles(),
        supabase.from('plants').select('*').eq('status', 'published'),
        supabase
          .from('curator_applications')
          .select('user_id, affiliation, reviewed_at')
          .eq('status', 'approved')
          .order('reviewed_at', { ascending: false }),
      ]);
      if (cancelled) return;

      // Applications are optional: if RLS hides them the page still works.
      if (apps.error) console.error(apps.error);
      const failure = prof.error || plants.error;
      if (failure) {
        console.error('Community query failed:', failure);
        if (!silent) {
          setErrorMsg(failure.message || 'Unknown error');
          setStatus('error');
        }
        return;
      }
      setData({ profiles: prof.data ?? [], plants: plants.data ?? [], apps: apps.data ?? [] });
      setStatus('ready');
    };

    load(false);

    // Coming back to this tab (e.g. after viewing a profile elsewhere) pulls fresh view counts.
    const onVisible = () => {
      if (document.visibilityState === 'visible') load(true);
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // records + views per author
  const perUser = useMemo(() => {
    const map = new Map();
    const ensure = (id) => {
      if (!map.has(id)) map.set(id, { plants: 0, views: 0, verified: 0, families: new Set() });
      return map.get(id);
    };
    data.plants.forEach((p) => {
      if (p.created_by) {
        const row = ensure(p.created_by);
        row.plants += 1;
        row.views += viewsOf(p);
        if (p.family) row.families.add(p.family);
      }
      if (p.verified_by) ensure(p.verified_by).verified += 1;
    });
    return map;
  }, [data.plants]);

  // latest approved affiliation per user (rows arrive newest first)
  const affiliationOf = useMemo(() => {
    const map = new Map();
    data.apps.forEach((a) => {
      if (a.affiliation && a.affiliation.trim() && !map.has(a.user_id)) map.set(a.user_id, a.affiliation.trim());
    });
    return map;
  }, [data.apps]);

  const approvedIds = useMemo(() => new Set(data.apps.map((a) => a.user_id)), [data.apps]);

  const people = useMemo(
    () =>
      data.profiles.map((p) => {
        const mine = perUser.get(p.id) || { plants: 0, views: 0, verified: 0, families: new Set() };
        return {
          ...p,
          verified: mine.verified,
          families: mine.families.size,
          name: p.full_name || 'Unnamed member',
          affiliation: affiliationOf.get(p.id) || '',
          plants: mine.plants,
          // a curator's views = views on their records + visits to their profile page
          views: mine.views + (Number(p.profile_views) || 0),
          isInstitution: Boolean(p.institution_name && p.institution_name.trim()),
          isCurator: p.role === 'curator' || p.role === 'admin' || approvedIds.has(p.id),
        };
      }),
    [data.profiles, perUser, affiliationOf, approvedIds],
  );

  // institution accounts have their own tab; people lists exclude them
  const curators = useMemo(() => people.filter((p) => p.isCurator && !p.isInstitution), [people]);
  const members = useMemo(() => people.filter((p) => !p.isCurator && !p.isInstitution), [people]);

  // Curators are ranked by views. The top 3 always appear on the podium, even with 0 views;
  // every other curator is listed in the directory below.
  const leaderboard = useMemo(
    () =>
      [...curators]
        .sort((a, b) => b.views - a.views || b.plants - a.plants || a.name.localeCompare(b.name))
        .slice(0, PODIUM_SIZE),
    [curators],
  );
  const topIds = useMemo(() => new Set(leaderboard.map((p) => p.id)), [leaderboard]);

  const institutions = useMemo(() => {
    const real = people.filter((p) => p.isInstitution);
    return real.length > 0 ? real : DEMO_INSTITUTIONS;
  }, [people]);

  const directory = useMemo(() => {
    const q = keyOf(search);
    if (tab === 'institutions') {
      return shuffled(institutions, seed).filter(
        (i) => !q || keyOf(i.institution_name).includes(q) || keyOf(i.institution_location).includes(q),
      );
    }
    const pool = tab === 'members' ? members : curators.filter((p) => !topIds.has(p.id));
    return shuffled(pool, seed).filter((p) => !q || keyOf(p.name).includes(q) || keyOf(p.affiliation).includes(q));
  }, [tab, search, seed, institutions, members, curators, topIds]);

  const visible = directory.slice(0, limit);

  const changeTab = (next) => { setTab(next); setLimit(PAGE_SIZE); };
  const reshuffle = () => { setSeed(Math.floor(Math.random() * 1e9)); setLimit(PAGE_SIZE); };
  const onSearch = (value) => { setSearch(value); setLimit(PAGE_SIZE); };

  if (status === 'loading') {
    return (
      <div className="community" role="status" aria-live="polite">
        <span className="cm-sr">Loading community…</span>
        <div className="cm-sk cm-sk-podium" aria-hidden="true" />
        <div className="cm-sk cm-sk-row" aria-hidden="true" />
        <div className="cm-sk cm-sk-row" aria-hidden="true" />
      </div>
    );
  }
  if (status === 'error') {
    return (
      <div className="muted-note" role="alert">
        <p>We couldn’t load the community. Refresh the page, or check the details below.</p>
        {errorMsg && <p style={{ marginTop: 8, fontSize: '0.85rem' }}>Details: {errorMsg}</p>}
      </div>
    );
  }

  const podium = [
    leaderboard[1] && { person: leaderboard[1], rank: 2 },
    leaderboard[0] && { person: leaderboard[0], rank: 1 },
    leaderboard[2] && { person: leaderboard[2], rank: 3 },
  ].filter(Boolean);

  const tabs = [
    { id: 'curators', label: 'Curators', Icon: UserCheck, count: curators.length - leaderboard.length },
    { id: 'institutions', label: 'Institutions', Icon: Building2, count: institutions.length },
    { id: 'members', label: 'Members', Icon: Users, count: members.length },
  ];

  return (
    <div className="community">
      {/* ---------- leaderboard ---------- */}
      <section aria-labelledby="cm-lb-title">
        <h2 id="cm-lb-title" className="cm-heading">
          <Eye size={18} aria-hidden="true" /> Most viewed curators
        </h2>

        {leaderboard.length === 0 ? (
          <p className="cm-empty">No curators to rank yet. Rankings appear once curators join and their records get views.</p>
        ) : (
          <>
            <div className="cm-podium">
              {podium.map(({ person, rank }) => (
                <PodiumCard key={person.id} person={person} rank={rank} />
              ))}
            </div>
          </>
        )}
      </section>

      {/* ---------- directory ---------- */}
      <section aria-labelledby="cm-dir-title" className="cm-directory">
        <h2 id="cm-dir-title" className="cm-dir-title">Cebflora’s Platform Curators</h2>
        <p className="cm-dir-sub">Trusted institutions and individuals who helped verify Cebflora’s records.</p>

        <div className="cm-toolbar">
          <div className="cm-tabs" role="tablist" aria-label="Community groups">
            {tabs.map(({ id, label, Icon, count }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={`cm-tab${tab === id ? ' active' : ''}`}
                onClick={() => changeTab(id)}
              >
                <Icon size={15} aria-hidden="true" />
                {label}
                <span className="cm-count">{Math.max(count, 0)}</span>
              </button>
            ))}
          </div>

          <div className="cm-tools">
            <label className="cm-filter">
              <Search size={15} aria-hidden="true" />
              <input
                type="text"
                value={search}
                placeholder={tab === 'institutions' ? 'Find an institution' : 'Find by name or institution'}
                aria-label="Filter the list"
                onChange={(e) => onSearch(e.target.value)}
              />
            </label>
            <button type="button" className="cm-shuffle" onClick={reshuffle} title="Show a different selection">
              <Shuffle size={15} aria-hidden="true" /> Shuffle
            </button>
          </div>
        </div>

        {visible.length === 0 ? (
          <p className="cm-empty">
            {search ? 'Nothing matches your search. Try a different name.' : 'No one to show here yet.'}
          </p>
        ) : (
          <ul className="cm-cards">
            {visible.map((item) => (
              <li key={item.id}>
                {tab === 'institutions' ? (
                  <PlatformCard
                    to={institutionPath(item)}
                    avatar={{ name: item.institution_name, avatar_url: item.avatar_url }}
                    logo
                    name={item.institution_name}
                    role={dot('Institution', item.institution_location)}
                    desc={item.institution_description || 'Contributes published plant records to Cebflora.'}
                    chips={[
                      `${fmt(item.plants)} ${item.plants === 1 ? 'specimen' : 'specimens'} published`,
                      ...(item.verified > 0 ? [`${fmt(item.verified)} specimens verified`] : []),
                      `Since ${yearOf(item.created_at)}`,
                    ]}
                  />
                ) : tab === 'members' ? (
                  <PlatformCard
                    to={`/users/${item.id}`}
                    avatar={item}
                    verified={false}
                    name={item.name}
                    role="Community member"
                    desc="Explores and saves plant records on Cebflora."
                    chips={[`Since ${yearOf(item.created_at)}`]}
                  />
                ) : (
                  <PlatformCard
                    to={`/curators/${item.id}`}
                    avatar={item}
                    name={item.name}
                    role={item.affiliation || 'Independent curator'}
                    desc={
                      item.plants > 0
                        ? `Published ${item.plants} ${item.plants === 1 ? 'record' : 'records'} across ${item.families} plant ${item.families === 1 ? 'family' : 'families'}.`
                        : 'Contributes to Cebflora as a curator. No records published yet.'
                    }
                    chips={[
                      `${fmt(item.plants)} ${item.plants === 1 ? 'specimen' : 'specimens'} published`,
                      ...(item.verified > 0 ? [`${fmt(item.verified)} specimens verified`] : []),
                      `Since ${yearOf(item.created_at)}`,
                    ]}
                  />
                )}
              </li>
            ))}
          </ul>
        )}

        {directory.length > limit && (
          <button type="button" className="cm-more" onClick={() => setLimit((n) => n + PAGE_SIZE)}>
            Show more ({directory.length - limit} left)
          </button>
        )}
      </section>
    </div>
  );
}
