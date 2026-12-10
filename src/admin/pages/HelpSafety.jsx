import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import { STATUS_LABELS, typeLabel, formatDate } from '../../lib/reportConstants';
import { CONFIG } from '../adminConfig';
import { FilterSelect, Pager, SearchBox, Seg, Skeleton, hit, usePaged } from '../ui';

const FILTERS = ['pending', 'resolved', 'unresolved'];
const STATUS_CLASS = { pending: 'adm-st-pending', resolved: 'adm-st-approved', unresolved: 'adm-st-declined' };

// Lives at /admin/help. Click "Review" to open one report (HelpSafetyDetail).
export default function HelpSafety() {
  const [filter, setFilter] = useState('pending');
  const [type, setType] = useState('all');
  const [q, setQ] = useState('');
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data, error: loadError } = await supabase
        .from('reports')
        .select('id, reporter_email, report_type, description, status, created_at, reviewed_at')
        .order('created_at', { ascending: false })
        .limit(300);
      if (!alive.current) return;
      if (loadError) {
        setReports([]);
        setError(`Reports couldn’t be loaded: ${loadError.message}`);
      } else {
        setReports(data || []);
      }
    } catch (err) {
      if (!alive.current) return;
      setReports([]);
      setError(`Reports couldn’t be loaded: ${err && err.message ? err.message : 'unknown error'}`);
    }
    if (alive.current) setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => {
    const c = { pending: 0, resolved: 0, unresolved: 0 };
    reports.forEach((r) => { if (c[r.status] !== undefined) c[r.status] += 1; });
    return c;
  }, [reports]);

  const typeOptions = useMemo(() => {
    const types = [...new Set(reports.map((r) => r.report_type).filter(Boolean))];
    return [{ value: 'all', label: 'All types' }, ...types.map((t) => ({ value: t, label: typeLabel(t) }))];
  }, [reports]);

  const rows = useMemo(() => {
    const list = reports.filter((r) => r.status === filter
      && (type === 'all' || r.report_type === type)
      && hit(q, r.reporter_email, typeLabel(r.report_type), r.description));
    list.sort((a, b) => (filter === 'pending'
      ? new Date(a.created_at) - new Date(b.created_at) // oldest waiting first
      : new Date(b.reviewed_at || b.created_at) - new Date(a.reviewed_at || a.created_at)));
    return list;
  }, [reports, filter, type, q]);

  const pg = usePaged(rows, 10, `${filter}|${type}|${q}`);
  const filtered = q.trim() !== '' || type !== 'all';

  const tabs = FILTERS.map((f) => ({ value: f, label: STATUS_LABELS[f], count: counts[f] }));

  return (
    <>
      {loading && <Skeleton />}

      {!loading && error && (
        <div className="adm-error" role="alert">
          {error}{' '}
          <button type="button" className="adm-btn adm-btn-gold" onClick={load} style={{ marginLeft: 8 }}>Try again</button>
        </div>
      )}

      {!loading && !error && (
        <div className="adm-panel">
          <div className="adm-tools">
            <SearchBox value={q} onChange={setQ} placeholder="Search reporter or description" />
            <FilterSelect label="Type" value={type} onChange={setType} options={typeOptions} />
            <Seg label="Report status" value={filter} onChange={setFilter} options={tabs} />
            <button type="button" className="adm-btn adm-tools-end" onClick={load}>Refresh</button>
          </div>
          <div className="adm-table-card">
            <table className="adm-table">
              <thead>
                <tr>
                  <th scope="col">Report</th>
                  <th scope="col">Reported by</th>
                  <th scope="col">Submitted</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="adm-act"><span className="adm-sr">Action</span></th>
                </tr>
              </thead>
              <tbody>
                {pg.slice.length === 0 && (
                  <tr>
                    <td colSpan={5} className="adm-table-empty">
                      {filtered
                        ? `No ${filter} reports match your search or filter.`
                        : filter === 'pending' ? 'No pending reports. New reports from users will appear here.' : `No ${filter} reports yet.`}
                      {filtered && <div><button type="button" className="adm-btn" onClick={() => { setQ(''); setType('all'); }}>Clear filters</button></div>}
                    </td>
                  </tr>
                )}
                {pg.slice.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link className="adm-plain" to={`${CONFIG.BASE}/help/${r.id}`}>{typeLabel(r.report_type)}</Link>
                      {r.description && <div className="adm-snippet">{r.description}</div>}
                    </td>
                    <td>{r.reporter_email || 'Unknown'}</td>
                    <td>{formatDate(r.created_at)}</td>
                    <td><span className={`adm-st ${STATUS_CLASS[r.status] || ''}`}>{STATUS_LABELS[r.status] || r.status}</span></td>
                    <td className="adm-act">
                      <Link className="adm-pill" to={`${CONFIG.BASE}/help/${r.id}`}>
                        {r.status === 'pending' ? 'Review' : 'View'}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager p={pg} />
        </div>
      )}
    </>
  );
}
