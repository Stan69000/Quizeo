import { NetworkTeam } from '../../types';
import { TEAMS } from '../../lib/teams';

export const TeamDot = ({ team }: { team: number | null }) =>
  team === null ? null : <span className="team-dot" style={{ background: TEAMS[team].color }} title={TEAMS[team].name} />;

export function TeamScores({ teams }: { teams: NetworkTeam[] }) {
  const playing = teams.filter((t) => t.size > 0);
  if (playing.length === 0) return null;
  return (
    <div className="team-scores">
      {playing.map((t) => (
        <div key={t.id} style={{ borderColor: TEAMS[t.id].color }}>
          <span>{TEAMS[t.id].name}</span>
          <strong>{t.score.toLocaleString('fr')}</strong>
        </div>
      ))}
    </div>
  );
}
