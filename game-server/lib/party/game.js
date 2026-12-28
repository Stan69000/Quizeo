/** What the party games share: rules first, a clock per stage, players who come and go, one message per screen. */

const INTRO_MS = 60_000;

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
    this.pick = (keep) => {
      const question = draw(kind, this.asked, keep);
      this.asked.add(question.id);
      return question;
    };
  }

  // ── To write in each game ─────────────────────────────────────────────────

  /** What a player did this round. */
  blank() { return {}; }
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
    if (this.round >= this.total) { this.room.end(); return; }
    this.round += 1;
    this.entries.clear();
    this.begin();
  }

  advance() {
    if (this.stage === 'intro' || this.stage === 'reveal') this.nextRound();
    else this.next();
  }

  reveal() {
    this.score();
    for (const [player, { gain }] of this.entries) player.score += gain;
    this.revealed += 1;
    this.enter('reveal', this.revealMs());
    this.room.playersChanged();
  }

  // ── Players ───────────────────────────────────────────────────────────────

  join(player) {
    if (!this.members.has(player) && this.members.size < this.rules.max) this.members.add(player);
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
    else this.showHost();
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
      options: [], fact: stage === 'reveal' ? question.fact ?? null : null,
    };
  }

  hostView() {
    const asked = this.stage === 'reveal' ? [] : this.stage === 'intro' ? this.active() : this.asking();
    return {
      ...this.common(),
      waiting: asked.filter((p) => !this.isDone(p)).map((p) => p.name),
      done: asked.filter((p) => this.isDone(p)).map((p) => p.name),
      last: this.round >= this.total,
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
    };
  }

  showHost() { this.room.toHost('party', this.hostView()); }
  showPlayer(player) { this.room.tell(player, 'party', this.playerView(player)); }
  /** The big screen comes back after a reload. */
  resumeHost() { this.showHost(); }

  show() {
    this.showHost();
    for (const p of this.room.players.values()) this.showPlayer(p);
  }
}

module.exports = { PartyGame };
