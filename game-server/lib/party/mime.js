/**
 * Dis, mot, mime: the same cards three times. First told freely, then with a single word, then mimed.
 * Players write some of them. Below four players one team plays against the clock: a card is worth less at each turn. A round is one time through all the cards, in as many turns as it takes.
 */

const { TalkGame } = require('./talk');
const { cleanText, sameKey, shuffle } = require('./text');

const WRITE_MS = 90_000;
const TALK_MS = 40_000;
const REVEAL_MS = 14_000;
const FOUND = 100;
/** Lost at each turn when there is only one team. */
const SLOWER = 15;
const EACH = 2;
const MAX_IDEAS = 4;
const MAX_TEXT = 40;
const PHASES = [
  { text: 'Raconte', tip: 'Parle librement, sans dire le nom.' },
  { text: 'Un seul mot', tip: 'Un seul mot par carte, et rien d’autre.' },
  { text: 'Mime', tip: 'Plus un mot, plus un bruit : mime !' },
];

class Mime extends TalkGame {
  constructor(...args) {
    super(...args);
    this.size = this.total;
    this.total = PHASES.length;
    this.cards = [];
    if (this.groups === 1) this.shareScore(this.size * FOUND);
  }

  blank() { return { cards: [], ideas: 0 }; }
  talkMs() { return TALK_MS; }

  begin() {
    this.question = PHASES[this.round - 1];
    this.gained = this.scores.map(() => 0);
    if (this.round === 1) this.enter('write', WRITE_MS);
    else this.startPhase();
  }

  startPhase() {
    this.bag = shuffle(this.cards);
    this.spent = 0;
    this.startTurn();
  }

  next() {
    if (this.stage === 'write') {
      const seen = new Set();
      const add = (text) => { const key = sameKey(text); if (this.cards.length < this.size && !seen.has(key)) { seen.add(key); this.cards.push({ text }); } };
      shuffle([...this.entries.values()].flatMap((e) => e.cards)).forEach(add);
      for (let i = 0; this.cards.length < this.size && i < this.size * 3; i++) add(this.pick().text);
      this.startPhase();
    } else if (this.stage === 'pass') this.startTalk();
    else this.endTurn();
  }

  /** The card that was not found goes back with the others. */
  endTurn() {
    if (this.card) this.bag = shuffle([...this.bag, this.card]);
    this.card = null;
    this.spent += 1;
    // A card that nobody finds must not keep everybody there all evening.
    if (this.bag.length && this.spent < this.size / 2) this.startTurn();
    else this.reveal();
  }

  turnLost() { this.endTurn(); }
  takeCard() { return this.bag.shift() ?? null; }

  finish(how) {
    if (how === 'found') this.gained[this.turnTeam] += this.groups > 1 ? FOUND : Math.max(SLOWER, FOUND - SLOWER * this.spent);
    else this.bag.push(this.card);
    super.finish(how);
    if (!this.card) this.reveal();
  }

  /** Not with the last card, which would come straight back. */
  canSkip() { return Boolean(this.bag?.length); }
  score() { this.award(this.gained); }
  revealMs() { return REVEAL_MS; }

  asking() { return this.stage === 'write' ? this.active() : super.asking(); }
  hasPlayed(player) { return this.stage === 'write' && this.entry(player).cards.length >= EACH; }

  receive(player, msg) {
    if (this.stage !== 'write') return super.receive(player, msg);
    const entry = this.entry(player);
    if (msg.type === 'party_idea' && entry.ideas < MAX_IDEAS) {
      entry.ideas += 1;
      this.room.tell(player, 'party_idea', { text: this.pick().text });
      return false;
    }
    const text = msg.type === 'party_phrase' ? cleanText(msg.text, MAX_TEXT) : '';
    if (!text || entry.cards.length >= EACH) return false;
    entry.cards.push(text);
    return true;
  }

  common() { return { ...super.common(), tip: this.question?.tip ?? '' }; }
  toFind() { return (this.bag?.length ?? 0) + (this.card ? 1 : 0); }

  forHost() {
    return {
      cards: { ...this.shared(), left: this.toFind(), size: this.size, upcoming: this.stage === 'reveal' ? PHASES[this.round] ?? null : null, log: (this.log ?? []).filter((l) => l.how === 'found') },
      squads: this.squads((team) => (this.stage === 'reveal' ? { gain: this.gains[team] } : {})),
    };
  }

  forPlayer(player, entry) { return { ...super.forPlayer(player, entry), left: this.toFind(), written: entry.cards.length, each: EACH }; }
}

module.exports = { Mime };
