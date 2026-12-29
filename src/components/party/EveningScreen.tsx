/** Between two games: who leads the evening, and what comes next. */

import { useEffect, useState } from 'react';
import { NetworkGame } from '../../hooks/useNetworkGame';
import { EveningRow } from '../../types';
import { useMenuMusic } from '../../lib/menuMusic';
import { playPodiumSound } from '../../lib/sound';
import { Confetti, Crowd, StringLights } from '../PartyScene';
import { Avatar, GAMES, GameArt, GameId, missing } from './games';
import '../HomeScreen.css';

interface EveningScreenProps {
  game: NetworkGame;
  next: GameId;
  onNext: () => void;
  onOtherGame: () => void;
  onNewEvening: () => void;
}

const SHOWN = 10;
/** Older games stay in the total. */
const COLUMNS = 5;

function headline(rankings: EveningRow[], finished: boolean) {
  const first = rankings.filter((r) => r.rank === 1).map((r) => r.name);
  if (!first.length) return 'La soirée commence';
  if (first.length > 3) return `Égalité entre ${first.length} joueurs !`;
  if (first.length > 1) return `${first.slice(0, -1).join(', ')} et ${first[first.length - 1]} ${finished ? 'gagnent la soirée' : 'mènent la soirée'}${finished ? ' !' : ''}`;
  return finished ? `${first[0]} gagne la soirée !` : `${first[0]} mène la soirée`;
}

export function EveningScreen({ game, next, onNext, onOtherGame, onNewEvening }: EveningScreenProps) {
  const [finished, setFinished] = useState(false);
  useMenuMusic();
  useEffect(() => { if (finished) playPodiumSound(); }, [finished]);

  const { evening, players, pin, closed, phase } = game.state;
  const { games, rankings } = evening;
  const from = Math.max(0, games.length - COLUMNS);
  const online = players.filter((p) => p.connected).length;
  const problem = missing(next, online, players.filter((p) => p.bot).length);
  const gone = closed || phase === 'error';

  return (
    <div className="qz-home"><div className="qz-poster pg-home">
      <StringLights />
      {finished && <Confetti />}
      <Crowd />
      <header className="pg-head pg-head--evening">
        <div>
          <h1 className="pg-lead">{headline(rankings, finished)}</h1>
          <p>{games.length} jeu{games.length > 1 ? 'x' : ''} joué{games.length > 1 ? 's' : ''}{!gone && ` · code ${pin}`}</p>
        </div>
      </header>
      <div className="pg-columns">
        <section className="pg-main pg-board">
          <table>
            <caption>Classement de la soirée</caption>
            <thead>
              <tr>
                <th scope="col" colSpan={2}>Joueur</th>
                {games.slice(from).map((name, i) => <th key={from + i} scope="col" className="pg-num">{name}</th>)}
                <th scope="col" className="pg-num">Total</th>
              </tr>
            </thead>
            <tbody>
              {rankings.slice(0, SHOWN).map((r) => (
                <tr key={r.name}>
                  <td className="pg-rank">{r.rank}</td>
                  <th scope="row"><span><Avatar name={r.name} among={rankings} />{r.name}</span></th>
                  {r.points.slice(from).map((p, i) => <td key={from + i} className="pg-num">{p || '–'}</td>)}
                  <td className="pg-num pg-total">{r.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rankings.length > SHOWN && <p>Et {rankings.length - SHOWN} autres : chacun voit sa place sur son téléphone.</p>}
        </section>

        {finished || gone ? (
          <section className="pg-sheet pg-next pg-blind">
            <h2>{gone ? 'La salle s’est fermée' : 'Bravo à tous !'}</h2>
            <p>Une nouvelle soirée aura un nouveau code et repartira de zéro.</p>
            <button className="pg-btn pg-btn--white" onClick={onNewEvening}>Nouvelle soirée</button>
            {!gone && <button className="pg-line-btn" onClick={() => setFinished(false)}>Encore un jeu</button>}
          </section>
        ) : (
          <section className={`pg-sheet pg-next pg-${next}`}>
            <p>Et maintenant</p>
            <div className="pg-sheet-head"><GameArt id={next} /><h2>{GAMES[next].name}</h2></div>
            <p>{GAMES[next].line}. Environ {GAMES[next].minutes} minutes.</p>
            <button className="pg-btn pg-btn--white" onClick={onNext} disabled={Boolean(problem)}>{problem || 'Enchaîner'}</button>
            <div className="pg-choices">
              <button className="pg-line-btn" onClick={onOtherGame}>Autre jeu</button>
              <button className="pg-line-btn" onClick={() => setFinished(true)}>Finir la soirée</button>
            </div>
          </section>
        )}
      </div>
    </div></div>
  );
}
