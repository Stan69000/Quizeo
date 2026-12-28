/**
 * Mistakes reported by players, and the corrections made by hosts.
 *
 * Both live in one JSON file. Corrections are keyed by Deezer track, so they
 * apply to every playlist the track belongs to.
 */

const { createStore } = require('./store');

const KINDS = ['answer', 'film', 'sound', 'other'];
const MAX_REPORTS = 300;
const TRACK_ID = /^\d{1,15}$/;

const text = (value, max = 300) => String(value ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, max);

/** Accepts only the fields we know, or returns null. */
function cleanTrack(track) {
  if (!track || !TRACK_ID.test(track.id)) return null;
  return { id: String(track.id), title: text(track.title), artist: text(track.artist), film: text(track.film) };
}

function createReports(dir) {
  const { data, save } = createStore(dir, 'reports', { reports: {}, corrections: {} });

  return {
    list: () => ({
      reports: Object.values(data.reports).sort((a, b) => b.at - a.at),
      corrections: Object.values(data.corrections).sort((a, b) => b.at - a.at),
    }),

    async add(track, kind) {
      const clean = cleanTrack(track);
      if (!clean || !KINDS.includes(kind)) return false;
      const kinds = data.reports[clean.id]?.kinds ?? {};
      data.reports[clean.id] = { ...clean, kinds: { ...kinds, [kind]: (kinds[kind] ?? 0) + 1 }, at: Date.now() };
      const all = Object.values(data.reports);
      if (all.length > MAX_REPORTS) delete data.reports[all.sort((a, b) => a.at - b.at)[0].id];
      await save();
      return true;
    },

    async dismiss(id) {
      delete data.reports[id];
      await save();
    },

    /** film: a title, '' when the track comes from no film, null to keep the automatic search. */
    async correct({ id, title, artist, film, excluded, was }) {
      if (!TRACK_ID.test(id) || !text(title) || !text(artist)) return false;
      data.corrections[id] = {
        id: String(id),
        title: text(title),
        artist: text(artist),
        film: film === null || film === undefined ? null : text(film),
        excluded: Boolean(excluded),
        was: text(was),
        at: Date.now(),
      };
      delete data.reports[id];
      await save();
      return true;
    },

    async undo(id) {
      delete data.corrections[id];
      await save();
    },

    applyToTracks: (tracks) => tracks
      .filter((t) => !data.corrections[t.id]?.excluded)
      .map((t) => {
        const fix = data.corrections[t.id];
        return fix ? { ...t, title: fix.title, artist: fix.artist } : t;
      }),

    /** films: track id → { film, original } */
    applyToFilms(films, tracks) {
      const out = { ...films };
      for (const { id } of tracks) {
        const film = data.corrections[id]?.film;
        if (film === '') delete out[id];
        else if (film) out[id] = { film, original: out[id]?.film === film ? out[id].original : film };
      }
      return out;
    },
  };
}

module.exports = { createReports, cleanTrack, text, KINDS };
