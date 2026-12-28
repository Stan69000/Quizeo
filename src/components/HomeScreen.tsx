import { useEffect, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { AppConfig } from '../types';
import { Confetti, Crowd, Record, StringLights } from './PartyScene';
import './HomeScreen.css';
import { MusicButton } from './MusicButton';
import { useMenuMusic } from '../lib/menuMusic';
import { randomMusic } from '../lib/musicPicks';

interface HomeScreenProps {
  config: AppConfig;
  onOpenDownload: () => void;
  /** With `surprise`, the playlist is picked too: the host lands on the settings. */
  onOpenQuiz: (quickSearch?: string, surprise?: boolean) => void;
  onOpenCinema: (autoStart?: boolean) => void;
  onSettingsClick: () => void;
  onToggleTheme?: () => void;
}

/** Without a query, the category opens the cinema quiz. Queries match the suggestions of the quiz screen. */
const CATEGORIES: { label: string; query?: string }[] = [
  { label: 'Top France', query: 'top france hits' },
  { label: 'Années 80', query: 'hits années 80' },
  { label: 'Disney', query: 'disney chansons' },
  { label: 'Cinéma et séries' },
];

export function HomeScreen({ onOpenDownload, onOpenQuiz, onOpenCinema, onSettingsClick, onToggleTheme }: HomeScreenProps) {
  useMenuMusic();
  const [appVersion, setAppVersion] = useState('');

  useEffect(() => {
    getVersion().then(setAppVersion).catch(() => {});
  }, []);

  const handleQuickPlay = () => {
    if (Math.random() < 0.5) {
      onOpenQuiz(randomMusic(), true);
    } else {
      // Cinema, auto-start
      onOpenCinema(true);
    }
  };

  return (
    <div className="qz-home"><div className="qz-poster">
      <StringLights />
      <Confetti />
      <Crowd />

      {/* Topbar */}
      <div className="qz-topbar">
        <span className="qz-version">{appVersion ? `v${appVersion}` : ''}</span>
        <div className="qz-topbar-actions">
          {/* Downloader moved here as a discreet icon */}
          <button className="qz-icon-btn" onClick={onOpenDownload} title="Télécharger de la musique">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          </button>
          <MusicButton className="qz-reports-btn" />
          {onToggleTheme && (
            <button className="qz-icon-btn" onClick={onToggleTheme} title="Thème">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="5" />
                <line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" />
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                <line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" />
                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
              </svg>
            </button>
          )}
          <button className="qz-icon-btn" onClick={onSettingsClick} title="Paramètres">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </div>
      </div>

      <div className="qz-stage">
        <div className="qz-hero">
          <h1 className="qz-title" aria-label="Quizeo">
            {[...'Quizeo'].map((letter, i) => (
              <span key={i} aria-hidden="true" style={{ rotate: `${[-7, 4, -4, 6, -5, 7][i]}deg`, animationDelay: `${i * 0.07}s` }}>{letter}</span>
            ))}
          </h1>
          <p className="qz-tagline">Le blind test qui rassemble tout le monde</p>

          <div className="qz-actions">
            <button className="qz-play" onClick={handleQuickPlay}>
              Partie surprise
              <small>Musique ou cinéma, au hasard</small>
            </button>
            <button className="qz-mode" onClick={() => onOpenQuiz()}>
              Blind test musical
              <small>Par recherche ou lien Deezer</small>
            </button>
            <button className="qz-mode" onClick={() => onOpenCinema()}>Cinéma et séries<small>Reconnais la bande-son</small></button>
          </div>

          <p className="qz-cats-label" id="qz-cats-label">Ou pars d'un thème</p>
          <div className="qz-cats" role="group" aria-labelledby="qz-cats-label">
            {CATEGORIES.map(({ label, query }) => (
              <button key={label} className="qz-cat" onClick={() => (query ? onOpenQuiz(query, true) : onOpenCinema())}>{label}</button>
            ))}
          </div>
        </div>

        <div className="party-disc">
          <Record />
        </div>
      </div>
    </div></div>
  );
}
