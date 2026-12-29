/**
 * Made-up players, to complete a small group. Each one is a phone without a phone: it gets the same messages as the others
 * and answers with the same messages, after a while. Only in games where nobody has to speak or to understand a sentence.
 */

const crypto = require('node:crypto');
const { WebSocket } = require('ws');
const { MODELS } = require('../public/models.js');

/** Party games they can play, with the blind test. Same list in src/components/party/games.tsx. */
const BOT_GAMES = ['bluff', 'who', 'number', 'photo', 'world'];
const MAX_BOTS = 8;
const NAMES = ['Robot Zip', 'Robot Pixel', 'Robot Boulon', 'Robot Turbo', 'Robot Biscuit', 'Robot Pouet', 'Robot Radar', 'Robot Chaussette'];
/** Right about once in two: they must be beatable. */
const SKILL = 0.5;
const DRAWINGS = 2;

const between = (min, max) => min + Math.random() * (max - min);
const oneOf = (list) => list[crypto.randomInt(list.length)];
const indexesOf = (list, keep) => list.flatMap((item, i) => (keep(item) ? [i] : []));

/** Close enough to look like a guess, never a giveaway. */
function guessNumber({ answer, year }) {
  if (year) return Math.round(answer + between(-60, 60));
  const guess = answer * between(0.4, 1.9);
  return guess < 20 ? Math.max(0, Math.round(guess + between(-2, 2))) : Number(guess.toPrecision(2));
}

/** What to do in front of this screen, or nothing: [the wait in milliseconds, what to send]. */
function move(msg, party) {
  if (!msg.playing || msg.paused || msg.stage === 'reveal') return null;
  if (msg.stage === 'intro') return msg.ready ? null : [between(600, 2000), [{ type: 'party_ready' }]];
  if (msg.game === 'world') {
    if (msg.full || msg.sent >= DRAWINGS) return null;
    const strokes = oneOf(MODELS[msg.place]).strokes(crypto.randomInt(8));
    return [between(6000, 20_000), [{ type: 'party_ink', op: 'clear' }, { type: 'party_ink', op: 'stamp', strokes }, { type: 'party_done' }]];
  }
  if (msg.game === 'number') return msg.guess === null ? [between(4000, 11_000), [{ type: 'party_number', text: String(guessNumber(party.question)) }]] : null;
  // The answer comes with `party_idea`.
  if (msg.stage === 'write') return msg.bluff === null ? [between(4000, 12_000), [{ type: 'party_idea' }]] : null;
  if (msg.vote !== null) return null;
  const right = msg.game === 'photo' ? msg.options.findIndex((o) => o.text === party.question.truth) : -1;
  const choice = right >= 0 && Math.random() < SKILL ? right : oneOf(indexesOf(msg.options, (o) => !o.own));
  return [between(3000, 10_000), [{ type: 'party_vote', choice }]];
}

/** Stands for the connection of a phone. `play(message)` is what the player would send. */
class Bot {
  constructor(room, play) {
    Object.assign(this, { room, play, readyState: WebSocket.OPEN, timer: null });
  }

  on() {}

  close() {
    clearTimeout(this.timer);
    this.readyState = WebSocket.CLOSED;
  }

  later(ms, act) {
    clearTimeout(this.timer);
    this.timer = setTimeout(act, ms);
  }

  send(data) {
    const msg = JSON.parse(data);
    if (msg.type === 'party') {
      const next = move(msg, this.room.party);
      if (next) this.later(next[0], () => next[1].forEach((m) => this.play(m)));
      else clearTimeout(this.timer);
    } else if (msg.type === 'party_idea') this.later(300, () => this.play({ type: 'party_bluff', text: msg.text || 'Aucune idée' }));
    else if (msg.type === 'party_refused') this.later(300, () => this.play({ type: 'party_idea' }));
    else if (msg.type === 'round_started' && !msg.buzzer) this.answer(this.room.question);
  }

  /** Blind test. */
  answer(question) {
    const choice = Math.random() < SKILL ? question.correctIndex : crypto.randomInt(question.options.length);
    const act = () => {
      if (this.room.question !== question || this.room.phase !== 'playing') return;
      if (this.room.frozenAt) this.later(1000, act);
      else this.play({ type: 'submit_answer', choice_index: choice });
    };
    this.later(question.durationMs * between(0.25, 0.8), act);
  }
}

module.exports = { Bot, BOT_GAMES, BOT_NAMES: NAMES, MAX_BOTS };
