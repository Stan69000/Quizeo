/**
 * Host screen of the online mode: plays the music, shows the PIN, drives the rounds.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { QuizTrack, QuizSettings } from '../../types';
import { NetworkGame } from '../../hooks/useNetworkGame';
import { useMenuMusic } from '../../lib/menuMusic';
import { MIN_FILMS, QUESTION_LABEL, answerFor, buildQcmOptions, countFilms, finalStretch, pickStartOffset, pickTarget, shuffle } from '../../lib/quiz';
import { reportedTrack, usePublicUrl } from '../../lib/platform';
import { playBuzzSound, playCountdownStep, playPodiumSound, playRevealSound, playWarningSound } from '../../lib/sound';
import { REACTIONS } from '../../lib/teams';
import { Concert } from '../PartyScene';
import { NetworkLobby } from './NetworkLobby';
import { NetworkGameControl } from './NetworkGameControl';
import { NetworkFinal } from './NetworkFinal';

interface NetworkQuizScreenProps {
  game: NetworkGame;
  tracks: QuizTrack[];
  /** Indices of the tracks to play, in order. */
  order: number[];
  settings: QuizSettings;
  theme: string;
  durationSeconds: number;
  /** Another game in the same room, with other songs. */
  onReplay: () => void;
  onChangeMusic: () => void;
  onEvening?: () => void;
  /** Starts without waiting for a click in the lobby. */
  autoStart?: boolean;
  onFullscreen: () => void;
  onExit: () => void;
}

const LOAD_TIMEOUT_MS = 8000;
const AUTO_NEXT_SECONDS = 6;

const ERRORS: Record<string, string> = {
  CONNECTION_FAILED: 'Impossible de joindre le serveur de jeu.',
  DISCONNECTED: 'La connexion est perdue et la partie est fermée.',
  ROOM_NOT_FOUND: 'La partie a été fermée pendant la coupure.',
  ROOM_CLOSED: 'La partie a été fermée.',
  AUTH_REQUIRED: 'Le code hôte a expiré. Recharge la page.',
  SERVER_FULL: 'Trop de parties en cours. Réessaie plus tard.',
};

function loadPreview(audio: HTMLAudioElement, url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      window.clearTimeout(timer);
      audio.removeEventListener('canplaythrough', onReady);
      audio.removeEventListener('error', onError);
      resolve(ok);
    };
    const onReady = () => done(true);
    const onError = () => done(false);
    // iOS may never fire canplaythrough: enough data to start is good enough.
    const timer = window.setTimeout(() => done(audio.readyState >= 2), LOAD_TIMEOUT_MS);
    audio.addEventListener('canplaythrough', onReady);
    audio.addEventListener('error', onError);
    audio.src = url;
    audio.load();
  });
}

const FINALE_MIN_SECONDS = 5;

export function NetworkQuizScreen({ game, tracks, order, theme, settings, durationSeconds, onReplay, onChangeMusic, onEvening, autoStart = false, onFullscreen, onExit }: NetworkQuizScreenProps) {
  const { state, send } = game;
  useMenuMusic(state.phase === 'lobby' || state.phase === 'final');
  const joinUrl = usePublicUrl(settings.serverUrl);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [current, setCurrent] = useState<QuizTrack | null>(null);
  const [target, setTarget] = useState(settings.target);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const offsetRef = useRef(0);

  // Chosen tracks first; the others only replace a preview that does not load.
  const queueRef = useRef<number[]>([]);
  const handleStart = useCallback(() => {
    const spares = shuffle(tracks.map((_, i) => i).filter((i) => !order.includes(i)));
    queueRef.current = [...order, ...spares];
    send({ type: 'start_game', total_rounds: order.length, theme });
  }, [tracks, order, theme, send]);

  const online = state.players.filter((p) => p.connected && p.lives !== 0).length;
  const autoRef = useRef(autoStart);
  useEffect(() => {
    if (!autoRef.current || state.phase !== 'lobby' || online === 0) return;
    autoRef.current = false;
    handleStart();
  }, [state.phase, online, handleStart]);

  // The server is ready for a round: load the music first, then ask the question.
  useEffect(() => {
    if (state.phase !== 'waiting' || state.reconnecting) return;
    const audio = audioRef.current;
    if (!audio) return;
    let cancelled = false;

    (async () => {
      audio.pause();
      while (queueRef.current.length > 0) {
        const index = queueRef.current[0];
        const loaded = await loadPreview(audio, tracks[index].preview_url);
        if (cancelled) return;
        queueRef.current.shift();
        const roundTarget = pickTarget(tracks[index], settings.target, countFilms(tracks) >= MIN_FILMS);
        const options = buildQcmOptions(tracks, index, roundTarget);
        if (!loaded || options.length < 2) continue;

        const isFinale = state.gameOptions.finale && state.totalRounds > 1 && state.round === state.totalRounds;
        const seconds = isFinale ? Math.min(durationSeconds, Math.max(FINALE_MIN_SECONDS, Math.round(durationSeconds / 2))) : durationSeconds;
        offsetRef.current = pickStartOffset(settings.difficulty, seconds);
        audio.currentTime = offsetRef.current;
        setCurrent(tracks[index]);
        setTarget(roundTarget);
        send({
          type: 'start_round',
          options,
          correct_index: options.indexOf(answerFor(tracks[index], roundTarget)),
          duration_ms: seconds * 1000,
          label: QUESTION_LABEL[roundTarget],
          track: reportedTrack(tracks[index]),
          kind: roundTarget,
        });
        return;
      }
      send({ type: 'end_game' });
    })();

    return () => { cancelled = true; };
  }, [state.phase, state.round, state.totalRounds, state.gameOptions, state.reconnecting, tracks, settings, durationSeconds, send]);

  const play = useCallback(() => {
    audioRef.current?.play()
      .then(() => setSoundBlocked(false))
      .catch((e: Error) => { if (e.name === 'NotAllowedError') setSoundBlocked(true); });
  }, []);

  useEffect(() => {
    if (state.phase === 'playing') play();
    if (state.phase === 'final' || state.phase === 'error') audioRef.current?.pause();
  }, [state.phase, state.round, play]);

  // The music stops during a pause and while somebody answers.
  const frozen = state.paused || state.buzz !== null;
  const wasFrozen = useRef(false);
  useEffect(() => {
    if (frozen) audioRef.current?.pause();
    else if (wasFrozen.current && (state.phase === 'playing' || state.phase === 'reveal')) play();
    wasFrozen.current = frozen;
  }, [frozen, state.phase, play]);
  const buzzed = state.buzz?.name;
  const buzzedTeam = state.buzz?.team ?? 0;
  useEffect(() => { if (buzzed) playBuzzSound(buzzedTeam); }, [buzzed, buzzedTeam]);

  const { countdown, reveal } = state;
  useEffect(() => {
    if (state.phase === 'waiting' && finalStretch(state.round, state.totalRounds)) playWarningSound();
    if (state.phase === 'reveal') playRevealSound(Boolean(reveal?.deltas.some((d) => d.correct)));
    if (state.phase === 'final') playPodiumSound();
    // One sound per change of screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phase]);
  useEffect(() => { if (state.phase === 'countdown') playCountdownStep(countdown); }, [state.phase, countdown]);

  const [editing, setEditing] = useState(false);
  useEffect(() => setEditing(false), [state.phase, state.round]);
  const [autoNext, setAutoNext] = useState(0);
  useEffect(() => {
    if (!settings.jukebox || state.phase !== 'reveal' || state.reconnecting || state.paused || editing) { setAutoNext(0); return; }
    let left = AUTO_NEXT_SECONDS;
    setAutoNext(left);
    const timer = window.setInterval(() => {
      left -= 1;
      setAutoNext(left);
      if (left > 0) return;
      window.clearInterval(timer);
      send({ type: 'next_round' }); // the server ends the game after the last round
    }, 1000);
    return () => window.clearInterval(timer);
  }, [settings.jukebox, state.phase, state.round, state.reconnecting, state.paused, editing, send]);

  return (
    <div className="screen quiz-screen net-screen">
      <audio ref={audioRef} preload="auto" />
      {state.reconnecting && state.phase !== 'error' && (
        <p className="net-banner" role="status">Connexion perdue, reconnexion en cours…</p>
      )}
      {soundBlocked && (
        <button className="net-banner" onClick={play}>🔇 Le navigateur bloque le son. Clique ici pour l'activer.</button>
      )}

      {state.round > 0 && (
        <Concert round={state.round} cover={state.phase === 'reveal' ? current?.cover_url : null} dancing={state.phase === 'final' || ((state.phase === 'playing' || state.phase === 'reveal') && !frozen)} />
      )}
      <div className="net-reactions" aria-hidden="true">
        {state.reactions.map((r) => (
          <span key={r.key} style={{ left: `${8 + ((r.key * 37) % 84)}%` }}>{REACTIONS[r.emoji]}<small>{r.name}</small></span>
        ))}
      </div>

      {state.phase === 'connecting' && (
        <div className="net-loading">
          <div className="net-spinner" />
          <p className="net-loading-text">Connexion au serveur…</p>
        </div>
      )}

      {state.phase === 'error' && (
        <div className="net-error">
          <p className="net-error-title">Partie interrompue</p>
          <p className="net-error-sub">{ERRORS[state.error ?? ''] ?? state.error}</p>
          <button className="net-action-btn net-action-next" onClick={onExit}>Retour</button>
        </div>
      )}

      {state.phase === 'lobby' && (
        <NetworkLobby
          pin={state.pin}
          joinUrl={joinUrl}
          remoteUrl={`${joinUrl}/animateur#${state.pin}.${state.remoteKey}`}
          remote={state.remote}
          players={state.players}
          rounds={order.length}
          options={state.gameOptions}
          onConfigure={(options) => send({ type: 'configure', ...options })}
          onStart={handleStart}
          locked={state.locked}
          onLock={(on) => send({ type: 'lock', on })}
          onKick={(name) => send({ type: 'kick_player', name })}
          onChangeMusic={onChangeMusic}
          onFullscreen={onFullscreen}
          onClose={onExit}
        />
      )}

      {state.phase === 'final' && <NetworkFinal rankings={state.players} teams={state.teams} theme={theme} closed={state.closed} onReplay={onReplay} onChangeMusic={onChangeMusic} onEvening={state.evening.games.length > 0 ? onEvening : undefined} onClose={onExit} />}

      {(['waiting', 'countdown', 'playing', 'reveal'] as const).map((phase) => phase === state.phase && (
        <NetworkGameControl
          key="game"
          phase={phase}
          state={state}
          track={current}
          online={online}
          joinLabel={`${joinUrl.replace(/^https?:\/\//, '')} · code ${state.pin}`}
          onReveal={() => send({ type: 'reveal_answer' })}
          onPause={(paused) => send({ type: paused ? 'pause' : 'resume' })}
          onSkip={() => send({ type: 'skip_round' })}
          onJudge={(correct, showAnswer) => send({ type: 'judge', correct, show_answer: showAnswer })}
          onAdjust={(name, delta) => send({ type: 'adjust_score', name, delta })}
          question={QUESTION_LABEL[target]}
          askFilm={target === 'film'}
          autoNext={autoNext}
          editing={editing}
          onEdit={setEditing}
          onNextRound={() => send({ type: 'next_round' })}
          onEndGame={() => send({ type: 'end_game' })}
        />
      ))}
    </div>
  );
}
