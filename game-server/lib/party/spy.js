/**
 * L'imposteur: everybody gets the same word but one, or two in a big group, who do not know it.
 * Clues aloud in turn, a debate, a secret vote. An impostor who is caught can still win by finding the others' word.
 */

const crypto = require('crypto');
const { PartyGame } = require('./game');
const { cleanText, matchWord, shuffle } = require('./text');

const SECRET_MS = 25_000;
const CLUE_MS = 25_000;
const DEBATE_MS = 75_000;
const VOTE_MS = 30_000;
const GUESS_MS = 30_000;
const REVEAL_MS = 16_000;
/** Two turns of clues in a small group, where one says too little. */
const TWO_LAPS_UNTIL = 6;
const TWO_SPIES_FROM = 8;
const FLAIR = 400;
const CAUGHT = 600;
const HIDDEN = 1200;
const STOLEN = 700;

class Spy extends PartyGame {
  needs() { return this.rules.min; }
  blank() { return { word: null, ready: false, vote: null }; }

  begin() {
    const pair = this.pick().pair;
    const flip = crypto.randomInt(2);
    [this.word, this.other] = [pair[flip], pair[1 - flip]];
    this.question = { text: '' };
    this.order = shuffle(this.active());
    this.spies = shuffle(this.order).slice(0, this.order.length >= TWO_SPIES_FROM ? 2 : 1);
    for (const p of this.order) this.entry(p).word = this.spies.includes(p) ? this.other : this.word;
    this.laps = this.order.length <= TWO_LAPS_UNTIL ? 2 : 1;
    Object.assign(this, { turn: -1, caught: null, accused: null, votes: null, stolen: false, guess: null });
    this.enter('secret', SECRET_MS);
  }

  playing() { return this.order.filter((p) => this.members.has(p)); }
  speaker() { return this.stage === 'clue' ? this.order[this.turn % this.order.length] : null; }

  next() {
    for (const e of this.entries.values()) e.ready = false;
    if (this.stage === 'secret' || this.stage === 'clue') {
      do this.turn += 1; while (this.turn < this.laps * this.order.length && !this.order[this.turn % this.order.length].ws);
      if (this.turn < this.laps * this.order.length) this.enter('clue', CLUE_MS);
      else this.enter('debate', DEBATE_MS);
    } else if (this.stage === 'debate') this.enter('vote', VOTE_MS);
    else if (this.stage === 'vote') {
      this.count();
      if (this.caught?.ws) this.enter('guess', GUESS_MS);
      else this.reveal();
    } else this.reveal();
  }

  /** Nobody is caught when several players share the first place. */
  count() {
    const votes = this.playing().map((p) => ({ player: p, voters: this.playing().filter((v) => this.entry(v).vote === p) }));
    this.votes = votes.filter((v) => v.voters.length).sort((a, b) => b.voters.length - a.voters.length);
    const [first, second] = this.votes;
    this.accused = first && first.voters.length !== second?.voters.length ? first.player : null;
    this.caught = this.spies.includes(this.accused) ? this.accused : null;
  }

  score() {
    if (!this.votes) this.count();
    for (const p of this.playing()) {
      const entry = this.entry(p);
      if (this.spies.includes(p)) entry.gain = !this.caught ? HIDDEN : this.stolen && p === this.caught ? STOLEN : 0;
      else entry.gain = (this.spies.includes(entry.vote) ? FLAIR : 0) + (this.caught && !this.stolen ? CAUGHT : 0);
    }
  }

  revealMs() { return REVEAL_MS; }

  leave(player) {
    const known = this.round && this.stage !== 'reveal' && this.stage !== 'intro';
    const speaking = this.speaker() === player;
    this.spies = this.spies?.filter((p) => p !== player);
    super.leave(player);
    if (!known || this.stage === 'reveal') return;
    // Nobody left to look for.
    if (!this.spies.length) { this.count(); this.reveal(); } else if (speaking) this.next();
  }

  asking() {
    if (this.stage === 'clue') return this.speaker()?.ws ? [this.speaker()] : [];
    if (this.stage === 'guess') return this.caught?.ws ? [this.caught] : [];
    return this.playing().filter((p) => p.ws);
  }

  hasPlayed(player) {
    const { ready, vote } = this.entry(player);
    return this.stage === 'vote' ? vote !== null : ready;
  }

  receive(player, msg) {
    const entry = this.entry(player);
    if (!entry.word) return false;
    if (this.stage === 'vote') {
      const target = this.playing().find((p) => p.name === msg.name);
      if (msg.type !== 'party_pick' || !target || target === player || entry.vote) return false;
      entry.vote = target;
      return true;
    }
    if (this.stage === 'guess') {
      const text = msg.type === 'party_guess' && player === this.caught ? cleanText(msg.text, 40) : '';
      if (!text) return false;
      this.guess = text;
      this.stolen = matchWord(text, { text: this.word }) === 'yes';
      entry.ready = true;
      return true;
    }
    if (msg.type !== 'party_ok' || msg.stage !== this.stage || (this.stage === 'clue' && (player !== this.speaker() || msg.turn !== this.turn))) return false;
    entry.ready = true;
    return true;
  }

  shared() {
    const over = this.stage === 'reveal';
    return {
      speaker: this.speaker()?.name ?? null, turn: this.turn, lap: Math.floor(Math.max(0, this.turn) / this.order.length) + 1, laps: this.laps,
      many: this.spies.length > 1, caught: this.caught?.name ?? null,
      ...(over ? { word: this.word, other: this.other, spies: this.spies.map((p) => p.name), accused: this.accused?.name ?? null, stolen: this.stolen, guess: this.guess } : {}),
    };
  }

  forHost() {
    const over = this.stage === 'reveal';
    return { spy: { ...this.shared(), order: this.playing().map((p) => p.name), votes: over ? this.votes.map((v) => ({ name: v.player.name, voters: v.voters.map((p) => p.name) })) : [] } };
  }

  forPlayer(player, { word, ready, vote }) {
    return { ...this.shared(), mine: word, isSpy: this.stage === 'reveal' || this.stage === 'guess' ? this.spies.includes(player) : null, ready, vote: vote?.name ?? null, names: this.playing().filter((p) => p !== player).map((p) => p.name) };
  }
}

module.exports = { Spy };
