/** Sans le dire: make your team guess a word without the four forbidden ones. The other team watches, and buzzes. Below four players there is no other team. */

const { TalkGame } = require('./talk');

const TALK_MS = 60_000;
const REVEAL_MS = 12_000;
const FOUND = 200;
const SKIPS = 3;
/** A very good turn. */
const GOOD = 8;

class Taboo extends TalkGame {
  constructor(room, kind, rules, total, draw) {
    super(room, kind, rules, total, draw);
    // Alone, the team lets each of its players speak.
    this.total = total * (this.groups > 1 ? this.groups : this.members.size);
    if (this.groups === 1) this.shareScore(GOOD * FOUND);
  }

  talkMs() { return TALK_MS; }
  begin() { this.question = { text: '' }; this.startTurn(); }
  takeCard() { return this.pick(); }

  next() {
    if (this.stage === 'pass') this.startTalk();
    else this.reveal();
  }

  turnLost() { this.reveal(); }
  canSkip() { return (this.log ?? []).filter((l) => l.how === 'skipped').length < SKIPS; }
  canBuzz(player) { return this.groups > 1 && this.members.has(player) && this.teamOf.get(player) !== this.turnTeam; }
  score() { this.award(this.scores.map((_, team) => (team === this.turnTeam ? this.log.filter((l) => l.how === 'found').length * FOUND : 0))); }
  revealMs() { return REVEAL_MS; }

  // The words already guessed are no secret.
  forHost() { return { cards: { ...this.shared(), log: this.log }, squads: this.squads((team) => (this.stage === 'reveal' ? { gain: this.gains[team] } : {})) }; }
  forPlayer(player, entry) { return { ...super.forPlayer(player, entry), log: this.log }; }
}

module.exports = { Taboo };
