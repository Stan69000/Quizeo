/**
 * Finds which film, series or cartoon a track comes from.
 *
 * Deezer has no such field, but three things tell:
 *   - the track or its soundtrack album names the film;
 *   - it is a TV theme, and those are titled after their show;
 *   - Wikidata links the song itself to a film or a series.
 * Names are checked against Wikidata, which also gives the French title and
 * weeds out albums that are not films. "Film" below means any of these works.
 */

const { createStore } = require('./store');

const ENDPOINT = 'https://query.wikidata.org/sparql';
const BATCH = 20;
const PARALLEL = 3; // Wikidata allows 5 queries at a time per IP
const CACHE_MS = 30 * 24 * 60 * 60 * 1000;
const CACHE_MAX = 5000;
// Film, animated film, feature film, TV film, TV series, animated series, miniseries...
const SCREEN_WORKS = ['Q11424', 'Q202866', 'Q29168811', 'Q24869', 'Q506240', 'Q5398426', 'Q581714', 'Q1259759', 'Q229390', 'Q20650540', 'Q17517379', 'Q24862', 'Q93204', 'Q117467246', 'Q63952888'];
const SONG = 'song:';
const SERIES = new Set(['Q5398426', 'Q581714', 'Q1259759', 'Q229390', 'Q17517379', 'Q117467246', 'Q63952888']);
const FILMS = new Set(['Q11424', 'Q202866', 'Q29168811', 'Q24869', 'Q506240', 'Q20650540', 'Q24862', 'Q93204']);
// Known to the public by the name of the show, even when Wikidata files the show under the manga or the franchise.
const SHOW_WORKS = new Set([...SCREEN_WORKS, 'Q100269041', 'Q196600', 'Q21198342', 'Q277759']);
const SONGS = ['Q7366', 'Q134556', 'Q105543609', 'Q55850593', 'Q2188189'];
// Below this many Wikipedia editions, a match is more likely a homonym nobody knows.
const KNOWN = 8;
const FAMOUS = 25;
const KNOWN_SHOW = 3; // the context already says it is a show
const KNOWN_THEME = 5;
const FILM_PLAYLIST_RATIO = 0.3;

const SOUNDTRACK = /soundtrack|motion picture|bande[ -]originale|music from|\bB\.?O\.?F?\b|\bOST\b|original score/i;
const TV_THEME = /g[eé]n[eé]rique|(?:du|de la) (?:dessin anim[eé]|s[eé]rie|feuilleton)/i;
const TV_COMPILATION = /g[eé]n[eé]riques?\b|dessins? anim[eé]s?|s[eé]ries?\b|\btv\b|t[eé]l[eé]\b|\btoons\b|cartoons?\b/i;
const COMPILATION = /best|greatest|\bhits\b|collection|essential|vol\.|\bfilms\b|movies|cin[eé]ma|compilation/i;

/** name → { film, show, expires }, best matches or null; "song:title" → { songs, expires }. */
const known = new Map();
let store = null;

/** Keeps the answers across restarts: Wikidata can take 20 seconds when it is busy. */
function rememberIn(dir) {
  store = createStore(dir, 'works', { names: [] });
  for (const [name, entry] of store.data.names) known.set(name, entry);
}

function tidy(name) {
  return name
    .replace(/["“”«»®™]|''/g, '')
    .replace(/^(songs|music|theme|extraits?|bande[ -]originale)\s+(inspired by|from|de|du|d')\s*(and inspired by\s*)?(the\s+)?(original\s+)?(motion picture|film|movie)?\s*/i, '')
    .replace(/[\s/:,([–-]*\b(the\s+)?(original|music from|bande[ -]originale|soundtrack|ost|motion picture|film score|complete score|deluxe|expanded|remaster(ed)?|anniversary)\b.*$/i, '')
    .replace(/^(walt )?disney[’']s\s+/i, '')
    .replace(/[’]/g, "'")
    .replace(/^(F1) The Movie$/i, '$1')
    .replace(/[\s/:,([–-]+$/, '')
    .trim();
}

/** Film named outright by the track or its soundtrack album. */
function namedFilm({ title, album }) {
  const quoted = /(?:\bfrom|\bde|\bdu film|\bextrait d[eu]|\bbof?)\s*:?\s*(?:the\s+)?(?:walt )?(?:disney[’']s |disney |pixar[’']s |motion picture |film |movie )*["“«]\s*([^"”»]+?)\s*["”»]/i.exec(title);
  if (quoted) return tidy(quoted[1]);
  const bare = /[([]from (?:the )?(?:original )?(?:motion picture |film |movie )?([^)\]"“]+)[)\]]/i.exec(title);
  if (bare && tidy(bare[1])) return tidy(bare[1]);
  if (album && SOUNDTRACK.test(album) && !COMPILATION.test(album)) return tidy(album);
  return '';
}

/** "Goldorak : La légende d'Actarus (Générique original)" → "Goldorak" */
function showName({ title }, whole = false) {
  return title
    .replace(/\s*[([].*$/, '')
    .replace(/^(?:le |la |the |l')?(?:g[eé]n[eé]rique|th[eè]me|theme|chanson)s?\s*(?:original\s*)?(?:de la s[eé]rie|du dessin anim[eé]|from|de|du|d'|-|:)?\s*/i, '')
    .replace(whole ? /(?!)/ : /\s*(?:\s:|:\s|\s[-–/]\s).*$/, '')
    .replace(/\s+(?:g[eé]n[eé]rique|theme|th[eè]me)\b.*$/i, '')
    .replace(/[’]/g, "'")
    .replace(/["“”«»]/g, '')
    .trim();
}

/** Show named outright: "(Générique original du dessin animé Ulysse 31)", or a title said to be a theme. */
function namedShow(track) {
  const said = /(?:dessin anim[eé]|s[eé]rie(?: t[eé]l[eé]vis[eé]e| t[eé]l[eé]| tv)?|feuilleton(?: tv)?)\s+["“«]?\s*(?!t[eé]l[eé]|tv\b|originale?\b)(\p{L}[^"”»)\]]+)/iu;
  const { title, album } = track;
  const inside = said.exec(title) ?? (TV_COMPILATION.test((album ?? '').replace(/\(.*$/, '')) ? null : said.exec(album ?? ''));
  if (inside) return inside[1].trim();
  return TV_THEME.test(title) ? showName(track) : '';
}

const songTitle = (title) => title.replace(/\s*[([].*$/, '').replace(/\s+-\s+.*$/, '').replace(/\s+feat\..*$/i, '').replace(/[’]/g, "'").trim();

const literal = (text, lang) => `${JSON.stringify(text)}@${lang}`;
const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Labels are matched exactly, so try the usual capitalisations. */
function spellings(name) {
  const lower = name.toLowerCase();
  // NCIS and FBI stay as they are, unless everything is in capitals.
  const caps = name === name.toUpperCase() ? [] : name.match(/\b[A-Z]{2,}\b/g) ?? [];
  const keepCaps = (text) => caps.reduce((t, w) => t.replace(new RegExp(`\\b${w}\\b`, 'gi'), w), text);
  const title = keepCaps(lower.replace(/(^|[\s:'-])(\p{L})/gu, (m) => m.toUpperCase()).replace(/'S\b/g, "'s"));
  const sentence = keepCaps(lower.replace(/(^|: )(\p{L})/gu, (m) => m.toUpperCase()));
  const minor = title.replace(/(?<!^)(?<!: )\b(Of|The|A|An|And|In|On|To|For|With|At|By)\b/g, (m) => m.toLowerCase());
  const small = /^(?:et|ou|de|du|des|la|le|les|à|a|au|aux|en|un|une|dans|sur|pour|est|sont|qui|the|of|and|d'.*|l'.*)$/;
  // French usage: "Olive et Tom", but also "La Petite Maison dans la prairie".
  const words = title.split(' ');
  const cut = words.findIndex((w, i) => i > 0 && small.test(w.toLowerCase()));
  const french = words.map((w, i) => (i > 0 && small.test(w.toLowerCase()) ? w.toLowerCase() : w)).join(' ');
  const prose = words.map((w, i) => (cut > 0 && i >= cut ? w.toLowerCase() : w)).join(' ');
  return new Set([name, minor, title, french, prose, sentence, lower.charAt(0).toUpperCase() + lower.slice(1)]);
}

/** Films before series, real titles before aliases, then the best known. */
const rank = (m) => (m.isFilm ? 2e6 : 0) + (m.isLabel ? 1e6 : 0) + m.links;

async function ask(query) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'User-Agent': 'Quizeo/1.0',
      Accept: 'application/sparql-results+json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ query }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`Wikidata answered ${res.status}`);
  return (await res.json()).results.bindings;
}

const best = (a, b) => (!a || rank(b) > rank(a) ? b : a);

async function lookup(names) {
  // Wikidata stores names shared by all languages under "mul" only.
  const values = names.flatMap((n) => [...spellings(n)].flatMap((s) => ['en', 'fr', 'mul'].map((l) => literal(s, l))));
  // The hint keeps this order: left alone, Wikidata may start from every film it knows.
  const query = `SELECT ?item ?label ?prop ?type ?fr ?en ?mul ?page ?links WHERE {
    hint:Query hint:optimizer "None" .
    VALUES ?label { ${[...new Set(values)].join(' ')} }
    VALUES ?prop { rdfs:label skos:altLabel }
    ?item ?prop ?label .
    ?item wdt:P31 ?type .
    VALUES ?type { ${[...SHOW_WORKS].map((q) => `wd:${q}`).join(' ')} }
    ?item wikibase:sitelinks ?links .
    FILTER(?links >= ${KNOWN_SHOW})
    OPTIONAL { ?item rdfs:label ?fr FILTER(LANG(?fr) = "fr") }
    OPTIONAL { ?item rdfs:label ?en FILTER(LANG(?en) = "en") }
    OPTIONAL { ?item rdfs:label ?mul FILTER(LANG(?mul) = "mul") }
    OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://fr.wikipedia.org/> ; schema:name ?page }
  }`;
  const found = new Map();
  for (const row of await ask(query)) {
    const key = fold(row.label.value);
    const original = row.en?.value ?? row.mul?.value ?? row.label.value;
    const page = row.page?.value.replace(/\s*\([^)]*\)$/, '');
    const match = {
      links: Number(row.links.value),
      isFilm: FILMS.has(row.type.value.split('/').pop()),
      isLabel: row.prop.value.endsWith('#label'),
      film: row.fr?.value ?? page ?? row.mul?.value ?? original,
      original,
    };
    const entry = found.get(key) ?? { film: null, show: null };
    if (SCREEN_WORKS.includes(row.type.value.split('/').pop())) entry.film = best(entry.film, match);
    // A theme song belongs to the show, not to the film made of it later.
    entry.show = best(entry.show, { ...match, isFilm: SERIES.has(row.type.value.split('/').pop()) });
    found.set(key, entry);
  }
  return new Map(names.map((n) => [n, found.get(fold(n)) ?? { film: null, show: null }]));
}

/** Films and series that use a song, with its singers to tell homonyms apart. */
async function lookupSongs(keys) {
  const titles = keys.map((k) => k.slice(SONG.length));
  const values = titles.flatMap((t) => [...spellings(t)].flatMap((s) => ['en', 'fr', 'mul'].map((l) => literal(s, l))));
  const rows = await ask(`SELECT ?label ?work ?type ?links ?fr ?en ?mul (GROUP_CONCAT(DISTINCT ?singer; separator="|") AS ?singers) WHERE {
    hint:Query hint:optimizer "None" .
    VALUES ?label { ${[...new Set(values)].join(' ')} }
    ?song rdfs:label|skos:altLabel ?label .
    VALUES ?kind { ${SONGS.map((q) => `wd:${q}`).join(' ')} }
    ?song wdt:P31 ?kind .
    { ?song wdt:P1441 ?work } UNION { ?work wdt:P942 ?song } UNION { ?song wdt:P361 ?album . ?work wdt:P406 ?album }
    ?work wikibase:sitelinks ?links ; wdt:P31 ?type .
    FILTER(?links >= ${KNOWN_SHOW})
    OPTIONAL { ?song wdt:P175 ?by . ?by rdfs:label ?singer FILTER(LANG(?singer) IN ("en", "mul")) }
    OPTIONAL { ?work rdfs:label ?fr FILTER(LANG(?fr) = "fr") }
    OPTIONAL { ?work rdfs:label ?en FILTER(LANG(?en) = "en") }
    OPTIONAL { ?work rdfs:label ?mul FILTER(LANG(?mul) = "mul") }
  } GROUP BY ?label ?work ?type ?links ?fr ?en ?mul`);
  const found = new Map();
  for (const row of rows) {
    if (!SHOW_WORKS.has(row.type.value.split('/').pop())) continue;
    const original = row.en?.value ?? row.mul?.value ?? row.fr?.value;
    if (!original) continue;
    const key = fold(row.label.value);
    const season = /^(?:season|saison) \d+ (?:of|de) |,?\s*[(:]?\s*(?:season|saison)\s*\d+\)?$/i;
    found.set(key, [...(found.get(key) ?? []), {
      film: (row.fr?.value ?? row.mul?.value ?? original).replace(season, ''),
      original: original.replace(season, ''),
      links: Number(row.links.value),
      singers: row.singers.value.split('|').filter(Boolean).map(fold),
    }]);
  }
  return new Map(keys.map((k, i) => [k, { songs: (found.get(fold(titles[i])) ?? []).sort((a, b) => b.links - a.links) }]));
}

/** Looks up the names not seen yet. A failed batch is left out, and retried next time. */
async function resolve(names) {
  const now = Date.now();
  const missing = names.filter((n) => !(known.get(n)?.expires > now));
  const batches = [];
  for (const [run, list] of [[lookup, missing.filter((n) => !n.startsWith(SONG))], [lookupSongs, missing.filter((n) => n.startsWith(SONG))]]) {
    for (let i = 0; i < list.length; i += BATCH) batches.push([run, list.slice(i, i + BATCH)]);
  }

  const worker = async () => {
    for (let next = batches.shift(); next; next = batches.shift()) {
      const [run, batch] = next;
      try {
        const found = await run(batch).catch(() => new Promise((r) => setTimeout(r, 1500)).then(() => run(batch)));
        for (const name of batch) known.set(name, { ...found.get(name), expires: now + CACHE_MS });
      } catch (err) {
        console.error(`[quizeo] films: ${err.message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  while (known.size > CACHE_MAX) known.delete(known.keys().next().value);
  if (store && missing.length) {
    store.data.names = [...known];
    store.save().catch((err) => console.error(`[quizeo] films: ${err.message}`));
  }
}

const squash = (s) => fold(s).replace(/ /g, '');

/** The name people know from the theme ("Olive et Tom") beats Wikidata's ("Captain Tsubasa"). */
function asShow(name, match) {
  if (!match) return { film: name, original: name };
  const same = squash(name) === squash(match.film);
  return { film: same || name === name.toUpperCase() ? match.film : name, original: same ? match.original : match.film };
}

/** Returns the films found: track id → { film, original }. */
async function findFilms(tracks) {
  const clues = tracks.map((t) => {
    const film = namedFilm(t);
    const show = film ? '' : namedShow(t);
    const compiled = !film && !show && TV_COMPILATION.test(t.album ?? '') ? showName(t) : '';
    return { film, show, compiled, title: showName(t), whole: showName(t, true), album: t.album ? tidy(t.album) : '', song: SONG + songTitle(t.title), artist: fold(t.artist ?? '') };
  });
  const share = (test) => clues.filter(test).length >= tracks.length * FILM_PLAYLIST_RATIO;
  // "Rocky IV" as a bare album name is a film in a film playlist, "Thriller" elsewhere is not.
  const filmPlaylist = share((c) => c.film);
  const showPlaylist = share((c) => c.show || c.compiled);
  const themed = filmPlaylist || showPlaylist || share((c) => c.film || c.show || c.compiled);

  const names = [...new Set(clues.flatMap((c) => (c.film || c.show ? [c.film || c.show]
    : [c.song, c.compiled, (c.compiled || showPlaylist) && c.whole, showPlaylist && c.title, filmPlaylist && c.album])).filter((n) => n && n !== SONG))];
  await resolve(names);
  if (names.length && !names.some((n) => known.has(n))) throw new Error('Wikidata is unreachable');

  const found = (c) => {
    const film = (name, min) => { const m = name && known.get(name)?.film; return m && m.links >= min ? m : null; };
    const show = (name, min) => { const m = name && known.get(name)?.show; return m && m.links >= min ? asShow(name, m) : null; };
    if (c.film) return film(c.film, KNOWN);
    if (c.show) return asShow(c.show, known.get(c.show)?.show);
    const songs = known.get(c.song)?.songs ?? [];
    const sungBy = songs.find((s) => s.links >= KNOWN_THEME && s.singers.some((n) => n && (` ${c.artist} `.includes(` ${n} `) || ` ${n} `.includes(` ${c.artist} `))));
    return sungBy ?? (c.compiled ? show(c.whole, KNOWN_SHOW) ?? show(c.compiled, KNOWN_SHOW) : null) ?? (themed && songs[0]?.links >= FAMOUS ? songs[0] : null)
      ?? (showPlaylist ? show(c.whole, KNOWN) ?? show(c.title, KNOWN) : null) ?? (filmPlaylist ? film(c.album, FAMOUS) : null);
  };
  const films = {};
  clues.forEach((c, i) => {
    const match = found(c);
    if (match) films[tracks[i].id] = { film: match.film, original: match.original };
  });
  return films;
}

module.exports = { findFilms, rememberIn };
