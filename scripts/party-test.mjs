/** Checks the questions and the scoring of the party games, without a browser: node scripts/party-test.mjs */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { GAMES, createParty } = require('../game-server/lib/party.js');
const { cleanBluff, isTruth, sameAnswer, matchWord, readNumber, sameKey } = require('../game-server/lib/party/text.js');
const { startsWith } = require('../game-server/lib/party/list.js');
const { rolesFor } = require('../game-server/lib/party/wolf.js');
const { Sheet } = require('../game-server/lib/party/sheet.js');
const { makeScene, KINDS, COLOURS } = require('../game-server/lib/party/lynx.js');
const { MONSTER_PARTS } = require('../game-server/public/models.js');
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
    options: { teams: 0 }, connected() { return players.filter((p) => p.ws); },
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
  say(0, 'party_poke', { trick: 0 });
  say(0, 'party_done');
  assert.equal(game.creatures.length, 0);
  for (let i = 0; i < 7; i++) { say(0, 'party_ink', { op: 'start', color: 1, size: 1, points: [1, 1] }); say(0, 'party_done'); }
  assert.equal(game.creatures.length, 5, 'five each at most');
  assert.ok(a.view.full && !b.view.full);
  assert.equal(room.host.filter((m) => m.op === 'add').length, 5);
  say(0, 'party_poke', { trick: 7 }); say(0, 'party_poke', { trick: 2 }); say(0, 'party_poke', { trick: 1 });
  assert.equal(room.host.filter((m) => m.op === 'poke').length, 1);
  game.advance();
  assert.deepEqual([game.stage, a.score, b.score], ['reveal', 1, 1]);
  assert.ok(room.view.parade > 0 && game.durationMs > room.view.parade * 5, 'time to see each drawing');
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
{
  const sheet = new Sheet();
  const line = (n) => Array.from({ length: n * 2 }, (_, i) => i % 1000);
  assert.ok(sheet.apply({ op: 'start', color: 0, size: 0, points: line(11_999) }));
  assert.equal(sheet.apply({ op: 'start', color: 1, size: 0, points: line(2) }), null);
  assert.equal(sheet.apply({ op: 'more', points: [7, 7] }), null, 'the rest of a refused stroke does not join the previous one');
  assert.equal(sheet.strokes[0].points.length, 23_998);
}
{
  const tap = (say, i, offs) => offs.forEach((off, note) => say(i, 'party_hit', { note, off }));
  const { game, players: [a, b, c], room, say } = table('sync', ['A', 'B', 'C'], null, 3);
  assert.deepEqual([game.stage, game.question.level, room.options.teams, a.view.team], ['tune', 1, 0, null]);
  game.advance();
  say(0, 'party_hit', { note: 7, off: 0 });
  assert.equal(game.entry(a).hits.size, 0, 'not before its time');
  game.endsAt = Date.now();
  // Late, but together. C never touched the phone.
  tap(say, 0, Array(8).fill(200));
  tap(say, 1, Array(8).fill(190));
  say(0, 'party_hit', { note: 0, off: 0 });
  game.advance();
  assert.deepEqual([a.score, b.score, c.score], [600, 600, 600]);
  assert.deepEqual([room.view.together, a.view.gap, c.view.gap], [{ score: 600, best: 600 }, 10, null]);
  game.advance();
  assert.equal(game.question.level, 5);
  game.advance();
  game.endsAt = Date.now();
  tap(say, 0, Array(8).fill(-70));
  tap(say, 1, Array(8).fill(70));
  game.advance();
  assert.equal(room.view.squads[0].gain, 350, 'half of the beats, 140 ms apart');
  game.advance();
  assert.equal(game.question.level, 8);
  game.stop();
}
{
  const { game, players, room, say } = table('sync', ['A', 'B', 'C', 'D', 'E'], null, 3);
  assert.equal(room.options.teams, 2);
  assert.ok(!room.view.together && !game.team, 'teams get a podium');
  assert.deepEqual(room.view.squads.map((s) => s.names.length).sort(), [2, 3]);
  game.advance();
  game.endsAt = Date.now();
  players.forEach((p, i) => { if (p.team === 0) for (let note = 0; note < 8; note++) say(i, 'party_hit', { note, off: 0 }); });
  game.advance();
  assert.ok(players.every((p) => p.score === (p.team === 0 ? 600 : 0)));
  const late = { name: 'F', ws: true, score: 0, got: [] };
  players.push(late); room.players.set('F', late); game.join(late);
  assert.equal(late.score, game.scores[late.team], 'a latecomer has the points of the team');
  game.stop();
}
const { spy, dial, taboo, mime, list, bomb, crazy, tale } = QUESTIONS;
for (const deck of [spy, dial, taboo, mime, list, bomb, crazy, tale]) assert.equal(new Set(deck.map((q) => q.id)).size, deck.length, 'same card twice');
for (const { pair } of spy) assert.ok(pair.length === 2 && pair.every(Boolean) && !sameAnswer(...pair), pair.join());
for (const q of dial) assert.ok(q.left && q.right && q.left !== q.right, q.text);
for (const { text, ban } of taboo) {
  assert.ok(ban.length === 4 && new Set(ban.map(sameKey)).size === 4, text);
  assert.ok(!ban.some((b) => sameKey(b) === sameKey(text)), `${text} forbids itself`);
}
assert.ok(list.filter((q) => !q.fun).length >= 15 && list.filter((q) => q.fun).length >= 10, 'five rounds without the same category');
const deckOf = (deck) => (_kind, asked, keep = () => true) => deck.find((q) => !asked.has(q.id) && keep(q));

{
  // Three players: A has the odd word, is caught, and finds the word of the others.
  const { game, players, room, say } = table('spy', ['A', 'B', 'C'], deckOf(spy));
  const odd = game.spies[0];
  const at = players.indexOf(odd);
  const others = [0, 1, 2].filter((i) => i !== at);
  assert.equal(new Set(players.map((p) => p.view.mine)).size, 2);
  assert.ok(players.every((p) => p.view.isSpy === null), 'nobody knows who it is, not even the impostor');
  assert.ok(![game.word, game.other].some((w) => JSON.stringify(room.host).includes(`"${w}"`)), 'no word on the big screen');
  players.forEach((_, i) => say(i, 'party_ok', { stage: 'secret' }));
  for (let turn = 0; turn < 6; turn++) {
    assert.equal(game.stage, 'clue');
    say(players.indexOf(game.order[(turn + 1) % 3]), 'party_ok', { stage: 'clue', turn });
    assert.equal(game.turn, turn, 'only the speaker ends the turn');
    say(players.indexOf(game.speaker()), 'party_ok', { stage: 'clue', turn });
  }
  players.forEach((_, i) => say(i, 'party_ok', { stage: 'debate' }));
  say(at, 'party_pick', { name: odd.name });
  assert.equal(game.entry(odd).vote, null, 'not for oneself');
  others.forEach((i) => say(i, 'party_pick', { name: odd.name }));
  say(at, 'party_pick', { name: players[others[0]].name });
  assert.equal(game.stage, 'guess');
  say(at, 'party_guess', { text: game.word });
  assert.equal(game.stage, 'reveal');
  assert.deepEqual([odd.score, ...others.map((i) => players[i].score)], [700, 400, 400]);
  game.advance();
  assert.equal(room.ended, true);
}
{
  // A tie: nobody is accused.
  const { game, players, say } = table('spy', ['A', 'B', 'C', 'D'], deckOf(spy));
  while (game.stage !== 'vote') game.advance();
  players.forEach((_, i) => say(i, 'party_pick', { name: players[i ^ 1].name }));
  assert.equal(game.stage, 'reveal');
  assert.equal(game.spies[0].score, 1200);
  game.stop();
}
{
  const { game, players, room, say } = table('dial', ['A', 'B', 'C'], deckOf(dial), 4);
  const giver = players.indexOf(game.giver);
  const guessers = [0, 1, 2].filter((i) => i !== giver);
  say(giver, 'party_phrase', { text: 'à 80 %' });
  assert.equal(game.stage, 'clue', 'a number would give it away');
  assert.ok(room.view.dial.target === null && guessers.every((i) => players[i].view.target === null) && players[giver].view.target === game.target);
  say(giver, 'party_phrase', { text: 'un café oublié' });
  assert.equal(game.stage, 'guess');
  say(giver, 'party_dial', { value: game.target });
  say(guessers[0], 'party_dial', { value: game.target });
  say(guessers[1], 'party_dial', { value: game.target > 50 ? 0 : 100 });
  assert.deepEqual([players[guessers[0]].score, players[guessers[1]].score, players[giver].score], [1000, 0, 500]);
  const givers = new Set([giver]);
  for (let i = 0; i < 2; i++) { game.advance(); givers.add(players.indexOf(game.giver)); game.reveal(); }
  assert.equal(givers.size, 3, 'everybody gives a clue in turn');
  game.stop();
}
{
  const { game, players, room, say } = table('taboo', ['A', 'B', 'C', 'D', 'E'], deckOf(taboo), 2);
  assert.deepEqual([room.options.teams, game.total], [2, 4]);
  const speakers = [];
  for (let turn = 0; turn < 4; turn++) {
    const at = players.indexOf(game.speaker);
    speakers.push(game.speaker.name);
    const mate = players.findIndex((p, i) => p.team === players[at].team && i !== at);
    const rival = players.findIndex((p) => p.team !== players[at].team);
    say(at, 'party_go');
    assert.equal(game.stage, 'talk');
    const word = game.card.text;
    assert.ok(players[at].view.card.text === word && players[rival].view.card.text === word);
    assert.ok(mate < 0 || !players[mate].view.card, 'the team must not see the word');
    assert.ok(!JSON.stringify(room.view).includes(`"${word}"`));
    const card = game.cardNo;
    if (mate >= 0) say(mate, 'party_found', { card });
    say(at, 'party_found', { card });
    say(at, 'party_found', { card });
    assert.equal(game.cardNo, card + 1, 'one touch, one card');
    say(rival, 'party_buzz', { card: card + 1 });
    for (let i = 2; i < 7; i++) say(at, 'party_skip', { card: card + i });
    assert.deepEqual(game.log.map((l) => l.how), ['found', 'buzzed', 'skipped', 'skipped', 'skipped']);
    game.advance();
    assert.equal(game.gains[players[at].team], 200);
    game.advance();
  }
  assert.equal(new Set(speakers).size, 4);
  assert.equal(room.ended, true);
  assert.ok(players.every((p) => p.score === 400));
}
{
  const { game, players, room, say } = table('mime', ['A', 'B', 'C', 'D'], deckOf(mime), 12);
  players.forEach((_, i) => { say(i, 'party_phrase', { text: `Carte ${i}` }); say(i, 'party_phrase', { text: 'La même' }); });
  assert.equal(game.cards.length, 12);
  assert.equal(game.cards.filter((c) => c.text === 'La même').length, 1);
  const first = game.cards.map((c) => c.text).sort();
  for (let phase = 1; phase <= 3; phase++) {
    const seen = [];
    while (game.stage !== 'reveal') {
      const at = players.indexOf(game.speaker);
      say(at, 'party_go');
      say(at, 'party_skip', { card: game.cardNo });
      for (let i = 0; i < 5 && game.stage === 'talk'; i++) { seen.push(game.card.text); say(at, 'party_found', { card: game.cardNo }); }
      if (game.stage === 'talk') game.advance();
    }
    assert.deepEqual(seen.sort(), first, 'every card once in each phase');
    assert.equal(game.gains[0] + game.gains[1], 1200);
    game.advance();
  }
  assert.equal(room.ended, true);
}
assert.ok(startsWith('un Éléphant', 'E') && startsWith('Les lions', 'L') && startsWith('l’avion', 'A') && startsWith('œuf', 'O') && !startsWith('chat', 'L'));
{
  const { game, players, room, say } = table('list', ['A', 'B', 'C'], deckOf(list), 2);
  const L = game.letter;
  const fill = (i, texts, done = true) => say(i, 'party_list', { round: 1, texts, done });
  fill(0, [`${L}aa`, `${L}bb`, 'zzz', '', ''], true);
  assert.equal(game.entry(players[0]).done, false, 'five answers to be the first');
  fill(0, [`${L}aa`, `${L}bb`, L === 'Z' ? 'b' : 'zzz', `${L}dd`, `${L}ee`]);
  assert.ok(game.remaining() <= 15_000 && game.first === 'A');
  fill(1, [`${L}aa`, `${L}xx`, '', '', ''], false);
  game.advance();
  assert.equal(game.at, 0);
  say(2, 'party_refuse', { at: 0, name: 'A' });
  assert.deepEqual(room.view.list.answers.map((a) => a.gain), [100, 100], 'one refusal out of two is not enough');
  say(1, 'party_refuse', { at: 0, name: 'A' });
  assert.deepEqual(room.view.list.answers.map((a) => a.gain), [0, 200]);
  say(1, 'party_refuse', { at: 0, name: 'A' });
  players.forEach((_, i) => say(i, 'party_ok', { at: 0 }));
  assert.equal(game.at, 1);
  while (game.stage === 'check') game.advance();
  assert.deepEqual(players.map((p) => p.score), [100 + 200 + 0 + 200 + 200, 100 + 200, 0]);
  game.stop();
}
for (let n = 4; n <= 16; n++) {
  const roles = rolesFor(n);
  const wolves = roles.filter((r) => r === 'wolf').length;
  assert.ok(roles.length === n && wolves >= 1 && wolves * 3 < n + 1, `${n} players, ${wolves} wolves`);
}
{
  const { game, players, room, say } = table('wolf', ['A', 'B', 'C', 'D', 'E'], null, 3);
  const at = (role) => players.indexOf(game.withRole(role)[0]);
  const [wolf, seer, thief, watcher, villager] = ['wolf', 'seer', 'thief', 'watcher', 'villager'].map(at);
  assert.ok(!JSON.stringify(room.host).includes('"role":'), 'the big screen tells no role');
  assert.ok(players.every((p, i) => i === wolf || p.view.role !== 'wolf' && !p.view.mates.length));
  game.advance();
  const pick = (i, j, stage) => say(i, 'party_pick', { stage, name: players[j].name });
  pick(wolf, seer, 'night'); pick(seer, wolf, 'night'); pick(thief, wolf, 'night'); pick(watcher, wolf, 'night'); pick(villager, wolf, 'night');
  assert.equal(game.stage, 'dawn');
  assert.deepEqual([seer, thief, watcher, wolf].map((i) => players[i].view.learned?.role), ['wolf', 'wolf', 'watcher', undefined]);
  game.advance(); game.advance();
  // The village chases the former wolf: the thief, now a wolf, wins alone.
  [seer, thief, watcher, villager].forEach((i) => pick(i, wolf, 'vote'));
  pick(wolf, seer, 'vote');
  assert.equal(game.stage, 'reveal');
  assert.equal(room.view.wolf.winners, 'wolf');
  assert.deepEqual([wolf, seer, thief].map((i) => players[i].score), [0, 0, 1000]);
  game.advance();
  assert.equal(game.stage, 'role');
  game.leave(players[0]); game.leave(players[1]);
  while (!room.ended) game.advance();
  assert.equal(game.round, 2, 'three players left: no other night');
}
{
  const { game, players, room, say } = table('lie', ['A', 'B', 'C'], null, 1);
  say(0, 'party_trio', { texts: ['un', 'Un', 'deux'] });
  assert.equal(game.entry(players[0]).items, null, 'three different things');
  players.forEach((p, i) => say(i, 'party_trio', { texts: [`vrai ${p.name}.`, `juste ${p.name}`, `faux ${p.name}`] }));
  for (let i = 0; i < 3; i++) {
    assert.equal(game.stage, 'vote');
    assert.ok(!JSON.stringify([room.view, ...players.map((p) => p.view)]).includes('"lie":true'));
    const author = players.indexOf(game.author);
    const [x, y] = [0, 1, 2].filter((j) => j !== author);
    const lie = game.items.findIndex((it) => it.lie);
    say(author, 'party_vote', { choice: lie });
    say(x, 'party_vote', { choice: lie });
    say(y, 'party_vote', { choice: (lie + 1) % 3 });
    assert.equal(game.stage, 'reveal');
    assert.deepEqual([author, x, y].map((j) => game.entry(players[j]).gain), [250, 500, 0]);
    game.advance();
  }
  assert.equal(room.ended, true);
}
{
  const { game, players, room, say } = table('bomb', ['A', 'B', 'C'], deckOf(bomb), 3);
  game.advance();
  assert.ok(room.view.hidden && room.view.remaining_ms === 1, 'nobody knows when');
  const before = game.holder;
  say(players.indexOf(before), 'party_pass', { turn: 0 });
  assert.equal(game.holder, before, 'too fast to have said anything');
  game.heldAt = 0;
  say(players.findIndex((p) => p !== before), 'party_pass', { turn: 0 });
  assert.equal(game.holder, before, 'only the holder');
  say(players.indexOf(before), 'party_pass', { turn: 0 });
  assert.notEqual(game.holder, before);
  game.holder.ws = null;
  game.moveOnWhenDone();
  assert.ok(game.holder.ws);
  const burnt = game.holder;
  game.advance();
  assert.equal(burnt.score, 0);
  assert.equal(players.filter((p) => p.score >= 300).length, 1);
  game.stop();
}
for (const q of crazy) {
  assert.ok(typeof q.truth === 'boolean' && q.fact && q.text.length <= 110, q.text);
  assert.match(q.source, /^https:\/\/(fr|en)\.wikipedia\.org\/wiki\/./);
}
assert.ok(crazy.filter((q) => q.truth).length > crazy.length / 3 && crazy.filter((q) => !q.truth).length > crazy.length / 3, 'saying always the same thing must not pay');
{
  const { game, players: [a, b, c], room, say } = table('race', ['A', 'B', 'C'], null, 1);
  assert.equal(new Set(room.view.race.lanes.map((l) => l.animal)).size, 3);
  say(0, 'party_run', { at: 5, jumps: 0 });
  assert.equal(game.entry(a).at, 0, 'not before the start');
  game.advance();
  say(0, 'party_run', { at: 14, jumps: 0 });
  assert.ok(game.entry(a).at <= 3, 'nobody runs that fast');
  game.ran = 60_000;
  say(0, 'party_run', { at: 80, jumps: 0 });
  assert.equal(game.entry(a).at, 14, 'stopped by the hurdle');
  say(0, 'party_run', { at: 14, jumps: 2 });
  assert.equal(game.entry(a).jumps, 1, 'one hurdle at a time');
  const run = (i) => { for (let j = game.entry([a, b, c][i]).jumps; j < 5; j++) { say(i, 'party_run', { at: 14 * (j + 1), jumps: j }); say(i, 'party_run', { at: 14 * (j + 1), jumps: j + 1 }); } say(i, 'party_run', { at: 80, jumps: 5 }); };
  run(0);
  assert.ok(a.view.place === 1 && game.remaining() <= 15_000, 'the others hurry up');
  say(1, 'party_run', { at: 14, jumps: 0 });
  run(2);
  assert.equal(game.stage, 'run');
  game.advance();
  assert.deepEqual([a.score, b.score, c.score], [1000, 50, 800]);
  game.advance();
  assert.ok(room.ended);
}
{
  const { game, players: [a, b, c, d], room, say } = table('steal', ['A', 'B', 'C', 'D'], null, 5);
  say(0, 'party_act', { act: 'steal', name: 'A' });
  assert.equal(game.entry(a).act, null, 'not from oneself');
  // A and B take, C robs A, D robs C who has nothing.
  say(0, 'party_act', { act: 'take' }); say(1, 'party_act', { act: 'take' }); say(2, 'party_act', { act: 'steal', name: 'A' });
  assert.ok(!room.view.loot.moves.length && !JSON.stringify(b.view).includes('"act":"steal"'), 'choices stay secret');
  say(3, 'party_act', { act: 'steal', name: 'C' });
  assert.deepEqual([a.score, b.score, c.score, d.score], [0, 400, 400, 0]);
  assert.deepEqual(a.view.robbers, ['C']);
  game.advance();
  // B guards: C and D are caught, but D has nothing to lose.
  say(0, 'party_act', { act: 'take' }); say(1, 'party_act', { act: 'guard' }); say(2, 'party_act', { act: 'steal', name: 'B' }); say(3, 'party_act', { act: 'steal', name: 'B' });
  assert.deepEqual([a.score, b.score, c.score, d.score], [800, 900, 200, 0]);
  game.stop();
}
{
  const { game, players: [a, b], room, say } = table('crazy', ['A', 'B'], { id: 'c', text: 'x', truth: false, fact: 'f' }, 6);
  assert.ok(room.view.crazy.truth === null && a.view.truth === null && a.view.fact === null);
  say(0, 'party_bet', { said: false, stake: 9999 });
  assert.equal(game.entry(a).said, null);
  say(0, 'party_bet', { said: false, stake: 500 }); say(1, 'party_bet', { said: true, stake: 500 });
  assert.deepEqual([a.score, b.score, b.view.gain], [500, 0, 0].map((n) => n || 0));
  game.advance();
  say(0, 'party_bet', { said: true, stake: 300 }); say(1, 'party_bet', { said: false, stake: 100 });
  assert.deepEqual([a.score, b.score, a.view.gain], [200, 100, -300]);
  game.stop();
}
for (let round = 1; round <= 10; round++) {
  for (const ask of ['count', 'colour', 'missing', 'tint']) {
    for (let i = 0; i < 40; i++) {
      const { items, truth, choices, text } = makeScene(round, ask);
      assert.ok(new Set(choices).size === 4 && choices.includes(truth), `${text} ${choices}`);
      const names = Object.values(KINDS);
      if (ask === 'missing') assert.deepEqual(choices.filter((c) => !items.some((x) => KINDS[x.kind][0] === c)), [truth]);
      if (ask === 'colour') { const kind = Object.keys(KINDS).find((k) => text.includes(names[Object.keys(KINDS).indexOf(k)][2])); const found = items.filter((x) => x.kind === kind); assert.ok(found.length === 1 && COLOURS[found[0].colour][0] === truth); }
      assert.ok(items.every((x) => x.x > 60 && x.x < 1540 && x.y > 60 && x.y < 780));
    }
  }
}
{
  const { game, players: [a, b], room, vote } = table('lynx', ['A', 'B'], null, 4);
  assert.ok(game.stage === 'look' && room.view.scene.items.length > 8 && !a.view.options.length);
  assert.ok(!JSON.stringify([a.got, room.host]).includes(game.scene.text), 'no question while looking');
  game.advance();
  assert.equal(room.view.scene, null, 'nothing left to look at');
  vote(0, game.question.truth); vote(1, game.options.find((o) => o.text !== game.question.truth).text);
  assert.ok(a.score > 950 && b.score === 0 && room.view.scene);
  game.stop();
}
{
  const { createCounter, GRAVITY } = require('../game-server/public/sport.js');
  const { EFFORTS } = require('../game-server/lib/party/sport.js');
  const noise = (i) => 0.25 * Math.sin(i * 12.9);
  const count = (id, force, seconds) => { const feel = createCounter(EFFORTS.find((e) => e.id === id)); let n = 0; for (let i = 0; i < seconds * 60; i++) if (feel(force(i / 60) + noise(i), (i / 60) * 1000)) n += 1; return n; };
  // Sines of a body going up and down: amplitude in m/s², then movements per second.
  const body = (strength, pace) => (t) => GRAVITY + strength * Math.sin(2 * Math.PI * pace * t);
  assert.equal(count('squat', body(4, 0.5), 20), 10);
  assert.equal(count('jump', (t) => Math.max(0, body(13, 2)(t)), 20), 40);
  assert.equal(count('knee', body(7, 3), 20), 60);
  for (const { id } of EFFORTS) assert.equal(count(id, () => GRAVITY, 20), 0, 'a still phone counts nothing');
}
{
  const { game, players: [a, b, c], room, say } = table('sport', ['A', 'B', 'C'], null, 8);
  say(0, 'party_sensor', { on: true });
  const seen = new Set();
  while (!room.ended) {
    assert.equal(game.stage, 'marks');
    const { id, kind } = game.sport;
    assert.equal(kind === 'hold', game.round % 2 === 0, 'one to move, one to breathe');
    seen.add(id);
    game.advance();
    game.endsAt = Date.now() + game.durationMs / 2;
    if (kind === 'hold') {
      say(2, 'party_fall');
      assert.equal(game.stage, 'move');
      game.endsAt = Date.now();
      game.advance();
      assert.equal(game.stage, 'check', 'nobody measured B');
      assert.deepEqual([a, b, c].map((p) => p.view.doubtful), [['B'], [], ['B']]);
      say(0, 'party_doubt', { names: ['B'] });
      say(2, 'party_doubt', { names: ['B'] });
      assert.equal(game.stage, 'reveal');
      assert.ok(a.view.gain >= 990 && Math.abs(b.view.gain - 500) <= 10 && Math.abs(c.view.gain - 500) <= 10);
    } else {
      // Fewer than the pace allows during the shortest green light.
      say(0, 'party_reps', { n: 5, caught: 0 });
      say(1, 'party_reps', { n: 9999, caught: 0 });
      say(1, 'party_reps', { n: 3, caught: 0 });
      assert.ok(room.host.at(-1).at < 160, 'nobody goes that fast');
      if (kind === 'light') { const lights = [game.light]; while (game.stage === 'move') { game.endsAt = Date.now(); game.advance(); if (game.stage === 'move') lights.push(game.light); } assert.ok(lights.length >= 6 && lights.every((l, i) => l === (i % 2 ? 'red' : 'green'))); }
      else { game.endsAt = Date.now(); game.advance(); }
      assert.equal(game.stage, 'reveal');
      assert.ok(b.view.gain === 1000 && a.view.gain > 300 && a.view.gain < 1000 && c.view.gain === 0);
    }
    game.advance();
  }
  assert.equal(seen.size, 7, 'every challenge comes');
}
for (const q of tale) {
  assert.equal(new Set([q.truth, ...q.lies].map(sameKey)).size, 4, `same choice twice: ${q.text}`);
  assert.ok([1, 2, 3].includes(q.level) && q.film && q.fact && q.idea && !/[.!?]$/.test(q.idea), q.text);
  assert.match(q.source, /^https:\/\/(fr|en)\.wikipedia\.org\/wiki\/./);
}
{
  const decks = createDecks(mkdtempSync(join(tmpdir(), 'quizeo-party-')));
  const { game, players: [a, b], room, vote } = table('tale', ['A', 'B'], decks, 15);
  const met = [];
  for (let i = 0; i < 15; i++) {
    met.push(game.question.id);
    assert.equal(game.question.level, (i % 3) + 1);
    assert.ok(!JSON.stringify([a.view, room.view]).includes(game.question.idea), 'the answer stays hidden');
    vote(0, game.question.truth); vote(1, game.question.lies[0]);
    assert.ok(a.view.tale.idea && a.view.gain > 0 && b.view.gain === 0);
    game.advance();
  }
  assert.equal(new Set(met).size, 15);
  assert.ok(room.ended && b.score === 0 && a.score >= 5 * 1600 && a.score <= 5 * 1900);
}
{
  const { game, players, room, say } = table('spark', ['A', 'B', 'C'], null, 1);
  game.advance();
  for (let i = 0; i < 40; i++) {
    const [at, wrong] = [players.indexOf(game.holder), players.findIndex((p) => p !== game.holder)];
    say(wrong, 'party_pass', { turn: game.turn });
    assert.equal(players.indexOf(game.holder), at, 'only the holder');
    say(at, 'party_pass', { turn: game.turn - 1 });
    assert.equal(players.indexOf(game.holder), at, 'one touch, one jump');
    say(at, 'party_pass', { turn: game.turn });
    assert.notEqual(players.indexOf(game.holder), at);
  }
  assert.ok(game.durationMs < 700, 'faster and faster');
  const out = [];
  while (game.stage !== 'reveal') { if (game.stage === 'ride') { out.push(game.holder.name); game.endsAt = 0; } game.advance(); }
  assert.ok(out.length >= 4 && out.length <= 5, 'two lives each');
  assert.deepEqual(players.map((p) => p.score).sort((x, y) => x - y), [250, 450, 1000]);
  game.advance();
  assert.ok(room.ended);
}
{
  const { game, players } = table('spark', ['A', 'B', 'C'], null, 3);
  game.advance();
  game.advance();
  assert.ok(game.stage === 'reveal' && players.every((p) => p.score === 1000), 'the host stops the round: nobody loses');
  game.stop();
}
{
  const { game, players } = table('spark', ['A', 'B', 'C'], null, 1);
  game.advance();
  const gone = game.holder;
  gone.ws = null;
  game.moveOnWhenDone();
  assert.ok(game.holder !== gone && game.entry(gone).lives === 2, 'a lost phone costs no life');
  game.leave(game.holder);
  assert.equal(game.stage, 'reveal');
  game.stop();
}
{
  const { game, players, room, say } = table('monster', ['A', 'B'], null, 1);
  const seen = [];
  for (const part of ['head', 'body', 'legs']) {
    assert.ok(players.every((p) => p.view.part === part && !p.view.strokes.length));
    say(0, 'party_done');
    assert.ok(!game.hasPlayed(players[0]), 'an empty sheet is not a drawing');
    players.forEach((p, i) => { if (part === 'legs' && i) return; say(i, 'party_ink', { op: 'start', color: i, size: 0, points: [1, 1] }); say(i, 'party_done'); });
    if (part === 'legs') game.advance();
    assert.ok(part === 'legs' || !JSON.stringify(room.host).includes('strokes'), 'a surprise until the end');
  }
  for (let told = 1; told <= 2; told++) {
    const { monster } = room.view;
    seen.push(monster.name);
    assert.ok(monster.parts.length === 3 && monster.parts.every((p) => p.strokes.length), 'always complete');
    assert.ok(monster.parts[0].name !== monster.parts[1].name);
    game.advance();
  }
  assert.ok(room.ended && seen[0] !== seen[1]);
}
for (const [part, models] of Object.entries(MONSTER_PARTS)) for (const m of models) assert.ok(new Sheet().apply({ op: 'stamp', strokes: m.strokes(0) }) && m.strokes(0).every((s) => s.points.every((v, i) => !(i % 2) || v <= 600)), `${part} ${m.name}`);
{
  const { game, players, room, say } = table('chief', ['A', 'B', 'C', 'D'], null, 4);
  const detectives = new Set();
  for (let round = 1; round <= 4; round++) {
    const [d, l] = [players.indexOf(game.detective), players.indexOf(game.leader)];
    detectives.add(d);
    assert.ok(d !== l && players[d].view.leader === null && room.view.chief.leader === null && players[l].view.moves.length > 5);
    assert.ok(players.every((p, i) => i === d || i === l || p.view.leader === game.leader.name));
    players.forEach((_, i) => say(i, 'party_ok', { stage: 'secret' }));
    assert.equal(game.stage, 'follow');
    const other = players.findIndex((_, i) => i !== d && i !== l);
    say(other, 'party_pick', { name: game.leader.name });
    assert.equal(game.stage, 'follow', 'only the detective');
    say(d, 'party_pick', { name: players[round % 2 ? l : other].name });
    assert.equal(game.stage, 'reveal');
    assert.deepEqual([d, l, other].map((i) => game.entry(players[i]).gain), round % 2 ? [1000, 0, 0] : [0, 1000, 300]);
    game.advance();
  }
  assert.ok(detectives.size === 4 && room.ended);
}
{
  const { game, room } = table('chief', ['A', 'B', 'C', 'D', 'E', 'F'], null, 2);
  game.advance();
  game.leave(game.leader);
  assert.ok(game.stage === 'reveal' && !room.view.chief.complete && [...game.entries.values()].every((e) => !e.gain));
  game.stop();
}
{
  // Two players: one score for both where they always win together.
  const who2 = table('who', ['A', 'B'], { id: 'y', text: '?' });
  who2.vote(0, 'B'); who2.vote(1, 'B');
  assert.deepEqual([who2.room.view.duo, who2.room.view.together], [true, { score: 1000, best: 1000 }]);
  who2.game.stop();
  const dial2 = table('dial', ['A', 'B'], deckOf(dial), 4);
  const giver = dial2.players.indexOf(dial2.game.giver);
  dial2.say(giver, 'party_phrase', { text: 'tiède' });
  dial2.say(1 - giver, 'party_dial', { value: dial2.game.target });
  assert.deepEqual(dial2.players.map((p) => p.score), [1000, 1000]);
  dial2.game.stop();
  let n = 0;
  const chain2 = table('chain', ['A', 'B'], () => ({ id: `i${n++}`, text: `Idée ${n}` }));
  assert.equal(chain2.game.stage, 'draw');
  assert.notEqual(chain2.players[0].view.question, chain2.players[1].view.question);
  [0, 1].forEach((i) => { chain2.say(i, 'party_ink', { op: 'start', color: i, size: 0, points: [1, 1] }); chain2.say(i, 'party_done'); });
  assert.ok(chain2.players.every((p, i) => p.view.task === 'describe' && p.view.seen[0].color === 1 - i), 'the drawing of the other one');
  [0, 1].forEach((i) => chain2.say(i, 'party_phrase', { text: 'vu' }));
  assert.deepEqual(chain2.room.view.pages.map((p) => Boolean(p.strokes)), [false, true, false]);
  chain2.game.stop();
  const taboo2 = table('taboo', ['A', 'B'], deckOf(taboo), 2);
  assert.deepEqual([taboo2.room.options.teams, taboo2.game.total], [0, 4]);
  const speaker = taboo2.players.indexOf(taboo2.game.speaker);
  taboo2.say(speaker, 'party_go');
  assert.ok(!taboo2.players[1 - speaker].view.card, 'whoever guesses does not see the card');
  taboo2.say(speaker, 'party_found', { card: taboo2.game.cardNo });
  taboo2.game.advance();
  assert.deepEqual([taboo2.room.view.together, taboo2.players.map((p) => p.score)], [{ score: 200, best: 1600 }, [200, 200]]);
  taboo2.game.advance();
  assert.notEqual(taboo2.players.indexOf(taboo2.game.speaker), speaker);
  taboo2.game.stop();
}
{
  // Whatever people touch, and whoever comes and goes, a game goes on to its end.
  const any = (l) => l[Math.floor(Math.random() * l.length)];
  const decks = createDecks(mkdtempSync(join(tmpdir(), 'quizeo-party-')));
  const types = ['party_ok', 'party_vote', 'party_pick', 'party_phrase', 'party_dial', 'party_go', 'party_found', 'party_skip', 'party_buzz', 'party_idea', 'party_list', 'party_refuse', 'party_trio', 'party_pass', 'party_guess', 'party_bluff', 'party_number', 'party_answer', 'party_word', 'party_ink', 'party_done', 'party_poke', 'party_run', 'party_act', 'party_bet', 'party_reps', 'party_fall', 'party_doubt', 'party_sensor'];
  for (const [kind, { min, max, rounds }] of Object.entries(GAMES)) {
    for (let n = 0; n < 40; n++) {
      const names = 'ABCDEFGHIJKLMNOP'.slice(0, Math.min(max, min + (n % 6)));
      const { game, players, room, say } = table(kind, [...names], decks, rounds[0]);
      for (let step = 0; step < 4000 && !room.ended; step++) {
        const i = Math.floor(Math.random() * players.length);
        const luck = Math.random();
        if (luck < 0.01 && players.length > 1) { players[i].ws = null; room.players.delete(players[i].name); players.splice(i, 1); const gone = [...game.members].find((p) => !players.includes(p)); if (gone) game.leave(gone); }
        else if (luck < 0.03) { players[i].ws = null; game.moveOnWhenDone(); }
        else if (luck < 0.06) { players[i].ws = true; game.showPlayer(players[i]); }
        else if (luck < 0.07 && players.length < 18) { const p = { name: `N${step}`, ws: true, score: 0, got: [] }; players.push(p); room.players.set(p.name, p); game.join(p); game.showPlayer(p); }
        else if (luck < 0.16) game.advance();
        else if (luck < 0.17) { game.pause(!game.paused); game.pause(false); }
        else say(i, any(types), { choice: any([0, 1, 2, 9, null]), names: any([['A'], null, []]), n: any([3, 900, -1]), caught: any([0, 2]), on: any([true, false]), name: any(players).name, text: any(['x', 'Un chat', '12', '', null]), value: any([0, 50, 100, 101]), card: game.cardNo, at: game.at, round: game.round, turn: game.turn, stage: game.stage, jumps: any([0, 1, 5]), act: any(['take', 'guard', 'steal']), said: any([true, false]), stake: any([100, 7]), texts: any([['a', 'b', 'c'], ['a', 'b', 'c', 'd', 'e'], null]), done: true, op: 'start', color: 0, size: 0, points: [1, 1] });
        for (const p of players) assert.ok(Number.isFinite(p.score), `${kind}: score`);
        assert.ok(room.ended || game.round <= Math.max(1, game.total), `${kind}: ${game.round} / ${game.total}`);
      }
      assert.ok(room.ended, `${kind} never ends`);
    }
  }
}
console.log(`${[bluff, who, number, photo, together, chain, band, words, spy, dial, taboo, mime, list, bomb, crazy, tale].map((l) => l.length).join(' + ')} questions checked`);
