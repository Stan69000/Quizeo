/**
 * Le grand huit: marks → (ride → … → marks) → reveal. A spark jumps from phone to phone, faster and faster:
 * touch it in time or lose a life. The last one riding wins. Each ride is one stage, whose clock is the time left to touch.
 */

const crypto = require('node:crypto');
const { PartyGame } = require('./game');

const MARKS_MS = 4500;
/** After a miss: time to see who it was. */
const AGAIN_MS = 2600;
const REVEAL_MS = 9000;
const START_MS = 2600;
const FASTER = 0.92;
const FASTEST_MS = 480;
/** From this turn on, it gets faster than anybody can follow: a round has to end. */
const ENDLESS = 60;
/** After a miss, a bit slower. */
const RELIEF = 1.35;
/** What the phone does not show: the time messages take. */
const GRACE_MS = 180;
/** How early a timer may ring. */
const EARLY_MS = 20;
/** Two lives in a small group, otherwise one: a round must not last. */
const SMALL = 5;

class Spark extends PartyGame {
  blank() { return { lives: 0, out: 0, passes: 0 }; }
  needs() { return 2; }

  begin() {
    this.question = { text: 'Attention au départ…' };
    const riders = this.active();
    for (const p of riders) this.entry(p).lives = riders.length <= SMALL ? 2 : 1;
    Object.assign(this, { limit: START_MS, holder: null, previous: null, missed: null, turn: 0, gone: 0 });
    this.enter('marks', MARKS_MS);
  }

  riders() { return this.active().filter((p) => this.entry(p).lives > 0); }

  /** Never twice in a row the same one, nor back to whoever has just passed it if possible. */
  someone() {
    const others = this.riders().filter((p) => p !== this.holder);
    const fresh = others.filter((p) => p !== this.previous);
    const pool = fresh.length ? fresh : others;
    return pool[crypto.randomInt(pool.length)];
  }

  give() {
    if (this.riders().length < 2) { this.reveal(); return; }
    [this.previous, this.holder] = [this.holder, this.someone()];
    this.turn += 1;
    this.missed = null;
    this.enter('ride', Math.round(this.limit) + GRACE_MS);
  }

  /** Too late, unless the phone is gone. Before the end of the clock, it is the host who stops the round. */
  next() {
    if (this.stage === 'ride' && this.remaining() > EARLY_MS) this.reveal();
    else if (this.stage === 'ride' && this.holder?.ws && this.members.has(this.holder)) {
      const e = this.entry(this.holder);
      e.lives -= 1;
      if (!e.lives) e.out = this.gone += 1;
      this.missed = this.holder;
      this.limit = Math.min(START_MS, this.limit * RELIEF);
      if (this.riders().length > 1) { this.enter('marks', AGAIN_MS); return; }
      this.reveal();
    } else this.give();
  }

  score() {
    const ridden = [...this.entries.values()].filter((e) => e.out || e.lives);
    for (const e of ridden) e.gain = e.lives ? 1000 : Math.round((700 * e.out) / ridden.length / 50) * 50;
  }

  revealMs() { return REVEAL_MS; }
  asking() { return []; }

  moveOnWhenDone() {
    if (this.paused || !['marks', 'ride'].includes(this.stage)) { super.moveOnWhenDone(); return; }
    if (this.riders().length < 2) this.reveal();
    else if (this.stage === 'ride' && !this.riders().includes(this.holder)) this.give();
    else this.showHost();
  }

  receive(player, msg) {
    if (this.stage !== 'ride' || msg.type !== 'party_pass' || player !== this.holder || msg.turn !== this.turn) return false;
    this.entry(player).passes += 1;
    this.limit = Math.max(FASTEST_MS - 4 * Math.max(0, Math.min(90, this.turn - ENDLESS)), this.limit * FASTER);
    this.give();
    return false;
  }

  forHost() {
    const riders = [...this.members].filter((p) => this.entry(p).lives || this.entry(p).out).map((p) => { const { lives, passes } = this.entry(p); return { name: p.name, lives, passes }; });
    return { spark: { holder: this.stage === 'ride' ? this.holder.name : null, missed: this.missed?.name ?? null, turn: this.turn, riders } };
  }

  forPlayer(player, { lives, out, passes }) {
    return { lives, out, passes, turn: this.turn, holding: this.stage === 'ride' && player === this.holder, missed: this.missed === player };
  }
}

module.exports = { Spark };
