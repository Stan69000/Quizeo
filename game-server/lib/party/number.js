/** Le bon chiffre: write → reveal. Everybody guesses a number, the closest ones score. */

const { PartyGame } = require('./game');
const { readNumber } = require('./text');

const WRITE_MS = 45_000;
const REVEAL_MS = 11_000;
const REVEAL_PER_GUESS_MS = 700;
/** By closeness; equally close players get the same. */
const PRIZES = [1000, 600, 300];
const EXACT = 500;

class RightNumber extends PartyGame {
  blank() { return { guess: null, gap: null }; }

  begin() {
    this.question = this.pick();
    this.enter('write', WRITE_MS);
  }

  /** Never more than half of the players are rewarded, so that a wild guess is worth nothing. */
  score() {
    const guesses = [...this.entries.values()].filter((e) => e.guess !== null);
    for (const e of guesses) e.gap = Math.abs(e.guess - this.question.answer);
    const gaps = guesses.map((e) => e.gap).sort((a, b) => a - b);
    const paid = Math.min(PRIZES.length, Math.ceil(guesses.length / 2));
    for (const e of guesses) {
      const rank = gaps.indexOf(e.gap);
      e.gain = (rank < paid ? PRIZES[rank] : 0) + (e.gap === 0 ? EXACT : 0);
    }
  }

  revealMs() { return REVEAL_MS + this.entries.size * REVEAL_PER_GUESS_MS; }

  hasPlayed(player) { return this.entry(player).guess !== null; }

  receive(player, msg) {
    const entry = this.entry(player);
    if (msg.type !== 'party_number' || entry.guess !== null) return false;
    const guess = readNumber(msg.text);
    if (guess === null) return false;
    entry.guess = guess;
    return true;
  }

  results() {
    if (this.stage !== 'reveal') return { unit: this.question.unit };
    return {
      unit: this.question.unit,
      answer: this.question.answer,
      year: Boolean(this.question.year),
      guesses: [...this.entries].filter(([, e]) => e.guess !== null).sort(([, a], [, b]) => a.gap - b.gap)
        .map(([p, e]) => ({ name: p.name, guess: e.guess, gain: e.gain })),
    };
  }

  forHost() { return this.results(); }
  forPlayer(player, { guess }) { return { ...this.results(), guess }; }
}

module.exports = { RightNumber };
