/** Deux vrais, un faux: everybody writes two true things and a false one, then the others look for the false one. */

const { PartyGame } = require('./game');
const { cleanText, sameKey, shuffle } = require('./text');

const WRITE_MS = 180_000;
const VOTE_MS = 40_000;
const REVEAL_MS = 11_000;
const FOUND = 500;
const FOOLED = 250;
const MAX_TEXT = 80;
/** The false one is the last field on the phone. */
const FALSE = 2;

class Lie extends PartyGame {
  constructor(...args) {
    super(...args);
    this.lapsLeft = this.total;
    this.total = this.members.size * this.lapsLeft;
    this.queue = [];
    this.author = null;
  }

  blank() { return { items: null, vote: null }; }

  begin() {
    this.question = { text: '' };
    if (this.queue.length) { this.openVote(); return; }
    this.author = null;
    this.lapsLeft -= 1;
    this.enter('write', WRITE_MS);
  }

  openVote() {
    const { player, items } = this.queue.shift();
    this.author = player;
    this.items = shuffle(items);
    this.entries.clear();
    this.enter('vote', VOTE_MS);
  }

  next() {
    if (this.stage !== 'write') { this.reveal(); return; }
    this.queue = shuffle([...this.entries].filter(([, e]) => e.items).map(([player, { items }]) => ({ player, items })));
    this.total = this.round - 1 + this.queue.length + this.lapsLeft * this.members.size;
    if (this.queue.length) this.openVote();
    else this.room.end();
  }

  score() {
    const votes = [...this.entries].filter(([p, e]) => p !== this.author && e.vote !== null);
    let fooled = 0;
    for (const [, e] of votes) if (this.items[e.vote].lie) e.gain = FOUND; else fooled += 1;
    if (this.members.has(this.author)) this.entry(this.author).gain = fooled * FOOLED;
  }

  revealMs() { return REVEAL_MS; }

  leave(player) {
    const before = this.queue.length;
    this.queue = this.queue.filter((q) => q.player !== player);
    this.total -= before - this.queue.length;
    super.leave(player);
  }

  asking() { return this.active().filter((p) => p !== this.author); }
  hasPlayed(player) { const e = this.entry(player); return this.stage === 'write' ? e.items !== null : e.vote !== null; }

  receive(player, msg) {
    const entry = this.entry(player);
    if (this.stage === 'write') {
      if (msg.type !== 'party_trio' || entry.items || !Array.isArray(msg.texts) || msg.texts.length !== 3) return false;
      const texts = msg.texts.map((t) => cleanText(typeof t === 'string' ? t : '', MAX_TEXT).replace(/[\s.]+$/u, ''));
      if (!texts.every(Boolean) || new Set(texts.map(sameKey)).size < 3) return false;
      entry.items = texts.map((t, i) => ({ text: t.charAt(0).toLocaleUpperCase('fr') + t.slice(1), lie: i === FALSE }));
      return true;
    }
    if (msg.type !== 'party_vote' || player === this.author || entry.vote !== null || !Number.isInteger(msg.choice) || !this.items[msg.choice]) return false;
    entry.vote = msg.choice;
    return true;
  }

  shared() {
    const over = this.stage === 'reveal';
    if (this.stage === 'write') return { author: null, items: [] };
    return {
      author: this.author.name,
      items: this.items.map((item, i) => ({ text: item.text, ...(over ? { lie: item.lie, voters: [...this.entries].filter(([p, e]) => p !== this.author && e.vote === i).map(([p]) => p.name) } : {}) })),
    };
  }

  forHost() { return { lie: this.shared() }; }
  forPlayer(player, { vote, items }) { return { ...this.shared(), vote, writing: this.stage === 'write' && !items, isAuthor: player === this.author }; }
}

module.exports = { Lie };
