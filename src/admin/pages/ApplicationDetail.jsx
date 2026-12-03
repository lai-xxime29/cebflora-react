import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { db } from '../adminDb';
import { CONFIG, ST, fmtDate, same } from '../adminConfig';
import { Badge, Empty, NotFound, PageState, useAdminUI, useLoad } from '../ui';

export default function ApplicationDetail() {
  const { id } = useParams();
  const st = useLoad(async () => {
    const [users, apps] = await Promise.all([db.users(), db.apps()]);
    return { users, apps };
  }, [id]);
  return <PageState st={st}>{({ users, apps }) => <Detail id={id} users={users} apps={apps} reload={st.reload} />}</PageState>;
}

function Detail({ id, users, apps, reload }) {
  const { toast, confirm, refreshStats } = useAdminUI();
  const [busy, setBusy] = useState(false);
  const app = apps.find(a => same(a.id, id));
  if (!app) return <NotFound what="application" to={`${CONFIG.BASE}/applications`} label="Back to applications" />;

  const user = users.find(u => same(u.id, app.userId));
  const name = user ? user.name : 'Unknown user';
  const pending = app.status === ST.pending;

  async function openDoc(path) {
    const w = window.open('', '_blank'); // opened first so the browser does not block it
    try {
      const url = await db.docUrl(path);
      if (w) { w.opener = null; w.location.href = url; }
      else toast('Your browser blocked the pop-up. Allow pop-ups to open documents.');
    } catch (e) {
      if (w) w.close();
      toast(e.message || 'We couldn’t open that document.');
    }
  }

  async function decide(status) {
    const approve = status === ST.approved;
    const yes = await confirm({
      title: approve ? `Approve ${name}?` : `Reject ${name}?`,
      body: approve ? `${name} will become a Platform Curator and can create, update and delete plant records.` : `${name} will stay a student and can apply again later.`,
      okLabel: approve ? 'Approve' : 'Reject', danger: !approve
    });
    if (!yes) return;
    setBusy(true);
    try {
      await db.decideApplication(app, status);
      toast(approve ? `${name} is now a curator.` : `${name}’s application was rejected.`);
      refreshStats(); reload();
    } catch (e) { toast(e.message || 'Something went wrong. Please try again.'); }
    finally { setBusy(false); }
  }

  return (
    <>
      <Link className="adm-back" to={`${CONFIG.BASE}/applications`}>Back to applications</Link>
      <div className="adm-card">
        <h2>Applicant</h2>
        <dl className="adm-kv">
          <dt>Name</dt><dd>{user ? <Link className="adm-link" to={`${CONFIG.BASE}/users/${user.id}`}>{name}</Link> : name}</dd>
          <dt>Email</dt><dd>{user && user.email ? user.email : '-'}</dd>
          <dt>Affiliation</dt><dd>{app.affiliation || '-'}</dd>
          <dt>Submitted</dt><dd>{fmtDate(app.submittedAt)}</dd>
          <dt>Status</dt><dd><Badge s={app.status} /></dd>
        </dl>
      </div>
      <div className="adm-card">
        <h2>Proof documents</h2>
        {app.docs.length === 0 ? <Empty>No documents were uploaded.</Empty> : (
          <ul className="adm-docs">
            {app.docs.map(p => (
              <li key={p}>
                <span>{String(p).split('/').pop()}</span>
                <button type="button" className="adm-btn" onClick={() => openDoc(p)}>Open</button>
              </li>
            ))}
          </ul>
        )}
        {pending && (
          <div className="adm-actions">
            <button type="button" className="adm-btn adm-btn-gold" disabled={busy} onClick={() => decide(ST.approved)}>Approve</button>
            <button type="button" className="adm-btn adm-btn-danger" disabled={busy} onClick={() => decide(ST.rejected)}>Reject</button>
          </div>
        )}
      </div>
    </>
  );
}
