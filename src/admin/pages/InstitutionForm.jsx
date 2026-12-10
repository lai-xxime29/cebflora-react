import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import { CONFIG } from '../adminConfig';
import { db } from '../adminDb';
import { PageState, useAdminUI, useLoad } from '../ui';
import { BUCKET, initialsOf, removeByUrl } from '../institutionShared';

const MAX_BYTES = 5 * 1024 * 1024; // matches the bucket limit in institutions.sql
const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const LIST_PATH = `${CONFIG.BASE}/institutions`;

// Accepts "cit.edu" or "https://cit.edu"; only http(s) is allowed
function cleanWebsite(raw) {
  const v = raw.trim();
  if (!v) return { ok: true, value: null };
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, value: null };
    return { ok: true, value: u.href };
  } catch {
    return { ok: false, value: null };
  }
}

async function uploadImage(institutionId, prefix, file) {
  const path = `${institutionId}/${prefix}-${Date.now()}.${IMAGE_TYPES[file.type]}`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, file, { contentType: file.type, cacheControl: '3600' });
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/* ------------------------------------------------------------------ */
/* Page: /admin/institutions/new  and  /admin/institutions/:id         */
/* ------------------------------------------------------------------ */
export default function InstitutionForm() {
  const { id } = useParams();
  const isNew = !id;

  const st = useLoad(async () => {
    if (isNew || db.demo) return { row: null };
    const { data, error } = await supabase.from('institutions').select('*').eq('id', id).maybeSingle();
    if (error) {
      if (error.code === '22P02') return { row: null }; // not a valid id
      throw error;
    }
    return { row: data };
  }, [id]);

  if (db.demo) {
    return (
      <div className="adm-card">
        <h2>Connect Supabase to manage institutions</h2>
        <p className="adm-muted">Demo mode has no database, so institutions can’t be saved yet.</p>
      </div>
    );
  }

  if (isNew) return <Editor key="new" institution={null} />;

  return (
    <PageState st={st}>
      {({ row }) =>
        row ? (
          <Editor key={row.id} institution={row} />
        ) : (
          <div className="adm-card">
            <h2>We couldn’t find that institution</h2>
            <p className="adm-muted">It may have been deleted.</p>
            <div className="adm-actions">
              <Link className="adm-btn adm-btn-gold" to={LIST_PATH}>View all institutions</Link>
            </div>
          </div>
        )
      }
    </PageState>
  );
}

/* ------------------------------------------------------------------ */
/* Details form                                                        */
/* ------------------------------------------------------------------ */
function Editor({ institution }) {
  const nav = useNavigate();
  const { toast } = useAdminUI();
  const editing = Boolean(institution);

  const [form, setForm] = useState({
    name: institution?.name ?? '',
    location: institution?.location ?? '',
    website: institution?.website ?? '',
    description: institution?.description ?? '',
  });
  const [logo, setLogo] = useState({ file: null, remove: false });
  const [cover, setCover] = useState({ file: null, remove: false });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function save(e) {
    e.preventDefault();
    if (saving) return;

    const name = form.name.trim();
    if (name.length < 2) {
      setError('Enter the institution’s name (at least 2 characters).');
      return;
    }
    const site = cleanWebsite(form.website);
    if (!site.ok) {
      setError('Enter a valid website address, like https://cit.edu.');
      return;
    }

    setSaving(true);
    setError('');

    const fields = {
      name,
      location: form.location.trim() || null,
      website: site.value,
      description: form.description.trim() || null,
    };

    let rowId = institution?.id ?? null;
    let createdNow = false;

    try {
      if (!editing) {
        const { data, error: insertError } = await supabase.from('institutions').insert(fields).select('id').single();
        if (insertError) throw insertError;
        rowId = data.id;
        createdNow = true;
      }

      // Upload new images, and note which old ones should go
      const urls = {};
      const oldUrls = [];
      let imageFailed = false;
      const slots = [
        ['logo_url', logo, 'logo', institution?.logo_url],
        ['cover_url', cover, 'cover', institution?.cover_url],
      ];
      for (const [column, slot, prefix, previous] of slots) {
        if (slot.file) {
          try {
            urls[column] = await uploadImage(rowId, prefix, slot.file);
            if (previous) oldUrls.push(previous);
          } catch (uploadError) {
            console.error('Image upload failed:', uploadError);
            imageFailed = true;
          }
        } else if (slot.remove && previous) {
          urls[column] = null;
          oldUrls.push(previous);
        }
      }

      const patch = editing ? { ...fields, ...urls } : urls;
      if (Object.keys(patch).length > 0) {
        const { data, error: updateError } = await supabase
          .from('institutions')
          .update(patch)
          .eq('id', rowId)
          .select('id');
        if (updateError) throw updateError;
        if (!data || data.length === 0) {
          throw new Error('Nothing was saved. Check that your account is an admin.');
        }
      }

      await Promise.all(oldUrls.map((url) => removeByUrl(url)));

      if (imageFailed) {
        toast('Saved, but an image didn’t upload. Please try the image again.');
        nav(`${LIST_PATH}/${rowId}`);
      } else {
        toast(editing ? 'Institution saved.' : 'Institution added.');
        nav(createdNow ? `${LIST_PATH}/${rowId}` : LIST_PATH);
      }
    } catch (err) {
      console.error('Saving institution failed:', err);
      if (createdNow && rowId) {
        // the details were saved, so continue on its edit page instead of creating a duplicate
        toast('The institution was added, but something went wrong afterwards. Please check it.');
        nav(`${LIST_PATH}/${rowId}`);
        return;
      }
      setError(
        err?.code === '23505'
          ? 'An institution with that name already exists.'
          : err?.message || 'We couldn’t save this institution. Please try again.'
      );
      setSaving(false);
    }
  }

  return (
    <>
      <form className="adm-card adm-form" style={{ maxWidth: 'none' }} onSubmit={save} noValidate>
        <h2>{editing ? 'Institution details' : 'Add an institution'}</h2>

        <div className="adm-field">
          <label htmlFor="inst-name">Name</label>
          <input
            id="inst-name" className="adm-input" type="text" maxLength={200} required
            value={form.name} onChange={setField('name')}
            placeholder="Cebu Institute of Technology – University"
          />
        </div>

        <div className="adm-grid2">
          <div className="adm-field">
            <label htmlFor="inst-location">Location</label>
            <input
              id="inst-location" className="adm-input" type="text" maxLength={300}
              value={form.location} onChange={setField('location')}
              placeholder="N. Bacalso Avenue, Cebu City, Philippines"
            />
          </div>
          <div className="adm-field">
            <label htmlFor="inst-website">Website</label>
            <input
              id="inst-website" className="adm-input" type="text" inputMode="url" maxLength={300}
              value={form.website} onChange={setField('website')}
              placeholder="https://cit.edu"
            />
          </div>
        </div>

        <div className="adm-field">
          <label htmlFor="inst-description">About</label>
          <textarea
            id="inst-description" className="adm-input" rows={6} maxLength={4000}
            value={form.description} onChange={setField('description')}
            placeholder="A few sentences about the institution and its work with plants."
          />
          <small className="adm-muted">{form.description.length} / 4000</small>
        </div>

        <div className="adm-grid2">
          <ImagePicker
            id="inst-logo" label="Logo" hint="Square works best. PNG, JPG or WebP, up to 5 MB."
            currentUrl={institution?.logo_url} value={logo} onChange={setLogo} onError={setError}
            round fallback={initialsOf(form.name)} aspect={1} maxOut={512}
          />
          <ImagePicker
            id="inst-cover" label="Cover photo" hint="Wide photo, about 16:7. PNG, JPG or WebP, up to 5 MB."
            currentUrl={institution?.cover_url} value={cover} onChange={setCover} onError={setError}
            aspect={16 / 7} maxOut={1600}
          />
        </div>

        {error && <p className="adm-form-error" role="alert">{error}</p>}

        <div className="adm-actions">
          <button type="submit" className="adm-btn adm-btn-gold" disabled={saving}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Add institution'}
          </button>
          <Link className="adm-btn" to={LIST_PATH}>Cancel</Link>
        </div>
      </form>

      {editing ? (
        <PlantAssignments institutionId={institution.id} />
      ) : (
        <div className="adm-card">
          <h2>Plants</h2>
          <p className="adm-muted">Add the institution first, then you can choose which published plants belong to it.</p>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Crop window: drag to reposition, slider / buttons to zoom           */
/* ------------------------------------------------------------------ */
const MAX_ZOOM = 4;

function ImageCropper({ file, aspect, round, title, name, maxOut, onCancel, onDone }) {
  const [src, setSrc] = useState('');
  const [img, setImg] = useState(null); // { el, w, h } once the picture has loaded
  const [loadError, setLoadError] = useState('');
  const [view, setView] = useState({ z: 1, x: 0, y: 0 }); // zoom, plus how far the picture is dragged from centre (screen px)
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const drag = useRef(null);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  // size of the crop frame on screen
  const [frame] = useState(() => {
    const room = Math.max(160, Math.min(window.innerWidth - 64, 480));
    const w = aspect >= 1.5 ? room : Math.min(room, 340);
    return { w, h: w / aspect };
  });

  useEffect(() => {
    const url = URL.createObjectURL(file);
    let live = true;
    const el = new Image();
    el.onload = () => {
      if (!live) return;
      if (!el.naturalWidth || !el.naturalHeight) { setLoadError('That image couldn’t be opened. Try a different file.'); return; }
      setSrc(url);
      setImg({ el, w: el.naturalWidth, h: el.naturalHeight });
    };
    el.onerror = () => { if (live) setLoadError('That image couldn’t be opened. Try a different file.'); };
    el.src = url;
    return () => { live = false; URL.revokeObjectURL(url); };
  }, [file]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') cancelRef.current(); };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // at zoom 1 the picture just covers the frame; it can never be dragged so far that the frame shows empty space
  const base = img ? Math.max(frame.w / img.w, frame.h / img.h) : 1;
  const limit = (z, x, y) => {
    const sc = base * z;
    const mx = Math.max(0, (img.w * sc - frame.w) / 2);
    const my = Math.max(0, (img.h * sc - frame.h) / 2);
    return { z, x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)) };
  };
  const setZoom = (z) => {
    if (!img) return;
    setView((v) => limit(Math.min(MAX_ZOOM, Math.max(1, z)), v.x, v.y));
  };

  function onDown(e) {
    if (!img || busy) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* dragging still works without capture */ }
    drag.current = { id: e.pointerId, px: e.clientX, py: e.clientY, x: view.x, y: view.y };
  }
  function onMove(e) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !img) return;
    setView((v) => limit(v.z, d.x + e.clientX - d.px, d.y + e.clientY - d.py));
  }
  function onUp(e) {
    if (drag.current && drag.current.id === e.pointerId) drag.current = null;
  }

  // draws the visible part of the picture onto a canvas and returns it as a file blob
  function render(type) {
    return new Promise((resolve) => {
      const sc = base * view.z;
      const sw = Math.min(img.w, frame.w / sc);
      const sh = Math.min(img.h, frame.h / sc);
      const sx = Math.min(Math.max(0, img.w / 2 - (frame.w / 2 + view.x) / sc), Math.max(0, img.w - sw));
      const sy = Math.min(Math.max(0, img.h / 2 - (frame.h / 2 + view.y) / sc), Math.max(0, img.h - sh));
      const outW = Math.max(64, Math.min(maxOut, Math.round(sw)));
      const outH = Math.max(1, Math.round(outW / aspect));
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) { resolve(null); return; }
      if (type === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, outW, outH); }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img.el, sx, sy, sw, sh, 0, 0, outW, outH);
      canvas.toBlob((b) => resolve(b), type, 0.92);
    });
  }

  async function apply() {
    if (!img || busy) return;
    setBusy(true);
    setErr('');
    try {
      const wanted = IMAGE_TYPES[file.type] ? file.type : 'image/jpeg';
      let blob = await render(wanted);
      if (blob && !IMAGE_TYPES[blob.type]) blob = null; // the browser couldn't write this format
      if ((!blob || blob.size > MAX_BYTES) && wanted !== 'image/jpeg') {
        const jpg = await render('image/jpeg');
        if (jpg) blob = jpg;
      }
      if (!blob) throw new Error('empty crop');
      if (blob.size > MAX_BYTES) {
        setErr('The cropped image is still over 5 MB. Zoom in more, or choose a smaller image.');
        setBusy(false);
        return;
      }
      onDone(new File([blob], `${name}.${IMAGE_TYPES[blob.type]}`, { type: blob.type }));
    } catch (error) {
      console.error('Cropping failed:', error);
      setErr('We couldn’t crop that image. Please try another one.');
      setBusy(false);
    }
  }

  const sc = base * view.z;
  const imgStyle = img
    ? {
        position: 'absolute',
        left: frame.w / 2 + view.x - (img.w * sc) / 2,
        top: frame.h / 2 + view.y - (img.h * sc) / 2,
        width: img.w * sc,
        height: img.h * sc,
        maxWidth: 'none',
        userSelect: 'none',
        pointerEvents: 'none',
      }
    : null;

  // shown inside .admin-root so the admin styles still apply, but outside the page content's width limits
  const host = document.querySelector('.admin-root') || document.body;

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(16, 35, 26, 0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ background: '#fff', color: 'var(--adm-ink, #15241a)', borderRadius: 14, width: 'min(560px, 100%)', maxHeight: '100%', overflow: 'auto', padding: 18, boxShadow: '0 24px 60px rgba(8, 22, 12, 0.35)', display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <b style={{ fontSize: '1rem' }}>{title}</b>
        <p className="adm-muted" style={{ margin: 0 }}>Drag the picture to reposition it, and use the slider to zoom.</p>

        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <div
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            style={{ position: 'relative', width: frame.w, height: frame.h, overflow: 'hidden', background: '#0d1810', borderRadius: round ? 0 : 8, cursor: img ? 'grab' : 'default', touchAction: 'none', userSelect: 'none' }}
          >
            {img && src && <img src={src} alt="" draggable={false} style={imgStyle} />}
            {!img && !loadError && (
              <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#b8c7bb' }}>Loading…</span>
            )}
            {round ? (
              <>
                <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'radial-gradient(circle closest-side, transparent calc(100% - 1px), rgba(13, 24, 16, 0.62) 100%)' }} />
                <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', borderRadius: '50%', boxShadow: 'inset 0 0 0 2px rgba(255, 255, 255, 0.9)' }} />
              </>
            ) : (
              <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', borderRadius: 8, boxShadow: 'inset 0 0 0 2px rgba(255, 255, 255, 0.75)' }} />
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button type="button" className="adm-btn" aria-label="Zoom out" disabled={!img || busy || view.z <= 1} onClick={() => setZoom(view.z - 0.25)}>−</button>
          <input
            type="range" aria-label="Zoom" min="1" max={MAX_ZOOM} step="0.01" value={view.z}
            disabled={!img || busy} onChange={(e) => setZoom(parseFloat(e.target.value))}
            style={{ flex: 1, minWidth: 0, accentColor: '#236b3b' }}
          />
          <button type="button" className="adm-btn" aria-label="Zoom in" disabled={!img || busy || view.z >= MAX_ZOOM} onClick={() => setZoom(view.z + 0.25)}>+</button>
        </div>

        {(loadError || err) && <p className="adm-form-error" role="alert" style={{ margin: 0 }}>{loadError || err}</p>}

        <div className="adm-actions" style={{ marginTop: 4, justifyContent: 'flex-end' }}>
          <button type="button" className="adm-btn" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className="adm-btn adm-btn-gold" onClick={apply} disabled={!img || busy}>
            {busy ? 'Cropping…' : 'Use this crop'}
          </button>
        </div>
      </div>
    </div>,
    host
  );
}

/* ------------------------------------------------------------------ */
/* Logo / cover picker with a live preview and a crop step             */
/* ------------------------------------------------------------------ */
function ImagePicker({ id, label, hint, currentUrl, value, onChange, onError, round = false, fallback = '', aspect = 1, maxOut = 1024 }) {
  const [preview, setPreview] = useState('');
  const [crop, setCrop] = useState(null); // the picture currently open in the crop window
  const [original, setOriginal] = useState(null); // the uncropped file behind the current crop, so it can be adjusted again

  useEffect(() => {
    if (!value.file) {
      setPreview('');
      return undefined;
    }
    const url = URL.createObjectURL(value.file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [value.file]);

  const shown = preview || (value.remove ? '' : currentUrl || '');

  function pick(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!IMAGE_TYPES[file.type]) {
      onError('Use a PNG, JPG or WebP image.');
      return;
    }
    if (file.size > MAX_BYTES) {
      onError('Images must be 5 MB or smaller.');
      return;
    }
    onError('');
    setCrop(file); // the choice only counts once it has been cropped
  }

  return (
    <div className="adm-field">
      <label htmlFor={id}>{label}</label>
      <div className={'adm-preview' + (round ? ' adm-preview-round' : '')}>
        {shown ? (
          <img
            src={shown}
            alt={`${label} preview`}
            style={preview && round ? { objectFit: 'cover', padding: 0 } : undefined}
          />
        ) : (
          <span aria-hidden="true">{round ? fallback : 'No photo'}</span>
        )}
      </div>
      <input id={id} className="adm-file" type="file" accept="image/png,image/jpeg,image/webp" onChange={pick} />
      <small className="adm-muted">{hint} You can crop it after choosing.</small>
      <div className="adm-row-actions adm-left-actions">
        {value.file && original && (
          <button type="button" className="adm-btn" onClick={() => setCrop(original)}>
            Adjust crop
          </button>
        )}
        {(value.file || (currentUrl && !value.remove)) && (
          <button type="button" className="adm-btn" onClick={() => onChange({ file: null, remove: true })}>
            Remove {label.toLowerCase()}
          </button>
        )}
        {!value.file && value.remove && currentUrl && (
          <button type="button" className="adm-btn" onClick={() => onChange({ file: null, remove: false })}>
            Keep current {label.toLowerCase()}
          </button>
        )}
      </div>
      {crop && (
        <ImageCropper
          file={crop}
          aspect={aspect}
          round={round}
          maxOut={maxOut}
          name={label.toLowerCase().replace(/\s+/g, '-')}
          title={`Crop ${label.toLowerCase()}`}
          onCancel={() => setCrop(null)}
          onDone={(out) => {
            setOriginal(crop);
            setCrop(null);
            onChange({ file: out, remove: false });
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Choose which published plants belong to this institution            */
/* ------------------------------------------------------------------ */
function PlantAssignments({ institutionId }) {
  const st = useLoad(async () => {
    const { data, error } = await supabase
      .from('plants')
      .select('id, scientific_name, local_name, institution_id')
      .eq('status', 'published')
      .order('scientific_name', { ascending: true })
      .limit(1000);
    if (error) throw error;
    return { plants: data ?? [] };
  }, [institutionId]);

  return (
    <PageState st={st}>
      {({ plants }) => <Assigner key={institutionId} plants={plants} institutionId={institutionId} />}
    </PageState>
  );
}

const SHOW_LIMIT = 200;

function Assigner({ plants, institutionId }) {
  const { toast } = useAdminUI();

  const initial = useMemo(
    () => new Set(plants.filter((p) => p.institution_id === institutionId).map((p) => p.id)),
    [plants, institutionId]
  );
  const [saved, setSaved] = useState(initial);
  const [picked, setPicked] = useState(() => new Set(initial));
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const needle = query.trim().toLowerCase();
  const matches = plants.filter(
    (p) => !needle || `${p.local_name || ''} ${p.scientific_name || ''}`.toLowerCase().includes(needle)
  );
  const shown = matches.slice(0, SHOW_LIMIT);

  const toAdd = [...picked].filter((pid) => !saved.has(pid));
  const toRemove = [...saved].filter((pid) => !picked.has(pid));
  const dirty = toAdd.length > 0 || toRemove.length > 0;

  function toggle(pid) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(pid)) next.delete(pid);
      else next.add(pid);
      return next;
    });
  }

  async function save() {
    if (busy || !dirty) return;
    setBusy(true);
    setError('');
    try {
      if (toAdd.length > 0) {
        const { data, error: addError } = await supabase
          .from('plants')
          .update({ institution_id: institutionId })
          .in('id', toAdd)
          .select('id');
        if (addError) throw addError;
        if (!data || data.length !== toAdd.length) {
          throw new Error('Some plants could not be updated. Check that admins are allowed to edit plants.');
        }
      }
      if (toRemove.length > 0) {
        const { data, error: removeError } = await supabase
          .from('plants')
          .update({ institution_id: null })
          .in('id', toRemove)
          .eq('institution_id', institutionId)
          .select('id');
        if (removeError) throw removeError;
        if (!data || data.length !== toRemove.length) {
          throw new Error('Some plants could not be updated. Check that admins are allowed to edit plants.');
        }
      }
      setSaved(new Set(picked));
      toast('Plant list saved.');
    } catch (err) {
      console.error('Saving plant assignments failed:', err);
      setError(err?.message || 'We couldn’t save the plant list. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="adm-card adm-form" style={{ maxWidth: 'none' }} aria-labelledby="inst-plants-title">
      <h2 id="inst-plants-title">Plants in this institution ({picked.size})</h2>
      <p className="adm-muted">
        Tick the published plants that belong here. They appear in the institution’s Plant Catalogue.
      </p>

      <div className="adm-field">
        <label htmlFor="inst-plant-search">Search plants</label>
        <input
          id="inst-plant-search" className="adm-input" type="search"
          value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Local or scientific name"
        />
      </div>

      {plants.length === 0 ? (
        <p className="adm-muted">There are no published plants yet.</p>
      ) : (
        <>
          <ul className="adm-pick" style={{ maxHeight: 'min(70vh, 800px)' }}>
            {shown.length === 0 && <li className="adm-muted">No plants match your search.</li>}
            {shown.map((p) => {
              const elsewhere = Boolean(p.institution_id) && p.institution_id !== institutionId;
              return (
                <li key={p.id}>
                  <label className={elsewhere ? 'adm-pick-off' : ''}>
                    <input
                      type="checkbox"
                      checked={picked.has(p.id)}
                      disabled={elsewhere}
                      onChange={() => toggle(p.id)}
                    />
                    <span>
                      <b>{p.local_name || p.scientific_name}</b>
                      {p.local_name && <i className="adm-sci"> {p.scientific_name}</i>}
                    </span>
                    {elsewhere && <small>In another institution</small>}
                  </label>
                </li>
              );
            })}
          </ul>
          {matches.length > SHOW_LIMIT && (
            <p className="adm-muted"><small>Showing the first {SHOW_LIMIT} of {matches.length}. Use the search to find others.</small></p>
          )}
        </>
      )}

      {error && <p className="adm-form-error" role="alert">{error}</p>}

      <div className="adm-actions">
        <button type="button" className="adm-btn adm-btn-gold" disabled={!dirty || busy} onClick={save}>
          {busy ? 'Saving…' : 'Save plant list'}
        </button>
      </div>
    </section>
  );
}