/** Big screen of the party games: the server asks, times and scores. */

import { CSSProperties, ReactNode, useEffect, useState } from 'react';
import { NetworkGame } from '../../hooks/useNetworkGame';
import { PartyGameId, PartyOption, PartyView } from '../../types';
import { useMenuMusic } from '../../lib/menuMusic';
import { playCountdownSound, playPodiumSound, playRevealSound } from '../../lib/sound';
import { fitStage } from '../../lib/fitStage';
import { REACTIONS } from '../../lib/teams';
import { NetworkFinal } from '../network/NetworkFinal';
import { TeamScores } from '../network/TeamScores';
import { GAMES, GameArt, Rules } from './games';
import { Drawing, MysteryPhoto, NumberReveal, TogetherReveal } from './PartyBoards';
import { StoryBoard } from './StoryBoard';
import { WorldBoard } from './WorldBoard';
import { BandBoard } from './BandBoard';
import { SyncBoard } from './SyncBoard';
import { PlayBoard, RaceBoard, isPlayGame } from './PlayBoards';
import { SportBoard } from './SportBoard';
import { TalkBoard, isTalkGame } from './TalkBoards';

interface PartyScreenProps {
  game: NetworkGame;
  joinUrl: string;
  onEvening: () => void;
  onHome: () => void;
  /** Stands for the controls and the code, when robots play alone. */
  demo?: ReactNode;
}

const SHOWN = 8;
const HINT: Partial<Record<PartyGameId, string>> = {
  bluff: 'Inventez une fausse réponse', who: 'Votez en secret', number: 'Donnez un nombre, le plus proche gagne', photo: 'Répondez sur vos téléphones',
  together: 'Écrivez tous la même chose, sans vous parler',
};
/** What comes after a reveal. */
const NEXT: Partial<Record<PartyGameId, string>> = { chain: 'Histoire suivante', world: 'Décor suivant', band: 'Morceau suivant', sync: 'Niveau suivant',
  spy: 'Manche suivante', dial: 'Manche suivante', taboo: 'Tour suivant', mime: 'Manche suivante', list: 'Lettre suivante', wolf: 'Nuit suivante', lie: 'On continue', bomb: 'Manche suivante',
  race: 'Course suivante', steal: 'Coffre suivant', lynx: 'Dessin suivant', sport: 'Défi suivant', spark: 'Tour suivant', monster: 'Monstre suivant', chief: 'Manche suivante',
};
/** What the host's button does while people play aloud. */
const SKIP: Partial<Record<PartyView['stage'], string>> = {
  tune: 'On joue !', play: 'Passer', secret: 'On commence', clue: 'C’est dit', debate: 'On vote', pass: 'C’est parti', talk: 'Fin du tour', check: 'C’est jugé', role: 'La nuit tombe', dawn: 'On en parle', card: 'C’est parti', hot: 'Faire exploser',
  marks: 'C’est parti', move: 'Fin du défi', run: 'Arrêter la course', look: 'La question', ride: 'Arrêter le tour', follow: 'Fin de l’enquête',
};
/** Who the room is waiting for, when it is not everybody. */
const TURN: Partial<Record<PartyView['stage'], string>> = { pick: 'choisit un mot', clue: 'a la parole', guess: 'cherche le mot', pass: 'prend son téléphone' };
const SAID: Partial<Record<PartyView['stage'], string>> = { intro: 'prêts', secret: 'ont vu leur mot', role: 'ont vu leur rôle', debate: 'veulent voter', dawn: 'ont lu', check: 'ont jugé', vote: 'ont voté', night: 'ont touché un prénom',
  run: 'sont arrivés', choose: 'ont choisi', bet: 'ont misé',
};
/** While nobody has to answer. */
const QUIET: Partial<Record<PartyView['stage'], string>> = { move: 'Allez, allez, allez !', talk: 'À voix haute !', hot: 'Personne ne sait quand ça explose', card: 'Personne ne sait quand ça explose', marks: 'Préparez-vous', look: 'Ouvrez l’œil', ride: 'De plus en plus vite !', follow: 'Copiez, sans trahir le chef' };
/** Stages that begin with a sound. */
const RINGS = ['move', 'check', 'write', 'draw', 'vote', 'clue', 'guess', 'talk', 'fill', 'night', 'dawn', 'hot', 'marks', 'run', 'choose', 'bet', 'look', 'follow'];

export function nextLabel({ game, stage, last, together }: PartyView): string {
  if (stage === 'intro') return 'Commencer';
  if (stage === 'reveal') return !last ? NEXT[game] ?? 'Question suivante' : together ? 'Terminer' : 'Voir le podium';
  if (game === 'dial') return 'Ne plus attendre';
  return game === 'world' ? 'C’est fini' : SKIP[stage] ?? 'Ne plus attendre';
}

export function PartyScreen({ game, joinUrl, onEvening, onHome, demo }: PartyScreenProps) {
  const { state, send } = game;
  const { party, phase } = state;
  const stage = phase === 'final' ? 'final' : party?.stage;
  useMenuMusic(!demo && (stage === 'intro' || stage === 'final' || stage === 'follow'));

  useEffect(() => {
    if (stage && RINGS.includes(stage)) playCountdownSound(1);
    if (stage === 'reveal' && party && !['chain', 'bomb'].includes(party.game)) playRevealSound(true);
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
          rankings={state.players} teams={state.teams} theme={party.name} together={party.together} closed={state.closed}
          onReplay={() => send({ type: 'start_party', game: party.game, rounds: party.rounds, settings: party.settings })}
          onEvening={state.evening.games.length > 0 ? onEvening : undefined}
          onClose={onHome}
        />
      </div>
    );
  }

  const asking = party.stage !== 'intro' && party.stage !== 'reveal';
  return (
    <div ref={fitStage} className={`pg-screen pg-${party.game}`} data-stage={party.stage} data-light={party.sport?.light ?? undefined}>
      {state.reconnecting && <p className="net-banner" role="status">Connexion perdue, reconnexion en cours…</p>}
      <div className="net-reactions" aria-hidden="true">
        {state.reactions.map((r) => <span key={r.key} style={{ left: `${8 + ((r.key * 37) % 84)}%` }}>{REACTIONS[r.emoji]}<small>{r.name}</small></span>)}
      </div>

      {!demo && <header className="pg-bar">
        <strong>{party.name}{party.round > 0 && ` · ${party.round} / ${party.total}`}</strong>
        <span>{joinUrl.replace(/^https?:\/\//, '')} · code {state.pin}</span>
      </header>}

      {party.stage === 'intro' ? (
        <div className="pg-stage pg-intro">
          <GameArt id={party.game} />
          <div>
            <h1>{GAMES[party.game].name}</h1>
            <Rules id={party.game} />
            {party.duo && GAMES[party.game].duo && <p className="pg-duo">{GAMES[party.game].duo}</p>}
          </div>
        </div>
      ) : isTalkGame(party.game) ? (
        <TalkBoard key={`${party.round}-${party.stage}`} party={party} />
      ) : party.game === 'sport' ? (
        <SportBoard key={party.round} party={party} runs={state.runs} />
      ) : party.game === 'race' ? (
        <RaceBoard key={party.round} party={party} runs={state.runs} />
      ) : isPlayGame(party.game) ? (
        <PlayBoard key={['spark', 'monster'].includes(party.game) ? `${party.round}-${party.told}` : `${party.round}-${party.stage}`} party={party} />
      ) : party.game === 'draw' ? (
        <Drawing key={party.round} party={party} strokes={state.strokes} />
      ) : party.game === 'chain' ? (
        <StoryBoard party={party} />
      ) : party.game === 'world' ? (
        <WorldBoard key={party.round} party={party} creatures={state.creatures} />
      ) : party.game === 'band' ? (
        <BandBoard key={party.round} party={party} sync={state.sync} hits={state.hits} send={send} />
      ) : party.game === 'sync' ? (
        <SyncBoard key={party.round} party={party} sync={state.sync} offs={state.offs} send={send} />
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

      {demo ?? <footer className="pg-foot">
        {party.stage === 'reveal' ? <Scores game={game} /> : <Waiting party={party} drawn={state.creatures.length} />}
        <Timer party={party} />
        <div className="pg-controls">
          <button className="pg-line-btn" onClick={() => send({ type: 'end_game' })}>Arrêter là</button>
          <button className="pg-line-btn" onClick={() => send({ type: party.paused ? 'resume' : 'pause' })}>{party.paused ? 'Reprendre' : 'Pause'}</button>
          <button className="pg-btn pg-btn--white" onClick={() => send({ type: 'party_next' })}>
            {nextLabel(party)}
          </button>
        </div>
      </footer>}
    </div>
  );
}

function Waiting({ party, drawn }: { party: PartyView; drawn: number }) {
  const { game, stage, waiting, done, musicians } = party;
  if (stage !== 'intro' && game === 'world') return <p className="pg-waiting" role="status"><strong>{drawn === 0 ? 'Envoyez vos premières créatures' : `${drawn} créature${drawn > 1 ? 's' : ''} à l’écran`}</strong></p>;
  if (stage !== 'intro' && game === 'band') return <p className="pg-waiting"><strong>{musicians?.length ?? 0} musiciens</strong></p>;
  if (stage !== 'intro' && game === 'sync') return <p className="pg-waiting"><strong>Niveau {party.round} sur {party.total}</strong></p>;
  if (party.sport?.light === 'red') return <p className="pg-waiting"><strong>Chut… on ne bouge plus</strong></p>;
  if (QUIET[stage]) return <p className="pg-waiting"><strong>{QUIET[stage]}</strong></p>;
  if (game === 'dial' && stage === 'clue') return <p className="pg-waiting" role="status"><strong>{waiting[0]} écrit son indice</strong></p>;
  if (TURN[stage] && game !== 'dial') return <p className="pg-waiting" role="status"><strong>{waiting[0] ? `${waiting[0]} ${TURN[stage]}` : 'On passe au suivant'}</strong></p>;
  const said = game === 'chief' && stage === 'secret' ? 'ont vu leur rôle' : SAID[stage] && !(stage === 'vote' && ['bluff', 'photo', 'lynx', 'tale'].includes(game)) ? SAID[stage] : ['chain', 'monster'].includes(game) ? 'ont fini' : stage === 'draw' ? 'ont trouvé' : 'ont répondu';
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
  if (party.endless) return <div className="pg-timer"><span>{party.paused ? 'Pause' : 'Prenez votre temps'}</span></div>;
  if (party.stage === 'ride') return <div className="pg-timer"><span>{party.paused ? 'Pause' : 'Vite, vite, vite !'}</span></div>;
  if (party.hidden) return <div className="pg-timer"><span>{party.paused ? 'Pause' : party.game === 'sport' ? 'La couleur change sans prévenir' : 'Tic, tac…'}</span></div>;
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
  const { together, squads = [], short } = game.state.party ?? {};
  if (short) return <p className="pg-waiting" role="status"><strong>Il manque du monde : on attend le retour des téléphones</strong></p>;
  if (together && !together.best) return <p className="pg-waiting"><strong>Pas de score ici, que du plaisir</strong></p>;
  if (together) return <p className="pg-waiting"><strong>Ensemble : {together.score.toLocaleString('fr')} points</strong></p>;
  if (squads.length > 1) return <TeamScores teams={game.state.teams} />;
  return (
    <ol className="pg-scores" aria-label="Scores">
      {game.state.players.slice(0, SHOWN).map((p) => <li key={p.name}>{p.name}<strong>{p.score.toLocaleString('fr')}</strong></li>)}
    </ol>
  );
}
