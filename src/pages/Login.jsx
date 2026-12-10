import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { describeAuthError } from '../lib/errors';
import Brand from '../components/Brand';
import PasswordInput from '../components/PasswordInput';
import usePageTitle from '../lib/usePageTitle';
import PageLoader from '../components/PageLoader';
import usePageLoading from '../lib/usePageLoading';
import '../styles/style.css';
import '../styles/auth.css';

// Shown when someone tries to sign in but has no account yet.
const NO_ACCOUNT = 'You have no account yet. Create one.';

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
    if (!rpcError && data === false) return { email: NO_ACCOUNT };
    if (!rpcError && data === true) return { password: 'Incorrect password.' };
  } catch {
    // function missing or server unreachable: fall through to the generic message
  }
  return { form: 'Incorrect email or password.', email: true, password: true };
}

// Admins land straight on the admin dashboard; everyone else on the normal one.
async function destinationFor(userId) {
  let destination = '/dashboard';
  try {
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
  return destination;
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

// One numbered part of the Terms / Privacy text.
function TermsSection({ n, title, children }) {
  return (
    <section className="terms-section">
      <h4><span className="terms-num" aria-hidden="true">{n}</span>{title}</h4>
      {children}
    </section>
  );
}

// Like FieldError, but the "no account yet" message gets a button that opens the Create account tab.
function ErrorLine({ id, message, onCreate }) {
  if (message === NO_ACCOUNT) {
    return (
      <p id={id} className="field-error show" role="alert">
        You have no account yet.{' '}
        <button type="button" className="link-btn" onClick={onCreate}>Create one</button>.
      </p>
    );
  }
  return <FieldError id={id} message={message} />;
}

export default function Login() {
  usePageTitle('CebFlora — Sign In');
  const loading = usePageLoading();
  const navigate = useNavigate();

  const [tab, setTab] = useState('signin'); // 'signin' | 'signup'
  const [submitting, setSubmitting] = useState(false);

  const [signin, setSignin] = useState({ email: '', password: '', errors: {}, unverified: false });
  const [signup, setSignup] = useState({
    first: '', last: '', email: '', password: '', confirm: '', errors: {}, codeSent: false,
  });

  const [agree, setagree] = useState(false);
  const [show, setshow] = useState(false);
  const [termsTab, setTermsTab] = useState('terms'); // 'terms' | 'privacy'
  const [termsProgress, setTermsProgress] = useState(0); // how far down the notice has been read (0 to 1)
  const termsDialogRef = useRef(null);
  const termsBodyRef = useRef(null);
  const termsCloseRef = useRef(null);

  // While the Terms window is open: Esc closes it, Tab stays inside it, the page behind does not scroll,
  // and focus goes back to the link that opened it afterwards.
  useEffect(() => {
    if (!show) return undefined;
    const opener = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => termsCloseRef.current?.focus());

    const onKey = (e) => {
      if (e.key === 'Escape') {
        setshow(false);
        return;
      }
      if (e.key !== 'Tab' || !termsDialogRef.current) return;
      const items = termsDialogRef.current.querySelectorAll('button:not([disabled]), [tabindex="0"]');
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      if (opener && typeof opener.focus === 'function') opener.focus();
    };
  }, [show]);

  const chooseTermsTab = (name) => {
    setTermsTab(name);
    setTermsProgress(0);
    if (termsBodyRef.current) termsBodyRef.current.scrollTop = 0;
  };
  const onTermsScroll = (e) => {
    const el = e.currentTarget;
    const max = el.scrollHeight - el.clientHeight;
    setTermsProgress(max > 0 ? Math.min(1, el.scrollTop / max) : 1);
  };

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
      navigate(await destinationFor(signInData?.user?.id));
    } catch (err) {
      setSignin((s) => ({ ...s, errors: { form: describeAuthError(err) } }));
    } finally {
      setSubmitting(false);
    }
  };

  // "Create one" in the no-account message: open the Create account tab with the email already typed in
  const goToSignup = () => {
    const typed = signin.email.trim();
    setSignup((s) => ({ ...s, email: s.email || typed }));
    setTab('signup');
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

  // every hook is above this line, so it is safe to return early here
  if (loading) return <PageLoader brand tabs fields={2} />;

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
              <ErrorLine id="signin-email-error" message={se.email} onCreate={goToSignup} />

              <label htmlFor="signin-password">Password</label>
              <PasswordInput
                id="signin-password" required placeholder="••••••••"
                value={signin.password}
                aria-invalid={se.password ? 'true' : undefined}
                aria-describedby={typeof se.password === 'string' ? 'signin-password-error' : undefined}
                onChange={editSignin('password')}
              />
              <FieldError id="signin-password-error" message={se.password} />

              <ErrorLine id="signin-form-error" message={se.form} onCreate={goToSignup} />
              {signin.unverified && (
                <p className="form-note"><Link to="/verify-email">Enter my verification code</Link></p>
              )}

              <button type="submit" className="btn btn-solid-yellow" disabled={submitting}>
                {submitting ? 'Signing in…' : 'Sign in'}
              </button>
            </form>

            <p className="form-note">
              Forgot password? <Link
                to="/forgot-password"
                onClick={() => {
                  try {
                    sessionStorage.setItem('password_reset_origin', 'login');
                    sessionStorage.removeItem('reset_from_account');
                  } catch { /* ignore */ }
                }}
              >  Click Here</Link>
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
              <PasswordInput
                id="signup-password" required minLength={8} placeholder="At least 8 characters"
                value={signup.password}
                aria-invalid={ue.password ? 'true' : undefined}
                aria-describedby={ue.password ? 'signup-password-error' : undefined}
                onChange={editSignup('password')}
              />
              <FieldError id="signup-password-error" message={ue.password} />

              <label htmlFor="signup-confirm">Confirm Password</label>
              <PasswordInput
                id="signup-confirm" required placeholder="Repeat password"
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

              {createPortal(
                <div
                  className={`terms-overlay${show ? ' open' : ''}`}
                  onMouseDown={(e) => { if (e.target === e.currentTarget) setshow(false); }}
                >
                  <div
                    className="terms-dialog"
                    ref={termsDialogRef}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="terms-title"
                  >
                    <header className="terms-head">
                      <div>
                        <h2 id="terms-title">Terms and Privacy Notice</h2>
                        <p className="terms-updated">CebFlora · Last updated December 10, 2026</p>
                      </div>
                      <button
                        type="button"
                        className="terms-x"
                        ref={termsCloseRef}
                        aria-label="Close"
                        onClick={() => setshow(false)}
                      >
                        <X size={18} aria-hidden="true" />
                      </button>
                    </header>

                    <div className="terms-tabs" role="tablist" aria-label="Terms and Privacy Notice">
                      <button
                        type="button" role="tab" id="terms-tab-terms"
                        aria-selected={termsTab === 'terms'} aria-controls="terms-panel"
                        className={termsTab === 'terms' ? 'active' : ''}
                        onClick={() => chooseTermsTab('terms')}
                      >
                        Terms of Use
                      </button>
                      <button
                        type="button" role="tab" id="terms-tab-privacy"
                        aria-selected={termsTab === 'privacy'} aria-controls="terms-panel"
                        className={termsTab === 'privacy' ? 'active' : ''}
                        onClick={() => chooseTermsTab('privacy')}
                      >
                        Privacy Notice
                      </button>
                    </div>
                    <div className="terms-progress" aria-hidden="true">
                      <span style={{ transform: `scaleX(${termsProgress})` }} />
                    </div>

                    <div
                      className="terms-body"
                      id="terms-panel"
                      role="tabpanel"
                      aria-labelledby={`terms-tab-${termsTab}`}
                      ref={termsBodyRef}
                      tabIndex={0}
                      onScroll={onTermsScroll}
                    >
                      {termsTab === 'terms' ? (
                        <div className="terms-content" key="terms">
                          <p className="terms-summary">
                            <strong>In short:</strong> use CebFlora for learning and conservation, keep your
                            account details honest, and never collect or harm protected species.
                          </p>
                          <p>
                            CebFlora is a Cebu-based local web herbarium. Members browse and save plant records,
                            and verified curators create and maintain them. By creating an account you agree to
                            these Terms of Use and to the Privacy Notice.
                          </p>

                          <TermsSection n="1" title="Your account">
                            <ul>
                              <li>Give accurate information, including your real name and a working email address.</li>
                              <li>Keep your password private. You are responsible for what happens on your account.</li>
                              <li>You can delete your account at any time from the Account page.</li>
                            </ul>
                          </TermsSection>

                          <TermsSection n="2" title="Using plant records">
                            <ul>
                              <li>Plant records are for learning, research and conservation only.</li>
                              <li>
                                Records are not medical, safety or identification advice. Some plants are poisonous
                                or harmful. Do not eat, use as medicine, or handle a plant based only on what you
                                read here.
                              </li>
                              <li>We work to keep records accurate, but we cannot promise they are complete or free of errors.</li>
                            </ul>
                          </TermsSection>

                          <TermsSection n="3" title="Protected species">
                            <p>
                              Collecting, disturbing, trading or harming protected or threatened species, using
                              information from CebFlora, is strictly prohibited. Follow Philippine wildlife laws,
                              including Republic Act No. 9147, and get the permits the law requires.
                            </p>
                          </TermsSection>

                          <TermsSection n="4" title="Curators">
                            <ul>
                              <li>
                                Curator status is given only after the developers review your application and your
                                proof of qualification.
                              </li>
                              <li>
                                Curators must keep the records they create or edit accurate, respect the work of
                                other curators, and only upload content they have the right to share.
                              </li>
                              <li>Curator rights can be removed if these terms are broken.</li>
                            </ul>
                          </TermsSection>

                          <TermsSection n="5" title="Respect and safety">
                            <p>
                              Do not harass others, pretend to be someone else, post spam, or try to break or misuse
                              the platform. You can report a problem through Help &amp; Safety in the account menu.
                            </p>
                          </TermsSection>

                          <TermsSection n="6" title="Content you submit">
                            <p>
                              You keep ownership of the photos, text and records you submit. You allow CebFlora to
                              display them on the platform for its educational purpose.
                            </p>
                          </TermsSection>

                          <TermsSection n="7" title="Changes and enforcement">
                            <p>
                              We may suspend accounts or remove content that breaks these terms. We may update these
                              terms and this notice. The date at the top shows the latest version, and continuing to
                              use CebFlora means you accept the update.
                            </p>
                          </TermsSection>
                        </div>
                      ) : (
                        <div className="terms-content" key="privacy">
                          <p className="terms-summary">
                            <strong>In short:</strong> we collect only what we need to run your account, your proof
                            documents stay private, and we never sell your information.
                          </p>

                          <TermsSection n="1" title="What we collect">
                            <ul>
                              <li>
                                <strong>Account details:</strong> your first and last name, email address and password.
                                Your password is handled by our sign-in service, and we never see it in plain text.
                              </li>
                              <li>
                                <strong>Profile:</strong> an optional profile photo and the About text you write.
                              </li>
                              <li>
                                <strong>Activity:</strong> plants you save, plants you recently opened, and your notifications.
                              </li>
                              <li>
                                <strong>Curator applications:</strong> your name, affiliation, and the proof document you
                                upload (such as an ID, certificate, or school or employment letter).
                              </li>
                            </ul>
                          </TermsSection>

                          <TermsSection n="2" title="How we use it">
                            <ul>
                              <li>To create and run your account and keep you signed in.</li>
                              <li>To show your saved and recently viewed plants and your notifications.</li>
                              <li>To review curator applications and tell you the result by email or notification.</li>
                              <li>To send codes for email verification and password resets.</li>
                              <li>To keep the platform safe and handle reports.</li>
                            </ul>
                          </TermsSection>

                          <TermsSection n="3" title="Who can see it">
                            <ul>
                              <li>
                                Your proof documents are private. Only the developers reviewing your application can see them.
                              </li>
                              <li>
                                Parts of your profile, such as your name, photo, About text, role, saved plants and
                                activity, may be visible to other members on Community pages. A curator’s affiliation
                                and verified badge are shown too.
                              </li>
                              <li>We do not sell your personal information.</li>
                              <li>
                                We share it only with the services that run CebFlora (database, file storage, sign-in
                                and email delivery), or when the law requires it.
                              </li>
                            </ul>
                          </TermsSection>

                          <TermsSection n="4" title="How long we keep it">
                            <p>
                              We keep your information while your account is active. If you delete your account, your
                              profile, bookmarks and curator applications are permanently deleted.
                            </p>
                          </TermsSection>

                          <TermsSection n="5" title="Cookies and browser storage">
                            <p>
                              We use your browser’s storage only to keep you signed in and to remember simple choices
                              while you use the site.
                            </p>
                          </TermsSection>

                          <TermsSection n="6" title="Your rights">
                            <p>
                              Under the Data Privacy Act of 2012 (Republic Act No. 10173) you may ask to see, correct,
                              or delete your personal data, object to how it is used, or withdraw your consent. You may
                              also file a complaint with the National Privacy Commission. To make a request or ask a
                              question, use Help &amp; Safety in the account menu.
                            </p>
                          </TermsSection>
                        </div>
                      )}
                    </div>

                    <footer className="terms-foot">
                      <button type="button" className="terms-btn terms-btn-ghost" onClick={() => setshow(false)}>
                        Close
                      </button>
                      <button
                        type="button"
                        className="terms-btn terms-btn-solid"
                        onClick={() => { acceptTerms(true); setshow(false); }}
                      >
                        I agree
                      </button>
                    </footer>
                  </div>
                </div>,
                document.body,
              )}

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