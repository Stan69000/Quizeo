/**
 * One teasing line per round, shown on every screen after the answer.
 *
 * Nobody's gender is known, so no line may agree with the player. Teasing goes
 * to whoever does well or trails far behind, never twice in a row to the same person.
 */

const FAR_AHEAD = 2500;
const FAR_BEHIND = 3000;
const NECK_AND_NECK = 150;
const LIGHTNING_MS = 1500;
const STREAK = 3;
const CLIMB = 2;
/** Too early to tease about the ranking. */
const WARM_UP = 3;

const seconds = (ms) => (ms / 1000).toLocaleString('fr', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const LINES = {
  nobody: () => ['Personne ? Même pas un petit doute ?', 'Grand silence dans la salle…', 'Celle-là, on va dire qu’elle ne compte pas. (Si, elle compte.)', 'Zéro bonne réponse. La chanson est vexée.'],
  everybody: () => ['Tout le monde a trouvé : trop facile !', 'Carton plein ! On corse un peu ?', 'Un sans-faute général. Vous trichez tous ensemble ?'],
  takesLead: ({ name }) => [`${name} prend la tête !`, `Changement de leader : place à ${name} !`, `${name} double tout le monde. Attention derrière !`],
  ahead: ({ name }) => [`Bravo, ${name} a pris de l’avance !`, `Quelqu’un pour rattraper ${name} ?`, `${name} joue dans une autre catégorie.`, `${name} pourrait presque aller chercher à boire.`],
  behind: ({ name }) => [`${name} est à la bourre !`, `${name}, la partie a commencé, tu sais ?`, `On envoie une carte postale à ${name}, tout là-bas ?`, `${name} garde ses forces pour la fin. Enfin, on espère.`],
  only: ({ name }) => [`Une seule bonne réponse, et c’est ${name} !`, `${name} contre le reste du monde.`, `Merci ${name}, l’honneur est sauf.`],
  lightning: ({ name, ms }) => [`${name} a répondu en ${seconds(ms)} s. Louche…`, `${seconds(ms)} s pour ${name} : c’est de la télépathie.`, `${name} dégaine en ${seconds(ms)} s !`],
  streak: ({ name, n }) => [`${name} enchaîne : ${n} bonnes réponses de suite !`, `${n} à la suite pour ${name}. Qui l’arrête ?`],
  streakOver: ({ name, n }) => [`Fin de série pour ${name}, après ${n} bonnes réponses.`, `${name} redescend sur terre.`],
  climbs: ({ name, n }) => [`${name} gagne ${n} places d’un coup !`, `Quelle remontée, ${name} !`],
  duel: ({ name, other }) => [`${name} et ${other} se tiennent dans un mouchoir de poche !`, `${name}, ${other} : ça chauffe tout en haut !`],
};

/**
 * @param players ranked after the round: { name, score, correct, tried, ms, streak, lost, alive }, `lost` being the length of the streak just broken
 * @param before names ranked before the round
 */
function candidates(players, before, round) {
  const played = players.filter((p) => p.tried);
  const right = played.filter((p) => p.correct);
  const several = players.length > 1;
  const found = [];
  const add = (kind, weight, data = {}) => found.push({ kind, weight, data });

  if (played.length > 1 && right.length === 0) add('nobody', 5);
  if (played.length > 2 && right.length === played.length) add('everybody', 4);
  if (played.length > 2 && right.length === 1) add('only', 6, right[0]);
  for (const p of right) {
    if (p.ms < LIGHTNING_MS) add('lightning', 4, p);
    if (p.streak >= STREAK) add('streak', 2, { name: p.name, n: p.streak });
  }
  for (const p of players) if (p.lost >= STREAK) add('streakOver', 4, { name: p.name, n: p.lost });
  if (!several || round < WARM_UP) return found;

  const [first, second] = players;
  const last = players.at(-1);
  const gap = first.score - second.score;
  if (first.name !== before[0] && gap > 0) add('takesLead', 8, first);
  if (gap >= FAR_AHEAD) add('ahead', 4, first);
  if (gap <= NECK_AND_NECK && first.score > 0) add('duel', 4, { name: first.name, other: second.name });
  if (last.alive && first.score - last.score >= FAR_BEHIND) add('behind', 4, last);
  players.forEach((p, i) => {
    const climbed = before.indexOf(p.name) - i;
    if (i > 0 && climbed >= CLIMB) add('climbs', 5, { name: p.name, n: climbed });
  });
  return found;
}

/** Remembers what was said in one room. */
function createJibes(random = Math.random) {
  let lastKind = '';
  let lastName = '';
  const said = new Set();

  return function jibe(players, before, round) {
    const pool = candidates(players, before, round).filter(({ kind, data }) => kind !== lastKind && (!data.name || data.name !== lastName));
    let ticket = random() * pool.reduce((sum, c) => sum + c.weight, 0);
    const chosen = pool.find((c) => (ticket -= c.weight) < 0);
    if (!chosen) { lastKind = ''; lastName = ''; return null; }
    const lines = LINES[chosen.kind](chosen.data);
    const fresh = lines.map((_, i) => i).filter((i) => !said.has(`${chosen.kind}${i}`));
    if (fresh.length === 0) lines.forEach((_, i) => said.delete(`${chosen.kind}${i}`));
    const choices = fresh.length ? fresh : lines.map((_, i) => i);
    const line = choices[Math.floor(random() * choices.length)];
    said.add(`${chosen.kind}${line}`);
    lastKind = chosen.kind;
    lastName = chosen.data.name ?? '';
    return lines[line];
  };
}

module.exports = { createJibes, candidates };
