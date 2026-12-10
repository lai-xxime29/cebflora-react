import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Bookmark, Maximize2, X } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../context/AuthContext';
import useBookmarks from '../lib/useBookmarks';
import StatusBadge from '../components/StatusBadge';
import { cap, displayName, isWebUrl, linksOf, monthYear, photosOf } from '../lib/plants';
import '../styles/style.css';
import '../styles/plants.css';

function Section({ title, children }) {
  return (
    <>
      <h4 className="label">{title}</h4>
      <p className={children ? 'prose' : 'empty-text'}>{children || 'Not provided yet.'}</p>
    </>
  );
}

// A photo with a shine sweep that runs until the image has finished loading, then the photo fades in.
// The parent must be position: relative with overflow hidden (.gallery-main and .thumb are).
function PhotoImg({ src, alt }) {
  const [loaded, setLoaded] = useState(false);
  const ref = useRef(null);

  // a cached image can already be complete before React attaches onLoad
  useEffect(() => {
    if (ref.current && ref.current.complete) setLoaded(true);
  }, []);

  return (
    <>
      {!loaded && <span className="photo-shine" aria-hidden="true" />}
      <img
        ref={ref}
        src={src}
        alt={alt}
        className={`photo-img${loaded ? ' loaded' : ''}`}
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(true)}
      />
    </>
  );
}

function Fact({ label, value }) {
  return (
    <div className="fact">
      <span>{label}</span>
      <strong>{value || '—'}</strong>
    </div>
  );
}

// A heading bar plus a few shimmering lines, used by the loading screen below.
function SkBlock({ lines = 4 }) {
  return (
    <div className="sk-block">
      <div className="skeleton skeleton-label" />
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className={`skeleton skeleton-line${i === lines - 1 ? ' short' : ''}`} />
      ))}
    </div>
  );
}

// Loading sweep: same three-column layout as the real page, so nothing jumps when the data arrives.
function DetailSkeleton() {
  return (
    <div className="sk-scope" role="status" aria-busy="true" aria-label="Loading plant">
      <div className="detail-bar">
        <div className="skeleton skeleton-circle" />
        <div className="skeleton skeleton-pill" />
      </div>

      <div className="detail detail-loading">
        {/* left column */}
        <div className="col-left">
          <div className="sk-head">
            <div className="skeleton skeleton-title" />
            <div className="skeleton skeleton-line" />
          </div>
          <SkBlock lines={4} />
          <SkBlock lines={3} />
          <SkBlock lines={4} />
        </div>

        {/* center column */}
        <div className="col-center">
          <div className="skeleton skeleton-photo" />
          <div className="sk-thumbs">
            <div className="skeleton skeleton-thumb" />
            <div className="skeleton skeleton-thumb" />
          </div>
          <div className="sk-pair">
            <div className="skeleton skeleton-card-tall" />
            <div className="skeleton skeleton-card-tall" />
          </div>
          <SkBlock lines={2} />
        </div>

        {/* right column */}
        <div className="col-right">
          <SkBlock lines={5} />
          <SkBlock lines={4} />
          <SkBlock lines={4} />
          <div className="sk-block">
            <div className="skeleton skeleton-label" />
            <div className="sk-tax">
              {Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton skeleton-line" />)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function PlantDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { state: navState } = useLocation();
  const { profile } = useAuth();
  const { ids: savedIds, toggle } = useBookmarks();

  const [plant, setPlant] = useState(null);
  const [state, setState] = useState('loading'); // loading | ready | missing | error
  const [viewing, setViewing] = useState(null); // index of the maximized photo, or null

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    setViewing(null);

    supabase.from('plants')
      .select('*, plant_media(*)')
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) { console.error(error); setState('error'); return; }
        if (!data) { setState('missing'); return; }
        setPlant(data);
        setState('ready');
        // remember it for "Continue where you left off"
        // (a Supabase query only runs once it is awaited or .then()'d)
        supabase.from('plant_views')
          .upsert(
            { user_id: profile.id, plant_id: id, viewed_at: new Date().toISOString() },
            { onConflict: 'user_id,plant_id' },
          )
          .then(({ error: viewError }) => { if (viewError) console.error(viewError); });
      });

    return () => { cancelled = true; };
  }, [id, profile.id]);

  useEffect(() => {
    if (viewing === null) return;
    const onKey = (e) => { if (e.key === 'Escape') setViewing(null); };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [viewing]);

  if (state === 'loading') return <DetailSkeleton />;

  if (state !== 'ready') {
    return (
      <>
        <button type="button" className="circle-btn" aria-label="Go back" onClick={() => navigate(-1)}>
          <ArrowLeft size={22} />
        </button>
        <p className="muted-note" style={{ marginTop: 24 }}>
          {state === 'missing'
            ? 'This plant could not be found, or it has not been published yet.'
            : 'Something went wrong loading this plant. If you just updated the project, run sql/002_plants_update.sql in Supabase.'}
        </p>
      </>
    );
  }

  const photos = photosOf(plant);
  const mainPhoto = photos[0];
  const thumbs = photos.slice(1).map((p, i) => ({ ...p, i: i + 1 }));
  const viewedPhoto = viewing !== null ? photos[viewing] : null;
  const links = linksOf(plant);
  const extras = (Array.isArray(plant.additional_info) ? plant.additional_info : [])
    .filter((x) => x && x.title && x.body);

  const isOwner = plant.created_by === profile.id;
  // "Edit Mode" only appears when you got here from Manage Plants > Plant Edit > "View Mode".
  // Opening the plant from anywhere else (dashboard, search, saved...) shows the bookmark instead.
  const cameFromEdit = Boolean(navState?.fromEdit);
  const canEdit = cameFromEdit && (isOwner || profile.role === 'admin');

  return (
    <>
      <div className="detail-bar detail-bar-float">
        <div className="detail-bar-right">
          {plant.status !== 'published' && <StatusBadge status={plant.status} />}
          {canEdit ? (
            <button type="button" className="pill-btn" onClick={() => navigate(`/manage/${plant.id}/edit`)}>
              Edit Mode
            </button>
          ) : (
            <button
              type="button"
              className={`bookmark-btn large${savedIds.has(plant.id) ? ' saved' : ''}`}
              aria-label={savedIds.has(plant.id) ? 'Remove bookmark' : 'Save plant'}
              onClick={() => toggle(plant.id)}
            >
              <Bookmark size={20} fill="currentColor" />
            </button>
          )}
        </div>
      </div>

      <div className="detail">
        {/* ---------- left column ---------- */}
        <div className="col-left">
          <h1>{displayName(plant)}</h1>
          <p className="sci">{plant.scientific_name}</p>
          <Section title="Habitat">{plant.habitat}</Section>
          <Section title="Source collection">{plant.source_collection}</Section>
          <Section title="Local uses">{plant.local_uses}</Section>
          <Section title="Ecology">{plant.ecology}</Section>
          <Section title="Cultivation">{plant.cultivation}</Section>
        </div>

        {/* ---------- center column ---------- */}
        <div className="col-center">
          {mainPhoto ? (
            <button
              type="button"
              className="gallery-main zoomable"
              aria-label="Maximize photo"
              onClick={() => setViewing(0)}
            >
              <PhotoImg key={mainPhoto.url} src={mainPhoto.url} alt={displayName(plant)} />
              <span className="zoom-hint"><Maximize2 size={16} /></span>
            </button>
          ) : (
            <div className="gallery-main empty" />
          )}

          {thumbs.length > 0 && (
            <div className="gallery-thumbs">
              {thumbs.map((t) => (
                <button key={t.id ?? t.url} type="button" className="thumb" aria-label={`Maximize photo ${t.i + 1}`} onClick={() => setViewing(t.i)}>
                  <PhotoImg key={t.url} src={t.url} alt={`${displayName(plant)} photo ${t.i + 1}`} />
                </button>
              ))}
            </div>
          )}
          {photos.length > 0 && <p className="caption">Reference photos</p>}

          <div className="info-pair">
            <div className="info-card"><span>Ecological zone</span><strong>{cap(plant.ecological_zone)}</strong></div>
            <div className="info-card"><span>Conservation status</span><strong>{plant.conservation_status || 'Not evaluated'}</strong></div>
          </div>

          {links.length > 0 && (
            <>
              <p className="sub-label">Additional information</p>
              <ul className="links-box">
                {links.map((l, i) => (
                  <li key={l.id ?? l.url}>
                    [{i + 1}]{' '}
                    {isWebUrl(l.url)
                      ? <a href={l.url} target="_blank" rel="noopener noreferrer">{l.caption || l.url}</a>
                      : (l.caption || l.url)}
                  </li>
                ))}
              </ul>
            </>
          )}

          <div className="meta-row two">
            <Fact label="Collected" value={monthYear(plant.collected_on)} />
            <Fact label="Source" value={plant.source} />
          </div>
        </div>

        {/* ---------- right column ---------- */}
        <div className="col-right">
          <Section title="Description">{plant.description}</Section>
          <Section title="Identifying features">{plant.identifying_features}</Section>
          <Section title="Biology">{plant.biology}</Section>

          <h4 className="label">Taxonomy</h4>
          <div className="tax-grid">
            <Fact label="Domain" value={plant.domain} />
            <Fact label="Kingdom" value={plant.kingdom} />
            <Fact label="Phylum" value={plant.phylum} />
            <Fact label="Class" value={plant.class_name} />
            <Fact label="Order" value={plant.order_name} />
            <Fact label="Family" value={plant.family} />
            <Fact label="Genus" value={plant.genus} />
            <Fact label="Species" value={plant.species} />
          </div>

          {extras.map((x, i) => (
            <Section key={`${i}-${x.title}`} title={x.title}>{x.body}</Section>
          ))}
        </div>
      </div>

      {viewedPhoto && (
        <div className="lightbox" role="dialog" aria-modal="true" onClick={() => setViewing(null)}>
          <button
            type="button"
            className="circle-btn lightbox-close"
            aria-label="Close photo"
            onClick={() => setViewing(null)}
          >
            <X size={22} />
          </button>
          <img
            src={viewedPhoto.url}
            alt={displayName(plant)}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}