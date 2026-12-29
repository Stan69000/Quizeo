/** Teaser for the big screen: real games played by robots, in a room of their own, between title cards. It goes round until somebody touches it. */

import { ReactNode, useEffect, useRef, useState } from 'react';
import { useNetworkGame } from '../../hooks/useNetworkGame';
import { PartyGameId } from '../../types';
import { useMenuMusicStatus } from '../../lib/menuMusic';
import { startDemoTune } from '../../lib/sound';
import { QrCode } from '../QrCode';
import { GAMES, GAME_IDS, GameArt } from './games';
import { PartyScreen } from './PartyScreen';
import { DEFAULT_WORLD } from './WorldSettings';

interface DemoScreenProps {
  /** Where the guests go, and the code of the real room: they can enter while the demo runs. */
  joinUrl: string;
  pin: string;
  players: number;
  onExit: () => void;
}

const BOTS = 6;
const TITLE_MS = 3500;
const CARD_MS = 2800;
const ALSO_MS = 7000;
const JOIN_MS = 10_000;
/** A game that does not start must not stop the show. */
const STUCK_MS = 15_000;

/** `ms`: how long it stays on screen. `from`: the first stage worth showing. */
const CLIPS: { id: PartyGameId; rounds: number; ms: number; from?: string }[] = [
  { id: 'race', rounds: 1, ms: 12_500 },
  { id: 'steal', rounds: 5, ms: 9000 },
  { id: 'world', rounds: 1, ms: 11_000 },
  { id: 'spark', rounds: 1, ms: 9500 },
  { id: 'monster', rounds: 1, ms: 8000, from: 'reveal' },
];
const LAST = CLIPS.length + 2;
const ALSO = GAME_IDS.filter((id) => !CLIPS.some((c) => c.id === id));

export function DemoScreen({ joinUrl, pin, players, onExit }: DemoScreenProps) {
  const { state, send } = useNetworkGame(`${window.location.origin}/ws`, { demo: true });
  const { phase, party } = state;
  const [scene, setScene] = useState(0);
  /** The title card has been read. */
  const [read, setRead] = useState(false);
  const [open, setOpen] = useState(false);
  const exit = useRef(onExit);
  exit.current = onExit;
  const musical = useMenuMusicStatus() !== 'off';

  const clip = CLIPS[scene - 1];
  const onAir = clip && phase === 'party' && party?.game === clip.id ? party : null;
  const worth = Boolean(onAir && onAir.stage !== 'intro' && (!clip.from || onAir.stage === clip.from));

  useEffect(() => (musical ? startDemoTune() : undefined), [musical]);

  useEffect(() => {
    const leave = () => exit.current();
    // Deferred: the click that opened the demo is still on its way up.
    const timer = window.setTimeout(() => { window.addEventListener('click', leave); window.addEventListener('keydown', leave); }, 0);
    return () => { window.clearTimeout(timer); window.removeEventListener('click', leave); window.removeEventListener('keydown', leave); };
  }, []);
  useEffect(() => { if (phase === 'error') exit.current(); }, [phase]);

  // The room follows the scene.
  const seated = state.players.length;
  useEffect(() => {
    if (phase === 'final') send({ type: 'new_game' });
    if (phase === 'party' && party && party.game !== clip?.id) send({ type: 'end_game' });
    if (phase !== 'lobby') return;
    if (seated < BOTS) send({ type: 'add_bot' });
    else if (clip && !open) send({ type: 'start_party', game: clip.id, rounds: clip.rounds, settings: clip.id === 'world' ? { ...DEFAULT_WORLD, places: ['dance'] } : undefined });
  }, [phase, party?.game, clip, open, seated, send]);

  useEffect(() => {
    const next = () => { setOpen(false); setRead(false); setScene((n) => (n + 1) % (LAST + 1)); };
    const waits = !clip ? [window.setTimeout(next, scene === 0 ? TITLE_MS : scene === LAST ? JOIN_MS : ALSO_MS)]
      : open ? [window.setTimeout(next, clip.ms)]
        : [window.setTimeout(() => setRead(true), CARD_MS), window.setTimeout(next, STUCK_MS)];
    return () => waits.forEach(window.clearTimeout);
  }, [scene, clip, open]);

  useEffect(() => {
    if (!read || !worth || open) return;
    setOpen(true);
    if (onAir?.stage === 'marks') send({ type: 'party_next' });
  }, [read, worth, open, onAir?.stage, send]);

  const address = joinUrl.replace(/^https?:\/\//, '');
  const badge = (
    <aside className="pg-demo-room">
      <p>
        <strong>{pin ? 'Entrez quand vous voulez' : 'Touchez l’écran pour jouer'}</strong>
        <span>{pin && `${address} · code ${pin}`}</span>
        {players > 0 && <span>{players} joueur{players > 1 ? 's' : ''} déjà dans la salle</span>}
      </p>
      {pin && <QrCode text={`${joinUrl}/?pin=${pin}`} label="QR code pour rejoindre la soirée" />}
    </aside>
  );

  let shown: ReactNode;
  if (clip && open && onAir) {
    shown = <PartyScreen game={{ state, send }} joinUrl={joinUrl} onEvening={onExit} onHome={onExit} demo={<footer className="pg-demo-foot"><p><strong>{GAMES[clip.id].name}</strong><span>{GAMES[clip.id].line}</span></p>{badge}</footer>} />;
  } else if (clip) {
    shown = (
      <div className={`pg-demo-card pg-${clip.id}`} key={clip.id}>
        <GameArt id={clip.id} />
        <h1>{GAMES[clip.id].name}</h1>
        <p>{GAMES[clip.id].line}</p>
      </div>
    );
  } else if (scene === 0) {
    shown = <div className="pg-demo-card pg-demo-dark" key="title"><strong className="pg-logo">Quizeo</strong><h1>Ce soir, on joue !</h1><p>La télé au milieu, un téléphone chacun</p></div>;
  } else if (scene < LAST) {
    shown = (
      <div className="pg-demo-card pg-demo-dark" key="also">
        <h1>Et aussi…</h1>
        <ul>{ALSO.map((id, i) => <li key={id} className={`pg-${id}`} style={{ animationDelay: `${0.4 + i * 0.16}s` }}><GameArt id={id} />{GAMES[id].name}</li>)}</ul>
      </div>
    );
  } else {
    shown = (
      <div className="pg-demo-card pg-demo-dark" key="join">
        <h1>{GAME_IDS.length} jeux, un seul code</h1>
        {pin && <QrCode text={`${joinUrl}/?pin=${pin}`} label="QR code pour rejoindre la soirée" />}
        {pin && <strong className="pg-pin">{pin}</strong>}
        <p>{pin ? address : 'Touchez l’écran pour jouer'}</p>
      </div>
    );
  }

  return (
    <div className="pg-demo" data-scene={clip?.id ?? ['title', 'also', 'join'][scene === 0 ? 0 : scene - LAST + 2]} data-open={open}>
      {shown}
      <button className="pg-demo-exit" onClick={onExit}>Arrêter la démo</button>
    </div>
  );
}
