/** Le petit bac: one letter, five categories. The first to finish leaves a few seconds to the others, then everybody judges the answers. */

const crypto = require('crypto');
const { PartyGame } = require('./game');
const { cleanText, sameAnswer, shuffle } = require('./text');

const FILL_MS = 100_000;
const HURRY_MS = 15_000;
const CHECK_MS = 25_000;
const REVEAL_MS = 12_000;
const CLASSIC = 3;
const FUN = 2;
const MAX_TEXT = 40;
const ALONE = 200;
const SHARED = 100;
/** Without those that end the fun. */
const LETTERS = 'ABCDEFGHIJLMNOPRSTV';

const plain = (s) => s.toLocaleLowerCase('fr').replace(/œ/g, 'oe').normalize('NFD').replace(/\p{M}/gu, '');
/** "Les lions" starts with L twice, "un éléphant" with E. */
function startsWith(text, letter) {
  const all = plain(text);
  const bare = all.replace(/^(?:l['’]|d['’]|(?:le|la|les|un|une|des|du)\s+)/, '');
  return [all, bare].some((s) => s.replace(/^[^\p{L}]+/u, '').startsWith(letter.toLowerCase()));
}

class List extends PartyGame {
  constructor(...args) {
    super(...args);
    this.letters = shuffle([...LETTERS]);
  }

  blank() { return { texts: Array(CLASSIC + FUN).fill(''), done: false, ready: false }; }

  begin() {
    this.letter = this.letters.pop();
    this.question = { text: `Tout commence par ${this.letter}` };
    const some = (n, fun) => Array.from({ length: n }, () => this.pick((q) => Boolean(q.fun) === fun).text);
    this.categories = [...some(CLASSIC, false), ...some(FUN, true)];
    this.at = -1;
    this.first = null;
    this.answers = [];
    this.enter('fill', FILL_MS);
  }

  next() {
    if (this.stage === 'fill') this.judge();
    for (const e of this.entries.values()) e.ready = false;
    // A category without any answer has nothing to judge.
    do this.at += 1; while (this.at < this.categories.length && !this.answers[this.at].length);
    if (this.at < this.categories.length) this.enter('check', CHECK_MS);
    else this.reveal();
  }

  judge() {
    this.answers = this.categories.map((_, i) => [...this.entries]
      .map(([player, { texts }]) => ({ player, text: texts[i], refusals: new Set() }))
      .filter((a) => a.text)
      .map((a) => ({ ...a, wrong: !startsWith(a.text, this.letter) })));
  }

  /** More than half of the others. */
  isRefused(answer) {
    const others = this.active().filter((p) => p !== answer.player).length;
    return answer.refusals.size > others / 2;
  }

  worth(answer, all) {
    if (answer.wrong || this.isRefused(answer)) return 0;
    return all.some((o) => o !== answer && !o.wrong && !this.isRefused(o) && sameAnswer(o.text, answer.text)) ? SHARED : ALONE;
  }

  score() {
    if (!this.answers.length) this.judge();
    for (const all of this.answers) for (const a of all) if (this.members.has(a.player)) this.entry(a.player).gain += this.worth(a, all);
  }

  revealMs() { return REVEAL_MS; }

  leave(player) {
    for (const all of this.answers ?? []) for (const a of all) a.refusals.delete(player);
    super.leave(player);
  }

  hasPlayed(player) { const e = this.entry(player); return this.stage === 'fill' ? e.done : e.ready; }

  receive(player, msg) {
    const entry = this.entry(player);
    if (this.stage === 'fill') {
      if (msg.type !== 'party_list' || msg.round !== this.round || entry.done || !Array.isArray(msg.texts)) return false;
      entry.texts = entry.texts.map((_, i) => cleanText(typeof msg.texts[i] === 'string' ? msg.texts[i] : '', MAX_TEXT));
      if (!msg.done || !entry.texts.every(Boolean)) return false;
      entry.done = true;
      if (!this.first) {
        this.first = player.name;
        if (this.remaining() > HURRY_MS && !this.active().every((p) => this.hasPlayed(p))) this.enter('fill', HURRY_MS);
      }
      return true;
    }
    if (msg.at !== this.at) return false;
    if (msg.type === 'party_ok') { entry.ready = true; return true; }
    const answer = msg.type === 'party_refuse' ? this.answers[this.at].find((a) => a.player.name === msg.name) : null;
    if (!answer || answer.player === player || answer.wrong) return false;
    if (!answer.refusals.delete(player)) answer.refusals.add(player);
    this.show();
    return false;
  }

  shared() {
    const all = this.stage === 'check' ? this.answers[this.at] : [];
    return {
      letter: this.letter, categories: this.categories, first: this.first, at: this.at, category: this.categories[this.at] ?? null,
      answers: all.map((a) => ({ name: a.player.name, text: a.text, wrong: a.wrong, refusals: a.refusals.size, gain: this.worth(a, all) })),
    };
  }

  forHost() {
    const rows = this.stage !== 'reveal' ? [] : [...this.entries].filter(([p]) => this.members.has(p)).map(([p, e]) => ({ name: p.name, gain: e.gain })).sort((a, b) => b.gain - a.gain);
    return { list: { ...this.shared(), rows } };
  }

  forPlayer(player, { texts, done, ready }) {
    const refused = this.stage === 'check' ? this.answers[this.at].filter((a) => a.refusals.has(player)).map((a) => a.player.name) : [];
    return { ...this.shared(), texts, done, ready, refused };
  }
}

module.exports = { List, startsWith, LETTERS };
