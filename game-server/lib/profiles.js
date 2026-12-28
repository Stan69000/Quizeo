/**
 * Players' progress from one online game to the next, for those who ask for it.
 *
 * There is no account: the phone keeps a random key, and the server only knows
 * its hash. Nothing but a first name and game results is stored.
 */

const crypto = require('crypto');
const { createStore } = require('./store');

const KEY = /^[a-f0-9]{32}$/;
const MAX_PROFILES = 2000;
const MAX_HISTORY = 50;
const MAX_THEMES = 60;
const UNUSED_MS = 365 * 24 * 60 * 60 * 1000;

const idOf = (key) => crypto.createHash('sha256').update(key).digest('hex').slice(0, 32);

function bump(list, name, max, change) {
  let entry = list.find((e) => e.name === name);
  if (!entry) {
    if (list.length >= max) return;
    entry = { name, games: 0, rounds: 0, correct: 0 };
    list.push(entry);
  }
  entry.games += change.games ?? 0;
  entry.rounds += change.rounds;
  entry.correct += change.correct;
}

function createProfiles(dir) {
  const { data, save } = createStore(dir, 'profiles', { profiles: {} });
  const all = () => Object.values(data.profiles);

  function purge() {
    const limit = Date.now() - UNUSED_MS;
    const old = all().filter((p) => p.last < limit);
    old.forEach((p) => { delete data.profiles[p.id]; });
    return old.length > 0;
  }
  if (purge()) save().catch((err) => console.error(`[quizeo] profiles: ${err.message}`));

  return {
    idOf: (key) => (typeof key === 'string' && KEY.test(key) ? idOf(key) : null),
    list: () => all().sort((a, b) => b.last - a.last),
    get: (id) => (Object.hasOwn(data.profiles, id) ? data.profiles[id] : null),

    async remove(id) {
      delete data.profiles[id];
      await save();
    },

    /** results: [{ id, name, score, rank, bestStreak, rounds: [{ kind, correct, ms }] }] */
    async record({ theme, players, results }) {
      purge();
      for (const r of results) {
        if (!data.profiles[r.id] && all().length >= MAX_PROFILES) continue;
        const p = data.profiles[r.id] ??= {
          id: r.id, name: r.name, games: 0, wins: 0, rounds: 0, correct: 0, points: 0, bestStreak: 0, correctMs: 0, themes: [], kinds: [], history: [],
        };
        const rounds = r.rounds.length;
        const right = r.rounds.filter((x) => x.correct);
        p.name = r.name;
        p.last = Date.now();
        p.games += 1;
        // Playing alone is not winning.
        if (r.rank === 1 && players > 1) p.wins += 1;
        p.rounds += rounds;
        p.correct += right.length;
        p.points += r.score;
        p.bestStreak = Math.max(p.bestStreak, r.bestStreak);
        p.correctMs += right.reduce((sum, x) => sum + x.ms, 0);
        bump(p.themes, theme, MAX_THEMES, { games: 1, rounds, correct: right.length });
        for (const x of r.rounds) bump(p.kinds, x.kind, 10, { rounds: 1, correct: x.correct ? 1 : 0 });
        p.history = [...p.history, { at: p.last, theme, correct: right.length, rounds, score: r.score, rank: r.rank, players }].slice(-MAX_HISTORY);
      }
      await save();
    },
  };
}

module.exports = { createProfiles };
