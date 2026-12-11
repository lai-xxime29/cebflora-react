import { useCallback, useEffect, useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabaseClient'; // adjust path to your Supabase client
import { deleteReports } from '../lib/reportActions';
import ReportDeleteConfirm from './ReportDeleteConfirm';
import {
  REPORT_TYPES,
  STATUS_LABELS,
  MIN_DESCRIPTION,
  MAX_DESCRIPTION,
  typeLabel,
  formatDate,
} from '../lib/reportConstants';
import '../styles/helpSafety.css';

const MAX_FILE_MB = 5;
const ALLOWED_FILES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];

export default function HelpSafetyModal({ open, onClose }) {
  const [tab, setTab] = useState('file'); // 'file' | 'mine'

  // File-a-report form
  const [reportType, setReportType] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const fileInputRef = useRef(null);

  // My reports
  const [myReports, setMyReports] = useState([]);
  const [loadingMine, setLoadingMine] = useState(false);
  const [mineError, setMineError] = useState('');
  const [selected, setSelected] = useState(null);
  const [notice, setNotice] = useState('');

  // Delete: confirm = null | { mode: 'one' | 'all', ids: [...], report? }
  const [confirm, setConfirm] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Reset everything each time the popup opens
  useEffect(() => {
    if (!open) return;
    setTab('file');
    setReportType('');
    setDescription('');
    setFile(null);
    setErrors({});
    setSubmitError('');
    setSubmitting(false);
    setSubmitted(false);
    setMyReports([]);
    setMineError('');
    setSelected(null);
    setNotice('');
    setConfirm(null);
    setDeleting(false);
    setDeleteError('');
  }, [open]);

  // Close on Escape (not while a submit is running) and lock page scroll
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || submitting || deleting) return;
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
  }, [open, submitting, deleting, confirm, onClose]);

  const loadMine = useCallback(async () => {
    setLoadingMine(true);
    setMineError('');
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData?.user) {
      setMyReports([]);
      setMineError('You appear to be signed out. Log in again to see your reports.');
      setLoadingMine(false);
      return;
    }
    const { data, error } = await supabase
      .from('reports')
      .select('id, report_type, description, status, admin_reason, created_at, reviewed_at')
      .eq('reporter_id', userData.user.id)
      .order('created_at', { ascending: false });
    if (error) {
      setMyReports([]);
      setMineError(`Your reports couldn't be loaded: ${error.message}`);
    } else {
      setMyReports(data || []);
    }
    setLoadingMine(false);
  }, []);

  useEffect(() => {
    if (open && tab === 'mine') loadMine();
  }, [open, tab, loadMine]);

  function handleFileChange(e) {
    const picked = e.target.files && e.target.files[0];
    if (!picked) return;
    if (!ALLOWED_FILES.includes(picked.type)) {
      setFile(null);
      setErrors((prev) => ({ ...prev, file: 'Attach a PNG, JPG, WEBP or PDF file.' }));
      e.target.value = '';
      return;
    }
    if (picked.size > MAX_FILE_MB * 1024 * 1024) {
      setFile(null);
      setErrors((prev) => ({
        ...prev,
        file: `That file is ${(picked.size / 1024 / 1024).toFixed(1)} MB. The limit is ${MAX_FILE_MB} MB.`,
      }));
      e.target.value = '';
      return;
    }
    setFile(picked);
    setErrors((prev) => ({ ...prev, file: undefined }));
  }

  function clearFile() {
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function validate() {
    const next = {};
    if (!reportType) next.reportType = 'Choose a report type.';
    const trimmed = description.trim();
    if (trimmed.length < MIN_DESCRIPTION) {
      next.description = `Describe the problem in at least ${MIN_DESCRIPTION} characters (you have ${trimmed.length}).`;
    } else if (trimmed.length > MAX_DESCRIPTION) {
      next.description = `The description is ${trimmed.length - MAX_DESCRIPTION} characters over the ${MAX_DESCRIPTION} limit.`;
    }
    // proof is required: keep the specific message from a rejected pick (wrong type / too big) if there is one
    if (!file) {
      next.file = errors.file || 'Attach proof (a PNG, JPG, WEBP or PDF file) so an admin can review your report.';
    }
    return next;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setSubmitError('');

    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    let uploadedPath = null;

    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData?.user) {
        setSubmitError('You appear to be signed out. Log in again, then resubmit your report.');
        setSubmitting(false);
        return;
      }
      const user = userData.user;

      if (file) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `${user.id}/${Date.now()}-${safeName}`;
        const { error: uploadError } = await supabase.storage
          .from('report-proofs')
          .upload(path, file, { contentType: file.type, upsert: false });
        if (uploadError) {
          setSubmitError(`Your proof file couldn't be uploaded: ${uploadError.message}`);
          setSubmitting(false);
          return;
        }
        uploadedPath = path;
      }

      const { error: insertError } = await supabase.from('reports').insert({
        reporter_id: user.id,
        reporter_email: user.email || null,
        report_type: reportType,
        description: description.trim(),
        proof_path: uploadedPath,
      });

      if (insertError) {
        if (uploadedPath) {
          await supabase.storage.from('report-proofs').remove([uploadedPath]);
        }
        setSubmitError(`Your report couldn't be saved: ${insertError.message}`);
        setSubmitting(false);
        return;
      }

      setReportType('');
      setDescription('');
      clearFile();
      setErrors({});
      setSubmitted(true);
    } catch (err) {
      setSubmitError(
        `Something went wrong while sending your report. Check your connection and try again. (${
          err && err.message ? err.message : 'unknown error'
        })`
      );
    }
    setSubmitting(false);
  }

  function startAnother() {
    setSubmitted(false);
    setSubmitError('');
  }

  function showMyReports() {
    setSubmitted(false);
    setSelected(null);
    setTab('mine');
  }

  function askDeleteOne(report) {
    setDeleteError('');
    setConfirm({ mode: 'one', ids: [report.id], report });
  }

  function askDeleteAll() {
    if (myReports.length === 0) return;
    setDeleteError('');
    setConfirm({ mode: 'all', ids: myReports.map((r) => r.id) });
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
      await loadMine();
    } catch (err) {
      setDeleteError(
        err && err.message
          ? err.message
          : 'Something went wrong while deleting. Check your connection and try again.'
      );
    }
    setDeleting(false);
  }

  if (!open) return null;

  return (
    <div
      className="hs-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting && !deleting && !confirm) onClose();
      }}
    >
      <div className="hs-modal" role="dialog" aria-modal="true" aria-labelledby="hs-title">
        <header className="hs-header">
          <h2 id="hs-title">Help &amp; Safety</h2>
          <button
            type="button"
            className="hs-close"
            aria-label="Close Help and Safety"
            onClick={onClose}
            disabled={submitting || deleting}
          >
            <X size={18} strokeWidth={2.25} aria-hidden="true" />
          </button>
        </header>

        <div className="hs-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'file'}
            className={`hs-tab ${tab === 'file' ? 'is-active' : ''}`}
            onClick={() => setTab('file')}
            disabled={submitting || deleting}
          >
            File a Report
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'mine'}
            className={`hs-tab ${tab === 'mine' ? 'is-active' : ''}`}
            onClick={() => {
              setSelected(null);
              setNotice('');
              setTab('mine');
            }}
            disabled={submitting || deleting}
          >
            My Reports
          </button>
        </div>

        <div className="hs-body">
          {/* ---------- FILE A REPORT ---------- */}
          {tab === 'file' && !submitted && (
            <form onSubmit={handleSubmit} noValidate>
              <p className="hs-intro">
                Use this form to report incorrect information, an inaccurate species record, or a
                concern about a curator.
              </p>

              <label className="hs-label" htmlFor="hs-type">
                Report type <span className="hs-required" aria-hidden="true">*</span>
              </label>
              <select
                id="hs-type"
                className={`hs-input ${errors.reportType ? 'has-error' : ''}`}
                value={reportType}
                onChange={(e) => {
                  setReportType(e.target.value);
                  setErrors((prev) => ({ ...prev, reportType: undefined }));
                }}
                disabled={submitting}
                aria-invalid={Boolean(errors.reportType)}
                aria-required="true"
              >
                <option value="">Select a report type</option>
                {REPORT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
              {errors.reportType && <p className="hs-error">{errors.reportType}</p>}

              <label className="hs-label" htmlFor="hs-description">
                Description <span className="hs-required" aria-hidden="true">*</span>
              </label>
              <textarea
                id="hs-description"
                className={`hs-input hs-textarea ${errors.description ? 'has-error' : ''}`}
                rows={5}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setErrors((prev) => ({ ...prev, description: undefined }));
                }}
                placeholder="What is wrong, and where did you see it? Include the plant name if it applies."
                disabled={submitting}
                aria-invalid={Boolean(errors.description)}
                aria-required="true"
              />
              <div className="hs-counter">
                {description.trim().length}/{MAX_DESCRIPTION}
              </div>
              {errors.description && <p className="hs-error">{errors.description}</p>}

              <label className="hs-label" htmlFor="hs-proof">
                Proof <span className="hs-required" aria-hidden="true">*</span>
              </label>
              <input
                id="hs-proof"
                ref={fileInputRef}
                type="file"
                className="hs-file-native"
                accept=".png,.jpg,.jpeg,.webp,.pdf"
                onChange={handleFileChange}
                disabled={submitting}
                aria-required="true"
                aria-invalid={Boolean(errors.file)}
              />
              <label
                htmlFor="hs-proof"
                className={`hs-dropzone ${file ? 'has-file' : ''} ${
                  errors.file ? 'has-error' : ''
                }`}
              >
                {file ? file.name : 'Attach File'}
              </label>
              {file && (
                <button type="button" className="hs-link" onClick={clearFile} disabled={submitting}>
                  Remove file
                </button>
              )}
              {errors.file && <p className="hs-error">{errors.file}</p>}
              <p className="hs-hint">Required. PNG, JPG, WEBP or PDF, up to {MAX_FILE_MB} MB.</p>

              {submitError && (
                <p className="hs-error hs-error-block" role="alert">
                  {submitError}
                </p>
              )}

              <button type="submit" className="hs-submit" disabled={submitting}>
                {submitting ? 'Submitting...' : 'Submit Report'}
              </button>
            </form>
          )}

          {/* ---------- CONFIRMATION ---------- */}
          {tab === 'file' && submitted && (
            <div className="hs-success" role="status">
              <div className="hs-success-icon" aria-hidden="true">
                ✓
              </div>
              <h3>Report submitted</h3>
              <p>
                Thank you for helping keep CebFlora accurate. An admin will review your report. You
                will receive a notification when it is marked resolved or unresolved, along with the
                admin&apos;s reason.
              </p>
              <div className="hs-actions">
                <button type="button" className="hs-btn hs-btn-primary" onClick={onClose}>
                  Done
                </button>
                <button type="button" className="hs-btn hs-btn-ghost" onClick={showMyReports}>
                  View my reports
                </button>
                <button type="button" className="hs-btn hs-btn-ghost" onClick={startAnother}>
                  File another report
                </button>
              </div>
            </div>
          )}

          {/* ---------- MY REPORTS: LIST ---------- */}
          {tab === 'mine' && !selected && (
            <div>
              {notice && (
                <p className="hs-notice" role="status">
                  {notice}
                </p>
              )}
              {loadingMine && (
                <div role="status" aria-live="polite">
                  <span className="hs-sr">Loading your reports…</span>
                  <ul className="hs-list" aria-hidden="true">
                    {[0, 1, 2].map((i) => (
                      <li key={i} className="hs-sk-row">
                        <span className="hs-sk-main">
                          <span className="hs-sk hs-sk-title" />
                          <span className="hs-sk hs-sk-sub" />
                        </span>
                        <span className="hs-sk hs-sk-pill" />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {!loadingMine && mineError && (
                <div>
                  <p className="hs-error hs-error-block" role="alert">
                    {mineError}
                  </p>
                  <button type="button" className="hs-btn hs-btn-ghost" onClick={loadMine}>
                    Try again
                  </button>
                </div>
              )}
              {!loadingMine && !mineError && myReports.length === 0 && (
                <p className="hs-empty">
                  You haven&apos;t filed any reports yet. Use the File a Report tab to send one.
                </p>
              )}
              {!loadingMine && !mineError && myReports.length > 0 && (
                <>
                  <div className="hs-toolbar">
                    <span className="hs-toolbar-count">
                      {myReports.length} {myReports.length === 1 ? 'report' : 'reports'}
                    </span>
                    <button type="button" className="hs-link hs-link-danger" onClick={askDeleteAll}>
                      Delete all
                    </button>
                  </div>
                  <ul className="hs-list">
                    {myReports.map((r) => (
                      <li key={r.id} className="hs-row-wrap">
                        <button
                          type="button"
                          className="hs-row"
                          onClick={() => {
                            setNotice('');
                            setSelected(r);
                          }}
                        >
                          <span className="hs-row-main">
                            <span className="hs-row-title">{typeLabel(r.report_type)}</span>
                            <span className="hs-row-sub">{formatDate(r.created_at)}</span>
                          </span>
                          <span className={`hs-pill hs-pill-${r.status}`}>
                            {STATUS_LABELS[r.status] || r.status}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="hs-row-delete"
                          title="Delete report"
                          aria-label={`Delete ${typeLabel(r.report_type)} report from ${formatDate(r.created_at)}`}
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

          {/* ---------- MY REPORTS: DETAIL ---------- */}
          {tab === 'mine' && selected && (
            <div className="hs-detail">
              <button type="button" className="hs-link" onClick={() => setSelected(null)}>
                Back to my reports
              </button>
              <div className="hs-detail-head">
                <h3>{typeLabel(selected.report_type)}</h3>
                <span className={`hs-pill hs-pill-${selected.status}`}>
                  {STATUS_LABELS[selected.status] || selected.status}
                </span>
              </div>
              <p className="hs-meta">Submitted {formatDate(selected.created_at)}</p>

              <h4 className="hs-label">Your description</h4>
              <p className="hs-text">{selected.description}</p>

              {selected.status === 'pending' ? (
                <p className="hs-note">
                  An admin hasn&apos;t reviewed this yet. You&apos;ll be notified when it is decided.
                </p>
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
                >
                  <Trash2 size={15} aria-hidden="true" /> Delete report
                </button>
              </div>
            </div>
          )}
        </div>

        {confirm && (
          <ReportDeleteConfirm
            title={
              confirm.mode === 'all'
                ? `Delete all ${confirm.ids.length} ${confirm.ids.length === 1 ? 'report' : 'reports'}?`
                : 'Delete this report?'
            }
            message={
              confirm.mode === 'all'
                ? "Every report you filed will be permanently deleted, along with its proof file. Admins will no longer see them. This can't be undone."
                : "This report and its proof file will be permanently deleted. Admins will no longer see it. This can't be undone."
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