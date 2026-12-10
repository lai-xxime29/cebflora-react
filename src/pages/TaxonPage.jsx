import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Search } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import useBookmarks from '../lib/useBookmarks';
import PlantCard from '../components/PlantCard';
import FilterSelect from '../components/FilterSelect';
import { displayName } from '../lib/plants';
import { BROWSE_FIELDS, distinctOptions, plural, rankByKey, valueLabel } from '../lib/taxonomy';
import { pickDefinition } from '../lib/taxonomyDefinitions';
import '../styles/taxonomy.css';

// Shine-sweep placeholder card shown while the specimens load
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

function TaxonSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="tx-toolbar">
        <div className="tx-sk tx-sk-dark tx-sk-search" />
      </div>
      <div className="tx-grid">
        {[0, 1, 2, 3, 4, 5].map((n) => <SkeletonCard key={n} />)}
      </div>
    </div>
  );
}

// Works with either address style:
//   /taxonomy?rank=family&value=Arecaceae   (what Browse Taxonomy opens)
//   /taxonomy/family/Arecaceae              (if your router still has that route)
// Without a value it lists every plant, with the rank's "All ..." title.
export default function TaxonPage() {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const rankKey = params.rank ?? searchParams.get('rank') ?? '';
  const value = params.value ?? searchParams.get('value') ?? '';
  const rank = Object.prototype.hasOwnProperty.call(rankByKey, rankKey) ? rankByKey[rankKey] : undefined;

  const navigate = useNavigate();
  const { ids: savedIds, toggle } = useBookmarks();

  const [plants, setPlants] = useState([]);
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [order, setOrder] = useState('az'); // az | za (by name)
  const [options, setOptions] = useState([]); // every group of this rank, for the switcher

  useEffect(() => {
    if (!rank) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    setDescription('');
    setFilter('');

    let query = supabase.from('plants')
      .select(BROWSE_FIELDS)
      .eq('status', 'published')
      .order('scientific_name');
    if (value) query = query.eq(rank.column, value);

    query.then(({ data, error: err }) => {
      if (cancelled) return;
      if (err) setError(err.message);
      else setPlants(data ?? []);
      setLoading(false);
    });

    // The definition under the title: taxonomy_definitions first, then the older taxa table.
    // If both fail (or have no text) we just skip it.
    if (value) {
      (async () => {
        let text = '';
        const defs = await supabase.from('taxonomy_definitions')
          .select('rank, name, definition')
          .eq('name', value);
        text = pickDefinition(defs.data, rank, value);
        if (!text) {
          const old = await supabase.from('taxa').select('description')
            .eq('rank', rank.key).eq('name', value).maybeSingle();
          text = old.data?.description ?? '';
        }
        if (!cancelled) setDescription(text);
      })();
    }

    return () => { cancelled = true; };
  }, [rank, value]);

  // the other groups under this rank (all families, all zones...), so you can switch without going back
  useEffect(() => {
    if (!rank) return undefined;
    let cancelled = false;
    supabase.from('plants')
      .select(BROWSE_FIELDS)
      .eq('status', 'published')
      .order('scientific_name')
      .limit(1000)
      .then(({ data }) => { if (!cancelled) setOptions(distinctOptions(data ?? [], rank)); });
    return () => { cancelled = true; };
  }, [rank]);

  // search box inside the group: matches names and the taxonomy tags shown on the cards
  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = q
      ? plants.filter((p) => [
        displayName(p), p.scientific_name, p.phylum, p.class_name, p.order_name, p.family, p.genus, p.ecological_zone,
      ].filter(Boolean).join(' ').toLowerCase().includes(q))
      : [...plants];

    // alphabetical by the name shown on the card (scientific name breaks ties)
    const name = (p) => String(displayName(p) ?? '');
    const byName = (a, b) => (
      name(a).localeCompare(name(b), undefined, { sensitivity: 'base' })
      || String(a.scientific_name ?? '').localeCompare(String(b.scientific_name ?? ''), undefined, { sensitivity: 'base' })
    );
    list.sort(order === 'za' ? (a, b) => byName(b, a) : byName);
    return list;
  }, [plants, filter, order]);

  const goBack = () => navigate('/taxonomy');

  // picking another group opens its taxon page; picking "All" lists every plant by this rank
  const switchTo = (next) => {
    const qs = new URLSearchParams({ rank: rank.key });
    if (next) qs.set('value', next);
    navigate(`/taxonomy?${qs.toString()}`);
  };

  if (!rank) {
    return (
      <div className="tx-page">
        <button type="button" className="tx-btn tx-btn-ghost tx-btn-small" onClick={goBack}>
          <ArrowLeft size={18} aria-hidden="true" /> Browse Taxonomy
        </button>
        <div className="tx-empty" style={{ marginTop: 24 }}>That group does not exist.</div>
      </div>
    );
  }

  const title = value ? valueLabel(rank, value) : rank.all;
  const count = value
    ? `${plural(plants.length, 'specimen')} in this ${rank.noun}`
    : plural(plants.length, 'specimen');

  return (
    <div className="tx-page">
      <header className="tx-taxon-head">
        <nav className="tx-crumbs" aria-label="Breadcrumb">
          <button type="button" className="tx-crumb-link" onClick={goBack}>
            <ArrowLeft size={16} aria-hidden="true" /> Browse Taxonomy
          </button>
          <ChevronRight size={14} aria-hidden="true" />
          <span aria-current="page">{rank.label}</span>
        </nav>
        <p className="tx-eyebrow">{value ? rank.label : `Every specimen · by ${rank.label.toLowerCase()}`}</p>
        <div className="tx-title-row">
          <h1 className="tx-title">{title}</h1>
          {!loading && !error && <span className="tx-chip">{count}</span>}
          {loading && !error && <span className="tx-sk tx-sk-dark tx-sk-chip" aria-hidden="true" />}
        </div>
        {description && <p className="tx-description">{description}</p>}
        {options.length > 1 && (
          <div className="tx-switch">
            <FilterSelect
              label={`Switch ${rank.label.toLowerCase()}`}
              value={value}
              onChange={switchTo}
              options={options}
              allLabel={rank.all}
              searchPlaceholder={rank.search}
            />
          </div>
        )}
      </header>

      {error && <p className="tx-alert" role="alert">{error}</p>}

      {loading ? (
        <>
          <p className="tx-note" role="status">Loading…</p>
          <TaxonSkeleton />
        </>
      ) : plants.length === 0 && !error ? (
        <div className="tx-empty">No published specimens here yet.</div>
      ) : plants.length > 0 && (
        <>
          <div className="tx-toolbar">
            <label className="tx-search">
              <Search size={18} aria-hidden="true" />
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter these specimens…"
                aria-label="Filter these specimens"
              />
            </label>
            {filter.trim() && (
              <p className="tx-result-note" aria-live="polite">
                Showing {shown.length} of {plants.length}
              </p>
            )}
            <label className="tx-sort">
              <span>Sort by</span>
              <select value={order} onChange={(e) => setOrder(e.target.value)}>
                <option value="az">Name: A to Z</option>
                <option value="za">Name: Z to A</option>
              </select>
            </label>
          </div>

          {shown.length === 0 ? (
            <div className="tx-empty">No specimens match “{filter.trim()}”. Try a different word.</div>
          ) : (
            <div className="tx-grid taxon-grid">
              {shown.map((p) => (
                <PlantCard key={p.id} plant={p} saved={savedIds.has(p.id)} onToggleSave={toggle} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}