/** La patate chaude: say something that fits the theme, then pass. Whoever holds the potato when it bursts wins nothing. */

const crypto = require('crypto');
const { PartyGame } = require('./game');

const CARD_MS = 7000;
const MIN_MS = 20_000;
const MAX_MS = 45_000;
const REVEAL_MS = 8000;
/** Faster than this, nobody has said anything. */
const HOLD_MS = 700;
const SAFE = 300;
const PASSED = 50;
const MAX_PASSES = 4;

class Bomb extends PartyGame {
  blank() { return { passes: 0 }; }

  begin() {
    this.question = this.pick();
    this.previous = null;
    // Whoever burst last time starts.
    this.holder = this.holder?.ws && this.members.has(this.holder) ? this.holder : this.someone();
    this.turn = 0;
    this.heldAt = 0;
    this.enter('card', CARD_MS);
  }

  /** Anybody but the holder and, if possible, whoever has just passed it. */
  someone() {
    const others = this.active().filter((p) => p !== this.holder);
    const fresh = others.filter((p) => p !== this.previous);
    const pool = fresh.length ? fresh : others;
    return pool.length ? pool[crypto.randomInt(pool.length)] : this.holder ?? [...this.members][0];
  }

  next() {
    if (this.stage === 'card') {
      this.heldAt = Date.now();
      this.enter('hot', crypto.randomInt(MIN_MS, MAX_MS));
    } else this.reveal();
  }

  give() {
    const next = this.someone();
    this.previous = this.holder;
    this.holder = next;
    this.turn += 1;
    this.heldAt = Date.now();
    this.show();
  }

  score() { for (const p of this.active()) if (p !== this.holder) this.entry(p).gain = SAFE + PASSED * Math.min(MAX_PASSES, this.entry(p).passes); }
  revealMs() { return REVEAL_MS; }
  asking() { return []; }

  leave(player) {
    super.leave(player);
    if (player === this.holder && ['card', 'hot'].includes(this.stage) && this.members.size) this.give();
  }

  /** A phone that goes away gives the potato back. */
  moveOnWhenDone() {
    if (this.stage === 'hot' && !this.paused && !this.holder.ws && this.active().length) this.give();
    else super.moveOnWhenDone();
  }

  receive(player, msg) {
    if (this.stage !== 'hot' || msg.type !== 'party_pass' || player !== this.holder || msg.turn !== this.turn || Date.now() - this.heldAt < HOLD_MS) return false;
    this.entry(player).passes += 1;
    this.give();
    return false;
  }

  /** Nobody may know when it bursts, not even by reading the messages. */
  common() { return { ...super.common(), ...(this.stage === 'hot' ? { duration_ms: 1, remaining_ms: 1, hidden: true } : {}) }; }
  shared() { return { holder: this.holder.name, turn: this.turn }; }
  forHost() { return { bomb: this.shared() }; }
  forPlayer(player, { passes }) { return { ...this.shared(), holding: player === this.holder, passes }; }
}

module.exports = { Bomb };
