/** Qui de nous ?: vote → reveal. Who voted for whom is never told, not even at the end. */

const { PartyGame } = require('./game');
const { shuffle } = require('./text');

const VOTE_MS = 30_000;
const AGREED = 1000;

class Who extends PartyGame {
  constructor(...args) {
    super(...args);
    if (this.duo) this.shareScore(AGREED);
  }

  blank() { return { vote: null }; }

  begin() {
    this.question = this.pick();
    this.options = shuffle(this.active()).map((p) => ({ text: p.name, voters: [] }));
    this.enter('vote', VOTE_MS);
  }

  /** One vote each means that nobody agrees: no points. */
  score() {
    for (const [player, { vote }] of this.entries) if (vote !== null) this.options[vote].voters.push(player);
    const top = Math.max(0, ...this.options.map((o) => o.voters.length));
    for (const option of this.options) {
      option.chosen = top > 1 && option.voters.length === top;
      if (option.chosen) option.voters.forEach((p) => { this.entry(p).gain += AGREED; });
    }
  }

  revealMs() { return 10_000; }

  hasPlayed(player) { return this.entry(player).vote !== null; }

  receive(player, msg) {
    const entry = this.entry(player);
    if (msg.type !== 'party_vote' || entry.vote !== null || !Number.isInteger(msg.choice) || !this.options[msg.choice]) return false;
    entry.vote = msg.choice;
    return true;
  }

  forHost() {
    if (this.stage !== 'reveal') return { options: this.options.map((o) => ({ text: o.text })) };
    return {
      options: this.options.map((o) => ({ text: o.text, votes: o.voters.length, chosen: o.chosen }))
        .filter((o) => o.votes > 0).sort((a, b) => b.votes - a.votes),
    };
  }

  forPlayer(player, { vote }) { return { ...this.forHost(), vote }; }
}

module.exports = { Who };
