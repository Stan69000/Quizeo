/** Le curseur: one player knows a secret place between two opposites and gives a clue. The others put their cursor there. */

const crypto = require('crypto');
const { PartyGame } = require('./game');
const { cleanText } = require('./text');

const CLUE_MS = 75_000;
const GUESS_MS = 45_000;
const REVEAL_MS = 13_000;
const MAX_CLUE = 50;
/** Points for a cursor this close, out of 100. Drawn in src/components/party/TalkBoards.tsx. */
const ZONES = [[4, 1000], [10, 600], [18, 300]];

class Dial extends PartyGame {
  constructor(...args) {
    super(...args);
    this.given = new Map();
    if (this.duo) this.shareScore(ZONES[0][1]);
  }

  needs() { return 2; }

  blank() { return { value: null }; }

  begin() {
    this.question = this.pick();
    // Whoever has given the fewest clues.
    const turns = (p) => (this.given.get(p) ?? 0) + (p === this.giver ? 0.5 : 0);
    const least = Math.min(...this.active().map(turns));
    const next = this.active().filter((p) => turns(p) === least);
    this.giver = next[crypto.randomInt(next.length)];
    this.given.set(this.giver, (this.given.get(this.giver) ?? 0) + 1);
    this.target = crypto.randomInt(6, 95);
    this.clue = '';
    this.enter('clue', CLUE_MS);
  }

  next() {
    if (this.stage === 'clue') this.enter('guess', GUESS_MS);
    else this.reveal();
  }

  score() {
    const guessers = [...this.entries].filter(([p, e]) => p !== this.giver && e.value !== null);
    for (const [, e] of guessers) e.gain = ZONES.find(([gap]) => Math.abs(e.value - this.target) <= gap)?.[1] ?? 0;
    // The giver wins what the clue was worth, on average.
    if (this.members.has(this.giver) && guessers.length) this.entry(this.giver).gain = Math.round(guessers.reduce((n, [, e]) => n + e.gain, 0) / guessers.length / 10) * 10;
  }

  revealMs() { return REVEAL_MS; }

  leave(player) {
    const alone = player === this.giver && this.stage === 'clue';
    super.leave(player);
    if (alone && this.stage === 'clue') { this.round -= 1; this.nextRound(); }
  }

  asking() { return this.active().filter((p) => (this.stage === 'clue') === (p === this.giver)); }
  hasPlayed(player) { return this.stage === 'clue' ? Boolean(this.clue) : this.entry(player).value !== null; }

  receive(player, msg) {
    if (this.stage === 'clue') {
      const text = player === this.giver && msg.type === 'party_phrase' ? cleanText(msg.text, MAX_CLUE) : '';
      // A number would give the place away.
      if (!text || /\d/.test(text)) return false;
      this.clue = text;
      return true;
    }
    const entry = this.entry(player);
    if (msg.type !== 'party_dial' || player === this.giver || entry.value !== null || !Number.isInteger(msg.value) || msg.value < 0 || msg.value > 100) return false;
    entry.value = msg.value;
    return true;
  }

  shared() {
    const { left, right } = this.question;
    return { left, right, giver: this.giver.name, clue: this.clue, target: this.stage === 'reveal' ? this.target : null };
  }

  forHost() {
    const guesses = this.stage !== 'reveal' ? [] : [...this.entries].filter(([p, e]) => p !== this.giver && e.value !== null).map(([p, e]) => ({ name: p.name, value: e.value, gain: e.gain })).sort((a, b) => b.gain - a.gain);
    return { dial: { ...this.shared(), guesses } };
  }

  forPlayer(player, { value }) {
    const giving = player === this.giver;
    return { ...this.shared(), giving, value, ...(giving ? { target: this.target } : {}) };
  }
}

module.exports = { Dial };
