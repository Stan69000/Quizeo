/** Photo mystère: vote → reveal. The big screen starts very close to the picture and moves back. */

const { PartyGame } = require('./game');
const { shuffle } = require('./text');

const VOTE_MS = 30_000;
const FOUND = 500;
/** Added at once, down to nothing when the time is up. */
const SPEED = 500;

class Photo extends PartyGame {
  blank() { return { vote: null, at: 0 }; }

  begin() {
    this.question = this.upcoming ?? this.pick();
    // Loaded ahead by the big screen, so that the clock never runs on an empty frame.
    this.upcoming = this.round < this.total ? this.pick() : null;
    this.options = shuffle([this.question.truth, ...this.question.lies]).map((text) => ({ text, voters: [] }));
    this.enter('vote', VOTE_MS);
  }

  start() {
    this.upcoming = this.pick();
    super.start();
  }

  score() {
    for (const [player, entry] of this.entries) {
      if (entry.vote === null) continue;
      const option = this.options[entry.vote];
      option.voters.push(player);
      if (option.text === this.question.truth) entry.gain = FOUND + Math.round((SPEED * entry.at) / this.durationMs / 10) * 10;
    }
  }

  hasPlayed(player) { return this.entry(player).vote !== null; }

  receive(player, msg) {
    const entry = this.entry(player);
    if (msg.type !== 'party_vote' || entry.vote !== null || !Number.isInteger(msg.choice) || !this.options[msg.choice]) return false;
    Object.assign(entry, { vote: msg.choice, at: this.remaining() });
    return true;
  }

  choices() {
    if (this.stage !== 'reveal') return this.options.map((o) => ({ text: o.text }));
    return this.options.map((o) => ({ text: o.text, truth: o.text === this.question.truth, voters: o.voters.map((p) => p.name), votes: o.voters.length }));
  }

  /** The address names the subject, so phones never get it. */
  hostView() {
    const { image, focus, credit } = this.question ?? {};
    return {
      ...super.hostView(),
      photo: this.round ? { image, focus, credit: this.stage === 'reveal' ? credit : null } : null,
      preload: this.upcoming?.image ?? null,
    };
  }

  forHost() { return { options: this.choices() }; }
  forPlayer(player, { vote }) { return { options: this.choices(), vote }; }
}

module.exports = { Photo };
