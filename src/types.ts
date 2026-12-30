/**
 * Type definitions for Quizeo
 */

export interface TrackInfo {
  id: string;
  title: string;
  artist: string;
  url: string;
  thumbnail_url: string;
  duration_seconds: number;
  album?: string;
  album_cover_url?: string;
  track_number?: number;
  year?: string;
}

export interface AppConfig {
  download_dir: string;
  audio_format: string;
}

export interface DownloadProgressEvent {
  current: number;
  total: number;
  track_title: string;
  track_id: string;
  status: 'downloading' | 'completed' | 'error' | 'cancelled';
}

export interface DownloadResult {
  successful: number;
  failed: number;
  errors: string[];
}

export interface SelectedTrack extends TrackInfo {
  selected: boolean;
}

export interface AnalyzeProgressEvent {
  current: number;
  total: number;
  track_title: string;
  artist: string;
  status: string;
}

/** Film a track comes from. */
export interface FilmMatch {
  /** French title. */
  film: string;
  /** Title in English, or in the original language. */
  original: string;
}

export interface QuizTrack {
  /** Deezer id, only on the web. */
  id?: string;
  /** Only known on the web, and only for some tracks. */
  film?: FilmMatch | null;
  title: string;
  artist: string;
  album: string | null;
  cover_url: string | null;
  preview_url: string;
  year?: string | null;
}

export interface AudioFileInfo {
  path: string;
  name: string;
}

export interface PlaylistSearchResult {
  id: number;
  title: string;
  nb_tracks: number;
  /** Tracks that still have a preview. Only known on the web. */
  playable?: number;
  creator: string;
  picture_medium: string;
}

export type QuizMode = 'qcm' | 'free' | 'multi' | 'chrono' | 'elimination' | 'network';
export type QuizTarget = 'title' | 'artist' | 'both' | 'film' | 'decade' | 'mixed';
export type QuizDifficulty = 'easy' | 'medium' | 'hard' | 'expert';

export interface QuizSettings {
  mode: QuizMode;
  target: QuizTarget;
  difficulty: QuizDifficulty;
  players: string[]; // multi mode only
  /** Custom extract length in seconds. 0 means "use difficulty default". */
  customDuration: number;
  /** Pre-round countdown in seconds (0 = no countdown). */
  countdown: number;
  /** Jukebox: auto-advance + play full song in MiniPlayer after each reveal. */
  jukebox: boolean;
  /** Keyboard buzz keys, one per player (empty string = no key assigned). */
  keyBindings: string[];
  /** Network mode: WebSocket server URL (e.g. wss://quiz.example.org). */
  serverUrl: string;
}

// ── Network multiplayer types ─────────────────────────────────────────────────

export type NetworkPhase =
  | 'connecting'
  | 'lobby'
  | 'waiting'
  | 'countdown'
  | 'playing'
  | 'reveal'
  | 'party'
  | 'final'
  | 'error';

export interface NetworkPlayer {
  name: string;
  score: number;
  streak: number;
  rank: number;
  connected: boolean;
  /** Made up by the server, to complete a small group. */
  bot?: boolean;
  /** Games won in this room. */
  wins: number;
  team: number | null;
  /** null when the game is played without lives. */
  lives: number | null;
  /** Round in which the last life was lost. */
  out: number | null;
}

export interface NetworkTeam {
  id: number;
  size: number;
  /** Average of its members' scores. */
  score: number;
}

export interface NetworkOptions {
  /** 0 means everyone for themselves. */
  teams: number;
  /** The last round is worth double. */
  finale: boolean;
  jokers: boolean;
  /** The first to buzz answers aloud, the host judges. */
  buzzer: boolean;
  /** Three lives, the last one standing wins. */
  lives: boolean;
}

export interface NetworkClock {
  duration_ms: number;
  remaining_ms: number;
  paused: boolean;
  buzz: { name: string; team: number | null } | null;
}

export interface ScoreDelta {
  name: string;
  delta: number;
  correct: boolean;
  /** False for those who did not buzz. */
  tried: boolean;
}

export interface NetworkQuestion extends NetworkClock {
  options: string[];
  round: number;
  total: number;
  finale: boolean;
}

export interface NetworkReveal {
  /** Teasing line about this round. */
  jibe: string | null;
  correct_index: number;
  deltas: ScoreDelta[];
  /** Eliminated in this round. */
  out: string[];
  /** Nothing left to play. */
  over: boolean;
  rankings: NetworkPlayer[];
  teams: NetworkTeam[];
}

export type PartyGameId = 'bluff' | 'who' | 'draw' | 'number' | 'photo' | 'together' | 'chain' | 'world' | 'band' | 'sync'
  | 'spy' | 'dial' | 'taboo' | 'mime' | 'list' | 'wolf' | 'lie' | 'bomb'
  | 'race' | 'steal' | 'crazy' | 'lynx' | 'spark' | 'monster' | 'chief' | 'tale' | 'sport';

export type WorldPlace = 'sea' | 'forest' | 'space' | 'sky' | 'city' | 'ice' | 'castle' | 'dance';
/** Le grand écran vivant, as chosen by the host. `places`: empty for a surprise, `minutes`: 0 for no limit, `each`: drawings per player. */
export interface WorldSettings { places: WorldPlace[]; minutes: number; each: number; pace: 'calm' | 'normal' | 'wild'; parade: boolean }

export type WolfRole = 'wolf' | 'seer' | 'thief' | 'watcher' | 'fool' | 'villager';

export interface PartyOption {
  text: string;
  votes?: number;
  /** Le Bluff and Photo mystère, once revealed. */
  truth?: boolean;
  authors?: string[];
  voters?: string[];
  /** Qui de nous ?: the one most people voted for. */
  chosen?: boolean;
}

/** L'œil de lynx: a picture of 1600 by 840. */
export interface PartyScene { items: { kind: string; colour: string; flip: boolean; x: number; y: number }[]; mark: number[] }

/** All that the big screen shows of a party game. */
export interface PartyView {
  game: PartyGameId;
  name: string;
  stage: 'intro' | 'move' | 'write' | 'pick' | 'draw' | 'vote' | 'tune' | 'play' | 'reveal' | 'secret' | 'clue' | 'debate' | 'guess'
    | 'pass' | 'talk' | 'fill' | 'check' | 'role' | 'night' | 'dawn' | 'card' | 'hot'
    | 'marks' | 'run' | 'choose' | 'bet' | 'look' | 'ride' | 'follow';
  round: number;
  total: number;
  /** As chosen by the host, to play again. */
  rounds: number;
  question: string;
  duration_ms: number;
  remaining_ms: number;
  paused: boolean;
  waiting: string[];
  done: string[];
  options: PartyOption[];
  fact: string | null;
  last: boolean;
  /** So few players that the rules change. */
  duo?: boolean;
  /** Waiting for phones to come back. */
  short?: boolean;
  /** The end of the stage is a secret. */
  hidden?: boolean;
  /** La course folle: where everybody was when this was sent, `at` out of `steps`. */
  race?: { steps: number; hurdles: number[]; lanes: { name: string; animal: string; strokes: Stroke[]; at: number; jumps: number; place: number | null }[] };
  /** Le voleur de trésor: what everybody did, once revealed, smallest gain first. */
  loot?: { chest: number; moves: { name: string; act: 'take' | 'guard' | 'steal'; target: string | null; caught: boolean; gain: number }[] };
  /** Vrai ou fou ? */
  crazy?: { truth: boolean | null; bets: { name: string; said: boolean; stake: number; gain: number }[] };
  /** Défis sportifs. */
  sport?: { id: string; kind: 'count' | 'hold' | 'light'; call: string; light: 'green' | 'red' | null; ms: number } | null;
  effort?: { lanes: { name: string; at: number; held: number | null; fell: boolean; caught: number; doubted: boolean; gain: number }[] };
  /** Spécial Disney. */
  tale?: { level: number; film: string; prize: number; idea: string | null } | null;
  /** L'œil de lynx: gone while people answer. */
  scene?: PartyScene | null;
  /** Le grand huit. */
  spark?: { holder: string | null; missed: string | null; turn: number; riders: { name: string; lives: number; passes: number }[] };
  /** Le monstre à plusieurs: from head to legs. */
  monster?: { name: string; parts: { name: string; strokes: Stroke[] }[] } | null;
  /** Le chef d'orchestre secret. */
  chief?: { detective: string; leader: string | null; found: boolean; wrong: string[]; tries: number; complete: boolean };
  /** Dessine et devine. */
  drawer?: string;
  hint?: string;
  finders?: string[];
  /** Le bon chiffre: closest first, once revealed. */
  unit?: string;
  answer?: number;
  year?: boolean;
  guesses?: { name: string; text?: string; guess?: number; gain?: number }[];
  /** Photo mystère. `focus`: where the close-up starts, in percent. */
  photo?: { image: string; focus: [number, number]; credit: string | null } | null;
  preload?: string | null;
  /** Tous ensemble: the team's score, the best possible so far, and what this round gave. */
  together?: { score: number; best: number };
  won?: number;
  /** Le téléphone dessiné: steps of the writing, then stories told one by one. */
  step?: number;
  steps?: number;
  told?: number;
  stories?: number;
  pages?: StoryPage[];
  /** Le grand écran vivant. */
  place?: WorldPlace | null;
  settings?: WorldSettings;
  /** No limit of time: no clock to show. */
  endless?: boolean;
  /** L'orchestre. `lead`, `length` and notes are in beats. */
  bpm?: number;
  lead?: number;
  length?: number;
  parts?: Record<string, BandNote[]>;
  musicians?: { name: string; instrument: string }[];
  /** Le grand écran vivant, at the end: how long each drawing is shown alone. */
  parade?: number;
  /** Synchro. `at` in milliseconds from the start of the stage, `seen` is false for beats played in the dark. */
  tip?: string;
  level?: number;
  beat?: number;
  notes?: { at: number; seen: boolean }[];
  squads?: { team: number | null; names: string[]; gain?: number; gap?: number | null }[];
  spy?: {
    speaker: string | null; lap: number; laps: number; many: boolean; caught: string | null; order: string[];
    word?: string; other?: string; spies?: string[]; stolen?: boolean; guess?: string | null; votes: { name: string; voters: string[] }[];
  };
  dial?: { left: string; right: string; giver: string; clue: string; target: number | null; guesses: { name: string; value: number; gain: number }[] };
  /** Sans le dire, and Dis, mot, mime (with the cards left and the next way to play). */
  cards?: {
    speaker: string | null; speakerTeam: number; found: number; log: { text: string; how: 'found' | 'skipped' | 'buzzed'; by?: string }[];
    left?: number; size?: number; upcoming?: { text: string; tip: string } | null;
  };
  list?: {
    letter: string; categories: string[]; first: string | null; at: number; category: string | null;
    answers: { name: string; text: string; wrong: boolean; refusals: number; gain: number }[]; rows: { name: string; gain: number }[];
  };
  wolf?: {
    cast: Partial<Record<WolfRole, number>>; winners?: 'wolf' | 'village' | 'fool'; out?: string[];
    people?: { name: string; role: WolfRole; now: WolfRole; votes: number; out: boolean }[];
  };
  lie?: { author: string | null; items: { text: string; lie?: boolean; voters?: string[] }[] };
  bomb?: { holder: string; turn: number };
}

/** Points are x, y, x, y… on a square of 1000 by 1000. */
export interface StoryPage { name: string; text?: string; strokes?: Stroke[] }

/** `pokes`: how many times its author made it move, `trick`: the last way. */
export interface Creature { id: number; name: string; strokes: Stroke[]; pokes?: number; trick?: number }

export interface BandNote { at: number; keys: number[]; beats: number }

export interface Stroke { color: number; size: number; points: number[] }

export interface EveningRow { name: string; rank: number; total: number; points: number[] }
export interface Evening { games: string[]; rankings: EveningRow[] }

/** Kept by the server so that players can report it. */
export interface ReportedTrack { id?: string; title: string; artist: string; film: string }

/** Messages from the host to the game server. */
export type HostOutMessage =
  | ({ type: 'configure' } & NetworkOptions)
  | { type: 'start_game'; total_rounds: number; theme: string }
  | { type: 'start_round'; options: string[]; correct_index: number; duration_ms: number; label: string; track: ReportedTrack; kind: QuizTarget }
  | { type: 'reveal_answer' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'skip_round' }
  | { type: 'judge'; correct: boolean; show_answer?: boolean }
  | { type: 'adjust_score'; name: string; delta: number }
  | { type: 'next_round' }
  /** First names of the previous evenings, offered to the phones that scan the code. */
  | { type: 'guests'; names: string[] }
  | { type: 'start_party'; game: PartyGameId; rounds: number; settings?: WorldSettings }
  /** Nobody new gets in. Those who already play may still come back. */
  | { type: 'lock'; on: boolean }
  /** No big screen: the phones show everything. */
  | { type: 'phones'; on: boolean }
  | { type: 'add_bot' }
  | { type: 'party_next' }
  | { type: 'party_clock'; at: number }
  | { type: 'end_game' }
  /** Back to the lobby after the podium, with the same code and players. */
  | { type: 'new_game' }
  | { type: 'close_room' }
  | { type: 'kick_player'; name: string };

/** Messages from the game server to the host. */
export type HostInMessage =
  | { type: 'lobby' }
  | { type: 'room_created'; pin: string; token: string; remote_key: string }
  | {
      type: 'host_rejoined'; phase: NetworkPhase; round: number; total: number;
      players: NetworkPlayer[]; teams: NetworkTeam[]; options: NetworkOptions; question: NetworkQuestion | null; reveal: NetworkReveal | null;
      remote_key: string; remote: boolean; locked: boolean; phones: boolean;
    }
  | { type: 'players'; players: NetworkPlayer[]; teams: NetworkTeam[]; options: NetworkOptions; locked: boolean; phones: boolean }
  | { type: 'reaction'; emoji: number; name: string }
  | { type: 'ready_for_round'; round: number; total: number }
  | { type: 'countdown'; n: number; round: number; total: number }
  | ({ type: 'round_started' } & NetworkQuestion)
  | ({ type: 'clock' } & NetworkClock)
  | { type: 'remote'; connected: boolean }
  | { type: 'answer_count'; answered: number; names: string[] }
  | ({ type: 'answer_revealed' } & NetworkReveal)
  | { type: 'game_ended'; rankings: NetworkPlayer[]; teams: NetworkTeam[] }
  | ({ type: 'evening' } & Evening)
  | ({ type: 'party' } & PartyView)
  | { type: 'party_ink'; op: 'all'; strokes: Stroke[] }
  | { type: 'party_ink'; op: 'start'; stroke: Stroke }
  | { type: 'party_ink'; op: 'more'; points: number[] }
  | { type: 'party_creature'; op: 'all'; creatures: Creature[] }
  | { type: 'party_creature'; op: 'add'; creature: Creature }
  | { type: 'party_creature'; op: 'poke'; name: string; trick: number }
  | { type: 'party_clock'; at: number; left: number }
  | { type: 'party_run'; name: string; at: number; jumps: number }
  | { type: 'party_hit'; name: string; note: number; perfect: boolean; off: number }
  | { type: 'room_closed' }
  | { type: 'error'; code: string };
