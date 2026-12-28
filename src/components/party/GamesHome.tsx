/** Home of the web version: every game, and one room for the whole evening. */

import { useEffect, useState } from 'react';
import { NetworkGame } from '../../hooks/useNetworkGame';
import { PartyGameId } from '../../types';
import { useMenuMusic } from '../../lib/menuMusic';
import { getReports } from '../../lib/platform';
import { THEMES, randomMusic } from '../../lib/musicPicks';
import { toggleFullscreen } from '../../lib/fullscreen';
import { Confetti, Crowd, StringLights } from '../PartyScene';
import { MusicButton } from '../MusicButton';
import { QrCode } from '../QrCode';
import { Avatar, GAMES, GAME_IDS, GameArt, GameId, Rules, SOON, missing } from './games';
import '../HomeScreen.css';

interface GamesHomeProps {
  game: NetworkGame;
  joinUrl: string;
  onBlindTest: (query?: string) => void;
  onParty: (id: PartyGameId, rounds: number) => void;
  onSurprise: () => void;
  onEvening: () => void;
  onNewEvening: () => void;
  onToggleTheme: () => void;
  onOpenReports: () => void;
  onOpenPlayers: () => void;
}

const SHOWN = 12;

export function GamesHome({ game, joinUrl, onBlindTest, onParty, onSurprise, onEvening, onNewEvening, onToggleTheme, onOpenReports, onOpenPlayers }: GamesHomeProps) {
  useMenuMusic();
  const { state } = game;
  const [open, setOpen] = useState<GameId | null>(null);
  const [reportCount, setReportCount] = useState(0);
  const players = state.players.filter((p) => p.connected);
  const lost = state.phase === 'error' || state.closed;

  useEffect(() => { getReports().then((d) => setReportCount(d.reports.length)).catch(() => {}); }, []);

  return (
    <div className="qz-home"><div className="qz-poster pg-home">
      <StringLights />
      <Confetti />
      <Crowd />

      <header className="pg-head">
        <div className="pg-brand">
          <span className="pg-logo">Quizeo</span>
          <h1>On joue à quoi ce soir ?</h1>
        </div>
        <div className="qz-topbar-actions">
          <MusicButton className="qz-reports-btn" />
          <button className="qz-reports-btn" onClick={onOpenPlayers}>Joueurs</button>
          <button className="qz-reports-btn" onClick={onOpenReports}>Signalements{reportCount > 0 && <strong>{reportCount}</strong>}</button>
          <button className="qz-reports-btn" onClick={toggleFullscreen}>Plein écran</button>
          <button className="qz-reports-btn" onClick={onToggleTheme} title="Thème">Clair / sombre</button>
        </div>
      </header>

      <div className="pg-columns">
        <main className="pg-main">
          {open ? (
            <GameSheet key={open} id={open} players={players.length} onBack={() => setOpen(null)} onBlindTest={onBlindTest} onParty={onParty} />
          ) : (
            <>
              <div className="pg-tiles">
                {GAME_IDS.map((id) => (
                  <button key={id} className={`pg-tile pg-${id}`} onClick={() => setOpen(id)}>
                    <GameArt id={id} />
                    <span className="pg-tile-name">{GAMES[id].name}</span>
                    <span>{GAMES[id].line}</span>
                    <small>{Math.max(2, GAMES[id].min)} à {GAMES[id].max} joueurs · {GAMES[id].minutes} min</small>
                  </button>
                ))}
              </div>
              <ul className="pg-tiles pg-soon">
                {SOON.map(([id, name]) => <li key={id}><GameArt id={id} /><span>{name}<small>Bientôt</small></span></li>)}
              </ul>
              <div className="pg-surprise">
                <button className="pg-btn" onClick={onSurprise} disabled={players.length < 2}>Soirée surprise</button>
                <span>{players.length < 2 ? 'Dès 2 joueurs dans la salle, les jeux s’enchaînent sans rien régler' : 'Les jeux s’enchaînent, sans rien régler'}</span>
              </div>
            </>
          )}
        </main>

        <aside className="pg-room" aria-label="La salle">
          <h2>Un seul code pour toute la soirée</h2>
          {lost ? (
            <>
              <p role="alert">{state.error === 'AUTH_REQUIRED' ? 'Ta connexion a expiré. Recharge la page.' : state.error === 'SERVER_FULL' ? 'Trop de soirées en cours. Réessaie plus tard.' : 'La salle s’est fermée.'}</p>
              <button className="pg-btn" onClick={onNewEvening}>Ouvrir une nouvelle salle</button>
            </>
          ) : !state.pin ? <p role="status">On ouvre la salle…</p> : (
            <>
              <div className="pg-code">
                <QrCode text={`${joinUrl}/?pin=${state.pin}`} label="QR code pour rejoindre la soirée" />
                <p>Code<strong className="pg-pin">{state.pin}</strong></p>
              </div>
              <p>{state.reconnecting ? 'Connexion perdue, on revient…' : joinUrl.replace(/^https?:\/\//, '')}</p>
              <h3>{players.length === 0 ? 'Scannez le code pour entrer' : `${players.length} joueur${players.length > 1 ? 's' : ''} dans la salle`}</h3>
              <ul className="pg-players">
                {players.slice(0, SHOWN).map((p) => (
                  <li key={p.name}>
                    <Avatar name={p.name} among={players} />{p.name}
                    <button onClick={() => game.send({ type: 'kick_player', name: p.name })} aria-label={`Retirer ${p.name}`}>✕</button>
                  </li>
                ))}
                {players.length > SHOWN && <li>et {players.length - SHOWN} autres</li>}
              </ul>
              {state.evening.games.length > 0 && <button className="pg-line-btn" onClick={onEvening}>Classement de la soirée</button>}
            </>
          )}
        </aside>
      </div>
    </div></div>
  );
}

interface GameSheetProps {
  id: GameId;
  players: number;
  onBack: () => void;
  onBlindTest: (query?: string) => void;
  onParty: (id: PartyGameId, rounds: number) => void;
}

function GameSheet({ id, players, onBack, onBlindTest, onParty }: GameSheetProps) {
  const { name, min, max, minutes, rounds } = GAMES[id];
  const [count, setCount] = useState(rounds[1]);
  const problem = missing(id, players);

  return (
    <section className={`pg-sheet pg-${id}`} aria-labelledby="pg-sheet-name">
      <button className="pg-line-btn" onClick={onBack} autoFocus>Tous les jeux</button>
      <div className="pg-sheet-head">
        <GameArt id={id} />
        <div>
          <h2 id="pg-sheet-name">{name}</h2>
          <p>{Math.max(2, min)} à {max} joueurs · {minutes} min</p>
        </div>
      </div>
      <Rules id={id} />
      {id === 'blind' ? (
        <>
          <div className="pg-surprise">
            <button className="pg-btn pg-btn--white" onClick={() => onBlindTest(randomMusic())}>Partie surprise</button>
            <button className="pg-line-btn" onClick={() => onBlindTest()}>Choisir ma playlist</button>
          </div>
          <div className="pg-choices" role="group" aria-label="Thèmes">
            <span>Ou un thème</span>
            {THEMES.map(({ label, query }) => <button key={label} className="qz-cat" onClick={() => onBlindTest(query)}>{label}</button>)}
          </div>
        </>
      ) : (
        <>
          <div className="pg-choices" role="group" aria-label="Nombre de questions">
            <span>Questions</span>
            {rounds.map((n) => <button key={n} className="qz-cat" aria-pressed={n === count} onClick={() => setCount(n)}>{n}</button>)}
          </div>
          <div className="pg-surprise">
            <button className="pg-btn pg-btn--white" onClick={() => onParty(id, count)} disabled={Boolean(problem)}>
              {problem || `Lancer pour ${players} joueurs`}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
