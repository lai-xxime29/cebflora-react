import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  House, Users, SlidersHorizontal, FileSearch, Gamepad2, Settings, Bell, Search, Sprout,
  ChevronLeft, ChevronRight,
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
const SETTINGS_ITEM = { path: '/profile', label: 'Settings', Icon: Settings };

// Same breakpoint as the @media rule in dashboard.css
const isMobile = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 800px)').matches;

// Which sidebar item should light up for the current URL
function activePath(pathname, from) {
  if (pathname.startsWith('/manage')) return '/manage';
  if (pathname.startsWith('/plants/')) return from === 'manage' ? '/manage' : '/taxonomy';
  if (pathname === '/saved' || pathname === '/search') return '/dashboard'; // search results keep Home lit
  return pathname;
}

// Title shown at the left of the top bar
function titleFor(pathname) {
  if (pathname === '/dashboard') return 'Home';
  if (pathname === '/saved') return 'Saved Plants';
  if (pathname === '/search') return 'Home';
  if (pathname.startsWith('/plants/')) return 'Plant Information';
  if (pathname === '/manage') return 'Manage Plants';
  if (pathname === '/manage/new') return 'Add Plant';
  if (pathname.startsWith('/manage/')) return 'Edit Plant';
  const hit = [...NAV_ITEMS, SETTINGS_ITEM].find((i) => i.path === pathname);
  return hit ? hit.label : 'CebFlora';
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
  const { profile, logOut } = useAuth();
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  const [searchParams] = useSearchParams();
  const urlQuery = searchParams.get('q') ?? '';

  const [openPanel, setOpenPanel] = useState(null); // 'notif' | 'account' | null
  const [panelError, setPanelError] = useState('');
  const [collapsed, setCollapsed] = useState(isMobile); // starts collapsed on phones
  const [query, setQuery] = useState(pathname === '/search' ? urlQuery : '');
  const [helpOpen, setHelpOpen] = useState(false);
  const {
    items: notifications,
    loading: notifLoading,
    error: notifError,
    unreadCount,
    markRead,
    markAllRead,
  } = useNotifications(profile?.id);

  // keep the search box in step with the URL (back/forward buttons, shared links)
  useEffect(() => {
    if (pathname === '/search') setQuery(urlQuery);
  }, [pathname, urlQuery]);

  const pageTitle = titleFor(pathname);
  usePageTitle(`CebFlora — ${pathname === '/search' ? 'Search Results' : pageTitle}`);

  const navItems = NAV_ITEMS.filter((i) => !i.roles || i.roles.includes(profile?.role));
  const current = activePath(pathname, state?.from);

  const togglePanel = (name) => {
    setPanelError('');
    setOpenPanel((p) => (p === name ? null : name));
  };
  const goTo = (path) => {
    setOpenPanel(null);
    setPanelError('');
    if (isMobile()) setCollapsed(true); // close the drawer after choosing a page
    navigate(path);
  };

  const handleSearch = (e) => {
    e.preventDefault();
    const term = query.trim();
    setOpenPanel(null);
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

        <NavItem item={SETTINGS_ITEM} iconOnly active={current === SETTINGS_ITEM.path}
          onClick={() => goTo(SETTINGS_ITEM.path)} />
      </aside>

      <div className={`main-column${isPlainPage(pathname) ? ' plain' : ''}`}>
        <header className="topbar">
          <span className="page-title">{pageTitle}</span>

          <form className="search-box" role="search" onSubmit={handleSearch}>
            {/* decorative only: the icon is not clickable, searching happens by typing and pressing Enter */}
            <span className="search-submit" aria-hidden="true" style={{ pointerEvents: 'none', cursor: 'default' }}>
              <Search size={20} />
            </span>
            <input
              type="text"
              placeholder="Search plant details..."
              aria-label="Search plant details"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(e); }}
            />
          </form>

          <button
            type="button"
            className="icon-btn"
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
            <div className="dropdown-panel notif-panel">
              <div className="notif-head">
                <strong>Notifications</strong>
                {unreadCount > 0 && (
                  <button type="button" className="notif-markall" onClick={markAllRead}>
                    Mark all as read
                  </button>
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
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {openPanel === 'account' && (
            <div className="dropdown-panel">
              <div className="dropdown-email">{profile?.email}</div>
              <div className="dropdown-item" onClick={() => goTo('/profile')}>⚙ Settings</div>
              <div
                className="dropdown-item"
                onClick={() => {
                  setOpenPanel(null);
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
          <Outlet />
        </main>
      </div>

      {profile?.role !== 'admin' && <HelpSafetyModal open={helpOpen} onClose={() => setHelpOpen(false)} />}
    </div>
  );
}
