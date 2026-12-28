import { useEffect, useState } from 'react';
import { NetworkPlayer, QuizTrack } from '../../types';
import { isWeb } from '../../lib/platform';
import { ReportButton } from '../ReportButton';
import { TeamDot, TeamScores } from './TeamScores';
import { NetworkGameState } from '../../hooks/useNetworkGame';

interface NetworkGameControlProps {
  phase: 'waiting' | 'countdown' | 'playing' | 'reveal';
  state: NetworkGameState;
  track: QuizTrack | null;
  online: number;
  joinLabel: string;
  /** What the players have to guess. */
  question: string;
  /** The question is about the film, so it comes first in the answer. */
  askFilm: boolean;
  /** Seconds before the next round starts by itself, 0 when the host decides. */
  autoNext: number;
  onReveal: () => void;
  onPause: (paused: boolean) => void;
  onSkip: () => void;
  onJudge: (correct: boolean, showAnswer: boolean) => void;
  onAdjust: (name: string, delta: number) => void;
  onNextRound: () => void;
  onEndGame: () => void;
}

const ADJUSTMENT = 500;
const SHOWN = 8;

export const Lives = ({ player }: { player: NetworkPlayer }) =>
  player.lives === null ? null : (
    <small className="net-lives">{player.lives ? '❤️'.repeat(player.lives) : `éliminé manche ${player.out}`}</small>
  );

export function NetworkGameControl({
  phase, state, track, online, joinLabel, question, askFilm, autoNext,
  onReveal, onPause, onSkip, onJudge, onAdjust, onNextRound, onEndGame,
}: NetworkGameControlProps) {
  const { round, totalRounds, answered, players, teams, options, reveal, finale, paused, buzz, gameOptions } = state;
  const isLastRound = round >= totalRounds || Boolean(reveal?.over);
  const [peeked, setPeeked] = useState(false);
  const [editing, setEditing] = useState(false);
  useEffect(() => setPeeked(false), [buzz?.name, round, phase]);
  const showAnswer = track && (phase === 'reveal' || (buzz && peeked));

  return (
    <div className="net-game">
      <div className="net-game-header">
        <span className="net-round-badge">Manche {round} / {totalRounds}</span>
        {finale && phase !== 'waiting' && phase !== 'countdown' && <span className="net-finale">🏁 Finale : points doublés</span>}
        <span className="net-join-reminder">{joinLabel}</span>
        {phase === 'playing' && !gameOptions.buzzer && (
          <span className="net-answer-count">{answered} / {online} répondu{answered > 1 ? 's' : ''}</span>
        )}
      </div>

      {phase === 'waiting' && <p className="net-stage">Chargement de l'extrait…</p>}
      {phase === 'countdown' && <p className="net-stage net-stage--count">{state.countdown}</p>}

      {phase === 'playing' && (
        <p className="net-stage" role="status">
          {buzz ? <span className="net-buzz"><TeamDot team={buzz.team} />🔔 {buzz.name} répond !</span> : paused ? '⏸ Pause' : question}
        </p>
      )}

      {showAnswer && (
        <div className="net-answer">
          {track.cover_url && <img src={track.cover_url} alt="" />}
          <div>
            <strong>{askFilm && track.film ? track.film.film : track.title}</strong>
            <span>{askFilm ? `${track.title} — ${track.artist}` : track.artist}</span>
          </div>
        </div>
      )}

      {(phase === 'playing' || phase === 'reveal') && options.length > 0 && (
        <div className="net-options-preview">
          {options.map((opt, i) => (
            <div
              key={opt}
              className={`net-option-preview${phase === 'reveal' && reveal?.correct_index === i ? ' correct' : ''}`}
            >
              {opt}
            </div>
          ))}
        </div>
      )}

      {phase === 'reveal' && Boolean(reveal?.out.length) && (
        <p className="net-out">💀 {reveal!.out.slice(0, 5).join(', ')}{reveal!.out.length > 5 ? ` et ${reveal!.out.length - 5} autres` : ''} : éliminé{reveal!.out.length > 1 ? 's' : ''}</p>
      )}
      {phase === 'reveal' && <TeamScores teams={teams} />}
      {phase === 'reveal' && (
        <div className="net-leaderboard">
          {(editing ? players : players.slice(0, SHOWN)).map((p, i) => {
            const delta = reveal?.deltas.find((d) => d.name === p.name);
            return (
              <div key={p.name} className="net-lb-row" style={{ animationDelay: `${i * 0.04}s` }}>
                <span className="net-lb-rank">{['🥇', '🥈', '🥉'][i] ?? i + 1}</span>
                <span className="net-lb-name"><TeamDot team={p.team} />{p.name} <Lives player={p} /></span>
                {editing && [-ADJUSTMENT, ADJUSTMENT].map((n) => (
                  <button key={n} className="net-adjust" onClick={() => onAdjust(p.name, n)} aria-label={`${n > 0 ? 'Ajouter' : 'Retirer'} ${ADJUSTMENT} points à ${p.name}`}>
                    {n > 0 ? '+' : '−'}{ADJUSTMENT}
                  </button>
                ))}
                {!editing && delta?.tried && (
                  <span className={`net-lb-delta ${delta.correct ? 'correct' : 'wrong'}`}>
                    {delta.correct ? `+${delta.delta.toLocaleString('fr')}` : '✗'}
                  </span>
                )}
                <span className="net-lb-score">{p.score.toLocaleString('fr')}</span>
              </div>
            );
          })}
        </div>
      )}

      {isWeb && phase === 'reveal' && track && <ReportButton key={round} track={track} />}

      <div className="net-actions">
        {phase === 'playing' && buzz && (
          <>
            {!peeked && <button className="net-action-btn net-action-end" onClick={() => setPeeked(true)}>Voir la réponse</button>}
            <button className="net-action-btn net-action-end" onClick={() => onJudge(false, peeked)}>✗ Faux</button>
            <button className="net-action-btn net-action-next" onClick={() => onJudge(true, peeked)}>✓ Juste</button>
          </>
        )}
        {(phase === 'playing' || (phase === 'reveal' && autoNext > 0) || (phase === 'reveal' && paused)) && !buzz && (
          <button className="net-action-btn net-action-end" onClick={() => onPause(!paused)}>{paused ? '▶ Reprendre' : '⏸ Pause'}</button>
        )}
        {phase === 'playing' && !buzz && (
          <>
            <button className="net-action-btn net-action-end" onClick={onSkip}>⏭ Passer</button>
            <button className="net-action-btn net-action-reveal" onClick={onReveal}>Révéler la réponse</button>
          </>
        )}
        {phase === 'reveal' && (
          <button className="net-action-btn net-action-end" aria-pressed={editing} onClick={() => setEditing(!editing)}>
            {editing ? 'Fermer la correction' : 'Corriger les scores'}
          </button>
        )}
        {phase === 'reveal' && !isLastRound && (
          <button className="net-action-btn net-action-end" onClick={onEndGame}>Arrêter là</button>
        )}
        {phase === 'reveal' && (
          <button className="net-action-btn net-action-next" onClick={isLastRound ? onEndGame : onNextRound}>
            {isLastRound ? 'Voir le podium' : 'Manche suivante →'}{autoNext > 0 && ` (${autoNext})`}
          </button>
        )}
      </div>
    </div>
  );
}
