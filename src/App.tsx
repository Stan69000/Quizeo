/**
 * Main App component for Quizeo
 * Manages screen navigation, app state, and download queue
 */

import { useEffect, useState, useCallback, useRef } from 'react';
import './App.css';
import './index.css';
import './party.css';
import { useConfig } from './hooks/useConfig';
import { useTheme } from './hooks/useTheme';
import { useNetworkGame } from './hooks/useNetworkGame';
import { useSeat } from './hooks/useSeat';
import { SeatFrame } from './components/party/SeatFrame';
import { SetupScreen } from './components/SetupScreen';
import { HomeScreen } from './components/HomeScreen';
import { GamesHome } from './components/party/GamesHome';
import { PartyScreen } from './components/party/PartyScreen';
import { DemoScreen } from './components/party/DemoScreen';
import { EveningScreen } from './components/party/EveningScreen';
import { GameId, defaultRounds, suggestNext, surpriseEvening } from './components/party/games';
import './components/party/party-games.css';
import { StringLights } from './components/PartyScene';
import { MainScreen } from './components/MainScreen';
import { MiniPlayer } from './components/MiniPlayer';
import { Settings } from './components/Settings';
import { DownloadQueue, DownloadJob } from './components/DownloadQueue';
import { QuizScreen } from './components/QuizScreen';
import { PlayersScreen } from './components/PlayersScreen';
import { ReportsScreen } from './components/ReportsScreen';
import { CinemaScreen } from './components/CinemaScreen';
import { AppConfig, TrackInfo, AudioFileInfo } from './types';
import { invoke } from '@tauri-apps/api/core';
import { isWeb, usePublicUrl } from './lib/platform';
import { randomMusic } from './lib/musicPicks';

type Screen = 'setup' | 'home' | 'main' | 'quiz' | 'cinema' | 'reports' | 'players' | 'party' | 'evening' | 'demo';

/** On the web, one room lasts the whole evening, whatever the games. */
const ROOM_URL = isWeb ? `${window.location.origin}/ws` : null;


/** With or without a big screen, as last time. The first time, whoever opens the page on a phone has none. */
const PHONES_KEY = 'quizeo-phones';
const withoutScreen = () => {
  try { const saved = localStorage.getItem(PHONES_KEY); if (saved) return saved === 'on'; } catch { /* private browsing */ }
  return window.matchMedia('(max-width: 600px)').matches;
};

let jobCounter = 0;

function App() {
  const { config, loading, isConfigured, saveConfig } = useConfig();
  const [, toggleTheme] = useTheme();
  const [currentScreen, setCurrentScreen] = useState<Screen>('setup');
  const [quickSearch, setQuickSearch] = useState<string | null>(null);
  const [surprise, setSurprise] = useState(false);
  const [cinemaAutoStart, setCinemaAutoStart] = useState(false);
  const [evening, setEvening] = useState(0);
  const game = useNetworkGame(ROOM_URL, { keep: true, evening });
  const joinUrl = usePublicUrl(ROOM_URL ?? '');
  /** Games still to come in a surprise evening. */
  const [queue, setQueue] = useState<GameId[]>([]);
  const [chained, setChained] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [downloadJobs, setDownloadJobs] = useState<DownloadJob[]>([]);
  const [audioFiles, setAudioFiles] = useState<AudioFileInfo[]>([]);
  const [jukeboxPlay, setJukeboxPlay] = useState<{ path: string; ts: number } | null>(null);

  const handleJukeboxPlay = useCallback((path: string) => {
    setJukeboxPlay({ path, ts: Date.now() });
  }, []);

  const refreshAudioFiles = useCallback(async () => {
    if (isWeb || !config.download_dir) return;
    try {
      const files = await invoke<AudioFileInfo[]>('scan_downloaded_files', { dir: config.download_dir });
      setAudioFiles(files);
    } catch {
      // dir may not exist yet
    }
  }, [config.download_dir]);

  useEffect(() => {
    refreshAudioFiles();
  }, [refreshAudioFiles]);

  // Only run this routing decision when initial config loading finishes.
  // Without the ref guard, `isConfigured` (a fresh function each render) makes
  // the effect re-fire on every render and resets the screen to 'main',
  // hijacking any user navigation away from main.
  const didInitialRouteRef = useRef(false);
  useEffect(() => {
    if (loading || didInitialRouteRef.current) return;
    didInitialRouteRef.current = true;
    setCurrentScreen('home'); // Always go home — setup only triggered on demand
  }, [loading]);

  const { phase: roomPhase, players, evening: { games: played } } = game.state;
  const { send } = game;
  useEffect(() => {
    if (roomPhase === 'party') setCurrentScreen('party');
    if (currentScreen !== 'home' && currentScreen !== 'evening') return;
    // Phones leave the podium and latecomers can enter.
    if (roomPhase === 'final') send({ type: 'new_game' });
    // The page was reloaded during a blind test: its songs are gone.
    if (['waiting', 'countdown', 'playing', 'reveal'].includes(roomPhase)) send({ type: 'end_game' });
  }, [roomPhase, currentScreen, send]);

  const seat = useSeat(send);
  const [phones, setPhones] = useState(withoutScreen);
  const choosePhones = (on: boolean) => {
    try { localStorage.setItem(PHONES_KEY, on ? 'on' : 'off'); } catch { /* private browsing */ }
    setPhones(on);
    setQueue([]);
    if (!on && seat.name) seat.leave();
  };
  const { pin, phones: roomPhones } = game.state;
  useEffect(() => {
    if (pin && phones !== roomPhones && (roomPhase === 'lobby' || roomPhase === 'final')) send({ type: 'phones', on: phones });
  }, [pin, phones, roomPhones, roomPhase, send]);
  const seated = phones && Boolean(seat.name && pin);

  const online = players.filter((p) => p.connected).length;
  const bots = players.filter((p) => p.bot).length;
  const next = queue[0] ?? suggestNext(played, online, bots, phones);
  const openBlindTest = (query: string | null, chain = false) => {
    setQuickSearch(query);
    setSurprise(query !== null);
    setChained(chain);
    setCurrentScreen('quiz');
  };
  const launch = (id: GameId) => {
    setQueue((q) => (q[0] === id ? q.slice(1) : q));
    if (id === 'blind') openBlindTest(randomMusic(), true);
    else send({ type: 'start_party', game: id, rounds: defaultRounds(id) });
  };
  const startSurprise = () => {
    const [first, ...others] = surpriseEvening(online, bots, phones);
    setQueue(others);
    launch(first);
  };
  const newEvening = () => {
    setQueue([]);
    setEvening((n) => n + 1);
    setCurrentScreen('home');
  };

  const handleSetupComplete = () => {
    setCurrentScreen('main'); // User came from download CTA → go straight to downloader
  };

  const handleChangeFolder = async (newPath: string) => {
    try {
      await saveConfig({ download_dir: newPath });
    } catch (error) {
      console.error('Error changing folder:', error);
    }
  };

  const handleSettingsSave = async (newConfig: AppConfig): Promise<boolean> => {
    return await saveConfig(newConfig);
  };

  const handleAddToQueue = useCallback((tracks: TrackInfo[]) => {
    jobCounter += 1;
    const job: DownloadJob = {
      id: `job-${jobCounter}-${Date.now()}`,
      tracks,
      outputDir: config.download_dir,
      audioFormat: config.audio_format || 'mp3',
    };
    setDownloadJobs((prev) => [...prev, job]);
  }, [config.download_dir, config.audio_format]);

  const handleJobDone = useCallback((jobId: string) => {
    // Remove completed job from downloadJobs to avoid re-processing after queue clear
    setDownloadJobs((prev) => prev.filter((j) => j.id !== jobId));
  }, []);

  if (loading) {
    return (
      <div className="app">
        <div className="app-container">
          <div className="screen" style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <div style={{ textAlign: 'center' }}>
              <div className="equalizer" style={{ justifyContent: 'center', height: '40px', marginBottom: '20px' }}>
                <div className="equalizer-bar" />
                <div className="equalizer-bar" />
                <div className="equalizer-bar" />
                <div className="equalizer-bar" />
                <div className="equalizer-bar" />
              </div>
              <p style={{ fontFamily: 'var(--font-display)', color: 'var(--color-text-secondary)', fontWeight: 500 }}>Chargement...</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <div className="app-lights"><StringLights /></div>
      <div className="app-container">
        {currentScreen === 'setup' && (
          <SetupScreen onSetupComplete={handleSetupComplete} />
        )}

        {currentScreen === 'home' && isWeb && (
          <GamesHome
            game={game}
            joinUrl={joinUrl}
            phones={phones}
            onPhones={choosePhones}
            seat={seat}
            onBlindTest={(query) => openBlindTest(query ?? null)}
            onParty={(id, rounds, settings) => send({ type: 'start_party', game: id, rounds, settings })}
            onSurprise={startSurprise}
            onEvening={() => setCurrentScreen('evening')}
            onNewEvening={newEvening}
            onToggleTheme={toggleTheme}
            onDemo={() => setCurrentScreen('demo')}
            onOpenPlayers={() => setCurrentScreen('players')}
            onOpenReports={() => setCurrentScreen('reports')}
          />
        )}
        {currentScreen === 'demo' && (
          <DemoScreen players={online} onExit={() => setCurrentScreen('home')} />
        )}
        {isWeb && seated && (
          <SeatFrame game={game} name={seat.name} open={currentScreen === 'party'} onEvening={() => setCurrentScreen('evening')} onHome={() => setCurrentScreen('home')} />
        )}
        {currentScreen === 'party' && !seated && (
          <PartyScreen game={game} joinUrl={joinUrl} onEvening={() => setCurrentScreen('evening')} onHome={() => setCurrentScreen('home')} />
        )}
        {currentScreen === 'evening' && (
          <EveningScreen game={game} next={next} onNext={() => launch(next)} onOtherGame={() => setCurrentScreen('home')} onNewEvening={newEvening} />
        )}

        {currentScreen === 'home' && !isWeb && (
          <HomeScreen
            config={config}
            onOpenDownload={() => {
              if (isConfigured()) setCurrentScreen('main');
              else setCurrentScreen('setup');
            }}
            onOpenQuiz={(quickSearch, surprise) => { setQuickSearch(quickSearch ?? null); setSurprise(surprise ?? false); setCurrentScreen('quiz'); }}
            onOpenCinema={(autoStart) => { setCinemaAutoStart(autoStart ?? false); setCurrentScreen('cinema'); }}
            onSettingsClick={() => setShowSettings(true)}
            onToggleTheme={toggleTheme}
          />
        )}

        {currentScreen === 'main' && (
          <MainScreen
            config={config}
            onSettingsClick={() => setShowSettings(true)}
            onChangeFolder={handleChangeFolder}
            onAddToQueue={handleAddToQueue}
            onOpenQuiz={() => setCurrentScreen('quiz')}
            onBack={() => setCurrentScreen('home')}
          />
        )}

        {currentScreen === 'quiz' && (
          <QuizScreen
            onExit={() => setCurrentScreen('home')}
            audioFiles={audioFiles}
            onJukeboxPlay={handleJukeboxPlay}
            quickSearchQuery={quickSearch ?? undefined}
            surprise={surprise}
            sharedGame={isWeb ? game : undefined}
            autoStart={chained}
            onEvening={() => setCurrentScreen('evening')}
          />
        )}

        {currentScreen === 'players' && <PlayersScreen onExit={() => setCurrentScreen('home')} onNames={(names) => send({ type: 'guests', names })} />}
        {currentScreen === 'reports' && <ReportsScreen onExit={() => setCurrentScreen('home')} />}

        {currentScreen === 'cinema' && (
          <CinemaScreen onExit={() => setCurrentScreen('home')} autoStart={cinemaAutoStart} />
        )}
      </div>

      {!isWeb && currentScreen !== 'quiz' && currentScreen !== 'cinema' && (
        <MiniPlayer files={audioFiles} onRequestRefresh={refreshAudioFiles} externalPlay={jukeboxPlay} />
      )}
      {!isWeb && <DownloadQueue jobs={downloadJobs} onJobDone={handleJobDone} />}

      {showSettings && (
        <Settings
          config={config}
          onClose={() => setShowSettings(false)}
          onSave={handleSettingsSave}
        />
      )}
    </div>
  );
}

export default App;
