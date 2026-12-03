import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import DashboardLayout from './components/DashboardLayout';
import AdminShortcut from './components/AdminShortcut';
import Landing from './pages/Landing';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Login from './pages/Login';
import VerifyEmail from './pages/VerifyEmail';
import Dashboard from './pages/Dashboard';

import SavedPlants from './pages/SavedPlants';
import PlantDetail from './pages/PlantDetail';
import ManagePlants from './pages/ManagePlants';
import PlantEdit from './pages/PlantEdit';
import UserProfile from './pages/UserProfile';
import BrowseTaxonomy from './pages/BrowseTaxonomy';
import CompareSpecimens from './pages/CompareSpecimens';
import Quiz from './pages/Quiz';

import SearchResults from './pages/SearchResults';


import ComingSoon from './pages/ComingSoon';

import AdminApp from './admin/AdminApp';
import InstitutionProfile from './pages/InstitutionProfile';

export default function App() {
  return (
    <>
      {/* "Admin dashboard" button, visible to admins only, on every page outside /admin */}
      <AdminShortcut />
      <Routes>
        {/* Public */}
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/coming-soon" element={<ComingSoon />} />
        {/* Old placeholder address: now opens the real admin dashboard */}
        <Route path="/admin-review" element={<Navigate to="/admin/applications" replace />} />

        {/* Admin interface: admins only. AdminApp also re-checks the role itself and has its own layout. */}
        <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
          <Route path="/admin/*" element={<AdminApp />} />
        </Route>

        {/* Signed-in users (any role) */}
        <Route element={<ProtectedRoute />}>
          <Route element={<DashboardLayout />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/saved" element={<SavedPlants />} />
            <Route path="/plants/:id" element={<PlantDetail />} />
            <Route path="/curators" element={<ComingSoon title="Community" />} />
            <Route path="/taxonomy" element={<BrowseTaxonomy />} />
            <Route path="/compare" element={<CompareSpecimens />} />
            <Route path="/quiz" element={<Quiz/>} />
            <Route path="/profile" element={<UserProfile />} />
             <Route path="/search" element={<SearchResults />} />

            <Route path="/apply-curator" element={<ComingSoon title="Apply to become a Curator" />} />
            {/* Old address, kept so existing links and bookmarks still work */}
            <Route path="/my-bookmarked-plants" element={<Navigate to="/saved" replace />} />
            <Route path="/institution-profile" element={<InstitutionProfile />} />
          </Route>
        </Route>

        {/* Curators + admins only */}
        <Route element={<ProtectedRoute allowedRoles={['curator', 'admin']} />}>
          <Route element={<DashboardLayout />}>
            <Route path="/manage" element={<ManagePlants />} />
            <Route path="/manage/new" element={<PlantEdit />} />
            <Route path="/manage/:id/edit" element={<PlantEdit />} />
          </Route>
        </Route>

        {/* Anything else goes home */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
