/**
 * Music of the menus: excerpts of a popular playlist, one after the other.
 * It plays while at least one screen asks for it, and never over a round.
 */

import { useEffect, useSyncExternalStore } from 'react';
import { PlaylistSearchResult, QuizTrack } from '../types';
import { call } from './platform';
import { shuffle } from './quiz';

const KEY = 'quizeo-menu-music';
const PLAYLIST = 'top france hits';
const VOLUME = 0.35;
const FADE_MS = 500;
const STEP_MS = 25;

export type MenuMusicStatus = 'off' | 'silent' | 'blocked' | 'playing';

let enabled = localStorage.getItem(KEY) !== 'off';
let requests = 0;
let status: MenuMusicStatus = enabled ? 'silent' : 'off';
let audio: HTMLAudioElement | null = null;
let queue: string[] = [];
let failures = 0;
let loading = false;
let fade: number | undefined;
let pending: number | undefined;
const listeners = new Set<() => void>();

function setStatus(next: MenuMusicStatus) {
  status = next;
  listeners.forEach((l) => l());
}

const wanted = () => enabled && requests > 0;

async function findPreviews(): Promise<string[]> {
  const found = await call<PlaylistSearchResult[]>('search_deezer_playlists', { query: PLAYLIST });
  if (!found[0]) return [];
  const tracks = await call<QuizTrack[]>('fetch_deezer_playlist_for_quiz', { url: `https://www.deezer.com/playlist/${found[0].id}` });
  return tracks.map((t) => t.preview_url);
}

function fadeTo(target: number, then?: () => void) {
  window.clearInterval(fade);
  fade = window.setInterval(() => {
    if (!audio) return;
    const step = (VOLUME * STEP_MS) / FADE_MS;
    audio.volume = audio.volume < target ? Math.min(target, audio.volume + step) : Math.max(target, audio.volume - step);
    if (audio.volume !== target) return;
    window.clearInterval(fade);
    then?.();
  }, STEP_MS);
}

function next() {
  if (!audio) return;
  // Stay quiet rather than insist; the next menu starts afresh, since addresses can expire.
  if (failures > 3) {
    audio = null;
    failures = 0;
    setStatus('silent');
    return;
  }
  const url = queue.shift()!;
  queue.push(url);
  audio.src = url;
  resume();
}

/** Browsers refuse any sound before the first click or key press. */
function waitForGesture() {
  const retry = () => {
    window.removeEventListener('click', retry, true);
    window.removeEventListener('keydown', retry, true);
    if (wanted()) resume();
  };
  window.addEventListener('click', retry, true);
  window.addEventListener('keydown', retry, true);
}

function resume() {
  if (!audio) return;
  audio.play().then(() => {
    failures = 0;
    if (!wanted()) { audio?.pause(); return; }
    setStatus('playing');
    fadeTo(VOLUME);
  }).catch((e: Error) => {
    if (e.name !== 'NotAllowedError' || !wanted()) return;
    setStatus('blocked');
    waitForGesture();
  });
}

async function sync() {
  if (!wanted()) {
    if (audio && !audio.paused) fadeTo(0, () => audio?.pause());
    setStatus(enabled ? 'silent' : 'off');
    return;
  }
  if (audio) { resume(); return; }
  if (loading) return;
  loading = true;
  try {
    queue = shuffle(await findPreviews());
  } catch { /* the menus work without music */ }
  loading = false;
  if (!queue.length) return;
  audio = new Audio();
  audio.volume = 0;
  audio.addEventListener('ended', next);
  audio.addEventListener('error', () => { failures += 1; if (wanted()) next(); });
  audio.src = queue[0];
  queue.push(queue.shift()!);
  if (wanted()) resume();
}

/** Deferred, so that going from one menu to another does not cut the music. */
function schedule() {
  window.clearTimeout(pending);
  pending = window.setTimeout(sync, 50);
}

export function toggleMenuMusic() {
  // The click itself is the gesture the browser was waiting for: see waitForGesture.
  if (status === 'blocked') return;
  enabled = !enabled;
  localStorage.setItem(KEY, enabled ? 'on' : 'off');
  sync();
}

/** Asks for music as long as `active` is true and the component is mounted. */
export function useMenuMusic(active = true) {
  useEffect(() => {
    if (!active) return;
    requests += 1;
    schedule();
    return () => { requests -= 1; schedule(); };
  }, [active]);
}

export function useMenuMusicStatus(): MenuMusicStatus {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => status);
}
