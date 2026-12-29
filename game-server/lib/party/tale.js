/** Spécial Disney: vote → reveal. Harder and harder questions, three by three, so that everybody and the fans have their turn. */

const { Photo } = require('./photo');
const { shuffle } = require('./text');

/** Long enough for a child to read everything. */
const VOTE_MS = 40_000;
const REVEAL_MS = 18_000;
/** By level, much more than what being fast gives. */
const FOUND = [300, 500, 800];
const SPEED = 100;

class Tale extends Photo {
  /** No picture to load ahead. */
  start() { this.enter('intro', 60_000); }

  begin() {
    const level = ((this.round - 1) % FOUND.length) + 1;
    this.question = this.pick((q) => q.level === level);
    this.options = shuffle([this.question.truth, ...this.question.lies]).map((text) => ({ text, voters: [] }));
    this.enter('vote', VOTE_MS);
  }

  score() {
    super.score();
    for (const e of this.entries.values()) if (e.gain) e.gain = FOUND[this.question.level - 1] + Math.round((SPEED * e.at) / this.durationMs / 10) * 10;
  }

  revealMs() { return REVEAL_MS; }

  common() {
    const { level, film, idea } = this.question ?? {};
    return { ...super.common(), tale: this.round ? { level, film, prize: FOUND[level - 1], idea: this.stage === 'reveal' ? idea : null } : null };
  }
}

module.exports = { Tale };
