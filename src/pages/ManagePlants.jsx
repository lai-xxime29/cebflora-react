import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import ConfirmDialog from '../components/ConfirmDialog';
import { cap, displayName, timeAgo } from '../lib/plants';
import '../styles/style.css';
import '../styles/plants.css';

const ACTIVITY_TEXT = {
  pending:   (n) => `Submitted ${n}, awaiting verification`,
  draft:     (n) => `Saved a draft for ${n}`,
  published: (n) => `Published ${n}`,
};

// Options of the status filter above the table (the value is the plants.status it matches)
const FILTERS = [
  { value: 'all',       label: 'All statuses' },
  { value: 'published', label: 'Published' },
  { value: 'draft',     label: 'Draft' },
  { value: 'pending',   label: 'Awaiting verification' },
];

export default function ManagePlants() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();

  const [plants, setPlants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [sortBy, setSortBy] = useState('newest'); // newest | oldest | az | za
  const [statusFilter, setStatusFilter] = useState('all'); // all | published | draft | pending

  useEffect(() => {
    let cancelled = false;
    supabase.from('plants')
      .select('id, local_name, scientific_name, family, ecological_zone, status, updated_at')
      .eq('created_by', profile.id)
      .order('updated_at', { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setError(error.message);
        else setPlants(data ?? []);
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [profile.id]);

  // the table can be re-ordered; "My activity" below keeps using the newest-first list
  const sortedPlants = useMemo(() => {
    const list = [...plants];
    const name = (p) => String(displayName(p) ?? '');
    const time = (p) => Date.parse(p.updated_at) || 0;
    const byName = (a, b) => name(a).localeCompare(name(b), undefined, { sensitivity: 'base' });
    if (sortBy === 'oldest') list.sort((a, b) => time(a) - time(b));
    else if (sortBy === 'az') list.sort(byName);
    else if (sortBy === 'za') list.sort((a, b) => byName(b, a));
    else list.sort((a, b) => time(b) - time(a));
    return list;
  }, [plants, sortBy]);

  // The filter is only offered while the toolbar is shown (2+ entries), so it can never hide rows unseen.
  const activeFilter = plants.length > 1 ? statusFilter : 'all';
  const visiblePlants = useMemo(
    () => (activeFilter === 'all' ? sortedPlants : sortedPlants.filter((p) => p.status === activeFilter)),
    [sortedPlants, activeFilter],
  );

  const count = (s) => plants.filter((p) => p.status === s).length;
  const countOf = (value) => (value === 'all' ? plants.length : count(value));
  const activeFilterLabel = (FILTERS.find((f) => f.value === activeFilter) || FILTERS[0]).label;

  const confirmDelete = async () => {
    setDeleting(true);
    const { error } = await supabase.from('plants').delete().eq('id', toDelete.id);
    setDeleting(false);
    if (error) {
      setError(error.message);
    } else {
      setPlants((list) => list.filter((p) => p.id !== toDelete.id));
    }
    setToDelete(null);
  };

  const firstName = (profile.full_name || 'Your').split(' ')[0];

  return (
    <>
      <div className="manage-head">
        <div>
          <h1 className="page-heading">{profile.full_name ? `${firstName}’s` : 'Your'} Plant Entries</h1>
          <p className="page-sub">Create, edit, and delete plant records you've added to CebFlora.</p>
        </div>
        <Link to="/manage/new" className="pill-btn">
          <Plus size={20} /> Add new record
        </Link>
      </div>

      {state?.notice && <p className="notice-banner">{state.notice}</p>}
      {error && <p className="error-banner">{error}</p>}

      {plants.length > 1 && (
        <div className="mp-toolbar">
          <p className="mp-count" aria-live="polite">
            {activeFilter === 'all'
              ? `${plants.length} entries`
              : `${visiblePlants.length} of ${plants.length} entries`}
          </p>
          <div className="mp-controls">
            <label className="mp-sort">
              <span>Filter</span>
              <select value={activeFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                {FILTERS.map((f) => (
                  <option key={f.value} value={f.value}>{f.label} ({countOf(f.value)})</option>
                ))}
              </select>
            </label>
            <label className="mp-sort">
              <span>Sort by</span>
              <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                <option value="newest">Date: newest first</option>
                <option value="oldest">Date: oldest first</option>
                <option value="az">Name: A to Z</option>
                <option value="za">Name: Z to A</option>
              </select>
            </label>
          </div>
        </div>
      )}

      {loading && <p className="mp-visually-hidden" role="status">Loading your entries…</p>}

      <div className="table-card">
        <table>
          <thead>
            <tr>
              <th>Specimen</th><th>Family</th><th>Zone</th><th>Status</th><th>Last edited</th><th></th>
            </tr>
          </thead>
          <tbody>
            {loading && Array.from({ length: 5 }, (_, i) => (
              <tr className="mp-sk-row" key={`sk-${i}`} aria-hidden="true">
                <td><span className="mp-sk mp-sk-line w70" /></td>
                <td><span className="mp-sk mp-sk-line w50" /></td>
                <td><span className="mp-sk mp-sk-line w40" /></td>
                <td><span className="mp-sk mp-sk-pill" /></td>
                <td><span className="mp-sk mp-sk-line w50" /></td>
                <td><span className="mp-sk mp-sk-btns" /></td>
              </tr>
            ))}
            {!loading && plants.length === 0 && (
              <tr><td colSpan={6} className="table-empty">
                No entries yet. Choose “Add new record” to create your first one.
              </td></tr>
            )}
            {!loading && plants.length > 0 && visiblePlants.length === 0 && (
              <tr><td colSpan={6} className="table-empty">
                No entries match “{activeFilterLabel}”. Choose “All statuses” to see everything.
              </td></tr>
            )}
            {visiblePlants.map((p, idx) => (
              <tr key={p.id} className="mp-row" style={{ '--i': Math.min(idx, 12) }}>
                <td data-label="Specimen">
                  <Link className="specimen-link" to={`/plants/${p.id}`} state={{ from: 'manage' }}>
                    {displayName(p)}
                  </Link>
                </td>
                <td data-label="Family">{p.family || '—'}</td>
                <td data-label="Zone">{cap(p.ecological_zone) || '—'}</td>
                <td data-label="Status"><StatusBadge status={p.status} /></td>
                <td data-label="Last edited">{timeAgo(p.updated_at)}</td>
                <td className="row-actions">
                  <button type="button" className="row-btn" onClick={() => navigate(`/manage/${p.id}/edit`)}>Edit</button>
                  <button type="button" className="row-btn danger" onClick={() => setToDelete(p)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="activity-head">
        <h2 className="section-title">My activity</h2>
        <div className="activity-stats">
          <span><b>{plants.length}</b> Total entries</span>
          <span><b>{count('published')}</b> Published</span>
          <span><b>{count('draft')}</b> Drafts</span>
          <span><b>{count('pending')}</b> Awaiting verification</span>
        </div>
      </div>
      <ul className="activity-list">
        {loading && [0, 1, 2].map((i) => (
          <li key={`sk-${i}`} className="mp-sk-li" aria-hidden="true"><span className="mp-sk mp-sk-line w70" /></li>
        ))}
        {!loading && plants.length === 0 && <li>Your recent activity will appear here.</li>}
        {plants.slice(0, 5).map((p, idx) => (
          <li key={p.id} className={`mp-act mp-act-${p.status}`} style={{ '--i': idx }}>
            {(ACTIVITY_TEXT[p.status] ?? ACTIVITY_TEXT.draft)(displayName(p))} · {timeAgo(p.updated_at)}
          </li>
        ))}
      </ul>

      {toDelete && (
        <ConfirmDialog
          title="Delete this record?"
          message={`“${displayName(toDelete)}” and its photos and links will be removed. This cannot be undone.`}
          busy={deleting}
          onConfirm={confirmDelete}
          onCancel={() => setToDelete(null)}
        />
      )}
    </>
  );
}