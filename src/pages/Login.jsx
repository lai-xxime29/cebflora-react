import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { describeAuthError } from '../lib/errors';
import Brand from '../components/Brand';
import usePageTitle from '../lib/usePageTitle';
import '../styles/style.css';
import '../styles/auth.css';

const NAME_RE = /^[\p{L}][\p{L}\s.'-]*$/u;
// Any address of the form name@domain.tld: gmail.com, yahoo.com, school.edu, usc.edu.ph, company.co.uk ...
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function nameProblem(value, label) {
  if (!value) return `${label} is required.`;
  if (!NAME_RE.test(value)) {
    return `${label} can only have letters, spaces, periods, apostrophes and hyphens, and must start with a letter.`;
  }
  return '';
}

function emailProblem(value) {
  if (!value) return 'Email address is required.';
  if (!EMAIL_RE.test(value)) return "That doesn't look like a valid email address (example: you@email.com).";
  return '';
}

// ---- which fields have a problem? Returns { fieldName: 'message' } for every one at once ----
function signinProblems(email, password) {
  const errors = {};
  const mail = emailProblem(email);
  if (mail) errors.email = mail;
  if (!password) errors.password = 'Password is required.';
  return errors;
}

function signupProblems({ first, last, email, password, confirm }, agree) {
  const errors = {};
  const firstErr = nameProblem(first, 'First name');
  const lastErr = nameProblem(last, 'Last name');
  const mailErr = emailProblem(email);
  if (firstErr) errors.first = firstErr;
  if (lastErr) errors.last = lastErr;
  if (mailErr) errors.email = mailErr;

  if (!password) errors.password = 'Password is required.';
  else if (password.length < 8) {
    const n = password.length;
    errors.password = `Password is too short: it has ${n} character${n === 1 ? '' : 's'} and at least 8 are needed.`;
  }

  if (!confirm) errors.confirm = 'Please repeat your password in the Confirm Password box.';
  else if (password && confirm !== password) errors.confirm = "The two passwords don't match.";

  if (!agree) errors.terms = 'You need to agree to the Terms and Privacy Notice before creating an account.';
  return errors;
}

// Supabase answers "Invalid login credentials" for BOTH a wrong email and a wrong password
// (on purpose, so strangers can't find out who has an account). To tell the two apart we ask a
// small database function, email_exists (sql/005_email_exists.sql). If it isn't installed we
// can't know which one is wrong, so we say so honestly and outline both boxes.
async function explainSigninError(error, email) {
  const code = error.code;
  const text = error.message ?? '';
  const invalid = code === 'invalid_credentials' || /invalid login credentials/i.test(text);

  if (!invalid) {
    const unverified = code === 'email_not_confirmed' || /email not confirmed/i.test(text);
    return { form: describeAuthError(error), unverified };
  }

  try {
    const { data, error: rpcError } = await supabase.rpc('email_exists', { p_email: email });
    if (!rpcError && data === false) return { email: 'Incorrect email.' };
    if (!rpcError && data === true) return { password: 'Incorrect password.' };
  } catch {
    // function missing or server unreachable: fall through to the generic message
  }
  return { form: 'Incorrect email or password.', email: true, password: true };
}

// Server problems while creating an account: put the message under the box it is about
function signupServerProblem(error) {
  const code = error.code;
  const text = error.message ?? '';
  const message = describeAuthError(error);
  if (['email_address_invalid', 'user_already_exists', 'email_exists'].includes(code) || /already (been )?registered/i.test(text)) {
    return { email: message };
  }
  if (code === 'weak_password') return { password: message };
  return { form: message };
}

// message under a field (nothing when `message` is empty or just an outline flag)
function FieldError({ id, message }) {
  if (!message || typeof message !== 'string') return null;
  return <p id={id} className="field-error show" role="alert">{message}</p>;
}

export default function Login() {
  usePageTitle('CebFlora — Sign In');
  const navigate = useNavigate();

  const [tab, setTab] = useState('signin'); // 'signin' | 'signup'
  const [submitting, setSubmitting] = useState(false);

  const [signin, setSignin] = useState({ email: '', password: '', errors: {}, unverified: false });
  const [signup, setSignup] = useState({
    first: '', last: '', email: '', password: '', confirm: '', errors: {}, codeSent: false,
  });

  const [agree, setagree] = useState(false);
  const [show, setshow] = useState(false);

  // typing in a box clears that box's red outline and message
  const editSignin = (name) => (e) =>
    setSignin((s) => ({ ...s, [name]: e.target.value, errors: { ...s.errors, [name]: undefined } }));
  const editSignup = (name) => (e) =>
    setSignup((s) => ({ ...s, [name]: e.target.value, errors: { ...s.errors, [name]: undefined } }));

  const acceptTerms = (value) => {
    setagree(value);
    if (value) setSignup((s) => ({ ...s, errors: { ...s.errors, terms: undefined } }));
  };

  // ---- SIGN IN ----
  const handleSignin = async (e) => {
    e.preventDefault();
    const email = signin.email.trim();
    const password = signin.password;

    const errors = signinProblems(email, password);
    if (Object.keys(errors).length > 0) {
      setSignin((s) => ({ ...s, errors, unverified: false }));
      requestAnimationFrame(() => document.getElementById(errors.email ? 'signin-email' : 'signin-password')?.focus());
      return;
    }

    setSignin((s) => ({ ...s, errors: {}, unverified: false }));
    setSubmitting(true);
    try {
      const { data: signInData, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        const { unverified, ...problems } = await explainSigninError(error, email);
        if (unverified) sessionStorage.setItem('pending_verification_email', email);
        setSignin((s) => ({ ...s, errors: problems, unverified: Boolean(unverified) }));
        const field = problems.email ? 'signin-email' : problems.password ? 'signin-password' : null;
        if (field) requestAnimationFrame(() => document.getElementById(field)?.focus());
        return;
      }
      // Admins land straight on the admin dashboard; everyone else on the normal one.
      let destination = '/dashboard';
      try {
        const userId = signInData?.user?.id;
        if (userId) {
          const { data: profileRow, error: profileError } = await supabase
            .from('profiles').select('role').eq('id', userId).maybeSingle();
          if (!profileError && String(profileRow?.role ?? '').trim().toLowerCase() === 'admin') {
            destination = '/admin/applications';
          }
        }
      } catch {
        // role lookup failed: fall back to the normal dashboard (an admin can still open /admin by hand)
      }
      navigate(destination);
    } catch (err) {
      setSignin((s) => ({ ...s, errors: { form: describeAuthError(err) } }));
    } finally {
      setSubmitting(false);
    }
  };

  // ---- CREATE ACCOUNT ----
  const handleSignup = async (e) => {
    e.preventDefault();

    const first = signup.first.trim();
    const last = signup.last.trim();
    const email = signup.email.trim();

    const errors = signupProblems({ first, last, email, password: signup.password, confirm: signup.confirm }, agree);
    if (Object.keys(errors).length > 0) {
      setSignup((s) => ({ ...s, errors, codeSent: false }));
      const firstBad = ['first', 'last', 'email', 'password', 'confirm', 'terms'].find((key) => errors[key]);
      requestAnimationFrame(() => document.getElementById(`signup-${firstBad}`)?.focus());
      return;
    }

    setSignup((s) => ({ ...s, errors: {}, codeSent: false }));
    setSubmitting(true);

    try {
      // Triggers Supabase email verification (if enabled); the handle_new_user()
      // trigger creates the matching row in `profiles` automatically.
      const { data, error } = await supabase.auth.signUp({
        email,
        password: signup.password,
        options: {
          data: {
            full_name: `${first} ${last}`,   // what the profiles table uses today
            first_name: first,
            last_name: last,
          },
        },
      });

      if (error) {
        // Supabase only allows one signup email per address every 60 seconds.
        // That means a code was ALREADY sent, so point the user to the code page.
        const cooldown =
          error.status === 429 ||
          error.code === 'over_email_send_rate_limit' ||
          /after \d+ seconds/i.test(error.message);

        if (cooldown) {
          sessionStorage.setItem('pending_verification_email', email);
          setSignup((s) => ({
            ...s,
            codeSent: true,
            errors: { form: 'A code was already sent to this email. Check your inbox, or wait a minute before trying again.' },
          }));
          return;
        }

        const problems = signupServerProblem(error);
        setSignup((s) => ({ ...s, errors: problems }));
        const field = ['email', 'password'].find((key) => problems[key]);
        if (field) requestAnimationFrame(() => document.getElementById(`signup-${field}`)?.focus());
        return;
      }

      // Email already has an account: Supabase returns a "user" with no identities
      if (data.user && data.user.identities?.length === 0) {
        setSignup((s) => ({ ...s, errors: { email: 'This email is already registered. Try signing in.' } }));
        requestAnimationFrame(() => document.getElementById('signup-email')?.focus());
        return;
      }

      // "Confirm email" ON  -> no session yet, user must verify first
      // "Confirm email" OFF -> session already set, they're logged in now
      if (data.session) {
        navigate('/dashboard');
      } else {
        sessionStorage.setItem('pending_verification_email', email);
        sessionStorage.setItem('verification_flow', 'signup');
        navigate('/verify-email');
      }
    } catch (err) {
      setSignup((s) => ({ ...s, errors: { form: describeAuthError(err) } }));
    } finally {
      setSubmitting(false);
    }
  };

  const se = signin.errors;
  const ue = signup.errors;

  return (
    <div className="auth-page">
      <Link to="/landing" className="return-home"> Return to Homepage</Link>

      <div className="auth-card">
        <Brand />

        <div className="auth-tabs">
          <button type="button" className={tab === 'signin' ? 'active' : ''} onClick={() => setTab('signin')}>
            Sign In
          </button>
          <button type="button" className={tab === 'signup' ? 'active' : ''} onClick={() => setTab('signup')}>
            Create account
          </button>
        </div>
        <div className={`auth-form auth-form--${tab}`} key={tab}>
        {tab === 'signin' ? (
          <>
            <form onSubmit={handleSignin} noValidate>
              <label htmlFor="signin-email">Email Address</label>
              <input
                type="email" id="signin-email" required placeholder="you@email.com"
                value={signin.email}
                aria-invalid={se.email ? 'true' : undefined}
                aria-describedby={typeof se.email === 'string' ? 'signin-email-error' : undefined}
                onChange={editSignin('email')}
              />
              <FieldError id="signin-email-error" message={se.email} />

              <label htmlFor="signin-password">Password</label>
              <input
                type="password" id="signin-password" required placeholder="••••••••"
                value={signin.password}
                aria-invalid={se.password ? 'true' : undefined}
                aria-describedby={typeof se.password === 'string' ? 'signin-password-error' : undefined}
                onChange={editSignin('password')}
              />
              <FieldError id="signin-password-error" message={se.password} />

              <FieldError id="signin-form-error" message={se.form} />
              {signin.unverified && (
                <p className="form-note"><Link to="/verify-email">Enter my verification code</Link></p>
              )}

              <button type="submit" className="btn btn-solid-yellow" disabled={submitting}>
                {submitting ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
            <p className="form-note">
              Forgot password? <Link to="/forgot-password">  Click Here</Link>
            </p>
          </>
        ) : (
          <>
            <form onSubmit={handleSignup} noValidate>
              <div className="name-row">
                <div>
                  <label htmlFor="signup-first">First Name</label>
                  <input
                    type="text" id="signup-first" required placeholder="Juan"
                    value={signup.first}
                    aria-invalid={ue.first ? 'true' : undefined}
                    aria-describedby={ue.first ? 'signup-first-error' : undefined}
                    onChange={editSignup('first')}
                  />
                  <FieldError id="signup-first-error" message={ue.first} />
                </div>
                <div>
                  <label htmlFor="signup-last">Last Name</label>
                  <input
                    type="text" id="signup-last" required placeholder="Dela Cruz"
                    value={signup.last}
                    aria-invalid={ue.last ? 'true' : undefined}
                    aria-describedby={ue.last ? 'signup-last-error' : undefined}
                    onChange={editSignup('last')}
                  />
                  <FieldError id="signup-last-error" message={ue.last} />
                </div>
              </div>

              <label htmlFor="signup-email">Email Address</label>
              <input
                type="email" id="signup-email" required placeholder="you@email.com"
                value={signup.email}
                aria-invalid={ue.email ? 'true' : undefined}
                aria-describedby={ue.email ? 'signup-email-error' : undefined}
                onChange={editSignup('email')}
              />
              <FieldError id="signup-email-error" message={ue.email} />

              <label htmlFor="signup-password">Password</label>
              <input
                type="password" id="signup-password" required minLength={8} placeholder="At least 8 characters"
                value={signup.password}
                aria-invalid={ue.password ? 'true' : undefined}
                aria-describedby={ue.password ? 'signup-password-error' : undefined}
                onChange={editSignup('password')}
              />
              <FieldError id="signup-password-error" message={ue.password} />

              <label htmlFor="signup-confirm">Confirm Password</label>
              <input
                type="password" id="signup-confirm" required placeholder="Repeat password"
                value={signup.confirm}
                aria-invalid={ue.confirm ? 'true' : undefined}
                aria-describedby={ue.confirm ? 'signup-confirm-error' : undefined}
                onChange={editSignup('confirm')}
              />
              <FieldError id="signup-confirm-error" message={ue.confirm} />

              <div className="checkbox-row">
                <input
                  type="checkbox" id="signup-terms" required style={{ marginTop: 3 }}
                  checked={agree}
                  aria-invalid={ue.terms ? 'true' : undefined}
                  aria-describedby={ue.terms ? 'signup-terms-error' : undefined}
                  onChange={(e) => acceptTerms(e.target.checked)}
                />
                <label style={{ margin: 0, fontWeight: 400 }}>
                  I agree to the{' '}
                  <a href="#" onClick={(e) => { e.preventDefault(); setshow(true); }}>Terms and Privacy Notice</a>.
                </label>
              </div>
              <FieldError id="signup-terms-error" message={ue.terms} />

              <div className={`popup${show ? ' open-popup' : ''}`}>
                <h2> CebFlora Terms & Conditions</h2>
                <h3>Members must provide accurate information,
                  respect the work of curators, and use plant records for learning, research, and conservation only.
                  Collecting or harming protected species based on information from the platform is strictly prohibited.
                  ------update later</h3>
                <button type="button" onClick={() => { acceptTerms(true); setshow(false); }}> I agree </button>
              </div>

              <FieldError id="signup-form-error" message={ue.form} />
              {signup.codeSent && (
                <p className="form-note"><Link to="/verify-email">I already have a code</Link></p>
              )}

              <button type="submit" className="btn btn-solid-yellow" disabled={submitting}>
                {submitting ? 'Creating account…' : 'Create account'}
              </button>
            </form>
          </>
        )}
        </div>
      </div>
    </div>
  );
}
