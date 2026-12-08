import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { db } from '../adminDb';
import { CONFIG, ROLE_TABS, ST, fmtDate, same } from '../adminConfig';
import { ActivityList, Badge, NotFound, PageState, RoleBadge, useAdminUI, useLoad } from '../ui';

// What an admin sees when opening one person: their profile, role, applications, plants and activity.
export default function AdminUserProfile() {
  const { id } = useParams();
  const st = useLoad(async () => {
    const [users, apps, records, events, views] = await Promise.all([db.users(), db.apps(), db.records(), db.activity(), db.viewCount(id)]);
    return { users, apps, records, events, views };
  }, [id]);
  return <PageState st={st}>{d => <Profile key={id} id={id} {...d} reload={st.reload} />}</PageState>;
}

function Profile({ id, users, apps, records, events, views, reload }) {
  const { toast, confirm, refreshStats } = useAdminUI();
  const user = users.find(u => same(u.id, id));
  const startRole = user && ROLE_TABS.some(t => t.value === user.role) ? user.role : 'user';
  const [role, setRole] = useState(startRole);
  const [busy, setBusy] = useState(false);
  if (!user) return <NotFound what="user" to={`${CONFIG.BASE}/roles`} label="Back to user roles" />;

  const isAdmin = user.role === CONFIG.ADMIN_ROLE;
  const mine = records.filter(r => same(r.publisher, user.id));
  const myApps = apps.filter(a => same(a.userId, user.id));
  const feed = events.filter(e => e.userId != null && same(e.userId, user.id));
  const changed = !isAdmin && role !== startRole;

  async function saveRole() {
    const label = ROLE_TABS.find(t => t.value === role).label;
    const yes = await confirm({ title: `Change ${user.name} to ${label}?`, body: 'Their access to curator tools changes right away.', okLabel: 'Change role' });
    if (!yes) return;
    setBusy(true);
    try { await db.setRole(user.id, role); toast(`${user.name} is now a ${label.toLowerCase()}.`); refreshStats(); reload(); }
    catch (e) { toast(e.message || 'We couldn’t change that role.'); }
    finally { setBusy(false); }
  }

  return (
    <>
      <Link className="adm-back" to={`${CONFIG.BASE}/roles`}>Back to user roles</Link>
      <div className="adm-card">
        <h2>{user.name}</h2>
        <dl className="adm-kv">
          <dt>Email</dt><dd>{user.email || '-'}</dd>
          <dt>Role</dt><dd><RoleBadge r={user.role} /></dd>
          <dt>Plant records</dt>
          <dd>{mine.length}{mine.length > 0 && <> · <Link className="adm-link" to={`${CONFIG.BASE}/records/user/${user.id}`}>View plants</Link></>}</dd>
          {user.role === CONFIG.CURATOR_ROLE && (<><dt>Profile views</dt><dd>{views}</dd></>)}
        </dl>
      </div>

      <div className="adm-card">
        <h2>Role</h2>
        {isAdmin ? <p className="adm-muted">Admin accounts are changed directly in Supabase.</p> : (
          <div className="adm-filters">
            <div>
              <label htmlFor="adm-role">Account type</label><br />
              <select id="adm-role" value={role} onChange={e => setRole(e.target.value)}>
                {ROLE_TABS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            <button type="button" className="adm-btn adm-btn-gold" disabled={!changed || busy} onClick={saveRole}>Save role</button>
          </div>
        )}
      </div>

      {myApps.length > 0 && (
        <div className="adm-card">
          <h2>Curator applications</h2>
          <ul className="adm-docs">
            {myApps.map(a => (
              <li key={a.id}>
                <span>{a.affiliation || 'No affiliation given'} · {fmtDate(a.submittedAt)}</span>
                <span>
                  <Badge s={a.status} />{' '}
                  {a.status === ST.pending && <Link className="adm-link" to={`${CONFIG.BASE}/applications/${a.id}`}>Review</Link>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ActivityList title="Activity" events={feed} />
    </>
  );
}
