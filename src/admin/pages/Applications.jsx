import { Link } from 'react-router-dom';
import { db } from '../adminDb';
import { CONFIG, ST, fmtShort, same } from '../adminConfig';
import { ActivityList, PageState, StatusText, useLoad } from '../ui';

const pendingFirst = (a, b) => {
  const pa = a.status === ST.pending ? 0 : 1, pb = b.status === ST.pending ? 0 : 1;
  return pa - pb || new Date(b.submittedAt || 0) - new Date(a.submittedAt || 0);
};

// Manage User Approval: every curator application, with pending ones first.
export default function Applications() {
  const st = useLoad(async () => {
    const [users, apps, events] = await Promise.all([db.users(), db.apps(), db.activity()]);
    return { users, apps, events };
  });

  return (
    <PageState st={st}>
      {({ users, apps, events }) => {
        const nameOf = id => (users.find(u => same(u.id, id)) || {}).name || 'Unknown user';
        const rows = [...apps].sort(pendingFirst);
        return (
          <>
            <div className="adm-table-card">
              <table className="adm-table">
                <thead>
                  <tr><th style={{ width: 90 }}>No.</th><th>Name</th><th>Date of Request</th><th><span className="adm-sr">Action</span></th></tr>
                </thead>
                <tbody>
                  {rows.length === 0 && <tr><td colSpan={4} className="adm-table-empty">No curator applications yet.</td></tr>}
                  {rows.map((a, i) => (
                    <tr key={a.id}>
                      <td>{i + 1}.</td>
                      <td><Link className="adm-plain" to={`${CONFIG.BASE}/applications/${a.id}`}>{nameOf(a.userId)}</Link></td>
                      <td>{fmtShort(a.submittedAt)}</td>
                      <td>
                        {a.status === ST.pending
                          ? <Link className="adm-pill" to={`${CONFIG.BASE}/applications/${a.id}`}>View Application</Link>
                          : <StatusText s={a.status} />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ActivityList title="User Activities" events={events.filter(e => e.kind === 'application')} />
          </>
        );
      }}
    </PageState>
  );
}
