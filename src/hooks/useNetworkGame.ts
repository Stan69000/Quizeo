import { useCallback, useEffect, useRef, useState } from 'react';
import {
  HostInMessage, HostOutMessage, NetworkClock, NetworkPhase, NetworkOptions, NetworkPlayer, NetworkReveal, NetworkTeam,
} from '../types';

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
  options: string[];
  reveal: NetworkReveal | null;
  paused: boolean;
  buzz: NetworkClock['buzz'];
  /** Opens the controls on a phone, and whether one is using them. */
  remoteKey: string;
  remote: boolean;
  reconnecting: boolean;
  error: string | null;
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
  options: [],
  reveal: null,
  paused: false,
  buzz: null,
  remoteKey: '',
  remote: false,
  reconnecting: false,
  error: null,
};

const RECONNECT_DELAY_MS = 2000;
const MAX_RECONNECTS = 25; // the server keeps the room for 60 s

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
        paused: msg.question?.paused ?? false,
        buzz: msg.question?.buzz ?? null,
        remoteKey: msg.remote_key,
        remote: msg.remote,
      };
    case 'players':
      return { ...prev, players: msg.players, teams: msg.teams, gameOptions: msg.options };
    case 'reaction':
      return { ...prev, reactions: [...prev.reactions.slice(-11), { key: (prev.reactions[prev.reactions.length - 1]?.key ?? 0) + 1, emoji: msg.emoji, name: msg.name }] };
    case 'ready_for_round':
      return { ...prev, phase: 'waiting', round: msg.round, totalRounds: msg.total, reveal: null, answered: 0, paused: false, buzz: null };
    case 'clock':
      return { ...prev, paused: msg.paused, buzz: msg.buzz };
    case 'remote':
      return { ...prev, remote: msg.connected };
    case 'countdown':
      return { ...prev, phase: 'countdown', countdown: msg.n };
    case 'round_started':
      return { ...prev, phase: 'playing', options: msg.options, finale: msg.finale, answered: 0, reveal: null, paused: false, buzz: null };
    case 'answer_count':
      return { ...prev, answered: msg.answered };
    case 'answer_revealed':
      return { ...prev, phase: 'reveal', paused: false, buzz: null, reveal: msg, players: msg.rankings, teams: msg.teams };
    case 'game_ended':
      return { ...prev, phase: 'final', players: msg.rankings, teams: msg.teams };
    case 'room_closed':
      return prev.phase === 'final' ? prev : { ...prev, phase: 'error', error: 'ROOM_CLOSED' };
    case 'error':
      return { ...prev, phase: 'error', error: msg.code };
    default:
      return prev;
  }
}

/** Host side of an online game: opens a room and follows the server's state. */
export function useNetworkGame(serverUrl: string) {
  const [state, setState] = useState<NetworkGameState>(INITIAL_STATE);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    let room: { pin: string; token: string } | null = null;
    let finished = false;
    let disposed = false;
    let attempts = 0;
    let retry: number | undefined;

    const open = () => {
      const params = new URLSearchParams({ role: 'host', ...room });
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
        if (msg.type === 'room_created') room = { pin: msg.pin, token: msg.token };
        if (['game_ended', 'room_closed', 'error'].includes(msg.type)) finished = true;
        setState((prev) => reduce(prev, msg));
      };

      ws.onclose = () => {
        if (disposed || finished) return;
        if (!room || attempts >= MAX_RECONNECTS) {
          setState((prev) => ({ ...prev, phase: 'error', error: room ? 'DISCONNECTED' : 'CONNECTION_FAILED' }));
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
      ws?.close();
      wsRef.current = null;
    };
  }, [serverUrl]);

  const send = useCallback((msg: HostOutMessage) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify(msg));
  }, []);

  return { state, send };
}
