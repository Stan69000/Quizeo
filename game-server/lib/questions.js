/** Questions of the party games. Those asked long ago, or never, come first. */

const crypto = require('crypto');
const { createStore } = require('./store');

/** Word joiners, so that "existe-t-il ?" is never cut at a hyphen. */
const joined = (text) => text?.replace(/-(?=(?:t-)?(?:il|elle|on)s?\b)/g, '-\u2060');
const withIds = (list, key = (q) => q.text) => list.map((q) => ({ ...q, text: joined(q.text), id: crypto.createHash('sha256').update(key(q)).digest('hex').slice(0, 12) }));

const QUESTIONS = {
  bluff: withIds(require('./questions/bluff')),
  who: withIds(require('./questions/who').map((text) => ({ text }))),
  number: withIds(require('./questions/number')),
  photo: withIds(require('./questions/photo'), (q) => q.truth).map((q) => ({ ...q, text: q.text ?? 'Qu’est-ce que c’est ?' })),
  together: withIds(require('./questions/together')),
  chain: withIds(require('./questions/chain')),
  band: withIds(require('./party/songs')),
  draw: withIds(require('./questions/draw')),
  spy: withIds(require('./questions/spy'), (q) => q.pair.join()),
  dial: withIds(require('./questions/dial')),
  taboo: withIds(require('./questions/taboo')),
  mime: withIds(require('./questions/mime')),
  list: withIds(require('./questions/list')),
  bomb: withIds(require('./questions/bomb')),
  crazy: withIds(require('./questions/crazy')),
  tale: withIds(require('./questions/tale')),
};

function createDecks(dir) {
  const store = createStore(dir, 'questions', { seen: {} });
  const seenAt = (q) => store.data.seen[q.id] ?? 0;

  /** Without `remember`, the question still counts as never asked. */
  return function draw(kind, asked, keep = () => true, remember = true) {
    const all = QUESTIONS[kind].filter(keep);
    const unasked = all.filter((q) => !asked.has(q.id));
    // A long game can use up its deck: then it starts again.
    const left = unasked.length ? unasked : all;
    const fresh = left.filter((q) => !seenAt(q));
    const pool = fresh.length ? fresh : left.sort((a, b) => seenAt(a) - seenAt(b)).slice(0, Math.ceil(left.length / 4));
    const question = pool[crypto.randomInt(pool.length)];
    if (!remember) return question;
    store.data.seen[question.id] = Date.now();
    store.save().catch((err) => console.error(`[quizeo] questions: ${err.message}`));
    return question;
  };
}

module.exports = { QUESTIONS, createDecks };
