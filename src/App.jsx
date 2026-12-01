import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import DashboardLayout from './components/DashboardLayout';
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
import BrowseTaxonomy from './pages/BrowseTaxonomy';
import CompareSpecimens from './pages/CompareSpecimens';
import TaxonPage from './pages/TaxonPage';  
import UserProfile from './pages/UserProfile';
import ComingSoon from './pages/ComingSoon';
import SearchResults from './pages/SearchResults';
import AdminApp from './admin/AdminApp';
import MyBookmarkedPlants from './pages/MyBookmarkedPlants';
import InstitutionProfile from './pages/InstitutionProfile';
import AdminApp from './admin/AdminApp';
import MyBookmarkedPlants from './pages/MyBookmarkedPlants';
import InstitutionProfile from './pages/InstitutionProfile';

export default function App() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/coming-soon" element={<ComingSoon />} />
      {/* Admin interface: has its own login + admin check, and its own layout */}
      <Route path="/admin/*" element={<AdminApp />} />

      {/* Signed-in users (any role) */}
      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route path="/search" element={<SearchResults />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/saved" element={<SavedPlants />} />
          <Route path="/plants/:id" element={<PlantDetail />} />
          <Route path="/curators" element={<ComingSoon title="Community" />} />
          <Route path="/taxonomy" element={<BrowseTaxonomy/>} />
          <Route path="/compare" element={<CompareSpecimens />} />
          <Route path="/taxonomy/:rank" element={<TaxonPage />} />
          <Route path="/quiz" element={<ComingSoon title="Taxonomy Quiz" />} />
          <Route path="/profile" element={<UserProfile />} />
          <Route path="/apply-curator" element={<ComingSoon title="Apply to become a Curator" />} />
          <Route path="/my-bookmarked-plants" element={<MyBookmarkedPlants />} />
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

      {/* Admins only */}
      <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/admin-review" element={<ComingSoon title="Curator Applications" />} />
        </Route>
      </Route>

      {/* Anything else goes home */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}