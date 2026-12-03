import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import useBookmarks from '../lib/useBookmarks';
import FilterSelect from '../components/FilterSelect';
import PlantCard from '../components/PlantCard';
import TaxonPage from './TaxonPage';
import { BROWSE_FIELDS, RANKS, distinctOptions, samplePlants } from '../lib/taxonomy';
import '../styles/taxonomy.css';
import '../styles/taxonomy-ui.css';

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

const countOf = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function BrowseView() {
  const navigate = useNavigate();
  const { ids: savedIds, toggle } = useBookmarks();

  const [plants, setPlants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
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
        options: distinctOptions(plants, rank),
        preview: value ? matches.slice(0, 4) : samplePlants(plants, rank.column),
      };
    }),
    [plants, chosen],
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
      {loading && <p className="tx-note">Loading plants…</p>}
      {!loading && !error && plants.length === 0 && (
        <div className="tx-empty">No published plants yet. Check back soon.</div>
      )}

      {!loading && plants.length > 0 && rows.map(({ rank, value, total, options, preview }) => (
        <section className="tx-rank" key={rank.key} aria-label={rank.label}>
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
              <h2 className="tx-rank-title">{value || 'A few from each group'}</h2>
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

            {preview.length === 0 ? (
              <div className="tx-empty small">No specimens to preview here yet.</div>
            ) : (
              <div className="tx-cards taxon-cards">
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
