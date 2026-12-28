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

const { QUESTIONS } = questions;
const PORT = Number(process.env.PORT) || 3987;
const BASE = `http://127.0.0.1:${PORT}`;
const CODE = 'e2e-host-code';
const filter = new RegExp(process.argv[2] ?? '');

const dataDir = () => mkdtempSync(join(tmpdir(), 'quizeo-e2e-'));
const server = spawn(process.execPath, ['game-server/server.js'], {
  env: { ...process.env, PORT: String(PORT), HOST_CODE: CODE, TRUST_PROXY: '', PUBLIC_URL: '', DATA_DIR: dataDir() },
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
  await page.getByText('On joue à quoi ce soir ?').waitFor();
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
  await page.getByText('On joue à quoi ce soir ?').waitFor();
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
  await page.getByText('On joue à quoi ce soir ?').waitFor();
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
  const el = document.querySelector('.pg-stage, .pg-world-board') ?? document.querySelector('.qz-home') ?? document.querySelector('.screen.active');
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
  await host.getByText('Classement de la soirée').click();
  await host.getByText('Ana mène la soirée').waitFor();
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
  await host.getByText('Classement de la soirée').click();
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
  await host.getByText('Classement de la soirée').click();
  await host.locator('.pg-board thead', { hasText: 'Blind test' }).waitFor();
  await sleep(500);
  for (const [name, width, height] of [['desktop', 1440, 900], ['tv', 1920, 1080], ['small', 1024, 740], ['phone', 375, 812]]) {
    await host.setViewportSize({ width, height });
    await fits(host, `evening ${name}`);
    await shot(host, `evening-${name}`);
  }
  await host.setViewportSize({ width: 1440, height: 900 });
  await host.getByText('Finir la soirée').click();
  await host.getByText(/gagne(nt)? la soirée !/).waitFor();
  await shot(host, 'evening-end');
  await host.getByRole('button', { name: 'Nouvelle soirée' }).click();
  await host.waitForFunction((old) => { const p = document.querySelector('.pg-pin')?.textContent; return p && p !== old; }, pin);
  await phones[0].getByText('Partie terminée').waitFor();
  for (const p of phones) host.problems.push(...p.problems);
  return host;
});

scenario('evening: surprise, games follow one another', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé']);
  await host.getByText('Soirée surprise').click();
  const played = [];
  for (let i = 0; i < 3; i++) {
    const kind = await (await host.waitForFunction(() => (/pg-(bluff|who|draw|number|photo|together|chain|world(?!-)|band(?!-))/.exec(document.querySelector('.pg-screen')?.className)?.[1] ?? (document.querySelector('.net-game') ? 'blind' : null)), null, { timeout: 45_000 })).jsonValue();
    played.push(kind);
    if (kind === 'blind') {
      await host.getByText('Révéler la réponse').waitFor({ timeout: 30_000 });
      const track = await heard(host);
      await Promise.all(phones.map((p) => answer(p, track.title, true)));
      await host.locator('.net-leaderboard').waitFor();
      await host.getByText('Arrêter là').click();
    } else {
      await host.getByRole('button', { name: 'Commencer' }).click();
      const asked = phones[0].locator('#party .party-question');
      await asked.waitFor();
      // Without anybody answering, the host can always move on.
      const skip = host.locator('.pg-controls .pg-btn');
      while (!/suivant|Terminer/.test(await skip.innerText())) { await skip.click(); await sleep(400); }
      await host.getByText('Arrêter là').click();
    }
    await host.getByText('Classement de la soirée').click();
    if (i < 2) await host.getByText('Enchaîner').click();
  }
  assert.equal(new Set(played).size, 3, played.join());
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

scenario('evening: Le grand écran vivant', async () => {
  const { host, phones } = await party(['Ana', 'Bob', 'Zoé']);
  await openGame(host, phones, 'world', 3);
  for (const place of ['sea', 'forest', 'space']) {
    await host.locator('.pg-world-board').waitFor();
    await phones[0].getByRole('button', { name: 'Lui donner vie' }).waitFor();
    for (const p of phones) {
      await scribble(p);
      if (place === 'sea' && p === phones[0]) { await fits(p, 'world pad'); await shot(p, 'phone-world'); }
      await p.getByRole('button', { name: 'Lui donner vie' }).tap();
      await p.getByText('Faire bouger ma créature').waitFor();
    }
    await host.getByText('3 créatures à l’écran').waitFor();
    if (place === 'sea') {
      await shot(host, 'world-arrival');
      await host.reload();
      await host.getByText('3 créatures à l’écran').waitFor();
      await shot(phones[0], 'phone-world-sent');
    }
    await sleep(2200);
    const look = () => host.locator('.pg-world-board canvas').evaluate((c) => c.toDataURL().length);
    const before = await look();
    await phones[0].getByText('Faire bouger ma créature').tap();
    await sleep(300);
    assert.notEqual(await look(), before, 'it moves');
    await everySize(host, `world-${place}`);
    await host.getByRole('button', { name: 'C’est fini' }).click();
    await host.getByText('Bravo les artistes').waitFor();
    await host.getByRole('button', { name: place === 'space' ? 'Terminer' : 'Décor suivant' }).click();
  }
  await host.getByText('Merci les artistes').waitFor();
  for (const p of phones) host.problems.push(...p.problems);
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
  await host.locator('.pg-tile.pg-who').click();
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
