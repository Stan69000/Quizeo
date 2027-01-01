/**
 * Made-up players, to complete a small group. Each one is a phone without a phone: it gets the same messages as the others
 * and answers with the same messages, after a while. Only in games where nobody has to speak or to understand a sentence.
 */

const crypto = require('node:crypto');
const { WebSocket } = require('ws');
const { MODELS, MONSTER_PARTS } = require('../public/models.js');

/** Party games they can play, with the blind test. Same list in src/components/party/games.tsx. */
const BOT_GAMES = ['bluff', 'who', 'number', 'photo', 'world', 'race', 'steal', 'crazy', 'lynx', 'spark', 'monster', 'tale'];
const MAX_BOTS = 8;
const NAMES = ['Robot Zip', 'Robot Pixel', 'Robot Boulon', 'Robot Turbo', 'Robot Biscuit', 'Robot Pouet', 'Robot Radar', 'Robot Chaussette'];
/** The demo shows an ordinary evening: people, and two robots to make up the numbers. All of them are played by the server. */
const DEMO_NAMES = ['Léa', 'Robot Zip', 'Karim', 'Mamie Jo', 'Robot Pixel', 'Tom'];
/** Right about once in two: they must be beatable. */
const SKILL = 0.5;
const DRAWINGS = 2;
/** In the demo nobody waits for them. The spark keeps its own pace. */
const HURRY = { world: 0.3, monster: 0.06, steal: 0.5, race: 0.6, spark: 1, sport: 1 };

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
  if (['marks', 'look'].includes(msg.stage)) return null;
  // Slower than the spark once it goes fast: they fall too.
  if (msg.game === 'spark') return msg.holding ? [between(330, 850), [{ type: 'party_pass', turn: msg.turn }]] : null;
  if (msg.game === 'monster') return msg.part && !msg.done ? [between(8000, 25_000), [{ type: 'party_ink', op: 'clear' }, { type: 'party_ink', op: 'stamp', strokes: oneOf(MONSTER_PARTS[msg.part]).strokes(crypto.randomInt(8)) }, { type: 'party_done' }]] : null;
  if (msg.game === 'steal') {
    const act = oneOf(['take', 'take', 'take', 'guard', 'guard', 'steal', 'steal']);
    return msg.act ? null : [between(3000, 11_000), [{ type: 'party_act', act, name: oneOf(msg.others) }]];
  }
  if (msg.game === 'crazy') return msg.said === null ? [between(3000, 11_000), [{ type: 'party_bet', said: (Math.random() < SKILL + 0.1) === party.question.truth, stake: oneOf([100, 300, 500]) }]] : null;
  if (msg.game === 'number') return msg.guess === null ? [between(4000, 11_000), [{ type: 'party_number', text: String(guessNumber(party.question)) }]] : null;
  // The answer comes with `party_idea`.
  if (msg.stage === 'write') return msg.bluff === null ? [between(4000, 12_000), [{ type: 'party_idea' }]] : null;
  if (msg.vote !== null) return null;
  const right = ['photo', 'lynx', 'tale'].includes(msg.game) ? msg.options.findIndex((o) => o.text === party.question.truth) : -1;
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
    const { demo, party } = this.room;
    this.timer = setTimeout(act, !demo ? ms : party?.stage === 'intro' ? 50 : ms * (HURRY[party?.kind] ?? 0.4));
  }

  send(data) {
    const msg = JSON.parse(data);
    if (msg.type === 'party' && msg.game === 'race' && msg.stage === 'run') this.run(msg);
    else if (msg.type === 'party' && msg.game === 'sport' && msg.stage === 'move') this.train(msg);
    else if (msg.type === 'party') {
      const next = move(msg, this.room.party);
      if (next) this.later(next[0], () => next[1].forEach((m) => this.play(m)));
      else clearTimeout(this.timer);
    } else if (msg.type === 'party_idea') this.later(300, () => this.play({ type: 'party_bluff', text: msg.text || 'Aucune idée' }));
    else if (msg.type === 'party_refused') this.later(300, () => this.play({ type: 'party_idea' }));
    else if (msg.type === 'round_started' && !msg.buzzer) this.answer(this.room.question);
  }

  /** La course folle: one stride after another, until the next message says otherwise. */
  run({ playing, paused, place, at, jumps, hurdles, steps }) {
    clearTimeout(this.timer);
    if (!playing || paused || place) return;
    const wall = hurdles[jumps] ?? steps;
    const stride = () => {
      if (at >= wall && wall !== steps) this.play({ type: 'party_run', at, jumps: jumps += 1 });
      else this.play({ type: 'party_run', at: at = Math.min(wall, at + crypto.randomInt(1, 4)), jumps });
      // The server answers an arrival itself.
      if (at < steps) this.run({ playing, paused, place, at, jumps, hurdles, steps });
    };
    this.later(at >= wall ? between(350, 1100) : between(220, 360), stride);
  }

  /** Défis sportifs, in the demo only: a robot has no legs to play with real people. */
  train({ n, caught, sport, paused }) {
    clearTimeout(this.timer);
    if (paused) return;
    if (sport.light === 'red') {
      if (Math.random() < 0.3) this.later(between(1100, 2000), () => this.play({ type: 'party_reps', n, caught: caught + 1 }));
      return;
    }
    const step = () => {
      this.play({ type: 'party_reps', n: n += 1, caught });
      this.later(between(230, 480), step);
    };
    this.later(between(100, 500), step);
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

module.exports = { Bot, BOT_GAMES, BOT_NAMES: NAMES, DEMO_NAMES, MAX_BOTS };
