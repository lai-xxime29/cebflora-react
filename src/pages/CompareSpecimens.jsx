import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import FilterSelect from '../components/FilterSelect';
import { cap, displayName, photosOf } from '../lib/plants';
import '../styles/taxonomy.css';

const ROWS = [
  { label: 'Phylum',               get: (p) => p.phylum },
  { label: 'Class',                get: (p) => p.class_name },
  { label: 'Order',                get: (p) => p.order_name },
  { label: 'Family',               get: (p) => p.family },
  { label: 'Genus',                get: (p) => p.genus },
  { label: 'Ecological zone',      get: (p) => cap(p.ecological_zone) },
  { label: 'Habitat',              get: (p) => p.habitat, long: true },
  { label: 'Identifying features', get: (p) => p.identifying_features, long: true },
];

const same = (x, y) => Boolean(x) && Boolean(y) && x.trim().toLowerCase() === y.trim().toLowerCase();

function Specimen({ plant }) {
  const photo = photosOf(plant)[0]?.url;
  return (
    <Link className="compare-specimen" to={`/plants/${plant.id}`}>
      <div className={`compare-photo${photo ? '' : ' empty'}`}>
        {photo && <img src={photo} alt={displayName(plant)} />}
      </div>
      <strong>{displayName(plant)}</strong>
      <em>{plant.scientific_name}</em>
    </Link>
  );
}

export default function CompareSpecimens() {
  const [params, setParams] = useSearchParams();
  const urlA = params.get('a') ?? '';
  const urlB = params.get('b') ?? '';

  const [options, setOptions] = useState([]);
  const [a, setA] = useState(urlA);
  const [b, setB] = useState(urlB);
  const [pair, setPair] = useState(null);   // { a, b } plant records
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  // every published plant, for the two dropdowns
  useEffect(() => {
    let cancelled = false;
    supabase.from('plants')
      .select('id, local_name, scientific_name')
      .eq('status', 'published')
      .order('scientific_name')
      .limit(1000)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setMessage(error.message);
        else setOptions((data ?? []).map((p) => ({
          value: p.id, label: p.scientific_name, keywords: p.local_name ?? '',
        })));
      });
    return () => { cancelled = true; };
  }, []);

  // The Compare button only writes ?a=&b= to the address bar;
  // this loads whatever the address says (so links to a comparison work too).
  useEffect(() => {
    if (!urlA || !urlB || urlA === urlB) { setPair(null); return undefined; }
    let cancelled = false;
    setLoading(true);
    supabase.from('plants')
      .select('*, plant_media(url, media_type, created_at)')
      .in('id', [urlA, urlB])
      .eq('status', 'published')
      .then(({ data, error }) => {
        if (cancelled) return;
        setLoading(false);
        const pa = (data ?? []).find((p) => p.id === urlA);
        const pb = (data ?? []).find((p) => p.id === urlB);
        if (error) setMessage(error.message);
        else if (!pa || !pb) { setPair(null); setMessage('One of those specimens could not be found.'); }
        else setPair({ a: pa, b: pb });
      });
    return () => { cancelled = true; };
  }, [urlA, urlB]);

  const compare = () => {
    if (!a || !b) { setMessage('Choose a specimen in both boxes.'); return; }
    if (a === b) { setMessage('Choose two different specimens.'); return; }
    setMessage('');
    setParams({ a, b });
  };

  const rows = useMemo(
    () => (pair ? ROWS.map((r) => {
      const va = r.get(pair.a);
      const vb = r.get(pair.b);
      return { ...r, va, vb, match: same(va, vb) };
    }) : []),
    [pair],
  );

  return (
    <>
      <div className="compare-controls">
        <FilterSelect
          label="Specimen A" value={a} onChange={setA} options={options}
          placeholder="Choose a specimen" searchPlaceholder="Search Specimen..."
        />
        <FilterSelect
          label="Specimen B" value={b} onChange={setB} options={options}
          placeholder="Choose a specimen" searchPlaceholder="Search Specimen..."
        />
        <button type="button" className="compare-btn" onClick={compare}>Compare</button>
      </div>

      {message && <p className="error-banner">{message}</p>}
      {loading && <p className="muted-note">Comparing…</p>}

      {!pair && !loading && !message && (
        <p className="muted-note">Pick two specimens and press Compare to see them side by side.</p>
      )}

      {pair && (
        <>
          <p className="compare-hint">Lighter rows are the same in both specimens.</p>
          <div className="compare-scroll">
            <div className="compare-inner">
              <div className="compare-card">
                <div className="compare-grid">
                  <span></span>
                  <Specimen plant={pair.a} />
                  <Specimen plant={pair.b} />
                </div>
              </div>

              <div className="compare-table">
                {rows.map((r) => (
                  <div className={`compare-row ${r.match ? 'same' : 'diff'}${r.long ? ' long' : ''}`} key={r.label}>
                    <span className="label">{r.label}</span>
                    <span className="cell">{r.va || '—'}</span>
                    <span className="cell">{r.vb || '—'}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
