/**
 * One frontend, two homes: the Tauri desktop app and the website served by
 * game-server. This is the only file that knows which one is running.
 */

import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { QuizTrack } from '../types';

export const isWeb = !('__TAURI_INTERNALS__' in window);

interface WebConfig {
  authenticated: boolean;
  /** Hosts sign in with Authentik. */
  sso: boolean;
  /** Address the players open on their phones. */
  joinUrl: string;
  /** Phones allowed in one online game. */
  maxPlayers: number;
}

async function api<T>(route: string, params: Record<string, string> = {}, init?: RequestInit): Promise<T> {
  const query = new URLSearchParams(params).toString();
  let res: Response;
  try {
    res = await fetch(`/api/${route}${query ? `?${query}` : ''}`, init);
  } catch {
    throw new Error('Serveur injoignable. Vérifie ta connexion.');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || body === null) throw new Error(body?.error ?? `Erreur du serveur (${res.status})`);
  return body as T;
}

export const getWebConfig = () => api<WebConfig>('config');

export const login = (code: string) =>
  api('login', {}, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });

export interface ReportsData {
  reports: { id: string; title: string; artist: string; film: string; kinds: Record<string, number>; at: number }[];
  corrections: { id: string; title: string; artist: string; film: string | null; excluded: boolean; was: string; at: number }[];
}

export const getReports = () => api<ReportsData>('reports');

export const updateReports = (change: Record<string, unknown>) =>
  api<ReportsData>('reports', {}, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(change),
  });

interface Tally { name: string; games: number; rounds: number; correct: number }

export interface PlayerProfile extends Tally {
  id: string;
  wins: number;
  bestStreak: number;
  correctMs: number;
  last: number;
  themes: Tally[];
  kinds: Tally[];
  history: { at: number; theme: string; correct: number; rounds: number; score: number; rank: number; players: number }[];
}

export const getProfiles = () => api<PlayerProfile[]>('profiles');

export const deleteProfile = (id: string) =>
  api<PlayerProfile[]>('profiles', {}, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id }),
  });

export const reportedTrack = ({ id, title, artist, film }: QuizTrack) => ({ id, title, artist, film: film?.film ?? '' });

export const sendReport = (track: QuizTrack, kind: string) =>
  updateReports({ action: 'report', kind, track: reportedTrack(track) });

/** Public address of the server, which also serves the players' pages. */
export function usePublicUrl(serverUrl: string): string {
  const [url, setUrl] = useState(() => serverUrl.replace(/^ws/, 'http').replace(/\/ws\/?$/, ''));
  useEffect(() => {
    if (isWeb) getWebConfig().then((c) => setUrl(c.joinUrl)).catch(() => {});
  }, []);
  return url;
}

/** Runs a backend command: Rust on desktop, HTTP on the web. */
export async function call<T>(command: string, args: Record<string, string | null> = {}): Promise<T> {
  if (!isWeb) return invoke<T>(command, args);
  switch (command) {
    case 'search_deezer_playlists':
      return api<T>('search', { q: args.query ?? '' });
    case 'fetch_deezer_playlist_for_quiz':
      return api<T>('playlist', { id: /playlist\/(\d+)/.exec(args.url ?? '')?.[1] ?? '' });
    case 'fetch_track_films':
      return api<T>('films', { id: /playlist\/(\d+)/.exec(args.url ?? '')?.[1] ?? '' });
    case 'fetch_track_enrichment':
      return api<T>('enrichment', { artist: args.artist ?? '', album: args.album ?? '', title: args.title ?? '' });
    default:
      throw new Error(`Command not available on the web: ${command}`);
  }
}

export function openExternal(url: string) {
  if (isWeb) window.open(url, '_blank', 'noopener');
  else invoke('plugin:shell|open', { path: url }).catch(() => {});
}

export async function setFullscreen(on: boolean) {
  if (!isWeb) await getCurrentWindow().setFullscreen(on);
  else if (on) await document.documentElement.requestFullscreen();
  else if (document.fullscreenElement) await document.exitFullscreen();
}
