import { useState } from 'react';
import { db } from '../adminDb';
import { CONFIG, fmtShort, isoDay, same } from '../adminConfig';
import { PageState, useLoad } from '../ui';
import { Link } from 'react-router-dom';

const daysAgo = n => isoDay(new Date(Date.now() - (n - 1) * 86400000));

// Views Report: how many times each curator profile was opened, in a date range.
export default function Report() {
  const [from, setFrom] = useState(daysAgo(30));
  const [to, setTo] = useState(isoDay(new Date()));
  const bad = from && to && from > to;

  const st = useLoad(async () => {
    const [views, users] = await Promise.all([bad ? [] : db.views(from, to), db.users()]);
    return { views, users };
  }, [from, to]);

  const preset = n => { setFrom(daysAgo(n)); setTo(isoDay(new Date())); };

  return (
    <>
      <div className="adm-card">
        <div className="adm-filters">
          <div><label htmlFor="adm-from">From</label><br /><input id="adm-from" type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} /></div>
          <div><label htmlFor="adm-to">To</label><br /><input id="adm-to" type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} /></div>
          <button type="button" className="adm-btn" onClick={() => preset(7)}>Last 7 days</button>
          <button type="button" className="adm-btn" onClick={() => preset(30)}>Last 30 days</button>
          <button type="button" className="adm-btn" onClick={() => preset(90)}>Last 90 days</button>
        </div>
        {bad && <p className="adm-muted">The start date is after the end date.</p>}
      </div>

      <PageState st={st}>
        {({ views, users }) => {
          const curators = users.filter(u => u.role === CONFIG.CURATOR_ROLE);
          const rows = curators.map(c => {
            const mine = views.filter(v => same(v.curator, c.id));
            return { c, total: mine.length, unique: new Set(mine.map(v => String(v.viewer))).size };
          }).sort((a, b) => b.total - a.total || a.c.name.localeCompare(b.c.name));
          const max = Math.max(1, ...rows.map(r => r.total));
          const total = rows.reduce((n, r) => n + r.total, 0);
          return (
            <div className="adm-table-card">
              <table className="adm-table">
                <thead><tr><th style={{ width: 90 }}>No.</th><th>Curator</th><th>Views</th><th>Different viewers</th><th><span className="adm-sr">Share of views</span></th></tr></thead>
                <tbody>
                  {rows.length === 0 && <tr><td colSpan={5} className="adm-table-empty">No curators yet.</td></tr>}
                  {rows.map((r, i) => (
                    <tr key={r.c.id}>
                      <td>{i + 1}.</td>
                      <td><Link className="adm-plain" to={`${CONFIG.BASE}/users/${r.c.id}`}>{r.c.name}</Link></td>
                      <td>{r.total}</td>
                      <td>{r.unique}</td>
                      <td><div className="adm-bar" aria-hidden="true"><i style={{ width: `${(r.total / max) * 100}%` }} /></div></td>
                    </tr>
                  ))}
                </tbody>
                {rows.length > 0 && <tfoot><tr><td /><td>Total, {fmtShort(from)} to {fmtShort(to)}</td><td>{total}</td><td /><td /></tr></tfoot>}
              </table>
            </div>
          );
        }}
      </PageState>
    </>
  );
}
