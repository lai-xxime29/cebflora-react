import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { db } from '../adminDb';
import { CONFIG, ST, fmtDate, same } from '../adminConfig';
import { Avatar, Badge, Empty, NotFound, PageState, useAdminUI, useLoad } from '../ui';
import '../adminUpdating.css'; // shine-sweep "updating" state (file sits next to adminDb.js)

export default function ApplicationDetail() {
  const { id } = useParams();
  const st = useLoad(async () => {
    const [users, apps] = await Promise.all([db.users(), db.apps()]);
    return { users, apps };
  }, [id]);
  return <PageState st={st}>{({ users, apps }) => <Detail id={id} users={users} apps={apps} reload={st.reload} />}</PageState>;
}

const IS_IMAGE = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;

// Pop-up viewer for a proof document (replaces opening a new browser tab).
function DocViewer({ doc, onClose }) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose; // always call the latest onClose without re-attaching listeners

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  const image = IS_IMAGE.test(doc.name);

  return (
    <div
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, maxWidth: 'none', zIndex: 1000, background: 'rgba(16, 35, 26, 0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={doc.name}
        onClick={e => e.stopPropagation()}
        style={{ background: '#fff', color: 'inherit', borderRadius: 14, width: 'min(960px, 100%)', height: 'min(88vh, 100%)', display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 24px 60px rgba(8, 22, 12, 0.35)' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderBottom: '1px solid rgba(0,0,0,.1)' }}>
          <b style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.name}</b>
          {doc.url && <a className="adm-btn" href={doc.url} target="_blank" rel="noopener noreferrer">Open in new tab</a>}
          <button type="button" className="adm-btn" onClick={onClose} autoFocus>Close</button>
        </div>
        <div style={{ flex: 1, minHeight: 0, background: '#f3f5f1', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'auto' }}>
          {doc.loading && <span className="adm-muted">Loading document…</span>}
          {!doc.loading && doc.url && (image
            ? <img src={doc.url} alt={doc.name} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
            : <iframe title={doc.name} src={doc.url} style={{ width: '100%', height: '100%', border: 0, background: '#fff' }} />)}
        </div>
      </div>
    </div>
  );
}

function Detail({ id, users, apps, reload }) {
  const { toast, confirm, refreshStats } = useAdminUI();
  const [busy, setBusy] = useState(''); // '' or the status being saved (shows the shine-sweep state)
  const [doc, setDoc] = useState(null); // { path, name, url, loading } for the pop-up viewer
  const app = apps.find(a => same(a.id, id));
  if (!app) return <NotFound what="application" to={`${CONFIG.BASE}/applications`} label="Back to applications" />;

  const user = users.find(u => same(u.id, app.userId));
  const name = user ? user.name : 'Unknown user';
  const pending = app.status === ST.pending;

  async function openDoc(path) {
    setDoc({ path, name: String(path).split('/').pop(), url: '', loading: true });
    try {
      const url = await db.docUrl(path);
      // ignore the result if the pop-up was closed or another document was opened meanwhile
      setDoc(d => (d && d.path === path ? { ...d, url, loading: false } : d));
    } catch (e) {
      setDoc(d => (d && d.path === path ? null : d));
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
    setBusy(status);
    try {
      await db.decideApplication(app, status);
      toast(approve ? `${name} is now a curator.` : `${name}’s application was rejected.`);
      refreshStats();
      // keep the shine sweep going until the fresh data is back; the update itself already succeeded
      try { await reload(); } catch (err) { console.error(err); }
    } catch (e) { toast(e.message || 'Something went wrong. Please try again.'); }
    finally { setBusy(''); }
  }

  return (
    <>
      <Link className="adm-back" to={`${CONFIG.BASE}/applications`}>Back to applications</Link>
      <div className="adm-split adm-split-wide">
        <div className={`adm-card${busy ? ' adm-upd-on' : ''}`} aria-busy={Boolean(busy)}>
          <span className="adm-sr" role="status">{busy ? 'Updating application…' : ''}</span>
          <h2>Applicant</h2>
          <div className="adm-person" style={{ marginBottom: 12 }}>
            <Avatar name={name} src={user && user.avatar} size={52} />
            <span><b>{user ? <Link className="adm-link" to={`${CONFIG.BASE}/users/${user.id}`}>{name}</Link> : name}</b>{user && user.email && <small>{user.email}</small>}</span>
          </div>
          <dl className="adm-kv">
            <dt>Affiliation</dt><dd>{app.affiliation || '-'}</dd>
            <dt>Submitted</dt><dd>{fmtDate(app.submittedAt)}</dd>
            <dt>Status</dt><dd><Badge s={app.status} /></dd>
          </dl>
          {busy && <span className="adm-upd-sheen" aria-hidden="true" />}
        </div>
        <div className={`adm-card${busy ? ' adm-upd-on' : ''}`} aria-busy={Boolean(busy)}>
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
            <>
              <p className="adm-muted" style={{ margin: '16px 0 0' }}>Approving makes {name} a Platform Curator. Rejecting keeps them as a student, and they can apply again later.</p>
              <div className="adm-actions">
                <button type="button" className="adm-btn adm-btn-gold" disabled={Boolean(busy)} onClick={() => decide(ST.approved)}>
                  {busy === ST.approved ? 'Approving…' : 'Approve'}
                </button>
                <button type="button" className="adm-btn adm-btn-danger" disabled={Boolean(busy)} onClick={() => decide(ST.rejected)}>
                  {busy === ST.rejected ? 'Rejecting…' : 'Reject'}
                </button>
              </div>
            </>
          )}
          {busy && <span className="adm-upd-sheen" aria-hidden="true" />}
        </div>
      </div>
      {doc && <DocViewer doc={doc} onClose={() => setDoc(null)} />}
    </>
  );
}