import { useCallback, useEffect, useRef, useState } from 'react';
import { loadNames, rememberNames } from '../lib/names';
import {
  Evening, HostInMessage, HostOutMessage, NetworkClock, NetworkPhase, NetworkOptions, NetworkPlayer, NetworkReveal, NetworkTeam, PartyView, Stroke, Creature,
} from '../types';

/** How far each runner of La course folle is, since the last full message. */
export type Runs = Record<string, { at: number; jumps: number }>;

export interface NetworkGameState {
  phase: NetworkPhase;
  pin: string;
  players: NetworkPlayer[];
  teams: NetworkTeam[];
  gameOptions: NetworkOptions;
  finale: boolean;
  /** Latest reactions sent by the phones. */
  reactions: { key: number; emoji: number; name: string }[];
  round: number;
  totalRounds: number;
  countdown: number;
  answered: number;
  /** Who has answered, in small groups only. */
  answeredNames: string[];
  options: string[];
  reveal: NetworkReveal | null;
  paused: boolean;
  buzz: NetworkClock['buzz'];
  clock: { duration: number; remaining: number };
  /** Opens the controls on a phone, and whether one is using them. */
  remoteKey: string;
  remote: boolean;
  /** Nobody new gets in. */
  locked: boolean;
  /** No big screen: the phones show everything. */
  phones: boolean;
  party: PartyView | null;
  /** Drawing in progress in Dessine et devine. */
  strokes: Stroke[];
  /** Le grand écran vivant. */
  creatures: Creature[];
  /** L'orchestre: when the stage ends, on this page's clock, and how long the server took to say so. */
  sync: { end: number; trip: number } | null;
  /** When each note was played, for each musician. */
  hits: Record<string, Record<number, number>>;
  /** How late each of them was, in milliseconds. */
  offs: Record<string, Record<number, number>>;
  runs: Runs;
  evening: Evening;
  reconnecting: boolean;
  error: string | null;
  /** The server has closed the room after the podium: no rematch. */
  closed: boolean;
}

const INITIAL_STATE: NetworkGameState = {
  phase: 'connecting',
  pin: '',
  players: [],
  teams: [],
  gameOptions: { teams: 0, finale: false, jokers: false, buzzer: false, lives: false },
  finale: false,
  reactions: [],
  round: 0,
  totalRounds: 0,
  countdown: 0,
  answered: 0,
  answeredNames: [],
  options: [],
  reveal: null,
  paused: false,
  buzz: null,
  clock: { duration: 0, remaining: 0 },
  remoteKey: '',
  remote: false,
  locked: false,
  phones: false,
  party: null,
  strokes: [],
  creatures: [],
  sync: null,
  hits: {},
  offs: {},
  runs: {},
  evening: { games: [], rankings: [] },
  reconnecting: false,
  error: null,
  closed: false,
};

const RECONNECT_DELAY_MS = 2000;
const MAX_RECONNECTS = 25; // the server keeps the room for 60 s
const MAX_RECONNECTS_PHONES = 450; // and for 15 minutes when the host's page is on a phone that sleeps

const clockOf = (c: NetworkClock) => ({ paused: c.paused, buzz: c.buzz, clock: { duration: c.duration_ms, remaining: c.remaining_ms } });

function reduce(prev: NetworkGameState, msg: HostInMessage): NetworkGameState {
  switch (msg.type) {
    case 'room_created':
      return { ...prev, phase: 'lobby', pin: msg.pin, remoteKey: msg.remote_key };
    case 'host_rejoined':
      return {
        ...prev,
        reconnecting: false,
        phase: msg.phase,
        round: msg.round,
        totalRounds: msg.total,
        players: msg.players,
        teams: msg.teams,
        gameOptions: msg.options,
        finale: msg.question?.finale ?? prev.finale,
        options: msg.question?.options ?? prev.options,
        reveal: msg.reveal ?? prev.reveal,
        ...(msg.question ? clockOf(msg.question) : { paused: false, buzz: null }),
        remoteKey: msg.remote_key,
        remote: msg.remote,
        locked: msg.locked,
        phones: msg.phones,
      };
    case 'lobby':
      return { ...prev, phase: 'lobby', round: 0, totalRounds: 0, reveal: null, options: [], finale: false, party: null };
    case 'players':
      return { ...prev, players: msg.players, teams: msg.teams, gameOptions: msg.options, locked: msg.locked, phones: msg.phones };
    case 'reaction':
      return { ...prev, reactions: [...prev.reactions.slice(-11), { key: (prev.reactions[prev.reactions.length - 1]?.key ?? 0) + 1, emoji: msg.emoji, name: msg.name }] };
    case 'ready_for_round':
      return { ...prev, phase: 'waiting', round: msg.round, totalRounds: msg.total, reveal: null, answered: 0, answeredNames: [], paused: false, buzz: null };
    case 'clock':
      return { ...prev, ...clockOf(msg) };
    case 'remote':
      return { ...prev, remote: msg.connected };
    case 'countdown':
      return { ...prev, phase: 'countdown', countdown: msg.n };
    case 'round_started':
      return { ...prev, phase: 'playing', options: msg.options, finale: msg.finale, answered: 0, answeredNames: [], reveal: null, ...clockOf(msg) };
    case 'answer_count':
      return { ...prev, answered: msg.answered, answeredNames: msg.names };
    case 'answer_revealed':
      return { ...prev, phase: 'reveal', paused: false, buzz: null, reveal: msg, players: msg.rankings, teams: msg.teams };
    case 'evening':
      return { ...prev, evening: msg };
    case 'party': {
      const sameStage = prev.party?.stage === msg.stage && prev.party.round === msg.round && prev.party.paused === msg.paused;
      return {
        ...prev, phase: 'party', party: msg, paused: msg.paused,
        sync: sameStage && prev.sync ? prev.sync : { end: performance.now() + msg.remaining_ms, trip: Infinity },
        hits: msg.stage === 'play' ? prev.hits : {},
        offs: msg.stage === 'play' ? prev.offs : {},
        runs: {},
      };
    }
    case 'party_creature':
      if (msg.op === 'all') return { ...prev, creatures: msg.creatures };
      if (msg.op === 'add') return { ...prev, creatures: [...prev.creatures, msg.creature] };
      return { ...prev, creatures: prev.creatures.map((c) => (c.name === msg.name ? { ...c, pokes: (c.pokes ?? 0) + 1, trick: msg.trick } : c)) };
    case 'party_clock': {
      const now = performance.now();
      const trip = now - msg.at;
      return prev.sync && trip < prev.sync.trip ? { ...prev, sync: { end: now + msg.left - trip / 2, trip } } : prev;
    }
    case 'party_run':
      return { ...prev, runs: { ...prev.runs, [msg.name]: { at: msg.at, jumps: msg.jumps } } };
    case 'party_hit':
      return {
        ...prev,
        hits: { ...prev.hits, [msg.name]: { ...prev.hits[msg.name], [msg.note]: performance.now() } },
        offs: { ...prev.offs, [msg.name]: { ...prev.offs[msg.name], [msg.note]: msg.off } },
      };
    case 'party_ink': {
      if (msg.op === 'all') return { ...prev, strokes: msg.strokes };
      if (msg.op === 'start') return { ...prev, strokes: [...prev.strokes, msg.stroke] };
      const last = prev.strokes[prev.strokes.length - 1];
      return last ? { ...prev, strokes: [...prev.strokes.slice(0, -1), { ...last, points: [...last.points, ...msg.points] }] } : prev;
    }
    case 'game_ended':
      return { ...prev, phase: 'final', players: msg.rankings, teams: msg.teams };
    case 'room_closed':
      return prev.phase === 'final' ? { ...prev, closed: true, reconnecting: false } : { ...prev, phase: 'error', error: 'ROOM_CLOSED' };
    case 'error':
      return prev.phase === 'final' ? { ...prev, closed: true, reconnecting: false } : { ...prev, phase: 'error', error: msg.code };
    default:
      return prev;
  }
}

/** Kept for this tab, so that a reload finds the evening as it was. */
const ROOM_KEY = 'quizeo-room';
type Room = { pin: string; token: string };
const savedRoom = (): Room | null => { try { return JSON.parse(sessionStorage.getItem(ROOM_KEY) ?? 'null'); } catch { return null; } };

/**
 * Host side of the online games: opens a room and follows the server's state.
 * The room lasts as long as `serverUrl` is set, so that several games can follow.
 * With `keep`, it also outlives a reload of the page. A new `evening` opens a new room.
 * With `demo`, robots play alone in it. A `public` demo needs no host session.
 */
export function useNetworkGame(serverUrl: string | null, { keep = false, evening = 0, demo }: { keep?: boolean; evening?: number; demo?: 'host' | 'public' } = {}) {
  const [state, setState] = useState<NetworkGameState>(INITIAL_STATE);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!serverUrl) return;
    let room: Room | null = keep ? savedRoom() : null;
    let restoring = room !== null;
    let finished = false;
    let disposed = false;
    let attempts = 0;
    let phones = false;
    let retry: number | undefined;

    const open = () => {
      const params = new URLSearchParams({ role: 'host', ...(demo && { demo }), ...room });
      let ws: WebSocket;
      try {
        ws = new WebSocket(`${serverUrl.replace(/^http/, 'ws')}?${params}`);
      } catch {
        setState((prev) => ({ ...prev, phase: 'error', error: 'CONNECTION_FAILED' }));
        return;
      }
      wsRef.current = ws;

      ws.onmessage = (ev) => {
        if (disposed) return;
        const msg = JSON.parse(ev.data) as HostInMessage;
        attempts = 0;
        if (msg.type === 'players' || msg.type === 'host_rejoined') phones = msg.phones;
        if (msg.type === 'error' && restoring) {
          room = null;
          restoring = false;
          sessionStorage.removeItem(ROOM_KEY);
          ws.onclose = null;
          open();
          return;
        }
        restoring = false;
        if (msg.type === 'room_created') {
          room = { pin: msg.pin, token: msg.token };
          if (keep) sessionStorage.setItem(ROOM_KEY, JSON.stringify(room));
        }
        if (msg.type === 'room_created' || msg.type === 'host_rejoined') ws.send(JSON.stringify({ type: 'guests', names: loadNames() }));
        if (msg.type === 'players') rememberNames(msg.players.filter((p) => !p.bot).map((p) => p.name));
        if (msg.type === 'host_rejoined' && room) {
          const { pin } = room;
          setState((prev) => ({ ...prev, pin }));
        }
        if (['room_closed', 'error'].includes(msg.type)) finished = true;
        setState((prev) => reduce(prev, msg));
      };

      ws.onclose = () => {
        if (disposed || finished) return;
        if (!room || attempts >= (phones ? MAX_RECONNECTS_PHONES : MAX_RECONNECTS)) {
          setState((prev) => (prev.phase === 'final' ? { ...prev, closed: true, reconnecting: false } : { ...prev, phase: 'error', error: room ? 'DISCONNECTED' : 'CONNECTION_FAILED' }));
          return;
        }
        attempts += 1;
        setState((prev) => ({ ...prev, reconnecting: true }));
        retry = window.setTimeout(open, RECONNECT_DELAY_MS);
      };
    };

    // Deferred so that StrictMode's mount/unmount/mount opens a single room.
    retry = window.setTimeout(open, 0);

    return () => {
      disposed = true;
      window.clearTimeout(retry);
      const ws = wsRef.current;
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'close_room' }));
      if (keep) sessionStorage.removeItem(ROOM_KEY);
      ws?.close();
      wsRef.current = null;
      setState(INITIAL_STATE);
    };
  }, [serverUrl, keep, evening, demo]);

  const send = useCallback((msg: HostOutMessage) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify(msg));
    // Settings go as a whole: a second tap must not start from what the server had before the first one.
    if (msg.type === 'configure') {
      const { type: _, ...gameOptions } = msg;
      setState((prev) => ({ ...prev, gameOptions }));
    }
  }, []);

  return { state, send };
}

export type NetworkGame = ReturnType<typeof useNetworkGame>;
