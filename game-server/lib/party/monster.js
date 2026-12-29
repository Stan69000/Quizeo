/**
 * Le monstre à plusieurs: draw three times (a head, a body, legs), each time for another monster and without seeing it,
 * then the big screen puts each monster together and makes it dance. No score.
 */

const { PartyGame } = require('./game');
const { Sheet } = require('./sheet');
const { shuffle } = require('./text');
const { MONSTER_PARTS } = require('../../public/models.js');

const DRAW_MS = 70_000;
const SHOW_MS = 9000;
/** From top to bottom. */
const PARTS = ['head', 'body', 'legs'];
const CALLS = { head: 'Dessine une tête de monstre', body: 'Dessine un ventre et des bras', legs: 'Dessine des jambes ou des pattes' };
const NAMES = [['Gro', 'Zi', 'Bou', 'Pa', 'Cra', 'Mou', 'Fri', 'Ta', 'Glou', 'Ro'], ['gou', 'ba', 'zi', 'lou', 'pi', 'ra', 'mo', 'cha'], ['nou', 'don', 'tix', 'phe', 'bulle', 'zard', 'mousse', 'pouf']];

class Monster extends PartyGame {
  blank() { return { sheet: null, done: false }; }

  begin() {
    this.question = { text: 'À vos monstres !' };
    this.order = shuffle(this.active());
    const names = NAMES.map(shuffle);
    this.monsters = this.order.map((_, i) => ({ name: names.map((list) => list[i % list.length]).join(''), parts: [] }));
    this.step = -1;
    this.told = 0;
    this.nextStep();
  }

  nextStep() {
    this.step += 1;
    this.entries.clear();
    for (const p of this.order) if (this.members.has(p)) this.entry(p).sheet = new Sheet();
    this.enter('draw', DRAW_MS);
  }

  /** A part nobody drew is completed, so that every monster stands on its legs. */
  next() {
    this.monsters.forEach((monster, i) => {
      const player = this.order[(i + this.step) % this.order.length];
      const strokes = this.entries.get(player)?.sheet?.strokes ?? [];
      monster.parts.push(strokes.length ? { name: player.name, strokes } : { name: 'Quizeo', strokes: shuffle(MONSTER_PARTS[PARTS[this.step]])[0].strokes(0) });
    });
    if (this.step + 1 < PARTS.length) this.nextStep();
    else this.reveal();
  }

  /** The same evening point for everybody. */
  score() { for (const p of this.order) if (this.members.has(p)) p.score = 1; }

  advance() {
    if (this.stage !== 'reveal' || this.told + 1 >= this.monsters.length) { super.advance(); return; }
    this.told += 1;
    this.enter('reveal', SHOW_MS);
  }

  revealMs() { return SHOW_MS; }
  asking() { return this.active().filter((p) => this.entry(p).sheet); }
  hasPlayed(player) { return this.entry(player).done; }

  receive(player, msg) {
    const e = this.entry(player);
    if (!e.sheet || e.done) return false;
    if (msg.type === 'party_ink') e.sheet.apply(msg);
    e.done = msg.type === 'party_done' && e.sheet.strokes.length > 0;
    return e.done;
  }

  team() { return { score: 0, best: 0 }; }
  common() { return { ...super.common(), together: this.team(), step: (this.step ?? 0) + 1, steps: PARTS.length, told: (this.told ?? 0) + 1, stories: this.stage === 'reveal' ? this.monsters.length : 0 }; }

  forHost() { return { last: this.round >= this.total && this.told + 1 >= this.monsters.length, monster: this.stage === 'reveal' ? this.monsters[this.told] : null }; }

  forPlayer(player, { sheet, done }) {
    if (this.stage !== 'draw' || !sheet) return { part: null };
    const part = PARTS[this.step];
    return { part, question: CALLS[part], done, strokes: done ? [] : sheet.strokes };
  }
}

module.exports = { Monster };
