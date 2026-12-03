import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import './admin.css';
import logo from '../assets/icons/ceblogo.svg';
import { CONFIG, roleLabel } from './adminConfig';
import { db } from './adminDb';
import { AdminUIProvider, ErrorBoundary, NotFound, useAdminUI } from './ui';
import Applications from './pages/Applications';
import ApplicationDetail from './pages/ApplicationDetail';
import Records from './pages/Records';
import UserRecords from './pages/UserRecords';
import Roles from './pages/Roles';
import AdminUserProfile from './pages/AdminUserProfile';
import Report from './pages/Report';
import { supabase } from '../lib/supabaseClient';
import HelpSafety from './pages/HelpSafety';
import HelpSafetyDetail from './pages/HelpSafetyDetail';

// Mount this at <Route path="/admin/*" element={<AdminApp />} />
export default function AdminApp() {
  return (
    <div className="admin-root">
      <AdminUIProvider><Gate /></AdminUIProvider>
    </div>
  );
}

/* Admin verification: session + role check before anything is shown. */
function Gate() {
  const nav = useNavigate();
  const navRef = useRef(nav); navRef.current = nav; // react-router can hand out a new navigate each render; this keeps the check to one run
  const [state, setState] = useState({ status: 'checking' });

  useEffect(() => {
    let live = true;
    db.me().then(me => {
      if (!live) return;
      if (!me) { navRef.current(CONFIG.LOGIN_PATH, { replace: true }); return; }
      const isAdmin = String(me.role || '').trim().toLowerCase() === CONFIG.ADMIN_ROLE;
      setState(isAdmin ? { status: 'ok', me } : { status: 'denied', me });
    }).catch(error => live && setState({ status: 'error', error }));
    return () => { live = false; };
  }, []);

  if (state.status === 'ok') return <Shell me={state.me} />;
  return (
    <div className="adm-gate"><div className="adm-card">
      <div className="adm-eyebrow">Admin verification</div>
      {state.status === 'checking' && <><h1>Checking your access</h1><p className="adm-muted">One moment.</p></>}
      {state.status === 'denied' && <><h1>Administrators only</h1>
        <p className="adm-muted">You are signed in as {state.me.email || state.me.name}, and this account’s role is “{roleLabel(state.me.role)}”.</p>
        <p className="adm-muted"><small>Admin access comes from the role column of the profiles table. It must be exactly “{CONFIG.ADMIN_ROLE}”.</small></p>
        <div className="adm-actions" style={{ justifyContent: 'center' }}><a className="adm-btn adm-btn-gold" href={CONFIG.SITE_PATH}>Back to CebFlora</a></div></>}
      {state.status === 'error' && <><h1>We couldn’t verify your access</h1><p className="adm-muted">Check your Supabase URL, key and users table.</p>
        <p className="adm-muted"><small>{String(state.error.message || state.error)}</small></p></>}
    </div></div>
  );
}

const TITLES = [
  [/^\/applications\/.+/, 'Review Application'], [/^\/applications/, 'Manage User Approval'],
  [/^\/records\/.+/, 'Manage Plant Records'], [/^\/records/, 'Manage Plant Records'],
  [/^\/roles/, 'Manage User Roles'], [/^\/users\/.+/, 'User Profile'],
  [/^\/report/, 'Views Report'],
  [/^\/help\/.+/, 'Review Report'], [/^\/help/, 'Help & Safety']
];

const HELP_ICON = 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM12 8v5M12 16v.01';

const NAV = [
  ['/applications', 'User Approval', 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6'],
  ['/records', 'Plant Records', 'M12 21V11M12 11C12 6 8 4 4 4c0 4 2 7 8 7zM12 14c0-4 3-6 8-6 0 4-3 7-8 6z'],
  ['/roles', 'User Roles', 'M2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M17 4.5a3.5 3.5 0 0 1 0 7M21.5 20c0-3-1.5-5-4-5.8M12.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0z'],
  ['/report', 'Views Report', 'M4 20V10M10 20V4M16 20v-7M22 20H2'],
  ['/help', 'Help & Safety', HELP_ICON]
];

const CHEVRON_LEFT = 'M15 6l-6 6 6 6';
const CHEVRON_RIGHT = 'M9 6l6 6-6 6';
const NAV_COLLAPSED_KEY = 'adm-nav-collapsed';

const STATS = [
  ['pending', 'Pending Applications', '/applications'],
  ['plants', 'Plant Records', '/records'],
  ['registered', 'Registered Users', '/roles/user'],
  ['curators', 'Platform Curators', '/roles/curator']
];

/* The four counters under the page title. They reload whenever a page calls refreshStats(). */
/* Reports still waiting for an admin decision (null until loaded, or when the reports table can't be read). */
function usePendingReports() {
  const { statsKey } = useAdminUI();
  const [count, setCount] = useState(null);
  useEffect(() => {
    if (db.demo) return undefined;
    let live = true;
    supabase.from('reports').select('id', { count: 'exact', head: true }).eq('status', 'pending')
      .then(({ count: n, error }) => { if (live && !error) setCount(n || 0); });
    return () => { live = false; };
  }, [statsKey]);
  return count;
}

function StatsBar({ reports }) {
  const { statsKey } = useAdminUI();
  const [s, setS] = useState(null);
  useEffect(() => {
    let live = true;
    db.stats().then(v => live && setS(v)).catch(() => live && setS(null));
    return () => { live = false; };
  }, [statsKey]);
  return (
    <nav className="adm-stats" aria-label="Summary">
      {STATS.map(([key, label, path]) => (
        <Link key={key} to={CONFIG.BASE + path}><b>{s ? s[key] : '-'}</b> {label}</Link>
      ))}
      <Link to={CONFIG.BASE + '/help'}><b>{reports === null ? '-' : reports}</b> Pending Reports</Link>
    </nav>
  );
}

function Shell({ me }) {
  const { pathname } = useLocation();
  const nav = useNavigate();
  const { toast } = useAdminUI();
  const main = useRef();
  const menuRef = useRef();
  const [menu, setMenu] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(NAV_COLLAPSED_KEY) === '1'; } catch { return false; }
  });
  const rel = pathname.replace(CONFIG.BASE, '') || '/';
  const title = (TITLES.find(([re]) => re.test(rel)) || [null, 'Manage User Approval'])[1];
  const initials = String(me.name || 'A').split(/\s+/).map(w => w.charAt(0)).slice(0, 2).join('').toUpperCase();

  useEffect(() => { document.title = `${title} | CebFlora Admin`; }, [title]);
  useEffect(() => { window.scrollTo(0, 0); if (main.current) main.current.focus({ preventScroll: true }); setMenu(false); }, [pathname]);

  useEffect(() => {
    if (!menu) return undefined;
    const away = e => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenu(false); };
    const esc = e => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [menu]);

  function toggleNav() {
    const next = !collapsed;
    setCollapsed(next);
    try { localStorage.setItem(NAV_COLLAPSED_KEY, next ? '1' : '0'); } catch { /* storage unavailable: the choice just won't be remembered */ }
  }

  const pendingReports = usePendingReports(); // red badge on Help & Safety + the Pending Reports counter

  async function logout() {
    setMenu(false);
    try { await db.signOut(); } catch (e) { toast(e.message || 'We couldn’t sign you out. Please try again.'); return; }
    if (db.demo) toast('Demo mode: you would be signed out here.'); else nav(CONFIG.LOGIN_PATH);
  }

  return (
    <div className={'adm-shell' + (collapsed ? ' nav-collapsed' : '')}>
      <aside className={'adm-side' + (collapsed ? ' collapsed' : '')} aria-label="Admin navigation">
        <button
          type="button"
          className="adm-logo-toggle"
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          aria-expanded={!collapsed}
          title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          onClick={toggleNav}
        >
          <img src={logo} alt="" />
          <span className="adm-toggle-badge" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d={collapsed ? CHEVRON_RIGHT : CHEVRON_LEFT} /></svg>
          </span>
        </button>
        {NAV.map(([path, label, d]) => (
          <NavLink
            key={path}
            to={CONFIG.BASE + path}
            className={({ isActive }) => 'adm-nav' + (isActive ? ' active' : '')}
            aria-label={path === '/help' && pendingReports > 0 ? `Help and Safety, ${pendingReports} pending reports` : undefined}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg><span>{label}</span>
            {path === '/help' && pendingReports > 0 && (
              <span className="adm-nav-badge" aria-hidden="true">{pendingReports > 9 ? '9+' : pendingReports}</span>
            )}
          </NavLink>
        ))}
        <div className="adm-spacer" />
        <div className="adm-gear" ref={menuRef}>
          <button type="button" className="adm-gear-btn" aria-label="Settings" aria-haspopup="true" aria-expanded={menu} onClick={() => setMenu(m => !m)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
          </button>
          {menu && (
            <div className="adm-menu" role="menu">
              <Link role="menuitem" to={`${CONFIG.BASE}/users/${me.id}`}>My profile</Link>
              <Link role="menuitem" to={CONFIG.SITE_PATH}>Back to CebFlora</Link>
              <button role="menuitem" type="button" onClick={logout}>Log out</button>
            </div>
          )}
        </div>
      </aside>

      <div className="adm-main">
        {db.demo && <div className="adm-demo">Demo mode: you are seeing sample data. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file to connect.</div>}
        <header className="adm-top">
          <h1>{title}</h1>
          <Link to={`${CONFIG.BASE}/users/${me.id}`} className="adm-avatar" aria-label="Your admin profile" title={me.email || me.name}>
            {me.avatar ? <img src={me.avatar} alt="" /> : initials}
          </Link>
        </header>
        <StatsBar reports={pendingReports} />
        <main className="adm-content" ref={main} tabIndex={-1}>
          <ErrorBoundary key={pathname}>
          <Routes>
            <Route index element={<Navigate to={CONFIG.BASE + '/applications'} replace />} />
            <Route path="applications" element={<Applications />} />
            <Route path="applications/:id" element={<ApplicationDetail />} />
            <Route path="records" element={<Records />} />
            <Route path="records/user/:id" element={<UserRecords />} />
            <Route path="roles" element={<Roles />} />
            <Route path="roles/:role" element={<Roles />} />
            <Route path="users/:id" element={<AdminUserProfile />} />
            <Route path="report" element={<Report />} />
            <Route path="help" element={<HelpSafety />} />
            <Route path="help/:id" element={<HelpSafetyDetail />} />
            <Route path="*" element={<NotFound what="page" to={CONFIG.BASE} label="Back to admin home" />} />
          </Routes>
          </ErrorBoundary>
        </main>
      </div>

    </div>
  );
}
