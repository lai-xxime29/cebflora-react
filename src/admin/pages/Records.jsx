import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../adminDb';
import { CONFIG, PLANT_STATUS_LABEL, ST, fmtShort, plantName, same } from '../adminConfig';
import { ActivityList, Avatar, FilterSelect, PageState, Pager, PlantBadge, RoleBadge, SearchBox, SortTh, hit, sortRows, ts, useLoad, usePaged, useSort } from '../ui';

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

const GET = {
  name: r => r.name,
  role: r => r.role || null,
  total: r => r.total,
  pending: r => r.pending,
  last: r => ts(r.last)
};

const PLANT_GET = {
  plant: r => plantName(r.rec),
  family: r => r.rec.family || null,
  zone: r => r.rec.zone || null,
  publisher: r => r.publisherName,
  status: r => r.rec.status || null,
  updated: r => ts(r.rec.updatedAt)
};

const ROLE_OPTIONS = [
  { value: 'all', label: 'All roles' },
  { value: CONFIG.CURATOR_ROLE, label: 'Curators' },
  { value: CONFIG.INSTITUTION_ROLE, label: 'Institutions' }
];

// Manage Plant Records: who published what, every plant in the system, and recent activity.
export default function Records() {
  const st = useLoad(async () => {
    const [users, records, events] = await Promise.all([db.users(), db.records(), db.activity()]);
    return { users, records, events };
  });

  return (
    <PageState st={st}>
      {({ users, records, events }) => <RecordsView users={users} records={records} events={events} />}
    </PageState>
  );
}

function RecordsView({ users, records, events }) {
  const all = useMemo(() => publishers(users, records), [users, records]);
  const [q, setQ] = useState('');
  const [role, setRole] = useState('all');
  const [review, setReview] = useState(false);
  const [sort, onSort] = useSort('name');

  const visible = useMemo(() => sortRows(
    all.filter(r => (role === 'all' || r.role === role) && (!review || r.pending > 0) && hit(q, r.name, r.user && r.user.email)),
    sort, GET
  ), [all, role, review, q, sort]);

  const pg = usePaged(visible, 10, `${role}|${review}|${q}|${sort.key}|${sort.dir}`);
  const filtered = q.trim() !== '' || role !== 'all' || review;
  const waiting = all.reduce((n, r) => n + r.pending, 0);

  return (
    <>
      <div className="adm-panel">
        <div className="adm-tools">
          <SearchBox value={q} onChange={setQ} placeholder="Search curator or institution" />
          <FilterSelect label="Role" value={role} onChange={setRole} options={ROLE_OPTIONS} />
          <button type="button" className="adm-chip" aria-pressed={review} onClick={() => setReview(v => !v)}>
            Awaiting review ({waiting})
          </button>
          <span className="adm-tools-end">{visible.length} of {all.length} publishers</span>
        </div>
        <div className="adm-table-card">
          <table className="adm-table">
            <thead>
              <tr>
                <SortTh k="name" sort={sort} onSort={onSort}>Name</SortTh>
                <SortTh k="role" sort={sort} onSort={onSort}>Role</SortTh>
                <SortTh k="total" sort={sort} onSort={onSort} className="adm-num">Plants</SortTh>
                <SortTh k="pending" sort={sort} onSort={onSort} className="adm-num">Awaiting review</SortTh>
                <SortTh k="last" sort={sort} onSort={onSort}>Last updated</SortTh>
                <th scope="col" className="adm-act"><span className="adm-sr">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {pg.slice.length === 0 && (
                <tr>
                  <td colSpan={6} className="adm-table-empty">
                    {filtered ? 'No publishers match your search or filters.' : 'No plant records yet.'}
                    {filtered && <div><button type="button" className="adm-btn" onClick={() => { setQ(''); setRole('all'); setReview(false); }}>Clear filters</button></div>}
                  </td>
                </tr>
              )}
              {pg.slice.map(r => (
                <tr key={r.key}>
                  <td>
                    {r.user ? (
                      <Link className="adm-person" to={`${CONFIG.BASE}/users/${r.user.id}`}>
                        <Avatar name={r.name} src={r.user.avatar} />
                        <span><b>{r.name}</b>{r.user.email && <small>{r.user.email}</small>}</span>
                      </Link>
                    ) : (
                      <span className="adm-person"><Avatar name={r.name} /><span><b>{r.name}</b></span></span>
                    )}
                  </td>
                  <td>{r.role ? <RoleBadge r={r.role} /> : '-'}</td>
                  <td className="adm-num">{r.total}</td>
                  <td className="adm-num">{r.pending > 0 ? <span className="adm-badge adm-b-pending">{r.pending}</span> : <span className="adm-zero">0</span>}</td>
                  <td>{fmtShort(r.last)}</td>
                  <td className="adm-act"><Link className="adm-pill" to={`${CONFIG.BASE}/records/user/${r.key}`}>View plants</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager p={pg} />
      </div>

      <AllPlants users={users} records={records} />

      <ActivityList title="Plant Activities" events={events.filter(e => e.kind === 'plant')} />
    </>
  );
}

// Every plant record in the system, no matter who uploaded it.
function AllPlants({ users, records }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [sort, onSort] = useSort('plant');

  const rows = useMemo(() => records.map(rec => {
    const user = users.find(u => same(u.id, rec.publisher));
    return {
      rec, user,
      publisherName: user ? user.name : 'Unknown publisher',
      publisherKey: rec.publisher == null ? 'none' : String(rec.publisher)
    };
  }), [records, users]);

  const statusOptions = useMemo(() => {
    const present = new Set(records.map(r => r.status).filter(Boolean));
    const order = [ST.draft, ST.pending, ST.published].filter(s => present.has(s));
    const rest = [...present].filter(s => !order.includes(s));
    return [
      { value: 'all', label: 'All statuses' },
      ...[...order, ...rest].map(s => ({ value: s, label: PLANT_STATUS_LABEL[s] || s }))
    ];
  }, [records]);

  const visible = useMemo(() => sortRows(
    rows.filter(r => (status === 'all' || r.rec.status === status) && hit(q, r.rec.local, r.rec.sci, r.rec.family, r.rec.genus, r.rec.zone, r.publisherName)),
    sort, PLANT_GET
  ), [rows, status, q, sort]);

  const pg = usePaged(visible, 10, `${status}|${q}|${sort.key}|${sort.dir}`);
  const filtered = q.trim() !== '' || status !== 'all';

  return (
    <section className="adm-activity-sec" aria-label="All plant records">
      <h2 className="adm-h2">All plant records</h2>
      <div className="adm-panel">
        <div className="adm-tools">
          <SearchBox value={q} onChange={setQ} placeholder="Search plant, family, zone or publisher" />
          <FilterSelect label="Status" value={status} onChange={setStatus} options={statusOptions} />
          <span className="adm-tools-end">{visible.length} of {rows.length} plants</span>
        </div>
        <div className="adm-table-card">
          <table className="adm-table">
            <thead>
              <tr>
                <SortTh k="plant" sort={sort} onSort={onSort}>Plant</SortTh>
                <SortTh k="family" sort={sort} onSort={onSort}>Family</SortTh>
                <SortTh k="zone" sort={sort} onSort={onSort}>Ecological zone</SortTh>
                <SortTh k="publisher" sort={sort} onSort={onSort}>Publisher</SortTh>
                <SortTh k="status" sort={sort} onSort={onSort}>Status</SortTh>
                <SortTh k="updated" sort={sort} onSort={onSort}>Last updated</SortTh>
                <th scope="col" className="adm-act"><span className="adm-sr">Action</span></th>
              </tr>
            </thead>
            <tbody>
              {pg.slice.length === 0 && (
                <tr>
                  <td colSpan={7} className="adm-table-empty">
                    {filtered ? 'No plants match your search or filter.' : 'No plant records yet.'}
                    {filtered && <div><button type="button" className="adm-btn" onClick={() => { setQ(''); setStatus('all'); }}>Clear filters</button></div>}
                  </td>
                </tr>
              )}
              {pg.slice.map(r => (
                <tr key={r.rec.id}>
                  <td>
                    <b>{plantName(r.rec)}</b>
                    {r.rec.sci && r.rec.sci !== plantName(r.rec) && <div className="adm-sci">{r.rec.sci}</div>}
                  </td>
                  <td>{r.rec.family || '-'}</td>
                  <td>{r.rec.zone || '-'}</td>
                  <td>
                    {r.user
                      ? <Link className="adm-plain" to={`${CONFIG.BASE}/users/${r.user.id}`}>{r.publisherName}</Link>
                      : r.publisherName}
                  </td>
                  <td>{r.rec.status ? <PlantBadge s={r.rec.status} /> : '-'}</td>
                  <td>{fmtShort(r.rec.updatedAt)}</td>
                  <td className="adm-act"><Link className="adm-pill" to={`${CONFIG.BASE}/records/user/${r.publisherKey}`}>Manage</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager p={pg} />
      </div>
    </section>
  );
}