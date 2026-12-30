/**
 * Quizeo web server.
 *
 *   /        phone page: join a game with a PIN
 *   /hote    host app (the React build), protected by HOST_CODE
 *   /demo    robots playing a few games, for anybody (the React build)
 *   /animateur  controls for the host's phone, opened by QR code
 *   /score   score shared by QR code, /profil progress of one player
 *   /auth/*  sign-in with Authentik, when configured
 *   /api/*   Deezer and enrichment, replacing the Tauri commands
 *   /ws      multiplayer rooms
 *
 * Environment:
 *   PORT         default 3010
 *   HOST_CODE    code asked to hosts
 *   OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_GROUP
 *                sign-in with Authentik, for members of the group; needs PUBLIC_URL.
 *                HOST_CODE then becomes a backup, on /hote?secours=1
 *                In production, one of the two is mandatory.
 *   DATA_DIR     where reports, corrections and profiles are kept, default ./data
 *   PUBLIC_URL   address shown to players, e.g. https://quiz.example.org
 *   TRUST_PROXY  "1" behind a reverse proxy that sets X-Forwarded-For
 */

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { WebSocketServer } = require('ws');
const { createAuth, createLimiter, SSO_SESSION_S } = require('./lib/auth');
const { getPlaylist, searchPlaylists, getPreviewUrl } = require('./lib/deezer');
const { getEnrichment } = require('./lib/enrichment');
const { findFilms, rememberIn } = require('./lib/films');
const { createProfiles } = require('./lib/profiles');
const { createOidc, LoginError } = require('./lib/oidc');
const { createDecks } = require('./lib/questions');
const { createReports } = require('./lib/reports');
const { connectHost, guestNames, connectPlayer, connectRemote, connectVisitor, reject, MAX_PLAYERS, roomCount, onReport, onGameOver, onDraw } = require('./lib/rooms');

const PORT = Number(process.env.PORT) || 3010;
const HOST_CODE = process.env.HOST_CODE || '';
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const PLAYER_DIR = path.join(__dirname, 'public');
const HOST_DIR = process.env.HOST_DIR || path.join(__dirname, '..', 'dist');

const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
const { OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_GROUP } = process.env;
const oidcSettings = [OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_GROUP];

function refuseToStart(reason) {
  console.error(`[quizeo] ${reason}`);
  process.exit(1);
}
// Half a configuration must not silently leave the host page open.
if (oidcSettings.some(Boolean) && !(oidcSettings.every(Boolean) && PUBLIC_URL)) {
  refuseToStart('OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET, OIDC_GROUP and PUBLIC_URL go together');
}
const MIN_CODE = process.env.NODE_ENV === 'production' ? 16 : 6;
if (HOST_CODE && HOST_CODE.length < MIN_CODE) refuseToStart(`HOST_CODE needs ${MIN_CODE} characters or more`);
if (process.env.NODE_ENV === 'production' && !HOST_CODE && !OIDC_ISSUER) {
  refuseToStart('HOST_CODE or the OIDC settings are required in production');
}

const oidc = OIDC_ISSUER ? createOidc({
  issuer: OIDC_ISSUER, clientId: OIDC_CLIENT_ID, clientSecret: OIDC_CLIENT_SECRET, group: OIDC_GROUP, publicUrl: PUBLIC_URL,
}) : null;
const auth = createAuth({ hostCode: HOST_CODE, secret: `${HOST_CODE}${OIDC_CLIENT_SECRET || ''}` });
const failedLogins = createLimiter(5);
// A whole party can share one public IP and look at its progress at the same time.
const profileRequests = createLimiter(3 * MAX_PLAYERS);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const reports = createReports(DATA_DIR);
const profiles = createProfiles(DATA_DIR);
rememberIn(DATA_DIR);
onDraw(createDecks(DATA_DIR));
onGameOver((game) => {
  const results = game.results.map(({ key, ...r }) => ({ ...r, id: profiles.idOf(key) })).filter((r) => r.id);
  if (results.length) profiles.record({ ...game, results }).catch((err) => console.error(`[quizeo] profiles: ${err.message}`));
});
onReport((track, kind) => reports.add(track, kind).catch((err) => console.error(`[quizeo] report: ${err.message}`)));

const MAX_SOCKETS = 1000;
/** Per address: a full room behind one connection, with some margin. Nobody may take every seat. */
const MAX_SOCKETS_PER_IP = 200;
const socketsOf = new Map();
/** Per address and per minute: a hundred phones that lose the Wi-Fi may try several times. */
const openings = createLimiter(600);
const MAX_MESSAGES_PER_S = 20;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "img-src 'self' data: https://*.dzcdn.net https://api.deezer.com https://thumb.wikimedia.org https://upload.wikimedia.org",
    "media-src 'self' https://*.dzcdn.net",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "connect-src 'self' ws: wss:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex',
  ...(PUBLIC_URL.startsWith('https:') && { 'Strict-Transport-Security': 'max-age=31536000' }),
};

/** For the only two pages that ours may show in a frame. */
const FRAMED_HEADERS = {
  'Content-Security-Policy': SECURITY_HEADERS['Content-Security-Policy'].replace("frame-ancestors 'none'", "frame-ancestors 'self'"),
};

function clientIp(req) {
  // The proxy appends the address it saw, so only the last entry can be trusted.
  const forwarded = TRUST_PROXY && req.headers['x-forwarded-for'];
  return forwarded ? forwarded.split(',').pop().trim() : req.socket.remoteAddress;
}

const isHttps = (req) => TRUST_PROXY && req.headers['x-forwarded-proto'] === 'https';

/** Address for the phones. On a laptop, "localhost" is useless to them: use the LAN IP. */
function joinUrl(req) {
  if (PUBLIC_URL) return PUBLIC_URL;
  const host = req.headers.host || `localhost:${PORT}`;
  if (/^(localhost|127\.0\.0\.1)(:|$)/.test(host)) {
    const lan = Object.values(os.networkInterfaces()).flat().find((i) => i.family === 'IPv4' && !i.internal);
    if (lan) return `http://${lan.address}:${PORT}`;
  }
  return `${isHttps(req) ? 'https' : 'http'}://${host}`;
}

function json(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, rejectBody) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 4000) { rejectBody(new Error('Body too large')); req.destroy(); }
    });
    req.on('end', () => resolve(body));
    req.on('error', rejectBody);
  });
}

async function login(req, res) {
  const ip = clientIp(req);
  if (failedLogins.blocked(ip)) return json(res, 429, { error: 'Trop de tentatives. Réessaie dans une minute.' });
  let code = '';
  try { code = JSON.parse(await readBody(req)).code; } catch { /* handled as a wrong code */ }
  // Again: others may have failed while this body was on its way.
  if (failedLogins.blocked(ip)) return json(res, 429, { error: 'Trop de tentatives. Réessaie dans une minute.' });
  if (!auth.checkCode(code)) {
    failedLogins.hit(ip);
    return json(res, 401, { error: 'Code incorrect.' });
  }
  return json(res, 200, { ok: true }, { 'Set-Cookie': auth.cookie(isHttps(req)) });
}

/** Hosts only. The session cookie is SameSite=Strict, so other sites cannot call this. */
async function updateReports(req, res) {
  if (!auth.isHost(req)) return json(res, 401, { error: 'Code hôte requis.' });
  let body;
  try { body = JSON.parse(await readBody(req)); } catch { body = null; }
  const id = String(body?.id ?? '');
  let done = false;
  if (body?.action === 'report') done = await reports.add(body.track, body.kind);
  if (body?.action === 'correct') done = await reports.correct({ ...body, id });
  if (body?.action === 'dismiss') { await reports.dismiss(id); done = true; }
  if (body?.action === 'undo') { await reports.undo(id); done = true; }
  if (!done) return json(res, 400, { error: 'Demande invalide.' });
  return json(res, 200, reports.list());
}

/** A player's own progress. The key in the body is the only proof needed, and is never logged. */
async function ownProfile(req, res) {
  const ip = clientIp(req);
  if (profileRequests.blocked(ip)) return json(res, 429, { error: 'Trop de demandes. Réessaie dans une minute.' });
  profileRequests.hit(ip);
  let body;
  try { body = JSON.parse(await readBody(req)); } catch { body = null; }
  const id = profiles.idOf(body?.key);
  if (!id) return json(res, 400, { error: 'Demande invalide.' });
  if (body.action === 'delete') await profiles.remove(id);
  return json(res, 200, { profile: profiles.get(id) });
}

async function deleteProfile(req, res) {
  if (!auth.isHost(req)) return json(res, 401, { error: 'Code hôte requis.' });
  let body;
  try { body = JSON.parse(await readBody(req)); } catch { body = null; }
  if (!profiles.get(String(body?.id))) return json(res, 400, { error: 'Demande invalide.' });
  await profiles.remove(body.id);
  return json(res, 200, profiles.list());
}

async function signIn(req, res, url) {
  const redirect = (location, cookies) => {
    res.writeHead(302, { ...SECURITY_HEADERS, Location: location, 'Cache-Control': 'no-store', 'Set-Cookie': cookies });
    res.end();
  };
  try {
    if (url.pathname === '/auth/login') {
      const { url: location, cookie } = await oidc.start();
      return redirect(location, [cookie]);
    }
    await oidc.finish(req, url.searchParams);
    return redirect('/hote', [oidc.clearCookie, auth.cookie(PUBLIC_URL.startsWith('https:'), SSO_SESSION_S)]);
  } catch (err) {
    console.error(`[quizeo] sign-in: ${err.message}`);
    return redirect(`/hote?erreur=${err instanceof LoginError ? err.code : 'UNAVAILABLE'}`, [oidc.clearCookie]);
  }
}

/** Browsers say where a request comes from. Another site, even a sibling one, has no business here: neither writing, nor using up the attempts of somebody. */
function isForeign(req) {
  const { origin, 'sec-fetch-site': site } = req.headers;
  return Boolean((PUBLIC_URL && origin && origin !== new URL(PUBLIC_URL).origin) || (site && site !== 'same-origin' && site !== 'none'));
}

async function api(req, res, url) {
  if (isForeign(req)) return json(res, 403, { error: 'Demande refusée.' });
  const route = url.pathname.slice('/api/'.length);
  if (route === 'login' && req.method === 'POST') return login(req, res);
  if (req.method === 'POST' && route === 'reports') return updateReports(req, res);
  if (req.method === 'POST' && route === 'profile') return ownProfile(req, res);
  if (req.method === 'POST' && route === 'profiles') return deleteProfile(req, res);
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });
  if (route === 'config') {
    return json(res, 200, { authenticated: auth.isHost(req), sso: Boolean(oidc), joinUrl: joinUrl(req), maxPlayers: MAX_PLAYERS });
  }
  if (route === 'guests') {
    const names = guestNames(url.searchParams.get('pin'), clientIp(req));
    return names ? json(res, 200, names) : json(res, 404, { error: 'Not found' });
  }
  if (!auth.isHost(req)) return json(res, 401, { error: 'Code hôte requis.' });

  const param = (name) => (url.searchParams.get(name) || '').slice(0, 300);
  const preview = /^preview\/(\d{1,15})$/.exec(route);
  try {
    if (preview) {
      res.writeHead(302, { Location: await getPreviewUrl(preview[1]), 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (route === 'search') {
      return json(res, 200, param('q').trim() ? await searchPlaylists(param('q')) : []);
    }
    if (route === 'playlist') {
      if (!/^\d{1,15}$/.test(param('id'))) return json(res, 400, { error: 'Lien de playlist Deezer invalide.' });
      const tracks = reports.applyToTracks(await getPlaylist(param('id')));
      if (!tracks.length) return json(res, 404, { error: "Aucun extrait n'est disponible dans cette playlist." });
      return json(res, 200, tracks);
    }
    if (route === 'reports') return json(res, 200, reports.list());
    if (route === 'profiles') return json(res, 200, profiles.list());
    if (route === 'films') {
      if (!/^\d{1,15}$/.test(param('id'))) return json(res, 400, { error: 'Lien de playlist Deezer invalide.' });
      const tracks = await getPlaylist(param('id'));
      return json(res, 200, reports.applyToFilms(await findFilms(tracks), tracks));
    }
    if (route === 'enrichment' && param('artist') && param('title')) {
      return json(res, 200, await getEnrichment({ artist: param('artist'), album: param('album'), title: param('title') }));
    }
    return json(res, 404, { error: 'Not found' });
  } catch (err) {
    console.error(`[quizeo] ${route}: ${err.message}`);
    return json(res, 502, { error: 'Deezer ne répond pas. Réessaie dans un instant.' });
  }
}

/** Each file once in memory, whatever the number of slow downloads. */
const files = new Map();
function readOnce(file, done) {
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) { done(err || new Error('Not a file')); return; }
    const known = files.get(file);
    if (known && known.changed === stat.mtimeMs) { done(null, known.data); return; }
    fs.readFile(file, (readErr, data) => {
      if (!readErr && files.get(file)?.changed !== stat.mtimeMs) files.set(file, { data, changed: stat.mtimeMs });
      done(readErr, readErr ? null : files.get(file).data);
    });
  });
}

function serveFile(res, root, relative, headers = {}) {
  const file = path.join(root, relative);
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  readOnce(file, (err, data) => {
    if (err) { res.writeHead(404, SECURITY_HEADERS); res.end('Not found'); return; }
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      ...headers,
      'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': relative.startsWith('assets') || relative.startsWith('fonts') ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  let url;
  let pathname;
  try {
    url = new URL(req.url, 'http://localhost');
    pathname = decodeURIComponent(url.pathname);
  } catch { pathname = '\0'; }
  // The file system throws on a null byte, which would stop the server and every game with it.
  if (pathname.includes('\0')) { res.writeHead(400, SECURITY_HEADERS); res.end(); return; }

  if (pathname === '/health') return json(res, 200, { rooms: roomCount(), uptime: process.uptime() });
  if (pathname.startsWith('/api/')) {
    api(req, res, url).catch((err) => {
      console.error(`[quizeo] ${err.message}`);
      if (!res.headersSent) json(res, 500, { error: 'Erreur interne.' });
    });
    return;
  }
  if (oidc && req.method === 'GET' && (pathname === '/auth/login' || pathname === '/auth/callback')) {
    signIn(req, res, url);
    return;
  }
  // Without a big screen, the host plays in a frame of the host page.
  if (pathname === '/') return serveFile(res, PLAYER_DIR, 'index.html', FRAMED_HEADERS);
  if (pathname === '/profil') return serveFile(res, PLAYER_DIR, 'profil.html');
  if (pathname === '/animateur') return serveFile(res, PLAYER_DIR, 'animateur.html');
  if (pathname === '/score') return serveFile(res, PLAYER_DIR, 'score.html');
  if (pathname === '/hote' || pathname === '/hote/') return serveFile(res, HOST_DIR, 'index.html');
  // The public page shows the demo in a frame.
  if (pathname === '/demo' || pathname === '/demo/') return serveFile(res, HOST_DIR, 'index.html', FRAMED_HEADERS);
  if (pathname.startsWith('/assets/')) return serveFile(res, HOST_DIR, pathname.slice(1));
  return serveFile(res, PLAYER_DIR, pathname.slice(1));
});

/** Refused here, a connection never costs a socket. Hosts always get in: strangers may not take their place. */
function mayConnect({ req }, done) {
  const ip = clientIp(req);
  if (PUBLIC_URL && req.headers.origin && isForeign(req)) return done(false, 403);
  if (openings.blocked(ip) || (socketsOf.get(ip) || 0) >= MAX_SOCKETS_PER_IP) return done(false, 429);
  openings.hit(ip);
  if (wss.clients.size >= MAX_SOCKETS && !(auth.required && auth.isHost(req))) return done(false, 503);
  return done(true);
}

const wss = new WebSocketServer({
  server,
  verifyClient: mayConnect,
  maxPayload: 8 * 1024,
  // Our messages are small and come in one piece. Endless ones in thousands of pieces would fill the memory.
  maxFragments: 8,
  maxBufferedChunks: 64,
  // For those who never answer when we hang up.
  closeTimeout: 2000,
});
wss.on('connection', (ws, req) => {
  ws.on('error', () => ws.close());
  const ip = clientIp(req);
  socketsOf.set(ip, (socketsOf.get(ip) || 0) + 1);
  ws.on('close', () => {
    const left = socketsOf.get(ip) - 1;
    if (left) socketsOf.set(ip, left); else socketsOf.delete(ip);
  });
  // Nobody taps that fast: a flood can only come from a script.
  let budget = MAX_MESSAGES_PER_S;
  const refill = setInterval(() => { budget = MAX_MESSAGES_PER_S; }, 1000);
  ws.on('message', () => { budget -= 1; if (budget < 0) ws.terminate(); });
  ws.on('close', () => clearInterval(refill));
  let params;
  try { params = new URL(req.url, 'http://localhost').searchParams; } catch { ws.close(); return; }
  if (params.get('role') === 'host') {
    if (params.get('demo') === 'public') connectVisitor(ws, params, ip);
    else if (auth.isHost(req)) connectHost(ws, params);
    else reject(ws, 'AUTH_REQUIRED');
  } else if (params.get('role') === 'remote') {
    connectRemote(ws, params, ip);
  } else {
    connectPlayer(ws, params, ip);
  }
});

server.listen(PORT, () => {
  console.log(`[quizeo] listening on port ${PORT}${auth.required ? '' : ' (no HOST_CODE nor OIDC: anyone can host)'}`);
});
