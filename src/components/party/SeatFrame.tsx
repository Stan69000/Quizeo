/** Without a big screen: the players' page of whoever opened the room, above the host's controls. */

import { NetworkGame } from '../../hooks/useNetworkGame';
import { PartyView } from '../../types';
import { useMenuMusic } from '../../lib/menuMusic';
import { nextLabel } from './PartyScreen';

/** Never the words of a player's own button, just above: this one moves everybody on. */
const label = (party: PartyView) => (party.stage === 'reveal' ? nextLabel(party) : party.stage === 'intro' ? 'Lancer pour tous' : 'Passer l’étape');

interface SeatFrameProps {
  game: NetworkGame;
  name: string;
  /** Hidden between two games, but still in the room. */
  open: boolean;
  onEvening: () => void;
  onHome: () => void;
}

export function SeatFrame({ game, name, open, onEvening, onHome }: SeatFrameProps) {
  const { state, send } = game;
  const { party, phase, pin, closed } = state;
  const over = phase === 'final';
  const lost = phase === 'error' || closed;
  return (
    <div className={`pg-seat ${open ? '' : 'is-away'}`} inert={!open}>
      <iframe key={`${pin} ${name}`} title="Ton téléphone de joueur" src={`/?pin=${pin}#siege=${encodeURIComponent(name)}`} allow="autoplay; screen-wake-lock; web-share; clipboard-write" />
      {open && (
        <div className="pg-seat-bar" role="group" aria-label="Commandes de la partie">
          {party?.stage === 'follow' && <Music />}
          {lost ? (
            <button className="pg-btn" onClick={onHome}>La salle s’est fermée : retour</button>
          ) : over && party ? (
            <>
              <button className="pg-line-btn" onClick={() => send({ type: 'start_party', game: party.game, rounds: party.rounds, settings: party.settings })}>Rejouer</button>
              <button className="pg-btn" onClick={state.evening.games.length > 0 ? onEvening : onHome}>La suite</button>
            </>
          ) : party ? (
            <>
              <button className="pg-line-btn" onClick={() => send({ type: 'end_game' })}>Arrêter</button>
              <button className="pg-line-btn" onClick={() => send({ type: party.paused ? 'resume' : 'pause' })}>{party.paused ? 'Reprendre' : 'Pause'}</button>
              <button className={party.stage === 'reveal' ? 'pg-btn' : 'pg-line-btn is-wide'} onClick={() => send({ type: 'party_next' })}>{label(party)}</button>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Le chef d'orchestre secret is played to music. */
function Music() {
  useMenuMusic();
  return null;
}
