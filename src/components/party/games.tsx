/** The games of an evening: names, rules, number of players and drawings. */

import { ReactNode } from 'react';
import { PartyGameId } from '../../types';
import { shuffle } from '../../lib/quiz';

export type GameId = 'blind' | PartyGameId;

export const MOODS = ['Musique et rythme', 'Dessin', 'Bluff', 'Défis', 'Entre nous', 'À voix haute'] as const;
export type Mood = typeof MOODS[number];

export interface GameInfo {
  name: string;
  line: string;
  rules: string[];
  min: number;
  max: number;
  minutes: number;
  /** Same choices as in game-server/lib/party.js. */
  rounds: number[];
  mood: Mood;
  /** What changes for two players, or three at most in teams. Same in game-server/public/party.js. */
  duo?: string;
}

export const GAMES: Record<GameId, GameInfo> = {
  blind: {
    name: 'Blind test', line: 'Reconnais la chanson avant les autres', mood: 'Musique et rythme', min: 1, max: 100, minutes: 15, rounds: [],
    rules: ['Une chanson démarre sur le grand écran.', 'Chacun répond ou buzze sur son téléphone.', 'Plus tu es rapide, plus tu marques.'],
  },
  bluff: {
    name: 'Le Bluff', line: 'Invente une fausse réponse, piège les autres', mood: 'Bluff', min: 2, max: 12, minutes: 10, rounds: [4, 6, 8],
    rules: ['Une question insolite s’affiche.', 'Chacun invente une fausse réponse crédible.', 'Trouve la vraie, et marque aussi si on croit la tienne.'],
  },
  who: {
    name: 'Qui de nous ?', line: 'Votez en secret, puis découvrez le résultat', mood: 'Entre nous', duo: 'À deux, vous gagnez ensemble : votez pour la même personne.', min: 2, max: 30, minutes: 5, rounds: [6, 10, 15],
    rules: ['Une question s’affiche : « Qui parle le plus en dormant ? »', 'Chacun vote en secret sur son téléphone, même pour soi.', 'Tu marques si tu as voté comme le plus grand nombre.'],
  },
  draw: {
    name: 'Dessine et devine', line: 'Dessine sur ton téléphone, les autres devinent', mood: 'Dessin', min: 2, max: 12, minutes: 10, rounds: [1, 2, 3],
    rules: ['Chacun son tour, on choisit un mot et on le dessine.', 'Les autres tapent ce qu’ils voient sur le grand écran.', 'Plus on trouve vite, plus on marque. Le dessinateur aussi.'],
  },
  number: {
    name: 'Le bon chiffre', line: 'Donne un nombre, le plus proche gagne', mood: 'Défis', min: 2, max: 30, minutes: 6, rounds: [5, 8, 12],
    rules: ['Une question dont la réponse est un nombre s’affiche.', 'Chacun tape son estimation en secret.', 'Les plus proches marquent, avec un bonus pour la réponse exacte.'],
  },
  photo: {
    name: 'Photo mystère', line: 'Reconnais la photo avant tout le monde', mood: 'Défis', min: 2, max: 30, minutes: 5, rounds: [6, 10, 15],
    rules: ['Une photo s’affiche, vue de beaucoup trop près.', 'Elle recule peu à peu : choisis ta réponse sur ton téléphone.', 'Une seule chance, et plus tu es rapide, plus tu marques.'],
  },
  together: {
    name: 'Tous ensemble', line: 'Donnez la même réponse sans vous parler', mood: 'Entre nous', min: 2, max: 30, minutes: 5, rounds: [5, 8, 12],
    rules: ['Une question toute simple s’affiche : « Un fruit rouge ? »', 'Écris la réponse que les autres vont écrire aussi.', 'Plus vous êtes d’accord, plus l’équipe marque. Personne ne perd.'],
  },
  chain: {
    name: 'Le téléphone dessiné', line: 'Une phrase, un dessin, une phrase… et tout se déforme', mood: 'Dessin', duo: 'À deux, Quizeo écrit les phrases de départ.', min: 2, max: 12, minutes: 10, rounds: [1, 2, 3],
    rules: ['Chacun écrit une phrase drôle, un autre la dessine.', 'Le suivant décrit le dessin, sans avoir vu la phrase, et ainsi de suite.', 'À la fin, l’écran raconte chaque histoire. Personne ne perd.'],
  },
  world: {
    name: 'Le grand écran vivant', line: 'Tes dessins prennent vie sur la télé', mood: 'Dessin', min: 2, max: 20, minutes: 10, rounds: [1, 2, 3],
    rules: ['Dessine une créature sur ton téléphone.', 'Envoie-la : elle nage, vole ou danse aussitôt ici.', 'Fais-la bouger, puis dessine la suivante.'],
  },
  band: {
    name: 'L’orchestre', line: 'Chaque téléphone devient un instrument', mood: 'Musique et rythme', min: 2, max: 12, minutes: 4, rounds: [1, 3, 5],
    rules: ['Chacun reçoit un instrument sur son téléphone : montez le son.', 'Touche l’écran quand la boule entre dans le cercle.', 'Si tu joues juste, ton instrument s’entend ici. Sinon, il se tait.'],
  },
  sync: {
    name: 'Synchro', line: 'Tapez tous exactement au même moment', mood: 'Musique et rythme', min: 2, max: 16, minutes: 5, rounds: [3, 5, 8],
    rules: ['Suis le rythme et touche ton téléphone à chaque battement.', 'Plus ton équipe tape en même temps, plus elle marque.', 'Chaque niveau est plus dur : plus vite, à trous, puis dans le noir.'],
  },
  spy: {
    name: 'L’imposteur', line: 'L’un de vous a un autre mot, et ne le sait pas', mood: 'Bluff', min: 3, max: 12, minutes: 12, rounds: [2, 3, 5],
    rules: ['Vous recevez tous le même mot secret, sauf un joueur qui a un mot proche.', 'Chacun son tour, donnez un indice à voix haute sans dire le mot.', 'Votez contre l’imposteur. S’il est pris, il peut encore deviner votre mot.'],
  },
  dial: {
    name: 'Le curseur', line: 'Un indice, une échelle : visez au même endroit', mood: 'Entre nous', duo: 'À deux, vous gagnez ensemble : chacun son tour donne l’indice.', min: 2, max: 16, minutes: 10, rounds: [4, 6, 8],
    rules: ['Un joueur voit une cible cachée entre deux extrêmes, comme froid et chaud.', 'Il donne un indice : « Un café oublié ».', 'Les autres placent leur curseur. Plus c’est près, plus tout le monde marque.'],
  },
  taboo: {
    name: 'Sans le dire', line: 'Fais deviner sans les mots interdits', mood: 'À voix haute', duo: 'À deux ou trois, vous jouez ensemble contre le chrono.', min: 2, max: 16, minutes: 10, rounds: [2, 3, 4],
    rules: ['Fais deviner un maximum de mots à ton équipe en une minute.', 'Quatre mots sont interdits à chaque carte.', 'L’équipe adverse voit la carte, et buzze à la moindre faute.'],
  },
  mime: {
    name: 'Dis, mot, mime', line: 'Les mêmes cartes : racontées, puis mimées', mood: 'À voix haute', duo: 'À deux ou trois, vous jouez ensemble : plus les cartes partent vite, plus elles rapportent.', min: 2, max: 16, minutes: 15, rounds: [12, 18, 24],
    rules: ['Écrivez des cartes : un personnage, un métier, un animal…', 'Faites-les deviner à votre équipe : en parlant, puis en un seul mot, puis en mimant.', 'Ce sont toujours les mêmes cartes : retenez-les !'],
  },
  list: {
    name: 'Le petit bac', line: 'Une lettre, cinq catégories, zéro pitié', mood: 'Défis', min: 2, max: 12, minutes: 10, rounds: [2, 3, 5],
    rules: ['Une lettre tombe : trouve une réponse pour chaque catégorie.', 'Le premier qui finit ne laisse que 15 secondes aux autres.', 'Le groupe juge les réponses. Une idée que tu es seul à avoir vaut double.'],
  },
  wolf: {
    name: 'La nuit des loups', line: 'Un rôle secret, une nuit, un seul vote', mood: 'Bluff', min: 4, max: 16, minutes: 7, rounds: [1, 2, 3],
    rules: ['Chacun reçoit un rôle secret : loup, voyante, voleur…', 'La nuit, tout le monde touche un prénom. Des rôles peuvent changer de main !', 'Au matin, discutez, puis votez. Le village gagne si un loup est désigné.'],
  },
  lie: {
    name: 'Deux vrais, un faux', line: 'Trois choses sur toi, une seule est fausse', mood: 'Entre nous', min: 2, max: 12, minutes: 8, rounds: [1, 2, 3],
    rules: ['Écris deux choses vraies sur toi, et une fausse.', 'Les autres cherchent la fausse.', 'Tu marques en la trouvant, et chaque fois que la tienne passe.'],
  },
  bomb: {
    name: 'La patate chaude', line: 'Trouve un mot et passe-la avant l’explosion', mood: 'Défis', min: 2, max: 16, minutes: 4, rounds: [3, 5, 8],
    rules: ['Un thème s’affiche : « Des choses rouges ».', 'Quand tu as la patate, dis une idée à voix haute, puis passe-la.', 'Elle explose sans prévenir : ne la garde pas !'],
  },
  race: {
    name: 'La course folle', line: 'Tapote pour courir, saute les barrières', mood: 'Défis', min: 2, max: 16, minutes: 4, rounds: [1, 3, 5],
    rules: ['Chacun reçoit un drôle de coureur, prêt à partir ici.', 'Tapotez « Courir » le plus vite possible.', 'Devant une barrière, touchez « Saute ! », sinon il trébuche.'],
  },
  steal: {
    name: 'Le voleur de trésor', line: 'Partage, garde ou vol : à qui se fier ?', mood: 'Bluff', min: 2, max: 12, minutes: 6, rounds: [5, 8, 12],
    rules: ['Un coffre s’ouvre, et tout le monde choisit en secret.', 'Prends ta part, monte la garde, ou vole la part de quelqu’un.', 'Un voleur surpris par un garde perd 200 points !'],
  },
  crazy: {
    name: 'Vrai ou fou ?', line: 'Une idée bizarre : combien tu paries ?', mood: 'Défis', min: 2, max: 30, minutes: 7, rounds: [6, 10, 15],
    rules: ['Une affirmation bizarre s’affiche.', 'Choisis ta mise, puis dis si c’est vrai ou faux.', 'Tu gagnes ta mise, ou tu la perds.'],
  },
  lynx: {
    name: 'L’œil de lynx', line: 'Dix secondes pour tout retenir', mood: 'Défis', min: 2, max: 30, minutes: 4, rounds: [4, 6, 10],
    rules: ['Un dessin plein de détails s’affiche dix secondes.', 'Il disparaît, et une question arrive.', 'Réponds de mémoire : le plus rapide marque plus.'],
  },
  spark: {
    name: 'Le grand huit', line: 'Touche l’étincelle avant qu’elle te brûle', mood: 'Défis', min: 2, max: 16, minutes: 4, rounds: [1, 3, 5],
    rules: ['Une étincelle saute de téléphone en téléphone.', 'Touche ton écran dès qu’elle arrive chez toi, jamais avant.', 'Elle va de plus en plus vite. Le dernier à bord gagne !'],
  },
  monster: {
    name: 'Le monstre à plusieurs', line: 'Une tête, un ventre, des jambes : trois artistes', mood: 'Dessin', min: 2, max: 12, minutes: 5, rounds: [1, 2, 3],
    rules: ['Dessine une tête, puis un ventre, puis des jambes.', 'À chaque fois pour un monstre différent, sans voir le reste.', 'L’écran les assemble et les fait danser. Personne ne perd.'],
  },
  sport: {
    name: 'Défis sportifs', line: 'Squats, équilibre, 1, 2, 3, soleil : on bouge !', mood: 'Défis', min: 2, max: 12, minutes: 5, rounds: [4, 6, 8],
    rules: ['Tout le monde relève le défi en même temps, devant la télé.', 'Le téléphone dans la main sent les mouvements. Une tablette se pose : on la touche à chaque geste.', 'Faites de la place autour de vous, et chacun va à son rythme.'],
  },
  tale: {
    name: 'Spécial Disney', line: 'Des questions pour tous, et pour les vrais fans', mood: 'Défis', min: 2, max: 30, minutes: 6, rounds: [6, 9, 15],
    rules: ['Une question sur un film s’affiche, avec quatre réponses.', 'Une facile, une moyenne, une pour les vrais fans, et on recommence.', 'Après chaque réponse, une idée à découvrir : un conte, un film, un pays…'],
  },
  chief: {
    name: 'Le chef d’orchestre secret', line: 'Tous copient quelqu’un, mais qui ?', mood: 'Entre nous', min: 4, max: 16, minutes: 8, rounds: [2, 4, 6],
    rules: ['Un chef secret lance des gestes, et tout le monde le copie.', 'L’enquêteur regarde et cherche qui mène la danse.', 'S’il ne trouve pas, le chef gagne.'],
  },
};
export const GAME_IDS = Object.keys(GAMES) as GameId[];

const ROUNDS_LABEL: Partial<Record<GameId, string>> = { draw: 'Tours par joueur', chain: 'Parties', world: 'Décors', band: 'Morceaux', sync: 'Niveaux',
  spy: 'Manches', dial: 'Manches', taboo: 'Tours par équipe', mime: 'Cartes', list: 'Lettres', wolf: 'Nuits', lie: 'Tours par joueur', bomb: 'Manches',
  race: 'Courses', steal: 'Coffres', lynx: 'Dessins', sport: 'Défis', spark: 'Tours', monster: 'Tours', chief: 'Manches',
};
export const roundsLabel = (id: GameId) => ROUNDS_LABEL[id] ?? 'Questions';

/** One turn each is already long, and so is one story each. */
const LONG: GameId[] = ['draw', 'chain', 'wolf', 'lie', 'monster'];
export const defaultRounds = (id: GameId) => GAMES[id].rounds[LONG.includes(id) ? 0 : 1];

/** Games that need no big screen: the phones can show everything. Same list in game-server/lib/party.js. */
const PHONE_GAMES: GameId[] = ['bluff', 'who', 'number', 'together', 'spy', 'dial', 'taboo', 'mime', 'list', 'wolf', 'lie', 'bomb', 'steal', 'crazy', 'tale', 'chief'];
export const onPhones = (id: GameId) => PHONE_GAMES.includes(id);
/** All of them, or those that can be played without a big screen. */
export const gamesFor = (phones: boolean) => (phones ? GAME_IDS.filter(onPhones) : GAME_IDS);

/** Games that made-up players can play. Same list in game-server/lib/bots.js. */
const BOT_GAMES: GameId[] = ['blind', 'bluff', 'who', 'number', 'photo', 'world', 'race', 'steal', 'crazy', 'lynx', 'spark', 'monster', 'tale'];
export const withBots = (id: GameId) => BOT_GAMES.includes(id);
export const MAX_BOTS = 8;

const canPlay = (id: GameId, players: number, bots: number) => !missing(id, players, bots);

/** Why this game cannot start, or nothing. */
export function missing(id: GameId, players: number, bots: number): string {
  if (bots && !withBots(id)) return 'Les robots ne savent pas jouer à ce jeu';
  if (bots && bots === players) return 'Il faut au moins un vrai joueur';
  const { min, max } = GAMES[id];
  if (players < min) return `Il faut au moins ${min} joueur${min > 1 ? 's' : ''}`;
  return players > max ? `${max} joueurs au plus` : '';
}

/** Three games: about half an hour, and room for one more. */
export const surpriseEvening = (players: number, bots: number, phones: boolean): GameId[] => shuffle(gamesFor(phones).filter((id) => canPlay(id, players, bots))).slice(0, 3);

/** The game played the least so far, and never the same twice in a row when there is a choice. */
export function suggestNext(played: string[], players: number, bots: number, phones: boolean): GameId {
  const times = (id: GameId) => played.filter((name) => name === GAMES[id].name).length + (GAMES[id].name === played[played.length - 1] ? 100 : 0);
  return gamesFor(phones).filter((id) => canPlay(id, players, bots)).sort((a, b) => times(a) - times(b))[0] ?? (phones ? 'bluff' : 'blind');
}

const line = { fill: 'none', stroke: '#2b0a2f', strokeWidth: 5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const shape = { ...line, fill: '#fff' };
const ART: Record<string, ReactNode> = {
  blind: <><circle cx="50" cy="50" r="42" fill="#2b0a2f" /><circle cx="50" cy="50" r="31" fill="none" stroke="#5b2a61" strokeWidth="2" /><circle cx="50" cy="50" r="17" fill="#fff" /><circle cx="50" cy="50" r="4" fill="#2b0a2f" /></>,
  bluff: <><path d="M10 26q40-18 80 0v24q-6 38-40 42Q16 88 10 50z" {...shape} /><path d="M26 44q9-9 18 0M56 44q9-9 18 0M32 64q18 16 36 0" {...line} /></>,
  who: <><circle cx="30" cy="36" r="14" {...shape} /><circle cx="70" cy="36" r="14" {...shape} /><path d="M8 88V76q0-16 22-16t20 16q0-16 20-16t22 16v12z" {...shape} /></>,
  draw: <><path d="M12 82q14-40 32-16t30-24" {...line} strokeWidth={7} /><path d="M58 52 82 16l11 8-25 35-14 6z" {...shape} /></>,
  number: <><circle cx="50" cy="50" r="40" {...shape} /><circle cx="50" cy="50" r="24" {...line} /><circle cx="50" cy="50" r="8" fill="#2b0a2f" /></>,
  together: <><path d="M50 88 16 54Q2 34 18 20q18-12 32 8 14-20 32-8 16 14 2 34z" {...shape} /><path d="M32 50q8 12 18 12t18-12M36 36v2M64 36v2" {...line} /></>,
  chain: <><path d="M10 14h52v36H34L20 62V50H10z" {...shape} /><path d="M22 27h28M22 38h18" {...line} /><path d="M46 60h44v30H46z" {...shape} /><path d="M53 82q8-18 15-6t15-9" {...line} /></>,
  world: <><path d="M10 14h80v58H10zM36 88h28" {...shape} /><path d="M28 43q16-20 36 0-20 20-36 0l-8-9v18zM55 40v1" {...line} /></>,
  band: <><path d="M36 74V24l44-10v50" {...line} strokeWidth={7} /><ellipse cx="26" cy="76" rx="13" ry="10" {...shape} /><ellipse cx="70" cy="66" rx="13" ry="10" {...shape} /></>,
  sync: <><circle cx="50" cy="50" r="17" {...shape} /><circle cx="50" cy="50" r="30" {...line} strokeDasharray="14 10" /><circle cx="50" cy="50" r="43" {...line} /></>,
  spy: <><circle cx="50" cy="40" r="24" {...shape} /><path d="M14 34h72M28 32q2-24 22-24t22 24" {...shape} /><path d="M33 44h34M42 44v3M58 44v3" {...line} strokeWidth={7} /><path d="M16 92q4-26 34-26t34 26z" {...shape} /></>,
  dial: <><path d="M8 74a42 42 0 0 1 84 0z" {...shape} /><path d="M50 74 68 42M26 52l5 4M50 40v6" {...line} /><circle cx="50" cy="74" r="7" fill="#2b0a2f" /></>,
  taboo: <><path d="M12 16h76v50H52L34 84V66H12z" {...shape} /><path d="M36 30l28 22M64 30 36 52" {...line} strokeWidth={7} /></>,
  mime: <><circle cx="50" cy="20" r="12" {...shape} /><path d="M50 34v28M50 42 24 28l-8-14M50 42l26 4 10-16M50 62 30 90M50 62l22 26" {...line} strokeWidth={7} /></>,
  list: <><path d="M20 10h60v80H20z" {...shape} /><path d="M32 30h4M46 30h22M32 48h4M46 48h22M32 66h4M46 66h14" {...line} /></>,
  wolf: <><path d="M16 10l18 16h32l18-16v42L62 78 50 92 38 78 16 52z" {...shape} /><path d="M34 48l8 5M66 48l-8 5M44 74h12" {...line} /></>,
  lie: <><path d="M8 24h84v20H8zM8 54h84v20H8z" {...shape} /><path d="M18 34l5 5 9-10M18 59l11 10M29 59 18 69M44 34h36M44 64h36" {...line} strokeWidth={4} /></>,
  bomb: <><circle cx="44" cy="58" r="32" {...shape} /><path d="M66 34l10-10q8-8 14 2" {...line} strokeWidth={6} /><path d="M32 52q2-10 12-12M88 40l4 6M78 12V6M94 14l5-4" {...line} /></>,
  race: <><path d="M62 92V44M88 92V44M58 50h34M58 66h34" {...line} strokeWidth={6} /><path d="M8 46q0-14 16-14h14l4-14 6 10q10 2 8 12l-14 6-4 12H18l-8 14" {...shape} /><path d="M34 58l10 12M46 36v1" {...line} /></>,
  steal: <><path d="M10 48h80v40H10z" {...shape} /><path d="M10 48q0-32 40-32t40 32z" {...shape} /><path d="M42 42h16v18H42z" {...shape} fill="#ffd23f" /><path d="M50 50v3M24 24v24M76 24v24" {...line} /></>,
  crazy: <><path d="M28 34q0-24 23-24t23 22q0 14-14 20-8 4-8 14" {...line} strokeWidth={11} /><path d="M28 34q0-24 23-24t23 22q0 14-14 20-8 4-8 14" {...line} stroke="#fff" strokeWidth={3} /><circle cx="52" cy="86" r="7" fill="#2b0a2f" /></>,
  sport: <><circle cx="60" cy="17" r="11" {...shape} /><path d="M56 32 44 58l20 8-6 26M44 58 34 76H14M56 34 34 36 24 50M56 34l14 14 16-8" {...line} strokeWidth={8} /></>,
  tale: <><path d="M14 88V46h16v12h10V36h20v22h10V46h16v42z" {...shape} /><path d="M14 46l8-18 8 18M40 36l10-26 10 26M70 46l8-18 8 18M43 88V74q7-10 14 0v14" {...line} /></>,
  lynx: <><path d="M4 52Q50 2 96 52 50 98 4 52z" {...shape} /><circle cx="50" cy="51" r="20" {...line} /><path d="M50 36q8 15 0 30-8-15 0-30z" fill="#2b0a2f" /></>,
  spark: <><path d="M50 50C62 10 94 8 94 50S62 90 50 50 6 8 6 50s32 40 44 0z" {...line} strokeWidth={6} /><path d="M56 26 38 54h12l-6 22 20-30H52z" {...shape} fill="#ffd23f" /></>,
  monster: <><path d="M26 34 18 10l16 10h32l16-10-8 24v18H26z" {...shape} /><path d="M20 52h60v22H20zM28 74v18h14V74M58 74v18h14V74M20 60 6 48M80 60l14-12" {...shape} /><path d="M40 34v2M60 34v2M40 44h20" {...line} /></>,
  chief: <><circle cx="34" cy="30" r="14" {...shape} /><path d="M12 90V72q0-18 22-18t22 18v18z" {...shape} /><path d="M54 62 74 44 92 12" {...line} strokeWidth={6} /><path d="M70 74q8-8 16 0M72 90q10-10 20 0" {...line} /></>,
  photo: <><path d="M10 30h20l8-12h24l8 12h20v52H10z" {...shape} /><circle cx="50" cy="55" r="17" {...line} /><circle cx="50" cy="55" r="6" fill="#2b0a2f" /></>,
};

const HUES = ['#ffd23f', '#1fd1c1', '#ff8fb8', '#ffffff', '#ff9f1c'];
/** Colours follow the alphabet, so that nobody changes colour when the ranking does. */
export function Avatar({ name, among }: { name: string; among: { name: string }[] }) {
  const i = among.filter((p) => p.name < name).length;
  return <span className="pg-avatar" style={{ background: HUES[i % HUES.length] }} aria-hidden="true">{[...name][0].toUpperCase()}</span>;
}

export const GameArt = ({ id }: { id: string }) => <svg className="pg-art" viewBox="0 0 100 100" aria-hidden="true">{ART[id]}</svg>;

export function Rules({ id }: { id: GameId }) {
  return <ol className="pg-rules">{GAMES[id].rules.map((rule) => <li key={rule}>{rule}</li>)}</ol>;
}
