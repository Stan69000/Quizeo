/**
 * L'orchestre: tune (rehearse, without score) → play → reveal. Each phone plays one instrument of the same tune,
 * the big screen plays the others. Phones and big screen follow the server's clock. One score for all.
 */

const { PartyGame } = require('./game');

const TUNE_MS = 30_000;
const REVEAL_MS = 14_000;
/** Beats counted before the first note, and left after the last one. */
const LEAD = 8;
const TAIL = 3;
/** The most useful first, for small groups. */
const INSTRUMENTS = ['melody', 'drum', 'bass', 'guitar', 'bells', 'clap'];
const WINDOW_MS = 220;
const PERFECT_MS = 100;
const BEST = 1000;
const NEARLY = 0.7;

class Band extends PartyGame {
  constructor(...args) {
    super(...args);
    this.shared = 0;
  }

  blank() { return { instrument: null, hits: new Map() }; }

  begin() {
    this.question = this.pick();
    // Moves on at each tune, so that the melody goes round.
    this.active().forEach((p, i) => { this.entry(p).instrument = INSTRUMENTS[(i + this.round - 1) % INSTRUMENTS.length]; });
    this.enter('tune', TUNE_MS);
  }

  next() {
    if (this.stage === 'tune') this.enter('play', ((LEAD + this.question.length + TAIL) * 60_000) / this.question.bpm);
    else this.reveal();
  }

  /** Those who left or never touched their phone do not count against the others. */
  score() {
    const played = [...this.entries.values()].filter((e) => e.hits.size);
    const share = played.map((e) => [...e.hits.values()].reduce((a, b) => a + b, 0) / this.question.parts[e.instrument].length);
    this.won = share.length ? Math.round((BEST * share.reduce((a, b) => a + b, 0)) / share.length / 10) * 10 : 0;
    for (const p of this.members) {
      p.score = this.shared;
      this.entry(p).gain = this.won;
    }
    this.shared += this.won;
  }

  revealMs() { return REVEAL_MS; }
  asking() { return []; }

  /** `note` is the number of the note, `off` how late the phone heard it played, in milliseconds. */
  receive(player, msg) {
    const { instrument, hits } = this.entry(player);
    if (msg.type === 'party_clock') { this.room.tell(player, 'party_clock', this.clock(msg)); return false; }
    if (msg.type !== 'party_hit' || this.stage !== 'play' || !instrument) return false;
    const { note, off } = msg;
    const expected = Number.isInteger(note) ? this.question.parts[instrument][note] : null;
    if (!expected || hits.has(note) || !Number.isFinite(off) || Math.abs(off) > WINDOW_MS) return false;
    // A phone cannot claim notes that are still to come.
    if (this.durationMs - this.remaining() < ((LEAD + expected.at) * 60_000) / this.question.bpm - 1000) return false;
    const perfect = Math.abs(off) <= PERFECT_MS;
    hits.set(note, perfect ? 1 : NEARLY);
    this.room.toHost('party_hit', { name: player.name, note, perfect, off });
    return false;
  }

  /** The screen measures how long the answer took, and corrects its own clock. */
  clock({ at }) { return { at: Number.isFinite(at) ? at : 0, left: this.remaining() }; }
  hostClock(msg) { this.room.toHost('party_clock', this.clock(msg)); }

  team() { return { score: this.shared, best: this.revealed * BEST }; }

  common() {
    const { bpm = 100, length = 0 } = this.question ?? {};
    return { ...super.common(), together: this.team(), bpm, length, lead: LEAD, ...(this.stage === 'reveal' ? { won: this.won } : {}) };
  }

  forHost() {
    return { parts: this.question.parts, musicians: [...this.entries].filter(([, e]) => e.instrument).map(([p, e]) => ({ name: p.name, instrument: e.instrument })) };
  }

  forPlayer(player, { instrument, hits }) {
    return { instrument, notes: instrument ? this.question.parts[instrument] : [], hits: [...hits.keys()], window: WINDOW_MS, perfect: PERFECT_MS };
  }
}

module.exports = { Band };
