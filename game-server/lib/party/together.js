/** Tous ensemble: write → reveal. Everybody tries to write the same thing. One score for all, nobody loses. */

const { PartyGame } = require('./game');
const { cleanBluff, sameAnswer, words } = require('./text');

const WRITE_MS = 45_000;
const REVEAL_MS = 9000;
const REVEAL_PER_GROUP_MS = 700;
const AGREED = 1000;
const UNANIMOUS = 500;

class Together extends PartyGame {
  constructor(...args) {
    super(...args);
    this.shared = 0;
  }

  blank() { return { text: null }; }

  begin() {
    this.question = this.pick();
    this.groups = [];
    this.enter('write', WRITE_MS);
  }

  score() {
    for (const [player, { text }] of this.entries) {
      if (text === null) continue;
      const group = this.groups.find((g) => sameAnswer(g.text, text));
      if (group) group.players.push(player);
      else this.groups.push({ text, players: [player] });
    }
    this.groups.sort((a, b) => b.players.length - a.players.length);
    const answered = this.groups.reduce((n, g) => n + g.players.length, 0);
    const agreed = this.groups[0]?.players.length ?? 0;
    this.won = agreed < 2 ? 0 : Math.round((AGREED * agreed) / answered / 10) * 10 + (agreed === answered ? UNANIMOUS : 0);
    // Latecomers get the score of the group too.
    for (const p of this.members) {
      p.score = this.shared;
      this.entry(p).gain = this.won;
    }
    this.shared += this.won;
  }

  revealMs() { return REVEAL_MS + this.groups.length * REVEAL_PER_GROUP_MS; }

  hasPlayed(player) { return this.entry(player).text !== null; }

  receive(player, msg) {
    const entry = this.entry(player);
    if (msg.type !== 'party_answer' || entry.text !== null) return false;
    const text = cleanBluff(msg.text);
    if (!words(text).length) return false;
    entry.text = text;
    return true;
  }

  /** The team's score, and the best it could have had so far. */
  team() { return { score: this.shared, best: this.revealed * (AGREED + UNANIMOUS) }; }

  results() {
    if (this.stage !== 'reveal') return {};
    return { won: this.won, options: this.groups.map((g) => ({ text: g.text, voters: g.players.map((p) => p.name), votes: g.players.length, chosen: g.players.length > 1 && g.players.length === this.groups[0].players.length })) };
  }

  common() { return { ...super.common(), together: this.team() }; }
  forHost() { return this.results(); }
  forPlayer(player, { text }) { return { ...this.results(), answer: text }; }
}

module.exports = { Together };
