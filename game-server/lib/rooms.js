/**
 * Multiplayer rooms.
 *
 * lobby → [waiting → countdown → playing → reveal]* → final → lobby…
 *
 * After a game the host can go back to the lobby: same code, same players, scores at zero.
 *
 * A room lasts a whole evening. It also hosts party games, where the phase is
 * `party` and party.js decides what happens. Each finished game gives a few
 * points to everybody for the ranking of the evening.
 *
 * The server owns the clock: answers are timed on arrival, never with the
 * phone's own time, which can be wrong or forged. The clock stops while the
 * host pauses or while somebody who buzzed is answering.
 *
 * The host may hand the controls to a phone, the "remote": it sees the answer,
 * which the shared screen must not show, and may send REMOTE_COMMANDS only.
 */

const crypto = require('crypto');
const { WebSocket } = require('ws');
const { createLimiter } = require('./auth');
const { Bot, BOT_GAMES, BOT_NAMES, DEMO_NAMES, MAX_BOTS } = require('./bots');
const { createJibes } = require('./jibes');
const { GAMES, createParty } = require('./party');
const { cleanTrack, text, KINDS } = require('./reports');

const MAX_PLAYERS = 100;
const MAX_ROOMS = 100;
const MAX_ROUNDS = 100;
/** Demos watched by visitors, at the same time: they must never take the place of real games. */
const MAX_VISITOR_DEMOS = 40;
/** The public page plays the show three times, of less than three minutes each. */
const VISITOR_DEMO_TTL_MS = 10 * 60 * 1000;
/** At the same time, per address. */
const MAX_DEMOS_PER_IP = 10;
/** Visitors who leave do not come back to the same demo. */
const VISITOR_GRACE_MS = 5000;
const DEMO_COMMANDS = ['add_bot', 'start_party', 'party_next', 'party_clock', 'end_game', 'new_game', 'close_room'];
const ROOM_TTL_MS = 12 * 60 * 60 * 1000;
const HOST_GRACE_MS = 60_000;
/** Without a big screen the host's page is on a phone, which goes to sleep: the game does not need it to go on. */
const PHONES_GRACE_MS = 15 * 60 * 1000;
/** Long enough for a dinner between two games. */
const FINAL_TTL_MS = 2 * 60 * 60 * 1000;
const COUNTDOWN_SECONDS = 3;
const PING_MS = 5000;
const MAX_LATENCY_CREDIT_MS = 300;

const BASE_SCORE = 1000;
const SPEED_BONUS = 500;
const MAX_STREAK_MULTIPLIER = 2;
const TEAM_CHOICES = [0, 2, 3, 4];
const REACTIONS = 6;
const REACTION_SPACING_MS = 400;
/** Beyond that, the big screen only counts the answers. */
const MAX_NAMED_ANSWERS = 24;
const LIVES = 3;
/** By place, then 1 point for taking part. The same for every game, whatever its own scores. */
const EVENING_POINTS = [10, 8, 6, 5, 4, 3, 2];
const BUZZ_LOCK_MS = 5000;
const MAX_ADJUSTMENT = 5000;
const REMOTE_COMMANDS = ['pause', 'resume', 'judge', 'skip_round', 'adjust_score', 'reveal_answer', 'next_round'];

const rooms = new Map();
let report = () => {};
let gameOver = () => {};
let draw = () => { throw new Error('No questions'); };
const QUESTION_KINDS = ['title', 'artist', 'both', 'film', 'decade'];
/** Wrong codes, per address and per minute. */
const failedJoins = createLimiter(5);
/** Per address and per minute. A whole family can watch from one address. */
const visitorDemos = createLimiter(10);
const drawForDemo = (kind, asked, keep) => draw(kind, asked, keep, false);

const newToken = () => crypto.randomBytes(16).toString('hex');
const MAX_GUESTS = 12;
const cleanName = (value) => String(value ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 24);
const sameName = (a, b) => a.toLocaleLowerCase('fr') === b.toLocaleLowerCase('fr');

/** What may wait for a phone that no longer reads, before we hang up. The big screen may get many drawings at once. */
const MAX_WAITING = 256 * 1024;
const MAX_WAITING_HOST = 8 * 1024 * 1024;
const PLAYERS_SPACING_MS = 100;
/** Once the room is full, those gone for that long leave their place. */
const GONE_MS = 30_000;

function send(ws, type, payload = {}) {
  if (ws?.readyState !== WebSocket.OPEN) return;
  if (ws.bufferedAmount > (ws.isHost ? MAX_WAITING_HOST : MAX_WAITING)) { ws.terminate(); return; }
  ws.send(JSON.stringify({ type, ...payload }));
}

function parse(data) {
  try {
    const msg = JSON.parse(data);
    return msg && typeof msg === 'object' ? msg : {};
  } catch { return {}; }
}

/** One strange message must not stop the server, and every other game with it. */
function onMessage(ws, handle) {
  ws.on('message', (data) => {
    try { handle(parse(data)); } catch (err) { console.error(`[quizeo] message: ${err.stack}`); }
  });
}

const noOptions = () => ({ teams: 0, finale: false, jokers: false, buzzer: false, lives: false });

/** What a player starts every game with. */
const freshGame = () => ({
  score: 0, streak: 0, bestStreak: 0, history: [], answer: null, elapsed: 0,
  jokers: { fifty: true, double: true }, hidden: [], doubled: false, reported: false,
  lives: null, out: null, lockedUntil: 0, missed: false, exempt: false, spectator: false,
});

const newPlayer = (name, more) => ({
  ...freshGame(), name, token: newToken(), ws: null, latency: 0, pingSentAt: 0, reactedAt: 0,
  goneAt: 0, team: null, profileKey: null, wins: 0, evening: [], bot: false, ...more,
});

class Room {
  constructor(pin, { demo = false, visitor = false, ip = '' } = {}) {
    this.pin = pin;
    /** For the teaser of the home page: robots play alone, and nobody can enter. */
    this.demo = demo;
    /** Opened from the public page, by somebody who is not a host. */
    this.visitor = visitor;
    this.ip = ip;
    this.closed = false;
    /** The host lets nobody else in. */
    this.locked = false;
    /** No big screen: the phones show everything. */
    this.phones = false;
    this.playersTimer = null;
    this.playersAt = 0;
    this.token = newToken();
    this.remoteKey = newToken();
    this.phase = 'lobby';
    this.hostWs = null;
    this.remoteWs = null;
    this.players = new Map();
    this.theme = '';
    this.options = noOptions();
    this.party = null;
    this.guests = [];
    /** Names of the games played, in order. */
    this.evening = [];
    /** Players whose phone was asleep when a game started: they keep their points. */
    this.away = new Map();
    this.round = 0;
    this.totalRounds = 0;
    this.question = null;
    this.startedAt = 0;
    this.frozenAt = 0;
    this.paused = false;
    this.buzz = null;
    this.versus = false;
    this.lastReveal = null;
    this.jibe = createJibes();
    this.timer = null;
    this.hostTimer = null;
    this.ttlTimer = setTimeout(() => this.destroy(), visitor ? VISITOR_DEMO_TTL_MS : ROOM_TTL_MS);
    this.pingTimer = setInterval(() => this.ping(), PING_MS);
  }

  toPlayers(type, payload) {
    for (const p of this.players.values()) send(p.ws, type, payload);
  }

  toHost(type, payload) {
    send(this.hostWs, type, payload);
    this.syncRemote();
  }

  toAll(type, payload) {
    this.toHost(type, payload);
    this.toPlayers(type, payload);
  }

  tell(player, type, payload) { send(player.ws, type, payload); }

  connected() { return [...this.players.values()].filter((p) => p.ws); }

  rankings() {
    return this.ranked()
      .map((p, i) => ({ rank: i + 1, name: p.name, score: p.score, streak: p.streak, team: p.team, wins: p.wins, lives: p.lives, out: p.out, connected: Boolean(p.ws), bot: p.bot }));
  }

  /** With lives, whoever stayed in longest comes first, whatever the points. */
  ranked() {
    return [...this.players.values()].sort((a, b) => this.compare(a, b));
  }

  compare(a, b) {
    const lasted = (p) => (p.lives === 0 ? p.out : MAX_ROUNDS + p.lives);
    return (this.options.lives ? lasted(b) - lasted(a) : 0) || b.score - a.score;
  }

  // ── Evening ───────────────────────────────────────────────────────────────

  /** Same score, same points; nothing scored, one point like the last ones. */
  addToEvening(name, ranked) {
    this.evening.push(name);
    ranked.forEach((p) => {
      if (!p.ws && !p.score) return;
      const first = ranked.findIndex((other) => this.compare(other, p) === 0);
      p.evening[this.evening.length - 1] = p.score > 0 || p.lives ? EVENING_POINTS[first] ?? 1 : 1;
    });
  }

  eveningStandings() {
    const rankings = [...this.players.values(), ...this.away.values()].map((p) => {
      const points = this.evening.map((_, i) => p.evening[i] ?? 0);
      return { name: p.name, points, total: points.reduce((a, b) => a + b, 0) };
    }).sort((a, b) => b.total - a.total);
    return { games: this.evening, rankings: rankings.map((r) => ({ ...r, rank: rankings.findIndex((o) => o.total === r.total) + 1 })) };
  }

  alive() { return [...this.players.values()].filter((p) => p.lives !== 0); }

  /** Only one left, or nobody when playing alone. */
  isDecided() { return this.options.lives && this.alive().length <= (this.versus ? 1 : 0); }

  /** Average rather than sum, so that a smaller team is not at a disadvantage. */
  teams() {
    return Array.from({ length: this.options.teams }, (_, id) => {
      const members = [...this.players.values()].filter((p) => p.team === id);
      const total = members.reduce((sum, p) => sum + p.score, 0);
      return { id, size: members.length, score: members.length ? Math.round(total / members.length) : 0 };
    }).sort((a, b) => b.score - a.score);
  }

  standings() { return { rankings: this.rankings(), teams: this.teams() }; }

  joinSmallestTeam(player) {
    player.team = null;
    if (this.options.teams) player.team = this.teams().sort((a, b) => a.size - b.size || a.id - b.id)[0].id;
  }

  /** The whole list goes to everybody: once is enough for all those who move at the same time. */
  playersChanged() {
    if (this.closed || this.playersTimer) return;
    const tell = () => {
      this.playersTimer = null;
      this.playersAt = Date.now();
      this.toAll('players', { players: this.rankings(), teams: this.teams(), options: this.options, locked: this.locked, phones: this.phones });
    };
    const wait = this.playersAt + PLAYERS_SPACING_MS - Date.now();
    if (wait <= 0) tell(); else this.playersTimer = setTimeout(tell, wait);
  }

  isFinale() { return this.options.finale && this.totalRounds > 1 && this.round === this.totalRounds; }

  /** What one player has left, and has used on the current question. */
  jokerState({ jokers, hidden, doubled }) {
    return { jokers: this.options.jokers ? jokers : null, hidden, doubled };
  }

  ping() {
    for (const p of this.connected()) {
      p.pingSentAt = Date.now();
      send(p.ws, 'ping');
    }
    send(this.hostWs, 'ping');
    send(this.remoteWs, 'ping');
  }

  destroy() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.playersTimer);
    clearTimeout(this.timer);
    this.party?.stop();
    clearTimeout(this.hostTimer);
    clearTimeout(this.ttlTimer);
    clearInterval(this.pingTimer);
    rooms.delete(this.pin);
    this.toAll('room_closed');
    send(this.remoteWs, 'room_closed');
    for (const p of this.players.values()) p.ws?.close();
    this.hostWs?.close();
    this.remoteWs?.close();
  }

  // ── Rounds ────────────────────────────────────────────────────────────────

  waitForRound(round) {
    this.round = round;
    this.phase = 'waiting';
    this.paused = false;
    this.toHost( 'ready_for_round', { round, total: this.totalRounds });
  }

  startCountdown(n = COUNTDOWN_SECONDS) {
    this.phase = 'countdown';
    if (n === 0) { this.startPlaying(); return; }
    this.toAll('countdown', { n, round: this.round, total: this.totalRounds });
    this.timer = setTimeout(() => this.startCountdown(n - 1), 1000);
  }

  roundPayload() {
    const { options, label } = this.question;
    // With buzzers nobody may see the choices: the right one is among them.
    return { options: this.options.buzzer ? [] : options, label, buzzer: this.options.buzzer, ...this.clock(), round: this.round, total: this.totalRounds, finale: this.isFinale() };
  }

  // ── Clock ─────────────────────────────────────────────────────────────────

  elapsed() { return (this.frozenAt || Date.now()) - this.startedAt; }

  clock() {
    const { durationMs } = this.question;
    const remaining = this.phase === 'playing' ? durationMs - this.elapsed() : durationMs;
    return { duration_ms: durationMs, remaining_ms: Math.max(0, remaining), paused: this.paused, buzz: this.buzz && { name: this.buzz.name, team: this.buzz.team } };
  }

  playerState(p) { return { ...this.jokerState(p), lives: p.lives, locked_ms: Math.max(0, p.lockedUntil - this.elapsed()) }; }

  /** Call after changing `paused` or `buzz`. */
  clockChanged() {
    if (this.phase === 'playing') {
      const stop = this.paused || Boolean(this.buzz);
      if (stop && !this.frozenAt) {
        clearTimeout(this.timer);
        this.frozenAt = Date.now();
      } else if (!stop && this.frozenAt) {
        this.startedAt += Date.now() - this.frozenAt;
        this.frozenAt = 0;
        this.timer = setTimeout(() => this.reveal(), Math.max(0, this.question.durationMs - this.elapsed()));
      }
      for (const p of this.players.values()) send(p.ws, 'clock', { ...this.clock(), ...this.playerState(p) });
    }
    this.toHost('clock', this.clock());
  }

  startPlaying() {
    Object.assign(this, { paused: false, buzz: null, frozenAt: 0 });
    for (const p of this.players.values()) Object.assign(p, { lockedUntil: 0, missed: false, exempt: false, spectator: p.lives === 0, answer: null, elapsed: 0, hidden: [], doubled: false, reported: false });
    this.phase = 'playing';
    this.startedAt = Date.now();
    this.toHost('round_started', this.roundPayload());
    for (const p of this.players.values()) send(p.ws, 'round_started', { ...this.roundPayload(), ...this.playerState(p) });
    this.timer = setTimeout(() => this.reveal(), this.question.durationMs);
  }

  score(player) {
    const speed = Math.max(0, 1 - player.elapsed / this.question.durationMs);
    const streak = Math.min(MAX_STREAK_MULTIPLIER, 1 + player.streak * 0.1);
    const stakes = (player.doubled ? 2 : 1) * (this.isFinale() ? 2 : 1);
    return Math.round((BASE_SCORE + SPEED_BONUS * speed) * streak) * stakes;
  }

  loseLife(player) {
    if (!this.options.lives || player.lives === 0) return;
    player.lives -= 1;
    if (player.lives === 0) player.out = this.round;
  }

  reveal() {
    if (this.phase !== 'playing') return;
    clearTimeout(this.timer);
    Object.assign(this, { phase: 'reveal', paused: false, buzz: null, frozenAt: 0 });
    const before = this.ranked().map((p) => p.name);
    const streaks = new Map([...this.players.values()].map((p) => [p, p.streak]));
    const deltas = [...this.players.values()].filter((p) => !p.spectator).map((p) => {
      const correct = p.answer === this.question.correctIndex;
      const delta = correct ? this.score(p) : 0;
      p.score += delta;
      p.streak = correct ? p.streak + 1 : 0;
      p.bestStreak = Math.max(p.bestStreak, p.streak);
      if (p.answer !== null) p.history.push({ kind: this.question.kind, correct, ms: Math.round(p.elapsed) });
      // With buzzers, staying silent costs nothing and a wrong answer already did.
      if (!this.options.buzzer && !correct && !p.exempt) this.loseLife(p);
      return { name: p.name, delta, correct, tried: !this.options.buzzer || correct || p.missed };
    });
    const jibe = this.jibe(this.ranked().map((p) => {
      const own = deltas.find((d) => d.name === p.name);
      const correct = own?.correct ?? false;
      return { name: p.name, score: p.score, correct, tried: own?.tried ?? false, ms: p.elapsed, streak: p.streak, lost: correct ? 0 : streaks.get(p), alive: p.lives !== 0 };
    }), before, this.round);
    this.lastReveal = { jibe, correct_index: this.question.correctIndex, deltas, buzzer: this.options.buzzer, out: [...this.players.values()].filter((p) => p.out === this.round).map((p) => p.name), over: this.isLast(), ...this.standings() };
    this.toAll('answer_revealed', this.lastReveal);
  }

  isLast() { return this.round >= this.totalRounds || this.isDecided(); }

  /** Replaces the song: nothing gained, nothing lost. */
  skip() {
    if (this.phase !== 'playing') return;
    clearTimeout(this.timer);
    for (const p of this.players.values()) {
      if (p.hidden.length) p.jokers.fifty = true;
      if (p.doubled) p.jokers.double = true;
      // A life lost on a wrong buzz stays lost: the answer was heard and judged.
    }
    this.buzz = null;
    this.waitForRound(this.round);
    this.toPlayers('scoreboard', this.standings());
  }

  judge(correct, showAnswer) {
    if (this.phase !== 'playing' || !this.buzz) return;
    const player = this.buzz;
    this.buzz = null;
    if (correct) {
      player.answer = this.question.correctIndex;
      this.reveal();
      return;
    }
    player.missed = true;
    player.lockedUntil = this.elapsed() + BUZZ_LOCK_MS;
    player.streak = 0;
    player.history.push({ kind: this.question.kind, correct: false, ms: Math.round(player.elapsed) });
    this.loseLife(player);
    if (showAnswer || this.isDecided()) this.reveal();
    else {
      this.playersChanged();
      this.clockChanged();
    }
  }

  adjustScore(name, delta) {
    const player = this.players.get(name);
    if (!player || !Number.isInteger(delta) || Math.abs(delta) > MAX_ADJUSTMENT || this.phase === 'lobby' || this.phase === 'final') return;
    player.score = Math.max(0, player.score + delta);
    this.playersChanged();
  }

  revealIfEveryoneAnswered() {
    if (this.phase !== 'playing' || this.options.buzzer) return;
    const active = this.connected().filter((p) => p.lives !== 0);
    const answered = active.filter((p) => p.answer !== null);
    send(this.hostWs, 'answer_count', { answered: answered.length, names: active.length <= MAX_NAMED_ANSWERS ? answered.map((p) => p.name) : [] });
    if (active.length > 0 && answered.length === active.length) this.reveal();
  }

  end() {
    if (this.phase === 'final' || this.phase === 'lobby') return;
    clearTimeout(this.timer);
    this.party?.stop();
    this.phase = 'final';
    const ranked = this.ranked();
    // A game stopped before its first answer does not count.
    if (this.party ? this.party.revealed : this.lastReveal) this.addToEvening(this.party?.rules.name ?? 'Blind test', ranked);
    if (!this.party?.team && ranked.length > 1 && (ranked[0].score > 0 || this.options.lives)) {
      // A tie has several winners, and so has a team in Synchro.
      for (const p of ranked) if (this.compare(p, ranked[0]) === 0) p.wins += 1;
    }
    this.toAll('evening', this.eveningStandings());
    this.toAll('game_ended', this.finalStandings());
    const results = ranked
      .map((p, i) => ({ key: p.profileKey, name: p.name, score: p.score, rank: i + 1, bestStreak: p.bestStreak, rounds: p.history }))
      .filter((r) => r.key && r.rounds.length > 0);
    if (results.length) gameOver({ theme: this.theme, players: ranked.length, results });
    this.timer = setTimeout(() => this.destroy(), FINAL_TTL_MS);
  }

  finalStandings() { return { ...this.standings(), theme: this.theme, together: this.party?.team?.() }; }

  newGame() {
    if (this.phase !== 'final') return;
    clearTimeout(this.timer);
    if (!this.visitor) {
      clearTimeout(this.ttlTimer);
      this.ttlTimer = setTimeout(() => this.destroy(), ROOM_TTL_MS);
    }
    Object.assign(this, { phase: 'lobby', round: 0, totalRounds: 0, question: null, lastReveal: null, party: null, buzz: null, paused: false, versus: false, jibe: createJibes() });
    for (const p of this.players.values()) Object.assign(p, freshGame());
    this.toAll('lobby');
    this.playersChanged();
  }

  /** Phones that are gone would be waited for: they come back with their points. */
  dropAbsent(since = 0) {
    for (const [name, p] of this.players) {
      if (p.ws || p.bot || Date.now() - p.goneAt < since) continue;
      this.players.delete(name);
      if (p.evening.some(Boolean)) this.away.set(name, p);
    }
  }

  startParty(kind, rounds, settings) {
    if (this.phase === 'final') this.newGame();
    if (this.phase !== 'lobby' || !Object.hasOwn(GAMES, kind)) return;
    const { min, max, rounds: choices, name, phones } = GAMES[kind];
    if (this.phones && !phones) return;
    const count = this.connected().length;
    if (count < min || count > max || !choices.includes(rounds)) return;
    const bots = this.connected().filter((p) => p.bot).length;
    if (bots && ((bots === count && !this.demo) || !(BOT_GAMES.includes(kind) || (this.demo && kind === 'sport')))) return;
    this.dropAbsent();
    this.options = noOptions();
    for (const p of this.players.values()) p.team = null;
    this.playersChanged();
    this.theme = name;
    this.phase = 'party';
    this.party = createParty(this, kind, rounds, this.demo ? drawForDemo : draw, settings);
    this.party.start();
  }

  /** A made-up player, for a group too small. Removed like the others. */
  addBot() {
    const name = (this.demo ? DEMO_NAMES : BOT_NAMES).find((n) => ![...this.players.keys(), ...this.away.keys()].some((taken) => sameName(taken, n)));
    if (this.phase !== 'lobby' || !name || this.players.size >= MAX_PLAYERS || [...this.players.values()].filter((p) => p.bot).length >= MAX_BOTS) return;
    const player = newPlayer(name, { bot: true });
    this.joinSmallestTeam(player);
    this.players.set(name, player);
    if (this.players.size > 1) this.versus = true;
    this.attachPlayer(new Bot(this, (msg) => { if (this.players.get(name) === player) this.onPlayerMessage(player, msg); }), player);
  }

  // ── Host ──────────────────────────────────────────────────────────────────

  attachHost(ws, rejoined) {
    const previous = this.hostWs;
    this.hostWs = ws;
    ws.isHost = true;
    previous?.close();
    clearTimeout(this.hostTimer);
    if (rejoined) {
      send(ws, 'host_rejoined', {
        phase: this.phase,
        round: this.round,
        total: this.totalRounds,
        players: this.rankings(),
        teams: this.teams(),
        options: this.options,
        locked: this.locked,
        phones: this.phones,
        question: this.question && this.phase !== 'waiting' ? this.roundPayload() : null,
        reveal: this.phase === 'reveal' ? this.lastReveal : null,
        remote_key: this.remoteKey,
        remote: Boolean(this.remoteWs),
      });
      send(ws, 'evening', this.eveningStandings());
      if (this.phase === 'reveal') send(ws, 'clock', this.clock());
      if (this.party && this.phase === 'party') this.party.resumeHost();
      // Without a big screen, nobody was told that the host had left.
      if (!this.phones) this.connected().forEach((p) => this.resume(p));
    } else {
      send(ws, 'room_created', { pin: this.pin, token: this.token, remote_key: this.remoteKey });
    }

    onMessage(ws, (msg) => { if (this.hostWs === ws) this.onHostMessage(msg); });
    ws.on('close', () => {
      if (this.hostWs !== ws || !rooms.has(this.pin)) return;
      this.hostWs = null;
      if (!this.phones) this.toPlayers('host_disconnected');
      this.hostTimer = setTimeout(() => this.destroy(), this.visitor ? VISITOR_GRACE_MS : this.phones ? PHONES_GRACE_MS : HOST_GRACE_MS);
    });
  }

  onHostMessage(msg) {
    if (this.closed) return;
    if (this.demo && !DEMO_COMMANDS.includes(msg.type)) return;
    switch (msg.type) {
      case 'configure': {
        if (this.phase !== 'lobby' || !TEAM_CHOICES.includes(msg.teams)) return;
        const before = this.options.teams;
        // The last one standing wins: that leaves no room for teams, nor choices to hide with buzzers.
        this.options = { teams: msg.lives ? 0 : msg.teams, finale: Boolean(msg.finale), jokers: Boolean(msg.jokers) && !msg.buzzer, buzzer: Boolean(msg.buzzer), lives: Boolean(msg.lives) };
        if (before !== this.options.teams) {
          for (const p of this.players.values()) p.team = null;
          for (const p of this.players.values()) this.joinSmallestTeam(p);
        }
        this.playersChanged();
        break;
      }
      case 'start_game': {
        if (this.phase !== 'lobby' || this.phones) return;
        this.dropAbsent();
        if (this.players.size === 0) { this.playersChanged(); return; }
        const total = Number(msg.total_rounds);
        if (!Number.isInteger(total) || total < 1 || total > MAX_ROUNDS) return;
        this.totalRounds = total;
        this.versus = this.players.size > 1;
        for (const p of this.players.values()) p.lives = this.options.lives ? LIVES : null;
        this.theme = text(msg.theme, 60) || 'Autre playlist';
        this.waitForRound(1);
        break;
      }
      case 'start_round': {
        if (this.phase !== 'waiting') return;
        const { options, correct_index: correctIndex, duration_ms: durationMs, label } = msg;
        const valid = Array.isArray(options) && options.length >= 2 && options.length <= 4
          && options.every((o) => typeof o === 'string' && o.length > 0 && o.length <= 400)
          && Number.isInteger(correctIndex) && correctIndex >= 0 && correctIndex < options.length
          && Number.isFinite(durationMs) && durationMs >= 1000 && durationMs <= 30_000;
        if (!valid) { send(this.hostWs, 'error', { code: 'INVALID_ROUND_DATA' }); return; }
        this.question = { options, correctIndex, durationMs, label: String(label || '').slice(0, 80), track: cleanTrack(msg.track), kind: QUESTION_KINDS.includes(msg.kind) ? msg.kind : 'title' };
        this.startCountdown();
        break;
      }
      case 'reveal_answer': this.reveal(); break;
      case 'next_round':
        if (this.phase !== 'reveal') return;
        if (this.isLast()) this.end();
        else this.waitForRound(this.round + 1);
        break;
      case 'guests':
        if (Array.isArray(msg.names)) this.guests = msg.names.slice(0, MAX_GUESTS).map(cleanName).filter(Boolean);
        break;
      case 'lock':
        this.locked = msg.on === true;
        this.playersChanged();
        break;
      case 'phones':
        // The phones would lose, or miss, half of a game already started.
        if (this.phase !== 'lobby' && this.phase !== 'final') return;
        this.phones = msg.on === true;
        this.playersChanged();
        break;
      case 'add_bot': this.addBot(); break;
      case 'start_party': this.startParty(msg.game, msg.rounds, msg.settings); break;
      case 'party_next': if (this.phase === 'party') this.party.advance(); break;
      case 'party_clock': if (this.phase === 'party') this.party.hostClock?.(msg); break;
      case 'pause':
      case 'resume':
        if (this.phase === 'party') { this.party.pause(msg.type === 'pause'); return; }
        if (this.phase !== 'playing' && this.phase !== 'reveal') return;
        this.paused = msg.type === 'pause';
        this.clockChanged();
        break;
      case 'judge': this.judge(msg.correct === true, msg.show_answer === true); break;
      case 'skip_round': this.skip(); break;
      case 'adjust_score': this.adjustScore(msg.name, msg.delta); break;
      case 'end_game': this.end(); break;
      case 'new_game': this.newGame(); break;
      case 'close_room': this.destroy(); break;
      case 'kick_player': {
        const player = this.players.get(msg.name);
        if (!player) return;
        this.players.delete(player.name);
        send(player.ws, 'kicked');
        player.ws?.close();
        this.playersChanged();
        if (this.buzz === player) {
          this.buzz = null;
          this.clockChanged();
        }
        if (this.phase === 'party') this.party.leave(player);
        this.revealIfEveryoneAnswered();
        break;
      }
    }
  }

  // ── Remote ────────────────────────────────────────────────────────────────

  attachRemote(ws) {
    const previous = this.remoteWs;
    this.remoteWs = ws;
    send(previous, 'replaced');
    previous?.close();
    this.toHost('remote', { connected: true });
    onMessage(ws, (msg) => {
      if (this.remoteWs === ws && REMOTE_COMMANDS.includes(msg.type)) this.onHostMessage(msg);
    });
    ws.on('close', () => {
      if (this.remoteWs !== ws) return;
      this.remoteWs = null;
      send(this.hostWs, 'remote', { connected: false });
    });
  }

  syncRemote() {
    if (!this.remoteWs) return;
    const asked = this.phase === 'countdown' || this.phase === 'playing' || this.phase === 'reveal';
    send(this.remoteWs, 'remote_state', {
      phase: this.phase, round: this.round, total: this.totalRounds, paused: this.paused, buzz: this.buzz?.name ?? null,
      label: asked ? this.question.label : '', answer: asked ? this.question.options[this.question.correctIndex] : '',
      track: asked ? this.question.track : null, buzzer: this.options.buzzer, over: this.phase === 'reveal' && this.isLast(), players: this.rankings(),
    });
  }

  // ── Players ───────────────────────────────────────────────────────────────

  attachPlayer(ws, player) {
    const previous = player.ws;
    player.ws = ws;
    previous?.close();
    send(ws, 'joined', { name: player.name, token: player.token, score: player.score, streak: player.streak });
    this.playersChanged();
    this.resume(player);

    onMessage(ws, (msg) => { if (player.ws === ws) this.onPlayerMessage(player, msg); });
    ws.on('close', () => {
      if (player.ws !== ws) return;
      player.ws = null;
      player.goneAt = Date.now();
      if (!rooms.has(this.pin) || !this.players.has(player.name)) return;
      this.playersChanged();
      if (this.phase === 'party') this.party.moveOnWhenDone();
      this.revealIfEveryoneAnswered();
    });
  }

  /** Puts a late or returning phone on the screen everybody else is seeing. */
  resume(player) {
    const { ws } = player;
    if (this.evening.length) send(ws, 'evening', this.eveningStandings());
    if (this.phase === 'lobby') send(ws, 'lobby');
    else if (this.phase === 'playing') send(ws, 'round_started', { ...this.roundPayload(), answered: player.answer, ...this.playerState(player) });
    else if (this.phase === 'final') send(ws, 'game_ended', this.finalStandings());
    else if (this.phase === 'party') this.party.showPlayer(player);
    else if (this.phase !== 'countdown') send(ws, 'scoreboard', this.standings());
  }

  onPlayerMessage(player, msg) {
    if (this.closed) return;
    if (msg.type === 'pong' && player.pingSentAt) {
      player.latency = Date.now() - player.pingSentAt;
      player.pingSentAt = 0;
    }
    if (msg.type === 'submit_answer') {
      if (this.phase !== 'playing' || this.options.buzzer || this.frozenAt || player.lives === 0 || player.answer !== null) return;
      const choice = msg.choice_index;
      if (!Number.isInteger(choice) || choice < 0 || choice >= this.question.options.length || player.hidden.includes(choice)) return;
      player.answer = choice;
      this.timeAnswer(player);
      this.revealIfEveryoneAnswered();
    }
    if (msg.type === 'buzz') {
      if (this.phase !== 'playing' || !this.options.buzzer || this.frozenAt || player.lives === 0 || player.lockedUntil > this.elapsed()) return;
      this.timeAnswer(player);
      this.buzz = player;
      this.clockChanged();
    }
    if (msg.type === 'keep_progress' && this.phase !== 'final' && (msg.key === null || (typeof msg.key === 'string' && msg.key.length === 32))) {
      player.profileKey = msg.key;
    }
    if (this.phase === 'party') this.party.onMessage(player, msg);
    if (msg.type === 'use_joker') this.useJoker(player, msg.kind);
    if (msg.type === 'choose_team' && this.phase === 'lobby' && Number.isInteger(msg.team) && msg.team >= 0 && msg.team < this.options.teams) {
      player.team = msg.team;
      this.playersChanged();
    }
    if (msg.type === 'react' && Number.isInteger(msg.emoji) && msg.emoji >= 0 && msg.emoji < REACTIONS) {
      if (Date.now() - player.reactedAt < REACTION_SPACING_MS) return;
      player.reactedAt = Date.now();
      send(this.hostWs, 'reaction', { emoji: msg.emoji, name: player.name });
      if (this.phones) this.toPlayers('reaction', { emoji: msg.emoji, name: player.name });
    }
    if (msg.type === 'report' && this.phase === 'reveal' && !player.reported && this.question.track && KINDS.includes(msg.kind)) {
      player.reported = true;
      report(this.question.track, msg.kind);
    }
  }

  timeAnswer(player) {
    player.elapsed = Math.max(0, this.elapsed() - Math.min(player.latency, MAX_LATENCY_CREDIT_MS));
  }

  useJoker(player, kind) {
    if (!this.options.jokers || player.lives === 0 || this.phase !== 'playing' || player.answer !== null) return;
    if (kind === 'fifty' && player.jokers.fifty) {
      const wrong = this.question.options.map((_, i) => i).filter((i) => i !== this.question.correctIndex);
      if (wrong.length < 2) return;
      wrong.splice(crypto.randomInt(wrong.length), 1);
      player.hidden = wrong;
      player.jokers.fifty = false;
    } else if (kind === 'double' && player.jokers.double) {
      player.doubled = true;
      player.jokers.double = false;
    } else return;
    send(player.ws, 'jokers', this.jokerState(player));
  }
}

function reject(ws, code) {
  send(ws, 'error', { code });
  ws.close();
}

function connectHost(ws, params) {
  if (params.has('pin')) {
    const room = rooms.get(params.get('pin'));
    if (!room || room.token !== params.get('token')) return reject(ws, 'ROOM_NOT_FOUND');
    return room.attachHost(ws, true);
  }
  openRoom(ws, { demo: params.has('demo') });
}

function openRoom(ws, kind) {
  if (rooms.size >= MAX_ROOMS) return reject(ws, 'SERVER_FULL');
  let pin;
  do pin = String(crypto.randomInt(100_000, 1_000_000)); while (rooms.has(pin));
  const room = new Room(pin, kind);
  rooms.set(pin, room);
  room.attachHost(ws, false);
}

/** The demo of the public page: no session needed, so it can only open or find again a demo. */
function connectVisitor(ws, params, ip) {
  if (params.has('pin')) {
    const room = rooms.get(params.get('pin'));
    if (!room?.visitor || room.token !== params.get('token')) return reject(ws, 'ROOM_NOT_FOUND');
    return room.attachHost(ws, true);
  }
  if (visitorDemos.blocked(ip)) return reject(ws, 'RATE_LIMITED');
  const demos = [...rooms.values()].filter((r) => r.visitor);
  if (demos.length >= MAX_VISITOR_DEMOS || demos.filter((r) => r.ip === ip).length >= MAX_DEMOS_PER_IP) return reject(ws, 'SERVER_FULL');
  visitorDemos.hit(ip);
  openRoom(ws, { demo: true, visitor: true, ip });
}

function connectRemote(ws, params, ip) {
  const room = rooms.get(params.get('pin'));
  const known = room?.remoteKey === params.get('key');
  if (!known && failedJoins.blocked(ip)) return reject(ws, 'RATE_LIMITED');
  if (!known) { failedJoins.hit(ip, `${params.get('pin')} ${params.get('key')}`); return reject(ws, 'ROOM_NOT_FOUND'); }
  room.attachRemote(ws);
}

function connectPlayer(ws, params, ip) {
  const room = rooms.get(params.get('pin'));
  const name = cleanName(params.get('name'));
  const token = params.get('token');
  const existing = [...(room?.players.values() ?? [])].find((p) => sameName(p.name, name));
  const past = [...(room?.away.values() ?? [])].find((p) => sameName(p.name, name));
  // Their token proves they were in: neither the mistakes of a neighbour nor a closed door keep them out.
  const known = token && [existing, past].some((p) => p?.token === token);
  // Only failures count: a whole party usually shares one public IP.
  if (!known && failedJoins.blocked(ip)) return reject(ws, 'RATE_LIMITED');
  if (!room || room.demo) { failedJoins.hit(ip, params.get('pin')); return reject(ws, 'ROOM_NOT_FOUND'); }

  if (!name) return reject(ws, 'INVALID_NAME');

  if (existing) {
    if (existing.token !== token) return reject(ws, 'NAME_TAKEN');
    return room.attachPlayer(ws, existing);
  }
  if (params.has('token') && past?.token !== token) return reject(ws, 'REMOVED');
  if (room.locked && !known) return reject(ws, 'ROOM_LOCKED');
  if (room.phase === 'final') return reject(ws, 'GAME_OVER');
  if (room.players.size >= MAX_PLAYERS && room.phase === 'lobby') room.dropAbsent(GONE_MS);
  if (room.players.size >= MAX_PLAYERS) return reject(ws, 'ROOM_FULL');

  // No head start for latecomers, and no life lost on a question already under way.
  const started = room.options.lives && room.phase !== 'lobby';
  const lives = started ? Math.min(LIVES, ...room.alive().map((p) => p.lives)) : null;
  const player = newPlayer(name, { wins: past?.wins ?? 0, evening: past?.evening ?? [], lives, exempt: room.phase === 'playing' });
  room.joinSmallestTeam(player);
  if (past) room.away.delete(past.name);
  room.players.set(name, player);
  room.party?.join(player);
  if (room.players.size > 1) room.versus = true;
  room.attachPlayer(ws, player);
}

/** First names to offer to a phone that has the code, or null when the code is wrong. */
function guestNames(pin, ip) {
  if (failedJoins.blocked(ip)) return null;
  const room = rooms.get(pin);
  if (!room || room.demo) { failedJoins.hit(ip, pin); return null; }
  return room.guests.filter((name) => ![...room.players.values()].some((p) => sameName(p.name, name)));
}

module.exports = { guestNames, connectHost, connectPlayer, connectRemote, connectVisitor, reject, MAX_PLAYERS, roomCount: () => rooms.size, onReport: (handler) => { report = handler; }, onGameOver: (handler) => { gameOver = handler; }, onDraw: (handler) => { draw = handler; } };
