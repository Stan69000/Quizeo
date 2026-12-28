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
};
export const GAME_IDS = Object.keys(GAMES) as GameId[];

const canPlay = (id: GameId, players: number) => players >= GAMES[id].min && players <= GAMES[id].max;

/** Why this game cannot start, or nothing. */
export function missing(id: GameId, players: number): string {
  const { min, max } = GAMES[id];
  if (players < min) return `Il faut au moins ${min} joueur${min > 1 ? 's' : ''}`;
  return players > max ? `${max} joueurs au plus` : '';
}

export const surpriseEvening = (players: number): GameId[] => shuffle(GAME_IDS.filter((id) => canPlay(id, players)));

/** The game played the least so far, and never the same twice in a row when there is a choice. */
export function suggestNext(played: string[], players: number): GameId {
  const times = (id: GameId) => played.filter((name) => name === GAMES[id].name).length + (GAMES[id].name === played[played.length - 1] ? 100 : 0);
  return GAME_IDS.filter((id) => canPlay(id, players)).sort((a, b) => times(a) - times(b))[0] ?? 'blind';
}

const line = { fill: 'none', stroke: '#2b0a2f', strokeWidth: 5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const shape = { ...line, fill: '#fff' };
const chalk = { ...line, stroke: '#fff', strokeWidth: 6 };
const ART: Record<string, ReactNode> = {
  blind: <><circle cx="50" cy="50" r="42" fill="#2b0a2f" /><circle cx="50" cy="50" r="31" fill="none" stroke="#5b2a61" strokeWidth="2" /><circle cx="50" cy="50" r="17" fill="#fff" /><circle cx="50" cy="50" r="4" fill="#2b0a2f" /></>,
  bluff: <><path d="M10 26q40-18 80 0v24q-6 38-40 42Q16 88 10 50z" {...shape} /><path d="M26 44q9-9 18 0M56 44q9-9 18 0M32 64q18 16 36 0" {...line} /></>,
  who: <><circle cx="30" cy="36" r="14" {...shape} /><circle cx="70" cy="36" r="14" {...shape} /><path d="M8 88V76q0-16 22-16t20 16q0-16 20-16t22 16v12z" {...shape} /></>,
  draw: <><path d="M14 80q14-34 30-14t30-22" {...chalk} /><path d="M58 50 82 16l10 8-24 33-13 5z" fill="#ffd23f" /></>,
  number: <><circle cx="50" cy="50" r="38" {...chalk} /><circle cx="50" cy="50" r="20" {...chalk} /><circle cx="50" cy="50" r="7" fill="#ffd23f" /></>,
  photo: <><rect x="12" y="20" width="76" height="60" rx="8" {...chalk} /><path d="M41 41q0-10 10-10t10 9q0 7-10 11v5" {...chalk} stroke="#ffd23f" /><circle cx="51" cy="67" r="4" fill="#ffd23f" /></>,
};
export const SOON = [['draw', 'Dessine et devine'], ['number', 'Le bon chiffre'], ['photo', 'Photo mystère']];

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
