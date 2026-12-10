import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../adminDb';
import { CONFIG, fmtShort, isoDay, same } from '../adminConfig';
import { Avatar, PageState, Pager, SearchBox, Seg, SortTh, hit, sortRows, useLoad, usePaged, useSort } from '../ui';

const daysAgo = n => isoDay(new Date(Date.now() - (n - 1) * 86400000));

const PRESETS = [
  { value: 7, label: 'Last 7 days' },
  { value: 30, label: 'Last 30 days' },
  { value: 90, label: 'Last 90 days' }
];

const GET = { name: r => r.c.name || '', total: r => r.total, allTime: r => r.allTime, unique: r => r.unique };

// the role that counts as a curator (falls back to 'curator' if the config has no such setting)
const CURATOR = CONFIG.CURATOR_ROLE || 'curator';

// Views Report: how many times each curator profile was opened, in a date range.
export default function Report() {
  const [from, setFrom] = useState(daysAgo(30));
  const [to, setTo] = useState(isoDay(new Date()));
  const bad = Boolean(from && to && from > to);

  const st = useLoad(async () => {
    const [views, users, records] = await Promise.all([bad ? [] : db.views(from, to), db.users(), db.records()]);
    return { views, users, records };
  }, [from, to]);

  const today = isoDay(new Date());
  const activePreset = PRESETS.find(p => from === daysAgo(p.value) && to === today);
  const preset = n => { setFrom(daysAgo(n)); setTo(isoDay(new Date())); };

  return (
    <>
      <div className="adm-panel" style={{ marginBottom: 16 }}>
        <div className="adm-tools">
          <label className="adm-filter"><span>From</span><input id="adm-from" type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} /></label>
          <label className="adm-filter"><span>To</span><input id="adm-to" type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} /></label>
          <Seg label="Quick ranges" value={activePreset ? activePreset.value : null} onChange={preset} options={PRESETS} />
        </div>
        {bad && <p className="adm-note-bad" role="alert">The start date is after the end date.</p>}
      </div>

      <PageState st={st}>
        {({ views, users, records }) => <ReportTable views={views} users={users} records={records} from={from} to={to} />}
      </PageState>
    </>
  );
}

function ReportTable({ views, users, records, from, to }) {
  const [q, setQ] = useState('');
  const [sort, onSort] = useSort('allTime', 'desc');

  // Same numbers as the Community page: views on a curator's published records + visits to their profile.
  const recordViews = useMemo(() => {
    const map = {};
    (records || []).forEach(r => {
      if (r.publisher && String(r.status).toLowerCase() === 'published') {
        map[String(r.publisher)] = (map[String(r.publisher)] || 0) + (Number(r.views) || 0);
      }
    });
    return map;
  }, [records]);

  const rows = useMemo(() => users.filter(u => u.role === CURATOR).map(c => {
    const mine = views.filter(v => same(v.curator, c.id));
    return {
      c,
      total: mine.length,
      unique: new Set(mine.map(v => String(v.viewer))).size,
      allTime: (Number(c.profileViews) || 0) + (recordViews[String(c.id)] || 0)
    };
  }), [users, views, recordViews]);

  const total = rows.reduce((n, r) => n + r.total, 0);
  const allTimeTotal = rows.reduce((n, r) => n + r.allTime, 0);
  const max = Math.max(1, ...rows.map(r => r.total));
  const top = rows.reduce((best, r) => (r.allTime > (best ? best.allTime : 0) ? r : best), null);

  const visible = useMemo(() => {
    const list = rows.filter(r => hit(q, r.c.name, r.c.email));
    // the default order is most viewed first, then by name
    const base = [...list].sort((a, b) => b.allTime - a.allTime || b.total - a.total || String(a.c.name).localeCompare(String(b.c.name)));
    return sortRows(base, sort, GET);
  }, [rows, q, sort]);
  const pg = usePaged(visible, 10, `${q}|${sort.key}|${sort.dir}|${from}|${to}`);
  const shownTotal = visible.reduce((n, r) => n + r.total, 0);
  const shownAllTime = visible.reduce((n, r) => n + r.allTime, 0);

  return (
    <>
      <div className="adm-kpis">
        <div className="adm-kpi"><span>All-time views</span><b>{allTimeTotal}</b></div>
        <div className="adm-kpi"><span>Views in date range</span><b>{total}</b></div>
        <div className="adm-kpi"><span>Curators viewed</span><b>{rows.filter(r => r.allTime > 0).length} of {rows.length}</b></div>
        <div className="adm-kpi"><span>Most viewed</span><b>{top ? top.c.name : '-'}</b></div>
      </div>

      <div className="adm-panel">
        <div className="adm-tools">
          <SearchBox value={q} onChange={setQ} placeholder="Search curator" />
          <span className="adm-tools-end">{visible.length} of {rows.length} curators</span>
        </div>
        <div className="adm-table-card">
          <table className="adm-table">
            <thead>
              <tr>
                <SortTh k="name" sort={sort} onSort={onSort}>Curator</SortTh>
                <SortTh k="allTime" sort={sort} onSort={onSort} className="adm-num">All-time views</SortTh>
                <SortTh k="total" sort={sort} onSort={onSort} className="adm-num">Views in range</SortTh>
                <SortTh k="unique" sort={sort} onSort={onSort} className="adm-num">Different viewers</SortTh>
                <th scope="col"><span className="adm-sr">Share of views</span></th>
              </tr>
            </thead>
            <tbody>
              {pg.slice.length === 0 && (
                <tr>
                  <td colSpan={5} className="adm-table-empty">
                    {q.trim() ? `No curators match “${q.trim()}”.` : 'No curators yet.'}
                    {q.trim() && <div><button type="button" className="adm-btn" onClick={() => setQ('')}>Clear search</button></div>}
                  </td>
                </tr>
              )}
              {pg.slice.map(r => (
                <tr key={r.c.id}>
                  <td>
                    <Link className="adm-person" to={`${CONFIG.BASE}/users/${r.c.id}`}>
                      <Avatar name={r.c.name} src={r.c.avatar} />
                      <span><b>{r.c.name}</b>{r.c.email && <small>{r.c.email}</small>}</span>
                    </Link>
                  </td>
                  <td className="adm-num">{r.allTime}</td>
                  <td className="adm-num">{r.total}</td>
                  <td className="adm-num">{r.unique}</td>
                  <td style={{ minWidth: 160 }}><div className="adm-bar" aria-hidden="true"><i style={{ width: `${(r.total / max) * 100}%` }} /></div></td>
                </tr>
              ))}
            </tbody>
            {visible.length > 0 && (
              <tfoot>
                <tr><td>Total, {fmtShort(from)} to {fmtShort(to)}</td><td className="adm-num">{shownAllTime}</td><td className="adm-num">{shownTotal}</td><td /><td /></tr>
              </tfoot>
            )}
          </table>
        </div>
        <Pager p={pg} />
      </div>
    </>
  );
}