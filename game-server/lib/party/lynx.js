/** L'œil de lynx: look → vote → reveal. A picture full of things, then a question about it once it is gone. */

const crypto = require('node:crypto');
const { Photo } = require('./photo');
const { shuffle } = require('./text');

const LOOK_MS = 10_000;
const VOTE_MS = 20_000;
/** Drawn in src/components/party/LynxScene.tsx: one thing, several. */
const KINDS = {
  cat: ['Un chat', 'chats', 'le chat'], balloon: ['Un ballon', 'ballons', 'le ballon'], flower: ['Une fleur', 'fleurs', 'la fleur'], car: ['Une voiture', 'voitures', 'la voiture'],
  umbrella: ['Un parapluie', 'parapluies', 'le parapluie'], fish: ['Un poisson', 'poissons', 'le poisson'], bird: ['Un oiseau', 'oiseaux', 'l’oiseau'], house: ['Une maison', 'maisons', 'la maison'],
  mushroom: ['Un champignon', 'champignons', 'le champignon'], kite: ['Un cerf-volant', 'cerfs-volants', 'le cerf-volant'], gift: ['Un cadeau', 'cadeaux', 'le cadeau'], boat: ['Un bateau', 'bateaux', 'le bateau'],
};
const COLOURS = { red: ['Rouge', 'rouges'], blue: ['Bleu', 'bleues'], yellow: ['Jaune', 'jaunes'], green: ['Vert', 'vertes'], purple: ['Violet', 'violettes'], orange: ['Orange', 'orange'] };
const COLUMNS = 6;
const ROWS = 3;
const ASKS = ['count', 'colour', 'missing', 'tint'];

const between = (min, max) => crypto.randomInt(min, max + 1);
const oneOf = (list) => list[crypto.randomInt(list.length)];

/** Four numbers in order, the right one anywhere among them. */
function around(n) {
  const first = Math.max(0, n - between(0, 3));
  return [0, 1, 2, 3].map((i) => first + i).map(String);
}

/** More and more things as the rounds go by. `mark`: those the answer is about. */
function makeScene(round, ask) {
  const kinds = shuffle(Object.keys(KINDS));
  const shown = kinds.slice(0, Math.min(8, 5 + Math.floor(round / 2)));
  const [many, single, ...rest] = shown;
  const total = Math.min(COLUMNS * ROWS, 9 + round);
  const list = [single, ...Array(between(2, 5)).fill(many), ...rest];
  while (list.length < total) list.push(oneOf(rest));
  const cells = shuffle(Array.from({ length: COLUMNS * ROWS }, (_, i) => i));
  const items = list.map((kind, i) => ({
    kind, colour: oneOf(Object.keys(COLOURS)), flip: Math.random() < 0.5,
    x: Math.round((((cells[i] % COLUMNS) + 0.5) * 1600) / COLUMNS + between(-24, 24)), y: Math.round(((Math.floor(cells[i] / COLUMNS) + 0.5) * 840) / ROWS + between(-20, 20)),
  }));
  const which = (keep) => items.flatMap((item, i) => (keep(item) ? [i] : []));

  if (ask === 'colour') {
    const { colour } = items[0];
    const others = shuffle(Object.keys(COLOURS).filter((c) => c !== colour)).slice(0, 3);
    return { items, mark: [0], text: `De quelle couleur était ${KINDS[single][2]} ?`, truth: COLOURS[colour][0], choices: shuffle([colour, ...others]).map((c) => COLOURS[c][0]) };
  }
  if (ask === 'missing') {
    const truth = KINDS[kinds.at(-1)][0];
    return { items, mark: [], text: 'Qu’est-ce qui n’était pas dans le dessin ?', truth, choices: shuffle([truth, ...shuffle(shown).slice(0, 3).map((k) => KINDS[k][0])]) };
  }
  if (ask === 'tint') {
    const tint = oneOf(items).colour;
    const mark = which((i) => i.colour === tint);
    return { items, mark, text: `Combien de choses ${COLOURS[tint][1]} y avait-il ?`, truth: String(mark.length), choices: around(mark.length) };
  }
  const mark = which((i) => i.kind === many);
  return { items, mark, text: `Combien de ${KINDS[many][1]} y avait-il ?`, truth: String(mark.length), choices: around(mark.length) };
}

class Lynx extends Photo {
  /** No picture to load ahead. */
  start() { this.enter('intro', 60_000); }

  begin() {
    // Every kind of question before the same one comes back.
    if (!this.asks?.length) this.asks = shuffle(ASKS);
    this.scene = makeScene(this.round, this.asks.pop());
    this.question = { text: this.scene.text, truth: this.scene.truth };
    this.options = this.scene.choices.map((text) => ({ text, voters: [] }));
    this.enter('look', LOOK_MS);
  }

  next() {
    if (this.stage === 'look') this.enter('vote', VOTE_MS);
    else this.reveal();
  }

  asking() { return this.stage === 'vote' ? this.active() : []; }
  receive(player, msg) { return this.stage === 'vote' && super.receive(player, msg); }

  /** Nobody knows the question while looking. */
  choices() { return this.stage === 'look' ? [] : super.choices(); }
  common() { return { ...super.common(), ...(this.stage === 'look' ? { question: 'Regardez bien, tout va disparaître !' } : {}) }; }

  forHost() {
    const seen = this.stage !== 'vote';
    return { ...super.forHost(), scene: seen ? { items: this.scene.items, mark: this.stage === 'reveal' ? this.scene.mark : [] } : null };
  }
}

module.exports = { Lynx, makeScene, KINDS, COLOURS };
