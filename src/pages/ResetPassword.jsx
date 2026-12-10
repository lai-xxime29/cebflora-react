import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { describeAuthError } from '../lib/errors';
import Brand from '../components/Brand';
import PasswordInput from '../components/PasswordInput';
import usePageTitle from '../lib/usePageTitle';
import PageLoader from '../components/PageLoader';
import usePageLoading from '../lib/usePageLoading';
import '../styles/auth.css';

// ---- which fields have a problem? Returns { fieldName: 'message' } for every one at once ----
function resetProblems(password, confirm) {
  const errors = {};

  if (!password) errors.password = 'Password is required.';
  else if (password.length < 8) {
    const n = password.length;
    errors.password = `Password is too short: it has ${n} character${n === 1 ? '' : 's'} and at least 8 are needed.`;
  }

  if (!confirm) errors.confirm = 'Please repeat your password in the Confirm Password box.';
  else if (password && confirm !== password) errors.confirm = "The two passwords don't match.";

  return errors;
}

// Server problems while saving the password: put the message under the box it is about
function resetServerProblem(error) {
  const code = error.code;
  const text = error.message ?? '';
  const message = describeAuthError(error);
  if (code === 'weak_password' || code === 'same_password' || /different from the old password/i.test(text)) {
    return { password: message };
  }
  return { form: message };
}

// message under a field (nothing when `message` is empty)
function FieldError({ id, message }) {
  if (!message || typeof message !== 'string') return null;
  return <p id={id} className="field-error show" role="alert">{message}</p>;
}

export default function ResetPassword() {
  usePageTitle('CebFlora — New Password');
  const loading = usePageLoading();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  // typing in a box clears that box's red outline and message
  const edit = (name, setter) => (e) => {
    setter(e.target.value);
    setErrors((prev) => ({ ...prev, [name]: undefined, form: undefined }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const problems = resetProblems(password, confirm);
    if (Object.keys(problems).length > 0) {
      setErrors(problems);
      requestAnimationFrame(() => document.getElementById(problems.password ? 'rp-pass' : 'rp-confirm')?.focus());
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      // the verification code already proved who this is, so just save the new password
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        const serverProblems = resetServerProblem(updateError);
        setErrors(serverProblems);
        if (serverProblems.password) requestAnimationFrame(() => document.getElementById('rp-pass')?.focus());
        return;
      }
      try {
        sessionStorage.removeItem('password_reset_origin');
        sessionStorage.removeItem('reset_from_account');
        sessionStorage.removeItem('pending_verification_email');
        sessionStorage.removeItem('verification_flow');
      } catch {
        // ignore
      }
      navigate('/dashboard');
    } catch (err) {
      setErrors({ form: describeAuthError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <PageLoader fields={2} />;

  return (
    <div className="auth-page">
      <Link to="/verify-email" className="return-home"> Back to Email Verification</Link>
      <div className="auth-card">
        <h2 style={{ position: 'relative', fontFamily: 'var(--font-mont)', fontWeight: '800', bottom: '25px', color: 'var(--color-accent-yellow)' }}>Choose a new password</h2>
        <p style={{ position: 'relative', fontFamily: 'var(--font-mont)', fontWeight: '500', bottom: '35px', color: 'var(--color-text-muted)' , fontSize: '0.9rem' }}>Make sure your new password is different from your previous passwords.</p>
        <form onSubmit={handleSubmit} noValidate style={{ position: 'relative', fontFamily: 'var(--font-mont)', fontWeight: '500', bottom: '15px' }}>
          <label htmlFor="rp-pass">New Password</label>
          <PasswordInput
            id="rp-pass" required minLength={8} placeholder="At least 8 characters"
            autoComplete="new-password"
            value={password}
            aria-invalid={errors.password ? 'true' : undefined}
            aria-describedby={errors.password ? 'rp-pass-error' : undefined}
            onChange={edit('password', setPassword)}
          />
          <FieldError id="rp-pass-error" message={errors.password} />

          <label htmlFor="rp-confirm">Confirm Password</label>
          <PasswordInput
            id="rp-confirm" required placeholder="Repeat password"
            autoComplete="new-password"
            value={confirm}
            aria-invalid={errors.confirm ? 'true' : undefined}
            aria-describedby={errors.confirm ? 'rp-confirm-error' : undefined}
            onChange={edit('confirm', setConfirm)}
          />
          <FieldError id="rp-confirm-error" message={errors.confirm} />

          <FieldError id="rp-form-error" message={errors.form} />

          <button type="submit" className="btn btn-solid-yellow" disabled={submitting}>
            {submitting ? 'Saving…' : 'Save password'}
          </button>
        </form>
      </div>
    </div>
  );
}