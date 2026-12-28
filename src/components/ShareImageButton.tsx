import { useState } from 'react';
import '../../game-server/public/result-image.js';
import { NetworkTeam } from '../types';
import { TEAMS } from '../lib/teams';

interface ResultPicture { headline: string; detail: string; players: { name: string; score: number }[]; text?: string }

declare global {
  // Defined by result-image.js, which the phone pages load too.
  // eslint-disable-next-line no-var
  var quizeoResult: { share: (result: ResultPicture) => Promise<string> };
}

type Result = Pick<ResultPicture, 'players'> & { theme: string; teams?: NetworkTeam[]; headline?: string; detail?: string };

function headlineOf({ players, teams = [] }: Result): string {
  const best = teams.filter((t) => t.size > 0 && t.score === teams[0].score);
  if (best.length) return best.length === 1 ? `Les ${TEAMS[best[0].id].name} gagnent !` : 'Égalité entre les équipes !';
  return players[0] ? `Victoire pour ${players[0].name} !` : '';
}

export function ShareImageButton({ className, result }: { className: string; result: Result }) {
  const [message, setMessage] = useState('');

  const share = async () => {
    let said: string;
    try {
      said = await quizeoResult.share({ headline: result.headline ?? headlineOf(result), detail: result.detail ?? result.theme, players: result.players });
    } catch { said = 'Image impossible à créer'; }
    setMessage(said);
    window.setTimeout(() => setMessage(''), 2500);
  };

  return <button className={className} onClick={share}>{message || "Partager l'image"}</button>;
}
