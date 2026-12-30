import { useState } from 'react';
import { NetworkOptions, NetworkPlayer } from '../../types';
import { TeamDot } from './TeamScores';
import { QrCode } from '../QrCode';
import { MusicButton } from '../MusicButton';

interface NetworkLobbyProps {
  pin: string;
  joinUrl: string;
  /** Page that turns a phone into the host's controls. */
  remoteUrl: string;
  remote: boolean;
  players: NetworkPlayer[];
  rounds: number;
  options: NetworkOptions;
  onConfigure: (options: NetworkOptions) => void;
  onStart: () => void;
  locked: boolean;
  onLock: (on: boolean) => void;
  onKick: (name: string) => void;
  /** Between two games of the same room. */
  onChangeMusic: () => void;
  onFullscreen: () => void;
  onClose: () => void;
}

export function NetworkLobby({ pin, joinUrl, remoteUrl, remote, players, rounds, options, onConfigure, onStart, locked, onLock, onKick, onChangeMusic, onFullscreen, onClose }: NetworkLobbyProps) {
  const online = players.filter((p) => p.connected);
  const [showRemote, setShowRemote] = useState(false);

  return (
    <div className="net-lobby">
      <div className="net-lobby-header">
        <button className="net-back-btn" onClick={onClose} aria-label="Fermer la partie">←</button>
        <span className="net-lobby-title">Partie en ligne · {rounds} manche{rounds > 1 ? 's' : ''}</span>
        <span className="net-lobby-tools">
          <button className="net-tool" onClick={onChangeMusic}>Changer la musique</button>
          <MusicButton className="net-tool" />
          <button className="net-tool" onClick={onFullscreen}>⛶ Plein écran</button>
        </span>
      </div>

      {/* One code at a time, so that nobody scans the wrong one. */}
      {showRemote && !remote ? (
        <div className="net-pin-block net-pin-block--qr">
          <QrCode text={remoteUrl} label="QR code pour animer la partie" />
          <div className="net-remote">
            <strong>Réservé à l'animateur</strong>
            <p>Ton téléphone affichera la réponse, validera les buzz, mettra en pause, passera une chanson et corrigera les scores.</p>
            <button className="btn-secondary" onClick={() => setShowRemote(false)}>Revenir au code des joueurs</button>
          </div>
        </div>
      ) : (
        <div className="net-pin-block net-pin-block--qr">
          <QrCode text={`${joinUrl}/?pin=${pin}`} label="QR code pour rejoindre la partie" />
          <div>
            <div className="net-pin-label">Code d'accès</div>
            <div className="net-pin-value">{pin}</div>
            <div className="net-pin-hint">
              Scanne le QR code, ou ouvre <strong>{joinUrl.replace(/^https?:\/\//, '')}</strong>
            </div>
          </div>
        </div>
      )}

      <div className="net-options">
        <div role="group" aria-label="Façon de répondre">
          <button aria-pressed={!options.buzzer} onClick={() => onConfigure({ ...options, buzzer: false })}>4 propositions</button>
          <button aria-pressed={options.buzzer} onClick={() => onConfigure({ ...options, buzzer: true, jokers: false })}>🔔 Buzzer</button>
        </div>
        <div role="group" aria-label="Équipes">
          {[0, 2, 3, 4].map((n) => (
            <button key={n} aria-pressed={options.teams === n} onClick={() => onConfigure({ ...options, teams: n, lives: n === 0 && options.lives })}>
              {n === 0 ? 'Chacun pour soi' : `${n} équipes`}
            </button>
          ))}
        </div>
        <button aria-pressed={options.lives} onClick={() => onConfigure({ ...options, lives: !options.lives, teams: 0 })}>
          ❤️ 3 vies
        </button>
        <button aria-pressed={options.finale} onClick={() => onConfigure({ ...options, finale: !options.finale })}>
          🏁 Finale à points doublés
        </button>
        {!options.buzzer && (
          <button aria-pressed={options.jokers} onClick={() => onConfigure({ ...options, jokers: !options.jokers })}>
            ✂️ Jokers
          </button>
        )}
        <button aria-pressed={remote} aria-expanded={showRemote} onClick={() => setShowRemote(!showRemote)}>
          🎤 {remote ? 'Téléphone animateur connecté' : 'Animer depuis mon téléphone'}
        </button>
      </div>
      {(options.buzzer || options.lives) && (
        <p className="net-rule">
          {options.buzzer && "Le premier qui buzze répond à voix haute, et l'animateur dit si c'est juste. "}
          {options.lives && 'Une erreur coûte une vie : le dernier en jeu gagne.'}
        </p>
      )}

      <div className="net-players-header">
        <span className="net-players-title">Joueurs connectés</span>
        <span className="net-players-count">{online.length}</span>
        {(online.length > 0 || locked) && <button className="net-lock-btn" aria-pressed={locked} onClick={() => onLock(!locked)}>{locked ? 'Rouvrir les entrées' : 'Bloquer les entrées'}</button>}
      </div>

      <div className="net-players-list">
        {online.length === 0 ? (
          <div className="net-players-empty">En attente de joueurs…</div>
        ) : (
          online.map((p) => (
            <div key={p.name} className="net-player-row">
              <div className="net-player-avatar">{p.name.slice(0, 2).toUpperCase()}</div>
              <div className="net-player-name"><TeamDot team={p.team} />{p.name}{p.wins > 0 && <small> 👑{p.wins > 1 && ` ×${p.wins}`}</small>}</div>
              <button className="net-kick-btn" onClick={() => onKick(p.name)} aria-label={`Retirer ${p.name}`}>✕</button>
            </div>
          ))
        )}
      </div>

      <button className="net-start-btn" onClick={onStart} disabled={online.length === 0}>
        Lancer la partie ({online.length} joueur{online.length > 1 ? 's' : ''})
      </button>
    </div>
  );
}
