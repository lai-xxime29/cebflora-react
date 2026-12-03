// Everything you may need to change lives in this file.

export const CONFIG = {
  BASE: '/admin',                // path where <AdminApp /> is mounted
  LOGIN_PATH: '/login',          // where signed-out users are sent
  SITE_PATH: '/',                // "Back to site" link in the settings menu
  PLANT_PATH: '/plants',         // public plant page is PLANT_PATH/:id (same route ManagePlants links to)
  DOCS_BUCKET: 'curator-proofs', // private Storage bucket with curator proof documents
  ADMIN_ROLE: 'admin',
  CURATOR_ROLE: 'curator',
  INSTITUTION_ROLE: 'institution',
  MAX_INSTITUTIONS: 1            // CebFlora has one institution
};

// Matches your Supabase tables. Change here if a column name ever changes.
export const SCHEMA = {
  users:   { table: 'profiles', id: 'id', name: 'full_name', email: 'email', role: 'role', avatar: 'avatar_url' },
  apps:    { table: 'curator_applications', id: 'id', user: 'user_id', docs: 'proof_file_path', status: 'status',
             affiliation: 'affiliation', submitted: 'submitted_at', reviewedBy: 'reviewed_by', reviewedAt: 'reviewed_at' },
  records: { table: 'plants', id: 'id', sci: 'scientific_name', family: 'family', genus: 'genus',
             local: 'local_name', zone: 'ecological_zone', status: 'status', publisher: 'created_by', updated: 'updated_at' },
  views:   { table: 'curator_profile_views', curator: 'curator_id', viewer: 'viewer_id', at: 'viewed_at' },
  // Optional. If this table does not exist yet, the activity lists simply skip it (see supabase-admin-dashboard.sql).
  activity: { table: 'activity_log', user: 'user_id', action: 'action', at: 'created_at' }
};

// Values stored in your database.
export const ST = { pending: 'pending', approved: 'approved', rejected: 'declined', draft: 'draft', published: 'published' };

export const ROLE_TABS = [
  { value: 'user', label: 'Student' },
  { value: 'curator', label: 'Curator' },
  { value: 'institution', label: 'Institution' }
];

const ROLE_LABEL = { user: 'Student', viewer: 'Student', curator: 'Curator', institution: 'Institution', admin: 'Admin' };
export const roleLabel = r => ROLE_LABEL[r] || r || 'No role';

export const STATUS_LABEL = { pending: 'Pending', approved: 'Approved', declined: 'Rejected', rejected: 'Rejected', draft: 'Draft', published: 'Published' };
// Plant statuses use the same words, except "pending" means "awaiting verification" (same as ManagePlants).
export const PLANT_STATUS_LABEL = { ...STATUS_LABEL, pending: 'Awaiting verification' };

export const same = (a, b) => String(a) === String(b);
export const cap = s => (s ? String(s).charAt(0).toUpperCase() + String(s).slice(1) : '');
export const plantName = r => r.local || r.sci || 'Untitled plant';

const p2 = n => String(n).padStart(2, '0');
const valid = d => { const x = new Date(d); return d && !Number.isNaN(x.getTime()) ? x : null; };
export const fmtDate = d => { const x = valid(d); return x ? x.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '-'; };
export const fmtShort = d => { const x = valid(d); return x ? `${p2(x.getMonth() + 1)}/${p2(x.getDate())}/${p2(x.getFullYear() % 100)}` : '-'; };
export const fmtStamp = d => { const x = valid(d); return x ? `${fmtShort(x)} ${p2(x.getHours())}:${p2(x.getMinutes())}` : '-'; };
export const isoDay = d => d.toISOString().slice(0, 10);

export function parseDocs(v) {
  if (Array.isArray(v)) return v.filter(Boolean);
  if (!v) return [];
  try { const j = JSON.parse(v); if (Array.isArray(j)) return j.filter(Boolean); } catch (e) { /* plain text */ }
  return String(v).split(/[,\n;]+/).map(s => s.trim()).filter(Boolean);
}
