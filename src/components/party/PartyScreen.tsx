/** Big screen of the party games: the server asks, times and scores. */

import { CSSProperties, useEffect, useState } from 'react';
import { NetworkGame } from '../../hooks/useNetworkGame';
import { PartyGameId, PartyOption, PartyView } from '../../types';
import { useMenuMusic } from '../../lib/menuMusic';
import { playCountdownSound, playPodiumSound, playRevealSound } from '../../lib/sound';
import { REACTIONS } from '../../lib/teams';
import { NetworkFinal } from '../network/NetworkFinal';
import { GAMES, GameArt, Rules } from './games';
import { Drawing, MysteryPhoto, NumberReveal, TogetherReveal } from './PartyBoards';
import { StoryBoard } from './StoryBoard';
import { WorldBoard } from './WorldBoard';
import { BandBoard } from './BandBoard';

interface PartyScreenProps {
  game: NetworkGame;
  joinUrl: string;
  onEvening: () => void;
  onHome: () => void;
}

const SHOWN = 8;
const HINT: Record<PartyGameId, string> = {
  bluff: 'Inventez une fausse réponse', who: 'Votez en secret', number: 'Donnez un nombre, le plus proche gagne', photo: 'Répondez sur vos téléphones', draw: '',
  together: 'Écrivez tous la même chose, sans vous parler', chain: '', world: '', band: '',
};
/** What comes after a reveal. */
const NEXT: Partial<Record<PartyGameId, string>> = { chain: 'Histoire suivante', world: 'Décor suivant', band: 'Morceau suivant' };
/** Games without a podium. */
const isTogether = (game: PartyGameId) => ['together', 'chain', 'world', 'band'].includes(game);

function nextLabel({ game, stage, last }: PartyView): string {
  if (stage === 'intro') return 'Commencer';
  if (stage === 'reveal') return !last ? NEXT[game] ?? 'Question suivante' : isTogether(game) ? 'Terminer' : 'Voir le podium';
  return stage === 'tune' ? 'On joue !' : stage === 'play' ? 'Passer' : game === 'world' ? 'C’est fini' : 'Ne plus attendre';
}

export function PartyScreen({ game, joinUrl, onEvening, onHome }: PartyScreenProps) {
  const { state, send } = game;
  const { party, phase } = state;
  const stage = phase === 'final' ? 'final' : party?.stage;
  useMenuMusic(stage === 'intro' || stage === 'final');

  useEffect(() => {
    if (stage && ['write', 'draw', 'vote'].includes(stage)) playCountdownSound(1);
    if (stage === 'reveal' && party?.game !== 'chain') playRevealSound(true);
    if (stage === 'final') playPodiumSound();
  }, [stage, party?.round]);

  // A rematch goes through the lobby.
  if (phase === 'lobby') return <div className="screen" />;

  if (phase === 'error' || !party) {
    return (
      <div className="screen quiz-screen net-screen">
        <div className="net-error">
          <p className="net-error-title">Partie interrompue</p>
          <p className="net-error-sub">La connexion avec la salle est perdue.</p>
          <button className="net-action-btn net-action-next" onClick={onHome}>Retour</button>
        </div>
      </div>
    );
  }

  if (phase === 'final') {
    return (
      <div className="screen quiz-screen net-screen">
        <NetworkFinal
          rankings={state.players} teams={[]} theme={party.name} together={party.together} closed={state.closed}
          onReplay={() => send({ type: 'start_party', game: party.game, rounds: party.rounds })}
          onEvening={state.evening.games.length > 0 ? onEvening : undefined}
          onClose={onHome}
        />
      </div>
    );
  }

  const asking = party.stage !== 'intro' && party.stage !== 'reveal';
  return (
    <div className={`pg-screen pg-${party.game}`}>
      {state.reconnecting && <p className="net-banner" role="status">Connexion perdue, reconnexion en cours…</p>}
      <div className="net-reactions" aria-hidden="true">
        {state.reactions.map((r) => <span key={r.key} style={{ left: `${8 + ((r.key * 37) % 84)}%` }}>{REACTIONS[r.emoji]}<small>{r.name}</small></span>)}
      </div>

      <header className="pg-bar">
        <strong>{party.name}{party.round > 0 && ` · ${party.round} / ${party.total}`}</strong>
        <span>{joinUrl.replace(/^https?:\/\//, '')} · code {state.pin}</span>
      </header>

      {party.stage === 'intro' ? (
        <div className="pg-stage pg-intro">
          <GameArt id={party.game} />
          <div>
            <h1>{GAMES[party.game].name}</h1>
            <Rules id={party.game} />
          </div>
        </div>
      ) : party.game === 'draw' ? (
        <Drawing key={party.round} party={party} strokes={state.strokes} />
      ) : party.game === 'chain' ? (
        <StoryBoard party={party} />
      ) : party.game === 'world' ? (
        <WorldBoard key={party.round} party={party} creatures={state.creatures} />
      ) : party.game === 'band' ? (
        <BandBoard key={party.round} party={party} sync={state.sync} hits={state.hits} send={send} />
      ) : party.game === 'photo' ? (
        <MysteryPhoto key={party.round} party={party} />
      ) : (
        <div className="pg-stage" key={`${party.round}-${party.stage}`}>
          <h1 className={party.question.length > 90 || party.options.length > 0 ? 'is-long' : ''}>{party.question}</h1>
          {asking && <p className="pg-hint">{party.game === 'bluff' && party.stage === 'vote' ? 'Laquelle est la vraie ?' : HINT[party.game]}</p>}
          {party.game === 'bluff' && party.stage === 'vote' && (
            <ul className="pg-options">{party.options.map((o) => <li key={o.text}>{o.text}</li>)}</ul>
          )}
          {party.stage === 'reveal' && (party.game === 'bluff' ? <BluffReveal party={party} /> : party.game === 'number' ? <NumberReveal party={party} /> : party.game === 'together' ? <TogetherReveal party={party} /> : <WhoReveal options={party.options} />)}
        </div>
      )}

      <footer className="pg-foot">
        {party.stage === 'reveal' ? <Scores game={game} /> : <Waiting party={party} drawn={state.creatures.length} />}
        <Timer party={party} />
        <div className="pg-controls">
          <button className="pg-line-btn" onClick={() => send({ type: 'end_game' })}>Arrêter là</button>
          <button className="pg-line-btn" onClick={() => send({ type: party.paused ? 'resume' : 'pause' })}>{party.paused ? 'Reprendre' : 'Pause'}</button>
          <button className="pg-btn pg-btn--white" onClick={() => send({ type: 'party_next' })}>
            {nextLabel(party)}
          </button>
        </div>
      </footer>
    </div>
  );
}

function Waiting({ party: { game, stage, waiting, done, musicians }, drawn }: { party: PartyView; drawn: number }) {
  if (stage !== 'intro' && game === 'world') return <p className="pg-waiting" role="status"><strong>{drawn === 0 ? 'Envoyez vos premières créatures' : `${drawn} créature${drawn > 1 ? 's' : ''} à l’écran`}</strong></p>;
  if (stage !== 'intro' && game === 'band') return <p className="pg-waiting"><strong>{musicians?.length ?? 0} musiciens</strong></p>;
  if (stage === 'pick') return <p className="pg-waiting" role="status"><strong>{waiting[0]} choisit un mot</strong></p>;
  const said = stage === 'intro' ? 'prêts' : game === 'chain' ? 'ont fini' : stage === 'draw' ? 'ont trouvé' : 'ont répondu';
  return (
    <p className="pg-waiting" role="status">
      <strong>{done.length} sur {done.length + waiting.length} {said}</strong>
      {waiting.length > 0 && waiting.length <= SHOWN && <span>On attend {waiting.join(', ')}</span>}
    </p>
  );
}

function Timer({ party }: { party: PartyView }) {
  const [left, setLeft] = useState(party.remaining_ms);
  useEffect(() => {
    setLeft(party.remaining_ms);
    if (party.paused) return;
    const end = performance.now() + party.remaining_ms;
    const timer = window.setInterval(() => setLeft(Math.max(0, end - performance.now())), 200);
    return () => window.clearInterval(timer);
  }, [party]);
  return (
    <div className="pg-timer" role="timer" aria-label={`${Math.ceil(left / 1000)} secondes`}>
      <i style={{ transform: `scaleX(${left / party.duration_ms})` }} />
      <span>{party.paused ? 'Pause' : Math.ceil(left / 1000)}</span>
    </div>
  );
}

const people = (names: string[]) => (names.length > 6 ? `${names.length} joueurs` : names.join(', '));
const delay = (i: number) => ({ animationDelay: `${i * 0.45}s` }) as CSSProperties;

function BluffReveal({ party }: { party: PartyView }) {
  return (
    <>
      <ul className="pg-options pg-options--reveal">
        {party.options.map(({ text, truth, authors = [], voters = [] }, i) => (
          <li key={text} className={truth ? 'is-truth' : ''} style={delay(i)}>
            <strong>{text}</strong>
            {truth
              ? <small>{voters.length ? `La vraie réponse, trouvée par ${people(voters)}` : 'La vraie réponse, et personne ne l’a trouvée'}</small>
              : <small>{authors.length ? `Inventé par ${people(authors)}` : 'Un piège de Quizeo'}{voters.length > 0 && ` · a piégé ${people(voters)}`}</small>}
          </li>
        ))}
      </ul>
      {party.fact && <p className="pg-fact" style={delay(party.options.length)}>{party.fact}</p>}
    </>
  );
}

function WhoReveal({ options }: { options: PartyOption[] }) {
  if (!options.length) return <p className="pg-fact">Personne n’a voté.</p>;
  const top = options[0].votes ?? 1;
  return (
    <>
      <ul className="pg-votes">
        {options.slice(0, SHOWN).map((o, i) => (
          <li key={o.text} className={o.chosen ? 'is-chosen' : ''} style={delay(options.length - 1 - i)}>
            <strong>{o.text}</strong>
            <span><i style={{ width: `${(100 * (o.votes ?? 0)) / top}%` }} /></span>
            <b>{o.votes}</b>
          </li>
        ))}
      </ul>
      {!options[0].chosen && <p className="pg-fact">Une voix chacun : personne n’est d’accord, personne ne marque.</p>}
    </>
  );
}

function Scores({ game }: { game: NetworkGame }) {
  const { together } = game.state.party ?? {};
  if (together && !together.best) return <p className="pg-waiting"><strong>Pas de score ici, que du plaisir</strong></p>;
  if (together) return <p className="pg-waiting"><strong>Ensemble : {together.score.toLocaleString('fr')} points</strong></p>;
  return (
    <ol className="pg-scores" aria-label="Scores">
      {game.state.players.slice(0, SHOWN).map((p) => <li key={p.name}>{p.name}<strong>{p.score.toLocaleString('fr')}</strong></li>)}
    </ol>
  );
}
