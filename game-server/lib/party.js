/**
 * Party games of a room, next to the blind test: no music, the server asks the
 * questions, keeps the time and scores. All start with their rules, until everybody is ready.
 *
 *   bluff   [write → vote → reveal]*   invent a false answer, find the true one
 *   who     [vote → reveal]*           secret vote for one of the players
 *   number  [write → reveal]*          the closest number wins
 *   photo   [vote → reveal]*           recognise a picture seen from too close
 *   together [write → reveal]*         everybody tries to answer the same thing
 *   draw    [pick → draw → reveal]*    one draws, the others guess
 *
 * Every screen gets its whole state in one `party` message, so that a phone
 * that comes back only needs the latest one. No answer leaves the server before
 * the reveal, except the address of a picture and the strokes of a drawing,
 * which only the big screen gets.
 */

const { Bluff } = require('./party/bluff');
const { Who } = require('./party/who');
const { RightNumber } = require('./party/number');
const { Photo } = require('./party/photo');
const { Draw } = require('./party/draw');
const { Together } = require('./party/together');

/** `rounds`: number of questions, or turns of each player in `draw`. */
const GAMES = {
  bluff: { name: 'Le Bluff', min: 2, max: 12, rounds: [4, 6, 8], Game: Bluff },
  who: { name: 'Qui de nous ?', min: 3, max: 30, rounds: [6, 10, 15], Game: Who },
  draw: { name: 'Dessine et devine', min: 3, max: 12, rounds: [1, 2, 3], Game: Draw },
  number: { name: 'Le bon chiffre', min: 2, max: 30, rounds: [5, 8, 12], Game: RightNumber },
  photo: { name: 'Photo mystère', min: 2, max: 30, rounds: [6, 10, 15], Game: Photo },
  /** One score for all: no podium, no winner. */
  together: { name: 'Tous ensemble', min: 2, max: 30, rounds: [5, 8, 12], Game: Together },
};

const createParty = (room, kind, rounds, draw) => new GAMES[kind].Game(room, kind, GAMES[kind], rounds, draw);

module.exports = { GAMES, createParty };
