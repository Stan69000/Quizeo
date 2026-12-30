/** What the party games share: rules first, a clock per stage, players who come and go, one message per screen. */

const INTRO_MS = 60_000;
/** Without a big screen, results are read on a small one, by scrolling. */
const SMALL_SCREEN = 1.5;
/** Before looking again whether enough phones are back. */
const RETRY_MS = 10_000;

class PartyGame {
  /**
   * @param room needs `toHost`, `players`, `connected()`, `end()`, `playersChanged()` and `tell(player, type, payload)`
   * @param rules this game's line in GAMES
   * @param draw returns the next question of a deck, given those already asked and an optional filter
   */
  constructor(room, kind, rules, total, draw) {
    Object.assign(this, { room, kind, rules, total, turns: total, round: 0, stage: null, question: null, revealed: 0 });
    this.ready = new Set();
    this.asked = new Set();
    this.members = new Set(room.connected());
    this.entries = new Map();
    this.timer = null;
    this.paused = false;
    /** So few that the game changes its rules. */
    this.duo = this.members.size <= (rules.duo ?? 0);
    this.pick = (keep) => {
      const question = draw(kind, this.asked, keep);
      this.asked.add(question.id);
      return question;
    };
  }

  // ── To write in each game ─────────────────────────────────────────────────

  /** What a player did this round. */
  blank() { return {}; }
  /** Players without whom a round makes no sense. */
  needs() { return 1; }
  /** Chooses the question and enters the first stage of the round. */
  begin() {}
  /** Time is up, everybody is done, or the host does not want to wait. */
  next() { this.reveal(); }
  /** Fills in each entry's `gain`. */
  score() {}
  hasPlayed() { return true; }
  revealMs() { return 12_000; }
  /** Returns true when the message changed something. */
  receive() { return false; }
  /** Must not give the answer away before the reveal. */
  forHost() { return {}; }
  forPlayer() { return {}; }

  entry(player) {
    if (!this.entries.has(player)) this.entries.set(player, { gain: 0, ...this.blank() });
    return this.entries.get(player);
  }

  active() { return [...this.members].filter((p) => p.ws); }

  // ── Clock ─────────────────────────────────────────────────────────────────

  remaining() { return this.paused ? this.left : Math.max(0, this.endsAt - Date.now()); }

  enter(stage, durationMs) {
    clearTimeout(this.timer);
    Object.assign(this, { stage, durationMs, paused: false, endsAt: Date.now() + durationMs });
    this.timer = setTimeout(() => this.advance(), durationMs);
    this.show();
  }

  pause(on) {
    if (on === this.paused) return;
    if (on) {
      this.left = this.remaining();
      clearTimeout(this.timer);
    } else {
      this.endsAt = Date.now() + this.left;
      this.timer = setTimeout(() => this.advance(), this.left);
    }
    this.paused = on;
    this.show();
  }

  stop() { clearTimeout(this.timer); }

  // ── Stages ────────────────────────────────────────────────────────────────

  start() { this.enter('intro', INTRO_MS); }

  nextRound() {
    if (this.round >= this.total || this.members.size < this.needs()) { this.room.end(); return; }
    this.short = this.active().length < this.needs();
    if (this.short) { this.enter(this.stage, RETRY_MS); return; }
    this.round += 1;
    this.entries.clear();
    this.begin();
  }

  advance() {
    if (this.stage === 'intro' || this.stage === 'reveal') this.nextRound();
    else this.next();
  }

  /** One score for all, and no podium: ranking two players who always win together makes no sense. `best`: the most a round should give. */
  shareScore(best) {
    this.pot = { score: 0, best: 0 };
    this.potBest = best;
    this.team = () => this.pot;
  }

  fillPot() {
    const gain = Math.max(0, ...[...this.entries.values()].map((e) => e.gain));
    this.pot = { score: this.pot.score + gain, best: this.pot.best + Math.max(this.potBest, gain) };
    for (const p of this.members) this.entry(p).gain = gain;
  }

  reveal() {
    this.score();
    if (this.pot) this.fillPot();
    for (const [player, { gain }] of this.entries) player.score += gain;
    this.revealed += 1;
    this.enter('reveal', this.revealMs() * (this.room.phones ? SMALL_SCREEN : 1));
    this.room.playersChanged();
  }

  // ── Players ───────────────────────────────────────────────────────────────

  join(player) {
    if (!this.members.has(player) && this.members.size < this.rules.max) this.members.add(player);
    if (this.pot) player.score = this.pot.score;
  }

  leave(player) {
    this.members.delete(player);
    this.ready.delete(player);
    this.entries.delete(player);
    this.moveOnWhenDone();
  }

  isDone(player) { return this.stage === 'intro' ? this.ready.has(player) : this.hasPlayed(player); }

  /** Those the stage is waiting for or has heard. */
  asking() { return this.active(); }

  moveOnWhenDone() {
    if (this.stage === 'reveal') return;
    const asked = this.stage === 'intro' ? this.active() : this.asking();
    if (!this.paused && asked.length > 0 && asked.every((p) => this.isDone(p))) this.advance();
    else this.showProgress();
  }

  onMessage(player, msg) {
    if (!this.members.has(player) || this.paused || this.stage === 'reveal') return;
    if (this.stage === 'intro') {
      if (msg.type !== 'party_ready' || this.ready.has(player)) return;
      this.ready.add(player);
    } else if (!this.receive(player, msg)) return;
    this.showPlayer(player);
    this.moveOnWhenDone();
  }

  // ── What each screen gets ─────────────────────────────────────────────────

  common() {
    const { kind, rules, stage, round, total, durationMs, paused, question } = this;
    return {
      game: kind, name: rules.name, stage, round, total, rounds: this.turns, question: question?.text ?? '', duration_ms: durationMs, remaining_ms: this.remaining(), paused,
      duo: this.duo, ...(this.pot ? { together: this.pot } : {}), options: [], fact: stage === 'reveal' ? question.fact ?? null : null,
    };
  }

  hostView() {
    const asked = this.stage === 'reveal' ? [] : this.stage === 'intro' ? this.active() : this.asking();
    return {
      ...this.common(),
      waiting: asked.filter((p) => !this.isDone(p)).map((p) => p.name),
      done: asked.filter((p) => this.isDone(p)).map((p) => p.name),
      last: this.round >= this.total,
      short: Boolean(this.short),
      ...(this.round ? this.forHost() : {}),
    };
  }

  playerView(player) {
    const playing = this.members.has(player);
    const entry = playing ? this.entry(player) : { gain: 0, ...this.blank() };
    return {
      ...this.common(),
      playing,
      gain: entry.gain,
      score: player.score,
      ready: this.ready.has(player),
      ...(this.round ? this.forPlayer(player, entry) : {}),
      // Without a big screen, each phone shows what everybody may see too.
      ...(this.room.phones ? { board: this.hostView() } : {}),
    };
  }

  showHost() { this.room.toHost('party', this.hostView()); }
  /** Who the stage is still waiting for: nothing else has changed, so phones keep the rest of their page. */
  showProgress() {
    this.showHost();
    if (this.room.phones) for (const p of this.room.players.values()) this.room.tell(p, 'party_board', { board: this.hostView() });
  }
  showPlayer(player) { this.room.tell(player, 'party', this.playerView(player)); }
  /** The big screen comes back after a reload. */
  resumeHost() { this.showHost(); }

  show() {
    this.showHost();
    for (const p of this.room.players.values()) this.showPlayer(p);
  }
}

module.exports = { PartyGame };
