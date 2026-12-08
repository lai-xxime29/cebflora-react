import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import { STATUS_LABELS, typeLabel, formatDate } from '../../lib/reportConstants';
import { CONFIG } from '../adminConfig';

const FILTERS = ['pending', 'resolved', 'unresolved'];
const STATUS_CLASS = { pending: 'adm-st-pending', resolved: 'adm-st-approved', unresolved: 'adm-st-declined' };

// Lives at /admin/help. Click "Review" to open one report (HelpSafetyDetail).
export default function HelpSafety() {
  const [filter, setFilter] = useState('pending');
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

  const rows = useMemo(() => {
    const list = reports.filter((r) => r.status === filter);
    list.sort((a, b) => (filter === 'pending'
      ? new Date(a.created_at) - new Date(b.created_at) // oldest waiting first
      : new Date(b.reviewed_at || b.created_at) - new Date(a.reviewed_at || a.created_at)));
    return list;
  }, [reports, filter]);

  return (
    <>
      <p className="adm-lede">
        Reports filed by users about incorrect information, inaccurate species records, or curators.
        Review the proof, then mark each one resolved or unresolved with a reason. The user is notified.
      </p>

      <div className="adm-seg" role="group" aria-label="Report status">
        {FILTERS.map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {STATUS_LABELS[f]} ({counts[f]})
          </button>
        ))}
      </div>

      {loading && <p className="adm-lede">Loading reports…</p>}

      {!loading && error && (
        <div className="adm-error" role="alert">
          {error}{' '}
          <button type="button" className="adm-btn adm-btn-gold" onClick={load} style={{ marginLeft: 8 }}>Try again</button>
        </div>
      )}

      {!loading && !error && (
        <div className="adm-table-card">
          <table className="adm-table">
            <thead>
              <tr><th>Report type</th><th>Reported by</th><th>Submitted</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="adm-table-empty">
                    {filter === 'pending' ? 'No pending reports. New reports from users will appear here.' : `No ${filter} reports yet.`}
                  </td>
                </tr>
              )}
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link className="adm-plain" to={`${CONFIG.BASE}/help/${r.id}`}>{typeLabel(r.report_type)}</Link>
                  </td>
                  <td>{r.reporter_email || 'Unknown'}</td>
                  <td>{formatDate(r.created_at)}</td>
                  <td><span className={`adm-st ${STATUS_CLASS[r.status] || ''}`}>{STATUS_LABELS[r.status] || r.status}</span></td>
                  <td>
                    <div className="adm-row-actions">
                      <Link className="adm-pill" to={`${CONFIG.BASE}/help/${r.id}`}>
                        {r.status === 'pending' ? 'Review' : 'View'}
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><td colSpan={5}>Total: {rows.length}</td></tr>
            </tfoot>
          </table>
        </div>
      )}
    </>
  );
}
