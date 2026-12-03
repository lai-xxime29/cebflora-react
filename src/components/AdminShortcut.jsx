import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import './AdminShortcut.css';

// Shows a "Admin dashboard" button on every page of the main site, but only to admins.
// It is hidden inside the dashboard itself.
export default function AdminShortcut() {
  const { profile } = useAuth();
  const { pathname } = useLocation();
  const isAdmin = String((profile && profile.role) || '').trim().toLowerCase() === 'admin';
  if (!isAdmin || pathname.startsWith('/admin')) return null;
  return (
    <Link to="/admin/applications" className="admin-shortcut">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6zM9 12l2 2 4-4" /></svg>
      <span>Admin dashboard</span>
    </Link>
  );
}
