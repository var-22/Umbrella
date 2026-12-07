// Security for running on the internet: browser security headers and limits on how fast
// one computer can try passwords or call the API. No extra packages needed.
import crypto from 'node:crypto';
import fs from 'node:fs';

export const isProd = process.env.NODE_ENV === 'production';

// ---- security headers ----
// The page has one small inline <script> (the phone zoom fix in index.html). Allow exactly that
// script by its hash instead of allowing every inline script.
function inlineScriptHashes(indexHtml) {
  try {
    const html = fs.readFileSync(indexHtml, 'utf8');
    return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
      .map((m) => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`);
  } catch {
    return [];
  }
}

export function securityHeaders(indexHtml) {
  const scripts = ["'self'", ...inlineScriptHashes(indexHtml)].join(' ');
  const csp = [
    "default-src 'self'",
    `script-src ${scripts}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  const cspHttps = `${csp}; upgrade-insecure-requests`;

  return (req, res, next) => {
    res.setHeader('Content-Security-Policy', req.secure ? cspHttps : csp);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (isProd && req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    // API answers hold private data: never keep them in a shared cache
    if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
    next();
  };
}

// ---- rate limiting (in memory; one app container) ----
// limiter({ windowMs, max, key }) counts requests per key in a sliding window.
export function limiter({ windowMs, max, key = (req) => req.ip, message = 'Too many requests. Please wait a minute and try again.' }) {
  const hits = new Map(); // key -> [timestamps]
  setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [k, list] of hits) {
      const kept = list.filter((t) => t > cutoff);
      kept.length ? hits.set(k, kept) : hits.delete(k);
    }
  }, Math.min(windowMs, 60_000)).unref();

  const mw = (req, res, next) => {
    const k = key(req);
    const now = Date.now();
    const list = (hits.get(k) || []).filter((t) => t > now - windowMs);
    if (list.length >= max) {
      const retry = Math.ceil((list[0] + windowMs - now) / 1000);
      res.setHeader('Retry-After', String(Math.max(retry, 1)));
      return res.status(429).json({ error: message });
    }
    list.push(now);
    hits.set(k, list);
    next();
  };
  mw.reset = (k) => hits.delete(k);
  return mw;
}

// Password guessing: 10 tries per 15 minutes from one computer, and 10 per 15 minutes on one account
// (from anywhere). A correct login clears that computer's and that account's count.
const FIFTEEN_MIN = 15 * 60 * 1000;
const loginMsg = 'Too many sign-in attempts. Please wait 15 minutes and try again.';
const loginKey = (req) => `acct:${String(req.body?.login || '').trim().toLowerCase()}`;
export const loginByIp = limiter({ windowMs: FIFTEEN_MIN, max: 10, message: loginMsg });
export const loginByAccount = limiter({ windowMs: FIFTEEN_MIN, max: 10, key: loginKey, message: loginMsg });
export function loginSucceeded(req) {
  loginByIp.reset(req.ip);
  loginByAccount.reset(loginKey(req));
}

// General API: 600 requests a minute per computer (the app polls the live view every second or so)
export const apiLimiter = limiter({ windowMs: 60_000, max: 600 });

// ---- passwords ----
export const MIN_PASSWORD = 8;
const COMMON = new Set(['password', 'password1', '12345678', '123456789', '1234567890', 'admin123', 'admin1234', 'teacher123', 'qwerty123', 'school123', 'welcome1', 'iloveyou']);
export function passwordProblem(pw) {
  const s = String(pw || '');
  if (s.length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters`;
  if (s.length > 200) return 'Password is too long';
  if (COMMON.has(s.toLowerCase())) return 'That password is too easy to guess. Choose another one.';
  return null;
}

// ---- sessions ----
// A sign-in lasts SESSION_DAYS (default 30) since it was last used; unused sign-ins are removed.
export const SESSION_DAYS = Math.max(1, Number(process.env.SESSION_DAYS) || 30);
