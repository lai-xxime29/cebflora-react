import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../adminDb';
import { CONFIG, ST, STATUS_LABEL, fmtShort, same } from '../adminConfig';
import { ActivityList, Avatar, Badge, PageState, Pager, SearchBox, Seg, SortTh, hit, sortRows, ts, useLoad, usePaged, useSort } from '../ui';

const pendingFirst = (a, b) => {
  const pa = a.status === ST.pending ? 0 : 1, pb = b.status === ST.pending ? 0 : 1;
  return pa - pb || new Date(b.submittedAt || 0) - new Date(a.submittedAt || 0);
};

const GET = {
  name: r => r.name,
  affiliation: r => r.app.affiliation || null,
  date: r => ts(r.app.submittedAt),
  status: r => r.app.status
};

// Manage User Approval: every curator application, with pending ones first.
export default function Applications() {
  const st = useLoad(async () => {
    const [users, apps, events] = await Promise.all([db.users(), db.apps(), db.activity()]);
    return { users, apps, events };
  });

  return (
    <PageState st={st}>
      {({ users, apps, events }) => <ApplicationsView users={users} apps={apps} events={events} />}
    </PageState>
  );
}

function ApplicationsView({ users, apps, events }) {
  const [q, setQ] = useState('');
  // open on the pending tab when something is waiting; otherwise show everything
  const [status, setStatus] = useState(() => (apps.some(a => a.status === ST.pending) ? ST.pending : 'all'));
  const [sort, onSort] = useSort(null);

  const rows = useMemo(() => [...apps].sort(pendingFirst).map(app => {
    const user = users.find(u => same(u.id, app.userId));
    return { app, user, name: user ? user.name : 'Unknown user', email: user && user.email ? user.email : '' };
  }), [apps, users]);

  const tabs = [
    { value: 'all', label: 'All', count: apps.length },
    ...[ST.pending, ST.approved, ST.rejected].filter(Boolean).map(s => ({
      value: s, label: STATUS_LABEL[s] || s, count: apps.filter(a => a.status === s).length
    }))
  ];

  const visible = useMemo(() => sortRows(
    rows.filter(r => (status === 'all' || r.app.status === status) && hit(q, r.name, r.email, r.app.affiliation)),
    sort, GET
  ), [rows, status, q, sort]);

  const pg = usePaged(visible, 10, `${status}|${q}|${sort.key}|${sort.dir}`);
  const filtered = q.trim() !== '' || status !== 'all';

  return (
    <>
      <div className="adm-panel">
        <div className="adm-tools">
          <SearchBox value={q} onChange={setQ} placeholder="Search name, email or affiliation" />
          <Seg label="Application status" value={status} onChange={setStatus} options={tabs} />
        </div>
        <div className="adm-table-card">
          <table className="adm-table">
            <thead>
              <tr>
                <SortTh k="name" sort={sort} onSort={onSort}>Applicant</SortTh>
                <SortTh k="affiliation" sort={sort} onSort={onSort}>Affiliation</SortTh>
                <SortTh k="date" sort={sort} onSort={onSort}>Date of request</SortTh>
                <SortTh k="status" sort={sort} onSort={onSort}>Status</SortTh>
                <th scope="col" className="adm-act"><span className="adm-sr">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {pg.slice.length === 0 && (
                <tr>
                  <td colSpan={5} className="adm-table-empty">
                    {filtered ? 'No applications match your search or filter.' : 'No curator applications yet.'}
                    {filtered && <div><button type="button" className="adm-btn" onClick={() => { setQ(''); setStatus('all'); }}>Clear filters</button></div>}
                  </td>
                </tr>
              )}
              {pg.slice.map(r => (
                <tr key={r.app.id}>
                  <td>
                    <Link className="adm-person" to={`${CONFIG.BASE}/applications/${r.app.id}`}>
                      <Avatar name={r.name} src={r.user && r.user.avatar} />
                      <span><b>{r.name}</b>{r.email && <small>{r.email}</small>}</span>
                    </Link>
                  </td>
                  <td>{r.app.affiliation || '-'}</td>
                  <td>{fmtShort(r.app.submittedAt)}</td>
                  <td><Badge s={r.app.status} /></td>
                  <td className="adm-act">
                    <Link className="adm-pill" to={`${CONFIG.BASE}/applications/${r.app.id}`}>
                      {r.app.status === ST.pending ? 'Review' : 'View'}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager p={pg} />
      </div>
      <ActivityList title="User Activities" events={events.filter(e => e.kind === 'application')} />
    </>
  );
}
