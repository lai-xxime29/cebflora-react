import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabaseClient';
import usePageTitle from '../lib/usePageTitle';
import logo from '../assets/icons/ceblogo.svg';
import '../styles/apply-curator.css';

const PROOF_BUCKET = 'curator-proofs'; // private bucket, see curator-applications.sql
const PROFILE_PATH = '/profile';
const MAX_SIZE_MB = 5;
const ACCEPTED = ['application/pdf', 'image/jpeg', 'image/png'];

const formatSize = (bytes) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

// Storage keys should stay plain ASCII
const safeName = (name) => name.replace(/[^a-zA-Z0-9._-]/g, '_');

// Turn a Supabase / network error into something a person can act on
function submitMessage(err) {
  const text = err?.message ?? '';
  if (err?.code === '23505') return 'You already have an application waiting for review.';
  if (/bucket not found/i.test(text)) {
    return 'Document uploads aren’t set up yet: create the private “curator-proofs” bucket (see curator-applications.sql).';
  }
  if (/row-level security|violates row/i.test(text)) {
    return 'You don’t have permission to submit this application. Please sign in again and retry.';
  }
  if (/column .* does not exist|schema cache/i.test(text)) {
    return 'The curator_applications table is missing columns: run curator-applications.sql in the Supabase SQL Editor.';
  }
  return text ? `Something went wrong while submitting. ${text}` : 'Something went wrong while submitting. Please try again.';
}

// Header shared by the form and the confirmation card.
function Brand() {
  return (
    <header className="ac-brand">
      <div className="ac-logo">
        <img src={logo} alt="CebFlora logo" />
      </div>
      <div>
        <p className="ac-brand-name">CebFlora</p>
        <p className="ac-brand-sub">A Cebu-based Local Web Herbarium</p>
      </div>
    </header>
  );
}

export default function ApplyCurator() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  usePageTitle('CebFlora — Apply for Curator Status');

  const [affiliation, setAffiliation] = useState('');
  const [file, setFile] = useState(null);
  const [affiliationError, setAffiliationError] = useState('');
  const [fileError, setFileError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef(null);

  const pickFile = (list) => {
    const incoming = Array.from(list ?? [])[0];
    if (!incoming) return;
    if (!ACCEPTED.includes(incoming.type)) {
      setFileError(`"${incoming.name}" isn't a PDF, JPG or PNG file.`);
    } else if (incoming.size > MAX_SIZE_MB * 1024 * 1024) {
      setFileError(`"${incoming.name}" is larger than ${MAX_SIZE_MB} MB.`);
    } else {
      setFile(incoming);
      setFileError('');
    }
    if (fileInput.current) fileInput.current.value = ''; // allow re-picking the same file
  };

  const removeFile = () => {
    setFile(null);
    setFileError('');
  };

  const handleSubmit = async (ev) => {
    ev.preventDefault();
    setSubmitError('');

    const missingAffiliation = !affiliation.trim();
    setAffiliationError(missingAffiliation ? 'Enter your affiliation.' : '');
    if (!file) setFileError('Upload a file as proof.');
    if (missingAffiliation || !file) {
      if (missingAffiliation) document.getElementById('ac-affiliation')?.focus();
      return;
    }

    setSubmitting(true);
    let uploadedPath = ''; // so it can be removed if the insert fails
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      const userId = userData?.user?.id;
      if (userError || !userId) throw new Error('You need to be signed in to apply.');

      const applicationId = crypto.randomUUID();

      // 1. Upload the proof document: <user id>/<application id>/<file name>
      const path = `${userId}/${applicationId}/${safeName(file.name)}`;
      const { error: uploadError } = await supabase.storage
        .from(PROOF_BUCKET)
        .upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
      uploadedPath = path;

      // 2. Save the application (matches the curator_applications table)
      const { error: insertError } = await supabase.from('curator_applications').insert({
        id: applicationId,
        user_id: userId,
        affiliation: affiliation.trim(),
        proof_file_path: uploadedPath,
        status: 'pending',
        submitted_at: new Date().toISOString(),
      });
      if (insertError) throw insertError;

      setSubmitted(true);
      window.scrollTo({ top: 0 });
    } catch (err) {
      console.error('Curator application failed:', err);
      if (uploadedPath) {
        try {
          await supabase.storage.from(PROOF_BUCKET).remove([uploadedPath]); // don't leave orphan files behind
        } catch {
          /* nothing more to do */
        }
      }
      setSubmitError(submitMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  // ------------------------------------------------------------------ Confirmation
  if (submitted) {
    return (
      <main className="ac-page">
        <section className="ac-card ac-done" aria-labelledby="ac-done-title">
          <Brand />

          <div className="ac-check" aria-hidden="true">
            <svg viewBox="0 0 80 80" width="80" height="80">
              <circle cx="40" cy="40" r="37" fill="none" stroke="#7a9660" strokeWidth="4" />
              <path d="M22 41l12 12 25-27" fill="none" stroke="#7a9660" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <p className="ac-eyebrow">Verification received</p>
          <h1 id="ac-done-title" className="ac-title">Your request is being reviewed.</h1>
          <p className="ac-lead">
            Your documents are private. The developers must approve you before you can become a
            Platform Curator and have the rights to create, update, and delete plant records.
          </p>

          <div className="ac-notice" role="status">
            <span className="ac-mail" aria-hidden="true">✉</span>
            <p>
              <strong>You will receive an email notification</strong>
              {profile?.email && (
                <>
                  {' '}at <strong className="ac-email">{profile.email}</strong>
                </>
              )}{' '}
              once a developer has reviewed your documents. This email will let you know whether
              your verification was <span className="ac-approved">approved</span> or{' '}
              <span className="ac-declined">declined</span>.
            </p>
          </div>

          <ol className="ac-steps" aria-label="Application progress">
            <li className="ac-step">Submitted</li>
            <li className="ac-step ac-step-current" aria-current="step">Staff Review</li>
            <li className="ac-step">Account Updated</li>
          </ol>

          <button type="button" className="ac-primary" onClick={() => navigate(PROFILE_PATH)}>
            Return to Profile
          </button>
        </section>
      </main>
    );
  }

  // ------------------------------------------------------------------ Form
  return (
    <main className="ac-page">
      <section className="ac-card" aria-labelledby="ac-title">
        <Brand />

        <p className="ac-eyebrow">Curator application</p>
        <h1 id="ac-title" className="ac-title">Apply for Curator Status</h1>
        <p className="ac-lead">
          Tell us where you’re affiliated and upload proof of your background. Your document is
          private and is only seen by the developers reviewing your request.
        </p>

        <form onSubmit={handleSubmit} noValidate>
          <fieldset className="ac-group">
            <legend>Affiliation</legend>
            <div className="ac-fields ac-fields-single">
              <div className="ac-field ac-wide">
                <label htmlFor="ac-affiliation">Institution / Organization / Occupation</label>
                <input
                  id="ac-affiliation"
                  type="text"
                  value={affiliation}
                  onChange={(e) => setAffiliation(e.target.value)}
                  aria-invalid={Boolean(affiliationError)}
                  aria-describedby={affiliationError ? 'ac-affiliation-err' : undefined}
                  autoComplete="organization"
                />
                {affiliationError && (
                  <span id="ac-affiliation-err" className="ac-error" role="alert">{affiliationError}</span>
                )}
              </div>
            </div>
          </fieldset>

          <fieldset className="ac-group">
            <legend>Proof of qualification</legend>
            <p className="ac-hint">
              Upload a government ID, certificate, school or employment letter, or similar
              document. PDF, JPG or PNG, up to {MAX_SIZE_MB} MB.
            </p>

            <label
              className={`ac-drop${dragging ? ' ac-drop-active' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); pickFile(e.dataTransfer.files); }}
            >
              <span className="ac-drop-icon" aria-hidden="true">⬆</span>
              <span><strong>{file ? 'Replace file' : 'Choose a file'}</strong> or drag it here</span>
              <input
                ref={fileInput}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => pickFile(e.target.files)}
              />
            </label>

            {file && (
              <ul className="ac-files">
                <li>
                  <span className="ac-file-name">{file.name}</span>
                  <span className="ac-file-size">{formatSize(file.size)}</span>
                  <button type="button" aria-label={`Remove ${file.name}`} onClick={removeFile}>✕</button>
                </li>
              </ul>
            )}
            {fileError && <span className="ac-error" role="alert">{fileError}</span>}
          </fieldset>

          {submitError && <p className="ac-error" role="alert">{submitError}</p>}

          <div className="ac-actions">
            <button type="button" className="ac-secondary" onClick={() => navigate(PROFILE_PATH)} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="ac-primary" disabled={submitting}>
              {submitting ? 'Submitting…' : 'Submit application'}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}