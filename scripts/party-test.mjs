/** Checks the questions and the scoring of the party games, without a browser: node scripts/party-test.mjs */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { createParty } = require('../game-server/lib/party.js');
const { cleanBluff, isTruth, sameAnswer, matchWord, readNumber, sameKey } = require('../game-server/lib/party/text.js');
const { QUESTIONS, createDecks } = require('../game-server/lib/questions.js');

const { bluff, who, number, photo, together, draw: words } = QUESTIONS;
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
for (const q of number) {
  assert.ok(Number.isFinite(q.answer) && readNumber(String(q.answer)) === q.answer, q.text);
  assert.ok(q.year ? !q.unit : q.unit, q.text);
  assert.match(q.source, /^https:\/\/(fr|en)\.wikipedia\.org\/wiki\/./);
}
for (const q of photo) {
  assert.equal(new Set([q.truth, ...q.lies].map(sameKey)).size, 4, `same choice twice: ${q.truth}`);
  assert.match(q.image, /^https:\/\/(thumb|upload)\.wikimedia\.org\//);
  assert.ok(q.focus.length === 2 && q.focus.every((n) => n >= 0 && n <= 100) && q.credit && q.source, q.truth);
}
for (const q of words) {
  assert.equal(matchWord(q.text, q), 'yes');
  assert.ok([1, 2, 3].includes(q.level));
}
assert.equal(matchWord('une GIRAFFE', { text: 'girafe' }), 'yes');
assert.equal(matchWord('poule', { text: 'boule' }), 'close');
assert.equal(matchWord('chien', { text: 'chat' }), 'no');
assert.equal(matchWord('le vélo', { text: 'bicyclette', accept: ['vélo'] }), 'yes');
assert.deepEqual(['1 200', '1.200', '8,5', '12 km', 'beaucoup', '384 400', '1889'].map(readNumber), [1200, 1200, 8.5, 12, null, 384400, 1889]);
for (const list of [bluff, who, number, photo, together, words]) assert.equal(new Set(list.map((q) => q.id)).size, list.length, 'same question twice');

const dir = mkdtempSync(join(tmpdir(), 'quizeo-party-'));
const draw = createDecks(dir);
const seen = new Set();
for (let i = 0; i < who.length; i++) seen.add(draw('who', new Set()).id);
assert.equal(seen.size, who.length, 'no question comes back before all have been asked');
assert.ok(draw('who', new Set()).id);

/** A room without sockets. `play` makes everybody go through one stage. */
function table(kind, names, question, rounds = 1) {
  const players = names.map((name) => ({ name, ws: true, score: 0, got: [] }));
  const room = {
    players: new Map(players.map((p) => [p.name, p])), ended: false,
    connected() { return players.filter((p) => p.ws); },
    host: [], toHost(type, view) { room.host.push({ type, ...view }); if (type === 'party') room.view = view; }, playersChanged() {}, end() { room.ended = true; game.stop(); },
    tell(p, type, payload) { p.got.push({ type, ...payload }); if (type === 'party') p.view = payload; },
  };
  const game = createParty(room, kind, rounds, typeof question === 'function' ? question : () => question);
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
{
  const { players: [a, b, c, d, e], room, say, game } = table('number', ['A', 'B', 'C', 'D', 'E'], { id: 'n', text: '?', answer: 100, unit: 'm' });
  say(4, 'party_number', { text: 'beaucoup' });
  [100, 90, 110, 500, 1].forEach((n, i) => { assert.ok(!JSON.stringify(room.view).includes('"answer"')); say(i, 'party_number', { text: String(n) }); });
  assert.equal(game.stage, 'reveal');
  assert.deepEqual([a, b, c, d, e].map((p) => p.score), [1500, 600, 600, 0, 0], 'exact bonus, equal gaps paid the same');
  game.stop();
}
assert.ok(!sameAnswer('un', 'deux') && sameAnswer('un', 'Un !'));
assert.ok(sameAnswer('Des fraises', 'fraise') && sameAnswer('spagetti', 'Spaghetti') && !sameAnswer('chien', 'chat'));
{
  const { players, room, say, game } = table('together', ['A', 'B', 'C', 'D'], { id: 't', text: 'Un fruit rouge ?' }, 5);
  ['une fraise', 'Fraises !', 'cerise', 'fraise'].forEach((text, i) => { assert.ok(!JSON.stringify(room.view).includes('raise')); say(i, 'party_answer', { text }); });
  assert.equal(game.stage, 'reveal');
  assert.ok(players.every((p) => p.score === 750), 'the same for everybody, even who was alone');
  assert.deepEqual(room.view.options.map((o) => o.votes), [3, 1]);
  game.advance();
  const late = { name: 'E', ws: true, score: 0, got: [] };
  players.push(late); room.players.set('E', late); game.join(late);
  players.forEach((_, i) => say(i, 'party_answer', { text: 'Tomate' }));
  assert.ok(players.every((p) => p.score === 2250));
  assert.deepEqual(room.view.together, { score: 2250, best: 3000 });
  game.stop();
}
{
  const picture = { id: 'p', text: '?', truth: 'Un chat', lies: ['Un chien', 'Un rat', 'Un coq'], image: 'https://x/chat.jpg', focus: [50, 50], credit: 'moi' };
  const { players: [a, b], room, vote, game } = table('photo', ['A', 'B'], picture);
  assert.ok(room.view.photo.image && !a.got.some((m) => JSON.stringify(m).includes('chat.jpg')), 'phones never get the address');
  assert.ok(!('truth' in a.view.options[0]) && room.view.photo.credit === null);
  vote(0, 'Un chat'); vote(1, 'Un coq');
  assert.ok(a.score > 950 && b.score === 0);
  game.stop();
}
{
  const deck = (kind, asked, keep) => words.find((w) => !asked.has(w.id) && keep(w));
  const { game, players, room, say } = table('draw', ['A', 'B', 'C'], deck);
  const turns = [];
  for (let turn = 0; turn < 3; turn++) {
    assert.equal(game.stage, 'pick');
    const at = players.findIndex((p) => p.view.drawing);
    const others = [0, 1, 2].filter((i) => i !== at);
    turns.push(at);
    say(others[0], 'party_word', { choice: 0 });
    assert.equal(game.stage, 'pick', 'only the drawer chooses');
    say(at, 'party_word', { choice: 1 });
    const word = game.question.text;
    assert.equal(players[at].view.question, word);
    assert.ok(!others.some((i) => JSON.stringify(players[i].got).includes(`"${word}"`)) && !JSON.stringify(room.view).includes(word), 'the word must not leak');
    say(others[0], 'party_ink', { op: 'start', color: 0, size: 0, points: [1, 1] });
    say(at, 'party_ink', { op: 'start', color: 99, size: 0, points: [1, 1] });
    say(at, 'party_ink', { op: 'start', color: 1, size: 1, points: [1, 1, 2000, 5] });
    assert.equal(game.strokes.length, 0);
    say(at, 'party_ink', { op: 'start', color: 1, size: 1, points: [1, 1] });
    say(at, 'party_ink', { op: 'more', points: [5, 5, 9, 9] });
    assert.deepEqual(game.strokes, [{ color: 1, size: 1, points: [1, 1, 5, 5, 9, 9] }]);
    say(at, 'party_ink', { op: 'undo' });
    assert.equal(game.points, 0);
    say(at, 'party_guess', { text: word });
    say(others[0], 'party_guess', { text: 'zzz' });
    assert.equal(players[others[0]].got.at(-1).type, 'party_wrong');
    say(others[0], 'party_guess', { text: word });
    if (turn === 2) game.leave(players[others[1]]);
    else game.advance();
    assert.equal(game.stage, 'reveal');
    assert.equal(game.entry(players[at]).gain, turn === 2 ? 1000 : 500);
    game.advance();
  }
  assert.equal(new Set(turns).size, 3, 'everybody draws once');
  assert.equal(room.ended, true);
}
{
  const deck = (kind, asked, keep) => words.find((w) => !asked.has(w.id) && keep(w));
  const { game, players, room } = table('draw', ['A', 'B', 'C', 'D'], deck);
  const [first, second] = [game.drawer, game.queue[0]];
  second.ws = null;
  game.leave(first);
  assert.equal(game.stage, 'pick');
  assert.ok(![first, second].includes(game.drawer), 'whoever is gone or away does not draw');
  assert.equal(game.total, 2);
  const late = { name: 'E', ws: true, score: 0, got: [] };
  players.push(late); room.players.set('E', late); game.join(late);
  assert.equal(game.total, 3);
  game.stop();
}
console.log(`${[bluff, who, number, photo, together, words].map((l) => l.length).join(' + ')} questions checked`);
