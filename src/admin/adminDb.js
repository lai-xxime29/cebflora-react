// Data layer. Components never talk to Supabase directly, only to `db` (SRS 2.5 Information Hiding).
// With no Supabase env vars it runs in DEMO MODE on sample data.
import { supabase as sb } from '../lib/supabaseClient'; // your project's shared client
import { CONFIG, SCHEMA, ST, parseDocs, plantName, same } from './adminConfig';

// URL and key come from your .env through src/lib/supabaseClient.js.
const CONNECTED = !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);

const LOG_TEXT = {
  login: 'successfully logged in',
  logout: 'successfully logged out',
  bookmark: 'added to bookmarks',
  view_curator: 'viewed a curator profile'
};

const isTime = v => !!v && Number.isFinite(new Date(v).getTime());

// Turns rows from several tables into one list of "who did what, when" lines (newest first).
function buildEvents({ users, apps, plants, views, logs }) {
  const byId = new Map(users.map(u => [String(u.id), u]));
  const nameOf = id => (byId.get(String(id)) || {}).name || 'Someone';
  const ev = [];

  apps.forEach(a => {
    const n = nameOf(a.userId);
    if (a.status === ST.approved) ev.push({ key: 'app-' + a.id, userId: a.userId, kind: 'application', text: `${n}’s application was approved.`, at: a.reviewedAt || a.submittedAt });
    else if (a.status === ST.rejected) ev.push({ key: 'app-' + a.id, userId: a.userId, kind: 'application', text: `${n}’s application was rejected.`, at: a.reviewedAt || a.submittedAt });
    else ev.push({ key: 'app-' + a.id, userId: a.userId, kind: 'application', text: `${n}’s application is pending.`, at: a.submittedAt });
  });

  plants.forEach(p => {
    const n = nameOf(p.publisher), what = plantName(p);
    const text = p.status === ST.published ? `${n} published ${what}.`
      : p.status === ST.pending ? `${n} submitted ${what} for verification.`
      : `${n} saved a draft of ${what}.`;
    ev.push({ key: 'plant-' + p.id, userId: p.publisher, kind: 'plant', text, at: p.updatedAt });
  });

  views.forEach((v, i) => {
    ev.push({ key: `view-${i}-${v.at}`, userId: v.viewer, kind: 'view', text: `${nameOf(v.viewer)} viewed ${nameOf(v.curator)}’s curator profile.`, at: v.at });
  });

  logs.forEach((l, i) => {
    ev.push({ key: `log-${i}-${l.at}`, userId: l.user, kind: 'log', text: `${nameOf(l.user)} ${LOG_TEXT[l.action] || l.action}.`, at: l.at });
  });

  return ev.filter(e => isTime(e.at)).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 300);
}

function makeSupabaseDb() {
  
  const U = SCHEMA.users, A = SCHEMA.apps, R = SCHEMA.records, V = SCHEMA.views, L = SCHEMA.activity;
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  // A table that does not exist yet (like curator_profile_views) should show an empty list, not crash.
  const missing = e => e && (e.code === 'PGRST205' || e.code === '42P01' || /schema cache|does not exist/i.test(e.message || ''));
  const optional = async q => { const { data, error } = await q; if (error) { if (missing(error)) return []; throw error; } return data || []; };
  const count = async q => { const { count: n, error } = await q; if (error) throw error; return n || 0; };

  const toUser = r => ({ id: r[U.id], name: r[U.name] || r[U.email] || 'Unnamed user', email: r[U.email] || '', role: r[U.role] || null, profileViews: Number(r.profile_views) || 0 });
  const toApp = r => ({ id: r[A.id], userId: r[A.user], docs: parseDocs(r[A.docs]), status: r[A.status],
    affiliation: r[A.affiliation] || '', submittedAt: r[A.submitted] || null, reviewedAt: r[A.reviewedAt] || null });
  const toRec = r => ({ id: r[R.id], sci: r[R.sci], family: r[R.family], genus: r[R.genus], local: r[R.local],
    zone: r[R.zone], status: r[R.status], publisher: r[R.publisher] == null ? null : r[R.publisher], updatedAt: r[R.updated] || null } );

  const users = async () => ok(await sb.from(U.table).select('*').order(U.name)).map(toUser);
  const apps = async () => ok(await sb.from(A.table).select('*')).map(toApp);
  const records = async () => ok(await sb.from(R.table).select('*').order(R.sci)).map(toRec);

  const reviewer = async () => { const { data } = await sb.auth.getSession(); return data.session ? data.session.user.id : null; };

  // Role changes go through a database function (admins only), because the browser cannot UPDATE profiles directly.
  const setRole = async (userId, role) => {
    const { error } = await sb.rpc('admin_set_role', { target_user: userId, new_role: role });
    if (error) throw error;
  };

  const setAppStatus = async (id, status) => {
    const patch = { [A.status]: status, [A.reviewedBy]: await reviewer(), [A.reviewedAt]: new Date().toISOString() };
    const rows = ok(await sb.from(A.table).update(patch).eq(A.id, id).select());
    if (!rows || !rows.length) throw new Error('The decision was not saved. Check the admin policies in supabase-admin-dashboard.sql.');
  };

  
  return {
    demo: false,
    async me() {
      const { data } = await sb.auth.getSession();
      const s = data.session; if (!s) return null;
      const rows = ok(await sb.from(U.table).select('*').eq(U.id, s.user.id).limit(1));
      return rows.length ? toUser(rows[0]) : { id: s.user.id, name: s.user.email, email: s.user.email, role: null, avatar: '' };
    },
    async signOut() { await sb.auth.signOut(); },

    async stats() {
      const head = () => ({ count: 'exact', head: true });
      const [pending, plants, registered, curators] = await Promise.all([
        count(sb.from(A.table).select('*', head()).eq(A.status, ST.pending)),
        count(sb.from(R.table).select('*', head())),
        count(sb.from(U.table).select('*', head()).or(`${U.role}.is.null,${U.role}.neq.${CONFIG.ADMIN_ROLE}`)),
        count(sb.from(U.table).select('*', head()).eq(U.role, CONFIG.CURATOR_ROLE))
      ]);
      return { pending, plants, registered, curators };
    },

    users, apps, records,

    async activity() {
      const recentPlants = async () => ok(await sb.from(R.table).select('*').order(R.updated, { ascending: false, nullsFirst: false }).limit(200)).map(toRec);
      const recentViews = async () => (await optional(sb.from(V.table).select(`${V.curator},${V.viewer},${V.at}`).order(V.at, { ascending: false }).limit(200)))
        .map(r => ({ curator: r[V.curator], viewer: r[V.viewer], at: r[V.at] }));
      const recentLogs = async () => (await optional(sb.from(L.table).select(`${L.user},${L.action},${L.at}`).order(L.at, { ascending: false }).limit(200)))
        .map(r => ({ user: r[L.user], action: r[L.action], at: r[L.at] }));
      const [u, a, p, v, l] = await Promise.all([users(), apps(), recentPlants(), recentViews(), recentLogs()]);
      return buildEvents({ users: u, apps: a, plants: p, views: v, logs: l });
    },

    async views(from, to) {
      let q = sb.from(V.table).select(`${V.curator},${V.viewer},${V.at}`).range(0, 9999);
      if (from) q = q.gte(V.at, from + 'T00:00:00');
      if (to) q = q.lte(V.at, to + 'T23:59:59');
      const rows = await optional(q);
      return rows.map(r => ({ curator: r[V.curator], viewer: r[V.viewer], at: r[V.at] }));
    },
    async viewCount(curatorId) {
      const { count: n, error } = await sb.from(V.table).select('*', { count: 'exact', head: true }).eq(V.curator, curatorId);
      if (error) { if (missing(error)) return 0; throw error; } return n || 0;
    },

    // The browser only records the decision. When the status becomes approved, the database makes the
    // applicant a curator and sends the notification (trigger notify_application_decision in Supabase).
    async decideApplication(app, status) {
      await setAppStatus(app.id, status);
    },
    setRole,
    async deleteUser(id) {
      const rows = ok(await sb.from(U.table).delete().eq(U.id, id).select());
      if (!rows || !rows.length) throw new Error('The user was not deleted. Check the admin delete policy in supabase-admin-dashboard.sql.');
    },
        // Deletes the sign-in account (auth.users) and the profile, and keeps the plants.
    async deleteUser(id) {
      const { error } = await sb.rpc('admin_delete_user', { target: id });
      if (error) throw error;
    },
    
    async setRecordStatus(id, status) {
      const rows = ok(await sb.from(R.table).update({ [R.status]: status }).eq(R.id, id).select());
      if (!rows || !rows.length) throw new Error('The plant was not updated. Check the admin policies in supabase-admin-dashboard.sql.');
    },
    async deleteRecord(id) {
      const rows = ok(await sb.from(R.table).delete().eq(R.id, id).select());
      if (!rows || !rows.length) throw new Error('The plant was not deleted. Check the admin policies in supabase-admin-dashboard.sql.');
    },
    async docUrl(path) {
      const { data, error } = await sb.storage.from(CONFIG.DOCS_BUCKET).createSignedUrl(path, 120);
      if (error) throw error; return data.signedUrl;
    }
  };
}

function makeDemoDb() {
  const day = 86400000, ago = d => new Date(Date.now() - d * day).toISOString();
  const users = [
    { id: 'u1', name: 'Maria Lourdes Cabahug', email: 'mcabahug@example.com', role: 'admin', avatar: '' },
    { id: 'u2', name: 'Arioan Mendez', email: 'amendez@example.com', role: 'curator', avatar: '' },
    { id: 'u3', name: 'Alias Gagamboy', email: 'agagamboy@example.com', role: 'curator', avatar: '' },
    { id: 'u4', name: 'Barney Gonzaga', email: 'bgonzaga@example.com', role: 'user', avatar: '' },
    { id: 'u5', name: 'rexxime', email: 'rexxime@gmail.com', role: 'user', avatar: '' },
    { id: 'u6', name: 'anonymous Secret', email: 'anonymouslysecret@gmail.com', role: 'user', avatar: '' },
    { id: 'u7', name: 'Head Shoulders Knees Santos', email: 'hsk.santos@example.com', role: 'user', avatar: '' },
    { id: 'u8', name: 'Cebu Institute of Technology - University', email: 'citu@example.com', role: 'institution', avatar: '' }
  ];
  const app = (id, userId, docs, status, sub, rev) => ({ id, userId, docs, status, affiliation: 'University of San Carlos - Biology Dept', submittedAt: ago(sub), reviewedAt: rev == null ? null : ago(rev) });
  const apps = [
    app('a1', 'u4', ['affiliation_letter.pdf', 'government_id.jpg'], ST.pending, 1, null),
    app('a2', 'u3', ['course_certificate.pdf', 'government_id.png'], ST.approved, 9, 7),
    app('a3', 'u7', ['org_letter.pdf'], ST.rejected, 6, 5),
    app('a4', 'u2', ['affiliation_letter.pdf', 'government_id.png'], ST.approved, 14, 12)
  ];
  const rec = (id, sci, family, genus, local, zone, status, publisher, d) => ({ id, sci, family, genus, local, zone, status, publisher, updatedAt: ago(d) });
  const records = [
    rec('p1', 'Pterocarpus indicus', 'Fabaceae', 'Pterocarpus', 'Narra', 'lowland forest', ST.published, 'u2', 3),
    rec('p2', 'Jasminum sambac', 'Oleaceae', 'Jasminum', 'Sampaguita', 'urban garden', ST.published, 'u3', 4),
    rec('p3', 'Lagerstroemia speciosa', 'Lythraceae', 'Lagerstroemia', 'Banaba', 'lowland forest', ST.published, 'u8', 5),
    rec('p4', 'Vitex negundo', 'Lamiaceae', 'Vitex', 'Lagundi', 'upland', ST.draft, 'u2', 1),
    rec('p5', 'Senna alata', 'Fabaceae', 'Senna', 'Akapulko', 'creek bank', ST.pending, 'u3', 2),
    rec('p6', 'Moringa oleifera', 'Moringaceae', 'Moringa', 'Malunggay', 'urban garden', ST.published, 'u8', 6)
  ];
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const viewers = ['u4', 'u5', 'u6', 'u7'], pool = ['u2', 'u2', 'u2', 'u3'];
  const views = Array.from({ length: 60 }, (_, i) => ({
    curator: pool[Math.floor(rnd() * pool.length)], viewer: viewers[Math.floor(rnd() * viewers.length)], at: new Date(Date.now() - i * 0.4 * day).toISOString()
  }));
  const logs = [
    { user: 'u5', action: 'login', at: ago(0.2) }, { user: 'u5', action: 'bookmark', at: ago(0.15) }, { user: 'u5', action: 'logout', at: ago(0.1) },
    { user: 'u2', action: 'login', at: ago(1.2) }
  ];

  const wait = v => new Promise(r => setTimeout(() => r(v), 120));
  const fail = msg => wait().then(() => { throw new Error(msg); });
  const clone = a => a.map(x => ({ ...x }));
  const find = (list, id) => list.find(x => same(x.id, id));

  return {
    demo: true,
    me: () => wait({ ...users[0] }),
    signOut: () => wait(),
    stats: () => wait({
      pending: apps.filter(a => a.status === ST.pending).length,
      plants: records.length,
      registered: users.filter(u => u.role !== 'admin').length,
      curators: users.filter(u => u.role === 'curator').length
    }),
    users: () => wait(clone(users)),
    apps: () => wait(apps.map(a => ({ ...a, docs: [...a.docs] }))),
    records: () => wait(clone(records)),
    activity: () => wait(buildEvents({ users, apps, plants: records, views, logs })),
    views: (from, to) => wait(views.filter(v => (!from || v.at.slice(0, 10) >= from) && (!to || v.at.slice(0, 10) <= to))),
    viewCount: id => wait(views.filter(v => same(v.curator, id)).length),
    decideApplication(a, status) {
      const target = find(apps, a.id); if (!target) return fail('Application not found.');
      target.status = status; target.reviewedAt = new Date().toISOString();
      const u = find(users, a.userId);
      if (status === ST.approved && u && u.role !== 'admin' && u.role !== 'institution') u.role = 'curator';
      return wait();
    },
    setRole(id, role) { const u = find(users, id); if (!u) return fail('User not found.'); u.role = role; return wait(); },
    deleteUser(id) { const i = users.findIndex(u => same(u.id, id)); if (i < 0) return fail('User not found.'); users.splice(i, 1); return wait(); },
    setRecordStatus(id, status) { const r = find(records, id); if (!r) return fail('Plant not found.'); r.status = status; r.updatedAt = new Date().toISOString(); return wait(); },
    deleteRecord(id) { const i = records.findIndex(r => same(r.id, id)); if (i < 0) return fail('Plant not found.'); records.splice(i, 1); return wait(); },
    docUrl: () => Promise.reject(new Error('Documents can be opened once Supabase is connected.'))
  };
}

export const db = CONNECTED ? makeSupabaseDb() : makeDemoDb();