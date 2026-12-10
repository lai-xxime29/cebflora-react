import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { describeAuthError } from '../lib/errors';
import usePageTitle from '../lib/usePageTitle';
import PageLoader from '../components/PageLoader';
import usePageLoading from '../lib/usePageLoading';
import '../styles/auth.css';
import '../styles/style.css';

// Any address of the form name@domain.tld
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function emailProblem(value) {
  if (!value) return 'Email address is required.';
  if (!EMAIL_RE.test(value)) return "That doesn't look like a valid email address (example: you@email.com).";
  return '';
}

// Server problems while sending the code: put the message under the box it is about
function sendServerProblem(error) {
  const code = error.code;
  const text = error.message ?? '';
  const message = describeAuthError(error);
  if (code === 'email_address_invalid' || /invalid.*email|email.*invalid/i.test(text)) {
    return { email: message };
  }
  return { form: message };
}

// message under a field (nothing when `message` is empty)
function FieldError({ id, message }) {
  if (!message || typeof message !== 'string') return null;
  return <p id={id} className="field-error show" role="alert">{message}</p>;
}

export default function ForgotPassword() {
  usePageTitle('CebFlora — Find Your Account');
  const loading = usePageLoading();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  // Where the reset started: the Account page, or the sign in page (anything else)
  const [fromAccount] = useState(() => {
    try {
      return (
        sessionStorage.getItem('reset_from_account') === '1' ||
        sessionStorage.getItem('password_reset_origin') === 'account'
      );
    } catch {
      return false; // storage unavailable: treat as coming from sign in
    }
  });

  // typing in the box clears its red outline and message
  const editEmail = (e) => {
    setEmail(e.target.value);
    setErrors({});
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const address = email.trim();
    const problem = emailProblem(address);
    if (problem) {
      setErrors({ email: problem });
      requestAnimationFrame(() => document.getElementById('fp-email')?.focus());
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(address);
      if (error) {
        const problems = sendServerProblem(error);
        setErrors(problems);
        if (problems.email) requestAnimationFrame(() => document.getElementById('fp-email')?.focus());
        return;
      }

      sessionStorage.setItem('pending_verification_email', address);
      sessionStorage.setItem('verification_flow', 'recovery');
      navigate('/verify-email');
    } catch (err) {
      setErrors({ form: describeAuthError(err) });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <PageLoader fields={1} />;

  return (
    <div className="auth-page">
      {fromAccount
        ? <Link to="/account" className="return-home">Back to Account</Link>
        : <Link to="/login" className="return-home">Back to Sign In</Link>}

      <div className="auth-card">

        <h2 className="verify2">Find your account</h2>
        <p className="verify3">
          Enter your email and we'll send you a 6-digit code.
        </p>

        <form className="otp-loc" onSubmit={handleSubmit} noValidate>
          <label htmlFor="fp-email">Email Address</label>
          <input
            type="email" id="fp-email" required placeholder="you@email.com"
            value={email}
            aria-invalid={errors.email ? 'true' : undefined}
            aria-describedby={errors.email ? 'fp-email-error' : undefined}
            onChange={editEmail}
          />
          <FieldError id="fp-email-error" message={errors.email} />

          <FieldError id="fp-form-error" message={errors.form} />

          <button type="submit" className="btn btn-solid-yellow" disabled={submitting}>
            {submitting ? 'Sending…' : 'Continue'}
          </button>
        </form>
      </div>
    </div>
  );
}