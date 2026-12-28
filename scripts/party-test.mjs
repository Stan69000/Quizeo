/** Checks the questions and the scoring of the party games, without a browser: node scripts/party-test.mjs */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { PartyGame, cleanBluff, isTruth, sameKey } = require('../game-server/lib/party.js');
const { QUESTIONS, createDecks } = require('../game-server/lib/questions.js');

const { bluff, who } = QUESTIONS;
for (const q of bluff) {
  assert.ok(isTruth(q.truth, q), q.text);
  assert.ok(q.truth.length <= 40 && q.lies.every((l) => l.length <= 40), `too long: ${q.text}`);
  assert.equal(cleanBluff(q.truth), q.truth, `not written like a typed answer: ${q.truth}`);
  for (const lie of q.lies) {
    assert.ok(!isTruth(lie, q), `${q.text} accepts ${lie}`);
    assert.equal(cleanBluff(lie), lie);
  }
  assert.equal(new Set([q.truth, ...q.lies].map(sameKey)).size, 5, `same lie twice: ${q.text}`);
  assert.match(q.source, /^https:\/\/(fr|en)\.wikipedia\.org\/wiki\/./);
}
for (const list of [bluff, who]) assert.equal(new Set(list.map((q) => q.id)).size, list.length, 'same question twice');

const dir = mkdtempSync(join(tmpdir(), 'quizeo-party-'));
const draw = createDecks(dir);
const seen = new Set();
for (let i = 0; i < who.length; i++) seen.add(draw('who', new Set()).id);
assert.equal(seen.size, who.length, 'no question comes back before all have been asked');
assert.ok(draw('who', new Set()).id);

/** A room without sockets. `play` makes everybody go through one stage. */
function table(kind, names, question) {
  const players = names.map((name) => ({ name, ws: true, score: 0, got: [] }));
  const room = {
    players: new Map(players.map((p) => [p.name, p])), ended: false,
    connected() { return players.filter((p) => p.ws); },
    toHost(type, view) { room.view = view; }, playersChanged() {}, end() { room.ended = true; game.stop(); },
    tell(p, type, payload) { p.got.push({ type, ...payload }); if (type === 'party') p.view = payload; },
  };
  const game = new PartyGame(room, kind, 1, () => question);
  game.start();
  const say = (i, type, payload) => game.onMessage(players[i], { type, ...payload });
  const vote = (i, text) => say(i, 'party_vote', { choice: players[i].view.options.findIndex((o) => o.text === text) });
  players.forEach((_, i) => say(i, 'party_ready'));
  return { game, room, players, say, vote };
}

const question = { id: 'x', text: '?', truth: 'Des clowns', lies: ['Des ballons', 'Des couloirs', 'Des vis', 'Des rats'], accept: [], fact: 'f' };
{
  const { game, room, players: [a, b, c], say, vote } = table('bluff', ['A', 'B', 'C'], question);
  assert.equal(game.stage, 'write');
  say(0, 'party_bluff', { text: 'les CLOWNS !' });
  assert.equal(a.got.at(-1).type, 'party_refused');
  say(0, 'party_bluff', { text: '  des chats...' });
  say(1, 'party_bluff', { text: 'Chat' });
  assert.ok(!JSON.stringify([a.got, room.view]).includes('Des clowns'), 'the truth must not leak');
  say(2, 'party_idea');
  assert.ok(question.lies.includes(c.got.at(-1).text));
  say(2, 'party_bluff', { text: 'Des vis' });
  assert.equal(game.stage, 'vote');
  assert.equal(room.view.options.length, 4, 'completed up to four choices');
  assert.ok(!('truth' in room.view.options[0]) && !('truth' in a.view.options[0]));
  vote(0, 'Des chats');
  assert.equal(game.entry(a).vote, null, 'nobody votes for their own bluff');
  vote(0, 'Des clowns');
  vote(1, 'Des vis');
  vote(2, 'Des chats');
  assert.equal(game.stage, 'reveal');
  // C fooled B; A and B wrote the same bluff and both fooled C; A found the truth.
  assert.deepEqual([a.score, b.score, c.score], [1500, 500, 500]);
  assert.equal(room.view.options.at(-1).truth, true);
  game.advance();
  assert.equal(room.ended, true);
}
{
  const { game, players: [a, b, c, d], vote } = table('who', ['A', 'B', 'C', 'D'], { id: 'y', text: '?' });
  vote(0, 'B'); vote(1, 'B'); vote(2, 'A');
  assert.equal(game.stage, 'vote');
  d.ws = null;
  game.moveOnWhenDone();
  assert.equal(game.stage, 'reveal', 'nobody waits for a phone that is gone');
  assert.deepEqual([a.score, b.score, c.score, d.score], [1000, 1000, 0, 0]);
  assert.ok(!JSON.stringify(c.view).includes('voters'), 'votes stay secret');
  game.stop();
}
{
  const { game, players, vote } = table('who', ['A', 'B', 'C'], { id: 'y', text: '?' });
  vote(0, 'B'); vote(1, 'C'); vote(2, 'A');
  assert.ok(players.every((p) => p.score === 0), 'one vote each: nobody agrees');
  game.stop();
}
console.log(`${bluff.length} + ${who.length} questions checked`);
