import { NetworkPlayer, NetworkTeam } from '../../types';
import { TEAMS } from '../../lib/teams';
import { Confetti } from '../PartyScene';
import { ShareImageButton } from '../ShareImageButton';
import { Lives } from './NetworkGameControl';
import { TeamDot, TeamScores } from './TeamScores';

interface NetworkFinalProps {
  rankings: NetworkPlayer[];
  teams: NetworkTeam[];
  theme: string;
  /** One score for everybody instead of a podium. */
  together?: { score: number; best: number };
  /** The room is gone: too late for a rematch. */
  closed: boolean;
  onReplay: () => void;
  onChangeMusic?: () => void;
  /** Ranking of the evening, when the room hosts several games. */
  onEvening?: () => void;
  onClose: () => void;
}

const SHOWN = 10;
const RANK_EMOJI = ['🥇', '🥈', '🥉'];

/** Same words on the phones, in game-server/public/player.js. */
const teamWord = ({ score, best }: { score: number; best: number }) =>
  !best ? 'Merci les artistes !' : score >= best * 0.7 ? 'Vous lisez dans les pensées !' : score >= best * 0.35 ? 'Quelle belle équipe !' : 'Chacun ses idées, et c’est très bien !';

export function NetworkFinal({ rankings, teams, theme, closed, together, onReplay, onChangeMusic, onEvening, onClose }: NetworkFinalProps) {
  const winners = teams.filter((t) => t.size > 0 && t.score === teams[0].score);
  const top3 = rankings.slice(0, 3);
  /** In Synchro only teams score: ranking their members would make no sense. Same rule in game-server/public/player.js. */
  const teamsOnly = teams.length > 0 && rankings.every((p) => p.score === teams.find((t) => t.id === p.team)?.score);

  return (
    <>
      <div className="net-final">
        <Confetti />
        <div className="net-final-title">{together ? (together.best ? 'Résultat de l’équipe' : 'C’était beau') : '🏆 Résultats finaux'}</div>
        {winners.length > 0 && (
          <p className="net-winner">
            {winners.length === 1 ? `Les ${TEAMS[winners[0].id].name} gagnent !` : 'Égalité entre les équipes !'}
          </p>
        )}
        {top3[0]?.lives != null && <p className="net-winner">{top3[0].name} a tenu le plus longtemps !</p>}
        <TeamScores teams={teams} />

        {together ? (
          <>
            <p className="net-winner">{teamWord(together)}</p>
            {together.best > 0 && <p className="net-team-score">{together.score.toLocaleString('fr')} points</p>}
            <p className="net-final-more">{together.best > 0 ? `sur ${together.best.toLocaleString('fr')} possibles, avec` : 'Avec'} {rankings.map((p) => p.name).join(', ')}</p>
          </>
        ) : teamsOnly ? (
          teams.map((t) => <p key={t.id} className="net-final-more"><TeamDot team={t.id} />{rankings.filter((p) => p.team === t.id).map((p) => p.name).join(', ')}</p>)
        ) : <>
        {/* Podium */}
        <div className="net-podium">
          {[top3[1], top3[0], top3[2]].map((p, di) => {
            if (!p) return <div key={di} className="net-podium-slot" />;
            const classes = ['second', 'first', 'third'];
            return (
              <div key={p.name} className={`net-podium-slot net-podium-${classes[di]}`}>
                <div className="net-podium-avatar">{p.name.slice(0, 2).toUpperCase()}</div>
                <div className="net-podium-name"><TeamDot team={p.team} />{p.name}</div>
                <div className="net-podium-score">{p.score.toLocaleString('fr')} pts</div>
                <div className="net-podium-bar">
                  {RANK_EMOJI[di === 1 ? 0 : di === 0 ? 1 : 2]}
                </div>
              </div>
            );
          })}
        </div>

        {/* The others */}
        <div className="net-final-list">
          {rankings.slice(3, SHOWN).map((p, i) => (
            <div key={p.name} className="net-lb-row" style={{ animationDelay: `${i * 0.05}s` }}>
              <span className="net-lb-rank">{i + 4}</span>
              <span className="net-lb-name"><TeamDot team={p.team} />{p.name} <Lives player={p} /></span>
              <span className="net-lb-score">{p.score.toLocaleString('fr')} pts</span>
            </div>
          ))}
          {rankings.length > SHOWN && (
            <p className="net-final-more">
              Et {rankings.length - SHOWN} autre{rankings.length > SHOWN + 1 ? 's' : ''} : chacun voit sa place sur son téléphone.
            </p>
          )}
        </div>
        </>}

        {closed && <p className="net-final-more">La salle s'est fermée. La prochaine partie aura un nouveau code.</p>}
      </div>
      {/* Out of the scrolling part: the rematch is always in reach. */}
      <div className="net-actions net-final-actions">
        <button className="net-action-btn net-action-end" onClick={onClose}>Terminer</button>
        {!together && !teamsOnly && <ShareImageButton className="net-action-btn net-action-end" result={{ theme, players: rankings, teams }} />}
        {!closed && onChangeMusic && <button className="net-action-btn net-action-end" onClick={onChangeMusic}>Changer la musique</button>}
        {!closed && <button className={`net-action-btn ${onEvening ? 'net-action-end' : 'net-action-next'}`} onClick={onReplay}>Rejouer avec les mêmes joueurs</button>}
        {onEvening && <button className="net-action-btn net-action-next" onClick={onEvening}>Classement de la soirée</button>}
      </div>
    </>
  );
}
