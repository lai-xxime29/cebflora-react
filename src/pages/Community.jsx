import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, Crown, Eye, Search, Shuffle, UserCheck, Users } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import '../styles/community.css';
import citLogo from '../assets/images/sealnew-copy.svg';

const LEADERBOARD_SIZE = 10;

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
        <span className="cm-pod-views">{fmt(person.views)}</span>
        <span className="cm-pod-unit">views</span>
      </div>
    </Link>
  );
}

// One row template used everywhere below the podium
function ProfileRow({ to, avatar, logo = false, title, subtitle, rank, views }) {
  const body = (
    <>
      {rank && <span className="cm-row-rank">{rank}</span>}
      <Avatar person={avatar} className={`cm-row-avatar${logo ? ' cm-avatar-logo' : ''}`} />
      <div className="cm-row-text">
        <strong>{title}</strong>
        <span>{subtitle}</span>
      </div>
      {views !== undefined && (
        <div className="cm-row-views">
          <strong>{fmt(views)}</strong>
          <span>views</span>
        </div>
      )}
      {to && <span className="cm-view-btn">View profile</span>}
    </>
  );
  return to ? (
    <Link to={to} className="cm-row" aria-label={`${title}. View profile`}>{body}</Link>
  ) : (
    <div className="cm-row cm-row-static">{body}</div>
  );
}

// Large card used in the "Platform Curators" directory
function PlatformCard({ to, avatar, logo = false, name, role, desc, chips, verified = true }) {
  const body = (
    <>
      {verified && <span className="cm-verified">✔ Verified</span>}
      <Avatar person={avatar} className={`cm-pc-avatar${logo ? ' cm-avatar-logo' : ''}`} />
      <div className="cm-pc-body">
        <h3 className="cm-pc-name">{name}</h3>
        <p className="cm-pc-role">{role}</p>
        <p className="cm-pc-desc">{desc}</p>
        <div className="cm-pc-foot">
          <ul className="cm-chips">
            {chips.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          {to && <span className="cm-pc-go">View profile</span>}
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
    (async () => {
      let [prof, plants, apps] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, full_name, role, avatar_url, created_at, institution_name, institution_location'),
        supabase.from('plants').select('*').eq('status', 'published'),
        supabase
          .from('curator_applications')
          .select('user_id, affiliation, reviewed_at')
          .eq('status', 'approved')
          .order('reviewed_at', { ascending: false }),
      ]);
      if (cancelled) return;

      // The institution columns may not exist yet: retry with the basic columns
      // so curators still load (the Institutions tab stays empty until they exist).
      if (prof.error) {
        console.warn('Profiles query with institution columns failed, retrying:', prof.error);
        prof = await supabase.from('profiles').select('id, full_name, role, avatar_url, created_at');
        if (cancelled) return;
      }

      // Applications are optional: if RLS hides them the page still works.
      if (apps.error) console.error(apps.error);
      const failure = prof.error || plants.error;
      if (failure) {
        console.error('Community query failed:', failure);
        setErrorMsg(failure.message || 'Unknown error');
        setStatus('error');
        return;
      }
      setData({ profiles: prof.data ?? [], plants: plants.data ?? [], apps: apps.data ?? [] });
      setStatus('ready');
    })();
    return () => { cancelled = true; };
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
          views: mine.views,
          isInstitution: Boolean(p.institution_name && p.institution_name.trim()),
          isCurator: p.role === 'curator' || p.role === 'admin' || approvedIds.has(p.id),
        };
      }),
    [data.profiles, perUser, affiliationOf, approvedIds],
  );

  // institution accounts have their own tab; people lists exclude them
  const curators = useMemo(() => people.filter((p) => p.isCurator && !p.isInstitution), [people]);
  const members = useMemo(() => people.filter((p) => !p.isCurator && !p.isInstitution), [people]);

  const leaderboard = useMemo(
    () =>
      curators
        .filter((p) => p.plants > 0)
        .sort((a, b) => b.views - a.views || b.plants - a.plants || a.name.localeCompare(b.name))
        .slice(0, LEADERBOARD_SIZE),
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

  if (status === 'loading') return <p className="muted-note">Loading community…</p>;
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
  const rest = leaderboard.slice(3);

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
          <Eye size={20} aria-hidden="true" /> Most viewed curators
        </h2>

        {leaderboard.length === 0 ? (
          <p className="cm-empty">No curator has published a record yet. Rankings appear once records get views.</p>
        ) : (
          <>
            <div className="cm-podium">
              {podium.map(({ person, rank }) => (
                <PodiumCard key={person.id} person={person} rank={rank} />
              ))}
            </div>

            {rest.length > 0 && (
              <>
                <h3 className="cm-subheading">Top {LEADERBOARD_SIZE}</h3>
                <ol className="cm-rows">
                  {rest.map((p, i) => (
                    <li key={p.id}>
                      <ProfileRow
                        to={`/curators/${p.id}`}
                        avatar={p}
                        title={p.name}
                        subtitle={curatorSubtitle(p)}
                        rank={i + 4}
                        views={p.views}
                      />
                    </li>
                  ))}
                </ol>
              </>
            )}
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
                <Icon size={16} aria-hidden="true" />
                {label}
                <span className="cm-count">{Math.max(count, 0)}</span>
              </button>
            ))}
          </div>

          <div className="cm-tools">
            <label className="cm-filter">
              <Search size={16} aria-hidden="true" />
              <input
                type="text"
                value={search}
                placeholder={tab === 'institutions' ? 'Find an institution' : 'Find by name or institution'}
                aria-label="Filter the list"
                onChange={(e) => onSearch(e.target.value)}
              />
            </label>
            <button type="button" className="cm-shuffle" onClick={reshuffle} title="Show a different selection">
              <Shuffle size={16} aria-hidden="true" /> Shuffle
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