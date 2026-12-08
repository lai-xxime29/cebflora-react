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

export function PageState({ st, children }) {
  if (st.error) return (
    <div className="adm-card">
      <h2>We couldn’t load this page</h2>
      <p className="adm-muted">Check your Supabase settings, the table names in adminConfig.js, and that supabase-admin-dashboard.sql has been run.</p>
      <p className="adm-muted"><small>{String(st.error.message || st.error)}</small></p>
    </div>
  );
  if (!st.data) return <p className="adm-loading">Loading…</p>;
  return children(st.data);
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
    <section aria-label={title}>
      <h2 className="adm-h2">{title}</h2>
      <ul className="adm-activity">
        {rows.length === 0 && <li className="adm-activity-empty">Nothing has happened here yet.</li>}
        {rows.map(e => (
          <li key={e.key}>
            <span>{e.text}</span>
            <time dateTime={new Date(e.at).toISOString()}>{fmtStamp(e.at)}</time>
          </li>
        ))}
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
