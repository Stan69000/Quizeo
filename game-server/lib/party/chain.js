/**
 * Le téléphone dessiné: a sentence is drawn, the drawing described, the description drawn, and so on.
 * Everybody works at the same time, each on the story of someone else, which moves on at each step.
 * Then the big screen tells the stories one by one. No score. For two, Quizeo writes the first sentences:
 * otherwise the one who describes a drawing would already know the sentence.
 */

const { PartyGame } = require('./game');
const { Sheet } = require('./sheet');
const { cleanText, shuffle } = require('./text');

const WRITE_MS = 50_000;
const DRAW_MS = 80_000;
const MAX_STEPS = 8;
const MAX_TEXT = 70;
const MAX_IDEAS = 8;
/** How long each page of a story stays, and the whole story at the end. Same in src/components/party/StoryBoard.tsx. */
const PAGE_MS = 4500;
const ENDING_MS = 7000;

class Chain extends PartyGame {
  blank() { return { story: null, task: null, sheet: null, done: false, ideas: 0 }; }

  begin() {
    this.question = { text: '' };
    this.order = shuffle(this.active());
    this.stories = this.order.map(() => (this.order.length === 2 ? [{ name: 'Quizeo', text: this.pick().text }] : []));
    this.steps = Math.min(this.order.length, MAX_STEPS);
    this.step = -1;
    this.told = 0;
    this.nextStep();
  }

  nextStep() {
    this.step += 1;
    this.entries.clear();
    this.order.forEach((player, i) => {
      if (!this.members.has(player)) return;
      const story = this.stories[(i + this.step) % this.stories.length];
      // Whoever did not send anything is skipped: the story goes on from its last page.
      const last = story.at(-1);
      const task = !last ? 'write' : last.strokes ? 'describe' : 'draw';
      Object.assign(this.entry(player), { story, task, sheet: task === 'draw' ? new Sheet() : null });
    });
    const draws = [...this.entries.values()].some((e) => e.task === 'draw');
    this.enter(draws ? 'draw' : 'write', draws ? DRAW_MS : WRITE_MS);
  }

  next() {
    for (const [player, { story, sheet }] of this.entries) if (sheet?.strokes.length) story.push({ name: player.name, strokes: sheet.strokes });
    if (this.step + 1 < this.steps) { this.nextStep(); return; }
    this.stories = this.stories.filter((s) => s.length > 1);
    this.reveal();
  }

  /** The same evening point for everybody. */
  score() { for (const p of this.order) if (this.members.has(p)) p.score = 1; }

  advance() {
    if (this.stage !== 'reveal' || this.told + 1 >= this.stories.length) { super.advance(); return; }
    this.told += 1;
    this.enter('reveal', this.revealMs());
  }

  revealMs() { return (this.stories[this.told]?.length ?? 0) * PAGE_MS + ENDING_MS; }

  asking() { return this.active().filter((p) => this.entry(p).task); }
  hasPlayed(player) { return this.entry(player).done; }

  receive(player, msg) {
    const entry = this.entry(player);
    if (!entry.task || entry.done) return false;
    if (entry.sheet) {
      if (msg.type === 'party_ink') entry.sheet.apply(msg);
      entry.done = msg.type === 'party_done' && entry.sheet.strokes.length > 0;
      return entry.done;
    }
    if (msg.type === 'party_idea' && entry.task === 'write' && entry.ideas < MAX_IDEAS) {
      entry.ideas += 1;
      this.room.tell(player, 'party_idea', { text: this.pick().text });
      return false;
    }
    const text = msg.type === 'party_phrase' ? cleanText(msg.text, MAX_TEXT) : '';
    if (!text) return false;
    entry.story.push({ name: player.name, text });
    entry.done = true;
    return true;
  }

  team() { return { score: 0, best: 0 }; }

  common() { return { ...super.common(), together: this.team(), step: this.step + 1, steps: this.steps ?? 0, told: (this.told ?? 0) + 1, stories: this.stage === 'reveal' ? this.stories.length : 0 }; }

  forHost() {
    return { last: this.round >= this.total && this.told + 1 >= this.stories.length, pages: this.stage === 'reveal' ? this.stories[this.told] ?? [] : [] };
  }

  forPlayer(player, { task, story, sheet, done }) {
    if (this.stage === 'reveal' || !task) return { task: null };
    const last = done ? null : story.at(-1);
    return {
      task, done,
      question: task === 'draw' ? last?.text ?? '' : '',
      ...(task === 'draw' && !done ? { strokes: sheet.strokes } : {}),
      ...(task === 'describe' && !done ? { seen: last.strokes } : {}),
    };
  }
}

module.exports = { Chain };
