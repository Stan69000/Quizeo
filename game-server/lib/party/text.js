/** Comparing what people type with the expected answer. */

const crypto = require('crypto');

const MAX_BLUFF = 40;

const SMALL_WORDS = new Set(['le', 'la', 'les', 'l', 'un', 'une', 'des', 'du', 'de', 'd', 'a', 'au', 'aux', 'en', 'dans', 'par', 'pour', 'son', 'sa', 'ses', 'leur', 'leurs', 'il', 'elle', 'ils', 'elles', 'on', 'se', 's', 'c', 'est', 'et']);

/** Words that matter, so that "le chien" and "Chien !" are the same answer. "Un" alone is a number. */
function words(s) {
  const all = s.toLocaleLowerCase('fr').replace(/œ/g, 'oe').normalize('NFD').replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const kept = all.filter((w) => !SMALL_WORDS.has(w));
  return (kept.length ? kept : all).map((w) => (w.length > 3 ? w.replace(/[sx]$/, '') : w));
}
const sameKey = (s) => words(s).join(' ');

/** One line of plain text. */
const cleanText = (value, max) => String(value ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, max);

/** Written like the true answer, so that the typing gives nobody away. */
function cleanBluff(value) {
  const s = cleanText(value, MAX_BLUFF).replace(/[\s.!…]+$/u, '');
  return s.charAt(0).toLocaleUpperCase('fr') + s.slice(1);
}

/** All the words of the true answer are there. */
function isTruth(bluff, question) {
  const said = new Set(words(bluff));
  return [question.truth, ...(question.accept ?? [])].some((t) => {
    const expected = words(t);
    return expected.length > 0 && expected.every((w) => said.has(w));
  });
}

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** 'yes', 'close' or 'no'. Children misspell: long words forgive a letter or two, short ones only say "close". */
function matchWord(guess, question) {
  const said = sameKey(guess);
  let best = 'no';
  for (const answer of [question.text, ...(question.accept ?? [])].map(sameKey)) {
    const gap = distance(said, answer);
    const allowed = answer.length >= 9 ? 2 : answer.length >= 6 ? 1 : 0;
    if (gap <= allowed) return 'yes';
    if (gap <= allowed + 1 && answer.length >= 4) best = 'close';
  }
  return best;
}

/** Two spellings of the same thing: one letter apart in a long word. */
function sameAnswer(a, b) {
  const [x, y] = [sameKey(a), sameKey(b)];
  return x === y || (Math.min(x.length, y.length) >= 6 && distance(x, y) <= 1);
}

/** "1 200", "8,5" or "12 km": the first number written, or null. */
function readNumber(value) {
  const found = /\d+(?:[.,]\d+)?/.exec(String(value ?? '').slice(0, 30).replace(/(\d)[\s.\u202f\u00a0](?=\d{3}(?!\d))/g, '$1'));
  const n = found ? Number(found[0].replace(',', '.')) : NaN;
  return Number.isFinite(n) && n <= 1e12 ? n : null;
}

module.exports = { MAX_BLUFF, cleanText, words, sameKey, cleanBluff, isTruth, shuffle, matchWord, readNumber, sameAnswer };
