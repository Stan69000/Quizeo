/** Question building shared by the local modes and the online mode. */

import { QuizDifficulty, QuizMode, QuizTarget, QuizTrack } from '../types';

export const DIFFICULTY_PRESETS: Record<QuizDifficulty, { duration: number; label: string }> = {
  easy: { duration: 15, label: 'Facile' },
  medium: { duration: 10, label: 'Moyen' },
  hard: { duration: 5, label: 'Difficile' },
  expert: { duration: 2, label: 'Expert' },
};

/** Phones need longer: read four options, then reach for the right one. */
const NETWORK_DURATION: Record<QuizDifficulty, number> = { easy: 20, medium: 15, hard: 10, expert: 7 };

export function defaultDuration(mode: QuizMode, difficulty: QuizDifficulty): number {
  return mode === 'network' ? NETWORK_DURATION[difficulty] : DIFFICULTY_PRESETS[difficulty].duration;
}

const PREVIEW_LEN = 30;
const DECADES = ['Années 60', 'Années 70', 'Années 80', 'Années 90', 'Années 2000', 'Années 2010', 'Années 2020'];

export function yearToDecade(year: string | null | undefined): string | null {
  if (!year) return null;
  const y = parseInt(year, 10);
  if (isNaN(y)) return null;
  const d = Math.floor(y / 10) * 10;
  if (d < 1960 || d > 2029) return null;
  if (d >= 2000) return `Années ${d}`;
  return `Années ${d - 1900}`;
}

function buildDecadeOptions(tracks: QuizTrack[], correctIdx: number): string[] {
  const correct = yearToDecade(tracks[correctIdx].year);
  if (!correct) return [];
  const others = shuffle(DECADES.filter((d) => d !== correct)).slice(0, 3);
  return shuffle([correct, ...others]);
}

export function pickStartOffset(difficulty: QuizDifficulty, duration: number): number {
  switch (difficulty) {
    case 'easy':
      return 0;
    case 'medium':
      return Math.min(5, Math.max(0, PREVIEW_LEN - duration));
    case 'hard':
      return Math.random() * Math.max(0, PREVIEW_LEN - duration);
    case 'expert': {
      const half = PREVIEW_LEN / 2;
      return Math.random() * Math.max(0, half - duration);
    }
  }
}

export function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function answerFor(t: QuizTrack, target: QuizTarget): string {
  if (target === 'title') return t.title;
  if (target === 'artist') return t.artist;
  if (target === 'decade') return yearToDecade(t.year) ?? 'Inconnue';
  if (target === 'film') return t.film?.film ?? '';
  return `${t.title} — ${t.artist}`;
}

export function buildQcmOptions(tracks: QuizTrack[], correctIdx: number, target: QuizTarget): string[] {
  if (target === 'decade') {
    const opts = buildDecadeOptions(tracks, correctIdx);
    return opts.length >= 2 ? opts : [];
  }
  const correct = answerFor(tracks[correctIdx], target);
  if (!correct) return [];
  const others = new Set(tracks.map((t) => answerFor(t, target)));
  others.delete(correct);
  others.delete('');
  if (target === 'film') {
    // A song can belong to several films of a saga, so they never compete.
    // The same show can go by two names: "Goldorak" and "Grendizer".
    const { original } = tracks[correctIdx].film!;
    for (const { film } of tracks) if (film && (saga(film.film) === saga(correct) || film.original === original)) others.delete(film.film);
  }
  return shuffle([correct, ...shuffle([...others]).slice(0, 3)]);
}

export const QUESTION_LABEL: Record<QuizTarget, string> = {
  title: 'Quel est le titre ?',
  artist: 'Qui est l\'artiste ?',
  both: 'Quel est ce morceau ?',
  film: 'De quel film, série ou dessin animé ?',
  decade: 'De quelle décennie ?',
  mixed: 'Quel est ce morceau ?',
};

/** Deezer rarely gives the year, and a decade quiz makes no sense without it. */
export function hasDecades(tracks: QuizTrack[]): boolean {
  return tracks.length > 0 && tracks.every((t) => yearToDecade(t.year) !== null);
}

/** "Star Trek 2 : La Colère de Khan" → "star trek" */
export function saga(film: string): string {
  const base = film.toLowerCase().replace(/\s*(:| – ).*$/, '').replace(/\s+(\d{1,2}|[ivx]+)$/, '').trim();
  return base || film.toLowerCase();
}

/** In a mixed game, picks what to ask about one track. */
export function pickTarget(track: QuizTrack, target: QuizTarget, filmsAvailable: boolean): QuizTarget {
  if (target !== 'mixed') return target;
  const choices: QuizTarget[] = ['title', 'artist'];
  if (track.film && filmsAvailable) choices.push('film');
  return shuffle(choices)[0];
}

/** Said before a round when the end is near. Same rule in game-server/public/player.js. */
export function finalStretch(round: number, total: number): string {
  if (total >= 8 && total - round === 3) return 'Attention, ce sont les 4 dernières chansons !';
  return total > 1 && round === total ? 'Dernière chanson !' : '';
}

export const MIN_FILMS = 5;

export function countFilms(tracks: QuizTrack[]): number {
  return new Set(tracks.flatMap((t) => (t.film ? [saga(t.film.film)] : []))).size;
}

/** Tracks that can be asked about: for films, one random song per film. */
export function playableIndices(tracks: QuizTrack[], target: QuizTarget): number[] {
  const all = shuffle(tracks.map((_, i) => i));
  if (target !== 'film') return all;
  const seen = new Set<string>();
  return all.filter((i) => {
    const film = tracks[i].film?.film;
    if (!film || seen.has(film)) return false;
    seen.add(film);
    return true;
  });
}
