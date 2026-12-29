/** First names already typed or seen on this device, latest first. */

const NAMES_KEY = 'quizeo-player-names';
const NAMES_MAX = 20;

export function loadNames(): string[] {
  try {
    const names = JSON.parse(localStorage.getItem(NAMES_KEY) ?? '[]');
    return Array.isArray(names) ? names.filter((n) => typeof n === 'string') : [];
  } catch { return []; }
}

export function forgetName(name: string): string[] {
  const names = loadNames().filter((n) => n !== name);
  try { localStorage.setItem(NAMES_KEY, JSON.stringify(names)); } catch { /* private browsing */ }
  return names;
}

export function rememberNames(players: string[]): string[] {
  const known = loadNames();
  const names = players.map((p) => p.trim()).filter((p) => p && !/^Joueur \d+$/.test(p));
  if (names.every((n) => known.includes(n))) return known;
  const all = [...new Set([...names, ...known])].slice(0, NAMES_MAX);
  try { localStorage.setItem(NAMES_KEY, JSON.stringify(all)); } catch { /* private browsing */ }
  return all;
}
