// src/lib/errors.js
// Turns Supabase / network errors into specific messages a person can act on.

const NETWORK_RE = /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_internet_disconnected/i;

export const NETWORK_MESSAGE =
  "Can't reach the server. Check your internet connection and try again. " +
  'If your connection is fine, the server may be down.';

export function isNetworkError(error) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (!error) return false;
  // supabase-js auth: status 0 = request never got an answer, 5xx = server answered with a failure
  if (error.name === 'AuthRetryableFetchError') return !error.status;
  return NETWORK_RE.test(String(error.message ?? error));
}

/**
 * Errors from database queries (PostgREST) or anything else that is not login-related.
 * @param error  the error object
 * @param doing  what was being attempted, as a phrase: 'searching plants', 'loading plants'
 * @param status optional HTTP status (postgrest returns it next to `error`)
 */
export function describeError(error, doing = 'completing the request', status) {
  if (!error) return `Something went wrong while ${doing}, but no reason was given.`;
  if (isNetworkError(error)) return NETWORK_MESSAGE;

  const code = String(error.code ?? '');
  const http = status ?? error.status;
  const msg = error.message || String(error);

  if (code === 'PGRST301' || code === 'PGRST303' || /jwt/i.test(msg)) {
    return 'Your session has expired. Please log out and log in again.';
  }
  if (code === '57014' || /timeout|timed out/i.test(msg)) {
    return `The server took too long to respond while ${doing}. Please try again.`;
  }
  if (code === '42501' || http === 401 || http === 403) {
    return `You don't have permission to do this (${msg}). If you think you should, contact an admin.`;
  }
  if (['42P01', 'PGRST205', 'PGRST204', '42703'].includes(code)) {
    return `The database is missing something this page needs (${msg}). This is a setup problem, not something you did wrong.`;
  }
  if (http >= 500) {
    return `The server ran into a problem while ${doing} (error ${http}). Please try again in a moment.`;
  }
  return `Something went wrong while ${doing}: ${msg}`;
}

/** Errors from supabase.auth.* calls (sign in, sign up, etc.). */
export function describeAuthError(error) {
  if (!error) return 'Something went wrong, but no reason was given.';
  if (isNetworkError(error)) return NETWORK_MESSAGE;

  const msg = error.message ?? '';
  let code = error.code;
  // older supabase-js versions do not set `code`, so also look at the text
  if (!code) {
    if (/invalid login credentials/i.test(msg)) code = 'invalid_credentials';
    else if (/email not confirmed/i.test(msg)) code = 'email_not_confirmed';
    else if (/already registered|already been registered/i.test(msg)) code = 'user_already_exists';
    else if (/rate limit|after \d+ seconds/i.test(msg)) code = 'over_request_rate_limit';
  }

  switch (code) {
    case 'invalid_credentials':
      return 'Incorrect email or password.';
    case 'email_not_confirmed':
      return "This email hasn't been verified yet. Check your inbox for the verification message first.";
    case 'user_banned':
      return 'This account has been suspended. Please contact support.';
    case 'user_not_found':
      return 'No account found with that email address.';
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return 'Too many attempts in a short time. Please wait a few minutes and try again.';
    case 'user_already_exists':
    case 'email_exists':
      return 'This email is already registered. Try signing in.';
    case 'email_address_invalid':
      return "That email address isn't accepted. Check it for typos or use a different one.";
    case 'signup_disabled':
      return 'New sign-ups are currently turned off.';
    case 'same_password':
      return 'The new password must be different from the old one.';
    case 'weak_password': {
      const reasons = error.reasons ?? [];
      const bits = [];
      if (reasons.includes('length')) bits.push('too short');
      if (reasons.includes('characters')) bits.push('needs a mix of letters, numbers or symbols');
      if (reasons.includes('pwned')) bits.push('found in known data breaches');
      return `That password is too weak${bits.length ? ` (${bits.join('; ')})` : ''}. Choose a stronger one.`;
    }
    default:
      break;
  }

  if (error.status >= 500) {
    return `The server ran into a problem (error ${error.status}). Please try again in a moment.`;
  }
  return msg || 'Something went wrong. Please try again.';
}
