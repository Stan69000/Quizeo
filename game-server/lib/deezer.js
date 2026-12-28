/**
 * Deezer public API client: playlist search, playlist tracks, fresh previews.
 *
 * Calls are cached and spaced out because Deezer allows 50 requests per 5 s
 * and per IP, shared by every host using this server.
 */

const API = 'https://api.deezer.com';
const MIN_SPACING_MS = 120;
const HOUR = 60 * 60 * 1000;
const MAX_TRACKS = 500;
const PROBED_RESULTS = 10;
const MIN_PLAYABLE = 4;
const COMFORTABLE_PLAYABLE = 10;

class TtlCache {
  constructor(ttlMs, max = 500) { this.ttlMs = ttlMs; this.max = max; this.map = new Map(); }

  /** Caches the promise itself so that concurrent callers share one request. */
  get(key, load) {
    const hit = this.map.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    const value = load();
    this.map.delete(key);
    this.map.set(key, { value, expires: Date.now() + this.ttlMs });
    value.catch(() => { if (this.map.get(key)?.value === value) this.map.delete(key); });
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
    return value;
  }
}

const playlists = new TtlCache(HOUR, 200);
const searches = new TtlCache(HOUR);
// Signed preview URLs expire after about 15 minutes.
const previews = new TtlCache(5 * 60 * 1000);

let nextSlot = 0;
async function deezer(path) {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + MIN_SPACING_MS;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));

  const res = await fetch(API + path, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Deezer answered ${res.status}`);
  const body = await res.json();
  if (body.error) throw new Error(`Deezer error: ${body.error.message || body.error.type}`);
  return body;
}

function getPlaylist(id) {
  return playlists.get(id, async () => {
    const playlist = await deezer(`/playlist/${id}`);
    const data = [...playlist.tracks.data];
    while (data.length < Math.min(playlist.nb_tracks, MAX_TRACKS)) {
      const page = await deezer(`/playlist/${id}/tracks?index=${data.length}&limit=100`);
      if (!page.data?.length) break;
      data.push(...page.data);
    }
    const seen = new Set();
    return data
      .filter((t) => t.preview && !seen.has(t.id) && seen.add(t.id))
      .map((t) => ({
        id: String(t.id),
        title: t.title,
        artist: t.artist.name,
        album: t.album?.title ?? null,
        cover_url: t.album?.cover_big ?? null,
        preview_url: `/api/preview/${t.id}`,
        // Deezer gives no usable year: playlists omit it, and tracks carry the reissue date.
        year: null,
      }));
  });
}

/** Many playlists have few or no previews left, so check them before offering them. */
function searchPlaylists(query) {
  const q = query.trim().toLowerCase();
  return searches.get(q, async () => {
    const body = await deezer(`/search/playlist?limit=24&q=${encodeURIComponent(q)}`);
    const candidates = (body.data || []).filter((p) => p.nb_tracks >= 5).slice(0, PROBED_RESULTS);
    const probed = await Promise.all(candidates.map(async (p) => {
      const tracks = await getPlaylist(p.id).catch(() => []);
      return {
        id: p.id,
        title: p.title,
        nb_tracks: p.nb_tracks,
        playable: tracks.length,
        creator: p.creator?.name ?? p.user?.name ?? '',
        picture_medium: p.picture_medium ?? '',
      };
    }));
    const usable = probed.filter((p) => p.playable >= MIN_PLAYABLE);
    return [
      ...usable.filter((p) => p.playable >= COMFORTABLE_PLAYABLE),
      ...usable.filter((p) => p.playable < COMFORTABLE_PLAYABLE),
    ];
  });
}

function getPreviewUrl(trackId) {
  return previews.get(trackId, async () => {
    const { preview } = await deezer(`/track/${trackId}`);
    if (!preview) throw new Error('No preview for this track');
    const url = new URL(preview);
    if (url.protocol !== 'https:' || !url.hostname.endsWith('.dzcdn.net')) throw new Error('Unexpected preview host');
    return url.href;
  });
}

module.exports = { getPlaylist, searchPlaylists, getPreviewUrl, TtlCache };
