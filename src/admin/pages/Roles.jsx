import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { db } from '../adminDb';
import { CONFIG, ROLE_TABS, roleLabel } from '../adminConfig';
import { ActivityList, Avatar, NotFound, PageState, Pager, SearchBox, SortTh, hit, sortRows, useAdminUI, useLoad, usePaged, useSort } from '../ui';

const inTab = (u, tab) => (tab === 'user' ? u.role === 'user' || u.role === 'viewer' || !u.role : u.role === tab);

// Column sets per tab, matching the design: Student / Curator show name, status and email; Institution shows the name only.
const COLS = {
  user:        { name: 'Username', status: true, email: true },
  curator:     { name: 'Name', status: true, email: true },
  institution: { name: 'Institution', status: false, email: false }
};

const GET = { name: u => u.name || '', email: u => u.email || null };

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
    <PageState st={st}>
      {({ users, events }) => (
        <>
          <div className="adm-seg" role="group" aria-label="User role">
            {ROLE_TABS.map(t => (
              <button key={t.value} type="button" aria-pressed={t.value === tab.value} onClick={() => nav(`${CONFIG.BASE}/roles/${t.value}`)}>
                {t.label}<span className="adm-count">{users.filter(u => inTab(u, t.value)).length}</span>
              </button>
            ))}
          </div>
          <RoleTable key={tab.value} tab={tab} users={users} events={events} reload={st.reload} />
        </>
      )}
    </PageState>
  );
}

function RoleTable({ tab, users, events, reload }) {
  const { toast, confirm, refreshStats } = useAdminUI();
  const cols = COLS[tab.value];
  const list = useMemo(() => users.filter(u => inTab(u, tab.value)), [users, tab.value]);
  const [q, setQ] = useState('');
  const [sort, onSort] = useSort('name');

  const visible = useMemo(() => sortRows(list.filter(u => hit(q, u.name, u.email)), sort, GET), [list, q, sort]);
  const pg = usePaged(visible, 10, `${q}|${sort.key}|${sort.dir}`);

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

  const span = 2 + (cols.status ? 1 : 0) + (cols.email ? 1 : 0);
  return (
    <>
      <div className="adm-panel">
        <div className="adm-tools">
          <SearchBox value={q} onChange={setQ} placeholder={cols.email ? 'Search name or email' : 'Search by name'} />
          <span className="adm-tools-end">{visible.length} of {list.length} {tab.label.toLowerCase()}</span>
        </div>
        <div className="adm-table-card">
          <table className="adm-table">
            <thead>
              <tr>
                <SortTh k="name" sort={sort} onSort={onSort}>{cols.name}</SortTh>
                {cols.status && <th scope="col">Status</th>}
                {cols.email && <SortTh k="email" sort={sort} onSort={onSort}>Email</SortTh>}
                <th scope="col" className="adm-act"><span className="adm-sr">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {pg.slice.length === 0 && (
                <tr>
                  <td colSpan={span} className="adm-table-empty">
                    {q.trim() ? `No ${tab.label.toLowerCase()} accounts match “${q.trim()}”.` : `No ${tab.label.toLowerCase()} accounts yet.`}
                    {q.trim() && <div><button type="button" className="adm-btn" onClick={() => setQ('')}>Clear search</button></div>}
                  </td>
                </tr>
              )}
              {pg.slice.map(u => (
                <tr key={u.id}>
                  <td>
                    <Link className="adm-person" to={`${CONFIG.BASE}/users/${u.id}`}>
                      <Avatar name={u.name} src={u.avatar} />
                      <span><b>{u.name}</b></span>
                    </Link>
                  </td>
                  {cols.status && <td><span className="adm-st adm-st-role">{roleLabel(u.role)}</span></td>}
                  {cols.email && <td>{u.email || '-'}</td>}
                  <td className="adm-act">
                    <div className="adm-row-actions">
                      <Link className="adm-pill" to={`${CONFIG.BASE}/users/${u.id}`}>View</Link>
                      <button type="button" className="adm-pill adm-pill-danger" onClick={() => remove(u)} aria-label={`Delete ${u.name}`}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager p={pg} />
      </div>
      <ActivityList title={`${tab.label} Activities`} events={feed} />
    </>
  );
}
