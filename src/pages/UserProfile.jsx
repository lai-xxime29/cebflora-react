import { useState } from 'react';
import { Link } from 'react-router-dom';
import '../admin/admin.css';
import { CONFIG, ROLE_TABS, ST, roleLabel, same } from '../admin/adminConfig';
import { db } from '../admin/adminDb';
import { AdminUIProvider, Badge, Empty, NotFound, PageState, RoleBadge, useAdminUI, useLoad } from '../admin/ui';

export default function UserProfile() {
  return (
    <div className="admin-root">
      <AdminUIProvider>
        <UserProfileContent />
      </AdminUIProvider>
    </div>
  );
}

function UserProfileContent() {
  const st = useLoad(async () => {
    const [me, users, apps, recs] = await Promise.all([db.me(), db.users(), db.apps(), db.records()]);
    const u = me ? users.find(x => same(x.id, me.id)) || me : null;
    const vc = u && u.role === 'curator' ? await db.viewCount(u.id) : 0;
    return { u, users, apps, recs, vc };
  }, []);

  return (
    <PageState st={st}>
      {({ u, users, apps, recs, vc }) =>
        u ? <Profile key={u.id + u.role} {...{ u, users, apps, recs, vc }} reload={st.reload} />
          : <NotFound what="user" to="/dashboard" label="Back to dashboard" />
      }
    </PageState>
  );
}

function Profile({ u, users, apps, recs, vc, reload }) {
  const { confirm, toast } = useAdminUI();
  const [role, setRole] = useState(u.role);
  const isAdmin = u.role === CONFIG.ADMIN_ROLE;
  const app = apps.filter(x => same(x.userId, u.id)).pop();
  const mine = recs.filter(r => same(r.publisher, u.id));

  async function change() {
    if (role === u.role) return toast('That is already this user’s role.');
    if (role === 'curator' && !apps.some(a => same(a.userId, u.id) && a.status === ST.approved))
      return toast('Approve this user’s curator application first.');
    if (role === 'institution' && users.filter(x => x.role === 'institution' && !same(x.id, u.id)).length >= CONFIG.MAX_INSTITUTIONS)
      return toast('CebFlora already has its institution account (USC).');
    if (!await confirm({ title: 'Change role?', body: `${u.name} will become ${roleLabel(role)}.`, okLabel: 'Update role' })) return;
    try {
      await db.setRole(u.id, role);
      toast(`Role updated to ${roleLabel(role)}`);
      reload();
    } catch (e) {
      toast(e.message || 'Could not update the role.');
    }
  }

  return (
    <>
      <Link className="back" to="/dashboard">Back to dashboard</Link>
      <h1>{u.name}</h1>
      <p className="sub">{u.email}</p>

      <div className="card">
        <h2>Account</h2>
        <dl className="kv">
          <dt>Role</dt>
          <dd><RoleBadge r={u.role} /></dd>
          <dt>Curator application</dt>
          <dd>
            {app ? (
              <>
                <Badge s={app.status} />{' '}
                {isAdmin && (
                  <Link className="link" to={`${CONFIG.BASE}/applications/${encodeURIComponent(app.id)}`}>
                    Open application
                  </Link>
                )}
              </>
            ) : 'None'}
          </dd>
        </dl>

        {isAdmin && (
          <div style={{ marginTop: 16 }}>
            <Link className="abtn abtn-primary" to={CONFIG.BASE}>
              Go to Admin Dashboard
            </Link>
          </div>
        )}
      </div>

      {(u.role === 'curator' || u.role === 'institution') && (
        <div className="card">
          <h2>
            {u.role === 'institution' ? 'Plant records' : 'Contributions'} ({mine.length})
            {u.role === 'curator' && <> · {vc} profile view{vc === 1 ? '' : 's'}</>}
          </h2>
          {mine.length ? (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Plant</th>
                    <th>Family</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {mine.map(r => (
                    <tr key={r.id}>
                      <td>
                        <Link className="link" to={`/plants/${encodeURIComponent(r.id)}`}>
                          <em className="sci">{r.sci}</em>
                        </Link>
                      </td>
                      <td>{r.family}</td>
                      <td><Badge s={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>No records yet.</Empty>
          )}
        </div>
      )}
    </>
  );
}
