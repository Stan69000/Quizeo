/**
 * Synchro: tune (what this level is about) → play → reveal. Everybody taps on the same beats, and a team scores
 * by tapping at the same moment as each other, harder at each level. Same clock as L'orchestre.
 */

const { TeamGame } = require('./teams');

const CARD_MS = 9000;
const REVEAL_MS = 11_000;
/** Beats counted before the first tap, after a moment for the clocks to agree. */
const COUNT = 4;
const SETTLE_MS = 1200;
const TAIL_MS = 1200;
/** Up to this gap, nobody can hear the difference. Nothing left at the second one. */
const SAME_MS = 40;
const APART_MS = 240;
const MAX_WINDOW_MS = 300;
const PERFECT_MS = 60;
const TEAM_SIZE = 4;
const MAX_TEAMS = 4;

/** `beats`: "x" seen and heard, "o" in the dark, "." a rest. `to`: tempo at the end. `step`: in beats. */
const LEVELS = [
  { text: 'Échauffement', tip: 'Touchez vos téléphones à chaque battement.', bpm: 76, beats: 'xxxxxxxx' },
  { text: 'Plus vite', tip: 'Même chose, mais ça va filer.', bpm: 116, beats: 'xxxxxxxxxxxx' },
  { text: 'Dans le noir', tip: 'Le signal disparaît après quatre battements. Continuez au même rythme !', bpm: 84, beats: 'xxxxoooooo' },
  { text: 'À trous', tip: 'Certains battements sautent : ne touchez rien pendant les silences.', bpm: 100, beats: 'xxx.xx.xxx.xx.x' },
  { text: 'Ça accélère', tip: 'Doucement au début, et de plus en plus vite.', bpm: 76, to: 150, beats: 'xxxxxxxxxxxxxxxx' },
  { text: 'Long silence', tip: 'Trois battements, puis plus rien. Écoutez-vous les uns les autres.', bpm: 88, beats: 'xxxoooooooo' },
  { text: 'À contretemps', tip: 'Un rythme qui boite : laissez-vous porter.', bpm: 104, step: 0.5, beats: 'x..x..x.x..x..x.x..x..x.' },
  { text: 'Le grand final', tip: 'Ça accélère, puis tout s’éteint. Restez ensemble !', bpm: 88, to: 140, beats: 'xxxxxxxxoooooooo' },
].map(({ text, tip, bpm, to = bpm, step = 1, beats }, i) => {
  const beat = 60_000 / bpm;
  const lead = SETTLE_MS + COUNT * beat;
  const notes = [];
  let at = lead;
  [...beats].forEach((kind, n) => {
    if (kind !== '.') notes.push({ at: Math.round(at), seen: kind === 'x' });
    at += (step * 60_000) / (bpm + ((to - bpm) * n) / (beats.length - 1));
  });
  const closest = Math.min(...notes.slice(1).map((n, k) => n.at - notes[k].at));
  return { text, tip, level: i + 1, best: 600 + 200 * i, beat, notes, window: Math.min(MAX_WINDOW_MS, Math.floor(closest / 2) - 1), ms: Math.round(notes.at(-1).at + TAIL_MS) };
});

const average = (list) => list.reduce((a, b) => a + b, 0) / list.length;

class Sync extends TeamGame {
  constructor(...args) {
    super(...args);
    this.possible = 0;
  }

  groupCount(count) { return count < 4 ? 1 : Math.min(MAX_TEAMS, Math.max(2, Math.ceil(count / TEAM_SIZE))); }

  blank() { return { hits: new Map(), gap: null }; }

  /** From the first level to the last one, whatever the number of rounds. */
  begin() {
    this.question = LEVELS[Math.round(((this.round - 1) * (LEVELS.length - 1)) / Math.max(1, this.total - 1))];
    this.enter('tune', CARD_MS);
  }

  next() {
    if (this.stage === 'tune') this.enter('play', this.question.ms);
    else this.reveal();
  }

  /** Each tap is compared with the others' in the team, or with the beat for whoever is alone. */
  score() {
    const { notes, best } = this.question;
    this.possible += best;
    this.results = this.scores.map((_, team) => {
      // Those who left or never touched their phone do not count against the others.
      const played = this.mates(team).map((p) => this.entry(p)).filter((e) => e.hits.size);
      const quality = [];
      for (const entry of played) {
        const gaps = [];
        notes.forEach((_note, i) => {
          if (!entry.hits.has(i)) { quality.push(0); return; }
          const others = played.filter((e) => e !== entry && e.hits.has(i)).map((e) => e.hits.get(i));
          const gap = Math.abs(entry.hits.get(i) - (others.length ? average(others) : 0));
          gaps.push(gap);
          quality.push(Math.min(1, Math.max(0, (APART_MS - gap) / (APART_MS - SAME_MS))));
        });
        entry.gap = Math.round(average(gaps));
      }
      const gain = quality.length ? Math.round((best * average(quality)) / 10) * 10 : 0;
      return { gain, gap: played.length ? Math.round(average(played.map((e) => e.gap))) : null };
    });
    this.award(this.results.map((r) => r.gain));
  }

  revealMs() { return REVEAL_MS; }
  asking() { return []; }

  /** `off`: how late the phone was touched, in milliseconds. */
  receive(player, msg) {
    if (msg.type === 'party_clock') { this.room.tell(player, 'party_clock', this.clock(msg)); return false; }
    if (msg.type !== 'party_hit' || this.stage !== 'play') return false;
    const { hits } = this.entry(player);
    const { note, off } = msg;
    const expected = Number.isInteger(note) ? this.question.notes[note] : null;
    if (!expected || hits.has(note) || !Number.isFinite(off) || Math.abs(off) > this.question.window) return false;
    // A phone cannot claim beats that are still to come.
    if (this.durationMs - this.remaining() < expected.at - 1000) return false;
    hits.set(note, off);
    this.room.toHost('party_hit', { name: player.name, note, perfect: Math.abs(off) <= PERFECT_MS, off });
    return false;
  }

  clock({ at }) { return { at: Number.isFinite(at) ? at : 0, left: this.remaining() }; }
  hostClock(msg) { this.room.toHost('party_clock', this.clock(msg)); }

  /** Replaced by nothing when there are several teams. */
  team() { return { score: this.scores[0], best: this.possible }; }

  common() {
    const { tip = '', level = 0, beat = 0, notes = [] } = this.question ?? {};
    return { ...super.common(), tip, level, beat, notes, ...(this.team ? { together: this.team() } : {}) };
  }

  forHost() { return { squads: this.squads((team) => (this.stage === 'reveal' ? this.results[team] : {})) }; }

  forPlayer(player, { hits, gap }) {
    const team = this.teamOf.get(player);
    return {
      team: this.groups > 1 ? team ?? null : null, mates: this.mates(team).filter((p) => p !== player).map((p) => p.name),
      hits: [...hits.keys()], window: this.question.window, perfect: PERFECT_MS, gap,
    };
  }
}

module.exports = { Sync, LEVELS };
