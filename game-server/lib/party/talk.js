/** Games where one player makes the team guess cards aloud: a turn is pass (take the phone) → talk. */

const { TeamGame } = require('./teams');

const PASS_MS = 25_000;

class TalkGame extends TeamGame {
  constructor(...args) {
    super(...args);
    this.spoken = new Map();
    this.turnTeam = this.groups - 1;
    this.cardNo = 0;
  }

  /** The other team, and in it whoever has spoken the least. */
  startTurn() {
    for (let i = 0; i < this.groups; i++) {
      this.turnTeam = (this.turnTeam + 1) % this.groups;
      const here = this.mates(this.turnTeam).filter((p) => p.ws);
      if (!here.length) continue;
      const turns = (p) => this.spoken.get(p) ?? 0;
      this.speaker = here.reduce((a, b) => (turns(b) < turns(a) ? b : a));
      break;
    }
    this.speaker ??= [...this.members][0];
    this.spoken.set(this.speaker, (this.spoken.get(this.speaker) ?? 0) + 1);
    this.log = [];
    this.card = null;
    this.enter('pass', PASS_MS);
  }

  startTalk() {
    this.newCard();
    this.enter('talk', this.talkMs());
  }

  /** `how`: "found", "skipped" or "buzzed". */
  finish(how, by) {
    this.log.push({ text: this.card.text, how, ...(by ? { by } : {}) });
    this.newCard();
  }

  newCard() {
    this.card = this.takeCard();
    this.cardNo += 1;
  }

  asking() { return this.stage === 'pass' && this.speaker.ws ? [this.speaker] : []; }
  hasPlayed() { return false; }

  leave(player) {
    const speaking = player === this.speaker && ['pass', 'talk'].includes(this.stage);
    super.leave(player);
    if (speaking && ['pass', 'talk'].includes(this.stage)) this.turnLost();
  }

  receive(player, msg) {
    if (this.stage === 'pass' && player === this.speaker && msg.type === 'party_go') { this.startTalk(); return false; }
    // The number refuses a second touch meant for the previous card.
    if (this.stage !== 'talk' || msg.card !== this.cardNo) return false;
    if (player === this.speaker && msg.type === 'party_found') this.finish('found');
    else if (player === this.speaker && msg.type === 'party_skip' && this.canSkip()) this.finish('skipped');
    else if (msg.type === 'party_buzz' && this.canBuzz(player)) this.finish('buzzed', player.name);
    else return false;
    if (this.stage === 'talk') this.show();
    return false;
  }

  canSkip() { return true; }
  canBuzz() { return false; }

  shared() {
    return { speaker: this.speaker?.name ?? null, speakerTeam: this.turnTeam, found: this.log?.filter((l) => l.how === 'found').length ?? 0 };
  }

  forPlayer(player) {
    const team = this.teamOf.get(player);
    const speaking = player === this.speaker;
    return {
      ...this.shared(), team, speaking, ours: team === this.turnTeam, cardNo: this.cardNo, canSkip: this.canSkip(), canBuzz: this.stage === 'talk' && this.canBuzz(player),
      ...(this.stage === 'talk' && (speaking || this.canBuzz(player)) ? { card: { text: this.card.text, ban: this.card.ban ?? [] } } : {}),
    };
  }
}

module.exports = { TalkGame };
