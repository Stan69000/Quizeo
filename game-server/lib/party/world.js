/** Le grand écran vivant: everybody draws creatures, which come alive on the big screen as soon as they are sent. No score. */

const crypto = require('node:crypto');
const { PartyGame } = require('./game');
const { Sheet } = require('./sheet');

const MINUTE_MS = 60_000;
/** Without a limit, the host ends the round: this only frees a forgotten room. */
const ENDLESS_MS = 60 * MINUTE_MS;
/** At the end, each drawing is shown alone, exactly as it was made. */
const PARADE_EACH_MS = 2600;
const PARADE_MS = 60_000;
const ENDING_MS = 10_000;
const MAX_CREATURES = 40;
const POKE_SPACING_MS = 400;
/** Jump, spin, grow: same order in game-server/public/party.js and src/components/party/WorldBoard.tsx. */
const TRICKS = 3;
/** `id` chooses the scenery and the way of moving, in src/components/party/WorldBoard.tsx, and the models offered by game-server/public/models.js. */
const PLACES = [
  { id: 'sea', text: 'Remplissez la mer', call: 'Dessine un animal marin', tip: 'Tourne sa tête vers la droite : il nagera dans ce sens.' },
  { id: 'forest', text: 'Peuplez la forêt des monstres', call: 'Dessine un gentil monstre', tip: 'Donne-lui des pieds : il va sauter partout.' },
  { id: 'space', text: 'Envahissez l’espace', call: 'Dessine un extraterrestre ou une fusée', tip: 'Il va flotter parmi les étoiles.' },
  { id: 'sky', text: 'Envahissez le ciel', call: 'Dessine un oiseau, un ballon ou un dragon', tip: 'Tourne sa tête vers la droite : il volera dans ce sens.' },
  { id: 'city', text: 'Animez la ville la nuit', call: 'Dessine une voiture, un bus ou un camion', tip: 'Tourne l’avant vers la droite : il roulera dans ce sens.' },
  { id: 'ice', text: 'Peuplez la banquise', call: 'Dessine un pingouin, un ours ou un phoque', tip: 'Il va glisser sur la glace.' },
  { id: 'castle', text: 'Hantez le château', call: 'Dessine un fantôme ou une bête de la nuit', tip: 'Il va apparaître et disparaître.' },
  { id: 'dance', text: 'Remplissez la piste de danse', call: 'Dessine quelqu’un qui danse', tip: 'Il va danser en rythme avec les autres.' },
];
/** Same choices as in src/components/party/WorldSettings.tsx. `minutes`: 0 for no limit. */
const CHOICES = { minutes: [4, 2, 6, 0], each: [5, 1, 3, 10], pace: ['normal', 'calm', 'wild'], parade: [true, false] };

/** What the host chose, or the first choice. No place chosen: a surprise. */
function cleanSettings(wanted) {
  const asked = wanted && typeof wanted === 'object' ? wanted : {};
  const places = Array.isArray(asked.places) ? PLACES.map((p) => p.id).filter((id) => asked.places.includes(id)) : [];
  const chosen = Object.entries(CHOICES).map(([key, values]) => [key, values.includes(asked[key]) ? asked[key] : values[0]]);
  return { places, ...Object.fromEntries(chosen) };
}

function shuffled(list) {
  const left = [...list];
  return list.map(() => left.splice(crypto.randomInt(left.length), 1)[0]);
}

class World extends PartyGame {
  constructor(room, kind, rules, rounds, draw, settings) {
    super(room, kind, rules, rounds, draw);
    this.settings = cleanSettings(settings);
    const { places } = this.settings;
    this.places = places.length ? PLACES.filter((p) => places.includes(p.id)) : shuffled(PLACES).slice(0, rounds);
    this.total = this.places.length;
  }

  blank() { return { sheet: new Sheet(), sent: 0, pokedAt: 0 }; }

  begin() {
    this.question = this.places[this.round - 1];
    this.creatures = [];
    // Before the new scenery: the big screen keeps the image of each creature by its number, and numbers start again.
    this.sendAll();
    this.enter('draw', this.settings.minutes * MINUTE_MS || ENDLESS_MS);
  }

  parade() { return !this.settings.parade ? 0 : Math.min(PARADE_EACH_MS, Math.floor(PARADE_MS / Math.max(1, this.creatures.length))); }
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

  canSend(entry) { return entry.sent < this.settings.each && this.creatures.length < MAX_CREATURES; }

  sendAll() { this.room.toHost('party_creature', { op: 'all', creatures: this.creatures }); }

  resumeHost() {
    if (this.round) this.sendAll();
    super.resumeHost();
  }

  team() { return { score: 0, best: 0 }; }
  common() { return { ...super.common(), together: this.team(), place: this.question?.id ?? null, endless: this.stage === 'draw' && !this.settings.minutes }; }

  forHost() { return { settings: this.settings, ...(this.stage === 'reveal' ? { parade: this.parade() } : {}) }; }

  forPlayer(player, entry) {
    if (this.stage !== 'draw') return { sent: entry.sent };
    return { question: this.question.call, tip: this.question.tip, sent: entry.sent, full: !this.canSend(entry), strokes: entry.sheet?.strokes ?? [] };
  }
}

module.exports = { World };
