/** Le Bluff: write → vote → reveal. The truth is one of the choices, and nobody is told which before the reveal. */

const { PartyGame } = require('./game');
const { cleanBluff, isTruth, sameKey, shuffle, words } = require('./text');

const WRITE_MS = 75_000;
const VOTE_MS = 45_000;
const REVEAL_MS = 14_000;
/** One more answer to read, with its author and those it fooled. */
const REVEAL_PER_OPTION_MS = 1000;
const MIN_OPTIONS = 4;
const FOUND = 1000;
const FOOLED = 500;

class Bluff extends PartyGame {
  blank() { return { bluff: null, vote: null }; }

  begin() {
    this.question = this.pick();
    this.options = [];
    this.ideas = shuffle(this.question.lies);
    this.enter('write', WRITE_MS);
  }

  next() {
    if (this.stage === 'write') this.openVote();
    else this.reveal();
  }

  openVote() {
    const { truth, lies } = this.question;
    const options = [{ text: truth, truth: true, authors: [], voters: [] }];
    for (const [player, { bluff }] of this.entries) {
      if (!bluff) continue;
      const same = options.find((o) => sameKey(o.text) === sameKey(bluff));
      if (same) same.authors.push(player);
      else options.push({ text: bluff, truth: false, authors: [player], voters: [] });
    }
    for (const lie of shuffle(lies)) {
      if (options.length >= MIN_OPTIONS) break;
      if (!options.some((o) => sameKey(o.text) === sameKey(lie))) options.push({ text: lie, truth: false, authors: [], voters: [] });
    }
    this.options = shuffle(options);
    this.enter('vote', VOTE_MS);
  }

  score() {
    for (const [player, { vote }] of this.entries) if (vote !== null) this.options[vote].voters.push(player);
    for (const option of this.options) {
      if (option.truth) option.voters.forEach((p) => { this.entry(p).gain += FOUND; });
      else option.authors.forEach((p) => { this.entry(p).gain += FOOLED * option.voters.length; });
    }
  }

  revealMs() { return REVEAL_MS + this.options.length * REVEAL_PER_OPTION_MS; }

  leave(player) {
    for (const o of this.options ?? []) o.authors = o.authors.filter((p) => p !== player);
    super.leave(player);
  }

  hasPlayed(player) {
    const { bluff, vote } = this.entry(player);
    return this.stage === 'write' ? bluff !== null : vote !== null;
  }

  receive(player, msg) {
    const entry = this.entry(player);
    if (this.stage === 'vote') {
      const option = Number.isInteger(msg.choice) ? this.options[msg.choice] : null;
      if (msg.type !== 'party_vote' || entry.vote !== null || !option || option.authors.includes(player)) return false;
      entry.vote = msg.choice;
      return true;
    }
    if (entry.bluff !== null) return false;
    if (msg.type === 'party_idea') {
      const taken = new Set([...this.entries.values()].filter((e) => e.bluff).map((e) => sameKey(e.bluff)));
      const idea = this.ideas.find((lie) => !taken.has(sameKey(lie)));
      // Given to one player at a time, then to everybody again once all are out.
      if (idea) this.ideas.push(...this.ideas.splice(this.ideas.indexOf(idea), 1));
      this.room.tell(player, 'party_idea', { text: idea ?? '' });
      return false;
    }
    if (msg.type !== 'party_bluff') return false;
    const bluff = cleanBluff(msg.text);
    if (!words(bluff).length) return false;
    if (isTruth(bluff, this.question)) { this.room.tell(player, 'party_refused'); return false; }
    entry.bluff = bluff;
    return true;
  }

  /** The truth comes last, after the bluffs that fooled the most people. */
  results() {
    return [...this.options].sort((a, b) => Number(a.truth) - Number(b.truth) || a.voters.length - b.voters.length)
      .map((o) => ({ text: o.text, truth: o.truth, authors: o.authors.map((p) => p.name), voters: o.voters.map((p) => p.name), votes: o.voters.length }));
  }

  forHost() { return { options: this.stage === 'reveal' ? this.results() : this.options.map((o) => ({ text: o.text })) }; }

  forPlayer(player, { bluff, vote }) {
    const over = this.stage === 'reveal';
    return {
      bluff,
      vote,
      options: over ? this.results() : this.options.map((o) => ({ text: o.text, own: o.authors.includes(player) })),
      fooled: over ? this.options.filter((o) => o.authors.includes(player)).flatMap((o) => o.voters.map((p) => p.name)) : [],
    };
  }
}

module.exports = { Bluff };
