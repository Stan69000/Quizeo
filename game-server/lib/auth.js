/**
 * Host access: creating a game and calling Deezer require a session, opened
 * with Authentik (see oidc.js) or with a shared code.
 * Players never need it, they only use the room PIN.
 */

const crypto = require('crypto');

const COOKIE = 'quizeo_host';
const CODE_SESSION_S = 30 * 24 * 60 * 60;
// Short, so that leaving the Authentik group takes effect.
const SSO_SESSION_S = 12 * 60 * 60;

/** `secret` signs the sessions: changing it signs everybody out. */
function createAuth({ hostCode, secret }) {
  const key = crypto.createHash('sha256').update(`quizeo:${secret}`).digest();
  const sign = (value) => crypto.createHmac('sha256', key).update(value).digest('hex');
  const same = (a, b) => {
    const [x, y] = [a, b].map((v) => crypto.createHash('sha256').update(String(v)).digest());
    return crypto.timingSafeEqual(x, y);
  };

  return {
    required: Boolean(secret),

    isHost(req) {
      if (!secret) return true;
      const cookie = (req.headers.cookie || '').split(';').map((c) => c.trim())
        .find((c) => c.startsWith(`${COOKIE}=`));
      const [expires, signature] = (cookie?.slice(COOKIE.length + 1) || '').split('.');
      return Boolean(signature) && Number(expires) > Date.now() && same(signature, sign(expires));
    },

    checkCode: (code) => Boolean(hostCode) && same(code, hostCode),

    cookie(secure, maxAge = CODE_SESSION_S) {
      const expires = String(Date.now() + maxAge * 1000);
      return `${COOKIE}=${expires}.${sign(expires)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
    },
  };
}

/** Counts events per key per one-minute window. The same `what` twice counts once: a wrong code is checked as it is typed, then again on joining. */
function createLimiter(max) {
  const hits = new Map();
  setInterval(() => hits.clear(), 60_000).unref();
  return {
    blocked: (key) => (hits.get(key)?.size || 0) >= max,
    hit: (key, what = Symbol('event')) => {
      if (!hits.has(key)) hits.set(key, new Set());
      hits.get(key).add(what);
    },
  };
}

module.exports = { createAuth, createLimiter, SSO_SESSION_S };
