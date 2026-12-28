/** The games of an evening: names, rules, number of players and drawings. */

import { ReactNode } from 'react';
import { PartyGameId } from '../../types';
import { shuffle } from '../../lib/quiz';

export type GameId = 'blind' | PartyGameId;

export interface GameInfo {
  name: string;
  line: string;
  rules: string[];
  min: number;
  max: number;
  minutes: number;
  /** Same choices as in game-server/lib/party.js. */
  rounds: number[];
}

export const GAMES: Record<GameId, GameInfo> = {
  blind: {
    name: 'Blind test', line: 'Reconnais la chanson avant les autres', min: 1, max: 100, minutes: 15, rounds: [],
    rules: ['Une chanson démarre sur le grand écran.', 'Chacun répond ou buzze sur son téléphone.', 'Plus tu es rapide, plus tu marques.'],
  },
  bluff: {
    name: 'Le Bluff', line: 'Invente une fausse réponse, piège les autres', min: 2, max: 12, minutes: 10, rounds: [4, 6, 8],
    rules: ['Une question insolite s’affiche.', 'Chacun invente une fausse réponse crédible.', 'Trouve la vraie, et marque aussi si on croit la tienne.'],
  },
  who: {
    name: 'Qui de nous ?', line: 'Votez en secret, puis découvrez le résultat', min: 3, max: 30, minutes: 5, rounds: [6, 10, 15],
    rules: ['Une question s’affiche : « Qui parle le plus en dormant ? »', 'Chacun vote en secret sur son téléphone, même pour soi.', 'Tu marques si tu as voté comme le plus grand nombre.'],
  },
  draw: {
    name: 'Dessine et devine', line: 'Dessine sur ton téléphone, les autres devinent', min: 3, max: 12, minutes: 10, rounds: [1, 2, 3],
    rules: ['Chacun son tour, on choisit un mot et on le dessine.', 'Les autres tapent ce qu’ils voient sur le grand écran.', 'Plus on trouve vite, plus on marque. Le dessinateur aussi.'],
  },
  number: {
    name: 'Le bon chiffre', line: 'Donne un nombre, le plus proche gagne', min: 2, max: 30, minutes: 6, rounds: [5, 8, 12],
    rules: ['Une question dont la réponse est un nombre s’affiche.', 'Chacun tape son estimation en secret.', 'Les plus proches marquent, avec un bonus pour la réponse exacte.'],
  },
  photo: {
    name: 'Photo mystère', line: 'Reconnais la photo avant tout le monde', min: 2, max: 30, minutes: 5, rounds: [6, 10, 15],
    rules: ['Une photo s’affiche, vue de beaucoup trop près.', 'Elle recule peu à peu : choisis ta réponse sur ton téléphone.', 'Une seule chance, et plus tu es rapide, plus tu marques.'],
  },
  together: {
    name: 'Tous ensemble', line: 'Donnez la même réponse sans vous parler', min: 2, max: 30, minutes: 5, rounds: [5, 8, 12],
    rules: ['Une question toute simple s’affiche : « Un fruit rouge ? »', 'Écris la réponse que les autres vont écrire aussi.', 'Plus vous êtes d’accord, plus l’équipe marque. Personne ne perd.'],
  },
  chain: {
    name: 'Le téléphone dessiné', line: 'Une phrase, un dessin, une phrase… et tout se déforme', min: 3, max: 12, minutes: 10, rounds: [1, 2, 3],
    rules: ['Chacun écrit une phrase drôle, un autre la dessine.', 'Le suivant décrit le dessin, sans avoir vu la phrase, et ainsi de suite.', 'À la fin, l’écran raconte chaque histoire. Personne ne perd.'],
  },
  world: {
    name: 'Le grand écran vivant', line: 'Tes dessins prennent vie sur la télé', min: 2, max: 20, minutes: 5, rounds: [1, 2, 3],
    rules: ['Dessine une créature sur ton téléphone.', 'Envoie-la : elle nage, saute ou flotte aussitôt ici.', 'Fais-la bouger, puis dessine la suivante.'],
  },
  band: {
    name: 'L’orchestre', line: 'Chaque téléphone devient un instrument', min: 2, max: 12, minutes: 4, rounds: [1, 3, 5],
    rules: ['Chacun reçoit un instrument sur son téléphone : montez le son.', 'Touche le gros bouton quand une note arrive sur la ligne.', 'L’écran bat la mesure et joue les instruments qui manquent.'],
  },
};
export const GAME_IDS = Object.keys(GAMES) as GameId[];

const ROUNDS_LABEL: Partial<Record<GameId, string>> = { draw: 'Tours par joueur', chain: 'Parties', world: 'Décors', band: 'Morceaux' };
export const roundsLabel = (id: GameId) => ROUNDS_LABEL[id] ?? 'Questions';

/** One turn each is already long, and so is one story each. */
export const defaultRounds = (id: GameId) => GAMES[id].rounds[id === 'draw' || id === 'chain' ? 0 : 1];

const canPlay = (id: GameId, players: number) => players >= GAMES[id].min && players <= GAMES[id].max;

/** Why this game cannot start, or nothing. */
export function missing(id: GameId, players: number): string {
  const { min, max } = GAMES[id];
  if (players < min) return `Il faut au moins ${min} joueur${min > 1 ? 's' : ''}`;
  return players > max ? `${max} joueurs au plus` : '';
}

/** Three games: about half an hour, and room for one more. */
export const surpriseEvening = (players: number): GameId[] => shuffle(GAME_IDS.filter((id) => canPlay(id, players))).slice(0, 3);

/** The game played the least so far, and never the same twice in a row when there is a choice. */
export function suggestNext(played: string[], players: number): GameId {
  const times = (id: GameId) => played.filter((name) => name === GAMES[id].name).length + (GAMES[id].name === played[played.length - 1] ? 100 : 0);
  return GAME_IDS.filter((id) => canPlay(id, players)).sort((a, b) => times(a) - times(b))[0] ?? 'blind';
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
