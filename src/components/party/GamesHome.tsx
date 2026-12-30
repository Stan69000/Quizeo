/** Home of the web version: every game, and one room for the whole evening. */

import { FormEvent, useEffect, useState } from 'react';
import { NetworkGame } from '../../hooks/useNetworkGame';
import { PartyGameId, WorldSettings } from '../../types';
import { useMenuMusic } from '../../lib/menuMusic';
import { getReports } from '../../lib/platform';
import { THEMES, randomMusic } from '../../lib/musicPicks';
import { toggleFullscreen } from '../../lib/fullscreen';
import { Confetti, Crowd, StringLights } from '../PartyScene';
import { MusicButton } from '../MusicButton';
import { QrCode } from '../QrCode';
import { Seat } from '../../hooks/useSeat';
import { loadNames } from '../../lib/names';
import { Avatar, GAMES, GAME_IDS, MOODS, Mood, gamesFor, onPhones, GameArt, GameId, Rules, defaultRounds, MAX_BOTS, missing, roundsLabel, withBots } from './games';
import { DEFAULT_WORLD, WorldOptions } from './WorldSettings';
import '../HomeScreen.css';

interface GamesHomeProps {
  game: NetworkGame;
  joinUrl: string;
  /** No big screen: only the games that phones can show by themselves. */
  phones: boolean;
  onPhones: (on: boolean) => void;
  seat: Seat;
  onBlindTest: (query?: string) => void;
  onParty: (id: PartyGameId, rounds: number, settings?: WorldSettings) => void;
  onSurprise: () => void;
  onEvening: () => void;
  onNewEvening: () => void;
  onDemo: () => void;
  onToggleTheme: () => void;
  onOpenReports: () => void;
  onOpenPlayers: () => void;
}

const SHOWN = 12;
/** Nobody in the room and nobody at the keyboard: the demo starts by itself. */
const IDLE_MS = 3 * 60_000;
/** No line may start with a punctuation mark. */
const unbroken = (text: string) => text.replace(/ ([:?!])/g, '\u00a0$1');

export function GamesHome({ game, joinUrl, phones, onPhones: choosePhones, seat, onBlindTest, onParty, onSurprise, onEvening, onNewEvening, onDemo, onToggleTheme, onOpenReports, onOpenPlayers }: GamesHomeProps) {
  useMenuMusic();
  const { state } = game;
  const games = gamesFor(phones);
  const moods = MOODS.filter((m) => games.some((id) => GAMES[id].mood === m));
  const [opened, setOpen] = useState<GameId | null>(null);
  const open = opened && games.includes(opened) ? opened : null;
  const [chosenMood, setMood] = useState<Mood | null>(null);
  const mood = chosenMood && moods.includes(chosenMood) ? chosenMood : null;
  const [reportCount, setReportCount] = useState(0);
  const players = state.players.filter((p) => p.connected);
  const bots = players.filter((p) => p.bot).length;
  const lost = state.phase === 'error' || state.closed;

  useEffect(() => { getReports().then((d) => setReportCount(d.reports.length)).catch(() => {}); }, []);

  const idle = !open && !lost && players.length === 0;
  useEffect(() => {
    if (!idle) return;
    let timer: number | undefined;
    const wait = () => { window.clearTimeout(timer); timer = window.setTimeout(() => (document.hidden ? wait() : onDemo()), IDLE_MS); };
    const signs = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchmove'];
    signs.forEach((s) => window.addEventListener(s, wait, { passive: true }));
    wait();
    return () => { window.clearTimeout(timer); signs.forEach((s) => window.removeEventListener(s, wait)); };
  }, [idle]);

  return (
    <div className="qz-home"><div className="qz-poster pg-home">
      <StringLights />
      <Confetti />
      <Crowd />

      <header className="pg-head">
        <div className="pg-brand">
          <span className="pg-logo">Quizeo</span>
          <h1>On joue à quoi ?</h1>
        </div>
        <div className="qz-topbar-actions">
          <button className="qz-reports-btn" onClick={onDemo} title="Un aperçu des jeux, joué par des robots">Démo</button>
          <MusicButton className="qz-reports-btn" />
          <button className="qz-reports-btn" onClick={onOpenPlayers}>Joueurs</button>
          <button className="qz-reports-btn" onClick={onOpenReports}>Signalements{reportCount > 0 && <strong>{reportCount}</strong>}</button>
          <button className="qz-reports-btn" onClick={toggleFullscreen}>Plein écran</button>
          <button className="qz-reports-btn" onClick={onToggleTheme} title="Thème">Clair / sombre</button>
        </div>
      </header>

      <div className="pg-mode">
        <div role="group" aria-label="Où joue-t-on ?">
          <button aria-pressed={!phones} onClick={() => choosePhones(false)}>Avec la télé</button>
          <button aria-pressed={phones} onClick={() => choosePhones(true)}>Sans télé</button>
        </div>
        <p>{phones ? `Tout se passe sur les téléphones : ${games.length} jeux sur ${GAME_IDS.length}. Les autres ont besoin d’un grand écran.` : 'Un grand écran pour tous : télé, ordinateur ou tablette. Et un téléphone chacun.'}</p>
      </div>

      <div className={`pg-columns ${phones ? 'pg-columns--phones' : ''}`}>
        <main className="pg-main">
          {open ? (
            <GameSheet key={open} id={open} players={players.length} bots={bots} onBack={() => setOpen(null)} onBlindTest={onBlindTest} onParty={onParty} />
          ) : (
            <>
            <div className="pg-moods" role="group" aria-label="Envie de">
              <button aria-pressed={mood === null} onClick={() => setMood(null)}>Tous les jeux</button>
              {moods.map((m) => <button key={m} aria-pressed={m === mood} onClick={() => setMood(m)}>{m}</button>)}
            </div>
            <div className="pg-tiles">
              {!mood && <div className="pg-tile pg-tile--surprise">
                <span className="pg-tile-name">On ne choisit pas</span>
                <span>Trois jeux à la suite{players.length < 2 && ', dès 2 joueurs'}</span>
                <button className="pg-btn" onClick={onSurprise} disabled={players.length < 2 || bots === players.length}>Trio surprise</button>
              </div>}
              {games.filter((id) => !mood || GAMES[id].mood === mood).map((id) => (
                <button key={id} className={`pg-tile pg-${id}`} onClick={() => setOpen(id)}>
                  <span className="pg-tile-head"><GameArt id={id} /><small><span>{Math.max(2, GAMES[id].min)}-{GAMES[id].max} joueurs</span> <span>{GAMES[id].minutes} min</span>{withBots(id) && <span className="pg-tag">Avec robots</span>}</small></span>
                  <span className="pg-tile-name">{unbroken(GAMES[id].name)}</span>
                  <span>{unbroken(GAMES[id].line)}</span>
                  <span className="pg-where">{onPhones(id) ? 'Télé ou téléphones' : 'Télé'}</span>
                </button>
              ))}
            </div>
            </>
          )}
        </main>

        <aside className="pg-room" aria-label="La salle">
          <h2>Un seul code pour toute la partie</h2>
          {lost ? (
            <>
              <p role="alert">{state.error === 'AUTH_REQUIRED' ? 'Ta connexion a expiré. Recharge la page.' : state.error === 'SERVER_FULL' ? 'Trop de parties en cours. Réessaie plus tard.' : 'La salle s’est fermée.'}</p>
              <button className="pg-btn" onClick={onNewEvening}>Ouvrir une nouvelle salle</button>
            </>
          ) : !state.pin ? <p role="status">On ouvre la salle…</p> : (
            <>
              <div className="pg-code">
                <QrCode text={`${joinUrl}/?pin=${state.pin}`} label="QR code pour rejoindre la partie" />
                <p>Code<strong className="pg-pin">{state.pin}</strong></p>
              </div>
              <p>{state.reconnecting ? 'Connexion perdue, on revient…' : joinUrl.replace(/^https?:\/\//, '')}</p>
              {phones && <SeatForm seat={seat} />}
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
              {(players.length > 0 || state.locked) && <button className="pg-line-btn" aria-pressed={state.locked} onClick={() => game.send({ type: 'lock', on: !state.locked })}>{state.locked ? 'Rouvrir les entrées' : 'Bloquer les entrées'}</button>}
              {state.locked && <p>Personne d’autre ne peut entrer.</p>}
              {bots < MAX_BOTS && <button className="pg-line-btn" onClick={() => game.send({ type: 'add_bot' })} title="Un joueur fictif, pour compléter la salle">Ajouter un robot</button>}
              {bots > 0 && <p>Les robots jouent aux jeux marqués « Avec robots ».</p>}
              {state.evening.games.length > 0 && <button className="pg-line-btn" onClick={onEvening}>Classement général</button>}
            </>
          )}
        </aside>
      </div>
    </div></div>
  );
}

/** Whoever opened the room plays too, on the same phone. */
function SeatForm({ seat }: { seat: Seat }) {
  const [name, setName] = useState(() => seat.name || (loadNames()[0] ?? ''));
  const submit = (e: FormEvent) => { e.preventDefault(); if (name.trim()) seat.take(name.trim()); };
  if (seat.name) return <p className="pg-seated">Tu joues ici : <strong>{seat.name}</strong> <button className="pg-line-btn" onClick={seat.leave}>Changer</button></p>;
  return (
    <form className="pg-seat-form" onSubmit={submit}>
      <label htmlFor="pg-seat-name">Tu joues aussi, sur cet appareil ?</label>
      <div>
        <input id="pg-seat-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder="Ton prénom" autoComplete="given-name" />
        <button className="pg-btn" disabled={!name.trim()}>Je joue</button>
      </div>
      {seat.problem && <p role="alert">{seat.problem}</p>}
    </form>
  );
}

interface GameSheetProps {
  id: GameId;
  players: number;
  bots: number;
  onBack: () => void;
  onBlindTest: (query?: string) => void;
  onParty: (id: PartyGameId, rounds: number, settings?: WorldSettings) => void;
}

function GameSheet({ id, players, bots, onBack, onBlindTest, onParty }: GameSheetProps) {
  const { name, min, max, minutes, rounds, duo } = GAMES[id];
  const [count, setCount] = useState(defaultRounds(id));
  const [world, setWorld] = useState(DEFAULT_WORLD);
  const problem = missing(id, players, bots);

  return (
    <section className={`pg-sheet pg-${id}`} aria-labelledby="pg-sheet-name">
      <button className="pg-line-btn" onClick={onBack} autoFocus>Tous les jeux</button>
      <div className="pg-sheet-head">
        <GameArt id={id} />
        <div>
          <h2 id="pg-sheet-name">{name}</h2>
          <p>{Math.max(2, min)} à {max} joueurs · {minutes} min · {withBots(id) ? 'avec ou sans robots' : 'sans robots'}</p>
          <p className="pg-where">{onPhones(id) ? 'Se joue avec la télé, ou seulement sur les téléphones' : 'Se joue avec la télé'}</p>
        </div>
      </div>
      <Rules id={id} />
      {duo && <p className="pg-duo">{duo}</p>}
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
          <div className="pg-choices" role="group" aria-label={roundsLabel(id)}>
            <span>{roundsLabel(id)}</span>
            {rounds.map((n) => <button key={n} className="qz-cat" aria-pressed={n === count && !(id === 'world' && world.places.length)} onClick={() => { setCount(n); setWorld((s) => ({ ...s, places: [] })); }}>{n}</button>)}
          </div>
          {id === 'world' && <WorldOptions settings={world} onChange={setWorld} />}
          <div className="pg-surprise">
            <button className="pg-btn pg-btn--white" onClick={() => onParty(id, count, id === 'world' ? world : undefined)} disabled={Boolean(problem)}>
              {problem || `Lancer pour ${players} joueurs`}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
