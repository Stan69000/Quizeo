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

const { bluff, who, number, photo, together, chain, band, draw: words } = QUESTIONS;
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
for (const list of [bluff, who, number, photo, together, chain, band, words]) assert.equal(new Set(list.map((q) => q.id)).size, list.length, 'same question twice');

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
    assert.equal(game.sheet.strokes.length, 0);
    say(at, 'party_ink', { op: 'start', color: 1, size: 1, points: [1, 1] });
    say(at, 'party_ink', { op: 'more', points: [5, 5, 9, 9] });
    assert.deepEqual(game.sheet.strokes, [{ color: 1, size: 1, points: [1, 1, 5, 5, 9, 9] }]);
    say(at, 'party_ink', { op: 'undo' });
    assert.equal(game.sheet.points, 0);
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
{
  const line = (n) => ({ op: 'start', color: n, size: 0, points: [n, n, 9, 9] });
  let n = 0;
  const { game, players, room, say } = table('chain', ['A', 'B', 'C', 'D'], () => ({ id: `i${n++}`, text: `Idée ${n}` }));
  const each = (f) => players.forEach((p, i) => f(p, i));
  say(0, 'party_idea');
  assert.match(players[0].got.at(-1).text, /^Idée/);
  each((p, i) => say(i, 'party_phrase', { text: `phrase ${p.name}` }));
  assert.equal(game.stage, 'draw');
  each((p) => { assert.match(p.view.question, /^Phrase|^phrase/); assert.ok(!p.view.question.endsWith(p.name), 'nobody draws their own sentence'); });
  assert.ok(!JSON.stringify(room.view).includes('phrase '), 'the big screen keeps the secret');
  say(0, 'party_done');
  assert.ok(!game.hasPlayed(players[0]), 'an empty sheet is not a drawing');
  // D draws nothing: the next one draws the same sentence instead of describing.
  each((p, i) => { if (i < 3) { say(i, 'party_ink', line(i)); say(i, 'party_done'); } });
  assert.equal(game.stage, 'draw');
  game.advance();
  assert.deepEqual(players.map((p) => p.view.task).sort(), ['describe', 'describe', 'describe', 'draw']);
  each((p, i) => { if (p.view.task === 'describe') { assert.equal(p.view.seen.length, 1); say(i, 'party_phrase', { text: 'vu' }); } else { say(i, 'party_ink', line(5)); say(i, 'party_done'); } });
  assert.equal(game.step, 3);
  game.leave(players[3]);
  game.advance();
  assert.equal(game.stage, 'reveal');
  for (let told = 1; told <= 4; told++) {
    assert.equal(room.view.told, told);
    assert.equal(room.view.last, told === 4);
    const authors = room.view.pages.map((p) => p.name);
    assert.equal(new Set(authors).size, authors.length, 'everybody once in each story');
    game.advance();
  }
  assert.equal(room.ended, true);
}
{
  const { game, players: [a, b], room, say } = table('world', ['A', 'B'], null);
  say(0, 'party_poke');
  say(0, 'party_done');
  assert.equal(game.creatures.length, 0);
  for (let i = 0; i < 7; i++) { say(0, 'party_ink', { op: 'start', color: 1, size: 1, points: [1, 1] }); say(0, 'party_done'); }
  assert.equal(game.creatures.length, 5, 'five each at most');
  assert.ok(a.view.full && !b.view.full);
  assert.equal(room.host.filter((m) => m.op === 'add').length, 5);
  say(0, 'party_poke'); say(0, 'party_poke');
  assert.equal(room.host.filter((m) => m.op === 'poke').length, 1);
  game.advance();
  assert.deepEqual([game.stage, a.score, b.score], ['reveal', 1, 1]);
  game.stop();
}
{
  for (const { text, parts, length } of band) {
    for (const [instrument, notes] of Object.entries(parts)) {
      assert.ok(notes.every((x, i) => x.at < length && x.keys.every(Number.isInteger) && (!i || x.at > notes[i - 1].at)), `${text}: ${instrument}`);
    }
  }
  const { game, players: [a, b, c], room, say } = table('band', ['A', 'B', 'C'], band[0], 3);
  assert.deepEqual([a, b, c].map((p) => p.view.instrument), ['melody', 'drum', 'bass']);
  say(0, 'party_clock', { at: 5 });
  assert.equal(a.got.at(-1).at, 5);
  game.advance();
  say(0, 'party_hit', { note: 0, off: 0 });
  assert.equal(game.entry(a).hits.size, 0, 'not before its time');
  game.endsAt = Date.now();
  const all = game.question.parts.melody.length;
  for (let i = 0; i < all; i++) say(0, 'party_hit', { note: i, off: 20 });
  say(0, 'party_hit', { note: 0, off: 20 });
  say(0, 'party_hit', { note: all, off: 0 });
  for (let i = 0; i < 16; i++) say(1, 'party_hit', { note: i, off: -180 });
  say(1, 'party_hit', { note: 20, off: 900 });
  assert.equal(room.host.filter((m) => m.type === 'party_hit').length, all + 16);
  game.advance();
  // A: everything. B: half of the notes, nearly on time. C never touched the phone.
  assert.deepEqual([a.score, b.score, c.score], [670, 670, 670]);
  assert.deepEqual(room.view.together, { score: 670, best: 1000 });
  game.advance();
  assert.deepEqual([a, b, c].map((p) => p.view.instrument), ['drum', 'bass', 'guitar']);
  game.stop();
}
console.log(`${[bluff, who, number, photo, together, chain, band, words].map((l) => l.length).join(' + ')} questions checked`);
