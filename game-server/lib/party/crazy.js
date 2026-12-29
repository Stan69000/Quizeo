/** Vrai ou fou ?: bet → reveal. True or false, and how sure are you? */

const { PartyGame } = require('./game');

const BET_MS = 30_000;
const REVEAL_MS = 13_000;
/** Same choices in game-server/public/play.js. */
const STAKES = [100, 300, 500];

class Crazy extends PartyGame {
  blank() { return { said: null, stake: 0 }; }

  begin() {
    this.question = this.pick();
    this.enter('bet', BET_MS);
  }

  /** Nobody goes below zero. */
  score() {
    for (const [player, e] of this.entries) if (e.said !== null) e.gain = e.said === this.question.truth ? e.stake : 0 - Math.min(e.stake, player.score);
  }

  revealMs() { return REVEAL_MS; }
  hasPlayed(player) { return this.entry(player).said !== null; }

  receive(player, { type, said, stake }) {
    const e = this.entry(player);
    if (type !== 'party_bet' || e.said !== null || typeof said !== 'boolean' || !STAKES.includes(stake)) return false;
    Object.assign(e, { said, stake });
    return true;
  }

  truth() { return this.stage === 'reveal' ? this.question.truth : null; }

  forHost() {
    const bets = this.stage !== 'reveal' ? [] : [...this.entries].filter(([, e]) => e.said !== null).sort(([, a], [, b]) => b.gain - a.gain)
      .map(([p, { said, stake, gain }]) => ({ name: p.name, said, stake, gain }));
    return { crazy: { truth: this.truth(), bets } };
  }

  forPlayer(player, { said, stake }) { return { truth: this.truth(), said, stake }; }
}

module.exports = { Crazy, STAKES };
