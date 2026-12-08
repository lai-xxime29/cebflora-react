import { Link } from 'react-router-dom';
import { db } from '../adminDb';
import { CONFIG, ST, fmtShort, same } from '../adminConfig';
import { ActivityList, PageState, RoleBadge, useLoad } from '../ui';

// One row per person or institution who publishes plants (curators and institutions always appear).
function publishers(users, records) {
  const map = new Map();
  const entry = (id, user) => {
    const k = id == null ? 'none' : String(id);
    if (!map.has(k)) map.set(k, { key: k, user, name: user ? user.name : 'Unknown publisher', role: user ? user.role : null, total: 0, pending: 0, last: null });
    return map.get(k);
  };
  users.filter(u => u.role === CONFIG.CURATOR_ROLE || u.role === CONFIG.INSTITUTION_ROLE).forEach(u => entry(u.id, u));
  records.forEach(r => {
    const e = entry(r.publisher, users.find(u => same(u.id, r.publisher)));
    e.total += 1;
    if (r.status === ST.pending) e.pending += 1;
    if (r.updatedAt && (!e.last || new Date(r.updatedAt) > new Date(e.last))) e.last = r.updatedAt;
  });
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// Manage Plant Records: who published what, and a way into each person's plants.
export default function Records() {
  const st = useLoad(async () => {
    const [users, records, events] = await Promise.all([db.users(), db.records(), db.activity()]);
    return { users, records, events };
  });

  return (
    <PageState st={st}>
      {({ users, records, events }) => {
        const rows = publishers(users, records);
        return (
          <>
            <div className="adm-table-card">
              <table className="adm-table">
                <thead>
                  <tr><th style={{ width: 90 }}>No.</th><th>Name</th><th>Role</th><th>Plants</th><th>Awaiting review</th><th>Last updated</th><th><span className="adm-sr">Action</span></th></tr>
                </thead>
                <tbody>
                  {rows.length === 0 && <tr><td colSpan={7} className="adm-table-empty">No plant records yet.</td></tr>}
                  {rows.map((r, i) => (
                    <tr key={r.key}>
                      <td>{i + 1}.</td>
                      <td>{r.user ? <Link className="adm-plain" to={`${CONFIG.BASE}/users/${r.user.id}`}>{r.name}</Link> : r.name}</td>
                      <td>{r.role ? <RoleBadge r={r.role} /> : '-'}</td>
                      <td>{r.total}</td>
                      <td>{r.pending}</td>
                      <td>{fmtShort(r.last)}</td>
                      <td><Link className="adm-pill" to={`${CONFIG.BASE}/records/user/${r.key}`}>View Plants</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ActivityList title="Plant Activities" events={events.filter(e => e.kind === 'plant')} />
          </>
        );
      }}
    </PageState>
  );
}
