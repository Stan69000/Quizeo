/** Le chef d'orchestre secret: secret → follow → reveal. One leads the moves, all copy, and the detective looks for who leads. */

const { PartyGame } = require('./game');
const { shuffle } = require('./text');

const SECRET_MS = 30_000;
const FOLLOW_MS = 120_000;
const REVEAL_MS = 11_000;
/** A second guess when there are many suspects. */
const MANY = 6;
const FOUND = [1000, 500];
const HIDDEN = 1000;
const HELPED = 300;
const MOVES = ['Frotte-toi le ventre', 'Tape des mains', 'Gratte-toi la tête', 'Lève les bras', 'Bats des ailes', 'Tape du pied', 'Claque des doigts', 'Remue les épaules', 'Fais coucou', 'Touche ton nez',
  'Joue du tambour sur tes genoux', 'Fais tourner tes mains', 'Hoche la tête', 'Fais semblant de nager', 'Joue du piano dans le vide', 'Gonfle les joues', 'Fais semblant de conduire', 'Croise les bras', 'Tire-toi les oreilles', 'Balance-toi de gauche à droite'];

class Chief extends PartyGame {
  blank() { return { seen: false }; }
  needs() { return 4; }

  begin() {
    this.question = { text: 'Le chef d’orchestre secret' };
    this.roles ??= { detective: new Map(), leader: new Map() };
    this.detective = this.least('detective', this.active());
    this.leader = this.least('leader', this.active().filter((p) => p !== this.detective));
    this.tries = this.active().length >= MANY ? 2 : 1;
    this.wrong = [];
    this.found = false;
    this.moves = shuffle(MOVES);
    this.enter('secret', SECRET_MS);
  }

  /** Everybody has a turn before anybody has two. */
  least(role, players) {
    const times = this.roles[role];
    const chosen = shuffle(players).sort((a, b) => (times.get(a) ?? 0) - (times.get(b) ?? 0))[0];
    times.set(chosen, (times.get(chosen) ?? 0) + 1);
    return chosen;
  }

  next() {
    if (this.stage === 'secret') this.enter('follow', FOLLOW_MS);
    else this.reveal();
  }

  stays() { return this.members.has(this.detective) && this.members.has(this.leader); }

  score() {
    if (!this.stays()) return;
    if (this.found) this.entry(this.detective).gain = FOUND[this.wrong.length];
    else for (const p of this.members) if (p !== this.detective) this.entry(p).gain = p === this.leader ? HIDDEN : HELPED;
  }

  revealMs() { return REVEAL_MS; }
  asking() { return this.stage === 'secret' ? this.active() : this.active().filter((p) => p === this.detective); }
  hasPlayed(player) { return this.stage === 'secret' ? this.entry(player).seen : this.found || this.wrong.length >= this.tries; }

  /** Without one of the two, the round has no sense any more. */
  moveOnWhenDone() {
    if (['secret', 'follow'].includes(this.stage) && !this.paused && !this.stays()) this.reveal();
    else super.moveOnWhenDone();
  }

  receive(player, { type, stage, name }) {
    if (this.stage === 'secret') {
      if (type !== 'party_ok' || stage !== 'secret' || this.entry(player).seen) return false;
      this.entry(player).seen = true;
      return true;
    }
    if (type !== 'party_pick' || player !== this.detective || this.hasPlayed(player)) return false;
    const suspect = this.suspects().find((p) => p.name === name);
    if (!suspect || this.wrong.includes(suspect)) return false;
    if (suspect === this.leader) this.found = true;
    else this.wrong.push(suspect);
    return true;
  }

  suspects() { return [...this.members].filter((p) => p !== this.detective); }

  forHost() {
    const over = this.stage === 'reveal';
    return { chief: { detective: this.detective.name, leader: over ? this.leader.name : null, found: over && this.found, wrong: this.wrong.map((p) => p.name), tries: this.tries, complete: this.stays() } };
  }

  forPlayer(player, { seen }) {
    const role = player === this.detective ? 'detective' : player === this.leader ? 'leader' : 'follower';
    const over = this.stage === 'reveal';
    return {
      role, seen, detective: this.detective.name, leader: over || role === 'follower' && this.members.has(player) ? this.leader.name : null,
      moves: role === 'leader' && !over ? this.moves : [], suspects: role === 'detective' && !over ? this.suspects().map((p) => p.name) : [],
      wrong: this.wrong.map((p) => p.name), left: this.tries - this.wrong.length, found: this.found, complete: this.stays(),
    };
  }
}

module.exports = { Chief };
