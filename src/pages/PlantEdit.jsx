import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, ChevronDown, FileText, ImagePlus, Info, Layers, Leaf, Plus, Tag, X } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../context/AuthContext';
import { describeError } from '../lib/errors';
import StatusBadge from '../components/StatusBadge';
import { CONSERVATION, ZONES, cap, isWebUrl, linksOf, photosOf } from '../lib/plants';
import '../styles/style.css';
import '../styles/plants.css';

const MAX_PHOTOS = 6;
const MAX_MB = 5;

const EMPTY = {
  local_name: '', scientific_name: '', description: '',
  habitat: '', source_collection: '', local_uses: '', identifying_features: '',
  biology: '', ecology: '', cultivation: '',
  ecological_zone: '', conservation_status: '',
  domain: 'Eukarya', kingdom: 'Plantae', phylum: '', class_name: '', order_name: '',
  family: '', genus: '',
  collected_on: '', source: '',
};

// Columns that may be saved as empty (stored as null)
const OPTIONAL = [
  'local_name', 'description', 'habitat', 'source_collection', 'local_uses', 'identifying_features',
  'biology', 'ecology', 'cultivation',
  'conservation_status', 'domain', 'kingdom', 'phylum', 'class_name', 'order_name', 'source',
];

// Everything except Additional information must be filled in before submitting for verification
// (photos are checked separately). Selects say "Choose" instead of "Add".
const REQUIRED_TO_SUBMIT = [
  ['local_name', 'local name'],
  ['scientific_name', 'scientific name'],
  ['description', 'description'],
  ['habitat', 'habitat'],
  ['source_collection', 'source collection'],
  ['local_uses', 'local uses'],
  ['identifying_features', 'identifying features'],
  ['biology', 'biology'],
  ['ecology', 'ecology'],
  ['cultivation', 'cultivation'],
  ['conservation_status', 'conservation status'],
  ['phylum', 'phylum'],
  ['class_name', 'class'],
  ['order_name', 'order'],
  ['family', 'family'],
  ['genus', 'genus'],
  ['ecological_zone', 'ecological zone'],
  ['source', 'source'],
];
const SELECT_KEYS = ['conservation_status', 'ecological_zone'];

// The form is split into groups. These are the required fields of each group (used for the
// progress bar and the little "3/5" counters). Together they match REQUIRED_TO_SUBMIT + photos.
const GROUP_KEYS = {
  identity: ['local_name', 'scientific_name', 'source'],
  classification: ['ecological_zone', 'conservation_status', 'phylum', 'class_name', 'order_name', 'family', 'genus'],
  about: ['description', 'identifying_features', 'biology'],
  habitat: ['habitat', 'source_collection', 'local_uses', 'ecology', 'cultivation'],
};

// Order of the section chips at the top of the form
const SECTIONS = [
  { id: 'identity', label: 'Identity' },
  { id: 'photos', label: 'Photos & links' },
  { id: 'classification', label: 'Classification' },
  { id: 'about', label: 'About' },
  { id: 'habitat', label: 'Habitat & use' },
  { id: 'extra', label: 'Extra' },
];

const newKey = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

// Taxonomy ranks that are typed or chosen from the catalogue.
// `rank` is what taxonomy_definitions stores, `field` is the matching column in `plants`.
const TAXA = [
  { rank: 'phylum',  field: 'phylum',     label: 'Phylum',  id: 't-phylum' },
  { rank: 'class',   field: 'class_name', label: 'Class',   id: 't-class' },
  { rank: 'order',   field: 'order_name', label: 'Order',   id: 't-order' },
  { rank: 'family',  field: 'family',     label: 'Family',  id: 't-family' },
  { rank: 'genus',   field: 'genus',      label: 'Genus',   id: 't-genus' },
];
const MIN_DEFINITION = 10;
const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

// Still a normal text box you can type in. While you type it filters the saved names; if what you typed
// is not saved yet, the last row offers to add it as a new one, which requires a definition.
// freeText = no "add new" / definition step (used for local and scientific names, where any new name is fine).
// onCommit(name) fires when the person picks or finishes typing a saved name that differs from what they started with.
// Defined outside PlantEdit so typing never remounts it and drops focus.
function Combobox({
  id, label, noun, placeholder, freeText, value, options, definition, pending, canAdd, loading,
  onChange, onAddNew, onCommit,
}) {
  const [open, setOpen] = useState(false);
  const [dirty, setDirty] = useState(false);   // only filter the list once the person has typed
  const [active, setActive] = useState(-1);
  const [drafting, setDrafting] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [draftError, setDraftError] = useState('');
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const startValue = useRef('');   // what the box held when it got focus

  const rankName = noun ?? label.toLowerCase();
  const typed = value.trim();
  const exact = options.find((o) => same(o, typed));
  const pendingActive = Boolean(pending) && Boolean(typed) && same(pending.name, typed);
  const query = dirty ? typed.toLowerCase() : '';
  const shown = query ? options.filter((o) => o.toLowerCase().includes(query)) : options;
  const showAdd = !freeText && Boolean(typed) && !exact && !pendingActive;
  const items = [...shown.map((name) => ({ kind: 'option', name })), ...(showAdd ? [{ kind: 'add' }] : [])];
  const panelOpen = !freeText && drafting && Boolean(typed) && !exact;

  useEffect(() => {
    if (open && active >= 0) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const choose = (name) => {
    onChange(name);
    if (onCommit && !same(name, startValue.current)) onCommit(name);
    startValue.current = name;
    setOpen(false); setDirty(false); setActive(-1); setDrafting(false);
  };

  const startAdd = () => {
    setDraftText(pendingActive ? pending.definition : '');
    setDraftError('');
    setDrafting(true); setOpen(false); setActive(-1);
  };

  const saveDefinition = () => {
    const text = draftText.trim();
    if (text.length < MIN_DEFINITION) {
      setDraftError(text
        ? `Write a bit more: a definition needs at least ${MIN_DEFINITION} characters (you have ${text.length}).`
        : `Write a definition for the ${rankName} “${typed}” before adding it.`);
      return;
    }
    onAddNew(typed, text);
    setDrafting(false);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true); else setActive((a) => Math.min(a + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (open) setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = open ? items[active] : undefined;
      if (item?.kind === 'option') choose(item.name);
      else if (item?.kind === 'add') { if (canAdd) startAdd(); }
      else if (exact) choose(exact);
      else if (showAdd && canAdd) startAdd();
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  const handleBlur = () => {
    setOpen(false); setDirty(false); setActive(-1);
    const canonical = exact ?? typed;          // snap to the saved spelling, trim stray spaces
    if (canonical !== value) onChange(canonical);
    if (onCommit && exact && !same(exact, startValue.current)) onCommit(exact);
    startValue.current = canonical;
  };

  const toggleList = () => {
    if (open) { setOpen(false); return; }
    inputRef.current?.focus();
    setOpen(true);
  };

  return (
    <>
      <div className="combo">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `${id}-opt-${active}` : undefined}
          autoComplete="off"
          placeholder={placeholder ?? 'Type or choose…'}
          value={value}
          onChange={(e) => { onChange(e.target.value); setDirty(true); setOpen(true); setActive(-1); }}
          onFocus={() => { startValue.current = value; setOpen(true); }}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
        />
        <button type="button" className="combo-toggle" tabIndex={-1} aria-label={`Show saved ${rankName} options`}
          onMouseDown={(e) => e.preventDefault()} onClick={toggleList}>
          <ChevronDown size={18} />
        </button>

        {open && (
          <ul className="combo-list" id={`${id}-list`} role="listbox" ref={listRef}>
            {items.length === 0 && (
              <li className="combo-empty">
                {loading ? 'Loading saved names…' : freeText ? 'No saved names yet. Just type one.' : `No saved ${rankName} names yet. Type one to add it.`}
              </li>
            )}
            {items.map((it, i) => (it.kind === 'option' ? (
              <li
                key={`o-${it.name}`} id={`${id}-opt-${i}`} role="option" aria-selected={it.name === exact}
                className={`combo-opt${i === active ? ' active' : ''}${it.name === exact ? ' selected' : ''}`}
                onMouseDown={(e) => { e.preventDefault(); choose(it.name); }}
              >
                <span>{it.name}</span>
                {it.name === exact && <Check size={16} />}
              </li>
            ) : (
              <li
                key="add" id={`${id}-opt-${i}`} role="option" aria-selected="false" aria-disabled={!canAdd}
                className={`combo-add${i === active ? ' active' : ''}`}
                onMouseDown={(e) => { e.preventDefault(); if (canAdd) startAdd(); }}
              >
                <Plus size={14} />
                <span>
                  {canAdd
                    ? <>Add “{typed}” as a new {rankName}</>
                    : <>“{typed}” isn’t saved yet, and new names can’t be added right now (see the message above)</>}
                </span>
              </li>
            )))}
          </ul>
        )}
      </div>

      {panelOpen && (
        <div className="combo-panel">
          <label htmlFor={`${id}-def`}>Definition of the {rankName} “{typed}” <span className="req">*</span></label>
          <textarea
            id={`${id}-def`} rows={4} autoFocus value={draftText}
            placeholder={`What defines ${typed}? For example, what its members have in common.`}
            onChange={(e) => { setDraftText(e.target.value); setDraftError(''); }}
          />
          {draftError && <span className="err-text">{draftError}</span>}
          <div className="combo-panel-actions">
            <button type="button" className="text-btn" onClick={saveDefinition}>Save definition</button>
            <button type="button" className="text-btn muted" onClick={() => setDrafting(false)}>Cancel</button>
          </div>
        </div>
      )}

      {!panelOpen && pendingActive && (
        <div className="combo-note">
          <strong>New {rankName}</strong>: it will be added to the catalogue when you save.
          <p>{pending.definition}</p>
          <button type="button" className="text-btn" onClick={startAdd}>Edit definition</button>
        </div>
      )}

      {!panelOpen && !pendingActive && exact && definition && <p className="combo-def">{definition}</p>}
    </>
  );
}

// Shimmering placeholder shown while an existing plant is being loaded for editing.
function EditSkeleton() {
  return (
    <div className="edit-form sk-scope" role="status" aria-busy="true" aria-label="Loading plant form">
      <div className="skeleton skeleton-card-tall" style={{ marginBottom: 14 }} />
      <div className="ef-sections">
        {[0, 1, 2].map((i) => (
          <div className="ef-card" key={i} style={{ '--i': i }}>
            <div className="skeleton skeleton-title" />
            <div className="ef-skel-grid">
              <div className="skeleton skeleton-input" />
              <div className="skeleton skeleton-input" />
              <div className="skeleton skeleton-input" />
              <div className="skeleton skeleton-input" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function PlantEdit() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { profile } = useAuth();

  const [form, setForm] = useState(EMPTY);
  const [photos, setPhotos] = useState([]);          // { key, id?, url, file? }
  const [removedPhotoIds, setRemovedPhotoIds] = useState([]);
  const [links, setLinks] = useState([]);            // { key, url, label }
  // Additional information: free-form sections, each a subtitle + an explanation.
  // A new plant starts with one empty section so it is visible (and validated) right away.
  const [sections, setSections] = useState(() =>
    (id ? [] : [{ key: newKey(), title: '', body: '' }]));   // { key, title, body }
  const [meta, setMeta] = useState({ status: 'draft', verifier: null });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [activeSection, setActiveSection] = useState(SECTIONS[0].id);
  const formRef = useRef(null);
  const navRef = useRef(null);
  const actionsRef = useRef(null);

  const [loadError, setLoadError] = useState('');

  // ---------- taxonomy catalogue (what the Phylum … Species boxes can choose from) ----------
  const [catalogue, setCatalogue] = useState({ ready: false, fromPlants: {}, names: [], sources: [], defs: [], plantsError: '', defsError: '' });
  const [initialTax, setInitialTax] = useState({});   // values this plant already had when it was opened
  const [newTaxa, setNewTaxa] = useState({});         // { family: { name, definition } } waiting to be saved

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next = { ready: true, fromPlants: {}, names: [], sources: [], defs: [], plantsError: '', defsError: '' };
      try {
        const { data, error, status } = await supabase.from('plants')
          .select([...TAXA.map((t) => t.field), 'local_name', 'scientific_name', 'source'].join(',')).limit(5000);
        if (error) next.plantsError = describeError(error, 'loading the taxonomy catalogue', status);
        else {
          for (const t of TAXA) next.fromPlants[t.rank] = (data ?? []).map((r) => r[t.field]).filter(Boolean);
          next.names = (data ?? []).map((r) => ({ local: r.local_name ?? '', sci: r.scientific_name ?? '' }));
          next.sources = (data ?? []).map((r) => r.source).filter(Boolean);
        }
      } catch (err) {
        next.plantsError = describeError(err, 'loading the taxonomy catalogue');
      }
      try {
        const { data, error, status } = await supabase.from('taxonomy_definitions')
          .select('rank, name, definition').limit(5000);
        if (error) next.defsError = describeError(error, 'loading the taxonomy definitions', status);
        else next.defs = data ?? [];
      } catch (err) {
        next.defsError = describeError(err, 'loading the taxonomy definitions');
      }
      if (!cancelled) setCatalogue(next);
    })();
    return () => { cancelled = true; };
  }, []);

  // saved names per rank: definitions + names already used by plants + what this plant already has
  const taxOptions = useMemo(() => {
    const out = {};
    for (const t of TAXA) {
      const seen = new Map();
      const add = (v) => {
        const text = String(v ?? '').trim();
        if (text && !seen.has(text.toLowerCase())) seen.set(text.toLowerCase(), text);
      };
      catalogue.defs.filter((d) => d.rank === t.rank).forEach((d) => add(d.name));
      (catalogue.fromPlants[t.rank] ?? []).forEach(add);
      add(initialTax[t.field]);
      out[t.rank] = [...seen.values()].sort((a, b) => a.localeCompare(b));
    }
    return out;
  }, [catalogue, initialTax]);

  // saved sources for the Source box (spelling is matched ignoring capital letters)
  const sourceOptions = useMemo(() => {
    const seen = new Map();
    for (const v of [...catalogue.sources, initialTax.source]) {
      const text = String(v ?? '').trim();
      if (text && !seen.has(text.toLowerCase())) seen.set(text.toLowerCase(), text);
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }, [catalogue, initialTax]);

  // saved local / scientific names for the two name boxes
  const nameOptions = useMemo(() => {
    const build = (pick, initial) => {
      const seen = new Map();
      for (const v of [...catalogue.names.map(pick), initial]) {
        const text = String(v ?? '').trim();
        if (text && !seen.has(text.toLowerCase())) seen.set(text.toLowerCase(), text);
      }
      return [...seen.values()].sort((a, b) => a.localeCompare(b));
    };
    return {
      local: build((n) => n.local, initialTax.local_name),
      sci: build((n) => n.sci, initialTax.scientific_name),
    };
  }, [catalogue, initialTax]);

  const findOption = (rank, value) => (taxOptions[rank] ?? []).find((o) => same(o, value));
  const pendingFor = (rank, value) => {
    const p = newTaxa[rank];
    return p && String(value).trim() && same(p.name, value) ? p : null;
  };
  const definitionFor = (rank, value) =>
    catalogue.defs.find((d) => d.rank === rank && same(d.name, value))?.definition ?? '';
  const canonicalTaxon = (rank, value) => findOption(rank, value) ?? pendingFor(rank, value)?.name ?? value.trim();
  const canAdd = catalogue.ready && !catalogue.defsError;

  // ---------- load the record when editing ----------
  useEffect(() => {
    if (!isEdit) return;
    let cancelled = false;

    supabase.from('plants')
      .select('*, plant_media(*), verifier:profiles!plants_verified_by_fkey(full_name)')
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) { setLoadError(describeError(error, 'loading this plant')); setLoading(false); return; }
        if (!data) { navigate('/manage', { replace: true }); return; }
        if (data.created_by !== profile.id && profile.role !== 'admin') {
          navigate(`/plants/${id}`, { replace: true });
          return;
        }
        const next = { ...EMPTY };
        for (const k of Object.keys(EMPTY)) next[k] = data[k] ?? '';
        next.domain = EMPTY.domain;
        next.kingdom = EMPTY.kingdom;
        setForm(next);
        setInitialTax(Object.fromEntries([...TAXA.map((t) => t.field), 'local_name', 'scientific_name', 'source'].map((k) => [k, next[k]])));
        setPhotos(photosOf(data).map((m) => ({ key: m.id, id: m.id, url: m.url })));
        setLinks(linksOf(data).map((m) => ({ key: m.id, url: m.url, label: m.caption ?? '' })));
        setSections(
          (Array.isArray(data.additional_info) ? data.additional_info : []).map((s) => ({
            key: newKey(), title: s?.title ?? '', body: s?.body ?? '',
          })),
        );
        setMeta({ status: data.status, verifier: data.verifier?.full_name ?? null });
        setLoading(false);
      });

    return () => { cancelled = true; };
  }, [id, isEdit, navigate, profile.id, profile.role]);

  // Highlights the chip of the section that is currently on screen.
  // Must stay above the early returns below (hooks cannot be called conditionally).
  useEffect(() => {
    if (loading || loadError || typeof IntersectionObserver === 'undefined') return undefined;
    const els = SECTIONS.map((s) => document.getElementById(`sec-${s.id}`)).filter(Boolean);
    if (els.length === 0) return undefined;
    const io = new IntersectionObserver((entries) => {
      const visible = entries
        .filter((en) => en.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) setActiveSection(visible[0].target.id.replace('sec-', ''));
    }, { rootMargin: '-90px 0px -55% 0px', threshold: 0 });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [loading, loadError]);

  // A sticky element measures from the content edge of its scroll container, so padding on that
  // container leaves a gap between the element and the edge. The section bar is pulled up by the top
  // padding so it sits flush at the top, and the action bar is pulled down by the bottom padding so it
  // keeps a small fixed distance from the bottom (also at the very end of the page).
  // Must stay above the early returns below (hooks cannot be called conditionally).
  useEffect(() => {
    const bar = navRef.current;
    const actions = actionsRef.current;
    if (loading || loadError || !bar) return undefined;
    const ACTION_GAP = 12;   // px between the action bar and the bottom edge
    // The real scroll container: the nearest ancestor that scrolls (auto/scroll/overlay) and has
    // overflowing content. An ancestor that only clips (overflow: hidden) is used as a last resort.
    const findScroller = () => {
      let clip = null;
      let el = bar.parentElement;
      while (el && el !== document.body && el !== document.documentElement) {
        const oy = getComputedStyle(el).overflowY;
        if (/(auto|scroll|overlay)/.test(oy)) {
          if (el.scrollHeight > el.clientHeight + 1) return el;
          if (!clip) clip = el;
        } else if (oy === 'hidden' && !clip) {
          clip = el;
        }
        el = el.parentElement;
      }
      return clip;
    };
    let scroller = null;
    const fit = () => {
      scroller = findScroller();
      const el = scroller;
      const cs = el ? getComputedStyle(el) : null;
      const padTop = cs ? parseFloat(cs.paddingTop) || 0 : 0;
      // Distance between the scroller's content edge (where sticky measures from) and the bottom of
      // what is actually visible. Measured, so it is right even when padding or the viewport differ.
      let below = 0;
      if (el && cs) {
        const r = el.getBoundingClientRect();
        const contentBottom = r.bottom - (parseFloat(cs.borderBottomWidth) || 0) - (parseFloat(cs.paddingBottom) || 0);
        const visibleBottom = Math.min(r.bottom, window.innerHeight);
        below = Math.max(0, visibleBottom - contentBottom);
      }
      bar.style.top = padTop > 0 ? `${-padTop}px` : '';
      if (actions) {
        actions.style.bottom = `${ACTION_GAP - below}px`;
        actions.style.marginBottom = below > ACTION_GAP ? `${ACTION_GAP - below}px` : '';
      }
    };
    fit();
    window.addEventListener('resize', fit);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    if (ro) { ro.observe(document.body); if (scroller) ro.observe(scroller); }
    return () => {
      window.removeEventListener('resize', fit);
      if (ro) ro.disconnect();
      bar.style.top = '';
      if (actions) { actions.style.bottom = ''; actions.style.marginBottom = ''; }
    };
  }, [loading, loadError]);

  const set = (key) => (e) => {
    const { value } = e.target;
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((er) => (er[key] ? { ...er, [key]: undefined } : er));
  };

  const changeTax = (field) => (value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((er) => (er[field] ? { ...er, [field]: undefined } : er));
  };
  const addNewTaxon = (t) => (name, definition) => {
    setNewTaxa((n) => ({ ...n, [t.rank]: { name, definition } }));
    setErrors((er) => (er[t.field] ? { ...er, [t.field]: undefined } : er));
  };

  // Local name <-> scientific name. Picking a saved name fills in the name saved with it (both ways).
  // Both boxes stay editable. If a name is saved with several partners we cannot pick one, so we say so.
  const [nameHint, setNameHint] = useState({ field: '', text: '' });
  const changeName = (field) => (value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((er) => (er[field] ? { ...er, [field]: undefined } : er));
    setNameHint((h) => (h.field === field ? { field: '', text: '' } : h));
  };
  const commitName = (from) => (value) => {
    const fromLocal = from === 'local_name';
    const into = fromLocal ? 'scientific_name' : 'local_name';
    const partners = [];
    for (const n of catalogue.names) {
      if (!same(fromLocal ? n.local : n.sci, value)) continue;
      const p = (fromLocal ? n.sci : n.local).trim();
      if (p && !partners.some((x) => same(x, p))) partners.push(p);
    }
    if (partners.length === 1) {
      setForm((f) => ({ ...f, [into]: partners[0] }));
      setErrors((er) => (er[into] ? { ...er, [into]: undefined } : er));
      setNameHint({ field: '', text: '' });
    } else if (partners.length > 1) {
      const kind = fromLocal ? 'scientific names' : 'local names';
      setNameHint({
        field: into,
        text: `“${value}” is saved with more than one of these ${kind} (${partners.join(', ')}). Pick or type the right one.`,
      });
    } else {
      setNameHint({ field: '', text: '' });
    }
  };

  // ---------- photos ----------
  const addPhotos = (e) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    const room = MAX_PHOTOS - photos.length;
    const accepted = [];
    let problem = '';
    for (const f of files.slice(0, room)) {
      if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { problem = 'Photos must be JPG, PNG or WebP.'; continue; }
      if (f.size > MAX_MB * 1024 * 1024) { problem = `“${f.name}” is larger than ${MAX_MB} MB.`; continue; }
      accepted.push({ key: newKey(), url: URL.createObjectURL(f), file: f });
    }
    if (files.length > room) problem = `You can add up to ${MAX_PHOTOS} photos.`;
    setFormError(problem);
    setPhotos((p) => [...p, ...accepted]);
    setErrors((er) => ({ ...er, photos: undefined }));
  };

  const removePhoto = (photo) => {
    if (photo.id) setRemovedPhotoIds((r) => [...r, photo.id]);
    if (photo.file) URL.revokeObjectURL(photo.url);
    setPhotos((ps) => ps.filter((p) => p.key !== photo.key));
  };

  // ---------- links ----------
  const addLink = () => setLinks((l) => [...l, { key: newKey(), url: '', label: '' }]);
  const updateLink = (key, field, value) =>
    setLinks((l) => l.map((x) => (x.key === key ? { ...x, [field]: value } : x)));
  const removeLink = (key) => setLinks((l) => l.filter((x) => x.key !== key));

  // ---------- additional information sections ----------
  const addSection = () => setSections((s) => [...s, { key: newKey(), title: '', body: '' }]);
  const updateSection = (key, prop, value) => {
    setSections((s) => s.map((x) => (x.key === key ? { ...x, [prop]: value } : x)));
    setErrors((er) => ({ ...er, [`sec-${prop}-${key}`]: undefined }));
  };
  const removeSection = (key) => setSections((s) => s.filter((x) => x.key !== key));

  // ---------- validation ----------
  const validate = (forReview) => {
    const e = {};
    if (!form.scientific_name.trim()) e.scientific_name = 'Scientific name is required.';
    if (!form.family.trim()) e.family = 'Family is required.';
    if (!form.genus.trim()) e.genus = 'Genus is required.';
    if (!form.ecological_zone) e.ecological_zone = 'Choose an ecological zone.';
    if (links.some((l) => l.url.trim() && !isWebUrl(l.url.trim()))) {
      e.links = 'Links must start with http:// or https://';
    }
    // Taxonomy names must come from the catalogue, or be new ones that come with a definition
    if (!catalogue.plantsError) {
      for (const t of TAXA) {
        const v = form[t.field].trim();
        if (!v || e[t.field]) continue;
        if (!findOption(t.rank, v) && !pendingFor(t.rank, v)) {
          e[t.field] = `“${v}” isn't in the catalogue yet. Pick one from the list, or choose “Add … as a new ${t.label.toLowerCase()}” and write its definition.`;
        }
      }
    }
    if (forReview) {
      if (photos.length === 0) e.photos = 'Add at least one photo before submitting.';
      for (const [key, label] of REQUIRED_TO_SUBMIT) {
        if (e[key] || String(form[key]).trim()) continue;   // already flagged, or filled in
        e[key] = `${SELECT_KEYS.includes(key) ? 'Choose the' : 'Add the'} ${label} before submitting.`;
      }
    }
    // Additional information is optional: a completely empty section is skipped,
    // but a half-filled one is flagged so nothing is lost silently.
    for (const s of sections) {
      const hasTitle = Boolean(s.title.trim());
      const hasBody = Boolean(s.body.trim());
      if (!hasTitle && !hasBody) continue;
      if (!hasTitle) e[`sec-title-${s.key}`] = 'Add a subtitle.';
      if (!hasBody) e[`sec-body-${s.key}`] = 'Add an explanation.';
    }
    return e;
  };

  // ---------- save ----------
  const save = async (targetStatus) => {
    setFormError('');
    if (!catalogue.ready) {
      setFormError('The taxonomy catalogue is still loading. Please try again in a moment.');
      return;
    }
    const e = validate(targetStatus === 'pending');
    setErrors(e);
    if (Object.keys(e).length > 0) {
      requestAnimationFrame(() =>
        formRef.current?.querySelector('.has-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return;
    }

    setSaving(true);
    try {
      const payload = {
        scientific_name: form.scientific_name.trim(),
        family: form.family.trim(),
        genus: form.genus.trim(),
        ecological_zone: form.ecological_zone,
        collected_on: form.collected_on || null,
        status: targetStatus,
      };
      for (const k of OPTIONAL) payload[k] = form[k].trim() || null;
      payload.domain = EMPTY.domain;
      payload.kingdom = EMPTY.kingdom;

      // use the saved spelling of each taxonomy name (or the new name that has a definition)
      for (const t of TAXA) payload[t.field] = form[t.field].trim() ? canonicalTaxon(t.rank, form[t.field]) : null;
      // species is the same as the scientific name, so the column just mirrors it
      payload.species = payload.scientific_name;

      // new taxonomy names: save their definitions first, so the catalogue is never missing one
      const added = [];
      for (const t of TAXA) {
        const p = pendingFor(t.rank, form[t.field]);
        if (!p || findOption(t.rank, p.name)) continue;
        const { error } = await supabase.from('taxonomy_definitions')
          .insert({ rank: t.rank, name: p.name, definition: p.definition, created_by: profile.id });
        // 23505 = someone saved the same name a moment ago, which is fine
        if (error && error.code !== '23505') throw error;
        added.push({ rank: t.rank, name: p.name, definition: p.definition });
      }
      if (added.length > 0) setCatalogue((c) => ({ ...c, defs: [...c.defs, ...added] }));
      payload.additional_info = sections
        .map((s) => ({ title: s.title.trim(), body: s.body.trim() }))
        .filter((s) => s.title && s.body);

      let plantId = id;
      if (isEdit) {
        const { error } = await supabase.from('plants').update(payload).eq('id', id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from('plants').insert({ ...payload, created_by: profile.id }).select('id').single();
        if (error) throw error;
        plantId = data.id;
      }

      // photos: remove deleted ones, upload new ones
      if (removedPhotoIds.length > 0) {
        const { error } = await supabase.from('plant_media').delete().in('id', removedPhotoIds);
        if (error) throw error;
      }
      for (const p of photos.filter((x) => x.file)) {
        const ext = p.file.type === 'image/png' ? 'png' : p.file.type === 'image/webp' ? 'webp' : 'jpg';
        const path = `${plantId}/${newKey()}.${ext}`;
        const up = await supabase.storage.from('plant-media').upload(path, p.file, { contentType: p.file.type });
        if (up.error) throw up.error;
        const { data: pub } = supabase.storage.from('plant-media').getPublicUrl(path);
        const ins = await supabase.from('plant_media')
          .insert({ plant_id: plantId, media_type: 'image', url: pub.publicUrl, added_by: profile.id });
        if (ins.error) throw ins.error;
      }

      // links: replace the whole list
      const del = await supabase.from('plant_media').delete().eq('plant_id', plantId).eq('media_type', 'external_link');
      if (del.error) throw del.error;
      const rows = links
        .filter((l) => l.url.trim())
        .map((l) => ({
          plant_id: plantId, media_type: 'external_link',
          url: l.url.trim(), caption: l.label.trim() || null, added_by: profile.id,
        }));
      if (rows.length > 0) {
        const ins = await supabase.from('plant_media').insert(rows);
        if (ins.error) throw ins.error;
      }

      const notice =
        targetStatus === 'pending' ? 'Submitted. An admin will verify it before it is published.'
        : targetStatus === 'draft' ? 'Draft saved.'
        : 'Changes saved.';
      navigate('/manage', { state: { notice } });
    } catch (err) {
      console.error(err);
      setFormError(describeError(err, 'saving the plant'));
      setSaving(false);
    }
  };

  if (loadError) return <p className="error-banner" role="alert">{loadError}</p>;
  if (loading) return <EditSkeleton />;

  const field = (key) => `field${errors[key] ? ' has-error' : ''}`;
  const status = meta.status;

  // ---------- progress (required fields only) ----------
  const isFilled = (k) => String(form[k] ?? '').trim() !== '';
  const tally = (keys) => ({ done: keys.filter(isFilled).length, total: keys.length });
  const counts = {
    identity: tally(GROUP_KEYS.identity),
    photos: { done: photos.length > 0 ? 1 : 0, total: 1 },
    classification: tally(GROUP_KEYS.classification),
    about: tally(GROUP_KEYS.about),
    habitat: tally(GROUP_KEYS.habitat),
  };
  const doneAll = Object.values(counts).reduce((n, c) => n + c.done, 0);
  const totalAll = Object.values(counts).reduce((n, c) => n + c.total, 0);
  const pct = totalAll > 0 ? Math.round((doneAll / totalAll) * 100) : 0;

  const goTo = (sectionId) => {
    document.getElementById(`sec-${sectionId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // "3/5" counter, or a tick once the group is complete. Sections without required fields show nothing.
  const countBadge = (sectionId, className) => {
    const c = counts[sectionId];
    if (!c) return null;
    const complete = c.done === c.total;
    return (
      <span className={`${className}${complete ? ' done' : ''}`}>
        {complete ? <Check size={12} aria-label="Complete" /> : `${c.done}/${c.total}`}
      </span>
    );
  };

  // A titled paragraph box (Habitat, Ecology, ...). Plain function, not a component,
  // so typing never remounts the textarea and drops focus.
  const textSection = (key, label, placeholder, rows = 4, full = false) => (
    <div className={`${field(key)}${full ? ' ef-full' : ''}`}>
      <label htmlFor={`f-${key}`}>{label} <span className="req">*</span></label>
      <textarea id={`f-${key}`} rows={rows} value={form[key]} onChange={set(key)} placeholder={placeholder} />
      {errors[key] && <span className="err-text">{errors[key]}</span>}
    </div>
  );

  // One grouped card. Plain function for the same reason as above.
  const card = (sectionId, Icon, title, sub, index, body) => (
    <section id={`sec-${sectionId}`} className="ef-card" style={{ '--i': index }} aria-labelledby={`h-${sectionId}`}>
      <header className="ef-card-head">
        <span className="ef-card-icon" aria-hidden="true"><Icon size={18} /></span>
        <div className="ef-card-titles">
          <h2 className="ef-card-title" id={`h-${sectionId}`}>{title}</h2>
          <p className="ef-card-sub">{sub}</p>
        </div>
        {countBadge(sectionId, 'ef-count')}
      </header>
      <div className="ef-card-body">{body}</div>
    </section>
  );

  return (
    <div className="edit-form" ref={formRef}>
      {formError && <p className="error-banner" role="alert">{formError}</p>}
      {catalogue.plantsError && <p className="error-banner" role="alert">{catalogue.plantsError}</p>}
      {catalogue.defsError && (
        <p className="error-banner" role="alert">{catalogue.defsError} New taxonomy names can’t be added until this is fixed.</p>
      )}

      {/* one sticky bar: section chips on the left, required-fields progress on the right */}
      <div className="ef-bar" ref={navRef}>
        <nav className="ef-nav" aria-label="Form sections">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              className="ef-chip"
              aria-current={activeSection === s.id ? 'true' : undefined}
              onClick={() => goTo(s.id)}
            >
              {s.label}
              {countBadge(s.id, 'ef-chip-count')}
            </button>
          ))}
        </nav>
        <div className="ef-progress">
          <div className="ef-progress-track" role="progressbar" aria-label="Required fields completed"
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <div className="ef-progress-bar" style={{ width: `${pct}%` }} />
          </div>
          <span className="ef-progress-text">
            <strong>{doneAll}</strong> of {totalAll} required fields
          </span>
        </div>
      </div>

      <div className="ef-sections">
        {/* ---------- 1. identity ---------- */}
        {card('identity', Tag, 'Identity & source', 'Names, where the specimen came from and when it was collected.', 0, (
          <div className="ef-grid">
            <div className={field('local_name')}>
              <label htmlFor="f-local">Local name (Cebuano) <span className="req">*</span></label>
              <Combobox
                id="f-local"
                label="Local name"
                noun="local name"
                freeText
                placeholder="e.g. Nipa"
                value={form.local_name}
                options={nameOptions.local}
                loading={!catalogue.ready}
                onChange={changeName('local_name')}
                onCommit={commitName('local_name')}
              />
              {nameHint.field === 'local_name' && <span className="hint-text name-hint">{nameHint.text}</span>}
              {errors.local_name && <span className="err-text">{errors.local_name}</span>}
            </div>
            <div className={field('scientific_name')}>
              <label htmlFor="f-sci">Scientific name <span className="req">*</span></label>
              <Combobox
                id="f-sci"
                label="Scientific name"
                noun="scientific name"
                freeText
                placeholder="e.g. Nypa fruticans"
                value={form.scientific_name}
                options={nameOptions.sci}
                loading={!catalogue.ready}
                onChange={changeName('scientific_name')}
                onCommit={commitName('scientific_name')}
              />
              {nameHint.field === 'scientific_name' && <span className="hint-text name-hint">{nameHint.text}</span>}
              {errors.scientific_name && <span className="err-text">{errors.scientific_name}</span>}
            </div>
            <div className={field('source')}>
              <label htmlFor="f-source">Source <span className="req">*</span></label>
              <Combobox
                id="f-source"
                label="Source"
                noun="source"
                freeText
                placeholder="e.g. USC Catalogue"
                value={form.source}
                options={sourceOptions}
                loading={!catalogue.ready}
                onChange={changeName('source')}
              />
              {errors.source && <span className="err-text">{errors.source}</span>}
            </div>
            <div className="field">
              <label htmlFor="f-collected">Collected</label>
              <input id="f-collected" type="date" value={form.collected_on} onChange={set('collected_on')} />
            </div>
          </div>
        ))}

        {/* ---------- 2. photos and links ---------- */}
        {card('photos', ImagePlus, 'Photos & links', 'The first photo is shown as the main one. Links are optional.', 1, (
          <>
            <div className={`field${errors.photos ? ' has-error' : ''}`}>
              <span className="ef-field-label">Photos <span className="req">*</span></span>
              <div className="photo-grid">
                {photos.map((p, i) => (
                  <div className="photo-tile" key={p.key}>
                    <img src={p.url} alt={`Photo ${i + 1}`} />
                    {i === 0 && <span className="main-badge">Main</span>}
                    <button type="button" className="remove-btn" aria-label="Remove photo" onClick={() => removePhoto(p)}>
                      <X size={14} />
                    </button>
                  </div>
                ))}
                {photos.length < MAX_PHOTOS && (
                  <label className="add-tile">
                    <ImagePlus size={26} />
                    <span>Add photo</span>
                    <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={addPhotos} />
                  </label>
                )}
              </div>
              <span className="hint-text">
                JPG, PNG or WebP, up to {MAX_MB} MB each, {MAX_PHOTOS} photos max.
              </span>
              {errors.photos && <span className="err-text">{errors.photos}</span>}
            </div>

            <div className={`field${errors.links ? ' has-error' : ''}`}>
              <span className="ef-field-label">External links</span>
              {links.map((l) => (
                <div className="link-row" key={l.key}>
                  <input type="url" value={l.url} placeholder="https://…" aria-label="Link address"
                    onChange={(e) => updateLink(l.key, 'url', e.target.value)} />
                  <input type="text" value={l.label} placeholder="Label (optional)" aria-label="Link label"
                    onChange={(e) => updateLink(l.key, 'label', e.target.value)} />
                  <button type="button" className="icon-remove" aria-label="Remove link" onClick={() => removeLink(l.key)}>
                    <X size={16} />
                  </button>
                </div>
              ))}
              <button type="button" className="text-btn" onClick={addLink}><Plus size={16} /> Add a link</button>
              {errors.links && <span className="err-text">{errors.links}</span>}
            </div>
          </>
        ))}

        {/* ---------- 3. classification ---------- */}
        {card('classification', Layers, 'Classification', 'Where it lives, how threatened it is, and its place in the taxonomy.', 2, (
          <>
            <div className="ef-grid">
              <div className={field('ecological_zone')}>
                <label htmlFor="f-zone">Ecological zone <span className="req">*</span></label>
                <select id="f-zone" value={form.ecological_zone} onChange={set('ecological_zone')}>
                  <option value="">Choose…</option>
                  {ZONES.map((z) => <option key={z} value={z}>{cap(z)}</option>)}
                </select>
                {errors.ecological_zone && <span className="err-text">{errors.ecological_zone}</span>}
              </div>
              <div className={field('conservation_status')}>
                <label htmlFor="f-cons">Conservation status <span className="req">*</span></label>
                <select id="f-cons" value={form.conservation_status} onChange={set('conservation_status')}>
                  <option value="">Not specified</option>
                  {CONSERVATION.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                {errors.conservation_status && <span className="err-text">{errors.conservation_status}</span>}
              </div>
            </div>

            <h3 className="ef-subhead">Taxonomy</h3>
            <p className="hint-text tax-hint">
              Type to search the saved names. If yours is not listed, add it as a new one with its definition.
            </p>
            <div className="ef-grid cols-3">
              <div className="field"><label htmlFor="t-domain">Domain</label>
                <input id="t-domain" type="text" value={form.domain} readOnly aria-readonly="true" /></div>
              <div className="field"><label htmlFor="t-kingdom">Kingdom</label>
                <input id="t-kingdom" type="text" value={form.kingdom} readOnly aria-readonly="true" /></div>
              {TAXA.map((t) => (
                <div className={field(t.field)} key={t.rank}>
                  <label htmlFor={t.id}>{t.label} <span className="req">*</span></label>
                  <Combobox
                    id={t.id}
                    label={t.label}
                    value={form[t.field]}
                    options={taxOptions[t.rank] ?? []}
                    definition={definitionFor(t.rank, form[t.field])}
                    pending={newTaxa[t.rank]}
                    canAdd={canAdd}
                    loading={!catalogue.ready}
                    onChange={changeTax(t.field)}
                    onAddNew={addNewTaxon(t)}
                  />
                  {errors[t.field] && <span className="err-text">{errors[t.field]}</span>}
                </div>
              ))}
            </div>
          </>
        ))}

        {/* ---------- 4. about the plant ---------- */}
        {card('about', FileText, 'About the plant', 'A general overview, what makes it recognizable, and how it lives.', 3, (
          <div className="ef-grid">
            {textSection('description', 'Description', 'A short overview anyone can understand', 5, true)}
            {textSection('identifying_features', 'Identifying features', 'Leaves, flowers, fruit, bark… what makes it recognizable?', 5)}
            {textSection('biology', 'Biology', 'How the plant lives and grows: structure, life cycle, adaptations', 5)}
          </div>
        ))}

        {/* ---------- 5. habitat and use ---------- */}
        {card('habitat', Leaf, 'Habitat & use', 'Where it grows, how it is used, and how to grow it.', 4, (
          <div className="ef-grid">
            {textSection('habitat', 'Habitat', 'Where does it grow? (soil, water, elevation, region)')}
            {textSection('source_collection', 'Source collection', 'How the specimen was collected. Do not include exact coordinates.')}
            {textSection('local_uses', 'Local uses', 'Traditional or practical uses in the community')}
            {textSection('ecology', 'Ecology', 'How it interacts with its surroundings: pollinators, seed dispersal, role in the ecosystem')}
            {textSection('cultivation', 'Cultivation', 'How to grow and propagate it: planting, soil, care, harvesting', 4, true)}
          </div>
        ))}

        {/* ---------- 6. additional information (subtitle + explanation) ---------- */}
        {card('extra', Info, 'Additional information', 'Optional. Add any other topic worth sharing: a subtitle, then a paragraph that explains it.', 5, (
          <>
            {sections.map((s, i) => (
              <div className="extra-card" key={s.key}>
                <div className={field(`sec-title-${s.key}`)}>
                  <label htmlFor={`x-title-${s.key}`}>Subtitle</label>
                  <input id={`x-title-${s.key}`} type="text" value={s.title} placeholder="e.g. Cultural significance"
                    onChange={(e) => updateSection(s.key, 'title', e.target.value)} />
                  {errors[`sec-title-${s.key}`] && <span className="err-text">{errors[`sec-title-${s.key}`]}</span>}
                </div>
                <div className={field(`sec-body-${s.key}`)}>
                  <label htmlFor={`x-body-${s.key}`}>Explanation</label>
                  <textarea id={`x-body-${s.key}`} rows={4} value={s.body} placeholder="Write the explanation here"
                    onChange={(e) => updateSection(s.key, 'body', e.target.value)} />
                  {errors[`sec-body-${s.key}`] && <span className="err-text">{errors[`sec-body-${s.key}`]}</span>}
                </div>
                <button type="button" className="icon-remove" aria-label={`Remove additional section ${i + 1}`}
                  onClick={() => removeSection(s.key)}>
                  <X size={16} />
                </button>
              </div>
            ))}
            <div className="ef-add-row">
              <button type="button" className="text-btn" onClick={addSection}><Plus size={16} /> Add a section</button>
            </div>
          </>
        ))}
      </div>

      {/* action bar: stays at the bottom while scrolling, and sits after the last card at the end */}
      <div className="form-actions" ref={actionsRef}>
        {isEdit && (
          <button type="button" className="pill-btn ghost" disabled={saving}
            onClick={() => navigate(`/plants/${id}`, { state: { fromEdit: true } })}>
            View Mode
          </button>
        )}
        {status === 'draft' && (
          <button type="button" className="pill-btn secondary" disabled={saving} onClick={() => save('draft')}>
            {saving ? 'Saving…' : 'Save draft'}
          </button>
        )}
        <div className="form-actions-primary">
          {isEdit && <StatusBadge status={status} />}
          {status === 'draft' ? (
            <button type="button" className="pill-btn" disabled={saving} onClick={() => save('pending')}>
              Submit for verification
            </button>
          ) : (
            <button type="button" className="pill-btn" disabled={saving} onClick={() => save(status)}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}