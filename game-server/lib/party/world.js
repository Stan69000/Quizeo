/** Le grand écran vivant: everybody draws creatures, which come alive on the big screen as soon as they are sent. No score. */

const { PartyGame } = require('./game');
const { Sheet } = require('./sheet');

const DRAW_MS = 240_000;
/** At the end, each drawing is shown alone, exactly as it was made. */
const PARADE_EACH_MS = 2600;
const PARADE_MS = 60_000;
const ENDING_MS = 10_000;
const MAX_CREATURES = 40;
const MAX_EACH = 5;
const POKE_SPACING_MS = 400;
/** Jump, spin, grow: same order in game-server/public/party.js and src/components/party/WorldBoard.tsx. */
const TRICKS = 3;
/** `id` chooses the scenery and the way of moving, in src/components/party/WorldBoard.tsx. */
const PLACES = [
  { id: 'sea', text: 'Remplissez la mer', call: 'Dessine un animal marin', tip: 'Tourne sa tête vers la droite : il nagera dans ce sens.' },
  { id: 'forest', text: 'Peuplez la forêt des monstres', call: 'Dessine un gentil monstre', tip: 'Donne-lui des pieds : il va sauter partout.' },
  { id: 'space', text: 'Envahissez l’espace', call: 'Dessine un extraterrestre ou une fusée', tip: 'Il va flotter parmi les étoiles.' },
];

class World extends PartyGame {
  blank() { return { sheet: new Sheet(), sent: 0, pokedAt: 0 }; }

  begin() {
    this.question = PLACES[(this.round - 1) % PLACES.length];
    this.creatures = [];
    // Before the new scenery: the big screen keeps the image of each creature by its number, and numbers start again.
    this.sendAll();
    this.enter('draw', DRAW_MS);
  }

  parade() { return Math.min(PARADE_EACH_MS, Math.floor(PARADE_MS / Math.max(1, this.creatures.length))); }
  revealMs() { return this.parade() * this.creatures.length + ENDING_MS; }
  score() { for (const p of this.members) p.score = 1; }

  /** Nobody is ever done: the clock or the host ends the round. */
  asking() { return []; }

  receive(player, msg) {
    const entry = this.entry(player);
    if (msg.type === 'party_ink') { entry.sheet.apply(msg); return false; }
    if (msg.type === 'party_poke' && Number.isInteger(msg.trick) && msg.trick >= 0 && msg.trick < TRICKS && entry.sent && Date.now() - entry.pokedAt >= POKE_SPACING_MS) {
      entry.pokedAt = Date.now();
      this.room.toHost('party_creature', { op: 'poke', name: player.name, trick: msg.trick });
    }
    if (msg.type !== 'party_done' || !entry.sheet.strokes.length || !this.canSend(entry)) return false;
    const creature = { id: this.creatures.length, name: player.name, strokes: entry.sheet.strokes };
    this.creatures.push(creature);
    this.room.toHost('party_creature', { op: 'add', creature });
    entry.sent += 1;
    entry.sheet = new Sheet();
    return true;
  }

  canSend(entry) { return entry.sent < MAX_EACH && this.creatures.length < MAX_CREATURES; }

  sendAll() { this.room.toHost('party_creature', { op: 'all', creatures: this.creatures }); }

  resumeHost() {
    if (this.round) this.sendAll();
    super.resumeHost();
  }

  team() { return { score: 0, best: 0 }; }
  common() { return { ...super.common(), together: this.team(), place: this.question?.id ?? null }; }

  forHost() { return this.stage === 'reveal' ? { parade: this.parade() } : {}; }

  forPlayer(player, entry) {
    if (this.stage !== 'draw') return { sent: entry.sent };
    return { question: this.question.call, tip: this.question.tip, sent: entry.sent, full: !this.canSend(entry), strokes: entry.sheet?.strokes ?? [] };
  }
}

module.exports = { World };
