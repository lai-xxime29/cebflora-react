import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import useBookmarks from '../lib/useBookmarks';
import FilterSelect from '../components/FilterSelect';
import PlantCard from '../components/PlantCard';
import { BROWSE_FIELDS, RANKS, distinctOptions, samplePlants } from '../lib/taxonomy';
import '../styles/taxonomy.css';

export default function BrowseTaxonomy() {
  const navigate = useNavigate();
  const { ids: savedIds, toggle } = useBookmarks();

  const [plants, setPlants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [chosen, setChosen] = useState({}); // { family: 'Arecaceae', ... }  (missing = "All")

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

  // One row per rank: its options, its current choice and the plants to preview
  const rows = useMemo(
    () => RANKS.map((rank) => {
      const value = chosen[rank.key] ?? '';
      const matches = value ? plants.filter((p) => p[rank.column] === value) : plants;
      return {
        rank,
        value,
        options: distinctOptions(plants, rank),
        preview: value ? matches.slice(0, 4) : samplePlants(plants, rank.column),
      };
    }),
    [plants, chosen],
  );

  const pick = (rankKey) => (value) =>
    setChosen((c) => {
      const next = { ...c };
      if (value) next[rankKey] = value; else delete next[rankKey];
      return next;
    });

  const seeAll = (rank, value) =>
    navigate(value ? `/taxonomy/${rank.key}/${encodeURIComponent(value)}` : `/taxonomy/${rank.key}`);

  return (
    <>
      <div className="taxon-toolbar">
        <button type="button" className="clear-btn" onClick={() => setChosen({})}>Clear Filters</button>
      </div>

      {error && <p className="error-banner">{error}</p>}
      {!loading && !error && plants.length === 0 && (
        <p className="muted-note">No published plants yet. Check back soon.</p>
      )}

      {rows.map(({ rank, value, options, preview }) => (
        <section className="taxon-row" key={rank.key} aria-label={rank.label}>
          <div className="taxon-filter">
            <FilterSelect
              label={rank.label}
              value={value}
              onChange={pick(rank.key)}
              options={options}
              allLabel={rank.all}
              searchPlaceholder={rank.search}
            />
          </div>

          <div className="taxon-cards-wrap">
            <button
              type="button"
              className="circle-btn see-all"
              aria-label={value ? `See every specimen in ${value}` : `See every plant by ${rank.label.toLowerCase()}`}
              onClick={() => seeAll(rank, value)}
            >
              <ArrowRight size={24} />
            </button>
            <div className="taxon-cards">
              {preview.map((p) => (
                <PlantCard key={p.id} plant={p} saved={savedIds.has(p.id)} onToggleSave={toggle} />
              ))}
            </div>
          </div>
        </section>
      ))}
    </>
  );
}
