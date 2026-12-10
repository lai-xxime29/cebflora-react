import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeftRight, Dna, Globe, Layers, Leaf, Sprout } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import FilterSelect from '../components/FilterSelect';
import { cap, displayName, photosOf } from '../lib/plants';
import '../styles/taxonomy.css';

// Turns any value (text, null, list) into clean text so comparing never crashes
const str = (v) => {
  if (v == null) return '';
  return (Array.isArray(v) ? v.join(', ') : String(v)).trim();
};

const GROUPS = [
  {
    key: 'classification', title: 'Classification', Icon: Layers,
    rows: [
      { label: 'Phylum', get: (p) => p.phylum },
      { label: 'Class', get: (p) => p.class_name },
      { label: 'Order', get: (p) => p.order_name },
      { label: 'Family', get: (p) => p.family },
      { label: 'Genus', get: (p) => p.genus },
    ],
  },
  {
    key: 'appearance', title: 'Appearance', Icon: Leaf,
    rows: [
      { label: 'Identifying features', get: (p) => p.identifying_features, long: true },
    ],
  },
  {
    key: 'biology', title: 'Biology', Icon: Dna,
    rows: [
      { label: 'Biology', get: (p) => p.biology, long: true },
    ],
  },
  {
    key: 'ecology', title: 'Ecology', Icon: Globe,
    rows: [
      { label: 'Ecological zone', get: (p) => cap(p.ecological_zone) },
      { label: 'Habitat', get: (p) => p.habitat, long: true },
      { label: 'Ecology', get: (p) => p.ecology, long: true },
    ],
  },
  {
    key: 'cultivation', title: 'Cultivation', Icon: Sprout,
    rows: [
      { label: 'Cultivation', get: (p) => p.cultivation, long: true },
    ],
  },
];

// The one toggle button cycles through these views: everything -> only differences -> only similarities
const VIEWS = ['all', 'diff', 'same'];
const VIEW_LABEL = { all: 'Showing all traits', diff: 'Only differences', same: 'Only similarities' };

const same = (x, y) => Boolean(x) && Boolean(y) && x.toLowerCase() === y.toLowerCase();

function Specimen({ plant, tag }) {
  const photo = photosOf(plant)[0]?.url;
  return (
    <Link className="tx-specimen" to={`/plants/${plant.id}`}>
      <span className={`tx-specimen-tag tag-${tag.toLowerCase()}`}>Specimen {tag}</span>
      <div className={`tx-specimen-photo${photo ? '' : ' empty'}`}>
        {photo && <img src={photo} alt={displayName(plant)} loading="lazy" />}
      </div>
      <strong>{displayName(plant)}</strong>
      <em>{plant.scientific_name}</em>
    </Link>
  );
}

// Shine-sweep placeholder shown while the two plants load
function CompareSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="tx-sk tx-skel-summary" />
      <div className="tx-compare">
        <div className="tx-compare-head">
          <span className="tx-compare-corner" />
          {[0, 1].map((i) => (
            <div className="tx-skel-specimen" key={i}>
              <div className="tx-sk tx-sk-tag" />
              <div className="tx-sk tx-sk-photo" />
              <div className="tx-sk tx-sk-line w60" />
              <div className="tx-sk tx-sk-line w40" />
            </div>
          ))}
        </div>
        {Array.from({ length: 6 }, (_, i) => (
          <div className="tx-row tx-skel-row" key={i}>
            <span><div className="tx-sk tx-sk-line w60" /></span>
            <span><div className="tx-sk tx-sk-line w90" /><div className="tx-sk tx-sk-line w60" /></span>
            <span><div className="tx-sk tx-sk-line w90" /><div className="tx-sk tx-sk-line w40" /></span>
          </div>
        ))}
      </div>
    </div>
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
  const [view, setView] = useState('all');   // 'all' | 'diff' | 'same'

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
    if (!urlA || !urlB || urlA === urlB) { setPair(null); setLoading(false); return undefined; }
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
        if (error) { setPair(null); setMessage(error.message); }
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

  // every row, worked out once per pair: same / diff / none (nothing recorded for either plant)
  const groups = useMemo(() => {
    if (!pair) return [];
    let n = 0;
    return GROUPS.map((g) => ({
      ...g,
      rows: g.rows.map((r) => {
        const va = str(r.get(pair.a));
        const vb = str(r.get(pair.b));
        const status = !va && !vb ? 'none' : same(va, vb) ? 'same' : 'diff';
        n += 1;
        return { ...r, va, vb, status, i: n };
      }),
    }));
  }, [pair]);

  const counted = groups.flatMap((g) => g.rows).filter((r) => r.status !== 'none');
  const matchCount = counted.filter((r) => r.status === 'same').length;
  const diffCount = counted.length - matchCount;

  const visibleGroups = groups
    .map((g) => ({ ...g, shown: view === 'all' ? g.rows : g.rows.filter((r) => r.status === view) }))
    .filter((g) => g.shown.length > 0);

  return (
    <div className="tx-page">
      <header className="tx-hero">
        <div>
          <h1 className="tx-title">Compare two specimens</h1>
          <p className="tx-lead">
            Pick two plants to see how their classification, biology, ecology and cultivation line up. Rows that differ are highlighted.
          </p>
        </div>
      </header>

      <section className="tx-controls" aria-label="Choose specimens">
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
        <button type="button" className="tx-btn tx-btn-primary" onClick={compare} disabled={loading}>
          {loading ? 'Comparing…' : 'Compare'}
        </button>
      </section>

      {message && <p className="tx-alert" role="alert">{message}</p>}
      {loading && (
        <>
          <p className="tx-note" role="status">Comparing…</p>
          <CompareSkeleton />
        </>
      )}

      {!pair && !loading && !message && (
        <div className="tx-empty">Pick two specimens above and press Compare to see them side by side.</div>
      )}

      {pair && !loading && (
        <>
          <div className="tx-summary">
            <p className="tx-summary-text">
              <strong>{matchCount} of {counted.length}</strong> traits are the same
              {diffCount > 0 && <>, <strong>{diffCount}</strong> differ</>}
            </p>
            <div className="tx-summary-tools">
              <span className="tx-legend">
                <span><i className="dot-same" />Same in both</span>
                <span><i className="dot-diff" />Different</span>
              </span>
              <button
                type="button"
                className="tx-btn tx-btn-ghost tx-btn-small tx-view-toggle"
                aria-pressed={view !== 'all'}
                title="Click to switch between all traits, only differences and only similarities"
                onClick={() => setView((v) => VIEWS[(VIEWS.indexOf(v) + 1) % VIEWS.length])}
              >
                {VIEW_LABEL[view]}
              </button>
            </div>
          </div>

          <div className="tx-compare">
            <div className="tx-compare-head">
              <span className="tx-compare-corner" />
              <Specimen plant={pair.a} tag="A" />
              <Specimen plant={pair.b} tag="B" />
            </div>

            {visibleGroups.map((g) => {
              const Icon = g.Icon;
              return (
                <section key={g.key} aria-label={g.title}>
                  <h2 className="tx-group-title">
                    <Icon size={16} aria-hidden="true" />
                    {g.title}
                  </h2>
                  {g.shown.map((r) => (
                    <div className={`tx-row is-${r.status}`} key={r.label} style={{ '--i': Math.min(r.i, 12) }}>
                      <span className="tx-row-label"> {r.label}</span>
                      <span className={`tx-cell${r.long ? ' long' : ''}${r.va ? '' : ' blank'}`} data-side="A">{r.va || '—'}</span>
                      <span className={`tx-cell${r.long ? ' long' : ''}${r.vb ? '' : ' blank'}`} data-side="B">{r.vb || '—'}</span>
                    </div>
                  ))}
                </section>
              );
            })}

            {view !== 'all' && visibleGroups.length === 0 && (
              <p className="tx-all-same">
                {view === 'diff'
                  ? 'Nothing differs between these two specimens.'
                  : 'Nothing is the same between these two specimens.'}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}