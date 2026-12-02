import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import useBookmarks from '../lib/useBookmarks';
import PlantCard from '../components/PlantCard';
import { BROWSE_FIELDS, plural, rankByKey, valueLabel } from '../lib/taxonomy';
import '../styles/taxonomy.css';

// /taxonomy/family/Arecaceae  -> every plant in that family
// /taxonomy/family            -> every plant, with the rank's "All ..." title
export default function TaxonPage() {
  const { rank: rankKey, value } = useParams();
  const rank = rankByKey[rankKey];
  const navigate = useNavigate();
  const { ids: savedIds, toggle } = useBookmarks();

  const [plants, setPlants] = useState([]);
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!rank) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    setDescription('');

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

  if (!rank) {
    return (
      <>
        <button type="button" className="circle-btn" aria-label="Back to Browse Taxonomy" onClick={() => navigate('/taxonomy')}>
          <ArrowLeft size={24} />
        </button>
        <p className="muted-note" style={{ marginTop: 24 }}>That group does not exist.</p>
      </>
    );
  }

  const title = value ? valueLabel(rank, value) : rank.all;
  const count = value
    ? `${plural(plants.length, 'specimen')} in this ${rank.noun}`
    : plural(plants.length, 'specimen');

  return (
    <>
      <div className="taxon-head">
        <button type="button" className="circle-btn" aria-label="Back to Browse Taxonomy" onClick={() => navigate('/taxonomy')}>
          <ArrowLeft size={24} />
        </button>
        <h1>{title}</h1>
        {!loading && !error && <p className="taxon-count">{count}</p>}
      </div>

      {description && <p className="taxon-description">{description}</p>}
      {error && <p className="error-banner">{error}</p>}

      {loading ? (
        <p className="muted-note">Loading…</p>
      ) : plants.length === 0 && !error ? (
        <p className="muted-note">No published specimens here yet.</p>
      ) : (
        <div className="taxon-grid">
          {plants.map((p) => (
            <PlantCard key={p.id} plant={p} saved={savedIds.has(p.id)} onToggleSave={toggle} />
          ))}
        </div>
      )}
    </>
  );
}
