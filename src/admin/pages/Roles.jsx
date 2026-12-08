import { Link, useNavigate, useParams } from 'react-router-dom';
import { db } from '../adminDb';
import { CONFIG, ROLE_TABS, roleLabel } from '../adminConfig';
import { ActivityList, NotFound, PageState, useAdminUI, useLoad } from '../ui';

const inTab = (u, tab) => (tab === 'user' ? u.role === 'user' || u.role === 'viewer' || !u.role : u.role === tab);

// Column sets per tab, matching the design: Student / Curator show name, status and email; Institution shows the name only.
const COLS = {
  user:        { name: 'Username', status: true, email: true },
  curator:     { name: 'Name', status: true, email: true },
  institution: { name: 'Institution', status: false, email: false }
};

// Manage User Roles: Student / Curator / Institution tabs, each with its own list and activity feed.
export default function Roles() {
  const { role = 'user' } = useParams();
  const nav = useNavigate();
  const st = useLoad(async () => {
    const [users, events] = await Promise.all([db.users(), db.activity()]);
    return { users, events };
  });
  const tab = ROLE_TABS.find(t => t.value === role);
  if (!tab) return <NotFound what="role" to={`${CONFIG.BASE}/roles`} label="Back to user roles" />;

  return (
    <>
      <div className="adm-seg" role="group" aria-label="User role">
        {ROLE_TABS.map(t => (
          <button key={t.value} type="button" aria-pressed={t.value === tab.value} onClick={() => nav(`${CONFIG.BASE}/roles/${t.value}`)}>{t.label}</button>
        ))}
      </div>
      <PageState st={st}>{({ users, events }) => <RoleTable key={tab.value} tab={tab} users={users} events={events} reload={st.reload} />}</PageState>
    </>
  );
}

function RoleTable({ tab, users, events, reload }) {
  const { toast, confirm, refreshStats } = useAdminUI();
  const cols = COLS[tab.value];
  const list = users.filter(u => inTab(u, tab.value));
  const ids = new Set(list.map(u => String(u.id)));
  const feed = events.filter(e => e.kind !== 'application' && e.userId != null && ids.has(String(e.userId)));

  async function remove(u) {
    const yes = await confirm({
      title: `Delete ${u.name}?`,
      body: `${u.name} will be removed from CebFlora. This cannot be undone.`,
      okLabel: 'Delete', danger: true
    });
    if (!yes) return;
    try { await db.deleteUser(u.id); toast(`${u.name} was deleted.`); refreshStats(); reload(); }
    catch (e) { toast(e.message || 'We couldn’t delete that user.'); }
  }

  const span = 3 + (cols.status ? 1 : 0) + (cols.email ? 1 : 0);
  return (
    <>
      <div className="adm-table-card">
        <table className="adm-table">
          <thead>
            <tr>
              <th style={{ width: 90 }}>No.</th><th>{cols.name}</th>
              {cols.status && <th>Status</th>}
              {cols.email && <th>Gmail</th>}
              <th><span className="adm-sr">Action</span></th>
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={span} className="adm-table-empty">No {tab.label.toLowerCase()} accounts yet.</td></tr>}
            {list.map((u, i) => (
              <tr key={u.id}>
                <td>{i + 1}.</td>
                <td><Link className="adm-plain" to={`${CONFIG.BASE}/users/${u.id}`}>{u.name}</Link></td>
                {cols.status && <td><span className="adm-st adm-st-role">{roleLabel(u.role)}</span></td>}
                {cols.email && <td>{u.email || '-'}</td>}
                <td><button type="button" className="adm-pill adm-pill-danger" onClick={() => remove(u)} aria-label={`Delete ${u.name}`}>Delete</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ActivityList title={`${tab.label} Activities`} events={feed} />
    </>
  );
}
