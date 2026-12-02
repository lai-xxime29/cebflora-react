import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { cap, displayName, photosOf } from '../lib/plants';
import { BROWSE_FIELDS, plural } from '../lib/taxonomy';
import { describeError } from '../lib/errors';
import '../styles/taxonomy.css';

const LIMIT = 50;
const SEARCH_COLUMNS = [
  'local_name', 'scientific_name', 'family', 'genus', 'order_name', 'class_name', 'phylum', 'ecological_zone',
];

function ResultCard({ plant }) {
  const navigate = useNavigate();
  const photo = photosOf(plant)[0]?.url;
  const open = () => navigate(`/plants/${plant.id}`);
  const tags = [plant.phylum, plant.class_name, plant.order_name, plant.family, cap(plant.ecological_zone)].filter(Boolean);

  return (
    <article
      className="result-card"
      role="link"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => { if (e.key === 'Enter') open(); }}
    >
      <div className={`result-photo${photo ? '' : ' empty'}`}>
        {photo && <img src={photo} alt={displayName(plant)} />}
      </div>
      <div className="result-info">
        <h2>{displayName(plant)}</h2>
        <em>{plant.scientific_name}</em>
        <ul className="tags">
          {tags.map((t, i) => <li className="tag" key={`${t}-${i}`}>{t}</li>)}
        </ul>
      </div>
      <ArrowRight className="result-arrow" size={36} aria-hidden="true" />
    </article>
  );
}

export default function SearchResults() {
  const [params] = useSearchParams();
  const q = (params.get('q') ?? '').trim();

  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(Boolean(q));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!q) { setResults([]); setError(''); setLoading(false); return undefined; }

    // characters that would break the filter text are turned into spaces
    const term = q.replace(/[,()%*\\"]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!term) {
      setResults([]);
      setLoading(false);
      setError(`“${q}” has only special characters in it. Search with letters or numbers, like a plant name.`);
      return undefined;
    }

    let cancelled = false;
    setLoading(true);
    setError('');

    const filter = SEARCH_COLUMNS.map((c) => `${c}.ilike.%${term}%`).join(',');

    (async () => {
      try {
        const { data, error: err, status } = await supabase.from('plants')
          .select(BROWSE_FIELDS)
          .eq('status', 'published')
          .or(filter)
          .order('scientific_name')
          .limit(LIMIT);

        if (cancelled) return;
        if (err) {
          setResults([]);
          setError(describeError(err, 'searching plants', status));
        } else {
          setResults(data ?? []);
        }
      } catch (err) {
        if (cancelled) return;
        setResults([]);
        setError(describeError(err, 'searching plants'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [q]);

  if (!q) return <h1 className="results-title">Type a plant name in the search bar above.</h1>;

  return (
    <>
      {loading && <h1 className="results-title">Searching…</h1>}
      {!loading && !error && (
        <h1 className="results-title">{plural(results.length, 'result')} for “{q}”</h1>
      )}
      {!loading && error && (
        <>
          <h1 className="results-title">Couldn’t search for “{q}”</h1>
          <p className="error-banner" role="alert">{error}</p>
        </>
      )}

      {!loading && !error && results.length === 0 && (
        <div className="result-empty">
          No search results: no published plant matches “{q}” in its local name, scientific name, family,
          genus, order, class, phylum or ecological zone. Check the spelling or try a local name instead.
        </div>
      )}

      {results.map((p) => <ResultCard key={p.id} plant={p} />)}

      {results.length === LIMIT && (
        <p className="muted-note">Showing the first {LIMIT} results. Try a more specific search.</p>
      )}
    </>
  );
}
