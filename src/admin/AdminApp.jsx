import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import './admin.css';
import logo from '../assets/icons/ceblogo.svg';
import { CONFIG, roleLabel } from './adminConfig';
import { db } from './adminDb';
import { AdminUIProvider, Avatar, ErrorBoundary, Icon, NotFound, useAdminUI } from './ui';
import Applications from './pages/Applications';
import ApplicationDetail from './pages/ApplicationDetail';
import Records from './pages/Records';
import Institutions from './pages/Institutions';
import InstitutionForm from './pages/InstitutionForm';
import UserRecords from './pages/UserRecords';
import Roles from './pages/Roles';
import AdminUserProfile from './pages/AdminUserProfile';
import Report from './pages/Report';
import { supabase } from '../lib/supabaseClient';
import { useNotifications, timeAgo } from '../lib/useNotifications';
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

// [path pattern, page title, one-line description shown under the title]
const TITLES = [
  [/^\/applications\/.+/, 'Review Application', 'Check the applicant’s details and proof documents, then approve or reject.'],
  [/^\/applications/, 'Manage User Approval', 'Review curator applications. Pending ones are listed first.'],
  [/^\/records\/.+/, 'Manage Plant Records', 'Approve, send back, unpublish or delete this person’s plants.'],
  [/^\/records/, 'Manage Plant Records', 'See who publishes plants and what is waiting for review.'],
  [/^\/institutions\/new/, 'Add Institution', 'Create a public page for an institution.'],
  [/^\/institutions\/.+/, 'Edit Institution', 'Update the details, photos and plants listed under it.'],
  [/^\/institutions/, 'Manage Institutions', 'Each institution has its own public page. Add the details, then assign plants to it.'],
  [/^\/roles/, 'Manage User Roles', 'Students, curators and institutions.'],
  [/^\/users\/.+/, 'User Profile', ''],
  [/^\/report/, 'Views Report', 'How many times each curator profile was opened in a date range.'],
  [/^\/help\/.+/, 'Review Report', 'Read the report and proof, then mark it resolved or unresolved with a reason.'],
  [/^\/help/, 'Help & Safety', 'Reports from users about incorrect information, inaccurate species records or curators.']
];

const HELP_ICON = 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM12 8v5M12 16v.01';
const LOGOUT_ICON = 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9';

const NAV = [
  ['/applications', 'User Approval', 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6'],
  ['/records', 'Plant Records', 'M12 21V11M12 11C12 6 8 4 4 4c0 4 2 7 8 7zM12 14c0-4 3-6 8-6 0 4-3 7-8 6z'],
  ['/institutions', 'Institutions', 'M3 21h18M6 21V10M10 21V10M14 21V10M18 21V10M3 10l9-6 9 6z'],
  ['/roles', 'User Roles', 'M2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M17 4.5a3.5 3.5 0 0 1 0 7M21.5 20c0-3-1.5-5-4-5.8M12.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0z'],
  ['/report', 'Views Report', 'M4 20V10M10 20V4M16 20v-7M22 20H2'],
  ['/help', 'Help & Safety', HELP_ICON]
];

const CHEVRON_LEFT = 'M15 6l-6 6 6 6';
const CHEVRON_RIGHT = 'M9 6l6 6-6 6';
const NAV_COLLAPSED_KEY = 'adm-nav-collapsed';
const MOBILE_QUERY = '(max-width: 860px)';
const isMobileNav = () => {
  try { return window.matchMedia(MOBILE_QUERY).matches; } catch { return false; }
};

const STATS = [
  ['pending', 'Pending Applications', '/applications'],
  ['plants', 'Plant Records', '/records'],
  ['registered', 'Registered Users', '/roles/user'],
  ['curators', 'Platform Curators', '/roles/curator']
];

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

/* The counters under the page title. They reload whenever a page calls refreshStats(). */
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
      {STATS.map(([key, label, path]) => {
        const n = s ? s[key] : null;
        return (
          <Link key={key} to={CONFIG.BASE + path} className={'adm-stat' + (key === 'pending' && n > 0 ? ' adm-stat-alert' : '')}>
            <b>{n == null ? '-' : n}</b><span>{label}</span>
          </Link>
        );
      })}
      <Link to={CONFIG.BASE + '/help'} className={'adm-stat' + (reports > 0 ? ' adm-stat-alert' : '')}>
        <b>{reports === null ? '-' : reports}</b><span>Pending Reports</span>
      </Link>
    </nav>
  );
}

const BELL_ICON = 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0';
const CLOSE_ICON = 'M6 6l12 12M18 6L6 18';

// Where a notification should take the admin, judged from its title (null = nowhere obvious).
function notifTarget(n) {
  const t = String(n.title || '').toLowerCase();
  if (t.includes('application')) return '/applications';
  if (t.includes('report')) return '/help';
  if (t.includes('plant')) return '/records';
  return null;
}

/* Notification bell for the admin top bar. Same notifications table and hook as the user dashboard,
   so new applications, reports and plants waiting for review show up here as they happen. */
function BellMenu({ userId }) {
  const nav = useNavigate();
  const { confirm } = useAdminUI();
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const btn = useRef(null);
  const {
    items, loading, error, unreadCount, markRead, markAllRead, deleteNotification, deleteAll
  } = useNotifications(db.demo ? null : userId); // demo mode has no database to read from

  useEffect(() => {
    if (!open) return undefined;
    const onDown = e => {
      const t = e.target;
      if (box.current && box.current.contains(t)) return;
      if (t instanceof Element && t.closest('.adm-dialog')) return; // the "delete all" confirmation
      setOpen(false);
    };
    const onKey = e => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      if (btn.current) btn.current.focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (db.demo) return null;

  function openItem(n) {
    markRead(n.id);
    const to = notifTarget(n);
    if (to) { setOpen(false); nav(CONFIG.BASE + to); }
  }

  async function clearAll() {
    const yes = await confirm({
      title: 'Delete all notifications?',
      body: 'This can’t be undone.',
      okLabel: 'Delete all',
      danger: true
    });
    if (yes) deleteAll();
  }

  return (
    <div className="adm-bell" ref={box}>
      <button
        ref={btn}
        type="button"
        className={'adm-icon-btn adm-bell-btn' + (unreadCount > 0 ? ' has-unread' : '')}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        title="Notifications"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={BELL_ICON} /></svg>
        {unreadCount > 0 && <span className="adm-notif-badge" aria-hidden="true">{unreadCount > 9 ? '9+' : unreadCount}</span>}
      </button>

      {open && (
        <div className="adm-notif-panel" role="region" aria-label="Notifications">
          <div className="adm-notif-head">
            <strong>Notifications</strong>
            {items.length > 0 && (
              <div className="adm-notif-actions">
                {unreadCount > 0 && <button type="button" className="adm-notif-link" onClick={markAllRead}>Mark all as read</button>}
                <button type="button" className="adm-notif-link danger" onClick={clearAll}>Delete all</button>
              </div>
            )}
          </div>

          {error && <p className="adm-notif-error" role="alert">{error}</p>}

          {loading && items.length === 0 ? (
            <p className="adm-notif-empty">Loading...</p>
          ) : items.length === 0 ? (
            <p className="adm-notif-empty">No new notifications.</p>
          ) : (
            <ul className="adm-notif-list">
              {items.map(n => (
                <li key={n.id}>
                  <button type="button" className={'adm-notif-item' + (n.is_read ? '' : ' unread')} onClick={() => openItem(n)}>
                    <span className="adm-notif-dot" aria-hidden="true" />
                    <span className="adm-notif-text">
                      <span className="adm-notif-title">{n.title}</span>
                      {n.message && <span className="adm-notif-message">{n.message}</span>}
                      <span className="adm-notif-time">{timeAgo(n.created_at)}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="adm-notif-x"
                    aria-label={`Delete notification: ${n.title}`}
                    title="Delete notification"
                    onClick={() => deleteNotification(n.id)}
                  >
                    <Icon d={CLOSE_ICON} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function Shell({ me }) {
  const { pathname } = useLocation();
  const nav = useNavigate();
  const { toast } = useAdminUI();
  const main = useRef();
  const [collapsed, setCollapsed] = useState(() => {
    if (isMobileNav()) return true; // phones start with the slim rail so the page gets the room
    try { return localStorage.getItem(NAV_COLLAPSED_KEY) === '1'; } catch { return false; }
  });
  const rel = pathname.replace(CONFIG.BASE, '') || '/';
  const [, title, sub] = TITLES.find(([re]) => re.test(rel)) || [null, 'Manage User Approval', ''];

  useEffect(() => { document.title = `${title} | CebFlora Admin`; }, [title]);
  useEffect(() => { window.scrollTo(0, 0); if (main.current) main.current.focus({ preventScroll: true }); }, [pathname]);

  function toggleNav() {
    const next = !collapsed;
    setCollapsed(next);
    if (isMobileNav()) return; // on phones the drawer is temporary; only the desktop choice is remembered
    try { localStorage.setItem(NAV_COLLAPSED_KEY, next ? '1' : '0'); } catch { /* storage unavailable: the choice just won't be remembered */ }
  }

  // phones: close the drawer after choosing a page
  function closeNavOnMobile() {
    if (isMobileNav()) setCollapsed(true);
  }

  // phones: Esc closes an open drawer
  useEffect(() => {
    if (collapsed) return undefined;
    const onKey = e => { if (e.key === 'Escape' && isMobileNav()) setCollapsed(true); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [collapsed]);

  const pendingReports = usePendingReports(); // red badge on Help & Safety + the Pending Reports counter

  async function logout() {
    try { await db.signOut(); } catch (e) { toast(e.message || 'We couldn’t sign you out. Please try again.'); return; }
    if (db.demo) toast('Demo mode: you would be signed out here.'); else nav(CONFIG.LOGIN_PATH);
  }

  const profilePath = `${CONFIG.BASE}/users/${me.id}`;

  return (
    <div className={'adm-shell' + (collapsed ? ' nav-collapsed' : '')}>
      {!collapsed && <button type="button" className="adm-scrim" aria-label="Close navigation" tabIndex={-1} onClick={toggleNav} />}
      <aside className={'adm-side' + (collapsed ? ' collapsed' : '')} aria-label="Admin navigation">
        <div className="adm-brand">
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
          <div className="adm-brand-text"><b>CebFlora</b><small>Admin dashboard</small></div>
        </div>
        {NAV.map(([path, label, d]) => (
          <NavLink
            key={path}
            to={CONFIG.BASE + path}
            title={collapsed ? label : undefined}
            onClick={closeNavOnMobile}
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
      </aside>

      <div className="adm-main">
        {db.demo && <div className="adm-demo">Demo mode: you are seeing sample data. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file to connect.</div>}
        <header className="adm-top">
          <div className="adm-top-left">
            {/* phones only (hidden by CSS on desktop): the sidebar is fully tucked away until this logo is tapped */}
            <button
              type="button"
              className="adm-logo-toggle adm-top-toggle"
              aria-label={collapsed ? 'Open navigation' : 'Close navigation'}
              aria-expanded={!collapsed}
              title={collapsed ? 'Open navigation' : 'Close navigation'}
              onClick={toggleNav}
            >
              <img src={logo} alt="" />
              <span className="adm-toggle-badge" aria-hidden="true">
                <svg viewBox="0 0 24 24"><path d={collapsed ? CHEVRON_RIGHT : CHEVRON_LEFT} /></svg>
              </span>
            </button>
            <div className="adm-top-title">
              <h1>{title}</h1>
              {sub && <p>{sub}</p>}
            </div>
          </div>
          <div className="adm-top-user">
            <BellMenu userId={me.id} />
            <button type="button" className="adm-icon-btn" aria-label="Log out" title="Log out" onClick={logout}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={LOGOUT_ICON} /></svg>
            </button>
            <Link to={profilePath} className="adm-me" aria-label="Your admin profile" title={me.email || me.name}>
              <Avatar name={me.name || 'Admin'} src={me.avatar} size={34} />
              <span className="adm-me-text"><b>{me.name || 'Admin'}</b><small>{roleLabel(me.role)}</small></span>
            </Link>
          </div>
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
              <Route path="institutions" element={<Institutions />} />
              <Route path="institutions/new" element={<InstitutionForm />} />
              <Route path="institutions/:id" element={<InstitutionForm />} />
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