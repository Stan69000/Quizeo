/**
 * Dessine et devine: pick → draw → reveal, each player drawing in turn. Strokes go through
 * the server to the big screen only, as whole numbers on a square of 1000 by 1000.
 */

const crypto = require('crypto');
const { PartyGame } = require('./game');
const { matchWord, shuffle } = require('./text');

const PICK_MS = 15_000;
const DRAW_MS = 80_000;
const REVEAL_MS = 10_000;
const LEVELS = [1, 2, 3];
const SIDE = 1000;
const COLOURS = 9;
const SIZES = 3;
const MAX_POINTS = 12_000;
const MAX_STROKES = 600;
const MAX_GUESS = 40;
const SHOWN_GUESSES = 6;
const FOUND = 400;
/** Added at once, down to nothing when the time is up. */
const SPEED = 600;
/** For the drawer, when everybody has found; in proportion otherwise. */
const DRAWN = 1000;

class Draw extends PartyGame {
  /** @param total turns of each player */
  constructor(room, kind, rules, total, draw) {
    super(room, kind, rules, total, draw);
    const order = shuffle([...this.members]);
    this.queue = Array.from({ length: total }, () => order).flat();
    this.total = this.queue.length;
    this.drawer = null;
  }

  blank() { return { found: null }; }

  /** Turns of phones that are away are skipped, not waited for. */
  nextRound() {
    while (this.queue.length && !this.queue[0].ws) { this.queue.shift(); this.total -= 1; }
    super.nextRound();
  }

  begin() {
    this.drawer = this.queue.shift();
    this.words = LEVELS.map((level) => this.pick((q) => q.level === level));
    this.question = null;
    this.strokes = [];
    this.points = 0;
    this.guesses = [];
    this.enter('pick', PICK_MS);
  }

  choose(word) {
    this.question = word;
    this.enter('draw', DRAW_MS);
    this.sendInk();
  }

  next() {
    if (this.stage === 'pick') this.choose(this.words[crypto.randomInt(this.words.length)]);
    else this.reveal();
  }

  score() {
    const guessers = [...this.members].filter((p) => p !== this.drawer && (p.ws || this.entry(p).found !== null));
    const finders = guessers.filter((p) => this.entry(p).found !== null);
    for (const p of finders) this.entry(p).gain = FOUND + Math.round((SPEED * this.entry(p).found) / DRAW_MS / 10) * 10;
    if (this.members.has(this.drawer) && guessers.length) this.entry(this.drawer).gain = Math.round((DRAWN * finders.length) / guessers.length / 10) * 10;
  }

  revealMs() { return REVEAL_MS; }

  join(player) {
    const size = this.members.size;
    super.join(player);
    if (this.members.size === size || this.queue.includes(player) || player === this.drawer) return;
    this.queue.push(player);
    this.total += 1;
  }

  leave(player) {
    const turns = this.queue.length;
    this.queue = this.queue.filter((p) => p !== player);
    this.total -= turns - this.queue.length;
    if (player !== this.drawer || !['pick', 'draw'].includes(this.stage)) { super.leave(player); return; }
    this.members.delete(player);
    this.entries.delete(player);
    if (this.stage === 'draw') { this.reveal(); return; }
    // Nothing was drawn: this turn never happened.
    this.round -= 1;
    this.total -= 1;
    this.nextRound();
  }

  asking() { return this.stage === 'pick' ? this.active().filter((p) => p === this.drawer) : this.active().filter((p) => p !== this.drawer); }

  hasPlayed(player) { return this.stage === 'draw' && this.entry(player).found !== null; }

  receive(player, msg) {
    if (player === this.drawer) {
      if (this.stage === 'pick' && msg.type === 'party_word' && Number.isInteger(msg.choice) && this.words[msg.choice]) this.choose(this.words[msg.choice]);
      else if (this.stage === 'draw' && msg.type === 'party_ink') this.ink(msg);
      return false;
    }
    if (this.stage !== 'draw' || msg.type !== 'party_guess' || this.entry(player).found !== null) return false;
    const text = String(msg.text ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, MAX_GUESS);
    if (!text) return false;
    const match = matchWord(text, this.question);
    if (match === 'yes') {
      this.entry(player).found = this.remaining();
      return true;
    }
    this.room.tell(player, 'party_wrong', { text, close: match === 'close' });
    // A near miss on the big screen would hand the word to the others.
    if (match === 'no') {
      this.guesses = [...this.guesses.slice(1 - SHOWN_GUESSES), { name: player.name, text }];
      this.showHost();
    }
    return false;
  }

  // ── Drawing ───────────────────────────────────────────────────────────────

  ink({ op, color, size, points }) {
    if (op === 'undo') this.points -= (this.strokes.pop()?.points.length ?? 0) / 2;
    else if (op === 'clear') { this.strokes = []; this.points = 0; }
    else {
      if (!Array.isArray(points) || points.length < 2 || points.length % 2 || !points.every((n) => Number.isInteger(n) && n >= 0 && n <= SIDE)) return;
      if (this.points + points.length / 2 > MAX_POINTS) return;
      if (op === 'start') {
        if (!Number.isInteger(color) || color < 0 || color >= COLOURS || !Number.isInteger(size) || size < 0 || size >= SIZES || this.strokes.length >= MAX_STROKES) return;
        this.strokes.push({ color, size, points });
      } else if (op === 'more' && this.strokes.length) this.strokes.at(-1).points.push(...points);
      else return;
      this.points += points.length / 2;
      this.room.toHost('party_ink', op === 'start' ? { op, stroke: { color, size, points } } : { op, points });
      return;
    }
    this.sendInk();
  }

  sendInk() { this.room.toHost('party_ink', { op: 'all', strokes: this.strokes }); }

  resumeHost() {
    super.resumeHost();
    if (this.round) this.sendInk();
  }

  // ── What each screen gets ─────────────────────────────────────────────────

  turn() {
    const over = this.stage === 'reveal';
    return {
      question: over ? this.question.text : '',
      drawer: this.drawer.name,
      hint: this.stage === 'draw' ? this.question.text.replace(/\p{L}/gu, '_') : '',
      finders: [...this.entries].filter(([, e]) => e.found !== null).sort(([, a], [, b]) => b.found - a.found).map(([p]) => p.name),
    };
  }

  forHost() { return { ...this.turn(), guesses: this.guesses }; }

  forPlayer(player, { found }) {
    const drawing = player === this.drawer;
    return {
      ...this.turn(),
      drawing,
      found: found !== null,
      ...(drawing && this.stage === 'pick' ? { words: this.words.map((w) => w.text) } : {}),
      ...(drawing && this.stage === 'draw' ? { question: this.question.text, strokes: this.strokes } : {}),
    };
  }
}

module.exports = { Draw };
