import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { db } from '../adminDb';
import { CONFIG, ST, cap, fmtShort, plantName, same } from '../adminConfig';
import { NotFound, PageState, PlantBadge, useAdminUI, useLoad } from '../ui';

export default function UserRecords() {
  const { id } = useParams();
  const st = useLoad(async () => {
    const [users, records] = await Promise.all([db.users(), db.records()]);
    return { users, records };
  }, [id]);
  return <PageState st={st}>{({ users, records }) => <Plants id={id} users={users} records={records} reload={st.reload} />}</PageState>;
}

function Plants({ id, users, records, reload }) {
  const { toast, confirm, refreshStats } = useAdminUI();
  const [busyId, setBusyId] = useState(null);
  const user = users.find(u => same(u.id, id));
  const plants = records
    .filter(r => (id === 'none' ? r.publisher == null : same(r.publisher, id)))
    .sort((a, b) => (a.status === ST.pending ? 0 : 1) - (b.status === ST.pending ? 0 : 1) || new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));

  if (!user && plants.length === 0) return <NotFound what="publisher" to={`${CONFIG.BASE}/records`} label="Back to plant records" />;
  const owner = user ? user.name : 'Unknown publisher';

  async function run(p, action, message) {
    setBusyId(p.id);
    try { await action(); toast(message); refreshStats(); reload(); }
    catch (e) { toast(e.message || 'Something went wrong. Please try again.'); }
    finally { setBusyId(null); }
  }

  async function remove(p) {
    const yes = await confirm({ title: 'Delete this record?', body: `“${plantName(p)}” and its photos and links will be removed. This cannot be undone.`, okLabel: 'Delete', danger: true });
    if (yes) run(p, () => db.deleteRecord(p.id), `${plantName(p)} was deleted.`);
  }

  return (
    <>
      <Link className="adm-back" to={`${CONFIG.BASE}/records`}>Back to plant records</Link>
      <h2 className="adm-h2">{owner}’s plants</h2>
      <div className="adm-table-card">
        <table className="adm-table">
          <thead>
            <tr><th>Specimen</th><th>Family</th><th>Zone</th><th>Status</th><th>Last edited</th><th><span className="adm-sr">Actions</span></th></tr>
          </thead>
          <tbody>
            {plants.length === 0 && <tr><td colSpan={6} className="adm-table-empty">{owner} hasn’t added any plants yet.</td></tr>}
            {plants.map(p => (
              <tr key={p.id}>
                <td>
                  <Link className="adm-plain" to={`${CONFIG.PLANT_PATH}/${p.id}`}>{plantName(p)}</Link>
                  {p.local && p.sci && <div className="adm-sci">{p.sci}</div>}
                </td>
                <td>{p.family || '-'}</td>
                <td>{cap(p.zone) || '-'}</td>
                <td><PlantBadge s={p.status} /></td>
                <td>{fmtShort(p.updatedAt)}</td>
                <td>
                  <div className="adm-row-actions">
                    {p.status === ST.pending && <button type="button" className="adm-btn adm-btn-gold" disabled={busyId === p.id} onClick={() => run(p, () => db.setRecordStatus(p.id, ST.published), `${plantName(p)} is now published.`)}>Approve</button>}
                    {p.status === ST.pending && <button type="button" className="adm-btn" disabled={busyId === p.id} onClick={() => run(p, () => db.setRecordStatus(p.id, ST.draft), `${plantName(p)} was sent back to draft.`)}>Send back</button>}
                    {p.status === ST.published && <button type="button" className="adm-btn" disabled={busyId === p.id} onClick={() => run(p, () => db.setRecordStatus(p.id, ST.draft), `${plantName(p)} was unpublished.`)}>Unpublish</button>}
                    <button type="button" className="adm-pill adm-pill-danger" disabled={busyId === p.id} onClick={() => remove(p)}>Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
