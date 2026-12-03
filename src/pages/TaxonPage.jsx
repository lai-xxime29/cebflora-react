import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Search } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import useBookmarks from '../lib/useBookmarks';
import PlantCard from '../components/PlantCard';
import { displayName } from '../lib/plants';
import { BROWSE_FIELDS, plural, rankByKey, valueLabel } from '../lib/taxonomy';
import '../styles/taxonomy.css';
import '../styles/taxonomy-ui.css';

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

    // The paragraph under the title. If this fails (or has no text) we just skip it.
    if (value) {
      supabase.from('taxa').select('description').eq('rank', rank.key).eq('name', value).maybeSingle()
        .then(({ data }) => { if (!cancelled) setDescription(data?.description ?? ''); });
    }

    return () => { cancelled = true; };
  }, [rank, value]);

  // search box inside the group: matches names and the taxonomy tags shown on the cards
  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return plants;
    return plants.filter((p) => [
      displayName(p), p.scientific_name, p.phylum, p.class_name, p.order_name, p.family, p.genus, p.ecological_zone,
    ].filter(Boolean).join(' ').toLowerCase().includes(q));
  }, [plants, filter]);

  const goBack = () => navigate('/taxonomy');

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
        <button type="button" className="tx-btn tx-btn-ghost tx-btn-small" onClick={goBack}>
          <ArrowLeft size={18} aria-hidden="true" /> Browse Taxonomy
        </button>
        <p className="tx-eyebrow">{value ? rank.label : `Every specimen · by ${rank.label.toLowerCase()}`}</p>
        <div className="tx-title-row">
          <h1 className="tx-title">{title}</h1>
          {!loading && !error && <span className="tx-chip">{count}</span>}
        </div>
        {description && <p className="tx-description">{description}</p>}
      </header>

      {error && <p className="tx-alert" role="alert">{error}</p>}

      {loading ? (
        <p className="tx-note">Loading…</p>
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
