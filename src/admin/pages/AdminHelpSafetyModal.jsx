import { useCallback, useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient'; // adjust path to your Supabase client
import { deleteReports } from '../../lib/reportActions';
import ReportDeleteConfirm from '../../components/ReportDeleteConfirm';
import {
  STATUS_LABELS,
  MIN_DESCRIPTION,
  typeLabel,
  formatDate,
  isImagePath,
} from '../../lib/reportConstants';
import '../../styles/helpSafety.css';

const FILTERS = ['pending', 'resolved', 'unresolved'];

export default function AdminHelpSafetyModal({ open, onClose }) {
  const [view, setView] = useState('list'); // 'list' | 'detail' | 'done'
  const [filter, setFilter] = useState('pending');

  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [selected, setSelected] = useState(null);
  const [proofUrl, setProofUrl] = useState('');
  const [proofError, setProofError] = useState('');

  const [decision, setDecision] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [doneInfo, setDoneInfo] = useState(null);
  const [notice, setNotice] = useState('');

  // Delete: confirm = null | { mode: 'one' | 'all', ids: [...], report?, status? }
  const [confirm, setConfirm] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const loadReports = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const { data, error } = await supabase
      .from('reports')
      .select(
        'id, reporter_id, reporter_email, report_type, description, proof_path, status, admin_reason, reviewed_at, created_at'
      )
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) {
      setReports([]);
      setLoadError(`Reports couldn't be loaded: ${error.message}`);
    } else {
      setReports(data || []);
    }
    setLoading(false);
  }, []);

  // Reset and load each time the popup opens
  useEffect(() => {
    if (!open) return;
    setView('list');
    setFilter('pending');
    setSelected(null);
    setProofUrl('');
    setProofError('');
    setDecision('');
    setReason('');
    setFormError('');
    setSaving(false);
    setDoneInfo(null);
    setNotice('');
    setConfirm(null);
    setDeleting(false);
    setDeleteError('');
    loadReports();
  }, [open, loadReports]);

  // Close on Escape (not while saving) and lock page scroll
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || saving || deleting) return;
      if (confirm) {
        setConfirm(null);
        setDeleteError('');
        return;
      }
      onClose();
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, saving, deleting, confirm, onClose]);

  // Load a temporary link for the proof file of the report being viewed
  const selectedProofPath = selected ? selected.proof_path : null;
  useEffect(() => {
    setProofUrl('');
    setProofError('');
    if (!selectedProofPath) return undefined;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.storage
        .from('report-proofs')
        .createSignedUrl(selectedProofPath, 3600);
      if (cancelled) return;
      if (error || !data?.signedUrl) {
        setProofError(
          `The proof file couldn't be loaded${error ? `: ${error.message}` : '.'}`
        );
      } else {
        setProofUrl(data.signedUrl);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedProofPath]);

  const counts = useMemo(() => {
    const c = { pending: 0, resolved: 0, unresolved: 0 };
    reports.forEach((r) => {
      if (c[r.status] !== undefined) c[r.status] += 1;
    });
    return c;
  }, [reports]);

  const visible = useMemo(() => {
    const list = reports.filter((r) => r.status === filter);
    list.sort((a, b) => {
      if (filter === 'pending') return new Date(a.created_at) - new Date(b.created_at); // oldest first
      return new Date(b.reviewed_at || b.created_at) - new Date(a.reviewed_at || a.created_at);
    });
    return list;
  }, [reports, filter]);

  function openReport(r) {
    setSelected(r);
    setDecision('');
    setReason('');
    setFormError('');
    setNotice('');
    setView('detail');
  }

  function backToList() {
    setView('list');
    setSelected(null);
    setDoneInfo(null);
    loadReports();
  }

  function askDeleteOne(report) {
    setDeleteError('');
    setConfirm({ mode: 'one', ids: [report.id], report });
  }

  function askDeleteAll() {
    if (visible.length === 0) return;
    setDeleteError('');
    setConfirm({ mode: 'all', ids: visible.map((r) => r.id), status: filter });
  }

  function cancelDelete() {
    if (deleting) return;
    setConfirm(null);
    setDeleteError('');
  }

  async function runDelete() {
    if (!confirm || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const result = await deleteReports(confirm.ids);
      let message =
        result.deleted === 1 ? 'Report deleted.' : `${result.deleted} reports deleted.`;
      if (result.deleted < result.requested) {
        message = `${result.deleted} of ${result.requested} reports were deleted. The rest couldn't be removed.`;
      }
      if (result.proofWarning) message += ` ${result.proofWarning}`;
      setNotice(message);
      setConfirm(null);
      setSelected(null);
      setDoneInfo(null);
      setView('list');
      await loadReports();
    } catch (err) {
      setDeleteError(
        err && err.message
          ? err.message
          : 'Something went wrong while deleting. Check your connection and try again.'
      );
    }
    setDeleting(false);
  }

  async function submitDecision(e) {
    e.preventDefault();
    if (saving || !selected) return;
    setFormError('');

    if (decision !== 'resolved' && decision !== 'unresolved') {
      setFormError('Choose Resolved or Unresolved before sending your decision.');
      return;
    }
    const trimmed = reason.trim();
    if (trimmed.length < MIN_DESCRIPTION) {
      setFormError(
        `Write a reason of at least ${MIN_DESCRIPTION} characters. The user will see it (you have ${trimmed.length}).`
      );
      return;
    }

    setSaving(true);
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData?.user) {
        setFormError('You appear to be signed out. Log in again, then send your decision.');
        setSaving(false);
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
        .eq('id', selected.id)
        .eq('status', 'pending')
        .select('id');

      if (error) {
        setFormError(`Your decision couldn't be saved: ${error.message}`);
        setSaving(false);
        return;
      }
      if (!data || data.length === 0) {
        setFormError(
          "Nothing was updated. Another admin may have already decided this report, or your account doesn't have admin permission."
        );
        setSaving(false);
        return;
      }

      setDoneInfo({
        status: decision,
        type: typeLabel(selected.report_type),
        email: selected.reporter_email,
      });
      setView('done');
    } catch (err) {
      setFormError(
        `Something went wrong while saving. Check your connection and try again. (${
          err && err.message ? err.message : 'unknown error'
        })`
      );
    }
    setSaving(false);
  }

  if (!open) return null;

  const isPending = selected && selected.status === 'pending';

  return (
    <div
      className="hs-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving && !deleting && !confirm) onClose();
      }}
    >
      <div className="hs-modal" role="dialog" aria-modal="true" aria-labelledby="hs-admin-title">
        <header className="hs-header">
          <h2 id="hs-admin-title">Help &amp; Safety</h2>
          <button
            type="button"
            className="hs-close"
            aria-label="Close Help and Safety"
            onClick={onClose}
            disabled={saving || deleting}
          >
            x
          </button>
        </header>

        <div className="hs-tabs hs-tabs-single">
          <div className="hs-tab is-active hs-tab-static">
            {view === 'list' && 'Reports'}
            {view === 'detail' && 'Review Report'}
            {view === 'done' && 'Decision Sent'}
          </div>
        </div>

        <div className="hs-body">
          {/* ---------- LIST ---------- */}
          {view === 'list' && (
            <div>
              <div className="hs-filters" role="tablist" aria-label="Report status">
                {FILTERS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    role="tab"
                    aria-selected={filter === f}
                    className={`hs-filter ${filter === f ? 'is-active' : ''}`}
                    onClick={() => {
                      setFilter(f);
                      setNotice('');
                    }}
                  >
                    {STATUS_LABELS[f]} <span className="hs-count">{counts[f]}</span>
                  </button>
                ))}
              </div>

              {notice && (
                <p className="hs-notice" role="status">
                  {notice}
                </p>
              )}

              {loading && <p className="hs-empty">Loading reports...</p>}

              {!loading && loadError && (
                <div>
                  <p className="hs-error hs-error-block" role="alert">
                    {loadError}
                  </p>
                  <button type="button" className="hs-btn hs-btn-ghost" onClick={loadReports}>
                    Try again
                  </button>
                </div>
              )}

              {!loading && !loadError && visible.length === 0 && (
                <p className="hs-empty">
                  {filter === 'pending'
                    ? 'No pending reports. New reports from users will appear here.'
                    : `No ${filter} reports yet.`}
                </p>
              )}

              {!loading && !loadError && visible.length > 0 && (
                <>
                  <div className="hs-toolbar">
                    <span className="hs-toolbar-count">
                      {visible.length} {STATUS_LABELS[filter].toLowerCase()}{' '}
                      {visible.length === 1 ? 'report' : 'reports'}
                    </span>
                    <button type="button" className="hs-link hs-link-danger" onClick={askDeleteAll}>
                      Delete all {STATUS_LABELS[filter].toLowerCase()}
                    </button>
                  </div>
                  <ul className="hs-list">
                    {visible.map((r) => (
                      <li key={r.id} className="hs-row-wrap">
                        <button type="button" className="hs-row" onClick={() => openReport(r)}>
                          <span className="hs-row-main">
                            <span className="hs-row-title">{typeLabel(r.report_type)}</span>
                            <span className="hs-row-sub">
                              {r.reporter_email || 'Unknown reporter'} · {formatDate(r.created_at)}
                            </span>
                            <span className="hs-row-snippet">{r.description}</span>
                          </span>
                          <span className={`hs-pill hs-pill-${r.status}`}>
                            {STATUS_LABELS[r.status] || r.status}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="hs-row-delete"
                          title="Delete report"
                          aria-label={`Delete ${typeLabel(r.report_type)} report from ${
                            r.reporter_email || 'unknown reporter'
                          }`}
                          onClick={() => askDeleteOne(r)}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          {/* ---------- DETAIL ---------- */}
          {view === 'detail' && selected && (
            <form className="hs-detail" onSubmit={submitDecision} noValidate>
              <button type="button" className="hs-link" onClick={backToList} disabled={saving}>
                Back to reports
              </button>

              <div className="hs-detail-head">
                <h3>{typeLabel(selected.report_type)}</h3>
                <span className={`hs-pill hs-pill-${selected.status}`}>
                  {STATUS_LABELS[selected.status] || selected.status}
                </span>
              </div>
              <p className="hs-meta">
                From {selected.reporter_email || 'unknown reporter'} · {formatDate(selected.created_at)}
              </p>

              <h4 className="hs-label">Description</h4>
              <p className="hs-text">{selected.description}</p>

              <h4 className="hs-label">Proof</h4>
              {!selected.proof_path && <p className="hs-note">No proof file was attached.</p>}
              {selected.proof_path && proofError && <p className="hs-error">{proofError}</p>}
              {selected.proof_path && !proofError && !proofUrl && (
                <p className="hs-note">Loading proof file...</p>
              )}
              {selected.proof_path && proofUrl && isImagePath(selected.proof_path) && (
                <a href={proofUrl} target="_blank" rel="noopener noreferrer">
                  <img className="hs-proof-img" src={proofUrl} alt="Proof attached to this report" />
                </a>
              )}
              {selected.proof_path && proofUrl && !isImagePath(selected.proof_path) && (
                <a className="hs-link" href={proofUrl} target="_blank" rel="noopener noreferrer">
                  Open proof file
                </a>
              )}

              {isPending ? (
                <>
                  <h4 className="hs-label">Decision</h4>
                  <div className="hs-radio-row" role="radiogroup" aria-label="Decision">
                    <label className={`hs-radio ${decision === 'resolved' ? 'is-on-resolved' : ''}`}>
                      <input
                        type="radio"
                        name="decision"
                        value="resolved"
                        checked={decision === 'resolved'}
                        onChange={() => {
                          setDecision('resolved');
                          setFormError('');
                        }}
                        disabled={saving}
                      />
                      Resolved
                    </label>
                    <label
                      className={`hs-radio ${decision === 'unresolved' ? 'is-on-unresolved' : ''}`}
                    >
                      <input
                        type="radio"
                        name="decision"
                        value="unresolved"
                        checked={decision === 'unresolved'}
                        onChange={() => {
                          setDecision('unresolved');
                          setFormError('');
                        }}
                        disabled={saving}
                      />
                      Unresolved
                    </label>
                  </div>

                  <label className="hs-label" htmlFor="hs-reason">
                    Reason for the user
                  </label>
                  <textarea
                    id="hs-reason"
                    className="hs-input hs-textarea"
                    rows={4}
                    value={reason}
                    onChange={(e) => {
                      setReason(e.target.value);
                      setFormError('');
                    }}
                    placeholder="Explain what was done, or why the report couldn't be resolved. The user will see this in their notification."
                    disabled={saving}
                  />

                  {formError && (
                    <p className="hs-error hs-error-block" role="alert">
                      {formError}
                    </p>
                  )}

                  <button type="submit" className="hs-submit" disabled={saving}>
                    {saving ? 'Sending...' : 'Send Decision'}
                  </button>
                </>
              ) : (
                <>
                  <h4 className="hs-label">Admin&apos;s reason</h4>
                  <p className="hs-text">{selected.admin_reason}</p>
                  {selected.reviewed_at && (
                    <p className="hs-meta">Decided {formatDate(selected.reviewed_at)}</p>
                  )}
                </>
              )}

              <div className="hs-danger-zone">
                <button
                  type="button"
                  className="hs-btn hs-btn-danger"
                  onClick={() => askDeleteOne(selected)}
                  disabled={saving || deleting}
                >
                  <Trash2 size={15} aria-hidden="true" /> Delete report
                </button>
              </div>
            </form>
          )}

          {/* ---------- CONFIRMATION ---------- */}
          {view === 'done' && doneInfo && (
            <div className="hs-success" role="status">
              <div className="hs-success-icon" aria-hidden="true">
                ✓
              </div>
              <h3>Report marked {doneInfo.status}</h3>
              <p>
                The user has been notified with your reason
                {doneInfo.email ? ` (${doneInfo.email})` : ''}. The {doneInfo.type.toLowerCase()}{' '}
                report now appears under {STATUS_LABELS[doneInfo.status]}.
              </p>
              <div className="hs-actions">
                <button type="button" className="hs-btn hs-btn-primary" onClick={backToList}>
                  Back to reports
                </button>
                <button type="button" className="hs-btn hs-btn-ghost" onClick={onClose}>
                  Close
                </button>
              </div>
            </div>
          )}
        </div>

        {confirm && (
          <ReportDeleteConfirm
            title={
              confirm.mode === 'all'
                ? `Delete ${confirm.ids.length} ${STATUS_LABELS[confirm.status].toLowerCase()} ${
                    confirm.ids.length === 1 ? 'report' : 'reports'
                  }?`
                : 'Delete this report?'
            }
            message={
              confirm.mode === 'all'
                ? "Every report in this list is permanently deleted, along with its proof file. The reporters won't be notified. This can't be undone."
                : "This report and its proof file will be permanently deleted. The reporter won't be notified. This can't be undone."
            }
            confirmLabel={confirm.mode === 'all' ? 'Delete all' : 'Delete report'}
            busy={deleting}
            error={deleteError}
            onConfirm={runDelete}
            onCancel={cancelDelete}
          />
        )}
      </div>
    </div>
  );
}