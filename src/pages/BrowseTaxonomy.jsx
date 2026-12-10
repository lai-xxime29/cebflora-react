import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import useBookmarks from '../lib/useBookmarks';
import FilterSelect from '../components/FilterSelect';
import PlantCard from '../components/PlantCard';
import TaxonPage from './TaxonPage';
import { BROWSE_FIELDS, RANKS, distinctOptions, samplePlants } from '../lib/taxonomy';
import { pickDefinition } from '../lib/taxonomyDefinitions';
import '../styles/taxonomy.css';

// Remembers the chosen filters for this browser tab, so coming back from a taxon page keeps them.
const STORAGE_KEY = 'cebflora.taxonomy.filters';

function loadChosen() {
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveChosen(chosen) {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(chosen));
  } catch {
    /* storage unavailable: filters just won't be remembered */
  }
}

// Shine-sweep placeholder card shown while the plants load
function SkeletonCard() {
  return (
    <div className="tx-skel-card">
      <div className="tx-sk tx-sk-photo" />
      <div className="tx-sk tx-sk-line w90" />
      <div className="tx-sk tx-sk-line w60" />
      <div className="tx-sk tx-sk-line w40" />
    </div>
  );
}

// Shine-sweep placeholder shaped like the rank panels
function BrowseSkeleton() {
  return (
    <div aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <section className="tx-rank" key={i} style={{ '--i': i }}>
          <div className="tx-rank-side">
            <div className="tx-sk tx-sk-dark tx-sk-label" />
            <div className="tx-sk tx-sk-dark tx-sk-select" />
            <div className="tx-sk tx-sk-dark tx-sk-line w60" />
          </div>
          <div className="tx-rank-main">
            <div className="tx-rank-head">
              <div className="tx-sk tx-sk-dark tx-sk-title" />
              <div className="tx-sk tx-sk-dark tx-sk-btn" />
            </div>
            <div className="tx-cards">
              {[0, 1, 2, 3].map((n) => <SkeletonCard key={n} />)}
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}

const countOf = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function BrowseView() {
  const navigate = useNavigate();
  const { ids: savedIds, toggle } = useBookmarks();

  const [plants, setPlants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [definitions, setDefinitions] = useState([]); // rows of taxonomy_definitions
  const [chosen, setChosen] = useState(loadChosen); // { family: 'Arecaceae', ... }  (missing = "All")

  useEffect(() => {
    let cancelled = false;
    // Published plants only. (Supabase returns at most 1000 rows per request.)
    supabase.from('plants')
      .select(BROWSE_FIELDS)
      .eq('status', 'published')
      .order('scientific_name')
      .limit(1000)
      .then(({ data, error: err }) => {
        if (cancelled) return;
        if (err) setError(err.message);
        else setPlants(data ?? []);
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  // Definitions of each group (shown when a group is chosen): taxonomy_definitions first,
  // then the older taxa table (same two places the taxon page reads). If this fails we just skip them.
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      supabase.from('taxonomy_definitions').select('rank, name, definition').limit(1000),
      supabase.from('taxa').select('rank, name, description').limit(1000),
    ]).then(([defs, taxa]) => {
      if (cancelled) return;
      const fromTaxa = (taxa.data ?? []).map((r) => ({ rank: r.rank, name: r.name, definition: r.description }));
      setDefinitions([...(defs.data ?? []), ...fromTaxa]);
    }).catch(() => { /* no definitions: the panels just show without them */ });
    return () => { cancelled = true; };
  }, []);

  // forget remembered filters that no longer match any published plant
  useEffect(() => {
    if (loading || plants.length === 0) return;
    setChosen((c) => {
      let changed = false;
      const next = {};
      for (const rank of RANKS) {
        const v = c[rank.key];
        if (!v) continue;
        if (plants.some((p) => p[rank.column] === v)) next[rank.key] = v;
        else changed = true;
      }
      return changed ? next : c;
    });
  }, [loading, plants]);

  useEffect(() => { saveChosen(chosen); }, [chosen]);

  // One row per rank: its options, its current choice and the plants to preview
  const rows = useMemo(
    () => RANKS.map((rank) => {
      const value = chosen[rank.key] ?? '';
      const matches = value ? plants.filter((p) => p[rank.column] === value) : plants;
      return {
        rank,
        value,
        total: matches.length,
        definition: value ? pickDefinition(definitions, rank, value) : '',
        options: distinctOptions(plants, rank),
        preview: value ? matches.slice(0, 4) : samplePlants(plants, rank.column),
      };
    }),
    [plants, chosen, definitions],
  );

  const activeCount = Object.keys(chosen).length;

  const pick = (rankKey) => (value) =>
    setChosen((c) => {
      const next = { ...c };
      if (value) next[rankKey] = value; else delete next[rankKey];
      return next;
    });

  // Opens the taxon page. It lives at /taxonomy?rank=family&value=Arecaceae, so it works
  // with the existing /taxonomy route and needs no extra route in the router.
  const seeAll = (rank, value) => {
    const qs = new URLSearchParams({ rank: rank.key });
    if (value) qs.set('value', value);
    navigate(`/taxonomy?${qs.toString()}`);
  };

  return (
    <div className="tx-page">
      <header className="tx-hero">
        <div>
          <h1 className="tx-title">Explore the collection</h1>
          <p className="tx-lead">
            Choose a group under any rank to preview its specimens, then press “See all” to open the full list.
          </p>
        </div>
        <button
          type="button"
          className="tx-btn tx-btn-primary"
          onClick={() => setChosen({})}
          disabled={activeCount === 0}
        >
          Clear filters{activeCount > 0 ? ` (${activeCount})` : ''}
        </button>
      </header>

      {error && <p className="tx-alert" role="alert">{error}</p>}
      {loading && (
        <>
          <p className="tx-note" role="status">Loading plants…</p>
          <BrowseSkeleton />
        </>
      )}
      {!loading && !error && plants.length === 0 && (
        <div className="tx-empty">No published plants yet. Check back soon.</div>
      )}

      {!loading && plants.length > 0 && rows.map(({ rank, value, total, options, preview, definition }, idx) => (
        <section className="tx-rank" key={rank.key} aria-label={rank.label} style={{ '--i': idx }}>
          <div className="tx-rank-side">
            <div className="taxon-filter tx-filter">
              <FilterSelect
                label={rank.label}
                value={value}
                onChange={pick(rank.key)}
                options={options}
                allLabel={rank.all}
                searchPlaceholder={rank.search}
              />
            </div>
            <p className="tx-rank-meta">
              {countOf(options.length, 'group', 'groups')} · {countOf(total, 'specimen', 'specimens')}
            </p>
          </div>

          <div className="tx-rank-main">
            <div className="tx-rank-head">
              <h2 className="tx-rank-title" key={value || 'all'}>{value || 'A few from each group'}</h2>
              <button
                type="button"
                className="tx-btn tx-btn-ghost tx-btn-small"
                aria-label={value ? `See every specimen in ${value}` : `See every plant by ${rank.label.toLowerCase()}`}
                onClick={() => seeAll(rank, value)}
              >
                {value ? 'See all in this group' : 'See all'}
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            </div>

            {definition && <p className="tx-rank-def">{definition}</p>}

            {preview.length === 0 ? (
              <div className="tx-empty small">No specimens to preview here yet.</div>
            ) : (
              <div className="tx-cards taxon-cards" key={value || 'all'}>
                {preview.map((p) => (
                  <PlantCard key={p.id} plant={p} saved={savedIds.has(p.id)} onToggleSave={toggle} />
                ))}
              </div>
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

// /taxonomy                          -> the browser above
// /taxonomy?rank=family&value=...    -> the taxon page (a full list for one group)
export default function BrowseTaxonomy() {
  const [params] = useSearchParams();
  return params.get('rank') ? <TaxonPage /> : <BrowseView />;
}