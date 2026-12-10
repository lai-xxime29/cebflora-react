import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import { STATUS_LABELS, MIN_DESCRIPTION, typeLabel, formatDate, isImagePath } from '../../lib/reportConstants';
import { CONFIG } from '../adminConfig';
import { Skeleton, useAdminUI } from '../ui';

const STATUS_CLASS = { pending: 'adm-st-pending', resolved: 'adm-st-approved', unresolved: 'adm-st-declined' };

// Lives at /admin/help/:id. Flow: read the report -> decide + write a reason -> confirmation.
export default function HelpSafetyDetail() {
  const { id } = useParams();
  const ui = useAdminUI();
  const listPath = `${CONFIG.BASE}/help`;

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [proofError, setProofError] = useState('');

  const [decision, setDecision] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(null); // { status }
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  // Load the report
  useEffect(() => {
    let live = true;
    setLoading(true);
    setLoadError('');
    setReport(null);
    setDone(null);
    setDecision('');
    setReason('');
    setFormError('');
    (async () => {
      try {
        const { data, error } = await supabase
          .from('reports')
          .select('id, reporter_email, report_type, description, proof_path, status, admin_reason, reviewed_at, created_at')
          .eq('id', id)
          .maybeSingle();
        if (!live) return;
        if (error) setLoadError(`This report couldn’t be loaded: ${error.message}`);
        else if (!data) setLoadError('This report doesn’t exist, or you don’t have permission to see it.');
        else setReport(data);
      } catch (err) {
        if (live) setLoadError(`This report couldn’t be loaded: ${err && err.message ? err.message : 'unknown error'}`);
      }
      if (live) setLoading(false);
    })();
    return () => { live = false; };
  }, [id]);

  // Temporary link for the proof file (bucket is private)
  const proofPath = report ? report.proof_path : null;
  useEffect(() => {
    setProofUrl('');
    setProofError('');
    if (!proofPath) return undefined;
    let live = true;
    (async () => {
      try {
        const { data, error } = await supabase.storage.from('report-proofs').createSignedUrl(proofPath, 3600);
        if (!live) return;
        if (error || !data || !data.signedUrl) setProofError(`The proof file couldn’t be loaded${error ? `: ${error.message}` : '.'}`);
        else setProofUrl(data.signedUrl);
      } catch (err) {
        if (live) setProofError(`The proof file couldn’t be loaded: ${err && err.message ? err.message : 'unknown error'}`);
      }
    })();
    return () => { live = false; };
  }, [proofPath]);

  async function submitDecision(e) {
    e.preventDefault();
    if (saving || !report) return;
    setFormError('');

    if (decision !== 'resolved' && decision !== 'unresolved') {
      setFormError('Choose Resolved or Unresolved before sending your decision.');
      return;
    }
    const trimmed = reason.trim();
    if (trimmed.length < MIN_DESCRIPTION) {
      setFormError(`Write a reason of at least ${MIN_DESCRIPTION} characters. The user will see it (you have ${trimmed.length}).`);
      return;
    }

    setSaving(true);
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData || !userData.user) {
        if (alive.current) setFormError('You appear to be signed out. Log in again, then send your decision.');
        if (alive.current) setSaving(false);
        return;
      }
      const { data, error } = await supabase
        .from('reports')
        .update({
          status: decision,
          admin_reason: trimmed,
          reviewed_by: userData.user.id,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', report.id)
        .eq('status', 'pending')
        .select('id');

      if (!alive.current) return;
      if (error) {
        setFormError(`Your decision couldn’t be saved: ${error.message}`);
      } else if (!data || data.length === 0) {
        setFormError('Nothing was updated. Another admin may have already decided this report, or your account doesn’t have admin permission.');
      } else {
        setDone({ status: decision });
        if (typeof ui.refreshStats === 'function') ui.refreshStats(); // updates the Pending Reports counter + nav badge
      }
    } catch (err) {
      if (alive.current) setFormError(`Something went wrong while saving. Check your connection and try again. (${err && err.message ? err.message : 'unknown error'})`);
    }
    if (alive.current) setSaving(false);
  }

  if (loading) return <Skeleton rows={5} />;

  if (loadError || !report) {
    return (
      <>
        <Link className="adm-back" to={listPath}>Back to reports</Link>
        <div className="adm-error" role="alert">{loadError || 'This report couldn’t be loaded.'}</div>
      </>
    );
  }

  // ----- confirmation -----
  if (done) {
    return (
      <>
        <Link className="adm-back" to={listPath}>Back to reports</Link>
        <div className="adm-card adm-success" role="status">
          <div className="adm-success-icon" aria-hidden="true">✓</div>
          <h2>Report marked {done.status}</h2>
          <p className="adm-muted">
            The user{report.reporter_email ? ` (${report.reporter_email})` : ''} has been notified with your reason.
            This report now appears under {STATUS_LABELS[done.status]}.
          </p>
          <div className="adm-actions" style={{ justifyContent: 'center' }}>
            <Link className="adm-btn adm-btn-gold" to={listPath}>Back to reports</Link>
          </div>
        </div>
      </>
    );
  }

  const isPending = report.status === 'pending';

  return (
    <>
      <Link className="adm-back" to={listPath}>Back to reports</Link>

      <div className="adm-split adm-split-report">
        <div className="adm-card">
          <h2>{typeLabel(report.report_type)}</h2>
          <p className="adm-muted">
            From {report.reporter_email || 'unknown reporter'} · {formatDate(report.created_at)} ·{' '}
            <span className={`adm-st ${STATUS_CLASS[report.status] || ''}`}>{STATUS_LABELS[report.status] || report.status}</span>
          </p>

          <span className="adm-label-h">Description</span>
          <p className="adm-text-block">{report.description}</p>

          <span className="adm-label-h">Proof</span>
          {!report.proof_path && <p className="adm-muted">No proof file was attached.</p>}
          {report.proof_path && proofError && <div className="adm-error" role="alert">{proofError}</div>}
          {report.proof_path && !proofError && !proofUrl && <p className="adm-muted">Loading proof file…</p>}
          {report.proof_path && proofUrl && isImagePath(report.proof_path) && (
            <a href={proofUrl} target="_blank" rel="noopener noreferrer">
              <img className="adm-proof-img" src={proofUrl} alt="Proof attached to this report" />
            </a>
          )}
          {report.proof_path && proofUrl && !isImagePath(report.proof_path) && (
            <a className="adm-btn adm-btn-gold" href={proofUrl} target="_blank" rel="noopener noreferrer">Open proof file</a>
          )}
        </div>

        <div className="adm-card">
          {isPending ? (
            <form onSubmit={submitDecision} noValidate>
              <h2>Your decision</h2>
              <span className="adm-label-h">Mark this report as</span>
              <div className="adm-choice-row" role="radiogroup" aria-label="Decision">
                <label className={`adm-choice${decision === 'resolved' ? ' on-resolved' : ''}`}>
                  <input
                    type="radio"
                    name="decision"
                    value="resolved"
                    checked={decision === 'resolved'}
                    onChange={() => { setDecision('resolved'); setFormError(''); }}
                    disabled={saving}
                  />
                  Resolved
                </label>
                <label className={`adm-choice${decision === 'unresolved' ? ' on-unresolved' : ''}`}>
                  <input
                    type="radio"
                    name="decision"
                    value="unresolved"
                    checked={decision === 'unresolved'}
                    onChange={() => { setDecision('unresolved'); setFormError(''); }}
                    disabled={saving}
                  />
                  Unresolved
                </label>
              </div>

              <label className="adm-label-h" htmlFor="adm-reason">Reason for the user</label>
              <textarea
                id="adm-reason"
                className="adm-textarea"
                rows={5}
                value={reason}
                onChange={(e) => { setReason(e.target.value); setFormError(''); }}
                placeholder="Explain what was done, or why the report couldn’t be resolved. The user will see this in their notification."
                disabled={saving}
              />
              <p className="adm-muted" style={{ margin: '6px 0 0' }}><small>At least {MIN_DESCRIPTION} characters ({reason.trim().length} so far). The user is notified when you send this.</small></p>

              {formError && <div className="adm-error" role="alert">{formError}</div>}

              <div className="adm-actions">
                <button type="submit" className="adm-btn adm-btn-gold" disabled={saving}>
                  {saving ? 'Sending…' : 'Send decision'}
                </button>
                <Link className="adm-btn" to={listPath}>Cancel</Link>
              </div>
            </form>
          ) : (
            <>
              <h2>Decision</h2>
              <span className="adm-label-h">Admin’s reason</span>
              <p className="adm-text-block">{report.admin_reason}</p>
              {report.reviewed_at && <p className="adm-muted">Decided {formatDate(report.reviewed_at)}</p>}
            </>
          )}
        </div>
      </div>
    </>
  );
}
