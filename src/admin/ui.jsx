import { Component, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { PLANT_STATUS_LABEL, STATUS_LABEL, fmtStamp, roleLabel } from './adminConfig';

/* ---------- toast + confirm dialog + stats refresh, available to every admin page ---------- */
const Ctx = createContext(null);
export const useAdminUI = () => useContext(Ctx);

export function AdminUIProvider({ children }) {
  const [msg, setMsg] = useState('');
  const [dlg, setDlg] = useState(null);
  const [statsKey, setStatsKey] = useState(0);
  const timer = useRef();
  const pending = useRef(null);
  const ref = useRef();

  useEffect(() => () => clearTimeout(timer.current), []);

  const toast = useCallback(m => {
    setMsg(m); clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(''), 3600);
  }, []);

  const confirm = useCallback(opts => new Promise(resolve => {
    if (pending.current) pending.current(false);
    pending.current = resolve; setDlg(opts);
  }), []);

  // Call after anything that changes the numbers in the header (approve, delete, role change...).
  const refreshStats = useCallback(() => setStatsKey(k => k + 1), []);

  const finish = v => {
    const r = pending.current; if (!r) return;
    pending.current = null; setDlg(null);
    if (ref.current && ref.current.open) ref.current.close();
    r(v);
  };

  useEffect(() => { if (dlg && ref.current && !ref.current.open) ref.current.showModal(); }, [dlg]);

  const value = useMemo(() => ({ toast, confirm, refreshStats, statsKey }), [toast, confirm, refreshStats, statsKey]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <dialog className="adm-dialog" ref={ref} onClose={() => finish(false)} aria-labelledby="adm-dlg-title">
        {dlg && (<>
          <h2 id="adm-dlg-title">{dlg.title}</h2>
          <p>{dlg.body}</p>
          <div className="adm-actions">
            <button className="adm-btn" type="button" onClick={() => finish(false)}>Cancel</button>
            <button className={'adm-btn ' + (dlg.danger ? 'adm-btn-danger' : 'adm-btn-gold')} type="button" onClick={() => finish(true)}>{dlg.okLabel || 'Confirm'}</button>
          </div>
        </>)}
      </dialog>
      <div id="adm-toast" className={msg ? 'show' : ''} role="status" aria-live="polite">{msg}</div>
    </Ctx.Provider>
  );
}

/* ---------- loading hook: useLoad(fn, deps) -> { data, error, reload } ---------- */
export function useLoad(fn, deps = []) {
  const [s, setS] = useState({ data: null, error: null });
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    fn().then(data => live && setS({ data, error: null })).catch(error => live && setS({ data: null, error }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  const reload = useCallback(() => setN(x => x + 1), []);
  return { ...s, reload };
}

export function Skeleton({ rows = 6 }) {
  return (
    <div className="adm-skel" role="status" aria-live="polite">
      <span className="adm-sr">Loading…</span>
      {Array.from({ length: rows }, (_, i) => <i key={i} style={{ width: `${92 - ((i * 9) % 34)}%` }} />)}
    </div>
  );
}

export function PageState({ st, children }) {
  if (st.error) return (
    <div className="adm-card">
      <h2>We couldn’t load this page</h2>
      <p className="adm-muted">Check your Supabase settings, the table names in adminConfig.js, and that supabase-admin-dashboard.sql has been run.</p>
      <p className="adm-muted"><small>{String(st.error.message || st.error)}</small></p>
    </div>
  );
  if (!st.data) return <Skeleton />;
  return children(st.data);
}

/* ---------- tables: search, sort, paging ---------- */
const ICON = {
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  close: 'M6 6l12 12M18 6L6 18'
};
export const Icon = ({ d }) => <svg className="adm-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={d} /></svg>;

// true when the search text is empty, or appears in at least one of the fields (case-insensitive)
export const hit = (q, ...fields) => {
  const n = String(q || '').trim().toLowerCase();
  return !n || fields.some(f => String(f == null ? '' : f).toLowerCase().includes(n));
};

// date or string -> number (null when there is no usable date), so empty dates always sort last
export const ts = v => {
  const t = v ? new Date(v).getTime() : NaN;
  return Number.isNaN(t) ? null : t;
};

export function useSort(initialKey = null, initialDir = 'asc') {
  const [sort, setSort] = useState({ key: initialKey, dir: initialDir });
  const toggle = useCallback(k => setSort(s => (s.key === k ? { key: k, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key: k, dir: 'asc' })), []);
  return [sort, toggle];
}

// getters: { columnKey: row => value }. With no matching getter the rows keep their current order.
export function sortRows(rows, sort, getters) {
  const get = sort.key != null ? getters[sort.key] : null;
  if (!get) return rows;
  const dir = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = get(a), y = get(b);
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    const c = typeof x === 'string' || typeof y === 'string'
      ? String(x).localeCompare(String(y), undefined, { sensitivity: 'base' })
      : x - y;
    return c * dir;
  });
}

// resetKey: any string that changes when the filters change, so the table goes back to page 1.
export function usePaged(rows, size = 10, resetKey = '') {
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [resetKey]);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const cur = Math.min(page, pages);
  return {
    page: cur, pages, setPage, size,
    total: rows.length,
    from: rows.length ? (cur - 1) * size + 1 : 0,
    to: Math.min(cur * size, rows.length),
    slice: rows.slice((cur - 1) * size, cur * size)
  };
}

export function SearchBox({ value, onChange, placeholder = 'Search', label }) {
  return (
    <div className="adm-search" role="search">
      <Icon d={ICON.search} />
      <input type="search" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label={label || placeholder} autoComplete="off" />
      {value && <button type="button" className="adm-search-x" aria-label="Clear search" onClick={() => onChange('')}><Icon d={ICON.close} /></button>}
    </div>
  );
}

export function FilterSelect({ label, value, onChange, options }) {
  return (
    <label className="adm-filter">
      <span>{label}</span>
      <select value={value} onChange={e => onChange(e.target.value)}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

// Segmented buttons, e.g. All / Pending / Approved. options: [{ value, label, count? }]
export function Seg({ label, value, onChange, options }) {
  return (
    <div className="adm-seg" role="group" aria-label={label}>
      {options.map(o => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}{o.count != null && <span className="adm-count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function SortTh({ k, sort, onSort, className, children }) {
  const on = sort.key === k;
  return (
    <th scope="col" className={className} aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="adm-sort" onClick={() => onSort(k)}>
        {children}
        <svg viewBox="0 0 12 14" aria-hidden="true" focusable="false"><path className="up" d="M2 5.5L6 1.5l4 4" /><path className="dn" d="M2 8.5l4 4 4-4" /></svg>
      </button>
    </th>
  );
}

export function Pager({ p }) {
  if (p.total === 0) return null;
  return (
    <div className="adm-pager">
      <span>Showing {p.from}–{p.to} of {p.total}</span>
      {p.pages > 1 && (
        <div className="adm-pager-btns">
          <button type="button" className="adm-btn" disabled={p.page <= 1} onClick={() => p.setPage(p.page - 1)}>Previous</button>
          <span>Page {p.page} of {p.pages}</span>
          <button type="button" className="adm-btn" disabled={p.page >= p.pages} onClick={() => p.setPage(p.page + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}

export function Avatar({ name, src, size = 36 }) {
  const label = String(name || '?').trim() || '?';
  const initials = label.split(/\s+/).map(w => w.charAt(0)).slice(0, 2).join('').toUpperCase() || '?';
  let h = 0;
  for (let i = 0; i < label.length; i += 1) h = (h + label.charCodeAt(i)) % 6;
  return (
    <span className={'adm-av adm-av-' + h} style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }} aria-hidden="true">
      {src ? <img src={src} alt="" /> : initials}
    </span>
  );
}

/* ---------- small presentational pieces ---------- */
export const Badge = ({ s }) => <span className={'adm-badge adm-b-' + String(s).toLowerCase()}>{STATUS_LABEL[s] || s}</span>;
export const PlantBadge = ({ s }) => <span className={'adm-badge adm-b-' + String(s).toLowerCase()}>{PLANT_STATUS_LABEL[s] || s}</span>;
export const RoleBadge = ({ r }) => <span className={'adm-badge adm-b-' + (r || 'none')}>{roleLabel(r)}</span>;
export const StatusText = ({ s }) => <span className={'adm-st adm-st-' + String(s).toLowerCase()}>{STATUS_LABEL[s] || s}</span>;
export const Empty = ({ children }) => <div className="adm-empty">{children}</div>;
export const NotFound = ({ what, to, label = 'Go back' }) => (
  <>
    <Link className="adm-back" to={to}>{label}</Link>
    <div className="adm-card"><h2>We couldn’t find that {what}</h2><p className="adm-muted">It may have been removed. Go back and pick another one.</p></div>
  </>
);

/* "Student Activities", "Plant Activities"... : a heading plus a list of "what happened, when" rows. */
export function ActivityList({ title, events, limit = 6 }) {
  const [all, setAll] = useState(false);
  const rows = all ? events : events.slice(0, limit);
  return (
    <section className="adm-activity-sec" aria-label={title}>
      <h2 className="adm-h2">{title}</h2>
      <ul className="adm-activity">
        {rows.length === 0 && <li className="adm-activity-empty">Nothing has happened here yet.</li>}
        {rows.map(e => {
          const d = new Date(e.at);
          return (
            <li key={e.key}>
              <span>{e.text}</span>
              <time dateTime={Number.isNaN(d.getTime()) ? undefined : d.toISOString()}>{fmtStamp(e.at)}</time>
            </li>
          );
        })}
      </ul>
      {events.length > limit && (
        <button type="button" className="adm-more" onClick={() => setAll(a => !a)}>{all ? 'Show fewer' : `Show all ${events.length}`}</button>
      )}
    </section>
  );
}

/* Keeps one broken page from blanking the whole dashboard: the sidebar stays usable and the message says what failed. */
export class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { console.error('Admin dashboard error:', error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="adm-card">
        <h2>This page hit a problem</h2>
        <p className="adm-muted">Try another page from the sidebar, or reload. If it keeps happening, send this message to your developer:</p>
        <p className="adm-muted"><small>{String(this.state.error.message || this.state.error)}</small></p>
        <div className="adm-actions"><button type="button" className="adm-btn adm-btn-gold" onClick={() => window.location.reload()}>Reload</button></div>
      </div>
    );
  }
}
