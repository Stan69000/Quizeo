import { NetworkPlayer, NetworkTeam } from '../../types';
import { TEAMS } from '../../lib/teams';
import { Confetti } from '../PartyScene';
import { Lives } from './NetworkGameControl';
import { TeamDot, TeamScores } from './TeamScores';

interface NetworkFinalProps {
  rankings: NetworkPlayer[];
  teams: NetworkTeam[];
  onClose: () => void;
}

const SHOWN = 10;
const RANK_EMOJI = ['🥇', '🥈', '🥉'];

export function NetworkFinal({ rankings, teams, onClose }: NetworkFinalProps) {
  const winners = teams.filter((t) => t.size > 0 && t.score === teams[0].score);
  const top3 = rankings.slice(0, 3);

  return (
    <div className="net-final">
      <Confetti />
      <div className="net-final-title">🏆 Résultats finaux</div>
      {winners.length > 0 && (
        <p className="net-winner">
          {winners.length === 1 ? `Les ${TEAMS[winners[0].id].name} gagnent !` : 'Égalité entre les équipes !'}
        </p>
      )}
      {top3[0]?.lives != null && <p className="net-winner">{top3[0].name} a tenu le plus longtemps !</p>}
      <TeamScores teams={teams} />

      {/* Podium */}
      <div className="net-podium">
        {[top3[1], top3[0], top3[2]].map((p, di) => {
          if (!p) return <div key={di} className="net-podium-slot" />;
          const heights = [90, 120, 70];
          const classes = ['second', 'first', 'third'];
          return (
            <div key={p.name} className={`net-podium-slot net-podium-${classes[di]}`}>
              <div className="net-podium-avatar">{p.name.slice(0, 2).toUpperCase()}</div>
              <div className="net-podium-name">{p.name}</div>
              <div className="net-podium-score">{p.score.toLocaleString('fr')} pts</div>
              <div className="net-podium-bar" style={{ height: heights[di] }}>
                {RANK_EMOJI[di === 1 ? 0 : di === 0 ? 1 : 2]}
              </div>
            </div>
          );
        })}
      </div>

      {/* Full list */}
      <div className="net-final-list">
        {rankings.slice(0, SHOWN).map((p, i) => (
          <div key={p.name} className="net-lb-row" style={{ animationDelay: `${i * 0.05}s` }}>
            <span className="net-lb-rank">{RANK_EMOJI[i] ?? i + 1}</span>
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

      <button className="net-action-btn net-action-end" onClick={onClose}>
        Terminer
      </button>
    </div>
  );
}
