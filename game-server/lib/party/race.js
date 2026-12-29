/** La course folle: marks → run → reveal. Tap to run, and jump when a hurdle stops the runner. */

const { PartyGame } = require('./game');
const { shuffle } = require('./text');
const { MODELS } = require('../../public/models.js');

const MARKS_MS = 6000;
const RUN_MS = 60_000;
/** Once somebody has arrived. */
const LAST_MS = 15_000;
const REVEAL_MS = 11_000;
const STEPS = 80;
/** After how many steps each hurdle stands. */
const HURDLES = [14, 28, 42, 56, 70];
/** Steps per second: nobody taps faster, and the phone does not count more (see game-server/public/play.js). */
const MAX_PACE = 18;
const PRIZES = [1000, 800, 650, 550, 450];
const FINISHED = 400;
const TRIED = 300;

const ANIMALS = Object.values(MODELS).flat().map((m) => ({ animal: m.name, strokes: m.strokes(0) }));

class Race extends PartyGame {
  blank() { return { at: 0, jumps: 0, place: null }; }

  begin() {
    this.question = { text: 'À vos marques…' };
    this.arrived = 0;
    this.ran = 0;
    this.animals ??= new Map();
    for (const p of this.members) this.animalOf(p);
    this.enter('marks', MARKS_MS);
  }

  /** The same for the whole game, and not the one of somebody else while there are enough. */
  animalOf(player) {
    if (!this.animals.has(player)) {
      const taken = new Set([...this.animals.values()].map((a) => a.animal));
      const free = ANIMALS.filter((a) => !taken.has(a.animal));
      this.animals.set(player, shuffle(free.length ? free : ANIMALS)[0]);
    }
    return this.animals.get(player);
  }

  next() {
    if (this.stage === 'marks') this.enter('run', RUN_MS);
    else this.reveal();
  }

  score() {
    for (const p of this.members) {
      const e = this.entry(p);
      e.gain = e.place ? PRIZES[e.place - 1] ?? FINISHED : Math.round((TRIED * e.at) / STEPS / 10) * 10;
    }
  }

  revealMs() { return REVEAL_MS; }
  asking() { return this.stage === 'run' ? this.active() : []; }
  hasPlayed(player) { return this.entry(player).place !== null; }

  elapsed() { return this.ran + this.durationMs - this.remaining(); }

  /** `at` and `jumps` are totals, so that a lost message costs nothing. */
  receive(player, { type, at, jumps }) {
    const e = this.entry(player);
    if (type !== 'party_run' || this.stage !== 'run' || e.place || !Number.isInteger(at) || !Number.isInteger(jumps) || at < e.at) return false;
    // Only from the foot of each hurdle.
    while (e.jumps < jumps && at >= HURDLES[e.jumps]) e.jumps += 1;
    e.at = Math.max(e.at, Math.min(at, HURDLES[e.jumps] ?? STEPS, Math.floor((this.elapsed() / 1000) * MAX_PACE) + 2));
    this.room.toHost('party_run', { name: player.name, at: e.at, jumps: e.jumps });
    if (e.at < STEPS) return false;
    this.arrived += 1;
    e.place = this.arrived;
    if (this.remaining() > LAST_MS && this.asking().some((p) => !this.hasPlayed(p))) {
      this.ran = this.elapsed();
      this.enter('run', LAST_MS);
    }
    return true;
  }

  forHost() {
    return {
      race: { steps: STEPS, hurdles: HURDLES, lanes: [...this.members].map((p) => { const { at, jumps, place } = this.entry(p); return { name: p.name, ...this.animalOf(p), at, jumps, place }; }) },
    };
  }

  forPlayer(player, { at, jumps, place }) {
    return { at, jumps, place, steps: STEPS, hurdles: HURDLES, ...(this.members.has(player) ? this.animalOf(player) : {}) };
  }
}

module.exports = { Race };
