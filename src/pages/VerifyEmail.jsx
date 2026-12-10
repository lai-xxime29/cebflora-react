import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { describeAuthError } from '../lib/errors';
import Brand from '../components/Brand';
import usePageTitle from '../lib/usePageTitle';
import '../styles/auth.css';

// ---- which fields have a problem? Returns { fieldName: 'message' } ----
function codeProblems(token) {
  const errors = {};
  if (!token) errors.token = 'Verification code is required.';
  else if (!/^\d{6}$/.test(token)) {
    errors.token = /^\d+$/.test(token)
      ? `The code has 6 digits: you typed ${token.length}.`
      : 'The code can only have numbers (example: 123456).';
  }
  return errors;
}

// Server problems while checking the code: a bad or expired code goes under the code box
function verifyServerProblem(error) {
  const code = error.code;
  const text = error.message ?? '';
  const message = describeAuthError(error);
  if (code === 'otp_expired' || /expired|invalid/i.test(text)) {
    return { token: 'That code is incorrect or has expired. Check the code in your email, or go back to request a new one.' };
  }
  return { form: message };
}

// message under a field (nothing when `message` is empty)
function FieldError({ id, message }) {
  if (!message || typeof message !== 'string') return null;
  return <p id={id} className="field-error show" role="alert">{message}</p>;
}

export default function VerifyEmail() {
  usePageTitle('CebFlora — Verify Email');
  const navigate = useNavigate();

  const email = sessionStorage.getItem('pending_verification_email');
  const flow = sessionStorage.getItem('verification_flow');

  const [token, setToken] = useState('');
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  // typing in the box clears its red outline and message
  const editToken = (e) => {
    setToken(e.target.value);
    setErrors({});
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!email) {
      setErrors({ form: 'No email is waiting for verification. Please create an account first.' });
      return;
    }

    const code = token.trim();
    const problems = codeProblems(code);
    if (Object.keys(problems).length > 0) {
      setErrors(problems);
      requestAnimationFrame(() => document.getElementById('otp-input')?.focus());
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email,
        token: code,
        type: flow === 'recovery' ? 'recovery' : 'signup',
      });

      if (error) {
        const serverProblems = verifyServerProblem(error);
        setErrors(serverProblems);
        if (serverProblems.token) requestAnimationFrame(() => document.getElementById('otp-input')?.focus());
        return;
      }

      if (flow === 'recovery') {
        // keep the email and flow so "Back to Email Verification" on the next page still works;
        // the reset page clears them once the new password is saved
        navigate('/reset-password');
        return;
      }
      sessionStorage.removeItem('pending_verification_email');
      sessionStorage.removeItem('verification_flow');
      navigate('/dashboard');
    } catch (err) {
      setErrors({ form: describeAuthError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      {flow === 'recovery'
        ? <Link to="/forgot-password" className="return-home"> Back to Find Your Account</Link>
        : <Link to="/login" className="return-home"> Back to Sign In</Link>}

      <div className="auth-card">
        <Brand />

        <p className="verify1">
          SECURE MEMBER ACCESS
        </p>
        <h2 className="verify2">Verify your email</h2>
        <p className="verify3">
          We sent a 6-digit code to <span>{email || 'your email'}</span>. This code expires in 10 minutes.
        </p>

        <form onSubmit={handleSubmit} noValidate>

          <div className="otp-loc">
            <label htmlFor="otp-input">6-digit verification code</label>
            <input
              type="text" id="otp-input" className="otp-input"
              maxLength={6} inputMode="numeric" placeholder="000000" required
              autoComplete="one-time-code"
              value={token}
              aria-invalid={errors.token ? 'true' : undefined}
              aria-describedby={errors.token ? 'otp-error' : undefined}
              onChange={editToken}
            />
            <FieldError id="otp-error" message={errors.token} />
          </div>

          <FieldError id="otp-form-error" message={errors.form} />

          <button type="submit" className="btn btn-solid-yellow" disabled={submitting}>
            {submitting ? 'Verifying…' : 'Verify and continue'}
          </button>
        </form>

        <p className="form-note">
          <Link to={flow === 'recovery' ? '/forgot-password' : '/login'}>Change email or restart</Link>
        </p>
      </div>
    </div>
  );
}