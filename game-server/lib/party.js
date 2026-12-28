/**
 * Party games of a room, next to the blind test: no music, the server asks the
 * questions and keeps the time. Both start with their rules, until everybody is ready.
 *
 *   bluff  [write → vote → reveal]*   invent a false answer, find the true one
 *   who    [vote → reveal]*           secret vote for one of the players
 *
 * Every screen gets its whole state in one `party` message, so that a phone
 * that comes back only needs the latest one. The true answer and who voted for
 * what never leave the server before the reveal; in `who`, votes stay secret.
 */

const crypto = require('crypto');

const GAMES = {
  bluff: { name: 'Le Bluff', min: 2, max: 12, rounds: [4, 6, 8] },
  who: { name: 'Qui de nous ?', min: 3, max: 30, rounds: [6, 10, 15] },
};

const INTRO_MS = 60_000;
const WRITE_MS = 75_000;
const BLUFF_VOTE_MS = 45_000;
const WHO_VOTE_MS = 30_000;
const WHO_REVEAL_MS = 10_000;
const BLUFF_REVEAL_MS = 14_000;
/** One more answer to read, with its author and those it fooled. */
const REVEAL_PER_OPTION_MS = 1000;
const MAX_BLUFF = 40;
const MIN_OPTIONS = 4;
const FOUND = 1000;
const FOOLED = 500;
const AGREED = 1000;

const SMALL_WORDS = new Set(['le', 'la', 'les', 'l', 'un', 'une', 'des', 'du', 'de', 'd', 'a', 'au', 'aux', 'en', 'dans', 'par', 'pour', 'son', 'sa', 'ses', 'leur', 'leurs', 'il', 'elle', 'ils', 'elles', 'on', 'se', 's', 'c', 'est', 'et']);

/** Words that matter, so that "le chien" and "Chien !" are the same answer. */
const words = (s) => s.toLocaleLowerCase('fr').replace(/œ/g, 'oe').normalize('NFD').replace(/\p{M}/gu, '')
  .split(/[^\p{L}\p{N}]+/u).filter((w) => w && !SMALL_WORDS.has(w)).map((w) => (w.length > 3 ? w.replace(/[sx]$/, '') : w));
const sameKey = (s) => words(s).join(' ');

/** Written like the true answer, so that the typing gives nobody away. */
function cleanBluff(value) {
  const s = String(value ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, MAX_BLUFF).replace(/[\s.!…]+$/u, '');
  return s.charAt(0).toLocaleUpperCase('fr') + s.slice(1);
}

/** All the words of the true answer are there. */
function isTruth(bluff, question) {
  const said = new Set(words(bluff));
  return [question.truth, ...(question.accept ?? [])].some((t) => {
    const expected = words(t);
    return expected.length > 0 && expected.every((w) => said.has(w));
  });
}

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

class PartyGame {
  /**
   * @param room needs `toHost`, `players`, `connected()`, `end()` and `tell(player, type, payload)`
   * @param draw returns the next question of this game, given the set of those already asked
   */
  constructor(room, kind, total, draw) {
    Object.assign(this, { room, kind, total, draw, round: 0, stage: null, question: null, revealed: 0 });
    this.ready = new Set();
    this.asked = new Set();
    this.members = new Set(room.connected());
    this.entries = new Map();
    this.options = [];
    this.timer = null;
    this.paused = false;
  }

  get rules() { return GAMES[this.kind]; }

  entry(player) {
    if (!this.entries.has(player)) this.entries.set(player, { bluff: null, vote: null, gain: 0 });
    return this.entries.get(player);
  }

  // ── Clock ─────────────────────────────────────────────────────────────────

  remaining() { return this.paused ? this.left : Math.max(0, this.endsAt - Date.now()); }

  enter(stage, durationMs) {
    clearTimeout(this.timer);
    Object.assign(this, { stage, durationMs, paused: false, endsAt: Date.now() + durationMs });
    this.timer = setTimeout(() => this.advance(), durationMs);
    this.show();
  }

  pause(on) {
    if (on === this.paused) return;
    if (on) {
      this.left = this.remaining();
      clearTimeout(this.timer);
    } else {
      this.endsAt = Date.now() + this.left;
      this.timer = setTimeout(() => this.advance(), this.left);
    }
    this.paused = on;
    this.show();
  }

  stop() { clearTimeout(this.timer); }

  // ── Stages ────────────────────────────────────────────────────────────────

  start() { this.enter('intro', INTRO_MS); }

  nextRound() {
    if (this.round >= this.total) { this.room.end(); return; }
    this.round += 1;
    this.question = this.draw(this.kind, this.asked);
    this.asked.add(this.question.id);
    this.entries.clear();
    if (this.kind === 'bluff') {
      this.options = [];
      this.ideas = shuffle(this.question.lies);
      this.enter('write', WRITE_MS);
    } else {
      this.options = shuffle([...this.members].filter((p) => p.ws)).map((p) => ({ text: p.name, player: p, voters: [] }));
      this.enter('vote', WHO_VOTE_MS);
    }
  }

  advance() {
    if (this.stage === 'write') this.openVote();
    else if (this.stage === 'vote') this.reveal();
    else this.nextRound();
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
    this.enter('vote', BLUFF_VOTE_MS);
  }

  reveal() {
    for (const [player, { vote }] of this.entries) if (vote !== null) this.options[vote].voters.push(player);
    if (this.kind === 'bluff') this.scoreBluff();
    else this.scoreWho();
    for (const [player, { gain }] of this.entries) player.score += gain;
    this.revealed += 1;
    this.enter('reveal', this.kind === 'bluff' ? BLUFF_REVEAL_MS + this.options.length * REVEAL_PER_OPTION_MS : WHO_REVEAL_MS);
    this.room.playersChanged();
  }

  scoreBluff() {
    for (const option of this.options) {
      if (option.truth) option.voters.forEach((p) => { this.entry(p).gain += FOUND; });
      else option.authors.forEach((p) => { this.entry(p).gain += FOOLED * option.voters.length; });
    }
  }

  /** One vote each means that nobody agrees: no points. */
  scoreWho() {
    const top = Math.max(0, ...this.options.map((o) => o.voters.length));
    for (const option of this.options) {
      option.chosen = top > 1 && option.voters.length === top;
      if (option.chosen) option.voters.forEach((p) => { this.entry(p).gain += AGREED; });
    }
  }

  // ── Players ───────────────────────────────────────────────────────────────

  join(player) {
    if (this.members.size < this.rules.max) this.members.add(player);
  }

  leave(player) {
    this.members.delete(player);
    this.ready.delete(player);
    this.entries.delete(player);
    for (const o of this.options) if (o.authors) o.authors = o.authors.filter((p) => p !== player);
    this.moveOnWhenDone();
  }

  isDone(player) {
    if (this.stage === 'intro') return this.ready.has(player);
    const { bluff, vote } = this.entry(player);
    return this.stage === 'write' ? bluff !== null : vote !== null;
  }

  moveOnWhenDone() {
    if (this.stage === 'reveal') return;
    const active = [...this.members].filter((p) => p.ws);
    if (!this.paused && active.length > 0 && active.every((p) => this.isDone(p))) this.advance();
    else this.showHost();
  }

  onMessage(player, msg) {
    if (!this.members.has(player) || this.paused) return;
    const entry = this.entry(player);
    if (msg.type === 'party_ready' && this.stage === 'intro' && !this.ready.has(player)) this.ready.add(player);
    else if (msg.type === 'party_bluff' && this.stage === 'write' && entry.bluff === null) {
      const bluff = cleanBluff(msg.text);
      if (!words(bluff).length) return;
      if (isTruth(bluff, this.question)) { this.room.tell(player, 'party_refused'); return; }
      entry.bluff = bluff;
    } else if (msg.type === 'party_idea' && this.stage === 'write' && entry.bluff === null) {
      const taken = new Set([...this.entries.values()].filter((e) => e.bluff).map((e) => sameKey(e.bluff)));
      const idea = this.ideas.find((lie) => !taken.has(sameKey(lie)));
      // Given to one player at a time, then to everybody again once all are out.
      if (idea) this.ideas.push(...this.ideas.splice(this.ideas.indexOf(idea), 1));
      this.room.tell(player, 'party_idea', { text: idea ?? '' });
      return;
    } else if (msg.type === 'party_vote' && this.stage === 'vote' && entry.vote === null) {
      const option = Number.isInteger(msg.choice) ? this.options[msg.choice] : null;
      if (!option || option.authors?.includes(player)) return;
      entry.vote = msg.choice;
    } else return;
    this.showPlayer(player);
    this.moveOnWhenDone();
  }

  // ── What each screen gets ─────────────────────────────────────────────────

  common() {
    const { kind, stage, round, total, durationMs, paused, question } = this;
    return { game: kind, name: this.rules.name, stage, round, total, question: question?.text ?? '', duration_ms: durationMs, remaining_ms: this.remaining(), paused };
  }

  revealedOptions() {
    if (this.kind === 'who') {
      return this.options.map((o) => ({ text: o.text, votes: o.voters.length, chosen: o.chosen }))
        .filter((o) => o.votes > 0).sort((a, b) => b.votes - a.votes);
    }
    // The truth comes last, after the bluffs that fooled the most people.
    return [...this.options].sort((a, b) => Number(a.truth) - Number(b.truth) || a.voters.length - b.voters.length)
      .map((o) => ({ text: o.text, truth: o.truth, authors: o.authors.map((p) => p.name), voters: o.voters.map((p) => p.name), votes: o.voters.length }));
  }

  hostView() {
    const active = [...this.members].filter((p) => p.ws);
    const asking = this.stage !== 'reveal';
    return {
      ...this.common(),
      waiting: asking ? active.filter((p) => !this.isDone(p)).map((p) => p.name) : [],
      done: asking ? active.filter((p) => this.isDone(p)).map((p) => p.name) : [],
      options: asking ? this.options.map((o) => ({ text: o.text })) : this.revealedOptions(),
      fact: asking ? null : this.question.fact ?? null,
      last: this.round >= this.total,
    };
  }

  playerView(player) {
    const playing = this.members.has(player);
    const { bluff, vote, gain } = playing ? this.entry(player) : { bluff: null, vote: null, gain: 0 };
    const asking = this.stage !== 'reveal';
    return {
      ...this.common(),
      playing,
      bluff,
      vote,
      gain,
      score: player.score,
      ready: this.ready.has(player),
      options: asking ? this.options.map((o) => ({ text: o.text, own: o.authors?.includes(player) ?? false })) : this.revealedOptions(),
      fact: asking ? null : this.question.fact ?? null,
      fooled: asking || this.kind !== 'bluff' ? [] : this.options.filter((o) => o.authors.includes(player)).flatMap((o) => o.voters.map((p) => p.name)),
    };
  }

  showHost() { this.room.toHost('party', this.hostView()); }
  showPlayer(player) { this.room.tell(player, 'party', this.playerView(player)); }

  show() {
    this.showHost();
    for (const p of this.room.players.values()) this.showPlayer(p);
  }
}

module.exports = { GAMES, PartyGame, cleanBluff, isTruth, sameKey };
