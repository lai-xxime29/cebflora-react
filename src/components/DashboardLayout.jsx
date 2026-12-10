import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  House, Users, SlidersHorizontal, FileSearch, Gamepad2, User, Bell, Search, Sprout,
  ChevronLeft, ChevronRight, X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import usePageTitle from '../lib/usePageTitle';
import { describeError } from '../lib/errors';
import { useNotifications, timeAgo } from '../lib/useNotifications';
import HelpSafetyModal from '../components/HelpSafetyModal';
import logo from '../assets/icons/ceblogo.svg';

// One place to add / rename sidebar pages. `roles` limits who sees an item.
const NAV_ITEMS = [
  { path: '/dashboard', label: 'Home',              Icon: House },
  { path: '/curators',  label: 'Community',         Icon: Users },
  { path: '/taxonomy',  label: 'Browse Taxonomy',   Icon: SlidersHorizontal },
  { path: '/compare',   label: 'Compare Specimens', Icon: FileSearch },
  { path: '/quiz',      label: 'Taxonomy Quiz',     Icon: Gamepad2 },
  { path: '/manage',    label: 'Manage Plants',     Icon: Sprout, roles: ['curator', 'admin'] },
];
const ACCOUNT_ITEM = { path: '/account', label: 'Account', Icon: User }; // opened from the profile menu, not the sidebar

// How long a dropdown plays its exit animation before it is removed (same as popOut in dashboard.css)
const PANEL_OUT_MS = 160;

// Same breakpoint as the @media rule in dashboard.css
const isMobile = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 800px)').matches;

// Which sidebar item should light up for the current URL
// `parent` = the last page (that was not a plant page) the person came from, see DashboardLayout
function activePath(pathname, from, parent) {
  if (pathname.startsWith('/manage')) return '/manage';
  // curator, member and institution profiles all belong to Community
  if (
    pathname.startsWith('/curators/') || pathname.startsWith('/users/') ||
    pathname.startsWith('/institutions/') || pathname === '/institution-profile'
  ) return '/curators';
  if (pathname.startsWith('/plants/')) {
    if (from === 'manage') return '/manage';
    if (from === 'search' || from === 'saved' || from === 'dashboard') return '/dashboard';
    return parent ? activePath(parent.pathname, undefined, null) : '/taxonomy';
  }
  if (pathname === '/saved' || pathname === '/search') return '/dashboard'; // search results keep Home lit
  return pathname;
}

// Title shown at the left of the top bar
function titleFor(pathname) {
  if (pathname === '/dashboard') return 'Home';
  if (pathname === '/saved') return 'Saved Plants';
  if (pathname === '/search') return 'Home';
  if (pathname.startsWith('/plants/')) return 'Plant Information';
  if (pathname.startsWith('/curators/')) return 'Curator Profile';
  if (pathname.startsWith('/users/')) return 'User Profile';
  if (pathname.startsWith('/institutions/') || pathname === '/institution-profile') return 'Institution Profile';
  if (pathname === '/apply-curator') return 'Apply for Curator Status';
  if (pathname === '/manage') return 'Manage Plants';
  if (pathname === '/manage/new') return 'Add Plant';
  if (pathname.startsWith('/manage/')) return 'Edit Plant';
  const hit = [...NAV_ITEMS, ACCOUNT_ITEM].find((i) => i.path === pathname);
  return hit ? hit.label : 'CebFlora';
}

// Breadcrumb trail for the top bar. The last item is the page you are on;
// earlier items are links back up the path (Browse Taxonomy > Plant Information).
// Pages that open a plant can pass navigate(path, { state: { from, backTo } }):
//   from   = 'manage' | 'search' | 'saved' | 'dashboard'  (defaults to Browse Taxonomy)
//   backTo = exact URL of the parent page, e.g. '/search?q=fern'
// `parent` = the last non-plant page the person came from. A plant opened from, say, Compare Specimens
// shows "Compare Specimens > Plant Information" (when the opener did not pass its own `from` state).
function trailFor(pathname, state, parent) {
  const home = { label: 'Home', to: '/dashboard' };
  const community = { label: 'Community', to: '/curators' };
  if (pathname === '/search') return [home, { label: 'Search Results' }];
  if (pathname === '/saved') return [home, { label: 'Saved Plants' }];
  if (pathname.startsWith('/curators/')) return [community, { label: 'Curator Profile' }];
  if (pathname.startsWith('/users/')) return [community, { label: 'User Profile' }];
  if (pathname.startsWith('/institutions/') || pathname === '/institution-profile') {
    return [community, { label: 'Institution Profile' }];
  }
  if (pathname.startsWith('/plants/')) {
    const leaf = { label: 'Plant Information' };
    switch (state?.from) {
      case 'manage':    return [{ label: 'Manage Plants', to: state.backTo || '/manage' }, leaf];
      case 'search':    return [home, { label: 'Search Results', to: state.backTo || '/search' }, leaf];
      case 'saved':     return [home, { label: 'Saved Plants', to: '/saved' }, leaf];
      case 'dashboard': return [home, leaf];
      default: {
        if (!state?.backTo && parent) {
          const up = trailFor(parent.pathname, null, null);
          const back = `${parent.pathname}${parent.search || ''}`;
          return [...up.map((c, i) => (i === up.length - 1 ? { ...c, to: back } : c)), leaf];
        }
        return [{ label: 'Browse Taxonomy', to: state?.backTo || '/taxonomy' }, leaf];
      }
    }
  }
  if (pathname === '/apply-curator') return [{ label: ACCOUNT_ITEM.label, to: ACCOUNT_ITEM.path }, { label: 'Application' }];
  if (pathname === '/manage/new') return [{ label: 'Manage Plants', to: '/manage' }, { label: 'Add Plant' }];
  if (pathname.startsWith('/manage/')) return [{ label: 'Manage Plants', to: '/manage' }, { label: 'Edit Plant' }];
  return [{ label: titleFor(pathname) }];
}

function Breadcrumbs({ trail, onNavigate }) {
  return (
    <nav className="breadcrumb" aria-label="Breadcrumb">
      <ol>
        {trail.map((crumb, i) => {
          const last = i === trail.length - 1;
          return (
            <li key={`${crumb.label}-${i}`}>
              {last || !crumb.to ? (
                <span className="crumb-current" aria-current={last ? 'page' : undefined}>{crumb.label}</span>
              ) : (
                <Link to={crumb.to} onClick={onNavigate}>{crumb.label}</Link>
              )}
              {!last && <ChevronRight className="crumb-sep" size={14} strokeWidth={3} aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// Detail and edit pages use the plain dark-green background from the design
const isPlainPage = (pathname) => pathname.startsWith('/plants/') || pathname.startsWith('/manage/');

// Defined outside DashboardLayout so React doesn't rebuild it on every render.
function NavItem({ item, active, onClick, iconOnly = false }) {
  const { Icon } = item;
  return (
    <button
      type="button"
      className={`nav-item${active ? ' active' : ''}${iconOnly ? ' icon-only' : ''}`}
      title={item.label}
      onClick={onClick}
    >
      <Icon size={iconOnly ? 38 : 30} strokeWidth={iconOnly ? 2.2 : 2} />
      {!iconOnly && <span className="nav-label">{item.label}</span>}
    </button>
  );
}

export default function DashboardLayout() {
  const { profile, logOut, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const { pathname, search, state, key } = useLocation();

  // Remembers the last page that was not a plant page, so a plant page can show where you came from.
  // Updated once per navigation (keyed by the history entry), and lost on a full page refresh.
  const track = useRef({ key: null, cur: null, parent: null });
  if (track.current.key !== key) {
    const prevCur = track.current.cur;
    if (prevCur && !prevCur.pathname.startsWith('/plants/')) track.current.parent = prevCur;
    track.current.key = key;
    track.current.cur = { pathname, search };
  }
  const parent = track.current.parent;
  const [searchParams] = useSearchParams();
  const urlQuery = searchParams.get('q') ?? '';

  const [openPanel, setOpenPanel] = useState(null); // 'notif' | 'account' | null
  const [closing, setClosing] = useState(false);    // true while the open dropdown plays its exit animation
  const closeTimer = useRef(null);
  const [panelError, setPanelError] = useState('');
  const [collapsed, setCollapsed] = useState(isMobile); // starts collapsed on phones
  const [query, setQuery] = useState(pathname === '/search' ? urlQuery : '');
  const [helpOpen, setHelpOpen] = useState(false);
  const searchRef = useRef(null); // the search input (focused again after clearing it)
  const {
    items: notifications,
    loading: notifLoading,
    error: notifError,
    unreadCount,
    markRead,
    markAllRead,
    deleteNotification,
    deleteAll,
  } = useNotifications(profile?.id, (row) => {
    // an admin changed this person's role: reload the profile so the sidebar and pages update
    if (/role has been changed/i.test(row.title || '') && typeof refreshProfile === 'function') {
      Promise.resolve(refreshProfile()).catch((err) => console.error(err));
    }
  });

  // keep the search box in step with the URL (back/forward buttons, shared links)
  useEffect(() => {
    if (pathname === '/search') setQuery(urlQuery);
  }, [pathname, urlQuery]);

  // never leave the exit timer running after the layout is gone
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const pageTitle = titleFor(pathname);
  usePageTitle(`CebFlora — ${pathname === '/search' ? 'Search Results' : pageTitle}`);

  const navItems = NAV_ITEMS.filter((i) => !i.roles || i.roles.includes(profile?.role));
  const current = activePath(pathname, state?.from, parent);

  // closes whatever dropdown is open right away (used when the page changes or an item is chosen)
  const hidePanels = () => {
    clearTimeout(closeTimer.current);
    setClosing(false);
    setOpenPanel(null);
  };
  const togglePanel = (name) => {
    setPanelError('');
    clearTimeout(closeTimer.current);
    if (openPanel === name && !closing) {
      // clicking the same icon again: play the exit animation, then remove the panel
      setClosing(true);
      closeTimer.current = setTimeout(() => {
        setOpenPanel(null);
        setClosing(false);
      }, PANEL_OUT_MS);
    } else {
      // opening it, switching to the other panel, or re-opening one that was still closing
      setClosing(false);
      setOpenPanel(name);
    }
  };
  const goTo = (path) => {
    hidePanels();
    setPanelError('');
    if (isMobile()) setCollapsed(true); // close the drawer after choosing a page
    navigate(path);
  };

  const handleSearch = (e) => {
    e.preventDefault();
    const term = query.trim();
    hidePanels();
    navigate(term ? `/search?q=${encodeURIComponent(term)}` : '/search');
  };

  const handleLogOut = async () => {
    setPanelError('');
    try {
      const result = await logOut();
      if (result?.error) throw result.error; // in case logOut returns { error } instead of throwing
      navigate('/login');
    } catch (err) {
      setPanelError(describeError(err, 'logging out'));
    }
  };

  // Avatar: shows an image if profile.avatar_url is a web address,
  // otherwise the first letter of the name.
  const initial = (profile?.full_name || profile?.email || '?').charAt(0).toUpperCase();
  const hasImage = profile?.avatar_url?.startsWith('http');

  const toggleLabel = collapsed ? 'Expand navigation' : 'Collapse navigation';

  return (
    <div className={`app-shell${collapsed ? ' nav-collapsed' : ''}`}>
      {/* phones only (hidden by CSS on desktop): tap outside the drawer to close it */}
      {!collapsed && <div className="sidebar-backdrop" onClick={() => setCollapsed(true)} aria-hidden="true" />}

      <aside className={`sidebar${collapsed ? ' collapsed' : ''}`}>
        <button
          type="button"
          className="sidebar-toggle"
          aria-label={toggleLabel}
          aria-expanded={!collapsed}
          aria-controls="sidebar-nav"
          title={toggleLabel}
          onClick={() => setCollapsed((c) => !c)}
        >
          <img src={logo} alt="" />
          <span className="toggle-badge" aria-hidden="true">
            {collapsed ? <ChevronRight size={14} strokeWidth={3} /> : <ChevronLeft size={14} strokeWidth={3} />}
          </span>
        </button>

        <nav className="sidebar-nav" id="sidebar-nav">
          {navItems.map((item) => (
            <NavItem key={item.path} item={item} active={current === item.path} onClick={() => goTo(item.path)} />
          ))}
        </nav>

        <div className="spacer"></div>
      </aside>

      <div className={`main-column${isPlainPage(pathname) ? ' plain' : ''}`}>
        <header className="topbar">
          <Breadcrumbs trail={trailFor(pathname, state, parent)} onNavigate={hidePanels} />

          <form className="search-box" role="search" onSubmit={handleSearch}>
            {/* decorative only: the icon is not clickable, searching happens by typing and pressing Enter */}
            <span className="search-submit" aria-hidden="true" style={{ pointerEvents: 'none', cursor: 'default' }}>
              <Search size={20} />
            </span>
            <input
              ref={searchRef}
              type="text"
              placeholder="Search plant details..."
              aria-label="Search plant details"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(e); }}
            />
            {query && (
              <button
                type="button"
                className="search-clear"
                aria-label="Clear search"
                title="Clear search"
                onClick={() => { setQuery(''); searchRef.current?.focus(); }}
              >
                <X size={16} strokeWidth={2.4} aria-hidden="true" />
              </button>
            )}
          </form>

          <button
            type="button"
            className={`icon-btn${unreadCount > 0 ? ' has-unread' : ''}`}
            aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
            onClick={() => togglePanel('notif')}
          >
            <Bell size={26} fill="currentColor" />
            {unreadCount > 0 && (
              <span className="notif-badge" aria-hidden="true">{unreadCount > 9 ? '9+' : unreadCount}</span>
            )}
          </button>

          <button type="button" className="avatar-btn" aria-label="Account menu" onClick={() => togglePanel('account')}>
            {hasImage ? <img src={profile.avatar_url} alt="" /> : <span>{initial}</span>}
          </button>

          {openPanel === 'notif' && (
            <div className={`dropdown-panel notif-panel${closing ? ' closing' : ''}`}>
              <div className="notif-head">
                <strong>Notifications</strong>
                {notifications.length > 0 && (
                  <div className="notif-actions">
                    {unreadCount > 0 && (
                      <button type="button" className="notif-markall" onClick={markAllRead}>
                        Mark all as read
                      </button>
                    )}
                    <button
                      type="button"
                      className="notif-markall notif-deleteall"
                      onClick={() => { if (window.confirm('Delete all notifications? This can’t be undone.')) deleteAll(); }}
                    >
                      Delete all
                    </button>
                  </div>
                )}
              </div>

              {notifError && <p className="dropdown-error" role="alert">{notifError}</p>}

              {notifLoading && notifications.length === 0 ? (
                <p className="notif-empty">Loading...</p>
              ) : notifications.length === 0 ? (
                <p className="notif-empty">No new notifications.</p>
              ) : (
                <ul className="notif-list">
                  {notifications.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        className={`notif-item${n.is_read ? '' : ' unread'}`}
                        onClick={() => markRead(n.id)}
                      >
                        <span className="notif-dot" aria-hidden="true" />
                        <span className="notif-text">
                          <span className="notif-title">{n.title}</span>
                          {n.message && <span className="notif-message">{n.message}</span>}
                          <span className="notif-time">{timeAgo(n.created_at)}</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="notif-delete"
                        aria-label={`Delete notification: ${n.title}`}
                        title="Delete notification"
                        onClick={() => deleteNotification(n.id)}
                      >
                        <X size={14} strokeWidth={2.4} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {openPanel === 'account' && (
            <div className={`dropdown-panel${closing ? ' closing' : ''}`}>
              <div className="dropdown-email">{profile?.email}</div>
              <div className="dropdown-item" onClick={() => goTo(ACCOUNT_ITEM.path)}>
                <ACCOUNT_ITEM.Icon size={16} strokeWidth={2.2} aria-hidden="true" />
                <span>Account</span>
              </div>
              <div
                className="dropdown-item"
                onClick={() => {
                  hidePanels();
                  if (profile?.role === 'admin') navigate('/admin/help'); // admins review reports on the admin Help & Safety page
                  else setHelpOpen(true);
                }}
              >
                ⓘ Help and feedback
              </div>
              <hr style={{ borderColor: 'rgba(0,0,0,0.1)' }} />
              <div className="dropdown-item" onClick={handleLogOut}>↪ Log Out</div>
              {panelError && <p className="dropdown-error" role="alert">{panelError}</p>}
            </div>
          )}
        </header>

        <main className="content-area">
          {/* keyed by path so every page change replays the soft entrance */}
          <div className="page-enter" key={pathname}>
            <Outlet />
          </div>
        </main>
      </div>

      {profile?.role !== 'admin' && <HelpSafetyModal open={helpOpen} onClose={() => setHelpOpen(false)} />}
    </div>
  );
}