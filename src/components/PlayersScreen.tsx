/** Progress of the players who chose to keep it. Web only. */

import { useEffect, useState } from 'react';
import { useMenuMusic } from '../lib/menuMusic';
import { forgetName, loadNames } from '../lib/names';
import { PlayerProfile, deleteProfile, getProfiles } from '../lib/platform';

const KIND_LABEL: Record<string, string> = {
  title: 'Titre', artist: 'Artiste', both: 'Titre et artiste', film: 'Film ou série', decade: 'Décennie',
};
const percent = (t: { correct: number; rounds: number }) => (t.rounds ? Math.round((t.correct / t.rounds) * 100) : 0);

function PlayerCard({ player, onDelete }: { player: PlayerProfile; onDelete: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const themes = [...player.themes].sort((a, b) => b.games - a.games || b.rounds - a.rounds).slice(0, 5);
  const recent = player.history.slice(-20);

  return (
    <details className="reports-card">
      <summary>
        <strong>{player.name}</strong> · {player.games} partie{player.games > 1 ? 's' : ''} · {player.wins} victoire{player.wins > 1 ? 's' : ''} · {percent(player)} % de réussite
        {themes[0] && ` · joue surtout ${themes[0].name}`}
      </summary>
      <h3>Réussite, partie après partie</h3>
      <div className="player-chart" role="img" aria-label={`Réussite des dernières parties : ${recent.map((g) => `${percent(g)} %`).join(', ')}`}>
        {recent.map((g) => <i key={g.at} style={{ height: `${percent(g)}%` }} title={`${g.theme} : ${g.correct} / ${g.rounds}`} />)}
      </div>
      <h3>Thèmes les plus joués</h3>
      <ul>{themes.map((t) => <li key={t.name}><span>{t.name} ({t.games} partie{t.games > 1 ? 's' : ''})</span><strong>{percent(t)} %</strong></li>)}</ul>
      <h3>Par question</h3>
      <ul>{player.kinds.map((k) => <li key={k.name}><span>{KIND_LABEL[k.name] ?? k.name}</span><strong>{percent(k)} %</strong></li>)}</ul>
      <p>
        Meilleure série : {player.bestStreak}.
        {player.correct > 0 && ` Temps moyen d'une bonne réponse : ${(player.correctMs / player.correct / 1000).toLocaleString('fr', { maximumFractionDigits: 1 })} s.`}
      </p>
      <button className="btn-ghost btn-small" onClick={() => (confirming ? onDelete() : setConfirming(true))}>
        {confirming ? 'Confirmer : effacer définitivement' : 'Effacer ce profil'}
      </button>
    </details>
  );
}

/** `onNames`: the names left, once one is forgotten. */
export function PlayersScreen({ onExit, onNames }: { onExit: () => void; onNames: (names: string[]) => void }) {
  useMenuMusic();
  const [players, setPlayers] = useState<PlayerProfile[] | null>(null);
  const [error, setError] = useState('');
  const [names, setNames] = useState(loadNames);
  const forget = (name: string) => { const left = forgetName(name); setNames(left); onNames(left); };
  const run = (request: Promise<PlayerProfile[]>) => {
    setError('');
    request.then(setPlayers).catch((e: Error) => setError(e.message));
  };
  useEffect(() => run(getProfiles()), []);

  const themes = new Map<string, number>();
  players?.forEach((p) => p.themes.forEach((t) => themes.set(t.name, (themes.get(t.name) ?? 0) + t.games)));
  const popular = [...themes].sort((a, b) => b[1] - a[1]).slice(0, 5);

  return (
    <div className="screen quiz-screen">
      <div className="quiz-header">
        <button className="btn-ghost" onClick={onExit}>← Retour</button>
        <h1 className="quiz-title">Joueurs</h1>
        <div style={{ width: 80 }} />
      </div>
      <div className="quiz-body">
        {error && <p className="web-gate-error" role="alert">{error}</p>}
        {popular.length > 0 && <p className="quiz-hint">Thèmes préférés du groupe : {popular.map(([name]) => name).join(', ')}</p>}
        {players?.map((p) => <PlayerCard key={p.id} player={p} onDelete={() => run(deleteProfile(p.id))} />)}
        {players?.length === 0 && (
          <p className="quiz-hint">Personne pour l'instant. Les joueurs cochent « Garder ma progression » en rejoignant une partie en ligne.</p>
        )}
        {names.length > 0 && (
          <section className="known-players" aria-labelledby="known-players">
            <h2 id="known-players">Prénoms proposés</h2>
            <p className="quiz-hint">Les téléphones qui scannent le code les proposent. Touche un prénom pour l'oublier.</p>
            <ul>{names.map((name) => <li key={name}><button className="btn-ghost btn-small" onClick={() => forget(name)} aria-label={`Oublier ${name}`}>{name} ✕</button></li>)}</ul>
          </section>
        )}
      </div>
    </div>
  );
}
