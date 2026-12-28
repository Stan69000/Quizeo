/**
 * OpenID Connect sign-in for hosts (Authentik), authorization code flow + PKCE.
 *
 * The ID token comes straight from the provider over TLS, in exchange for the
 * client secret: OpenID Connect Core 3.1.3.7 then allows skipping its signature.
 */

const crypto = require('crypto');

const COOKIE = 'quizeo_oidc';
const LOGIN_TTL_S = 10 * 60;
const random = () => crypto.randomBytes(32).toString('base64url');
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('base64url');

class LoginError extends Error {
  constructor(code, detail) { super(detail || code); this.code = code; }
}

function createOidc({ issuer, clientId, clientSecret, group, publicUrl }) {
  const redirectUri = `${publicUrl}/auth/callback`;
  let discovery = null;

  function discover() {
    if (!discovery) {
      discovery = fetch(`${issuer.replace(/\/$/, '')}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(8000) })
        .then(async (res) => {
          if (!res.ok) throw new Error(`discovery answered ${res.status}`);
          const config = await res.json();
          if (config.issuer !== issuer) throw new Error(`unexpected issuer ${config.issuer}`);
          return config;
        });
      discovery.catch(() => { discovery = null; });
    }
    return discovery;
  }

  const cookie = (value, maxAge) =>
    // Lax: the browser comes back from another site with it.
    `${COOKIE}=${value}; Path=/auth; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${publicUrl.startsWith('https:') ? '; Secure' : ''}`;

  return {
    clearCookie: cookie('', 0),

    /** Where to send the browser, and the cookie tying the answer to it. */
    async start() {
      const { authorization_endpoint: endpoint } = await discover();
      const [state, nonce, verifier] = [random(), random(), random()];
      const url = new URL(endpoint);
      url.search = new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        redirect_uri: redirectUri,
        scope: 'openid profile',
        state,
        nonce,
        code_challenge: sha256(verifier),
        code_challenge_method: 'S256',
      });
      return { url: url.href, cookie: cookie([state, nonce, verifier].join('.'), LOGIN_TTL_S) };
    },

    /** Resolves when the visitor may host, throws a LoginError otherwise. */
    async finish(req, params) {
      const saved = (req.headers.cookie || '').split(';').map((c) => c.trim())
        .find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || '';
      const [state, nonce, verifier] = saved.split('.');
      if (!verifier || params.get('state') !== state) throw new LoginError('EXPIRED');
      if (!params.get('code')) throw new LoginError('REFUSED', params.get('error'));

      const { token_endpoint: endpoint } = await discover();
      const res = await fetch(endpoint, {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: params.get('code'),
          redirect_uri: redirectUri,
          client_id: clientId,
          client_secret: clientSecret,
          code_verifier: verifier,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(`token endpoint answered ${res.status}`);
      const { id_token: idToken } = await res.json();
      const claims = JSON.parse(Buffer.from(String(idToken).split('.')[1] || '', 'base64url').toString());

      if (claims.iss !== issuer || ![].concat(claims.aud).includes(clientId)
        || claims.nonce !== nonce || !(claims.exp * 1000 > Date.now())) throw new Error('invalid ID token');
      if (!Array.isArray(claims.groups) || !claims.groups.includes(group)) throw new LoginError('NOT_ALLOWED');
    },
  };
}

module.exports = { createOidc, LoginError };
