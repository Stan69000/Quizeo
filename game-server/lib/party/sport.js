/**
 * Défis sportifs: marks → move → (check) → reveal. Everybody moves at the same time.
 * A phone in the hand feels the movements. A tablet, or a phone without sensors, lies there and gets touched instead.
 */

const crypto = require('node:crypto');
const { PartyGame } = require('./game');
const { shuffle } = require('./text');

const MARKS_MS = 14_000;
const CHECK_MS = 30_000;
const REVEAL_MS = 14_000;
/** `pace`: nobody goes faster, in movements per second. `peak` and `gap`: see createCounter in game-server/public/sport.js. */
const EFFORTS = [
  { id: 'squat', kind: 'count', name: 'Les squats', call: 'Descends comme pour t’asseoir, puis remonte', tap: 'Pose l’appareil par terre et touche-le en bas de chaque squat', ms: 25_000, pace: 2, peak: 2.2, gap: 600 },
  { id: 'jump', kind: 'count', name: 'Les petits sauts', call: 'Saute sur place, à pieds joints', tap: 'Pose l’appareil sur une table et touche-le entre chaque saut', ms: 20_000, pace: 4, peak: 6, gap: 280 },
  { id: 'knee', kind: 'count', name: 'Les genoux', call: 'Cours sur place en levant les genoux', tap: 'Pose l’appareil sur une table et touche-le à chaque genou levé', ms: 20_000, pace: 6, peak: 3.5, gap: 180 },
  { id: 'light', kind: 'light', name: '1, 2, 3, soleil !', call: 'Cours sur place au vert, ne bouge plus au rouge', tap: 'Pose l’appareil sur une table et touche-le à chaque pas, jamais au rouge', ms: 35_000, pace: 6, peak: 3.5, gap: 180 },
];
const STILLS = [
  { id: 'flamingo', kind: 'hold', name: 'Le flamant rose', call: 'Tiens sur une seule jambe', ms: 25_000 },
  { id: 'statue', kind: 'hold', name: 'La statue', call: 'Prends une pose et ne bouge plus', ms: 25_000 },
  { id: 'tiptoe', kind: 'hold', name: 'La danseuse', call: 'Reste sur la pointe des pieds', ms: 20_000 },
];
const HOLD_TAP = 'Pose l’appareil près de toi et touche-le si tu bouges';
/** Steps lost when seen moving at the red light. */
const CAUGHT = 5;
const TRIED = 300;

const between = (min, max) => crypto.randomInt(min, max + 1);

class Sport extends PartyGame {
  blank() { return { n: 0, caught: 0, held: null, fell: false, doubts: null, doubted: false }; }

  start() {
    this.sensors = new Set();
    super.start();
  }

  /** One that makes you move, one that lets you breathe. */
  begin() {
    const still = this.round % 2 === 0;
    const pile = still ? 'stills' : 'efforts';
    if (!this[pile]?.length) this[pile] = this.room.demo ? [...EFFORTS] : shuffle(still ? STILLS : EFFORTS);
    this.sport = this[pile].pop();
    this.question = { text: this.sport.name };
    this.light = null;
    this.spent = 0;
    this.enter('marks', MARKS_MS);
  }

  next() {
    if (this.stage === 'marks') {
      if (this.sport.kind === 'light') this.nextLight();
      else this.enter('move', this.sport.ms);
      return;
    }
    if (this.stage === 'move') {
      const early = this.remaining() > 100;
      this.spent += this.durationMs - this.remaining();
      if (this.sport.kind === 'light' && !early && this.spent < this.sport.ms) { this.nextLight(); return; }
      if (this.sport.kind === 'hold') {
        for (const p of this.active()) this.entry(p).held ??= this.spent;
        this.enter('check', CHECK_MS);
        if (!this.asking().length) this.reveal();
        return;
      }
    }
    this.reveal();
  }

  /** Each light is a stage of its own, so that a pause also stops it. */
  nextLight() {
    this.light = this.light === 'green' ? 'red' : 'green';
    // The demo has no time for suspense.
    if (this.room.demo) this.enter('move', this.light === 'green' ? 4000 : 3500);
    else this.enter('move', this.light === 'green' ? between(2500, 6000) : between(2500, 4000));
  }

  /** Those nobody could measure. */
  doubtful() { return this.active().filter((p) => !this.sensors.has(p) && !this.entry(p).fell); }

  steps({ n, caught }) { return Math.max(0, n - (this.sport.kind === 'light' ? CAUGHT * caught : 0)); }

  score() {
    if (this.sport.kind === 'hold') {
      const judges = [...this.entries.values()].filter((e) => e.doubts);
      for (const [p, e] of this.entries) {
        const voices = judges.filter((j) => j !== e);
        e.doubted = voices.filter((j) => j.doubts.includes(p.name)).length > voices.length / 2;
        e.gain = Math.round((1000 * Math.min(e.held ?? 0, this.spent)) / this.sport.ms / 10 / (e.doubted ? 2 : 1)) * 10;
      }
      return;
    }
    const best = Math.max(1, ...[...this.entries.values()].map((e) => this.steps(e)));
    for (const e of this.entries.values()) if (e.n) e.gain = TRIED + Math.round(((1000 - TRIED) * this.steps(e)) / best / 10) * 10;
  }

  revealMs() { return REVEAL_MS; }
  asking() {
    if (this.stage === 'check') return this.active().filter((p) => this.doubtful().some((d) => d !== p));
    return this.stage === 'move' && this.sport.kind === 'hold' ? this.active() : [];
  }
  hasPlayed(player) { return this.stage === 'check' ? this.entry(player).doubts !== null : this.entry(player).held !== null; }

  onMessage(player, msg) {
    if (msg.type !== 'party_sensor' || !this.members.has(player)) { super.onMessage(player, msg); return; }
    if (msg.on === true) this.sensors.add(player);
    else this.sensors.delete(player);
  }

  /** `n` and `caught` are totals, so that a lost message costs nothing. */
  receive(player, msg) {
    const e = this.entry(player);
    if (this.stage === 'check') {
      if (msg.type !== 'party_doubt' || e.doubts || !Array.isArray(msg.names)) return false;
      e.doubts = msg.names.filter((name) => name !== player.name).slice(0, this.members.size);
      return true;
    }
    if (this.stage !== 'move') return false;
    const { kind, pace } = this.sport;
    if (kind === 'hold') {
      if (msg.type !== 'party_fall' || e.held !== null) return false;
      Object.assign(e, { held: this.durationMs - this.remaining(), fell: true });
      return true;
    }
    if (msg.type !== 'party_reps' || !Number.isInteger(msg.n) || !Number.isInteger(msg.caught) || msg.n < e.n || msg.caught < e.caught) return false;
    const seconds = (this.spent + this.durationMs - this.remaining()) / 1000;
    Object.assign(e, { n: Math.min(msg.n, Math.floor(seconds * pace) + 2), caught: Math.min(msg.caught, 50) });
    this.room.toHost('party_run', { name: player.name, at: this.steps(e), jumps: e.caught });
    return false;
  }

  common() {
    const { sport, light, stage } = this;
    return { ...super.common(), hidden: stage === 'move' && sport?.kind === 'light', sport: sport ? { id: sport.id, kind: sport.kind, call: sport.call, light: stage === 'move' ? light : null, ms: sport.ms } : null };
  }

  forHost() {
    const lanes = [...this.members].map((p) => { const e = this.entry(p); return { name: p.name, at: this.steps(e), held: e.held, fell: e.fell, caught: e.caught, doubted: e.doubted, gain: e.gain }; });
    return { effort: { lanes } };
  }

  forPlayer(player, { n, caught, held, doubts, doubted }) {
    const { tap = HOLD_TAP, peak, gap } = this.sport;
    return { n, caught, held, judged: doubts !== null, doubted, tap, peak, gap, steps: this.steps({ n, caught }), doubtful: this.stage === 'check' ? this.doubtful().filter((p) => p !== player).map((p) => p.name) : [] };
  }
}

module.exports = { Sport, EFFORTS, STILLS };
