/** Le voleur de trésor: choose → reveal. Take a share of the chest, guard yours, or steal from somebody: all at the same time. */

const { PartyGame } = require('./game');

const CHOOSE_MS = 30_000;
const REVEAL_MS = 10_000;
const REVEAL_PER_PLAYER_MS = 600;
/** In the chest, for each player. */
const SHARE = 200;
const GUARD = 100;
/** Lost by a thief who gets caught, won by whoever was on guard. */
const FINE = 200;

class Steal extends PartyGame {
  blank() { return { act: null, target: null, caught: false }; }
  needs() { return 2; }

  begin() {
    const last = this.round === this.total;
    this.chest = SHARE * Math.max(2, this.active().length) * (last ? 2 : 1);
    this.question = { text: last ? 'Dernier coffre : il vaut double !' : 'Que fais-tu du trésor ?' };
    this.enter('choose', CHOOSE_MS);
  }

  /** What a taker loses to thieves goes to them, in equal parts. A thief who targets another thief finds nothing. */
  score() {
    const played = [...this.entries].filter(([, e]) => e.act);
    const takers = played.filter(([, e]) => e.act === 'take');
    const part = takers.length ? Math.floor(this.chest / takers.length / 10) * 10 : 0;
    for (const [player, e] of played) {
      const thieves = played.filter(([, t]) => t.act === 'steal' && t.target === player).map(([, t]) => t);
      if (e.act === 'guard') {
        e.gain += GUARD + FINE * thieves.length;
        for (const t of thieves) t.caught = true;
      } else if (e.act === 'take') {
        if (!thieves.length) e.gain += part;
        for (const t of thieves) t.gain += Math.floor(part / thieves.length / 10) * 10;
      }
    }
    // Nobody goes below zero.
    for (const [player, e] of played) if (e.caught) e.gain = 0 - Math.min(FINE, player.score);
  }

  revealMs() { return REVEAL_MS + this.entries.size * REVEAL_PER_PLAYER_MS; }
  hasPlayed(player) { return this.entry(player).act !== null; }

  receive(player, { type, act, name }) {
    const e = this.entry(player);
    if (type !== 'party_act' || e.act) return false;
    const target = act === 'steal' ? [...this.members].find((p) => p.name === name && p !== player) : null;
    if (!['take', 'guard'].includes(act) && !target) return false;
    Object.assign(e, { act, target });
    return true;
  }

  forHost() {
    const moves = this.stage !== 'reveal' ? [] : [...this.entries].filter(([, e]) => e.act).sort(([, a], [, b]) => a.gain - b.gain)
      .map(([p, { act, target, caught, gain }]) => ({ name: p.name, act, target: target?.name ?? null, caught, gain }));
    return { loot: { chest: this.chest, moves } };
  }

  forPlayer(player, { act, target, caught }) {
    return {
      chest: this.chest, act, target: target?.name ?? null, caught, others: [...this.members].filter((p) => p !== player).map((p) => p.name),
      robbers: this.stage === 'reveal' ? [...this.entries].filter(([, e]) => e.act === 'steal' && e.target === player).map(([p]) => p.name) : [],
    };
  }
}

module.exports = { Steal };
