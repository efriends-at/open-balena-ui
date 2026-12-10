// balena CLI web login: `balena login --web` starts a local server on 127.0.0.1:<port>/auth and opens
// <dashboardUrl>/login/cli/<callback>, where <callback> is encodeURIComponent(url) with every '%'
// escaped once more (%25). The dashboard POSTs the user's session token as form field `token` to
// that callback. The token must never go anywhere but the user's own machine, so only loopback
// http callbacks on /auth are accepted.

export const CLI_LOGIN_PREFIX = '/login/cli/';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

const decodeOnce = (value: string): string | null => {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
};

/** The CLI's callback URL from a /login/cli/<callback> path, or null if it is missing or not allowed. */
export const parseCliCallback = (pathname: string): URL | null => {
  const start = pathname.indexOf(CLI_LOGIN_PREFIX);
  if (start !== 0) {
    return null;
  }
  // The router or the browser may already have decoded one level: decode until no escapes remain.
  let raw: string | null = pathname.slice(CLI_LOGIN_PREFIX.length).replace(/\/+$/, '');
  for (let i = 0; i < 3 && raw && raw.includes('%'); i++) {
    raw = decodeOnce(raw);
  }
  if (!raw || raw.includes('%')) {
    return null;
  }
  return allowedCliCallback(raw);
};

export const allowedCliCallback = (value: string): URL | null => {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' || !LOOPBACK_HOSTS.has(url.hostname)) {
    return null;
  }
  if (url.username || url.password || url.pathname !== '/auth' || url.search || url.hash) {
    return null;
  }
  return url;
};

/** True if a JWT's exp claim (seconds) is in the past, with a minute of slack. */
export const isTokenExpired = (exp: number | undefined, nowMs: number = Date.now()): boolean =>
  typeof exp === 'number' && exp * 1000 <= nowMs + 60_000;
