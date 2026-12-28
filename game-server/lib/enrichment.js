/** Wikipedia snippet + MusicBrainz metadata (port of the Tauri command). */

const { TtlCache } = require('./deezer');

const HEADERS = { 'User-Agent': 'Quizeo/1.0' };
const cache = new TtlCache(24 * 60 * 60 * 1000);

async function getJson(url) {
  try {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(6000) });
    return res.ok ? await res.json() : null;
  } catch { return null; }
}

const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

async function wiki(title, mustMention) {
  if (!title) return null;
  for (const lang of ['fr', 'en']) {
    const slug = encodeURIComponent(title.replace(/ /g, '_'));
    const page = await getJson(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${slug}`);
    if (!page?.extract || page.type === 'disambiguation') continue;
    // "Libertine" is also a common noun: only keep pages that are about this artist.
    if (mustMention && !fold(page.extract).includes(fold(mustMention))) continue;
    return page.extract.slice(0, 300);
  }
  return null;
}

const quote = (s) => `"${s.replace(/["\\]/g, ' ')}"`;
const musicbrainz = (entity, query) =>
  getJson(`https://musicbrainz.org/ws/2/${entity}?fmt=json&limit=1&query=${encodeURIComponent(query)}`);

function getEnrichment({ artist, album, title }) {
  return cache.get(JSON.stringify([artist, album, title]), async () => {
    const [track, record, person, release, artists] = await Promise.all([
      wiki(title, artist),
      wiki(album, artist),
      wiki(artist),
      album ? musicbrainz('release', `release:${quote(album)} AND artist:${quote(artist)}`) : null,
      musicbrainz('artist', `artist:${quote(artist)}`),
    ]);
    const mb = release?.releases?.[0];
    const tags = [...(artists?.artists?.[0]?.tags ?? [])].sort((a, b) => b.count - a.count).slice(0, 3);
    return {
      wiki_snippet: track ?? record ?? person,
      wiki_subject: track ? title : record ? album : person ? artist : null,
      mb_label: mb?.['label-info']?.[0]?.label?.name ?? null,
      mb_country: mb?.country ?? null,
      mb_year: mb?.date?.slice(0, 4) || null,
      mb_tags: tags.map((t) => t.name.charAt(0).toUpperCase() + t.name.slice(1)),
    };
  });
}

module.exports = { getEnrichment };
