/** Teaser for the big screen: real games played by robots, in a room of their own, between title cards. It goes round until somebody touches it. */

import { ReactNode, useEffect, useRef, useState } from 'react';
import { useNetworkGame } from '../../hooks/useNetworkGame';
import { PartyGameId, WorldPlace } from '../../types';
import { useMenuMusicStatus } from '../../lib/menuMusic';
import { setSilent, startDemoTune } from '../../lib/sound';
import { MusicButton } from '../MusicButton';
import { fitStage } from '../../lib/fitStage';
import { GAMES, GAME_IDS, GameArt } from './games';
import { PartyScreen } from './PartyScreen';
import { DEFAULT_WORLD } from './WorldSettings';

interface DemoScreenProps {
  /** Already in the real room, which stays open meanwhile. */
  players?: number;
  /** On the public page: the show is played once, then says how to be invited. */
  visitor?: boolean;
  /** Beside the form that joins a game: silent until asked, and played a few times. */
  framed?: boolean;
  onExit: () => void;
}

const BOTS = 6;
const TITLE_MS = 3500;
const CARD_MS = 2800;
const ALSO_MS = 7000;
const JOIN_MS = 10_000;
/** Then it rests: a forgotten tab must not keep robots playing. */
const FRAMED_REPLAYS = 2;
/** A game that does not start must not stop the show. */
const STUCK_MS = 15_000;

/** `ms`: how long it stays on screen. `from`: the first stage worth showing. `cut`: stage to leave before its time, and when. */
const CLIPS: { id: PartyGameId; rounds: number; ms: number; from?: string; cut?: [string, number]; place?: WorldPlace }[] = [
  { id: 'race', rounds: 1, ms: 12_500 },
  { id: 'tale', rounds: 6, ms: 12_000 },
  { id: 'world', rounds: 1, ms: 11_000, place: 'dance' },
  { id: 'steal', rounds: 5, ms: 9000 },
  { id: 'sport', rounds: 4, ms: 11_000 },
  { id: 'monster', rounds: 1, ms: 8000, from: 'reveal' },
  { id: 'spark', rounds: 1, ms: 9500 },
  { id: 'lynx', rounds: 4, ms: 13_000, cut: ['look', 4500] },
  { id: 'world', rounds: 1, ms: 10_000, place: 'space' },
];
const LAST = CLIPS.length + 2;
const ALSO = GAME_IDS.filter((id) => !CLIPS.some((c) => c.id === id));

/** What it takes to play: one screen for all, and a phone or a tablet each. */
const Devices = ({ screen = true }) => (
  <svg className="pg-devices" viewBox={screen ? '0 0 200 120' : '18 48 180 72'} aria-hidden="true">
    {screen && <>
      <rect x="38" y="6" width="124" height="74" rx="8" fill="#2b0a2f" stroke="#fff" strokeWidth="4" />
      <path d="M92 28v24l22-12z" fill="#ffd23f" stroke="#ffd23f" strokeWidth="4" strokeLinejoin="round" />
    </>}
    <g stroke="#2b0a2f" strokeWidth="4">
      <rect x="22" y="52" width="36" height="64" rx="7" fill="#fff" />
      <rect x="116" y="58" width="78" height="56" rx="7" fill="#fff" />
    </g>
    <path d="M29 62h22v12H29z" fill="#ff5b50" /><path d="M29 77h22v12H29z" fill="#1fd1c1" /><path d="M29 92h22v12H29z" fill="#ffd23f" />
    <path d="M125 67h28v17h-28z" fill="#ff5b50" /><path d="M157 67h28v17h-28z" fill="#1fd1c1" /><path d="M125 88h28v17h-28z" fill="#ffd23f" /><path d="M157 88h28v17h-28z" fill="#9b6bff" />
    <circle className="is-tap" cx="40" cy="83" r="11" fill="none" stroke="#2b0a2f" strokeWidth="4" />
    <circle className="is-tap" cx="171" cy="76" r="11" fill="none" stroke="#2b0a2f" strokeWidth="4" />
  </svg>
);

export function DemoScreen({ players = 0, visitor = false, framed = false, onExit }: DemoScreenProps) {
  const [scene, setScene] = useState(0);
  const [refused, setRefused] = useState(false);
  const over = visitor && scene === LAST;
  const { state, send } = useNetworkGame(over ? null : `${window.location.origin}/ws`, { demo: visitor ? 'public' : 'host' });
  const { phase, party } = state;
  /** The title card has been read. */
  const [read, setRead] = useState(false);
  const [open, setOpen] = useState(false);
  const exit = useRef(onExit);
  exit.current = onExit;
  const wanted = useMenuMusicStatus() !== 'off';
  const [loud, setLoud] = useState(false);
  const musical = framed ? loud : wanted;
  const [replays, setReplays] = useState(FRAMED_REPLAYS);
  const replay = () => { setRefused(false); setScene(0); };
  const stop = () => { setReplays(0); setScene(LAST); };
  useEffect(() => { setSilent(framed && !loud); }, [framed, loud]);

  const clip = CLIPS[scene - 1];
  const onAir = clip && phase === 'party' && party?.game === clip.id ? party : null;
  const worth = Boolean(onAir && onAir.stage !== 'intro' && (!clip.from || onAir.stage === clip.from));

  useEffect(() => (musical ? startDemoTune() : undefined), [musical]);

  useEffect(() => {
    // A visitor who touches the screen only wants the sound.
    if (visitor) return undefined;
    const leave = () => exit.current();
    // Deferred: the click that opened the demo is still on its way up.
    const timer = window.setTimeout(() => window.addEventListener('click', leave), 0);
    window.addEventListener('keydown', leave);
    return () => { window.clearTimeout(timer); window.removeEventListener('click', leave); window.removeEventListener('keydown', leave); };
  }, [visitor]);
  useEffect(() => {
    if (phase !== 'error') return;
    if (!visitor) { exit.current(); return; }
    setRefused(true);
    setScene(LAST);
  }, [phase, visitor]);

  useEffect(() => {
    if (!framed || !over || refused || !replays) return undefined;
    const timer = window.setTimeout(() => { setReplays((n) => n - 1); setScene(0); }, JOIN_MS);
    return () => window.clearTimeout(timer);
  }, [framed, over, refused, replays]);

  // The room follows the scene.
  const seated = state.players.length;
  useEffect(() => {
    if (phase === 'final') send({ type: 'new_game' });
    if (phase === 'party' && party && party.game !== clip?.id) send({ type: 'end_game' });
    if (phase !== 'lobby') return;
    if (seated < BOTS) send({ type: 'add_bot' });
    else if (clip && !open) send({ type: 'start_party', game: clip.id, rounds: clip.rounds, settings: clip.place ? { ...DEFAULT_WORLD, places: [clip.place] } : undefined });
  }, [phase, party?.game, clip, open, seated, send]);

  useEffect(() => {
    if (over) return undefined;
    const next = () => { setOpen(false); setRead(false); setScene((n) => (n + 1) % (LAST + 1)); };
    const waits = !clip ? [window.setTimeout(next, scene === 0 ? TITLE_MS : scene === LAST ? JOIN_MS : ALSO_MS)]
      : open ? [window.setTimeout(next, clip.ms)]
        : [window.setTimeout(() => setRead(true), CARD_MS), window.setTimeout(next, STUCK_MS)];
    return () => waits.forEach(window.clearTimeout);
  }, [scene, clip, open, over]);

  useEffect(() => {
    if (!read || !worth || open) return;
    setOpen(true);
    if (onAir?.stage === 'marks') send({ type: 'party_next' });
  }, [read, worth, open, onAir?.stage, send]);

  const cut = open && clip?.cut?.[0] === onAir?.stage ? clip?.cut?.[1] : undefined;
  useEffect(() => {
    if (!cut) return undefined;
    const timer = window.setTimeout(() => send({ type: 'party_next' }), cut);
    return () => window.clearTimeout(timer);
  }, [cut, send]);

  const badge = (
    <aside className="pg-demo-room">
      <p>
        <strong>Chacun joue sur son écran</strong>
        <span>Téléphone ou tablette</span>
        {players > 0 && <span>{players} joueur{players > 1 ? 's' : ''} déjà dans la salle</span>}
      </p>
      <Devices screen={false} />
    </aside>
  );

  let shown: ReactNode;
  if (clip && open && onAir) {
    shown = <PartyScreen game={{ state, send }} joinUrl="" onEvening={onExit} onHome={onExit} demo={<footer className="pg-demo-foot"><p><strong>{GAMES[clip.id].name}</strong><span>{GAMES[clip.id].line}</span></p>{badge}</footer>} />;
  } else if (clip) {
    shown = (
      <div ref={fitStage} className={`pg-demo-card pg-${clip.id}`} key={scene}>
        <GameArt id={clip.id} />
        <h1>{GAMES[clip.id].name}</h1>
        <p>{GAMES[clip.id].line}</p>
      </div>
    );
  } else if (scene === 0) {
    shown = (
      <div ref={fitStage} className="pg-demo-card pg-demo-dark" key="title">
        <strong className="pg-logo">Quizeo</strong>
        <Devices />
        <h1>À vous de jouer !</h1>
        <p>Un grand écran pour tous, un téléphone ou une tablette chacun</p>
      </div>
    );
  } else if (scene < LAST) {
    shown = (
      <div ref={fitStage} className="pg-demo-card pg-demo-dark" key="also">
        <h1>Et aussi…</h1>
        <ul>{ALSO.map((id, i) => <li key={id} className={`pg-${id}`} style={{ animationDelay: `${0.4 + i * 0.16}s` }}><GameArt id={id} />{GAMES[id].name}</li>)}</ul>
      </div>
    );
  } else {
    shown = (
      <div ref={fitStage} className="pg-demo-card pg-demo-dark" key="join">
        <Devices />
        <h1>{refused && !framed ? 'La démo fait une pause' : `${GAME_IDS.length} jeux, à chacun son écran`}</h1>
        <p>{refused && !framed ? 'Réessaie dans une minute' : 'Un téléphone ou une tablette par joueur, rien à installer'}</p>
        {!refused && <p>Pas assez de monde ? Des robots complètent la partie</p>}
        {visitor ? (
          <>
            {!framed && <strong className="pg-demo-invite">Sur invitation uniquement</strong>}
            <div className="pg-demo-links">
              {!framed && <a className="pg-btn" href="/">J’ai un code</a>}
              <button className="pg-btn pg-btn--white" onClick={replay}>Revoir la démo</button>
            </div>
          </>
        ) : <p>Touchez l’écran pour jouer</p>}
      </div>
    );
  }

  return (
    <div className="pg-demo" data-scene={clip ? (clip.place === 'space' ? 'world-space' : clip.id) : ['title', 'also', 'join'][scene === 0 ? 0 : scene - LAST + 2]} data-open={open}>
      {shown}
      {!over && <div className="pg-demo-tools">
        {/* Any other click ends the demo. */}
        <span onClick={(e) => e.stopPropagation()}>
          {framed ? <button className="pg-demo-exit" aria-label="Musique" aria-pressed={loud} onClick={() => setLoud(!loud)}>{loud ? '🔊' : '🔇'}</button> : <MusicButton className="pg-demo-exit" />}
        </span>
        <button className="pg-demo-exit" onClick={framed ? stop : onExit}>Arrêter la démo</button>
      </div>}
    </div>
  );
}
