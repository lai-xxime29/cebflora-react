import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeftRight } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import FilterSelect from '../components/FilterSelect';
import { cap, displayName, photosOf } from '../lib/plants';
import '../styles/taxonomy.css';
import '../styles/taxonomy-ui.css';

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

function Specimen({ plant, tag }) {
  const photo = photosOf(plant)[0]?.url;
  return (
    <Link className="tx-specimen" to={`/plants/${plant.id}`}>
      <span className={`tx-specimen-tag tag-${tag.toLowerCase()}`}>Specimen {tag}</span>
      <div className={`tx-specimen-photo${photo ? '' : ' empty'}`}>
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

  // keep the two boxes in step with the address (back/forward buttons, shared links)
  useEffect(() => {
    setA(urlA);
    setB(urlB);
  }, [urlA, urlB]);

  // The Compare button only writes ?a=&b= to the address bar;
  // this loads whatever the address says (so links to a comparison work too).
  useEffect(() => {
    if (!urlA || !urlB || urlA === urlB) { setPair(null); return undefined; }
    let cancelled = false;
    setLoading(true);
    setMessage('');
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

  // swaps the two boxes; if both are filled in, the comparison flips right away too
  const swap = () => {
    setA(b);
    setB(a);
    if (a && b && a !== b) { setMessage(''); setParams({ a: b, b: a }); }
  };

  const rows = useMemo(
    () => (pair ? ROWS.map((r) => {
      const va = r.get(pair.a);
      const vb = r.get(pair.b);
      return { ...r, va, vb, match: same(va, vb) };
    }) : []),
    [pair],
  );
  const matchCount = rows.filter((r) => r.match).length;

  return (
    <div className="tx-page">
      <header className="tx-hero">
        <div>
          <h1 className="tx-title">Compare two specimens</h1>
          <p className="tx-lead">
            Pick two plants to see how their classification and traits line up. Rows that differ are highlighted.
          </p>
        </div>
      </header>

      <section className="compare-controls tx-controls" aria-label="Choose specimens">
        <FilterSelect
          label="Specimen A" value={a} onChange={setA} options={options}
          placeholder="Choose a specimen" searchPlaceholder="Search Specimen..."
        />
        <button type="button" className="tx-swap" onClick={swap} aria-label="Swap specimens" title="Swap specimens">
          <ArrowLeftRight size={20} aria-hidden="true" />
        </button>
        <FilterSelect
          label="Specimen B" value={b} onChange={setB} options={options}
          placeholder="Choose a specimen" searchPlaceholder="Search Specimen..."
        />
        <button type="button" className="tx-btn tx-btn-primary" onClick={compare}>Compare</button>
      </section>

      {message && <p className="tx-alert" role="alert">{message}</p>}
      {loading && <p className="tx-note">Comparing…</p>}

      {!pair && !loading && !message && (
        <div className="tx-empty">Pick two specimens above and press Compare to see them side by side.</div>
      )}

      {pair && (
        <>
          <div className="tx-summary">
            <span><strong>{matchCount} of {rows.length}</strong> traits are the same</span>
            <span className="tx-legend">
              <span><i className="dot-same" />Same in both</span>
              <span><i className="dot-diff" />Different</span>
            </span>
          </div>

          <div className="tx-compare">
            <div className="tx-compare-head">
              <span className="tx-compare-corner" />
              <Specimen plant={pair.a} tag="A" />
              <Specimen plant={pair.b} tag="B" />
            </div>

            {rows.map((r) => (
              <div className={`tx-row ${r.match ? 'same' : 'diff'}`} key={r.label}>
                <span className="tx-row-label">
                  {r.label}
                  <span className="tx-badge">{r.match ? 'Same' : 'Different'}</span>
                </span>
                <span className={`tx-cell${r.va ? '' : ' blank'}`}>{r.va || '—'}</span>
                <span className={`tx-cell${r.vb ? '' : ' blank'}`}>{r.vb || '—'}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
