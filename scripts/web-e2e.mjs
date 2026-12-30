/**
 * Plays every mode of the web version in headless Chrome, against the real Deezer API.
 *
 *   npm run test:web             all scenarios
 *   node scripts/web-e2e.mjs online   only those whose name matches /online/
 *
 * Needs Google Chrome and `npm ci` in game-server/. Screenshots go to $SHOTS if set.
 */

import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { WebSocket as Socket } from '../game-server/node_modules/ws/wrapper.mjs';
import questions from '../game-server/lib/questions.js';
import { BOT_GAMES } from '../game-server/lib/bots.js';
import partyGames from '../game-server/lib/party.js';

const { QUESTIONS } = questions;
const { GAMES } = partyGames;
const PORT = Number(process.env.PORT) || 3987;
const BASE = `http://127.0.0.1:${PORT}`;
const CODE = 'e2e-host-code';
const filter = new RegExp(process.argv[2] ?? '');

const dataDir = () => mkdtempSync(join(tmpdir(), 'quizeo-e2e-'));
const server = spawn(process.execPath, ['game-server/server.js'], {
  env: { ...process.env, PORT: String(PORT), HOST_CODE: CODE, TRUST_PROXY: '1', PUBLIC_URL: '', DATA_DIR: dataDir() },
  stdio: ['ignore', 'pipe', 'inherit'],
});
await new Promise((resolve, reject) => {
  server.stdout.once('data', resolve);
  server.once('exit', () => reject(new Error('server did not start')));
});
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});

process.on('exit', () => server.kill());
// A wait started early can fail before the step that awaits it: the scenario reports it.
process.on('unhandledRejection', (e) => console.log(`      (${String(e.message).split('\n')[0]})`));

const scenarios = [];
const scenario = (name, run) => { if (filter.test(name)) scenarios.push({ name, run }); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });

async function newPage({ music = false, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1024, height: 740 }, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.problems = [];
  page.on('pageerror', (e) => page.problems.push(e.message));
  page.on('console', (m) => {
    if (/Content Security Policy|Warning:/.test(m.text())) page.problems.push(m.text());
  });
  // Menu music only where it is tested: it costs Deezer requests.
  if (!music) await page.addInitScript(() => { if (location.protocol !== 'about:') localStorage.setItem('quizeo-menu-music', 'off'); });
  if (process.env.THEME) await page.addInitScript((theme) => { if (location.protocol !== 'about:') localStorage.setItem('quizeo-theme', theme); }, process.env.THEME);
  await page.addInitScript(() => {
    const Native = window.WebSocket;
    window.sockets = [];
    window.WebSocket = class extends Native {
      constructor(...args) { super(...args); window.sockets.push(this); }
    };
  });
  return page;
}

async function hostPage(options) {
  const page = await newPage(options);
  await page.context().request.post(`${BASE}/api/login`, { data: { code: CODE } });
  page.on('response', async (r) => {
    if (r.url().includes('/api/playlist')) page.tracks = await r.json().catch(() => null);
    if (r.url().includes('/api/films')) page.films = await r.json().catch(() => null);
  });
  // The key is only drawn in a QR code: read it where it arrives.
  page.on('websocket', (ws) => ws.on('framereceived', ({ payload }) => {
    const msg = JSON.parse(String(payload));
    if (msg.type === 'room_created') page.remoteKey = msg.remote_key;
  }));
  await page.goto(`${BASE}/hote`);
  return page;
}

const option = (page, text) => page.locator('.quiz-option', { hasText: text }).first().click();
/** The rarer settings are folded away. */
const more = (page) => page.locator('.quiz-more:not([open]) > summary').click();
/** Rounds follow by themselves unless told otherwise. */
const byHand = async (page) => { if (await page.locator('.quiz-more:not([open])').count()) await more(page); await option(page, 'Manuel'); };
const launch = async (page) => { await shot(page, 'options'); await page.locator('.quiz-launch button').click(); };
const rounds = (page, n) => page.locator('.quiz-option', { hasText: new RegExp(`^${n}$`) }).click();

const blindTest = (page) => page.locator('.pg-tile.pg-blind').click();

async function loadPlaylist(page, tile = 'Musiques de films') {
  await blindTest(page);
  await page.getByText('Choisir ma playlist').click();
  await page.locator('.quiz-suggested-tile', { hasText: tile }).click();
  await page.locator('.quiz-search-result').first().waitFor();
  await shot(page, 'setup');
  await page.locator('.quiz-search-result').first().click();
  await page.getByText('morceaux chargés').waitFor();
}

async function start(page, mode, { target, players = 2 } = {}) {
  await loadPlaylist(page);
  await option(page, mode);
  if (target) await option(page, target);
  await more(page);
  await option(page, 'Aucun');
  await byHand(page);
  for (let i = 2; i < players; i++) await page.getByText('+ Ajouter un joueur').click();
  await rounds(page, 5);
  await launch(page);
}

/** Waits until music is really coming out, then returns the current track. */
async function heard(page) {
  const src = await page.waitForFunction(() => {
    const a = document.querySelector('audio');
    return a && !a.paused && a.currentTime > 0.2 && !document.querySelector('.quiz-next-sticky') && new URL(a.src).pathname;
  }).then((h) => h.jsonValue());
  return page.tracks.find((t) => t.preview_url === src);
}

async function pick(page, selector, matches) {
  const all = await page.locator(selector).allInnerTexts();
  const index = all.findIndex((t) => matches(t.replace(/\s+/g, ' ').trim()));
  assert.notEqual(index, -1, `no matching option in ${JSON.stringify(all)}`);
  await page.locator(selector).nth(index).click();
}
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const next = async (page) => { await page.locator('.quiz-next-sticky').waitFor(); await page.keyboard.press('Enter'); };

scenario('access: host code', async () => {
  const page = await newPage();
  const api = page.context().request;
  assert.equal((await api.get(`${BASE}/api/search?q=disney`)).status(), 401);
  assert.equal((await api.get(`${BASE}/..%2fserver.js`)).status(), 403);
  await page.goto(`${BASE}/hote`);
  const refused = await page.evaluate(() => new Promise((r) => {
    const ws = new WebSocket(`ws://${location.host}/ws?role=host`);
    ws.onmessage = (e) => r(JSON.parse(e.data).code);
  }));
  assert.equal(refused, 'AUTH_REQUIRED');
  await shot(page, 'gate');
  await page.fill('#host-code', 'wrong');
  await page.getByRole('button', { name: 'Créer une partie' }).click();
  await page.getByText('Code incorrect.').waitFor();
  await page.fill('#host-code', CODE);
  await page.getByRole('button', { name: 'Créer une partie' }).click();
  await page.getByText('On joue à quoi ?').waitFor();
  if (process.env.SHOTS) await sleep(1500);
  await shot(page, 'home');
  return page;
});

/** Minimal OpenID provider: signs everybody in at once, with the claims given. */
async function withSso(claims, run) {
  const provider = createServer(async (req, res) => {
    const url = new URL(req.url, issuer);
    const reply = (body) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
    if (url.pathname.endsWith('/openid-configuration')) {
      return reply({ issuer, authorization_endpoint: `${issuer}authorize`, token_endpoint: `${issuer}token` });
    }
    if (url.pathname === '/authorize') {
      provider.asked = url.searchParams;
      const back = new URL(url.searchParams.get('redirect_uri'));
      back.search = new URLSearchParams({ code: 'one-time', state: url.searchParams.get('state') });
      res.writeHead(302, { Location: back.href });
      return res.end();
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    provider.exchanged = new URLSearchParams(body);
    const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    return reply({ id_token: `${part({})}.${part({
      iss: issuer, aud: 'quizeo', exp: Date.now() / 1000 + 60, nonce: provider.asked.get('nonce'), ...claims,
    })}.x` });
  });
  await new Promise((r) => provider.listen(0, '127.0.0.1', r));
  const issuer = `http://127.0.0.1:${provider.address().port}/`;
  const port = await new Promise((r) => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  const base = `http://127.0.0.1:${port}`;
  const app = spawn(process.execPath, ['game-server/server.js'], {
    env: { ...process.env, PORT: String(port), HOST_CODE: CODE, PUBLIC_URL: base, TRUST_PROXY: '', OIDC_ISSUER: issuer, OIDC_CLIENT_ID: 'quizeo', OIDC_CLIENT_SECRET: 'test-only', OIDC_GROUP: 'quizeo', DATA_DIR: dataDir() },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  try {
    await new Promise((r) => app.stdout.once('data', r));
    const page = await newPage();
    await page.goto(`${base}/hote`);
    await run(page, base, provider);
    return page;
  } finally { app.kill(); provider.close(); }
}
const signIn = (page) => page.getByText('Se connecter').click();

scenario('access: Authentik opens the host page', () => withSso({ groups: ['quizeo'] }, async (page, base, provider) => {
  const api = page.context().request;
  assert.equal((await api.get(`${base}/api/search?q=disney`)).status(), 401);
  assert.equal(await page.locator('#host-code').count(), 0);
  await signIn(page);
  await page.getByText('On joue à quoi ?').waitFor();
  assert.equal(provider.asked.get('code_challenge_method'), 'S256');
  assert.ok(provider.exchanged.get('code_verifier'));
  assert.equal((await api.get(`${base}/api/search?q=`)).status(), 200);
}));

for (const [name, claims, message] of [
  ['wrong group', { groups: ['tablee'] }, "n'a pas accès"],
  ['no group', {}, "n'a pas accès"],
  ['another app token', { groups: ['quizeo'], aud: 'tablee' }, 'ne répond pas'],
  ['replayed token', { groups: ['quizeo'], nonce: 'old' }, 'ne répond pas'],
  ['expired token', { groups: ['quizeo'], exp: 1 }, 'ne répond pas'],
]) {
  scenario(`access: Authentik refused, ${name}`, () => withSso(claims, async (page, base) => {
    await signIn(page);
    await page.getByText(message).waitFor();
    assert.equal((await page.context().request.get(`${base}/api/search?q=`)).status(), 401);
  }));
}

scenario('access: Authentik, forged return and backup code', () => withSso({ groups: ['quizeo'] }, async (page, base) => {
  await page.goto(`${base}/auth/callback?code=one-time&state=forged`);
  await page.getByText('La connexion a expiré').waitFor();
  await page.goto(`${base}/hote?secours=1`);
  await page.fill('#host-code', CODE);
  await page.getByRole('button', { name: 'Créer une partie' }).click();
  await page.getByText('On joue à quoi ?').waitFor();
}));

for (const [target, answer] of [
  ['Titre', (t) => t.title], ['Artiste', (t) => t.artist], ['Les deux', (t) => `${t.title} — ${t.artist}`],
]) {
  scenario(`local: multiple choice, ${target}`, async () => {
    const page = await hostPage();
    await start(page, 'QCM', { target });
    for (let i = 0; i < 5; i++) {
      const track = await heard(page);
      assert.equal(await page.locator('.quiz-qcm-option').count(), 4);
      await pick(page, '.quiz-qcm-option', (t) => t === norm(answer(track)));
      await next(page);
    }
    const text = await page.locator('.quiz-result').innerText();
    assert.match(text, /sur 700 pts · 5 \/ 5/);
    return page;
  });
}

scenario('local: no decade target without years', async () => {
  const page = await hostPage();
  await loadPlaylist(page);
  assert.equal(await page.getByText('Décennie').count(), 0);
  return page;
});

scenario('local: free input keeps spaces, Enter shows the answer', async () => {
  const page = await hostPage();
  await start(page, 'Saisie libre', { target: 'Titre' });
  for (let i = 0; i < 5; i++) {
    const track = await heard(page);
    await page.locator('.quiz-free input').click();
    await page.keyboard.type(track.title);
    assert.equal(await page.locator('.quiz-free input').inputValue(), track.title);
    await page.keyboard.press('Enter');
    await page.locator('.quiz-correct').waitFor();
    assert.equal(norm(await page.locator('.quiz-reveal-title').innerText()), norm(track.title));
    await next(page);
  }
  return page;
});

scenario('local: time runs out', async () => {
  const page = await hostPage();
  await loadPlaylist(page);
  await option(page, 'QCM');
  await more(page);
  await option(page, 'Expert');
  await option(page, 'Aucun');
  await launch(page);
  await page.locator('.quiz-wrong').waitFor();
  return page;
});

scenario('local: chrono with number keys', async () => {
  const page = await hostPage();
  await start(page, 'Chrono');
  for (let i = 0; i < 5; i++) { await heard(page); await page.keyboard.press('1'); await next(page); }
  await page.getByText('Temps total').waitFor();
  return page;
});

scenario('local: automatic advance', async () => {
  const page = await hostPage();
  await loadPlaylist(page);
  await option(page, 'QCM');
  await more(page);
  await option(page, 'Aucun');
  await launch(page);
  await heard(page);
  await page.keyboard.press('1');
  await page.locator('.quiz-progress', { hasText: '2 / 10' }).waitFor();
  return page;
});

const buzzAndAnswer = async (page, key, right) => {
  const track = await heard(page);
  await page.keyboard.press(key);
  await page.locator('.quiz-kahoot-btn').first().waitFor();
  await pick(page, '.quiz-kahoot-text', (t) => (t === norm(track.title)) === right);
  await next(page);
};

scenario('local: buzzers', async () => {
  const page = await hostPage();
  await start(page, 'Multi-joueurs');
  for (let i = 0; i < 5; i++) await buzzAndAnswer(page, i === 0 ? ' ' : 'p', true);
  assert.match(await page.locator('.quiz-leaderboard li').first().innerText(), /Joueur 2/);
  return page;
});

scenario('local: elimination, last one standing', async () => {
  const page = await hostPage();
  await start(page, 'Élimination', { players: 3 });
  await buzzAndAnswer(page, 'q', false);
  await heard(page);
  await shot(page, 'buzzers');
  const buzzers = (await page.locator('.quiz-buzzer').allInnerTexts()).map(norm);
  assert.match(buzzers[0], /Joueur 2 ?p$/);
  assert.match(buzzers[1], /Joueur 3$/);
  await buzzAndAnswer(page, 'p', false);
  assert.equal(await page.locator('.quiz-elim-winner-name').innerText(), 'Joueur 3');
  return page;
});

scenario('local: elimination, points decide', async () => {
  const page = await hostPage();
  await start(page, 'Élimination', { players: 3 });
  for (let i = 0; i < 5; i++) await buzzAndAnswer(page, 'p', true);
  assert.equal(await page.locator('.quiz-elim-winner-name').innerText(), 'Joueur 2');
  return page;
});

scenario('home: a few clicks open a game, on a surprise or on a theme', async () => {
  const page = await hostPage();
  await blindTest(page);
  await page.getByText('Partie surprise').click();
  await page.getByText('Inviter les joueurs').click();
  await page.locator('.net-pin-value').waitFor();
  await page.goto(`${BASE}/hote`);
  await blindTest(page);
  await page.locator('.qz-cat', { hasText: 'Disney' }).click();
  await page.locator('.quiz-config-music', { hasText: 'Disney' }).waitFor();
  await sleep(500);
  await shot(page, 'config');
  await page.getByText('Changer de musique').click();
  await page.locator('.quiz-search-result').first().waitFor();
  assert.equal(await page.getByText('morceaux chargés').count(), 0);
  return page;
});

for (const [tile, query] of [['Top France', 'top france hits'], ['Années 2000', 'hits 2000 2010']]) scenario(`playlists: no rap in ${tile}`, async () => {
  const page = await hostPage();
  const get = async (path) => (await page.context().request.get(`${BASE}${path}`)).json();
  const found = await get(`/api/search?q=${encodeURIComponent(query)}`);
  assert.equal(found.length, 3);
  for (const p of found) {
    const tracks = await get(`/api/playlist?id=${p.id}`);
    assert.ok(tracks.length >= 30, `${p.title}: ${tracks.length}`);
    const rap = tracks.filter((t) => /jungeli|soprano|gims|jul$|ninho|booba|solaar|ridsa|diam's|k-maro|eminem|50 cent|flo rida|jay.z|outkast|rohff|nelly(?! furtado)/i.test(`${t.artist} ${t.title}`));
    assert.deepEqual(rap.map((t) => t.title), []);
    console.log(`      ${p.title}: ${tracks.length} songs`);
  }
  await loadPlaylist(page, tile);
  return page;
});

scenario('playlists: every suggested tile is playable', async () => {
  const page = await hostPage();
  await blindTest(page);
  await page.getByText('Choisir ma playlist').click();
  const tiles = await page.locator('.quiz-suggested-text').allInnerTexts();
  for (const tile of tiles) {
    const found = page.waitForResponse((r) => r.url().includes('/api/search'), { timeout: 30_000 });
    await page.locator('.quiz-suggested-tile', { hasText: tile }).click();
    const [first] = await (await found).json();
    assert.ok(first?.playable >= 10, `${tile}: ${JSON.stringify(first)}`);
  }
  return page;
});

async function phone(pin, name) {
  const page = await newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/?pin=${pin}`);
  await page.fill('#input-name', name);
  await shot(page, 'phone-join');
  await page.click('#btn-join');
  return page;
}
const on = (page, screen) => page.waitForSelector(`#screen-${screen}.active`);

async function openRoom(tile, count) {
  const host = await hostPage();
  await loadPlaylist(host, tile);
  await host.getByText('Chacun sur son téléphone').click();
  if (count) await rounds(host, count);
  await byHand(host);
  await launch(host);
  return { host, pin: (await host.locator('.net-pin-value').innerText()).trim() };
}

const answer = async (page, title, right) => {
  await on(page, 'game');
  await pick(page, '.option-btn', (t) => (t === norm(title)) === right);
};

scenario('online: seven phones, five rounds', async () => {
  const { host, pin } = await openRoom('Musiques de films', 5);
  const names = ['Ana', 'Bob', 'Chloé', 'Dan', 'Eva', 'Farid', 'Gus'];
  const phones = [];
  for (const name of names) { phones.push(await phone(pin, name)); await on(phones.at(-1), 'lobby'); }

  const thief = await phone(pin, 'ANA');
  await thief.getByText('Ce prénom est déjà pris').waitFor();

  await host.getByRole('button', { name: 'Retirer Gus' }).click();
  await phones.pop().getByText('Tu as été exclu').waitFor();
  await host.getByText('(6 joueurs)').waitFor();
  await shot(host, 'online-lobby');
  await host.locator('.net-start-btn').click();

  for (let round = 1; round <= 5; round++) {
    // The previous track plays until the next round loads.
    await host.getByText(`Manche ${round} / 5`).waitFor();
    await host.getByText('Révéler la réponse').waitFor();
    const track = await heard(host);
    if (round === 1) { await on(phones[0], 'game'); await shot(host, 'online-round'); await shot(phones[0], 'phone-round'); }

    if (round === 2) {
      // A phone that reloads gets its place, its score and the question back.
      await phones[1].reload();
      await phones[1].fill('#input-name', 'Bob');
      await phones[1].click('#btn-join');
      await on(phones[1], 'game');
      assert.notEqual(await phones[1].locator('#game-score').innerText(), '0 pts');
    }
    if (round === 3) await phones.pop().context().close(); // Farid leaves
    if (round === 4) {
      await host.evaluate(() => window.sockets.at(-1).close());
      await host.getByText('reconnexion en cours').waitFor();
      await host.getByText('reconnexion en cours').waitFor({ state: 'detached' });
    }

    const before = Date.now();
    await Promise.all(phones.map((p, i) => answer(p, track.title, i !== 2)));
    const advance = host.getByText(round === 5 ? 'Voir le podium' : 'Manche suivante');
    await advance.waitFor();
    assert.ok(Date.now() - before < 6000, 'reveal should not wait for the players who left');
    assert.equal(norm(await host.locator('.net-answer strong').innerText()), norm(track.title));
    if (round === 1) { await sleep(1200); await shot(host, 'online-reveal'); await shot(phones[0], 'phone-reveal'); }
    assert.match(await host.locator('.net-leaderboard').innerText(), /Ana/);
    if (round === 2) await phones[0].getByText(/pts · \d(er|e) sur 6/).waitFor();
    await advance.click();
  }

  await host.getByText('Résultats finaux').waitFor();
  await on(phones[0], 'final');
  await sleep(1000);
  await on(phones[0], 'final');
  await shot(host, 'online-final');
  await saved(host, () => host.getByText("Partager l'image").click());
  const loser = await host.locator('.net-final-list .net-lb-row', { hasText: 'Chloé' }).innerText();
  assert.match(norm(loser), / 0 pts$/);
  for (const p of phones) host.problems.push(...p.problems);
  return host;
});

const filmOf = (page, track) => page.films[track.id]?.film;
const filmButton = (page) => page.locator('.quiz-option', { hasText: '🎬 Film' });

const saved = async (page, click) => {
  const [download] = await Promise.all([page.waitForEvent('download'), click()]);
  assert.equal(download.suggestedFilename(), 'quizeo.png');
  const file = process.env.SHOTS ? `${process.env.SHOTS}/image-${page.viewportSize().width}.png` : join(tmpdir(), 'quizeo-e2e.png');
  await download.saveAs(file);
  assert.ok(statSync(file).size > 50_000, 'the picture is drawn');
};

scenario('online: three games in the same room', async () => {
  const { host, phones: [ana, bob] } = await lobby({ names: ['Ana', 'Bob'], count: 10 });
  await host.setViewportSize({ width: 1920, height: 1080 });
  const pin = await host.locator('.net-pin-value').innerText();
  await sleep(400);
  await shot(host, 'tv-lobby');
  await host.locator('.net-start-btn').click();
  const firstGame = [];
  let teased = 0;
  for (let round = 1; round <= 7; round++) {
    if (round === 7) {
      await Promise.all([host.getByText('ce sont les 4 dernières chansons').waitFor(), ana.getByText('ce sont les 4 dernières chansons').waitFor()]);
      await host.locator('.net-count').waitFor();
      await shot(host, 'tv-stretch');
      await shot(ana, 'phone-stretch');
    }
    await host.getByText(`Manche ${round} / 10`).waitFor();
    await host.getByText('Révéler la réponse').waitFor();
    const track = await heard(host);
    firstGame.push(track.id);
    await answer(ana, track.title, true);
    await host.locator('.net-answered', { hasText: 'Ana' }).waitFor();
    if (round === 2) { await sleep(600); await shot(host, 'tv-round'); }
    await answer(bob, track.title, false);
    await host.locator('.net-leaderboard').waitFor();
    if (await host.locator('.net-jibe').count()) {
      teased += 1;
      await on(ana, 'reveal');
      assert.equal(await ana.locator('#reveal-jibe').innerText(), await host.locator('.net-jibe').innerText());
      if (teased === 2) { await sleep(1200); await shot(host, 'tv-reveal'); await shot(bob, 'phone-jibe'); }
    }
    await host.getByText(round === 7 ? 'Arrêter là' : 'Manche suivante').click();
  }
  assert.ok(teased >= 2, `${teased} teasing lines in 7 rounds`);
  await on(ana, 'final');
  await sleep(4000);
  await shot(host, 'tv-final');
  await shot(ana, 'phone-final');
  await saved(host, () => host.getByText("Partager l'image").click());
  await ana.evaluate(() => {
    navigator.canShare = () => true;
    navigator.share = async ({ files, text }) => { window.sharedPicture = [files[0].type, files[0].size, text]; };
  });
  await ana.locator('#share-image-btn').click();
  const [type, size, text] = await (await ana.waitForFunction(() => window.sharedPicture)).jsonValue();
  assert.equal(type, 'image/png');
  assert.ok(size > 50_000);
  assert.match(text, /1er sur 2/);

  const zoe = await phone(pin, 'Zoé');
  await zoe.getByText('Une partie vient de finir').waitFor();
  await bob.evaluate(() => window.sockets.at(-1).close());
  await sleep(300);
  assert.equal(await bob.locator('#screen-final.active').count(), 1, 'the podium stays on screen');
  await host.getByText('Rejouer avec les mêmes joueurs').click();
  assert.equal(await host.locator('.net-pin-value').innerText(), pin);
  await Promise.all([ana, bob, zoe].map((p) => on(p, 'lobby')));
  await host.locator('.net-player-row', { hasText: 'Ana' }).getByText('👑').waitFor();
  await host.getByText('Lancer la partie (3 joueurs)').click();
  await host.getByText('Manche 1 / 10').waitFor();
  await host.getByText('Révéler la réponse').waitFor();
  const track = await heard(host);
  assert.ok(!firstGame.includes(track.id), 'other songs than in the first game');
  await Promise.all([answer(ana, track.title, true), answer(bob, track.title, false), answer(zoe, track.title, false)]);
  await host.locator('.net-leaderboard').waitFor();
  assert.ok(await scoreOf(host, 'Ana') <= 1500, 'scores start again from zero');
  await host.getByText('Arrêter là').click();

  await host.getByText('Changer la musique').click();
  await host.locator('.quiz-suggested-tile', { hasText: 'Disney' }).click();
  await host.locator('.quiz-search-result').first().click();
  await host.getByText(`La salle ${pin} reste ouverte : 3 joueurs en attente`).waitFor();
  await shot(host, 'room-kept');
  await host.getByText('Retrouver les joueurs').click();
  assert.equal(await host.locator('.net-pin-value').innerText(), pin);
  await host.getByText('Lancer la partie (3 joueurs)').click();
  await on(zoe, 'game');
  host.problems.push(...ana.problems, ...bob.problems, ...zoe.problems);
  return host;
});

scenario('names: first names are offered again', async () => {
  const ana = await newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const { host, phones: [bob] } = await lobby({ names: ['Bob'] });
  const pin = await host.locator('.net-pin-value').innerText();
  for (const name of ['Ana', 'Papa']) {
    await ana.goto(`${BASE}/?pin=${pin}`);
    await ana.fill('#input-name', name);
    await ana.click('#btn-join');
    await on(ana, 'lobby');
  }
  await ana.reload();
  assert.equal(await ana.inputValue('#input-name'), 'Papa');
  await ana.locator('.name-btn', { hasText: 'Ana' }).tap();
  await shot(ana, 'phone-names');
  await ana.click('#btn-join');
  await ana.locator('#lobby-name', { hasText: 'Ana' }).waitFor();

  // Another evening, on a phone that remembers nothing: the big screen knows who came.
  const other = await hostPage();
  await other.evaluate(() => localStorage.setItem('quizeo-player-names', JSON.stringify(['Zoé', 'Lou'])));
  await other.evaluate(() => sessionStorage.clear());
  await other.reload();
  const newPin = (await other.locator('.pg-pin').innerText()).trim();
  const blank = await newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  await blank.goto(`${BASE}/?pin=${newPin}`);
  assert.equal(await blank.inputValue('#input-name'), '');
  await blank.locator('.name-btn', { hasText: 'Lou' }).waitFor();
  await shot(blank, 'phone-guests');
  await blank.locator('.name-btn', { hasText: 'Zoé' }).tap();
  await blank.click('#btn-join');
  await on(blank, 'lobby');
  const last = await newPage();
  await last.goto(`${BASE}/?pin=${newPin}`);
  await last.locator('.name-btn', { hasText: 'Lou' }).waitFor();
  assert.equal(await last.locator('.name-btn', { hasText: 'Zoé' }).count(), 0, 'already in the room');
  await last.fill('#input-name', 'Nina');
  await last.click('#btn-join');
  await on(last, 'lobby');
  await other.getByText('2 joueurs dans la salle').waitFor();
  assert.match(await other.evaluate(() => localStorage.getItem('quizeo-player-names')), /Nina/);

  // Names nobody wants any more: forgotten by the phone, then by the big screen.
  await ana.goto(`${BASE}/?pin=${pin}`);
  await ana.getByRole('button', { name: 'Oublier Papa' }).tap();
  await ana.reload();
  await ana.locator('.name-btn', { hasText: 'Ana' }).waitFor();
  assert.equal(await ana.locator('.name-btn', { hasText: 'Papa' }).count(), 0, 'forgotten by the phone');
  await shot(ana, 'phone-names-left');
  await other.getByRole('button', { name: 'Joueurs', exact: true }).click();
  await other.getByRole('button', { name: 'Oublier Lou' }).click();
  await sleep(700);
  await shot(other, 'names-host');
  assert.doesNotMatch(await other.evaluate(() => localStorage.getItem('quizeo-player-names')), /Lou/);
  await sleep(300);
  const offered = await (await fetch(`${BASE}/api/guests?pin=${newPin}`)).json();
  assert.ok(!offered.includes('Lou'), 'no longer offered');

  await host.getByLabel('Fermer la partie').click();
  await option(host, 'Multi-joueurs');
  await host.locator('.quiz-player-name').first().fill('Mamie');
  await launch(host);
  await host.reload();
  await loadPlaylist(host);
  await option(host, 'Multi-joueurs');
  await host.getByText('+ Mamie').click();
  assert.equal(await host.locator('.quiz-player-name').first().inputValue(), 'Mamie');
  await shot(host, 'names-local');
  host.problems.push(...ana.problems, ...bob.problems);
  return host;
});

scenario('home: no rap in the menus', async () => {
  const page = await newPage({ music: true });
  const asked = [];
  page.on('response', async (r) => { if (r.url().includes('/api/playlist')) asked.push(await r.json().catch(() => [])); });
  await page.context().request.post(`${BASE}/api/login`, { data: { code: CODE } });
  await page.goto(`${BASE}/hote`);
  await page.locator('.pg-pin').waitFor();
  while (asked.length < 2) await sleep(200);
  const artists = asked.flat().map((t) => t.artist);
  assert.ok(artists.length > 60 && artists.every(Boolean));
  assert.ok(!artists.some((a) => /booba|jul$|ninho|damso|gazo|sch$|naps|pnl|koba|gims|eminem/i.test(a)), artists.join(', '));
  return page;
});

scenario('home: music in the menus, silence during a round', async () => {
  const page = await hostPage({ music: true });
  await page.evaluate(() => {
    const play = HTMLMediaElement.prototype.play;
    window.menuAudio = new Set();
    HTMLMediaElement.prototype.play = function patched() { if (!this.isConnected) window.menuAudio.add(this); return play.call(this); };
  });
  const playing = () => page.waitForFunction(() => [...window.menuAudio].some((a) => !a.paused && a.currentTime > 0.2 && a.volume > 0.3));
  const silent = () => page.waitForFunction(() => [...window.menuAudio].every((a) => a.paused));
  await page.locator('.music-btn', { hasText: '🔊' }).click();
  await silent();
  await page.locator('.music-btn', { hasText: '🔇' }).click();
  await playing();
  await loadPlaylist(page);
  await playing();
  await option(page, 'QCM');
  await launch(page);
  await silent();
  await heard(page);
  return page;
});

/** Everything that goes to the loudspeakers also goes to a meter, without the bass that a laptop does not play. The song itself is not part of it. */
async function meter(page) {
  await page.evaluate(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function tapped(to, ...rest) {
      if (to instanceof AudioDestinationNode && !window.meter) {
        const high = new BiquadFilterNode(this.context, { type: 'highpass', frequency: 250 });
        window.meter = { high, long: new AnalyserNode(this.context, { fftSize: 32768 }), short: new AnalyserNode(this.context, { fftSize: 1024 }), beeps: [] };
        connect.call(high, window.meter.long);
        connect.call(high, window.meter.short);
        const d = new Float32Array(1024);
        let on = false;
        setInterval(() => {
          window.meter.short.getFloatTimeDomainData(d);
          const peak = Math.max(...d);
          if (peak > 0.12 && !on) window.meter.beeps.push({ at: Math.round(performance.now()), text: document.querySelector('.net-count, .quiz-countdown-big')?.textContent ?? null });
          on = peak > (on ? 0.09 : 0.12);
          if (document.querySelector('.net-count, .quiz-countdown-big')) window.meter.quietest = Math.min(window.meter.quietest ?? 1, window.meter.beeps.length ? peak : 1);
        }, 15);
      }
      if (to instanceof AudioDestinationNode) connect.call(this, window.meter.high);
      return connect.call(this, to, ...rest);
    };
  });
  return () => page.evaluate(() => { const d = new Float32Array(32768); window.meter?.long.getFloatTimeDomainData(d); return Math.sqrt(d.reduce((sum, x) => sum + x * x, 0) / d.length); });
}

/** One beep for each number shown, at each round. */
async function threeBeeps(host, label) {
  const seen = await host.evaluate(() => window.meter?.beeps.splice(0) ?? []);
  assert.ok(await host.evaluate(() => window.meter.quietest) > 0.001, 'never silent between two beeps');
  assert.deepEqual(seen.filter((b) => b.text).map((b) => b.text), ['3', '2', '1'], `${label}: ${JSON.stringify(seen)}`);
}

scenario('sound: a beep for each number, with phones', async () => {
  const { host, pin } = await openRoom('Musiques de films', 5);
  const ana = await phone(pin, 'Ana');
  await on(ana, 'lobby');
  await meter(host);
  await host.locator('.net-start-btn').click();
  for (let round = 1; round <= 3; round++) {
    await host.getByText(`Manche ${round} / 5`).waitFor();
    await host.getByText('Révéler la réponse').waitFor();
    await threeBeeps(host, `round ${round}`);
    await host.getByText('Révéler la réponse').click();
    await sleep(1500);
    await host.evaluate(() => window.meter.beeps.splice(0));
    await host.locator('.net-action-next').first().click();
  }
  return host;
});

scenario('sound: a beep for each number, without phones', async () => {
  const page = await hostPage();
  await loadPlaylist(page);
  await option(page, 'QCM');
  await meter(page);
  await launch(page);
  await heard(page);
  await threeBeeps(page, 'first round');
  return page;
});

scenario('film: multiple choice, without the poster', async () => {
  const page = await hostPage();
  await loadPlaylist(page);
  await filmButton(page).click();
  await option(page, 'QCM');
  await more(page);
  await option(page, 'Aucun');
  await rounds(page, 5);
  await launch(page);
  for (let i = 0; i < 5; i++) {
    const film = filmOf(page, await heard(page));
    assert.equal(await page.locator('.quiz-mystery-cover').count(), 0);
    if (i === 0) await shot(page, 'film-qcm');
    await pick(page, '.quiz-qcm-option', (t) => t === norm(film));
    await page.locator('.quiz-reveal-film', { hasText: film }).waitFor();
    if (i === 0) { await sleep(800); await shot(page, 'film-reveal'); }
    await next(page);
  }
  assert.match(await page.locator('.quiz-result').innerText(), /5 \/ 5/);
  return page;
});

scenario('film: free input accepts the original title', async () => {
  const page = await hostPage();
  await loadPlaylist(page);
  await filmButton(page).click();
  await option(page, 'Saisie libre');
  await more(page);
  await option(page, 'Aucun');
  await rounds(page, 5);
  await launch(page);
  for (const field of ['film', 'original']) {
    const track = await heard(page);
    await page.locator('.quiz-free input').fill(page.films[track.id][field]);
    await page.keyboard.press('Enter');
    await page.locator('.quiz-correct').waitFor();
    await next(page);
  }
  return page;
});

scenario('film: unavailable, and says why, when the playlist is not about films', async () => {
  const page = await hostPage();
  const films = page.waitForResponse((r) => r.url().includes('/api/films'));
  await loadPlaylist(page, 'Chanson française');
  assert.equal((await films).status(), 200);
  await filmButton(page).getByText('ne viennent pas de films').waitFor();
  assert.equal(await filmButton(page).isDisabled(), true);
  return page;
});

scenario('film: cartoons and series count too', async () => {
  const page = await hostPage();
  await loadPlaylist(page, 'Séries TV');
  await filmButton(page).getByText('titres reconnus').waitFor({ timeout: 45_000 });
  await filmButton(page).click();
  await option(page, 'QCM');
  await more(page);
  await option(page, 'Aucun');
  await rounds(page, 5);
  await launch(page);
  const show = filmOf(page, await heard(page));
  await page.getByText('De quel film, série ou dessin animé ?').waitFor();
  await shot(page, 'show-qcm');
  await pick(page, '.quiz-qcm-option', (t) => t === norm(show));
  await page.locator('.quiz-correct').waitFor();
  return page;
});

scenario('film: online, rounds follow by themselves', async () => {
  const host = await hostPage();
  await loadPlaylist(host);
  await filmButton(host).click();
  await host.getByText('Chacun sur son téléphone').click();
  await rounds(host, 5);
  await launch(host);
  const ana = await phone((await host.locator('.net-pin-value').innerText()).trim(), 'Ana');
  await on(ana, 'lobby');
  await host.locator('.net-start-btn').click();
  for (let round = 1; round <= 2; round++) {
    await host.getByText(`Manche ${round} / 5`).waitFor();
    await host.getByText('Révéler la réponse').waitFor();
    const film = filmOf(host, await heard(host));
    await answer(ana, film, true);
    await ana.getByText('Bonne réponse').waitFor();
    assert.equal(norm(await host.locator('.net-answer strong').innerText()), norm(film));
    if (round === 1) await shot(host, 'film-online');
  }
  host.problems.push(...ana.problems);
  return host;
});

scenario('online: late player, host leaves', async () => {
  const { host, pin } = await openRoom('Disney', 5);
  const ana = await phone(pin, 'Ana');
  await on(ana, 'lobby');
  await host.locator('.net-start-btn').click();
  await heard(host);
  const late = await phone(pin, 'Zoé');
  await on(late, 'game');
  await host.context().close();
  await ana.getByText('Hôte déconnecté').waitFor();
  return late;
});

async function lobby({ tile = 'Musiques de films', count = 5, names, target, options = [] }) {
  const host = await hostPage();
  await loadPlaylist(host, tile);
  if (target) await host.locator('.quiz-option:enabled', { hasText: target }).click();
  await host.getByText('Chacun sur son téléphone').click();
  await rounds(host, count);
  await byHand(host);
  await launch(host);
  const pin = (await host.locator('.net-pin-value').innerText()).trim();
  const phones = [];
  for (const name of names) { phones.push(await phone(pin, name)); await on(phones.at(-1), 'lobby'); }
  for (const label of options) await host.locator('.net-options button', { hasText: label }).click();
  return { host, phones };
}
const playing = async (host, round) => {
  await host.getByText(`Manche ${round} / 5`).waitFor();
  await host.getByText('Révéler la réponse').waitFor();
  return heard(host);
};

scenario('online: teams, jokers, finale, reactions', async () => {
  const { host, phones: [ana, bob, zoe] } = await lobby({ names: ['Ana', 'Bob', 'Zoé'], options: ['2 équipes', 'Finale', 'Jokers'] });
  await ana.locator('.team-btn', { hasText: 'Rouges' }).click();
  await bob.locator('.team-btn', { hasText: 'Bleus' }).click();
  await zoe.locator('.team-btn', { hasText: 'Bleus' }).click();
  await zoe.locator('.team-btn[aria-pressed="true"]', { hasText: 'Bleus' }).waitFor();
  await ana.getByRole('button', { name: 'Envoyer 🔥' }).first().click();
  await host.locator('.net-reactions span', { hasText: '🔥' }).waitFor({ state: 'attached' });
  await shot(host, 'teams-lobby');
  await shot(ana, 'teams-phone-lobby');
  await host.locator('.net-start-btn').click();
  for (let round = 1; round <= 5; round++) {
    const track = await playing(host, round);
    await on(ana, 'game');
    if (round === 1) {
      await ana.getByText('50/50').click();
      await ana.locator('.hidden-by-joker').nth(1).waitFor({ state: 'attached' });
      assert.equal(await ana.locator('.hidden-by-joker').count(), 2);
      assert.ok(!(await ana.locator('.hidden-by-joker').allTextContents()).map(norm).includes(norm(track.title)));
      await bob.locator('.joker-btn', { hasText: 'Points doublés' }).click();
      await bob.locator('.joker-btn[aria-pressed="true"]').waitFor();
      await shot(ana, 'jokers-phone');
    }
    if (round === 5) await ana.getByText('Finale : points doublés').waitFor();
    await answer(ana, track.title, true);
    await answer(bob, track.title, round === 1 || round === 5);
    await answer(zoe, track.title, false);
    await host.locator('.team-scores').waitFor();
    if (round === 1) { await sleep(700); await shot(host, 'teams-reveal'); }
    if (round === 1 || round === 5) {
      const gain = async (name) => Number((await host.locator('.net-lb-row', { hasText: name }).locator('.net-lb-delta').innerText()).replace(/\D/g, ''));
      assert.ok(await gain('Bob') >= 2000, 'doubled points');
      if (round === 1) assert.ok(await gain('Ana') <= 1500, 'plain points');
      else assert.ok(await gain('Ana') >= 2000, 'finale points');
    }
    if (round === 2) {
      assert.equal(await ana.locator('.joker-btn', { hasText: '50/50' }).isDisabled(), true);
      await bob.reload();
      await bob.fill('#input-name', 'Bob');
      await bob.click('#btn-join');
    }
    await host.getByText(round === 5 ? 'Voir le podium' : 'Manche suivante').click();
  }
  await host.getByText('Les Rouges gagnent !').waitFor();
  await on(ana, 'final');
  await ana.getByText('Équipe des Rouges').waitFor();
  await ana.getByText('Partager mon score').waitFor();
  await sleep(700);
  await shot(host, 'teams-final');
  await shot(ana, 'teams-phone-final');
  for (const p of [ana, bob, zoe]) host.problems.push(...p.problems);
  return host;
});

const audioPaused = (host) => host.evaluate(() => document.querySelector('audio').paused);
const buzz = async (page) => { await page.locator('#buzzer:enabled').waitFor(); await page.locator('#buzzer').tap(); };
const scoreOf = async (host, name) => Number((await host.locator('.net-lb-row', { hasText: name }).locator('.net-lb-score').innerText()).replace(/\D/g, ''));

scenario('buzzer: a phone animates, wrong buzz, pause, skip, scores', async () => {
  const { host, phones: [ana, bob] } = await lobby({ names: ['Ana', 'Bob'], options: ['Buzzer'] });
  const pin = (await host.locator('.net-pin-value').innerText()).trim();
  await host.getByText('Animer depuis mon téléphone').click();
  await host.getByAltText('QR code pour animer la partie').waitFor();
  await shot(host, 'buzzer-lobby');
  assert.equal(await host.getByAltText('QR code pour rejoindre la partie').count(), 0, 'one code at a time');
  const remoteKey = host.remoteKey;
  assert.match(remoteKey, /^[0-9a-f]{32}$/);
  const forged = await newPage();
  await forged.goto(`${BASE}/animateur#${pin}.${'0'.repeat(32)}`);
  await forged.getByText('Partie introuvable').waitFor();
  const remote = await newPage({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  await remote.goto(`${BASE}/animateur#${pin}.${remoteKey}`);
  await remote.getByText('Lance la partie depuis le grand écran').waitFor();
  await host.getByText('Téléphone animateur connecté').waitFor();
  await host.locator('.net-start-btn').click();

  const track = await playing(host, 1);
  await on(ana, 'game');
  await shot(ana, 'buzzer-phone');
  assert.equal(await ana.locator('.option-btn').count(), 0);
  assert.equal(await host.locator('.net-option-preview').count(), 0);
  assert.equal(norm(await remote.locator('#answer').innerText()), norm(track.title));
  await buzz(ana);
  await ana.getByText('À toi !').waitFor();
  await bob.getByText('Ana a buzzé !').waitFor();
  await host.getByText('Ana répond !').waitFor();
  assert.equal(await bob.locator('#buzzer').isDisabled(), true);
  assert.equal(await audioPaused(host), true);
  assert.equal(await host.getByText(track.title, { exact: true }).count(), 0, 'the answer stays hidden');
  await shot(host, 'buzzer-host');
  await shot(remote, 'buzzer-remote');
  await shot(ana, 'buzzer-mine');
  await remote.getByRole('button', { name: 'Faux' }).tap();
  await ana.getByText('Tu pourras rebuzzer').waitFor();
  assert.equal(await ana.locator('#buzzer').isDisabled(), true);
  await host.waitForFunction(() => !document.querySelector('audio').paused);
  await buzz(bob);
  await remote.getByRole('button', { name: 'Juste' }).tap();
  await on(bob, 'reveal');
  await bob.getByText('Bonne réponse !').waitFor();
  await on(ana, 'reveal');
  await ana.getByText('Raté…').waitFor();
  assert.ok(await scoreOf(host, 'Bob') >= 1000);
  assert.equal(await scoreOf(host, 'Ana'), 0);
  await sleep(300);
  await shot(host, 'buzzer-reveal');

  await remote.getByText('Corriger les scores').tap();
  await remote.getByRole('button', { name: 'Ajouter 500 points à Ana' }).tap();
  await ana.getByText('500 pts · 2e sur 2').waitFor();
  assert.equal(await scoreOf(host, 'Ana'), 500);
  await host.getByRole('button', { name: 'Corriger les scores' }).click();
  await host.getByRole('button', { name: 'Retirer 500 points à Ana' }).click();
  await ana.getByText(/^0 pts · 2e sur 2/).waitFor();
  await shot(host, 'adjust-host');
  await shot(remote, 'adjust-remote');
  await remote.getByRole('button', { name: 'Manche suivante' }).tap();

  await playing(host, 2);
  await host.getByRole('button', { name: 'Pause' }).click();
  await ana.getByText('⏸ Pause').waitFor();
  assert.equal(await ana.locator('#buzzer').isDisabled(), true);
  const frozen = await ana.locator('#timer-bar').evaluate((el) => el.style.transform);
  await sleep(1200);
  assert.equal(await ana.locator('#timer-bar').evaluate((el) => el.style.transform), frozen);
  assert.equal(await audioPaused(host), true);
  await host.getByRole('button', { name: 'Reprendre' }).click();
  const skipped = await heard(host);
  await host.getByRole('button', { name: 'Passer' }).click();
  await on(ana, 'scoreboard');
  await on(ana, 'game');
  const other = await playing(host, 2);
  assert.notEqual(other.title, skipped.title);
  await buzz(ana);
  await host.getByRole('button', { name: 'Voir la réponse' }).click();
  await host.locator('.net-answer').getByText(other.title, { exact: true }).waitFor();
  await host.getByRole('button', { name: 'Faux' }).click();
  await on(bob, 'reveal');
  await bob.getByText('Personne n’a trouvé').waitFor();
  await host.getByText('Arrêter là').click();
  await remote.getByText('Partie terminée').waitFor();
  host.problems.push(...ana.problems, ...bob.problems, ...remote.problems);
  return host;
});

scenario('lives: three mistakes and out, the last one standing wins', async () => {
  const { host, phones: [ana, bob, zoe] } = await lobby({ names: ['Ana', 'Bob', 'Zoé'], options: ['3 vies'] });
  await host.locator('.net-start-btn').click();
  for (let round = 1; round <= 4; round++) {
    const track = await playing(host, round);
    if (round === 1) { await on(ana, 'game'); await shot(ana, 'lives-phone'); }
    await answer(ana, track.title, true);
    await answer(bob, track.title, round === 1);
    if (round < 4) await answer(zoe, track.title, false);
    else { await zoe.getByText('Tu es éliminé, mais').waitFor(); assert.equal(await zoe.locator('.option-btn:enabled').count(), 0); }
    await host.locator('.net-leaderboard').waitFor();
    if (round === 1) { await on(zoe, 'reveal'); assert.equal(await zoe.locator('#reveal-lives').innerText(), '❤️❤️🖤'); }
    if (round === 3) {
      await host.getByText('Zoé : éliminé').waitFor();
      await zoe.getByText('Tu es éliminé !').waitFor();
      await shot(host, 'lives-reveal');
      await shot(zoe, 'lives-out');
    }
    await host.getByText(round === 4 ? 'Voir le podium' : 'Manche suivante').click();
  }
  await host.getByText('Ana a tenu le plus longtemps !').waitFor();
  await on(bob, 'final');
  await bob.getByText('Tu termines 2e sur 3').waitFor();
  await sleep(700);
  await shot(host, 'lives-final');
  await shot(bob, 'lives-phone-final');
  host.problems.push(...ana.problems, ...bob.problems, ...zoe.problems);
  return host;
});

scenario('mixed: the question changes from one track to the next', async () => {
  const page = await hostPage();
  await loadPlaylist(page);
  await filmButton(page).getByText('titres reconnus').waitFor({ timeout: 45_000 });
  await option(page, 'Mixte');
  await option(page, 'QCM');
  await more(page);
  await option(page, 'Aucun');
  await byHand(page);
  await rounds(page, 10);
  await launch(page);
  const asked = new Set();
  for (let i = 0; i < 10; i++) {
    const track = await heard(page);
    const question = await page.locator('.quiz-mystery-label').innerText();
    asked.add(question);
    const right = question.includes('film') ? filmOf(page, track) : question.includes('artiste') ? track.artist : track.title;
    await pick(page, '.quiz-qcm-option', (t) => t === norm(right));
    await page.locator('.quiz-correct').waitFor();
    await next(page);
  }
  assert.ok(asked.size >= 2, [...asked].join());
  return page;
});

scenario('reports: a player reports, the host corrects', async () => {
  const { host, phones: [ana] } = await lobby({ names: ['Ana'] });
  await host.locator('.net-start-btn').click();
  const track = await playing(host, 1);
  await answer(ana, track.title, true);
  await on(ana, 'reveal');
  await ana.getByText('Signaler une erreur').click();
  await ana.getByText('Mauvais film').click();
  await ana.getByText('c’est signalé').waitFor();
  await host.getByText('Signaler une erreur').click();
  await host.getByRole('button', { name: 'Problème de son' }).click();
  await host.getByText("Merci, c'est signalé").waitFor();

  const admin = await hostPage();
  await admin.locator('.qz-reports-btn', { hasText: '1' }).click();
  const card = admin.locator('.reports-card').first();
  await card.getByText(/mauvais film ou série, problème de son/).waitFor();
  await card.getByLabel('Titre').fill('Titre <b>corrigé</b>');
  await card.getByLabel(/^Film/).fill('Film corrigé');
  await sleep(500);
  await shot(admin, 'reports');
  await card.getByRole('button', { name: 'Enregistrer' }).click();
  await admin.getByText('Corrections en place').waitFor();

  const api = admin.context().request;
  const playlist = new URL(await host.evaluate(() => performance.getEntriesByType('resource').find((r) => r.name.includes('/api/playlist')).name)).searchParams.get('id');
  const read = async (route) => (await api.get(`${BASE}/api/${route}?id=${playlist}`)).json();
  assert.equal((await read('playlist')).find((t) => t.id === track.id).title, 'Titre <b>corrigé</b>');
  assert.equal((await read('films'))[track.id].film, 'Film corrigé');
  const post = (data) => api.post(`${BASE}/api/reports`, { data });
  await post({ action: 'correct', id: track.id, title: 'x', artist: 'y', excluded: true });
  assert.equal((await read('playlist')).some((t) => t.id === track.id), false);
  await post({ action: 'undo', id: track.id });
  assert.equal((await read('playlist')).find((t) => t.id === track.id).title, track.title);
  assert.equal((await post({ action: 'correct', id: '__proto__', title: 'x', artist: 'y' })).status(), 400);

  const stranger = (await newPage()).context().request;
  assert.equal((await stranger.get(`${BASE}/api/reports`)).status(), 401);
  assert.equal((await stranger.post(`${BASE}/api/reports`, { data: { action: 'undo', id: '1' } })).status(), 401);
  admin.problems.push(...ana.problems, ...host.problems);
  return admin;
});

scenario('profiles: progress is kept only when asked, and can be erased', async () => {
  const host = await hostPage();
  await loadPlaylist(host, 'Disney');
  await host.getByText('Chacun sur son téléphone').click();
  await rounds(host, 5);
  await byHand(host);
  await launch(host);
  const pin = (await host.locator('.net-pin-value').innerText()).trim();
  const bob = await phone(pin, 'Bob');
  const ana = await newPage({ viewport: { width: 375, height: 812 } });
  await ana.goto(`${BASE}/?pin=${pin}`);
  assert.equal(await ana.locator('#input-keep').isChecked(), false);
  await ana.fill('#input-name', 'Ana');
  await ana.check('#input-keep');
  await ana.click('#btn-join');
  await on(ana, 'lobby');
  await on(bob, 'lobby');
  await host.locator('.net-start-btn').click();
  for (let round = 1; round <= 2; round++) {
    const track = await playing(host, round);
    await Promise.all([answer(ana, track.title, round === 1), answer(bob, track.title, false)]);
    await host.getByText('Manche suivante').waitFor();
    await host.getByText(round === 2 ? 'Arrêter là' : 'Manche suivante').click();
  }
  await on(ana, 'final');
  await ana.locator('#final-profile').click();
  await ana.getByText('50 %').first().waitFor();
  await ana.getByText('Disney (1 partie)').waitFor();
  await shot(ana, 'profile-phone');

  const admin = await hostPage();
  await admin.getByRole('button', { name: 'Joueurs', exact: true }).click();
  await admin.locator('.reports-card summary', { hasText: 'Ana' }).click();
  await admin.getByText('Disney (1 partie)').waitFor();
  assert.equal(await admin.getByText('Bob').count(), 0, 'Bob did not ask to be remembered');
  await sleep(500);
  await shot(admin, 'players');

  const key = await ana.evaluate(() => localStorage.getItem('quizeo:profile'));
  const tablet = await newPage();
  await tablet.goto(`${BASE}/profil#${key}`);
  await tablet.getByText('Disney (1 partie)').waitFor();
  assert.ok(!tablet.url().includes(key));
  const stranger = tablet.context().request;
  assert.equal((await stranger.get(`${BASE}/api/profiles`)).status(), 401);
  assert.equal((await stranger.post(`${BASE}/api/profile`, { data: { key: 'constructor' } })).status(), 400);

  ana.on('dialog', (d) => d.accept());
  await ana.getByText('Effacer ma progression').click();
  await ana.getByText('Ta progression est effacée').waitFor();
  assert.deepEqual(await (await admin.context().request.get(`${BASE}/api/profiles`)).json(), []);
  host.problems.push(...ana.problems, ...bob.problems, ...admin.problems, ...tablet.problems);
  return host;
});

scenario('share: the QR code opens a score page', async () => {
  const page = await hostPage();
  await start(page, 'Multi-joueurs', {});
  await heard(page);
  await page.getByText('Arrêter').click();
  await page.getByText('Partager le score').click();
  const link = await page.evaluate(async () => {
    const img = document.querySelector('.quiz-qr-card img');
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: 600, height: 600 });
    canvas.getContext('2d').drawImage(img, 0, 0, 600, 600);
    return (await new BarcodeDetector({ formats: ['qr_code'] }).detect(canvas))[0]?.rawValue;
  });
  assert.match(link, /^http:\/\/[\d.]+:\d+\/score#j=/);
  const mobile = await newPage({ viewport: { width: 375, height: 812 } });
  await mobile.goto(`${BASE}/score${new URL(link).hash}`);
  await mobile.getByText('Joueur 2').waitFor();
  await mobile.goto('about:blank');
  await mobile.goto(`${BASE}/score#s=290&m=2100&c=5&n=10`);
  await mobile.getByText('sur 2 100 · 5 / 10 bonnes réponses').or(mobile.getByText(/5 \/ 10 bonnes réponses/)).first().waitFor();
  await shot(mobile, 'score');
  await mobile.getByRole('button', { name: 'Partager', exact: true }).click();
  await mobile.goto('about:blank');
  await mobile.goto(`${BASE}/score#j=${encodeURIComponent('<img src=x onerror=alert(1)>~5')}`);
  await mobile.getByText('<img src=x').first().waitFor();
  assert.equal(await mobile.locator('img').count(), 0);
  page.problems.push(...mobile.problems);
  return page;
});

scenario('capacity: a hundred phones in one game, floods cut off', async () => {
  const { host, phones: [ana] } = await lobby({ names: ['Ana'] });
  const pin = (await host.locator('.net-pin-value').innerText()).trim();
  const open = (query) => new Promise((resolve) => {
    const ws = new Socket(`ws://127.0.0.1:${PORT}/ws?${query}`);
    ws.log = [];
    ws.on('error', () => {});
    ws.on('message', (d) => { const m = JSON.parse(d); m.at = performance.now(); ws.log.push(m); if (ws.log.length === 1) resolve(ws); });
  });
  const seen = async (ws, type) => { for (;;) { const m = ws.log.find((x) => x.type === type); if (m) return m; await sleep(5); } };
  const players = await Promise.all(Array.from({ length: 99 }, (_, i) => open(`pin=${pin}&name=Joueur ${i + 1}`)));
  assert.equal((await open(`pin=${pin}&name=Late`)).log[0].code, 'ROOM_FULL');
  await host.getByText('Lancer la partie (100 joueurs)').waitFor();
  await sleep(500);
  await shot(host, 'hundred-lobby');
  await host.locator('.net-start-btn').click();
  const track = await playing(host, 1);
  const starts = (await Promise.all(players.map((p) => seen(p, 'round_started')))).map((m) => m.at);
  assert.ok(players.every((p) => !p.log.some((m) => 'correct_index' in m || 'track' in m)), 'the answer must not leak');
  await answer(ana, track.title, false);
  const right = (await seen(players[0], 'round_started')).options.findIndex((o) => norm(o) === norm(track.title));
  const sent = performance.now();
  players.forEach((p) => p.send(JSON.stringify({ type: 'submit_answer', choice_index: right })));
  const reveals = (await Promise.all(players.map((p) => seen(p, 'answer_revealed')))).map((m) => m.at);
  const memory = Number(execFileSync('ps', ['-o', 'rss=', '-p', String(server.pid)])) / 1024;
  console.log(`      100 phones: question spread ${(Math.max(...starts) - Math.min(...starts)).toFixed(0)} ms, all answers revealed in ${(Math.max(...reveals) - sent).toFixed(0)} ms, server at ${memory.toFixed(0)} MB`);
  await host.getByText('Arrêter là').click();
  await host.getByText('Et 90 autres').waitFor();
  await on(ana, 'final');
  assert.equal(await ana.locator('#final-list .score-row').count(), 11);
  assert.equal(await ana.locator('#final-list .score-row.me .score-rank').innerText(), '100');
  await ana.getByText('Tu termines 100e sur 100').waitFor();
  await sleep(1200);
  await shot(host, 'hundred-final');
  await shot(ana, 'hundred-phone');
  const flooder = players[0];
  const closed = new Promise((r) => flooder.on('close', r));
  for (let k = 0; k < 200; k++) flooder.send('{}');
  await closed;
  players.forEach((ws) => ws.terminate());

  const home = await hostPage();
  await home.locator('.pg-pin').waitFor();
  await sleep(900);
  for (const [name, width, height] of [['desktop', 1440, 900], ['tv', 1920, 1080], ['tablet', 768, 1024], ['phone', 375, 812], ['short', 1024, 600], ['small', 320, 568]]) {
    await home.setViewportSize({ width, height });
    assert.equal(await home.evaluate(() => { const el = document.querySelector('.qz-home'); return [...el.querySelectorAll('button, h1, .pg-pin, .qr-code')].every((n) => { const r = n.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }); }), true, `home fits at ${width}`);
    await shot(home, `home-${name}`);
  }
  await home.setViewportSize({ width: 1440, height: 900 });
  await home.getByTitle('Thème').click();
  await shot(home, 'home-light');
  await blindTest(home);
  await home.getByRole('button', { name: 'Disney' }).click();
  await home.locator('.quiz-config-music').waitFor();
  await sleep(500);
  await home.setViewportSize({ width: 375, height: 812 });
  await shot(home, 'config-phone');
  host.problems.push(...ana.problems, ...home.problems);
  return host;
});

/** Everybody types and votes until the podium. The first player always finds the truth. */
/** No figures: "Invention 3" is refused when the answer is 3. */
const invention = (i) => `Invention ${'bcdfgh'[i]}`;

async function playBluff(host, phones, rounds, shots) {
  await host.getByRole('button', { name: 'Commencer' }).waitFor();
  if (shots) { await shot(host, 'bluff-intro'); await shot(phones[0], 'phone-bluff-intro'); }
  for (const p of phones) await p.getByText('Je suis prêt').tap();
  const { bluff } = QUESTIONS;
  for (let round = 1; round <= rounds; round++) {
    await host.locator('.pg-bar', { hasText: `${round} / ${rounds}` }).waitFor();
    const text = await host.locator('.pg-stage h1').innerText();
    const { truth } = bluff.find((q) => q.text === text);
    await phones[0].locator('#party-bluff').fill(truth);
    await phones[0].getByRole('button', { name: 'Envoyer' }).tap();
    await phones[0].getByText('ou presque').waitFor();
    if (round === 1) {
      await phones[1].getByText('Donne-moi une idée').tap();
      await phones[1].waitForFunction(() => document.getElementById('party-bluff').value);
      if (shots) { await shot(host, 'bluff-write'); await shot(phones[0], 'phone-bluff-write'); }
      // What was being typed survives a pause and a lost connection.
      await host.getByRole('button', { name: 'Pause' }).click();
      await phones[1].getByText('Pause').waitFor();
      await host.getByRole('button', { name: 'Reprendre' }).click();
      await phones[1].evaluate(() => window.sockets.at(-1).close());
      await phones[1].getByText('Reconnexion').waitFor();
      await phones[1].locator('#party-bluff').waitFor();
      assert.ok(await phones[1].inputValue('#party-bluff'));
    }
    for (const [i, p] of phones.entries()) {
      await p.locator('#party-bluff').fill(invention(i));
      await p.getByRole('button', { name: 'Envoyer' }).tap();
    }
    await host.locator('.pg-options li').nth(3).waitFor();
    if (round === 1 && shots) { await shot(host, 'bluff-vote'); await shot(phones[0], 'phone-bluff-vote'); }
    assert.equal(await host.locator('.is-truth').count(), 0);
    for (const [i, p] of phones.entries()) {
      await p.locator('.party-choices').waitFor();
      assert.equal(await p.locator('.option-btn', { hasText: 'Ta réponse' }).isDisabled(), true);
      await pick(p, '.option-btn', (t) => t === (i === 0 ? truth : invention(0)));
    }
    await host.locator('.is-truth', { hasText: truth }).waitFor();
    await phones[0].getByText('Tu as piégé').waitFor();
    if (round === 1 && shots) { await sleep(3500); await shot(host, 'bluff-reveal'); await shot(phones[0], 'phone-bluff-reveal'); }
    await host.getByRole('button', { name: round === rounds ? 'Voir le podium' : 'Question suivante' }).click();
  }
  await host.getByText('Résultats finaux').waitFor();
}

async function playWho(host, phones, rounds, shots) {
  for (const p of phones) await p.getByText('Je suis prêt').tap();
  for (let round = 1; round <= rounds; round++) {
    await host.locator('.pg-bar', { hasText: `${round} / ${rounds}` }).waitFor();
    await host.getByText('Votez en secret').waitFor();
    if (round === 1 && shots) { await shot(host, 'who-vote'); await shot(phones[0], 'phone-who-vote'); }
    for (const [i, p] of phones.entries()) {
      await p.locator('#party .party-question').waitFor();
      await p.locator('.option-btn:enabled').nth(i === 0 ? 0 : 1).tap();
    }
    await host.locator('.pg-votes .is-chosen').waitFor();
    if (round === 1 && shots) { await sleep(2000); await shot(host, 'who-reveal'); await shot(phones[1], 'phone-who-reveal'); }
    await host.getByRole('button', { name: round === rounds ? 'Voir le podium' : 'Question suivante' }).click();
  }
  await host.getByText('Résultats finaux').waitFor();
}

async function party(names) {
  const host = await hostPage();
  await host.setViewportSize({ width: 1440, height: 900 });
  const pin = (await host.locator('.pg-pin').innerText()).trim();
  const phones = [];
  for (const name of names) { phones.push(await phone(pin, name)); await on(phones.at(-1), 'lobby'); }
  return { host, phones, pin };
}
const fits = async (page, label) => assert.ok(await page.evaluate(() => {
  const el = document.querySelector('.pg-stage, .pg-world-board, .pg-demo-card') ?? document.querySelector('.qz-home') ?? document.querySelector('.screen.active');
  return el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth;
}), `${label}: nothing sticks out sideways`);

scenario('evening: Le Bluff, Qui de nous ? and a blind test with one code', async () => {
  const { host, phones, pin } = await party(['Ana', 'Bob', 'Zoé', 'Jo', 'Max', 'Lou']);
  await host.getByText('6 joueurs dans la salle').waitFor();
  await sleep(800);
  await shot(host, 'games-home');
  await host.locator('.pg-tile.pg-bluff').click();
  await host.getByRole('button', { name: '4', exact: true }).click();
  await shot(host, 'games-sheet');
  await host.getByText('Lancer pour 6 joueurs').click();
  await playBluff(host, phones, 4, true);
  await shot(host, 'bluff-final');
  await host.getByText('Classement général').click();
  await host.getByText('Ana mène la partie').waitFor();
  assert.match(norm(await host.locator('.pg-board tbody tr').first().innerText()), /Ana 10 10$/);
  await phones[0].locator('#screen-lobby .evening', { hasText: '10 points' }).waitFor();
  await shot(host, 'evening-one');
  await shot(phones[0], 'phone-evening');

  // A phone that sleeps through the start of a game keeps its points.
  await phones[5].context().setOffline(true);
  await phones[5].evaluate(() => window.sockets.at(-1).close());
  await host.getByText('Autre jeu').click();
  await host.getByText('5 joueurs dans la salle').waitFor();
  await host.locator('.pg-tile.pg-who').click();
  await host.getByRole('button', { name: '6', exact: true }).click();
  await host.getByText('Lancer pour 5 joueurs').click();
  await playWho(host, phones.slice(0, 5), 6, true);
  await host.getByText('Classement général').click();
  await host.locator('.pg-board tbody tr', { hasText: 'Lou' }).waitFor();
  await phones[5].context().setOffline(false);
  await on(phones[5], 'lobby');
  await phones[5].locator('#screen-lobby .evening', { hasText: 'pas joué' }).waitFor();

  // Reloading the big screen finds the same room and the same evening.
  await host.reload();
  await host.getByText('6 joueurs dans la salle').waitFor();
  assert.equal((await host.locator('.pg-pin').innerText()).trim(), pin);
  await blindTest(host);
  await host.locator('.qz-cat', { hasText: 'Disney' }).click();
  await host.getByText('Retrouver les joueurs').waitFor();
  await rounds(host, 5);
  await byHand(host);
  await launch(host);
  await host.getByText('Lancer la partie (6 joueurs)').click();
  const track = await playing(host, 1);
  await Promise.all(phones.map((p, i) => answer(p, track.title, i === 1)));
  await host.locator('.net-leaderboard').waitFor();
  await host.getByText('Arrêter là').click();
  await host.getByText('Classement général').click();
  await host.locator('.pg-board thead', { hasText: 'Blind test' }).waitFor();
  await sleep(500);
  for (const [name, width, height] of [['desktop', 1440, 900], ['tv', 1920, 1080], ['small', 1024, 740], ['phone', 375, 812]]) {
    await host.setViewportSize({ width, height });
    await fits(host, `evening ${name}`);
    await shot(host, `evening-${name}`);
  }
  await host.setViewportSize({ width: 1440, height: 900 });
  await host.getByText('Finir la partie').click();
  await host.getByText(/gagne(nt)? la partie !/).waitFor();
  await shot(host, 'evening-end');
  await host.getByRole('button', { name: 'Nouvelle partie' }).click();
  await host.waitForFunction((old) => { const p = document.querySelector('.pg-pin')?.textContent; return p && p !== old; }, pin);
  await phones[0].getByText('Partie terminée').waitFor();
  for (const p of phones) host.problems.push(...p.problems);
  return host;
});

scenario('evening: surprise, games follow one another', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé']);
  await host.getByText('Trio surprise').click();
  const played = [];
  for (let i = 0; i < 3; i++) {
    const kind = await (await host.waitForFunction(() => (/pg-(bluff|who|draw|number|photo|together|chain|world(?!-)|band(?!-)|sync|spy|dial|taboo|mime|list|wolf|lie|bomb|race|steal|crazy|lynx|spark|monster|tale|sport)(?= |$)/.exec(document.querySelector('.pg-screen')?.className)?.[1] ?? (document.querySelector('.net-game') ? 'blind' : null)), null, { timeout: 45_000 })).jsonValue();
    played.push(kind);
    if (kind === 'blind') {
      await host.getByText('Révéler la réponse').waitFor({ timeout: 30_000 });
      const track = await heard(host);
      await Promise.all(phones.map((p) => answer(p, track.title, true)));
      await host.locator('.net-leaderboard').waitFor();
      await host.getByText('Arrêter là').click();
    } else {
      await host.getByRole('button', { name: 'Commencer' }).click();
      await host.locator('.pg-intro').waitFor({ state: 'detached' });
      // Without anything written there would be nothing to look for.
      if (kind === 'lie') await Promise.all(phones.map((p) => p.evaluate(() => wsSend('party_trio', { texts: ['un', 'deux', 'trois'] }))));
      // Without anybody answering, the host can always move on.
      const skip = host.locator('.pg-controls .pg-btn');
      while (!/suivant|Terminer|podium|On continue/.test(await skip.innerText())) { await skip.click(); await sleep(400); }
      await host.getByText('Arrêter là').click();
    }
    await host.getByText('Classement général').click();
    if (i < 2) await host.getByText('Enchaîner').click();
  }
  assert.equal(new Set(played).size, 3, played.join());
  if (process.env.SHOTS) console.log(`      surprise: ${played.join(", ")}`);
  await host.locator('.pg-board tbody tr').nth(2).waitFor();
  for (const p of phones) host.problems.push(...p.problems);
  return host;
});

const SIZES = [['desktop', 1440, 900], ['tv', 1920, 1080], ['small', 1024, 740], ['phone', 375, 812]];
async function everySize(host, label) {
  for (const [name, width, height] of SIZES) {
    await host.setViewportSize({ width, height });
    await fits(host, `${label} ${name}`);
    await shot(host, `${label}-${name}`);
  }
  await host.setViewportSize({ width: 1440, height: 900 });
}

/** Draws a fish: a body, a tail and an eye. */
async function scribble(phone) {
  const box = await phone.locator('.pad-canvas').boundingBox();
  for (const line of [
    [[0.8, 0.5], [0.65, 0.33], [0.45, 0.3], [0.3, 0.45], [0.12, 0.3], [0.12, 0.7], [0.3, 0.55], [0.45, 0.7], [0.65, 0.67], [0.8, 0.5]],
    [[0.65, 0.45], [0.66, 0.46]],
  ]) {
    await phone.mouse.move(box.x + line[0][0] * box.width, box.y + line[0][1] * box.height);
    await phone.mouse.down();
    for (const [x, y] of line.slice(1)) await phone.mouse.move(box.x + x * box.width, box.y + y * box.height, { steps: 4 });
    await phone.mouse.up();
  }
}

async function openGame(host, phones, id, rounds) {
  await host.locator(`.pg-tile.pg-${id}`).click();
  await host.getByRole('button', { name: String(rounds), exact: true }).click();
  if (!phones.length) return;
  await host.getByText(`Lancer pour ${phones.length} joueurs`).click();
  for (const p of phones) await p.getByText('Je suis prêt').tap();
}

scenario('evening: Dessine et devine', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé']);
  await openGame(host, phones, 'draw', 1);
  for (let turn = 1; turn <= 3; turn++) {
    await host.locator('.pg-bar', { hasText: `${turn} / 3` }).waitFor();
    await host.getByRole('heading', { name: /choisit un mot/ }).waitFor();
    const name = (await host.locator('.pg-stage h1').innerText()).split(' ')[0];
    const drawer = phones[['Ana', 'Bob', 'Zoé'].indexOf(name)];
    const [quick, slow] = phones.filter((p) => p !== drawer);
    if (turn === 1) await shot(drawer, 'phone-draw-pick');
    await drawer.locator('.option-btn').nth(turn - 1).tap();
    await drawer.locator('.pad-canvas').waitFor();
    const word = await drawer.locator('.party-question').innerText();
    const box = await drawer.locator('.pad-canvas').boundingBox();
    const line = async (points) => {
      await drawer.mouse.move(box.x + points[0][0] * box.width, box.y + points[0][1] * box.height);
      await drawer.mouse.down();
      for (const [x, y] of points.slice(1)) await drawer.mouse.move(box.x + x * box.width, box.y + y * box.height, { steps: 8 });
      await drawer.mouse.up();
    };
    const ink = () => host.locator('.pg-canvas').evaluate((c) => {
      const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] < 700) n += 1;
      return n / (c.width * c.height);
    });
    await line([[0.2, 0.8], [0.2, 0.4], [0.5, 0.1], [0.8, 0.4], [0.8, 0.8], [0.2, 0.8]]);
    await drawer.getByRole('button', { name: 'Rouge' }).tap();
    await drawer.getByRole('button', { name: 'Épais' }).tap();
    await line([[0.4, 0.75], [0.6, 0.75]]);
    await sleep(300);
    const drawn = await ink();
    assert.ok(drawn > 0.03, `the drawing reaches the big screen (${drawn})`);
    await drawer.getByRole('button', { name: 'Annuler' }).tap();
    await sleep(200);
    assert.ok(await ink() < drawn, 'undone on the big screen too');
    await slow.locator('#party-guess').fill('zzzz');
    await slow.getByRole('button', { name: 'Proposer' }).tap();
    await slow.getByText('« zzzz » : non').waitFor();
    assert.equal(await slow.inputValue('#party-guess'), '');
    await host.locator('.pg-tries', { hasText: 'zzzz' }).waitFor();
    if (turn === 1) {
      await everySize(host, 'draw');
      await shot(drawer, 'phone-draw');
      await shot(slow, 'phone-draw-guess');
      await fits(drawer, 'pad');
      await drawer.setViewportSize({ width: 320, height: 568 });
      await fits(drawer, 'small pad');
      await shot(drawer, 'phone-draw-320');
      await drawer.setViewportSize({ width: 375, height: 812 });
      // Both ends find the drawing again.
      await host.reload();
      await host.locator('.pg-canvas').waitFor();
      await sleep(200);
      assert.ok(await ink() > 0.02);
      await drawer.evaluate(() => window.sockets.at(-1).close());
      await drawer.getByText('Reconnexion').waitFor();
      await drawer.locator('.pad-canvas').waitFor();
    }
    await quick.locator('#party-guess').fill(word.toUpperCase());
    await quick.getByRole('button', { name: 'Proposer' }).tap();
    await quick.getByText('Trouvé !').waitFor();
    await host.locator('.pg-found', { hasText: 'a trouvé' }).waitFor();
    if (turn === 2) await host.getByRole('button', { name: 'Ne plus attendre' }).click();
    else {
      await slow.locator('#party-guess').fill(word);
      await slow.getByRole('button', { name: 'Proposer' }).tap();
    }
    await host.getByRole('heading', { name: word, exact: true }).waitFor();
    if (turn === 1) { await sleep(900); await shot(host, 'draw-reveal'); await shot(drawer, 'phone-draw-reveal'); }
    await host.getByRole('button', { name: turn === 3 ? 'Voir le podium' : 'Question suivante' }).click();
  }
  await host.getByText('Résultats finaux').waitFor();
  await host.getByText('Rejouer avec les mêmes joueurs').click();
  await host.getByText('0 sur 3 prêts').waitFor();
  for (const p of phones) host.problems.push(...p.problems);
  return host;
});

scenario('evening: Le bon chiffre', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé']);
  await openGame(host, phones, 'number', 5);
  for (let round = 1; round <= 5; round++) {
    await host.locator('.pg-bar', { hasText: `${round} / 5` }).waitFor();
    const text = await host.locator('.pg-stage h1').innerText();
    const { answer: right } = QUESTIONS.number.find((q) => q.text === text);
    if (round === 1) {
      await phones[0].locator('#party-number').fill('beaucoup');
      await phones[0].getByRole('button', { name: 'Envoyer' }).tap();
      await phones[0].getByText('Écris un nombre').waitFor();
      await shot(host, 'number-write');
      await shot(phones[0], 'phone-number');
    }
    for (const [i, p] of phones.entries()) {
      await p.locator('#party-number').fill(String(right + i * 3).replace('.', ','));
      await p.getByRole('button', { name: 'Envoyer' }).tap();
    }
    await host.locator('.pg-answer').waitFor();
    assert.match(norm(await host.locator('.pg-guesses li').first().innerText()), /^Ana .*\+1 ?500$/);
    await phones[0].getByText('pile !').waitFor();
    if (round === 1) { await sleep(2600); await everySize(host, 'number'); await shot(phones[0], 'phone-number-reveal'); }
    await host.getByRole('button', { name: round === 5 ? 'Voir le podium' : 'Question suivante' }).click();
  }
  await host.getByText('Résultats finaux').waitFor();
  for (const p of phones) host.problems.push(...p.problems);
  return host;
});

scenario('evening: Tous ensemble', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé']);
  await openGame(host, phones, 'together', 5);
  for (let round = 1; round <= 5; round++) {
    await host.locator('.pg-bar', { hasText: `${round} / 5` }).waitFor();
    const words = round === 1 ? ['une fraise', 'Fraises', 'cerise'] : round === 2 ? ['un', 'deux', 'trois'] : ['pomme', 'Pomme', 'la pomme'];
    if (round === 1) { await shot(host, 'together-write'); await shot(phones[0], 'phone-together'); }
    for (const [i, p] of phones.entries()) {
      await p.locator('#party-answer').fill(words[i]);
      await p.getByRole('button', { name: 'Envoyer' }).tap();
    }
    await host.getByText(round === 1 ? 'pour l’équipe' : round === 2 ? 'Que des idées différentes' : 'Tous ensemble ! +1').waitFor();
    if (round === 1) { await sleep(2600); await everySize(host, 'together'); await shot(phones[0], 'phone-together-reveal'); }
    await host.getByRole('button', { name: round === 5 ? 'Terminer' : 'Question suivante' }).click();
  }
  await host.getByText('Résultat de l’équipe').waitFor();
  assert.equal(await host.locator('.net-podium').count(), 0);
  for (const [name, width, height] of SIZES) {
    await host.setViewportSize({ width, height });
    assert.ok(await host.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `wide final ${name}`);
    await shot(host, `together-final-${name}`);
  }
  await phones[0].getByText('points ensemble').waitFor();
  assert.ok(await phones[0].locator('#podium').isHidden());
  await shot(phones[0], 'phone-together-final');
  for (const p of phones) host.problems.push(...p.problems);
  return host;
});

scenario('evening: Le téléphone dessiné', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé', 'Max']);
  await openGame(host, phones, 'chain', 1);
  await host.getByText('Étape 1 sur 4').waitFor();
  await phones[0].getByText('Donne-moi une idée').tap();
  await phones[0].waitForFunction(() => document.getElementById('party-phrase').value);
  await shot(phones[0], 'phone-chain-write');
  for (const [i, p] of phones.entries()) {
    if (i) await p.locator('#party-phrase').fill(['', 'Un chat qui fait du ski', 'Une vache sur la Lune', 'Un pirate au bain'][i]);
    await p.getByRole('button', { name: 'Envoyer' }).tap();
  }
  for (const step of [2, 3, 4]) {
    await host.getByText(`Étape ${step} sur 4`).waitFor();
    if (step === 2) await everySize(host, 'chain');
    for (const [i, p] of phones.entries()) {
      if (step === 3) {
        await p.locator('.pad-view').waitFor();
        if (!i) await shot(p, 'phone-chain-describe');
        await p.locator('#party-phrase').fill(`Un poisson numéro ${i + 1}`);
        await p.getByRole('button', { name: 'Envoyer' }).tap();
      } else {
        await p.getByRole('button', { name: 'J’ai fini' }).waitFor();
        await scribble(p);
        if (!i && step === 2) await shot(p, 'phone-chain-draw');
        await p.getByRole('button', { name: 'J’ai fini' }).tap();
      }
      if (i < 3) await p.getByText('On attend les autres').waitFor();
    }
  }
  await host.getByText('Histoire 1 sur 4').waitFor();
  await shot(host, 'chain-page-1');
  await host.getByText('a dessiné').waitFor();
  await sleep(1500);
  await everySize(host, 'chain-page-2');
  await host.reload();
  await host.getByText('a dessiné').waitFor();
  await host.getByText('Et voilà le travail').waitFor();
  assert.equal(await host.locator('.pg-strip li').count(), 4);
  await sleep(500);
  await everySize(host, 'chain-end');
  await shot(phones[0], 'phone-chain-reveal');
  for (const label of ['Histoire suivante', 'Histoire suivante', 'Histoire suivante', 'Terminer']) await host.getByRole('button', { name: label }).click();
  await host.getByText('Merci les artistes').waitFor();
  assert.equal(await host.locator('.net-podium').count(), 0);
  await phones[0].getByText('Merci les artistes').waitFor();
  for (const p of phones) host.problems.push(...p.problems);
  return host;
});

/** Le grand écran vivant with chosen sceneries, and other settings by the text of their button. */
async function openWorld(host, phones, places, others = []) {
  await host.locator('.pg-tile.pg-world').click();
  await host.getByText('Plus de réglages').click();
  for (const name of [...places, ...others]) await host.locator('.pg-more').getByRole('button', { name, exact: true }).click();
  if (!phones.length) return;
  await host.getByText(`Lancer pour ${phones.length} joueurs`).click();
  for (const p of phones) await p.getByText('Je suis prêt').tap();
}

scenario('evening: Le grand écran vivant', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé']);
  await openWorld(host, phones, ['La mer', 'La forêt', 'L’espace']);
  // One ink per scenery: a drawing from an earlier one must never come back.
  const inks = { sea: ['Rouge', [224, 43, 43]], forest: ['Vert', [31, 157, 58]], space: ['Orange', [255, 138, 0]] };
  const inked = (rgb) => host.locator('.pg-world-board > canvas').evaluate((c, [r, g, b]) => {
    const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] === r && data[i + 1] === g && data[i + 2] === b) n += 1;
    return n;
  }, rgb);
  for (const place of ['sea', 'forest', 'space']) {
    await host.locator('.pg-world-board').waitFor();
    await phones[0].getByRole('button', { name: 'Lui donner vie' }).waitFor();
    for (const p of phones) {
      await p.getByRole('button', { name: inks[place][0], exact: true }).tap();
      await scribble(p);
      if (place === 'sea' && p === phones[0]) { await fits(p, 'world pad'); await shot(p, 'phone-world'); }
      await p.getByRole('button', { name: 'Lui donner vie' }).tap();
      await p.getByText('Ta créature :').waitFor();
    }
    await host.getByText('3 créatures à l’écran').waitFor();
    if (place === 'sea') {
      await shot(host, 'world-arrival');
      await host.reload();
      await host.getByText('3 créatures à l’écran').waitFor();
      await shot(phones[0], 'phone-world-sent');
    }
    await sleep(2200);
    for (const [other, [name, rgb]] of Object.entries(inks)) {
      const n = await inked(rgb);
      assert.ok(other === place ? n > 200 : n < 20, `${place}: ${n} pixels of ${name}`);
    }
    const look = () => host.locator('.pg-world-board canvas').evaluate((c) => c.toDataURL().length);
    const before = await look();
    await phones[0].getByRole('button', { name: 'Tourner' }).tap();
    await sleep(300);
    assert.notEqual(await look(), before, 'it moves');
    await everySize(host, `world-${place}`);
    await host.getByRole('button', { name: 'C’est fini' }).click();
    await host.locator('.pg-parade').waitFor();
    if (place === 'sea') { await fits(phones[0], 'tricks'); await sleep(600); await everySize(host, 'world-parade'); }
    await host.getByText('Bravo les artistes').waitFor();
    await host.getByRole('button', { name: place === 'space' ? 'Terminer' : 'Décor suivant' }).click();
  }
  await host.getByText('Merci les artistes').waitFor();
  // Another game in the same room starts with an empty sea.
  await host.getByText('Rejouer avec les mêmes joueurs').click();
  for (const p of phones) await p.getByText('Je suis prêt').tap();
  await phones[0].getByRole('button', { name: inks.forest[0], exact: true }).tap();
  await scribble(phones[0]);
  await phones[0].getByRole('button', { name: 'Lui donner vie' }).tap();
  await host.getByText('1 créature à l’écran').waitFor();
  await sleep(2200);
  assert.ok(await inked(inks.forest[1]) > 200, 'the new drawing is there');
  assert.ok(await inked(inks.space[1]) < 20, 'no drawing from the previous game');
  for (const p of phones) host.problems.push(...p.problems);
  return host;
});

// Two halves, so that each stays short.
for (const [half, places] of [['one', [['La mer', 'sea'], ['La forêt', 'forest'], ['L’espace', 'space'], ['Le ciel', 'sky']]], ['two', [['La ville la nuit', 'city'], ['La banquise', 'ice'], ['Le château hanté', 'castle'], ['La piste de danse', 'dance']]]]) {
  scenario(`evening: sceneries, settings and help with drawing, ${half}`, async () => {
    const { host, phones } = await party(['Ana', 'Bob', 'Zoé']);
    await openWorld(host, [], places.map(([label]) => label), ['1', 'Sans limite', 'Folles', 'Non']);
    await everySize(host, 'world-settings');
    await host.getByText('Lancer pour 3 joueurs').click();
    for (const p of phones) await p.getByText('Je suis prêt').tap();
    for (const [i, [, place]] of places.entries()) {
      await host.locator('.pg-bar', { hasText: `${i + 1} / 4` }).waitFor();
      await host.getByText('Prenez votre temps').waitFor();
      for (const [n, p] of phones.entries()) {
        await p.getByRole('button', { name: 'Aide-moi à dessiner' }).tap();
        await p.locator('.pad-models').first().locator('button').nth(n).tap();
        await p.locator('.pad-guide').waitFor();
        if (n === 0) { await fits(p, `help ${place}`); await shot(p, `phone-help-${place}`); }
        await p.getByRole('button', { name: 'Le poser tout fait' }).tap();
        if (n === 1) {
          await p.getByRole('button', { name: 'Chapeau' }).tap();
          const box = await p.locator('.pad-canvas').boundingBox();
          const sheet = () => p.locator('.pad-canvas').evaluate((c) => c.toDataURL());
          const bare = await sheet();
          await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height * 0.12);
          assert.notEqual(await sheet(), bare, 'the hat is on the sheet');
        }
        await p.locator('.pad-canvas').scrollIntoViewIfNeeded();
        await shot(p, `phone-model-${place}-${n}`);
        await p.getByRole('button', { name: 'Lui donner vie' }).tap();
        // One drawing each, as asked.
        await p.getByText('Tu as tout envoyé').waitFor();
      }
      await host.getByText('3 créatures à l’écran').waitFor();
      await sleep(3200);
      await shot(host, `scenery-${place}`);
      await host.getByRole('button', { name: 'C’est fini' }).click();
      // No parade, as asked.
      await host.getByText('Bravo les artistes').waitFor({ timeout: 1500 });
      await host.getByRole('button', { name: i === 3 ? 'Terminer' : 'Décor suivant' }).click();
    }
    await host.getByText('Rejouer avec les mêmes joueurs').click();
    for (const p of phones) await p.getByText('Je suis prêt').tap();
    await host.locator('.pg-bar', { hasText: '1 / 4' }).waitFor();
    await host.getByText('Prenez votre temps').waitFor();
    // A model goes away in one go.
    const [ana] = phones;
    await ana.getByRole('button', { name: 'Aide-moi à dessiner' }).tap();
    await ana.locator('.pad-models').first().locator('button').first().tap();
    await ana.getByRole('button', { name: 'Le poser tout fait' }).tap();
    await ana.getByRole('button', { name: 'Annuler' }).tap();
    assert.ok(await ana.getByRole('button', { name: 'Lui donner vie' }).isDisabled(), 'nothing left on the sheet');
    for (const p of phones) host.problems.push(...p.problems);
    return host;
  });
}

/** Ana, alone with two made-up players. */
async function withRobots() {
  const { host, phones: [ana] } = await party(['Ana']);
  for (const name of ['Robot Zip', 'Robot Pixel']) { await host.getByRole('button', { name: 'Ajouter un robot' }).click(); await host.locator('.pg-players li', { hasText: name }).waitFor(); }
  return { host, ana };
}
async function openWithRobots(host, ana, id, rounds) {
  await host.locator(`.pg-tile.pg-${id}`).click();
  await host.getByRole('button', { name: String(rounds), exact: true }).first().click();
  await host.getByText('Lancer pour 3 joueurs').click();
  await ana.getByText('Je suis prêt').tap();
}
const otherGame = async (host) => { await host.getByText('Arrêter là').click(); await host.getByText('Classement général').click(); await host.getByText('Autre jeu').click(); };

scenario('robots: they fill the room, answer and vote', async () => {
  const { host, ana } = await withRobots();
  await sleep(300);
  await shot(host, 'robots-home');
  // Not every game suits them, and they never play alone.
  const tagged = await host.locator('.pg-tile', { hasText: 'Avec robots' }).evaluateAll((tiles) => tiles.map((t) => t.className.match(/pg-(?!tile)(\w+)/)[1]));
  assert.deepEqual(tagged.sort(), ['blind', ...BOT_GAMES].sort());
  await host.getByText('Les robots jouent aux jeux marqués').waitFor();
  await host.locator('.pg-tile.pg-chain').click();
  assert.ok(await host.getByRole('button', { name: 'Les robots ne savent pas jouer à ce jeu' }).isDisabled());
  await host.getByText('Tous les jeux').click();
  await openWithRobots(host, ana, 'bluff', 4);
  await ana.locator('#party-bluff').fill('Une réponse inventée');
  await ana.getByRole('button', { name: 'Envoyer' }).tap();
  await ana.locator('.option-btn:enabled').first().tap();
  await host.locator('.is-truth').waitFor();
  assert.ok(!(await host.locator('.pg-options, .pg-stage').first().innerText()).includes('Aucune idée'), 'their answers make sense');
  await sleep(4000);
  await shot(host, 'robots-bluff');
  await otherGame(host);
  await openWithRobots(host, ana, 'who', 6);
  await ana.locator('.option-btn').first().tap();
  await host.getByRole('button', { name: 'Question suivante' }).waitFor();
  await host.getByText('Arrêter là').click();
  await host.getByText('Classement général').click();
  assert.equal(await host.locator('.pg-board tbody tr').count(), 3);
  await host.getByText('Autre jeu').click();
  for (const name of ['Robot Zip', 'Robot Pixel']) await host.getByRole('button', { name: `Retirer ${name}` }).click();
  await host.getByText('1 joueur dans la salle').waitFor();
  assert.doesNotMatch(await host.evaluate(() => localStorage.getItem('quizeo-player-names')), /Robot/);
  host.problems.push(...ana.problems);
  return host;
});

scenario('robots: numbers, photos and a pause', async () => {
  const { host, ana } = await withRobots();
  await openWithRobots(host, ana, 'number', 5);
  // What they were about to send during a pause comes after it.
  await host.getByText('0 sur 3 ont répondu').waitFor();
  await host.getByRole('button', { name: 'Pause' }).click();
  await sleep(12_000);
  await host.getByRole('button', { name: 'Reprendre' }).click();
  await ana.locator('#party-screen input, #screen-party input').first().fill('12');
  await ana.getByRole('button', { name: 'Envoyer' }).tap();
  await host.getByRole('button', { name: 'Question suivante' }).waitFor();
  await sleep(2500);
  await shot(host, 'robots-number');
  await otherGame(host);
  await openWithRobots(host, ana, 'photo', 6);
  await ana.locator('.option-btn').first().tap();
  await host.getByRole('button', { name: 'Question suivante' }).waitFor();
  host.problems.push(...ana.problems);
  return host;
});

scenario('robots: race, treasure and bets', async () => {
  const { host, ana } = await withRobots();
  await openWithRobots(host, ana, 'race', 1);
  await nextStage(host, 'run');
  await sleep(5000);
  await shot(host, 'robots-race');
  await host.getByText('gagne la course').waitFor({ timeout: 60_000 });
  await otherGame(host);
  await openWithRobots(host, ana, 'steal', 5);
  await press(ana, 'Monter la garde');
  await nextStage(host, 'reveal');
  await otherGame(host);
  await openWithRobots(host, ana, 'crazy', 6);
  await ana.getByRole('button', { name: 'Vrai', exact: true }).tap();
  await nextStage(host, 'reveal');
  host.problems.push(...ana.problems);
  return host;
});

scenario('robots: memory, sparks and monsters', async () => {
  const { host, ana } = await withRobots();
  await openWithRobots(host, ana, 'lynx', 4);
  await host.getByRole('button', { name: 'La question' }).click();
  await ana.locator('.option-btn:enabled').first().tap();
  await nextStage(host, 'reveal');
  await otherGame(host);
  await openWithRobots(host, ana, 'spark', 1);
  await host.getByText('à bord').waitFor({ timeout: 80_000 });
  await otherGame(host);
  await openWithRobots(host, ana, 'monster', 1);
  for (const step of [1, 2, 3]) {
    await host.getByText(`Étape ${step} sur 3`).waitFor({ timeout: 30_000 });
    await ana.locator('.pad-canvas').waitFor();
    await scribble(ana);
    await ana.getByRole('button', { name: 'J’ai fini' }).tap();
  }
  await host.getByText('Monstre 1 sur 3').waitFor({ timeout: 30_000 });
  await sleep(500);
  await shot(host, 'robots-monster');
  host.problems.push(...ana.problems);
  return host;
});

scenario('robots: drawings and a blind test', async () => {
  const { host, ana } = await withRobots();
  await openWithRobots(host, ana, 'world', 1);
  await host.getByText('2 créatures à l’écran').waitFor({ timeout: 25_000 });
  await sleep(3000);
  await shot(host, 'robots-world');
  await host.getByRole('button', { name: 'C’est fini' }).click();
  await host.getByText('Bravo les artistes').waitFor();
  await otherGame(host);
  await blindTest(host);
  await host.locator('.qz-cat', { hasText: 'Disney' }).click();
  await host.getByText('Retrouver les joueurs').waitFor();
  await rounds(host, 5);
  await byHand(host);
  await launch(host);
  await host.getByText('Lancer la partie (3 joueurs)').click();
  const track = await playing(host, 1);
  await answer(ana, track.title, true);
  await host.locator('.net-leaderboard').waitFor({ timeout: 32_000 });
  await shot(host, 'robots-blind');
  host.problems.push(...ana.problems);
  return host;
});

scenario('evening: L’orchestre', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé']);
  await openGame(host, phones, 'band', 1);
  await phones[0].getByText('Le xylophone').waitFor();
  await phones[0].locator('.band-pad').tap();
  await shot(host, 'band-tune');
  await shot(phones[0], 'phone-band-tune');
  await host.getByRole('button', { name: 'On joue' }).click();
  await host.locator('.pg-score').waitFor();
  // Robots play the first two instruments on time, by the clock of their own page. The third one is late.
  await sleep(1500);
  const ends = await Promise.all(phones.map((p) => p.evaluate(() => performance.timeOrigin + band.end)));
  const spread = Math.max(...ends) - Math.min(...ends);
  assert.ok(spread < 40, `phones agree on the time (${Math.round(spread)} ms)`);
  await Promise.all(phones.map((p, i) => p.evaluate((late) => {
    const pad = document.querySelector('.band-pad');
    const { bpm, lead, notes, duration_ms } = band.msg;
    notes.slice(0, 12).forEach((n) => setTimeout(() => pad.dispatchEvent(new PointerEvent('pointerdown', { cancelable: true })), band.end - duration_ms + ((lead + n.at) * 60_000) / bpm + late - performance.now()));
  }, i === 2 ? 170 : 0)));
  await sleep(4200);
  await everySize(host, 'band-play');
  await shot(phones[0], 'phone-band-play');
  await sleep(6500);
  await host.getByRole('button', { name: 'Passer' }).click();
  await host.locator('.pg-answer').waitFor();
  const won = Number(norm(await host.locator('.pg-answer').innerText()).replace(/\D/g, ''));
  assert.ok(won > 150, `the notes were heard (${won})`);
  await phones[0].getByText(/Tu as joué \d+ notes sur/).waitFor();
  assert.ok(await phones[0].evaluate(() => band.ctx.state === 'running'));
  await shot(host, 'band-reveal');
  await shot(phones[0], 'phone-band-reveal');
  await host.getByRole('button', { name: 'Terminer' }).click();
  await host.getByText('Résultat de l’équipe').waitFor();
  for (const p of phones) host.problems.push(...p.problems);
  return host;
});

/** Each phone taps on every beat, `late` milliseconds after it, by the clock of its own page. */
const drum = (phones, late) => Promise.all(phones.map((p, i) => p.evaluate((ms) => {
  const area = document.querySelector('.band-pad');
  const { notes, duration_ms } = band.msg;
  notes.forEach((n) => setTimeout(() => area.dispatchEvent(new PointerEvent('pointerdown', { cancelable: true })), band.end - duration_ms + n.at + ms - performance.now()));
}, late(i))));

scenario('evening: Synchro, together', async () => {
  const { host, phones } = await party(['Ana', 'Bob']);
  await openGame(host, phones, 'sync', 3);
  for (let level = 1; level <= 3; level++) {
    await phones[0].getByText(`Niveau ${level} :`).waitFor();
    if (level === 1) { await phones[0].locator('.band-pad').tap(); await everySize(host, 'sync-card'); await shot(phones[0], 'phone-sync-card'); }
    await host.getByRole('button', { name: 'On joue' }).click();
    await host.locator('.pg-score').waitFor();
    await sleep(1300);
    await drum(phones, (i) => i * 60);
    await sleep(4200);
    if (level === 1) { await everySize(host, 'sync-play'); await shot(phones[0], 'phone-sync-play'); }
    if (level === 3) { await sleep(4500); await shot(host, 'sync-dark'); await shot(phones[0], 'phone-sync-dark'); }
    await host.locator('.pg-squads strong').waitFor();
    const won = Number(norm(await host.locator('.pg-squads strong').innerText()).replace(/\D/g, ''));
    assert.ok(won > 300, `in time (${won})`);
    if (level === 1) { await sleep(500); await shot(host, 'sync-reveal'); await shot(phones[0], 'phone-sync-reveal'); }
    await host.getByRole('button', { name: level === 3 ? 'Terminer' : 'Niveau suivant' }).click();
  }
  await host.getByText('Résultat de l’équipe').waitFor();
  for (const p of phones) host.problems.push(...p.problems);
  return host;
});

scenario('evening: Synchro, teams', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé', 'Léo', 'Max']);
  await openGame(host, phones, 'sync', 3);
  await host.locator('.pg-squads li').nth(1).waitFor();
  await phones[0].getByText('Équipe des').waitFor();
  await everySize(host, 'sync-teams-card');
  await host.getByRole('button', { name: 'On joue' }).click();
  await host.locator('.pg-score').waitFor();
  await sleep(1300);
  await drum(phones, (i) => i * 35);
  await sleep(4300);
  await everySize(host, 'sync-teams-play');
  await host.locator('.pg-squads strong').first().waitFor();
  await sleep(500);
  await everySize(host, 'sync-teams-reveal');
  await host.getByText('Arrêter là').click();
  await host.getByText('Résultats finaux').waitFor();
  assert.equal(await host.locator('.net-final .team-scores > div').count(), 2);
  await sleep(1500);
  await shot(host, 'sync-teams-final');
  assert.equal(await host.locator('.net-podium').count(), 0, 'teams, not players');
  await phones[0].getByText('Équipe des Rouges').waitFor();
  assert.ok(!(await phones[0].locator('#podium').isVisible()));
  await phones[0].getByText(/Ton équipe a gagné|la revanche/).waitFor();
  await shot(phones[0], 'phone-sync-final');
  for (const p of phones) host.problems.push(...p.problems);
  return host;
});

scenario('evening: a drawing keeps its shape on the big screen', async () => {
  const { host, phones } = await party(['Ana', 'Bob']);
  await openWorld(host, phones, ['La mer', 'La forêt', 'L’espace']);
  const sheet = phones[0].locator('.pad-canvas');
  await sheet.waitFor();
  // A "1": thin, and not the same once mirrored.
  const line = [[380, 330], [520, 200], [520, 800]];
  const to = await sheet.boundingBox();
  const at = ([x, y]) => [to.x + (x * to.width) / 1000, to.y + (y * to.height) / 1000];
  await phones[0].mouse.move(...at(line[0]));
  await phones[0].mouse.down();
  for (const point of line.slice(1)) await phones[0].mouse.move(...at(point), { steps: 12 });
  await phones[0].mouse.up();
  await shot(phones[0], 'phone-one');
  await phones[0].getByRole('button', { name: 'Lui donner vie' }).tap();
  await host.getByText('1 créature à l’écran').waitFor();
  await sleep(900);
  await shot(host, 'one-arrival');
  await sleep(4000);
  await shot(host, 'one-swims');
  await sleep(12_000);
  await shot(host, 'one-later');
  await host.getByRole('button', { name: 'C’est fini' }).click();
  await host.locator('.pg-parade canvas').waitFor();
  await sleep(500);
  await shot(host, 'one-parade');
  // Black where the "1" was drawn, white where its mirror image would be.
  const dark = await host.locator('.pg-parade canvas').evaluate((c) => [[520, 500], [450, 265], [480, 500], [590, 265]].map(([x, y]) => c.getContext('2d').getImageData((x * c.width) / 1000, (y * c.height) / 1000, 1, 1).data[0] < 128));
  assert.deepEqual(dark, [true, true, false, false]);
  for (const p of phones) host.problems.push(...p.problems);
  return host;
});

scenario('evening: Photo mystère', async () => {
  const { host, phones } = await party(['Ana', 'Bob']);
  await openGame(host, phones, 'photo', 6);
  for (let round = 1; round <= 6; round++) {
    await host.locator('.pg-bar', { hasText: `${round} / 6` }).waitFor();
    const image = host.locator('.pg-frame img');
    await host.waitForFunction(() => document.querySelector('.pg-frame img')?.naturalWidth > 0);
    const src = await image.getAttribute('src');
    const { truth } = QUESTIONS.photo.find((q) => q.image === src);
    const scale = () => image.evaluate((i) => new DOMMatrix(getComputedStyle(i).transform).a);
    const near = await scale();
    assert.ok(near > 6, `starts close (${near})`);
    if (round === 1) {
      await everySize(host, 'photo');
      await shot(phones[0], 'phone-photo');
      assert.ok(await scale() < near, 'moves back');
    }
    await pick(phones[0], '.option-btn', (t) => t === truth);
    await pick(phones[1], '.option-btn', (t) => t !== truth);
    await host.getByText('Trouvé par Ana').waitFor();
    await phones[0].getByText('Bien vu !').waitFor();
    assert.equal(await scale(), 1);
    if (round === 1) { await sleep(700); await shot(host, 'photo-reveal'); await shot(phones[0], 'phone-photo-reveal'); }
    await host.getByRole('button', { name: round === 6 ? 'Voir le podium' : 'Question suivante' }).click();
  }
  await host.getByText('Résultats finaux').waitFor();
  for (const p of phones) host.problems.push(...p.problems);
  return host;
});

/** Nothing cut on the big screen either: the host does not scroll during a game. */
async function everyBoard(host, label) {
  await sleep(700);
  await everySize(host, label);
  for (const [name, width, height] of [...SIZES.slice(0, 3), ['laptop', 1440, 760], ['low', 1280, 620]]) {
    await host.setViewportSize({ width, height });
    const stage = () => host.locator('.pg-stage').evaluate((e) => [e.scrollHeight, e.clientHeight]);
    // The page needs a moment to adjust, more so when five evenings run at once.
    let [inside, room] = await stage();
    for (let i = 0; i < 20 && inside > room + 1; i++) { await sleep(100); [inside, room] = await stage(); }
    assert.ok(inside <= room + 1, `${label} ${name}: ${inside} in ${room}`);
  }
  await host.setViewportSize({ width: 1440, height: 900 });
}
async function eachPhone(phones, label) {
  for (const p of phones) await fits(p, label);
}
const nameOf = (phone) => phone.evaluate(() => state.name);
const holderOf = async (phones, find) => { for (let i = 0; i < 20; i++) { for (const p of phones) if (await p.evaluate(find)) return p; await sleep(100); } return null; };
const others = (phones, one) => phones.filter((p) => p !== one);
const press = (p, name) => p.getByRole('button', { name }).tap();
const nextStage = (host, name) => host.locator(`.pg-screen[data-stage="${name}"]`).waitFor({ timeout: 20_000 });
const finish = (host, phones) => { for (const p of phones) host.problems.push(...p.problems); return host; };

scenario('home: twenty-eight games, every size, nothing sticks out', async () => {
  const { host, phones } = await party(['Ana', 'Bob']);
  await host.getByText('2 joueurs dans la salle').waitFor();
  for (const [name, width, height] of SIZES) {
    await host.setViewportSize({ width, height });
    await fits(host, `home ${name}`);
    await host.screenshot({ path: `${process.env.SHOTS ?? tmpdir()}/home19-${name}.png`, fullPage: true });
    const out = await host.locator('.pg-tile').evaluateAll((tiles) => tiles.filter((t) => { const r = document.createRange(); r.selectNodeContents(t); const [a, b] = [r.getBoundingClientRect(), t.getBoundingClientRect()]; return a.right > b.right - 8 || a.bottom > b.bottom - 4; }).map((t) => t.innerText));
    assert.deepEqual(out, [], `${name}: text out of its tile`);
  }
  await host.setViewportSize({ width: 1440, height: 900 });
  assert.equal(await host.locator('button.pg-tile').count(), 28);
  let sorted = 0;
  for (const mood of ['Musique et rythme', 'Dessin', 'Bluff', 'Défis', 'Entre nous', 'À voix haute']) {
    await host.getByRole('button', { name: mood, exact: true }).click();
    sorted += await host.locator('button.pg-tile').count();
  }
  assert.equal(sorted, 28, 'every game in one mood');
  await shot(host, 'home19-mood');
  await host.getByRole('button', { name: 'Tous les jeux' }).click();
  for (const id of ['spy', 'wolf']) {
    await host.locator(`.pg-tile.pg-${id}`).click();
    assert.ok(await host.locator('.pg-sheet .pg-btn').isDisabled(), `${id} needs more players`);
    await shot(host, `sheet-${id}`);
    await host.getByRole('button', { name: 'Tous les jeux' }).click();
  }
  return finish(host, phones);
});

/** One thumb on each button, as a child would do. */
async function runToTheEnd(p) {
  await p.evaluate(async () => {
    const tap = (selector) => document.querySelector(selector)?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    while (document.querySelector('.run-pads')) {
      tap(document.querySelector('.is-jump.is-now') ? '.is-jump' : '.is-run');
      await new Promise((r) => setTimeout(r, 75));
    }
  });
}

scenario('evening: La course folle', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé']);
  await openGame(host, phones, 'race', 1);
  await nextStage(host, 'marks');
  await shot(phones[0], 'phone-race-marks');
  await everyBoard(host, 'race-marks');
  await nextStage(host, 'run');
  // Running into a hurdle hurts, and so does jumping for nothing.
  await phones[2].locator('.is-jump').tap();
  await phones[2].getByText('Trop tôt').waitFor();
  const done = [runToTheEnd(phones[0])];
  await sleep(1500);
  await shot(phones[0], 'phone-race-run');
  await host.getByRole('button', { name: 'Pause' }).click();
  await phones[0].getByText('Pause').waitFor();
  const at = await host.locator('.pg-runner').first().getAttribute('style');
  await sleep(700);
  assert.equal(await host.locator('.pg-runner').first().getAttribute('style'), at, 'nobody moves during a pause');
  await host.getByRole('button', { name: 'Reprendre' }).click();
  done.push(runToTheEnd(phones[1]));
  await sleep(1200);
  await shot(host, 'race-run');
  await done[0];
  await phones[0].getByText('Premier').waitFor();
  await done[1];
  await phones[1].getByText('Arrivé 2e').waitFor();
  await nextStage(host, 'reveal');
  await host.getByText('Ana gagne la course').waitFor();
  await everyBoard(host, 'race-reveal');
  await shot(phones[0], 'phone-race-reveal');
  await eachPhone(phones, 'race');
  return finish(host, phones);
});

scenario('evening: Le voleur de trésor', async () => {
  const { host, phones: [ana, bob, zoe, max] } = await party(['Ana', 'Bob', 'Zoé', 'Maximilien']);
  await openGame(host, [ana, bob, zoe, max], 'steal', 5);
  await nextStage(host, 'choose');
  await everyBoard(host, 'steal-choose');
  await shot(ana, 'phone-steal-choose');
  await eachPhone([ana], 'steal-choose');
  await press(ana, 'Prendre ma part');
  await ana.getByText('Garde un visage innocent').waitFor();
  await press(bob, 'Monter la garde');
  await press(zoe, 'Ana');
  await press(max, 'Bob');
  await nextStage(host, 'reveal');
  await zoe.getByText('Le vol parfait').waitFor();
  await zoe.getByText('+800').waitFor();
  await ana.getByText('On t’a volé').waitFor();
  await bob.getByText('+300').waitFor();
  await max.getByText('Pris la main dans le sac').waitFor();
  await sleep(1800);
  await everyBoard(host, 'steal-reveal');
  await shot(max, 'phone-steal-reveal');
  await host.getByRole('button', { name: 'Coffre suivant' }).click();
  await nextStage(host, 'choose');
  await press(zoe, 'Bob');
  await press(bob, 'Monter la garde');
  await press(ana, 'Monter la garde');
  await press(max, 'Prendre ma part');
  await zoe.getByText('−200').waitFor();
  return finish(host, [ana, bob, zoe, max]);
});

scenario('evening: Vrai ou fou ?', async () => {
  const { host, phones: [ana, bob] } = await party(['Ana', 'Bob']);
  await openGame(host, [ana, bob], 'crazy', 6);
  for (let round = 1; round <= 6; round++) {
    await host.locator('.pg-bar', { hasText: `${round} / 6` }).waitFor();
    await nextStage(host, 'bet');
    const text = await host.locator('.pg-stage h1').innerText();
    const { truth } = QUESTIONS.crazy.find((q) => q.text === text);
    await ana.getByRole('button', { name: '500' }).tap();
    if (round === 1) {
      await everyBoard(host, 'crazy-bet');
      await shot(ana, 'phone-crazy-bet');
      // The stake survives a pause.
      await host.getByRole('button', { name: 'Pause' }).click();
      await ana.getByText('Pause').waitFor();
      await host.getByRole('button', { name: 'Reprendre' }).click();
      await ana.locator('.option-btn.selected:enabled', { hasText: '500' }).waitFor();
    }
    await ana.getByRole('button', { name: truth ? 'Vrai' : 'Faux', exact: true }).tap();
    await bob.getByRole('button', { name: truth ? 'Faux' : 'Vrai', exact: true }).tap();
    await nextStage(host, 'reveal');
    await ana.getByText('+500').waitFor();
    if (round === 1) { await sleep(1500); await everyBoard(host, 'crazy-reveal'); await shot(bob, 'phone-crazy-reveal'); }
    await host.getByRole('button', { name: round === 6 ? 'Voir le podium' : 'Question suivante' }).click();
  }
  await host.getByText('Résultats finaux').waitFor();
  return finish(host, [ana, bob]);
});

scenario('evening: L’œil de lynx', async () => {
  const { host, phones: [ana, bob] } = await party(['Ana', 'Bob']);
  await openGame(host, [ana, bob], 'lynx', 4);
  for (let round = 1; round <= 4; round++) {
    await host.locator('.pg-bar', { hasText: `${round} / 4` }).waitFor();
    await nextStage(host, 'look');
    if (round === 1) { await everyBoard(host, 'lynx-look'); await shot(ana, 'phone-lynx-look'); } else await shot(host, `lynx-look-${round}`);
    await host.getByRole('button', { name: 'La question' }).click();
    await nextStage(host, 'vote');
    assert.equal(await host.locator('.pg-scene').count(), 0);
    if (round === 1) { await everyBoard(host, 'lynx-vote'); await shot(ana, 'phone-lynx-vote'); }
    for (const [i, p] of [ana, bob].entries()) await p.locator('.option-btn:enabled').nth(i).tap();
    await nextStage(host, 'reveal');
    await host.locator('.pg-scene').waitFor();
    await sleep(500);
    await shot(host, `lynx-reveal-${round}`);
    if (round === 1) { await everyBoard(host, 'lynx-reveal'); await shot(ana, 'phone-lynx-reveal'); }
    await host.getByRole('button', { name: round === 4 ? 'Voir le podium' : 'Dessin suivant' }).click();
  }
  await host.getByText('Résultats finaux').waitFor();
  return finish(host, [ana, bob]);
});

scenario('evening: Spécial Disney', async () => {
  const { host, phones: [ana, bob] } = await party(['Ana', 'Bob']);
  await openGame(host, [ana, bob], 'tale', 6);
  for (let round = 1; round <= 6; round++) {
    await host.locator('.pg-bar', { hasText: `${round} / 6` }).waitFor();
    await nextStage(host, 'vote');
    await host.getByText(`${[300, 500, 800][(round - 1) % 3]} points`).waitFor();
    if (round === 1) { await everyBoard(host, 'tale-vote'); await shot(ana, 'phone-tale-vote'); }
    for (const [i, p] of [ana, bob].entries()) await p.locator('.option-btn:enabled').nth(i).tap();
    await nextStage(host, 'reveal');
    await host.locator('.pg-idea').waitFor();
    await ana.getByText('À découvrir').waitFor();
    await sleep(1700);
    await shot(host, `tale-reveal-${round}`);
    if (round === 1) { await everyBoard(host, 'tale-reveal'); await shot(ana, 'phone-tale-reveal'); }
    await host.getByRole('button', { name: round === 6 ? 'Voir le podium' : 'Question suivante' }).click();
  }
  await host.getByText('Résultats finaux').waitFor();
  return finish(host, [ana, bob]);
});

/** Shakes a phone in the hand: `pace` movements per second, or none. */
const shake = (page, pace) => page.evaluate((hz) => {
  clearInterval(window.shaking);
  window.shaking = setInterval(() => {
    const y = 9.81 + (hz ? 9 * Math.sin(2 * Math.PI * hz * (performance.now() / 1000)) : 0);
    window.dispatchEvent(new DeviceMotionEvent('devicemotion', { accelerationIncludingGravity: { x: 0, y, z: 0 }, interval: 16 }));
  }, 16);
}, pace);

scenario('evening: Défis sportifs, a phone in the hand and a tablet that lies there', async () => {
  const { host, phones: [ana, bob, zoe] } = await party(['Ana', 'Bob', 'Zoé']);
  await bob.setViewportSize({ width: 1080, height: 810 });
  await host.locator('.pg-tile.pg-sport').click();
  await host.getByRole('button', { name: '4', exact: true }).click();
  await host.getByText('Lancer pour 3 joueurs').click();
  await shake(ana, 0);
  await ana.getByText('Je suis prêt').waitFor({ state: 'detached' });
  await shot(ana, 'phone-sport-intro');
  await ana.getByRole('button', { name: 'Je le tiens' }).tap();
  await bob.getByRole('button', { name: 'Je le pose' }).tap();
  // No sensor answers there: it must say so and go on.
  await zoe.getByRole('button', { name: 'Je le tiens' }).tap();
  for (let round = 1; round <= 4; round++) {
    await host.locator('.pg-bar', { hasText: `${round} / 4` }).waitFor();
    await nextStage(host, 'marks');
    if (round === 1) await zoe.getByText('Les mouvements ne passent pas ici').waitFor();
    if (round < 3) { await everyBoard(host, `sport-marks-${round}`); await shot(ana, `phone-sport-marks-${round}`); await shot(bob, `tablet-sport-marks-${round}`); }
    await host.getByRole('button', { name: 'C’est parti' }).click();
    await nextStage(host, 'move');
    if (round % 2) {
      await shake(ana, 2);
      const spot = await bob.locator('.talk-btn.is-spark').boundingBox();
      for (let i = 0; i < 4; i++) { await bob.touchscreen.tap(spot.x + 50, spot.y + 50); await sleep(700); }
      await host.waitForFunction(() => [...document.querySelectorAll('.pg-efforts li')].slice(0, 2).every((li) => Number(li.querySelector('b').textContent) >= 2));
      await shot(host, `sport-move-${round}`);
      await shot(ana, `phone-sport-move-${round}`);
      await shot(bob, `tablet-sport-move-${round}`);
      await shake(ana, 0);
      await host.getByRole('button', { name: 'Fin du défi' }).click();
    } else {
      await sleep(1500);
      await zoe.getByRole('button', { name: 'J’ai bougé' }).tap();
      if (round === 4) { await shake(ana, 3); await ana.getByText('Tu as tenu').waitFor(); await shake(ana, 0); }
      await everyBoard(host, `sport-hold-${round}`);
      await shot(ana, `phone-sport-hold-${round}`);
      await shot(bob, `tablet-sport-hold-${round}`);
      await host.getByRole('button', { name: 'Fin du défi' }).click();
      await nextStage(host, 'check');
      await bob.getByText('Les autres jugent').waitFor();
      await ana.getByRole('button', { name: 'Bob a tenu' }).tap();
      await sleep(500);
      await shot(ana, 'phone-sport-check');
      for (const p of [ana, zoe]) await p.getByRole('button', { name: 'C’est jugé' }).tap();
    }
    await nextStage(host, 'reveal');
    if (round < 3) { await everyBoard(host, `sport-reveal-${round}`); await shot(ana, `phone-sport-reveal-${round}`); }
    await host.getByRole('button', { name: round === 4 ? 'Voir le podium' : 'Défi suivant' }).click();
  }
  await host.getByText('Résultats finaux').waitFor();
  return finish(host, [ana, bob, zoe]);
});

scenario('evening: Défis sportifs, red light, green light', async () => {
  const { host, phones: [ana, bob] } = await party(['Ana', 'Bob']);
  await host.locator('.pg-tile.pg-sport').click();
  await host.getByRole('button', { name: '8', exact: true }).click();
  await host.getByText('Lancer pour 2 joueurs').click();
  await shake(ana, 0);
  await ana.getByRole('button', { name: 'Je le tiens' }).tap();
  await bob.getByRole('button', { name: 'Je le pose' }).tap();
  const names = [];
  for (let round = 1; ; round++) {
    assert.ok(round <= 7, 'every challenge comes in eight rounds');
    await host.locator('.pg-bar', { hasText: `${round} / 8` }).waitFor();
    await nextStage(host, 'marks');
    names.push(await host.locator('.pg-stage h1').textContent());
    await shot(host, `sport-pose-${round}`);
    await host.getByRole('button', { name: 'C’est parti' }).click();
    await nextStage(host, 'move');
    if (names.at(-1).startsWith('1, 2, 3')) break;
    await host.getByRole('button', { name: 'Fin du défi' }).click();
    if (round % 2 === 0) { await nextStage(host, 'check'); await host.getByRole('button', { name: 'C’est jugé' }).click(); }
    await nextStage(host, 'reveal');
    await host.getByRole('button', { name: 'Défi suivant' }).click();
  }
  // Ana goes on at the red light, Bob stops in time.
  await shake(ana, 2.5);
  const spot = await bob.locator('.talk-btn.is-spark').boundingBox();
  for (let i = 0; i < 3; i++) { await bob.touchscreen.tap(spot.x + 40, spot.y + 40); await sleep(300); }
  await host.getByText('La couleur change sans prévenir').waitFor();
  await shot(host, 'sport-green');
  await shot(bob, 'phone-sport-green');
  await host.locator('[data-light="red"]').waitFor();
  await ana.getByText('Vu, tu as bougé').waitFor();
  await host.getByText('Chut').waitFor();
  assert.equal(await bob.locator('#screen-party').getAttribute('data-light'), 'red');
  await everyBoard(host, 'sport-red');
  await shot(ana, 'phone-sport-red');
  await shot(bob, 'phone-sport-red-still');
  await shake(ana, 0);
  await host.locator('[data-light="green"]').waitFor();
  await host.getByRole('button', { name: 'Fin du défi' }).click();
  await nextStage(host, 'reveal');
  await host.getByText('vu 1 fois').waitFor();
  await shot(host, 'sport-light-reveal');
  await shot(ana, 'phone-sport-light-reveal');
  host.problems.push(...ana.problems, ...bob.problems);
  return host;
});

scenario('evening: Spécial Disney, every question fits', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Maximilien', 'Vicky', 'Zoé', 'Joséphine']);
  await openGame(host, phones, 'tale', 6);
  await nextStage(host, 'vote');
  for (const p of phones) await p.locator('.option-btn:enabled').first().tap();
  await nextStage(host, 'reveal');
  await host.getByRole('button', { name: 'Pause' }).click();
  await sleep(2000);
  const { tale } = (await import('../game-server/lib/questions.js')).default.QUESTIONS;
  for (const [name, width, height] of [['desktop', 1440, 900], ['tv', 1920, 1080], ['laptop', 1440, 760], ['low', 1280, 620]]) {
    await host.setViewportSize({ width, height });
    const { cut, least } = await host.evaluate(async (cards) => {
      const stage = document.querySelector('.pg-stage');
      const options = [...stage.querySelectorAll('.pg-options li')];
      const good = options.find((li) => li.classList.contains('is-truth'));
      // The good answer gets the longest line of names there can be.
      if (!good.querySelector('small')) good.append(Object.assign(document.createElement('small'), { textContent: 'Ana, Bob, Maximilien, Vicky, Zoé, Joséphine' }));
      const write = (e, text) => { e.firstChild.data = text; };
      const seen = { cut: [], least: 99 };
      for (const c of cards) {
        write(stage.querySelector('h1'), c.text);
        write(good, c.truth);
        options.filter((li) => li !== good).forEach((li, i) => write(li, c.lies[i]));
        write(stage.querySelector('.pg-fact'), c.fact);
        stage.querySelector('.pg-idea').lastChild.data = c.idea;
        await new Promise(requestAnimationFrame);
        if (stage.scrollHeight > stage.clientHeight + 1) seen.cut.push(c.text);
        seen.least = Math.min(seen.least, parseFloat(getComputedStyle(stage.querySelector('.pg-idea')).fontSize));
      }
      return seen;
    }, tale);
    assert.deepEqual(cut, [], name);
    console.log(`      ${name}: smallest text ${least.toFixed(0)} px`);
    await shot(host, `tale-long-${name}`);
  }
  return host;
});

scenario('robots: Spécial Disney', async () => {
  const { host, ana } = await withRobots();
  await openWithRobots(host, ana, 'tale', 6);
  await ana.locator('.option-btn:enabled').first().tap();
  await nextStage(host, 'reveal');
  host.problems.push(...ana.problems);
  return host;
});

scenario('evening: Le grand huit', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé', 'Maximilien']);
  const [ana, ...rest] = phones;
  await openGame(host, phones, 'spark', 1);
  await nextStage(host, 'marks');
  await everyBoard(host, 'spark-marks');
  // Bob and the others never touch; Ana always does, at the right time.
  await ana.evaluate(() => {
    window.touches = 0;
    setInterval(() => { const b = document.querySelector('.is-spark.is-now'); if (b && !b.disabled) { window.touches += 1; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); } }, 40);
  });
  await nextStage(host, 'ride');
  await shot(host, 'spark-ride');
  await rest[0].locator('.is-spark:not(.is-now)').waitFor({ timeout: 10_000 });
  await rest[0].locator('.is-spark:not(.is-now)').tap();
  await rest[0].getByText('Trop tôt').waitFor();
  await shot(rest[0], 'phone-spark-early');
  const held = await holderOf(rest, () => Boolean(document.querySelector('.is-spark.is-now')));
  if (held) await shot(held, 'phone-spark-now');
  await host.getByText('s’est brûlé les doigts').first().waitFor();
  await everyBoard(host, 'spark-missed');
  await host.getByText('Ana reste à bord').waitFor({ timeout: 90_000 });
  await everyBoard(host, 'spark-reveal');
  // The spark goes at random, but whoever always touches in time never loses a life.
  await host.locator('.pg-loop li', { hasText: 'Ana' }).getByText('♥♥').waitFor();
  await ana.getByText('Tu as tenu').waitFor();
  await shot(rest[0], 'phone-spark-reveal');
  return finish(host, phones);
});

scenario('evening: Le monstre à plusieurs', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé']);
  await openGame(host, phones, 'monster', 1);
  for (const step of [1, 2, 3]) {
    await host.getByText(`Étape ${step} sur 3`).waitFor();
    if (step === 1) await everyBoard(host, 'monster-draw');
    for (const [i, p] of phones.entries()) {
      await p.locator('.pad-sheet i').first().waitFor();
      await p.getByText('Aide-moi à dessiner').tap();
      await p.locator('.pad-model').nth(i).tap();
      if (!i) { await sleep(200); await shot(p, `phone-monster-${step}`); }
      await p.getByText('Le poser tout fait').tap();
      await scribble(p);
      if (i === 1) await shot(p, `phone-monster-done-${step}`);
      await p.getByRole('button', { name: 'J’ai fini' }).tap();
      if (i < 2) await p.getByText('On attend les autres').waitFor();
    }
  }
  await host.getByText('Monstre 1 sur 3').waitFor();
  await sleep(600);
  await everyBoard(host, 'monster-reveal');
  await shot(phones[0], 'phone-monster-reveal');
  await host.getByRole('button', { name: 'Monstre suivant' }).click();
  await host.getByText('Monstre 2 sur 3').waitFor();
  await sleep(600);
  await shot(host, 'monster-reveal-2');
  await host.getByRole('button', { name: 'Monstre suivant' }).click();
  await host.getByText('Monstre 3 sur 3').waitFor();
  await host.getByRole('button', { name: 'Terminer' }).click();
  await host.getByText('Merci les artistes').waitFor();
  return finish(host, phones);
});

scenario('evening: Le chef d’orchestre secret', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé', 'Maximilien']);
  await openGame(host, phones, 'chief', 2);
  for (const round of [1, 2]) {
    await host.locator('.pg-bar', { hasText: `${round} / 2` }).waitFor();
    await nextStage(host, 'secret');
    if (round === 1) await everyBoard(host, 'chief-secret');
    let detective, leader;
    for (const p of phones) {
      await p.locator('.secret-card').tap();
      const role = await p.locator('.secret-card strong').innerText();
      if (role === 'L’enquêteur') detective = p;
      if (role === 'Le chef secret') { leader = p; if (round === 1) await shot(p, 'phone-chief-card'); }
      await press(p, 'C’est compris');
    }
    await nextStage(host, 'follow');
    const name = await nameOf(leader);
    if (round === 1) {
      assert.ok(!(await host.locator('.pg-screen').innerText()).includes(name) || name === await nameOf(detective), 'the big screen keeps the secret');
      await everyBoard(host, 'chief-follow');
      await shot(leader, 'phone-chief-leader');
      await shot(detective, 'phone-chief-detective');
      await shot(phones.find((p) => p !== leader && p !== detective), 'phone-chief-follower');
      await press(leader, 'D’autres idées');
      await press(detective, name);
      await host.getByText('a démasqué').waitFor();
      await everyBoard(host, 'chief-found');
    } else {
      await press(detective, await nameOf(phones.find((p) => p !== leader && p !== detective)));
      await host.getByText(`C’était ${name}`).waitFor();
      await leader.getByText('Personne ne t’a vu').waitFor();
      await shot(leader, 'phone-chief-reveal');
    }
    await host.getByRole('button', { name: round === 2 ? 'Voir le podium' : 'Manche suivante' }).click();
  }
  return finish(host, phones);
});

scenario('evening: L’imposteur', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé', 'Maximilien']);
  await openGame(host, phones, 'spy', 2);
  await nextStage(host, 'secret');
  await everyBoard(host, 'spy-secret');
  await shot(phones[0], 'phone-spy-hidden');
  await phones[0].locator('.secret-card').tap();
  await shot(phones[0], 'phone-spy-word');
  const words = [];
  for (const p of phones) { if (p !== phones[0]) await p.locator('.secret-card').tap(); words.push(await p.locator('.secret-card strong').innerText()); await press(p, 'J’ai vu'); }
  const odd = phones[words.findIndex((w) => words.filter((x) => x === w).length === 1)];
  const word = words.find((w) => words.filter((x) => x === w).length > 1);
  await nextStage(host, 'clue');
  for (let turn = 0; turn < 8; turn++) {
    const speaker = await host.locator('.pg-chips .is-on').innerText();
    let p;
    for (const q of phones) if ((await nameOf(q)) === speaker) p = q;
    await p.getByText('À toi de parler').waitFor();
    if (!turn) { await everyBoard(host, 'spy-clue'); await shot(p, 'phone-spy-speak'); await shot(others(phones, p)[0], 'phone-spy-listen'); }
    await press(p, 'C’est dit');
    if (turn < 7) await host.waitForFunction((s) => document.querySelector('.pg-chips .is-on')?.innerText !== s, speaker);
  }
  await nextStage(host, 'debate');
  await everyBoard(host, 'spy-debate');
  for (const p of phones) await press(p, 'prêt à voter');
  await nextStage(host, 'vote');
  await shot(phones[0], 'phone-spy-vote');
  const oddName = await nameOf(odd);
  for (const p of others(phones, odd)) await press(p, oddName);
  await odd.locator('.party-choices button').first().tap();
  await nextStage(host, 'guess');
  await everyBoard(host, 'spy-guess');
  await shot(odd, 'phone-spy-guess');
  await odd.locator('#party-guess').fill(word);
  await press(odd, 'Proposer');
  await nextStage(host, 'reveal');
  await host.getByText('vole la victoire').waitFor();
  await everyBoard(host, 'spy-reveal');
  await shot(odd, 'phone-spy-reveal');
  await eachPhone(phones, 'spy');
  return finish(host, phones);
});

scenario('evening: Le curseur', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé', 'Léo', 'Max']);
  await openGame(host, phones, 'dial', 4);
  for (let round = 1; round <= 4; round++) {
    await host.locator('.pg-bar', { hasText: `${round} / 4` }).waitFor();
    await nextStage(host, 'clue');
    const giver = await holderOf(phones, () => Boolean(document.getElementById('party-phrase')));
    if (round === 1) {
      await everyBoard(host, 'dial-clue');
      await giver.locator('#party-phrase').fill('8 sur 10');
      await press(giver, 'Envoyer');
      await giver.getByText('Pas de chiffre').waitFor();
      await shot(giver, 'phone-dial-clue');
    }
    const target = await giver.evaluate(() => { const z = document.querySelector('.dial-hit'); return Math.round(parseFloat(z.style.left) + parseFloat(z.style.width) / 2); });
    await giver.locator('#party-phrase').fill('Une soupe oubliée sur la table');
    await press(giver, 'Envoyer');
    await nextStage(host, 'guess');
    if (round === 1) await everyBoard(host, 'dial-guess');
    for (const [i, p] of others(phones, giver).entries()) {
      await p.locator('#party-dial').waitFor();
      if (round === 1 && !i) {
        const box = await p.locator('#party-dial').boundingBox();
        await p.mouse.click(box.x + box.width * 0.25, box.y + 40);
        assert.ok(Math.abs(Number(await p.locator('#party-dial').inputValue()) - 22) < 8, 'a finger moves the cursor');
        await shot(p, 'phone-dial-guess');
      }
      await p.locator('#party-dial').evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }, Math.max(0, Math.min(100, target + i * 9)));
      await press(p, 'C’est ici');
    }
    await nextStage(host, 'reveal');
    if (round === 1) { await everyBoard(host, 'dial-reveal'); await shot(giver, 'phone-dial-reveal'); }
    await host.locator('.pg-controls .pg-btn').click();
  }
  await host.getByText('Résultats finaux').waitFor();
  return finish(host, phones);
});

scenario('evening: Sans le dire', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé', 'Léo', 'Max']);
  await openGame(host, phones, 'taboo', 2);
  for (let turn = 1; turn <= 4; turn++) {
    await host.locator('.pg-bar', { hasText: `${turn} / 4` }).waitFor();
    if (turn === 1) await everyBoard(host, 'taboo-pass');
    const speaker = await holderOf(phones, () => [...document.querySelectorAll('button')].some((b) => b.textContent === 'C’est parti' && b.offsetParent));
    if (turn === 1) await shot(speaker, 'phone-taboo-pass');
    await press(speaker, 'C’est parti');
    await nextStage(host, 'talk');
    await speaker.getByRole('button', { name: 'Trouvé' }).waitFor();
    const rival = await holderOf(phones, () => Boolean(document.querySelector('.is-bad')));
    const word = await speaker.locator('.talk-card strong').innerText();
    if (turn === 1) { await sleep(600); await shot(speaker, 'phone-taboo-speak'); await shot(rival, 'phone-taboo-watch'); }
    assert.equal(await rival.locator('.talk-card strong').innerText(), word);
    for (let i = 0; i < 3; i++) await press(speaker, 'Trouvé');
    await press(rival, 'Mot interdit');
    await press(speaker, 'Passer');
    if (turn === 1) { await everyBoard(host, 'taboo-talk'); const mate = await holderOf(phones, () => /Devine à voix/.test(document.getElementById('party').textContent)); if (mate) await shot(mate, 'phone-taboo-mate'); }
    await host.getByRole('button', { name: 'Fin du tour' }).click();
    await nextStage(host, 'reveal');
    await host.getByText('3 mots pour').waitFor();
    if (turn === 1) { await everyBoard(host, 'taboo-reveal'); await shot(speaker, 'phone-taboo-reveal'); }
    await host.locator('.pg-controls .pg-btn').click();
  }
  await host.getByText('Égalité').waitFor();
  assert.equal(await host.locator('.net-podium').count(), 0);
  await shot(host, 'taboo-final');
  return finish(host, phones);
});

async function playMime(host, phones, shots) {
  for (const [i, p] of phones.entries()) {
    if (!i && shots) { await shot(p, 'phone-mime-write'); await press(p, 'Donne-moi une idée'); await p.waitForFunction(() => document.getElementById('party-phrase').value); await press(p, 'Ajouter'); }
    else { await p.locator('#party-phrase').fill(`Un héros ${i}`); await press(p, 'Ajouter'); }
    await p.getByText('Carte 2 sur 2').waitFor();
    assert.equal(await p.locator('#party-phrase').inputValue(), '');
    await p.locator('#party-phrase').fill(`Un métier ${i}`);
    await press(p, 'Ajouter');
  }
  for (let phase = 1; phase <= 3; phase++) {
    await nextStage(host, 'pass');
    if (shots) await everyBoard(host, `mime-pass-${phase}`);
    const speaker = await holderOf(phones, () => [...document.querySelectorAll('button')].some((b) => b.textContent === 'C’est parti' && b.offsetParent));
    if (shots) await shot(speaker, `phone-mime-pass-${phase}`);
    await press(speaker, 'C’est parti');
    await nextStage(host, 'talk');
    for (let i = 0; i < 12; i++) {
      if (i === 4 && phase === 1 && shots) { await everyBoard(host, 'mime-talk'); await shot(speaker, 'phone-mime-speak'); }
      await press(speaker, 'Trouvé');
    }
    await nextStage(host, 'reveal');
    await host.getByText('Toutes les cartes sont trouvées').waitFor();
    if (shots && phase === 1) await everyBoard(host, 'mime-reveal');
    await host.locator('.pg-controls .pg-btn').click();
  }
}
scenario('evening: Dis, mot, mime', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé', 'Léo']);
  await openGame(host, phones, 'mime', 12);
  await nextStage(host, 'write');
  await everyBoard(host, 'mime-write');
  await playMime(host, phones, true);
  await host.locator('.net-final .team-scores').waitFor();
  return finish(host, phones);
});

scenario('evening: Le petit bac', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé']);
  await openGame(host, phones, 'list', 2);
  await nextStage(host, 'fill');
  await everyBoard(host, 'list-fill');
  const letter = await host.locator('.pg-letter').innerText();
  const [ana, bob, zoe] = phones;
  await bob.locator('#party-list-0').fill(`${letter}icorne`);
  await bob.locator('#party-list-1').pressSequentially(`${letter}ap`);
  for (let i = 0; i < 5; i++) await ana.locator(`#party-list-${i}`).fill(i === 2 ? '9 fautes' : `${letter}icorne ${'abcde'[i]}`.replace(' a', ''));
  await shot(ana, 'phone-list-fill');
  await press(ana, 'J’ai fini');
  await bob.getByText('Ana a fini').waitFor();
  assert.equal(await bob.locator('#party-list-1').inputValue(), `${letter}ap`, 'what is being typed stays');
  assert.equal(await bob.evaluate(() => document.activeElement.id), 'party-list-1', 'and so does the keyboard');
  await bob.locator('#party-list-1').pressSequentially('in');
  await shot(bob, 'phone-list-hurry');
  await host.getByText('dépêchez-vous').waitFor();
  await nextStage(host, 'check');
  await everyBoard(host, 'list-check');
  assert.match(norm(await host.locator('.pg-options').innerText()), /\+100/);
  await zoe.getByRole('button', { name: /Ana/ }).tap();
  await zoe.getByText('tu refuses').waitFor();
  await bob.getByRole('button', { name: /Ana/ }).tap();
  await host.getByText('refusé par le groupe').waitFor();
  await shot(zoe, 'phone-list-check');
  await shot(host, 'list-refused');
  while (!(await host.locator('.pg-screen[data-stage="reveal"]').count())) {
    const before = await host.locator('.pg-stage h1').innerText();
    for (const p of phones) await p.getByRole('button', { name: 'C’est jugé' }).tap();
    await host.waitForFunction((t) => document.querySelector('.pg-stage h1')?.innerText !== t, before);
  }
  await everyBoard(host, 'list-reveal');
  await host.getByRole('button', { name: 'Lettre suivante' }).click();
  await nextStage(host, 'fill');
  assert.equal(await ana.locator('#party-list-0').inputValue(), '', 'empty again');
  return finish(host, phones);
});

scenario('evening: La nuit des loups', async () => {
  const names = ['Ana', 'Bob', 'Zoé', 'Léo', 'Max', 'Lou', 'Jo'];
  const { host, phones } = await party(names);
  await openGame(host, phones, 'wolf', 1);
  await nextStage(host, 'role');
  await everyBoard(host, 'wolf-role');
  const roles = [];
  for (const [i, p] of phones.entries()) {
    await p.locator('.secret-card').tap();
    roles.push(await p.locator('.secret-card strong').innerText());
    await shot(p, `phone-wolf-role-${i}`);
    await press(p, 'J’ai compris');
  }
  assert.deepEqual([...roles].sort(), ['Fou', 'Insomniaque', 'Loup', 'Loup', 'Villageois', 'Voleur', 'Voyante']);
  await nextStage(host, 'night');
  await everyBoard(host, 'wolf-night');
  await shot(phones[roles.indexOf('Voyante')], 'phone-wolf-night');
  const wolfAt = roles.indexOf('Loup');
  const thief = roles.indexOf('Voleur');
  for (const [i, p] of phones.entries()) await p.getByRole('button', { name: names[i === wolfAt ? thief : wolfAt], exact: true }).tap();
  await nextStage(host, 'dawn');
  for (const role of ['Voyante', 'Voleur', 'Insomniaque']) {
    const p = phones[roles.indexOf(role)];
    await p.locator('.secret-card').tap();
    if (role !== 'Insomniaque') assert.match(await p.locator('.secret-card').innerText(), /Loup/);
    await shot(p, `phone-wolf-dawn-${role}`);
  }
  await everyBoard(host, 'wolf-dawn');
  for (const p of phones) await press(p, 'J’ai lu');
  await nextStage(host, 'debate');
  await everyBoard(host, 'wolf-debate');
  for (const p of phones) await press(p, 'prêt à voter');
  await nextStage(host, 'vote');
  for (const [i, p] of phones.entries()) await p.getByRole('button', { name: names[i === thief ? wolfAt : thief], exact: true }).tap();
  await nextStage(host, 'reveal');
  await host.getByText('Le village gagne').waitFor();
  await sleep(800);
  await everyBoard(host, 'wolf-reveal');
  await shot(phones[thief], 'phone-wolf-reveal');
  await eachPhone(phones, 'wolf');
  return finish(host, phones);
});

scenario('evening: Deux vrais, un faux', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé']);
  await openGame(host, phones, 'lie', 1);
  await nextStage(host, 'write');
  await everyBoard(host, 'lie-write');
  for (const [i, p] of phones.entries()) {
    for (const [n, text] of ['J’ai déjà dormi dans un phare en pleine tempête', `Je sais jongler avec ${i + 3} balles`, 'J’ai rencontré le président'].entries()) await p.locator(`#party-trio-${n}`).fill(text);
    if (!i) await shot(p, 'phone-lie-write');
    await press(p, 'Envoyer');
  }
  for (let round = 1; round <= 3; round++) {
    await host.locator('.pg-bar', { hasText: `${round} / 3` }).waitFor();
    await nextStage(host, 'vote');
    if (round === 1) await everyBoard(host, 'lie-vote');
    const author = await holderOf(phones, () => /ton mensonge/.test(document.getElementById('party').textContent));
    const [x, y] = others(phones, author);
    if (round === 1) { await shot(x, 'phone-lie-vote'); await shot(author, 'phone-lie-author'); }
    await press(x, 'J’ai rencontré');
    await press(y, 'dans un phare');
    await nextStage(host, 'reveal');
    await host.getByRole('heading', { name: / a piégé .* !/ }).waitFor();
    if (round === 1) { await everyBoard(host, 'lie-reveal'); await shot(x, 'phone-lie-reveal'); }
    await host.locator('.pg-controls .pg-btn').click();
  }
  await host.getByText('Résultats finaux').waitFor();
  return finish(host, phones);
});

scenario('evening: La patate chaude', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé']);
  await openGame(host, phones, 'bomb', 3);
  await nextStage(host, 'card');
  await everyBoard(host, 'bomb-card');
  await nextStage(host, 'hot');
  for (let i = 0; i < 6; i++) {
    const holder = await host.locator('.pg-potato strong').innerText();
    let p;
    for (const q of phones) if ((await nameOf(q)) === holder) p = q;
    await p.getByRole('button', { name: 'Passer la patate' }).waitFor();
    if (!i) { await sleep(900); await shot(p, 'phone-bomb-hold'); await shot(others(phones, p)[0], 'phone-bomb-wait'); await everyBoard(host, 'bomb-hot'); }
    await press(p, 'Passer la patate');
    await host.waitForFunction((h) => document.querySelector('.pg-potato strong')?.innerText !== h, holder);
  }
  await host.getByRole('button', { name: 'Faire exploser' }).click();
  await nextStage(host, 'reveal');
  await everyBoard(host, 'bomb-reveal');
  await shot(phones[0], 'phone-bomb-reveal');
  await host.getByRole('button', { name: 'Manche suivante' }).click();
  await nextStage(host, 'card');
  return finish(host, phones);
});

scenario('duo: who, chain, draw, dial, taboo and mime for two', async () => {
  const { host, phones } = await party(['Ana', 'Bob']);
  const [ana, bob] = phones;
  const again = async () => { await host.getByText('Classement général').click(); await host.getByText('Autre jeu').click(); };
  await openGame(host, [], 'who', 6);
  await host.getByText('Lancer pour 2 joueurs').click();
  await host.getByText('vous gagnez ensemble').waitFor();
  await ana.getByText('vous gagnez ensemble').waitFor();
  await everySize(host, 'duo-intro');
  await shot(ana, 'phone-duo-intro');
  for (const p of phones) await press(p, 'Je suis prêt');
  for (const p of phones) await p.locator('.option-btn', { hasText: 'Bob' }).tap();
  await host.getByText('Ensemble :').waitFor();
  await host.getByText('Arrêter là').click();
  await host.getByText('Résultat de l’équipe').waitFor();
  await again();

  await openGame(host, phones, 'chain', 1);
  await host.getByText('Étape 1 sur 2').waitFor();
  for (const p of phones) { await p.getByRole('button', { name: 'J’ai fini' }).waitFor(); await scribble(p); await press(p, 'J’ai fini'); }
  for (const p of phones) { await p.locator('.pad-view').waitFor(); await p.locator('#party-phrase').fill('Un poisson, je crois'); await press(p, 'Envoyer'); }
  await nextStage(host, 'reveal');
  await sleep(1000);
  await shot(host, 'duo-chain');
  await host.getByText('Arrêter là').click();
  await again();

  await openGame(host, phones, 'draw', 1);
  await nextStage(host, 'pick');
  const drawer = await holderOf(phones, () => Boolean(document.querySelector('#party .option-btn')));
  await drawer.locator('.option-btn').first().tap();
  await drawer.locator('.pad-canvas').waitFor();
  await others(phones, drawer)[0].locator('#party-guess').fill(await drawer.locator('.party-question').innerText());
  await press(others(phones, drawer)[0], 'Proposer');
  await nextStage(host, 'reveal');
  await host.getByText('Arrêter là').click();
  await again();

  await openGame(host, phones, 'taboo', 2);
  await nextStage(host, 'pass');
  await everyBoard(host, 'duo-taboo-pass');
  const speaker = await holderOf(phones, () => [...document.querySelectorAll('button')].some((b) => b.textContent === 'C’est parti' && b.offsetParent));
  await press(speaker, 'C’est parti');
  await press(speaker, 'Trouvé');
  assert.equal(await others(phones, speaker)[0].locator('.talk-card').count(), 0);
  await host.getByRole('button', { name: 'Fin du tour' }).click();
  await everyBoard(host, 'duo-taboo-reveal');
  await host.getByText('Arrêter là').click();
  await host.getByText('Résultat de l’équipe').waitFor();
  await again();

  await openGame(host, phones, 'mime', 12);
  await nextStage(host, 'write');
  await playMime(host, phones, false);
  await host.getByText('Résultat de l’équipe').waitFor();
  await shot(host, 'duo-mime-final');
  return finish(host, phones);
});

scenario('evening: number of players, latecomer, kicked, screens of every size', async () => {
  const { host, phones: [ana, bob], pin } = await party(['Ana', 'Bob']);
  for (const [name, width, height] of [['desktop', 1440, 900], ['tv', 1920, 1080], ['small', 1024, 740], ['phone', 375, 812]]) {
    await host.setViewportSize({ width, height });
    await fits(host, `home ${name}`);
    await shot(host, `home-${name}`);
  }
  await host.setViewportSize({ width: 1440, height: 900 });
  await host.getByRole('button', { name: 'Clair / sombre' }).click();
  await shot(host, 'home-light');
  await host.locator('.pg-tile.pg-spy').click();
  await host.getByRole('button', { name: 'Il faut au moins 3 joueurs' }).waitFor();
  await host.getByText('Tous les jeux').click();
  await host.locator('.pg-tile.pg-bluff').click();
  await host.getByText('Lancer pour 2 joueurs').click();
  await ana.getByText('Je suis prêt').tap();
  await ana.getByText('on attend les autres').waitFor();
  const zoe = await phone(pin, 'Zoé');
  await zoe.getByText('Je suis prêt').waitFor();
  await host.getByRole('button', { name: 'Commencer' }).click();
  for (const [i, p] of [ana, bob, zoe].entries()) { await p.locator('#party-bluff').fill(`Une réponse vraiment très longue numéro ${i}`); await p.getByRole('button', { name: 'Envoyer' }).tap(); }
  await host.locator('.pg-options li').nth(3).waitFor();
  for (const [name, width, height] of [['desktop', 1440, 900], ['tv', 1920, 1080], ['small', 1024, 740], ['phone', 375, 812]]) {
    await host.setViewportSize({ width, height });
    await fits(host, `vote ${name}`);
    await shot(host, `bluff-vote-${name}`);
  }
  for (const [width, height] of [[375, 812], [320, 568]]) { await bob.setViewportSize({ width, height }); await fits(bob, `phone ${width}`); await shot(bob, `phone-vote-${width}`); }
  // The clock does not wait for a phone that is gone.
  await zoe.context().close();
  await ana.locator('.option-btn:enabled').first().tap();
  await bob.locator('.option-btn:enabled').first().tap();
  await host.locator('.is-truth').waitFor();
  await host.getByText('Arrêter là').click();
  await host.getByText('Rejouer avec les mêmes joueurs').click();
  await host.getByText('0 sur 2 prêts').waitFor();
  host.problems.push(...ana.problems, ...bob.problems);
  return host;
});

const inDemo = (host, scene, open = false) => host.locator(`.pg-demo[data-scene="${scene}"]${open ? '[data-open="true"]' : ''}`).waitFor({ timeout: 20_000 });

// ── Without a big screen ────────────────────────────────────────────────────

/** The host's page on a phone, with its own seat, and the other phones. */
async function phonesOnly(names, size = { width: 375, height: 812 }) {
  const host = await hostPage({ viewport: size, isMobile: true, hasTouch: true });
  await host.locator('.pg-mode button[aria-pressed="true"]', { hasText: 'Sans télé' }).waitFor();
  const pin = (await host.locator('.pg-pin').innerText()).trim();
  await host.fill('#pg-seat-name', names[0]);
  await host.getByRole('button', { name: 'Je joue' }).click();
  await host.getByText('1 joueur dans la salle').waitFor();
  const phones = [];
  for (const name of names.slice(1)) { phones.push(await phone(pin, name)); await on(phones.at(-1), 'lobby'); }
  const own = host.frames().find((f) => f.url().includes('#siege='));
  return { host, own, phones, pin, all: [own, ...phones] };
}

/** Does something sensible, whatever the page asks: the rules themselves are tested game by game. */
const actAsPlayer = () => {
  const box = document.getElementById('party');
  if (!document.getElementById('screen-party').classList.contains('active')) return;
  const inputs = [...box.querySelectorAll('input:not([type="range"]):not(:disabled)')];
  if (inputs.length) {
    const letter = box.querySelector('.list-letter')?.textContent ?? '';
    inputs.forEach((input, i) => {
      input.value = input.inputMode === 'decimal' ? String(100 + Math.floor(Math.random() * 900)) : `${letter}idée ${'abcdefgh'[Math.floor(Math.random() * 8)]}${'xyz'[i % 3]}`;
      input.dispatchEvent(new Event('input'));
    });
    inputs[0].closest('form').querySelector('.party-btn:not(:disabled)')?.click();
    return;
  }
  const stakes = '.three button';
  const buttons = [...box.querySelectorAll('.party-btn, .option-btn, .talk-btn')].filter((b) => !b.disabled && !b.matches(stakes));
  const sure = buttons.find((b) => b.matches('.party-btn'));
  (sure ?? buttons[Math.floor(Math.random() * buttons.length)])?.click();
};

async function playOnPhones({ host, all }, id, label) {
  await host.locator(`.pg-tile.pg-${id}`).click();
  await host.locator('.pg-sheet .qz-cat').first().click();
  await host.locator('.pg-sheet .pg-btn').click();
  await host.locator('.pg-seat:not(.is-away)').waitFor();
  const seen = new Set();
  let still = 0;
  let last = '';
  for (let turn = 0; turn < 400; turn++) {
    const now = await all[0].evaluate(() => (document.getElementById('screen-final').classList.contains('active') ? 'final' : `${partyState.stage}|${shared.board?.stage}`));
    if (now === 'final') { assert.ok(seen.has('reveal'), `${id}: saw ${[...seen]}`); return seen; }
    const stage = now.split('|')[1];
    if (!seen.has(stage)) {
      seen.add(stage);
      await sleep(350);
      for (const [i, page] of all.entries()) {
        const { wide, text, rows } = await page.evaluate(() => {
          const screen = document.querySelector('.screen.active');
          return { wide: screen.scrollWidth > screen.clientWidth + 1, text: screen.innerText, rows: document.querySelectorAll('#party-board li').length };
        });
        assert.ok(!wide, `${id} ${stage}: nothing sticks out sideways`);
        assert.doesNotMatch(text, /grand écran|undefined|NaN|\[object/, `${id} ${stage}`);
        if (stage === 'reveal') assert.ok(rows > 0, `${id}: phone ${i} shows the results`);
      }
      await shot(host, `${label}-${id}-${seen.size}-${stage}`);
      if (stage === 'reveal') await shot(host.others[0], `${label}-${id}-${seen.size}-${stage}-other`);
    }
    still = now === last ? still + 1 : 0;
    last = now;
    if (stage === 'reveal' || still > 6) { await host.locator('.pg-seat-bar button').last().click(); still = 0; }
    else for (const page of all) await page.evaluate(actAsPlayer).catch(() => {});
    await sleep(120);
  }
  assert.fail(`${id} never ends, last seen ${last}`);
}

const PHONE_GAMES = Object.keys(GAMES).filter((id) => GAMES[id].phones);
for (let part = 0; part < 4; part++) {
  const ids = PHONE_GAMES.filter((_, i) => i % 4 === part);
  scenario(`phones: no big screen, part ${part + 1}, ${ids.join(' ')}`, async () => {
    const room = await phonesOnly(['Ana', 'Bob', 'Zoé', 'Maximilien', 'Lou'], part % 2 ? { width: 320, height: 568 } : undefined);
    room.host.others = room.phones;
    for (const id of ids) {
      await playOnPhones(room, id, 'phones');
      await shot(room.host, `phones-${id}-final`);
      await room.host.getByRole('button', { name: 'La suite' }).click();
      await room.host.getByText('Classement général').first().waitFor();
      await room.host.getByRole('button', { name: 'Autre jeu' }).click();
      await room.host.locator('.pg-tiles').waitFor();
    }
    assert.deepEqual(room.phones.flatMap((p) => p.problems), []);
    return room.host;
  });
}

scenario('phones: the choice, the marks, and a host whose phone sleeps', async () => {
  const room = await phonesOnly(['Ana', 'Bob', 'Zoé']);
  const { host, own, phones: [bob, zoe] } = room;
  await sleep(500);
  await shot(host, 'phones-home');
  assert.equal(await host.locator('button.pg-tile').count(), PHONE_GAMES.length);
  assert.equal(await host.locator('.pg-tile.pg-blind').count(), 0);
  await host.getByRole('button', { name: 'Avec la télé' }).click();
  await host.getByText('2 joueurs dans la salle').waitFor();
  assert.equal(await host.locator('button.pg-tile').count(), Object.keys(GAMES).length + 1);
  assert.equal(await host.locator('.pg-tile .pg-where', { hasText: 'Télé ou téléphones' }).count(), PHONE_GAMES.length);
  await shot(host, 'phones-home-tv');
  // As before with a big screen: phones get nothing more.
  await host.locator('.pg-tile.pg-who').click();
  await host.locator('.pg-sheet .pg-btn').click();
  await host.locator('.pg-screen.pg-who').waitFor();
  await on(bob, 'party');
  assert.equal(await bob.locator('#party-board').count(), 0);
  await host.getByRole('button', { name: 'Arrêter là' }).click();
  await host.getByRole('button', { name: 'Terminer' }).click();
  await host.getByRole('button', { name: 'Sans télé' }).click();

  // A first name already taken is refused, and says so.
  await host.fill('#pg-seat-name', 'Bob');
  await host.getByRole('button', { name: 'Je joue' }).click();
  await host.getByText('Ce prénom est déjà pris').waitFor();
  await host.fill('#pg-seat-name', 'Ana');
  await host.getByRole('button', { name: 'Je joue' }).click();
  await host.getByText('3 joueurs dans la salle').waitFor();

  await host.locator('.pg-tile.pg-who').click();
  await host.locator('.pg-sheet .pg-btn').click();
  await host.locator('.pg-seat:not(.is-away)').waitFor();
  const seated = host.frames().find((f) => f.url().includes('#siege=Ana'));
  await seated.getByText('Je suis prêt').click();
  await bob.getByText('1 sur 3 prêt').waitFor();
  for (const p of [bob, zoe]) await p.getByText('Je suis prêt').click();
  await bob.locator('.party-choices').waitFor();

  // The host's page goes away: the others go on, and it finds its seat again.
  await host.goto('about:blank');
  await sleep(500);
  for (const p of [bob, zoe]) { await p.locator('.party-choices button').first().click(); }
  await bob.locator('#party-board .board-title', { hasText: 'Classement' }).waitFor();
  assert.equal(await bob.getByText('Hôte déconnecté').count(), 0);
  await host.goto(`${BASE}/hote`);
  await host.locator('.pg-seat:not(.is-away)').waitFor();
  await host.frameLocator('.pg-seat iframe').locator('#screen-party.active').waitFor();
  await host.getByRole('button', { name: 'Pause' }).click();
  await bob.getByText('Pause', { exact: true }).waitFor();
  await host.getByRole('button', { name: 'Reprendre' }).click();

  // Reactions have no big screen to fly on.
  const reactions = bob.locator('#party-reactions button').first();
  if (await reactions.isVisible()) { await reactions.click(); await zoe.locator('.board-reaction', { hasText: 'Bob' }).waitFor(); }
  await host.getByRole('button', { name: 'Arrêter' }).click();
  await host.getByRole('button', { name: 'Rejouer' }).click();
  await bob.getByText('Je suis prêt').waitFor();
  assert.ok(own);
  return host;
});

scenario('phones: the rules hold on the server', async () => {
  const { host, phones: [bob] } = await phonesOnly(['Ana', 'Bob']);
  await host.evaluate(() => sockets[0].send(JSON.stringify({ type: 'start_party', game: 'band', rounds: 1 })));
  await sleep(500);
  await on(bob, 'lobby');
  // Another site may not frame the players' page.
  const { headers } = await host.context().request.get(`${BASE}/`).then((r) => ({ headers: r.headers() }));
  assert.match(headers['content-security-policy'], /frame-ancestors 'self'/);
  return host;
});

scenario('demo: the whole show, then it starts again', async () => {
  const { host } = await party([]);
  await host.getByRole('button', { name: 'Démo', exact: true }).click();
  await inDemo(host, 'title');
  await host.getByText('un téléphone ou une tablette chacun').waitFor();
  await sleep(1500);
  await everySize(host, 'demo-title');
  // How far into each game the picture is taken.
  for (const [id, wait] of [['race', 5500], ['tale', 7000], ['world', 5000], ['steal', 5000], ['sport', 1500], ['monster', 3000], ['spark', 4000], ['lynx', 2000], ['world-space', 5000]]) {
    await inDemo(host, id);
    await sleep(1300);
    await shot(host, `demo-card-${id}`);
    await inDemo(host, id, true);
    assert.equal(await host.locator('.pg-controls, .pg-demo .qr-code, .pg-demo .pg-pin').count(), 0, 'neither controls nor code');
    if (id === 'race') await sleep(500).then(() => shot(host, 'demo-race-start'));
    await sleep(wait);
    if (id === 'tale') await host.locator('.pg-idea').waitFor();
    await everySize(host, `demo-${id}`);
    if (id === 'sport') { await host.locator('[data-light="red"]').waitFor(); await sleep(1500); await shot(host, 'demo-sport-red'); }
    if (id === 'lynx') { await host.locator('.pg-lynx-stage em').waitFor(); await sleep(700); await shot(host, 'demo-lynx-reveal'); }
  }
  await inDemo(host, 'also');
  await sleep(4500);
  await everySize(host, 'demo-also');
  await inDemo(host, 'join');
  await host.getByText('28 jeux, à chacun son écran').waitFor();
  await sleep(1500);
  await everySize(host, 'demo-join');
  await inDemo(host, 'title');
  await inDemo(host, 'race', true);
  return host;
});

/** Nobody scrolls a demo: whatever is in a scene is in sight. */
const nothingCut = async (page, label) => {
  const cut = await page.evaluate(() => {
    const stage = document.querySelector('.pg-stage, .pg-demo-card');
    if (!stage) return null;
    const box = stage.getBoundingClientRect();
    const tools = document.querySelector('.pg-demo-tools')?.getBoundingClientRect();
    const under = (b) => innerWidth < 760 && tools && b.top < tools.bottom && b.right > tools.left;
    const foot = document.querySelector('.pg-demo-foot');
    if (foot && foot.scrollWidth > foot.clientWidth + 1) return ['the footer'];
    return [...stage.children].map((e) => ({ what: e.className?.baseVal ?? (e.className || e.tagName), box: e.getBoundingClientRect() }))
      .filter((e) => e.box.height && (under(e.box) || e.box.top < box.top - 1 || e.box.bottom > box.bottom + 1 || e.box.left < -1 || e.box.right > innerWidth + 1)).map((e) => e.what);
  });
  assert.ok(!cut?.length, `${label}: cut ${cut}`);
};

for (const [name, width, height] of [['phone', 393, 663], ['small phone', 320, 568], ['phone lying', 844, 340], ['tablet', 820, 1080]]) {
  scenario(`demo: open to everybody, nothing cut, ${name}`, async () => {
    const page = await newPage({ viewport: { width, height }, hasTouch: true });
    const label = name.replace(' ', '-');
    await page.goto(BASE);
    await page.getByText('Sur invitation uniquement').waitFor();
    await shot(page, `public-${label}`);
    if (name === 'phone') assert.ok(await page.locator('#screen-join').evaluate((e) => e.scrollHeight <= e.clientHeight + 1), 'the public page fits a phone');
    await page.frameLocator('#home-demo iframe').locator('.pg-demo[data-scene="race"][data-open="true"]').waitFor();
    await sleep(2500);
    await shot(page, `public-${label}-home`);
    await page.goto(`${BASE}/demo`);
    for (const [id, wait] of [['title', 1500], ['race', 5500], ['tale', 7000], ['world', 5000], ['steal', 5000], ['sport', 2500], ['monster', 3000], ['spark', 4000], ['lynx', 2000], ['world-space', 5000], ['also', 4500], ['join', 1500]]) {
      const game = !['title', 'also', 'join'].includes(id);
      await inDemo(page, id);
      if (game) {
        await sleep(1300);
        await nothingCut(page, `card ${id}`);
        await inDemo(page, id, true);
      }
      await sleep(wait);
      await shot(page, `public-${label}-${id}`);
      await nothingCut(page, id);
      assert.equal(await page.locator('.pg-demo .qr-code, .pg-demo .pg-pin').count(), 0);
    }
    await page.getByRole('link', { name: 'J’ai un code' }).waitFor();
    await page.getByRole('button', { name: 'Revoir la démo' }).click();
    await inDemo(page, 'race', true);
    await page.getByRole('button', { name: 'Arrêter la démo' }).click();
    await page.locator('#input-pin').waitFor();
    return page;
  });
}

scenario('home: the demo plays beside the form, and leaves when the game starts', async () => {
  const { host, pin } = await party([]);
  for (const [label, viewport] of [['laptop', { width: 1440, height: 800 }], ['big', { width: 1920, height: 1080 }], ['tablet', { width: 820, height: 1180 }], ['phone', { width: 375, height: 667 }]]) {
    const page = await newPage({ viewport });
    await page.goto(BASE);
    const demo = page.frameLocator('#home-demo iframe');
    await demo.locator('.pg-demo[data-open="true"]').waitFor();
    await sleep(3000);
    await shot(page, `home-${label}`);
    const [box, card] = await Promise.all(['#home-demo', '.join-card'].map((s) => page.locator(s).boundingBox()));
    assert.ok(box.x + box.width <= card.x || box.y + box.height <= card.y, `${label}: the demo hides the form`);
    assert.ok(card.y >= 0 && card.y + card.height <= viewport.height, `${label}: the form is in sight (${card.y} + ${card.height})`);
    assert.ok(box.height > 180, `${label}: ${box.height} high`);
    if (label === 'laptop') {
      await demo.getByRole('button', { name: 'Musique' }).click();
      await demo.getByRole('button', { name: 'Musique', pressed: true }).waitFor();
      await demo.getByRole('button', { name: 'Arrêter la démo' }).click();
      await demo.getByRole('button', { name: 'Revoir la démo' }).waitFor();
      assert.equal(await demo.getByText('J’ai un code').count(), 0);
    }
    await page.fill('#input-pin', pin);
    await page.fill('#input-name', label);
    await page.click('#btn-join');
    await on(page, 'lobby');
    assert.equal(await page.locator('iframe').count(), 0, 'the demo is over');
    host.problems.push(...page.problems);
  }
  const calm = await newPage({ reducedMotion: 'reduce' });
  await calm.goto(BASE);
  await sleep(1500);
  assert.equal(await calm.locator('iframe').count(), 0);
  await calm.getByRole('link', { name: 'Voir la démo' }).waitFor();
  return host;
});

scenario('access: five wrong codes a minute, not one more', async () => {
  const { host, pin } = await party([]);
  const headers = { 'X-Forwarded-For': '203.0.113.21' };
  const guests = async (code) => (await fetch(`${BASE}/api/guests?pin=${code}`, { headers })).status;
  const join = (code) => new Promise((resolve) => {
    const ws = new Socket(`ws://127.0.0.1:${PORT}/ws?pin=${code}&name=Zoe`, { headers });
    ws.on('message', (data) => { const m = JSON.parse(data); resolve(m.code ?? m.type); ws.close(); });
  });
  const wrong = ['000001', '000002', '000003', '000004', '000005'];
  for (const code of wrong) {
    assert.equal(await guests(pin), 200, 'typing the right code still works');
    // Typed, then sent: one mistake, not two.
    assert.equal(await guests(code), 404);
    if (code !== wrong.at(-1)) assert.equal(await join(code), 'ROOM_NOT_FOUND');
  }
  assert.equal(await join(pin), 'RATE_LIMITED', 'even the right code waits');
  assert.equal(await guests(pin), 404);
  return host;
});

scenario('access: the host closes the door, players still come back', async () => {
  const { host, pin, phones: [ana, bob] } = await party(['Ana', 'Bob']);
  await host.getByRole('button', { name: 'Bloquer les entrées' }).click();
  await host.getByText('Personne d’autre ne peut entrer').waitFor();
  await shot(host, 'room-locked');
  const eve = await phone(pin, 'Eve');
  await eve.getByText('Les entrées sont fermées').waitFor();
  await ana.reload();
  await ana.fill('#input-name', 'Ana');
  await ana.click('#btn-join');
  await on(ana, 'lobby');
  await host.getByRole('button', { name: 'Retirer Bob' }).click();
  await bob.getByText('Tu as été exclu').waitFor();
  const again = await phone(pin, 'Bob');
  await again.getByText('Les entrées sont fermées').waitFor();
  await host.getByRole('button', { name: 'Rouvrir les entrées' }).click();
  await eve.click('#btn-join');
  await on(eve, 'lobby');
  return host;
});

scenario('access: hostile clients', async () => {
  const { host, pin } = await party([]);
  const from = (ip, more) => ({ headers: { 'X-Forwarded-For': ip, ...more } });
  const enter = (query, options) => new Promise((resolve) => {
    const ws = new Socket(`ws://127.0.0.1:${PORT}/ws?${query}`, options);
    ws.once('message', (data) => resolve([JSON.parse(data), ws]));
    ws.on('error', () => resolve([{ type: 'refused' }, ws]));
  });
  // Another site cannot use up the attempts of somebody.
  for (let i = 0; i < 6; i++) assert.equal((await fetch(`${BASE}/api/guests?pin=${i}`, from('203.0.113.31', { 'Sec-Fetch-Site': 'cross-site' }))).status, 403);
  const [kid, first] = await enter(`pin=${pin}&name=Lea`, from('203.0.113.31'));
  assert.equal(kid.type, 'joined');
  // A neighbour's mistakes do not keep a player out.
  for (let i = 0; i < 6; i++) await fetch(`${BASE}/api/guests?pin=${i}`, from('203.0.113.31'));
  first.terminate();
  assert.equal((await enter(`pin=${pin}&name=Lea&token=${kid.token}`, from('203.0.113.31')))[0].type, 'joined');
  assert.equal((await enter(`pin=${pin}&name=Lea&token=wrong`, from('203.0.113.31')))[0].code, 'RATE_LIMITED');
  // A message in endless pieces is cut short.
  const [, crumbs] = await enter('role=host&demo=public', from('203.0.113.32'));
  const cut = new Promise((resolve) => crumbs.on('close', resolve));
  for (let i = 0; i < 20; i++) crumbs.send('a', { fin: false });
  await cut;
  return host;
});

scenario('access: strange requests do not stop the server', async () => {
  const page = await newPage();
  const { request } = await import('node:http');
  const ask = (path) => new Promise((resolve, fail) => request({ port: PORT, path }, (r) => { r.resume(); resolve(r); }).on('error', fail).end());
  for (const path of ['/%00', '/a%00.js', '/%', '/..%2f..%2fserver.js', '/assets/..%2f..%2fgame-server%2fserver.js']) assert.ok((await ask(path)).statusCode >= 400, path);
  assert.match((await ask('/')).headers['content-security-policy'], /frame-ancestors 'self'/);
  assert.match((await ask('/hote')).headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.match((await ask('/demo')).headers['content-security-policy'], /frame-ancestors 'self'/);
  const socket = () => new Promise((resolve) => {
    const ws = new Socket(`ws://127.0.0.1:${PORT}/ws?role=host&demo=public&pin=1`, { headers: { 'X-Forwarded-For': '203.0.113.9' } });
    ws.on('open', () => resolve(ws)).on('error', () => resolve(ws));
  });
  for (const junk of ['null', '[]', '5', '{', '{"type":"__proto__"}', '{"type":{}}']) (await socket()).send(junk);
  await page.goto(BASE);
  await page.locator('#input-pin').waitFor();
  return page;
});

scenario('access: a visitor can open a demo and nothing else', async () => {
  const page = await newPage();
  const invited = await newPage();
  await invited.goto(`${BASE}/?pin=123456`);
  assert.equal(await invited.locator('#invite').isVisible(), false, 'whoever has the code is invited');
  const open = (query) => new Promise((resolve) => {
    const ws = new Socket(`ws://127.0.0.1:${PORT}/ws?role=host&${query}`, { headers: { 'X-Forwarded-For': '203.0.113.7' } }); // An address of its own: it uses up what one may open.
    ws.got = [];
    ws.on('message', (data) => { ws.got.push(JSON.parse(data)); resolve(ws); });
  });
  const { host, pin } = await party([]);
  assert.equal((await open('demo=1')).got[0].code, 'AUTH_REQUIRED');
  assert.equal((await open(`demo=public&pin=${pin}&token=x`)).got[0].code, 'ROOM_NOT_FOUND');
  const demo = await open('demo=public');
  assert.equal(demo.got[0].type, 'room_created');
  const say = (msg) => demo.send(JSON.stringify(msg));
  say({ type: 'add_bot' });
  say({ type: 'add_bot' });
  say({ type: 'start_game', total_rounds: 5, theme: 'x' });
  await sleep(300);
  assert.ok(!demo.got.some((m) => /round|waiting/.test(m.type)), 'no blind test in a demo');
  const guest = await phone(demo.got[0].pin, 'Ana').catch(() => null);
  if (guest) assert.equal(await guest.locator('#screen-lobby.active').count(), 0, 'nobody enters a demo');
  demo.close();
  const codes = [];
  for (let i = 0; i < 12; i++) { const ws = await open('demo=public'); codes.push(ws.got[0].code); ws.send(JSON.stringify({ type: 'close_room' })); }
  assert.ok(codes.includes('RATE_LIMITED'));
  host.problems.push(...page.problems);
  return host;
});

scenario('demo: its music is heard, and can be turned off', async () => {
  const host = await hostPage({ music: true });
  await host.locator('.pg-pin').waitFor();
  const level = await meter(host);
  await host.getByRole('button', { name: 'Démo', exact: true }).click();
  await inDemo(host, 'title');
  await sleep(2500);
  const loud = await level();
  console.log(`      demo music: ${loud.toFixed(3)}`);
  assert.ok(loud > 0.05 && loud < 0.3, `level ${loud}`);
  await host.locator('.pg-demo .music-btn').click();
  await sleep(1800);
  assert.ok(await level() < 0.005, 'silent once turned off');
  await host.locator('.pg-demo').waitFor();
  await host.locator('.pg-demo .music-btn').click();
  await sleep(1800);
  assert.ok(await level() > 0.05, 'back again');
  return host;
});

scenario('demo: guests enter meanwhile, a touch ends it, and it comes by itself', async () => {
  const { host, pin } = await party([]);
  await host.getByRole('button', { name: 'Démo', exact: true }).click();
  await inDemo(host, 'race', true);
  const ana = await phone(pin, 'Ana');
  await host.getByText('1 joueur déjà dans la salle').waitFor();
  await host.mouse.click(400, 400);
  await host.locator('.pg-players li', { hasText: 'Ana' }).waitFor();
  assert.equal((await host.locator('.pg-pin').innerText()).trim(), pin);
  assert.equal(await host.locator('.pg-players li').count(), 1, 'the robots of the demo stay out of the room');
  host.problems.push(...ana.problems);

  const alone = await hostPage();
  await alone.locator('.pg-pin').waitFor();
  await alone.clock.install();
  await alone.reload();
  await alone.locator('.pg-pin').waitFor();
  await alone.clock.runFor(170_000);
  assert.equal(await alone.locator('.pg-demo').count(), 0);
  await alone.clock.runFor(15_000);
  await alone.locator('.pg-demo').waitFor();
  await alone.keyboard.press('Escape');
  await alone.locator('.pg-home').waitFor();
  host.problems.push(...alone.problems);
  return host;
});

let failures = 0;
const queue = [...scenarios];
await Promise.all(Array.from({ length: 5 }, async () => {
  for (let s = queue.shift(); s; s = queue.shift()) {
    const t0 = Date.now();
    try {
      const page = await s.run();
      assert.deepEqual(page.problems, []);
      console.log(`ok    ${s.name} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    } catch (e) {
      failures += 1;
      console.log(`FAIL  ${s.name}\n      ${e.message.split('\n').slice(0, 6).join('\n      ')}`);
    }
  }
}));

await browser.close();
server.kill();
console.log(failures ? `${failures} failed` : `${scenarios.length} scenarios passed`);
process.exit(failures ? 1 : 0);
