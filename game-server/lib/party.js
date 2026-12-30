/**
 * Party games of a room, next to the blind test: no music, the server asks the
 * questions, keeps the time and scores. All start with their rules, until everybody is ready.
 *
 *   bluff   [write → vote → reveal]*   invent a false answer, find the true one
 *   who     [vote → reveal]*           secret vote for one of the players
 *   number  [write → reveal]*          the closest number wins
 *   photo   [vote → reveal]*           recognise a picture seen from too close
 *   together [write → reveal]*         everybody tries to answer the same thing
 *   chain   [write, draw, …, reveal]* sentences and drawings that follow one another, then their story
 *   world   [draw → reveal]*           creatures drawn on the phones live on the big screen
 *   band    [tune → play → reveal]*    each phone plays one instrument of the same tune
 *   sync    [tune → play → reveal]*    teams tap at the same moment, harder at each level
 *   spy     [secret → clue… → debate → vote (→ guess) → reveal]*  one player has another word, without knowing it
 *   dial    [clue → guess → reveal]*   a secret place between two opposites
 *   taboo   [pass → talk → reveal]*    teams, words that must not be said
 *   mime    [write → (pass → talk)… → reveal]*  teams, the same cards told, then in one word, then mimed
 *   list    [fill → check… → reveal]*  one letter, five categories
 *   wolf    [role → night → dawn → debate → vote → reveal]*  one night, one vote, nobody is out
 *   lie     [(write →) vote → reveal]*  two true things, one false
 *   bomb    [card → hot → reveal]*     pass the potato before it bursts
 *   race    [marks → run → reveal]*    tap to run, jump the hurdles
 *   steal   [choose → reveal]*         take, guard or steal, all at the same time
 *   crazy   [bet → reveal]*            true or false, and how sure
 *   sport   [marks → move (→ check) → reveal]* moving for real; the others judge what no sensor felt
 *   tale    [vote → reveal]*           four answers, with something to discover after each
 *   lynx    [look → vote → reveal]*    a picture, then a question once it is gone
 *   spark   [marks → ride… → reveal]*  touch the spark before it burns you
 *   monster [draw, draw, draw → reveal]*  a head, a body and legs by three people
 *   chief   [secret → follow → reveal]*  everybody copies someone, one looks for whom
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
const { Chain } = require('./party/chain');
const { World } = require('./party/world');
const { Band } = require('./party/band');
const { Sync } = require('./party/sync');
const { Spy } = require('./party/spy');
const { Dial } = require('./party/dial');
const { Taboo } = require('./party/taboo');
const { Mime } = require('./party/mime');
const { List } = require('./party/list');
const { Wolf } = require('./party/wolf');
const { Lie } = require('./party/lie');
const { Bomb } = require('./party/bomb');
const { Race } = require('./party/race');
const { Steal } = require('./party/steal');
const { Crazy } = require('./party/crazy');
const { Lynx } = require('./party/lynx');
const { Sport } = require('./party/sport');
const { Tale } = require('./party/tale');
const { Spark } = require('./party/spark');
const { Monster } = require('./party/monster');
const { Chief } = require('./party/chief');

/** `rounds`: number of questions, turns of each player in `draw`, games in `chain`, sceneries in `world`, tunes in `band`, levels in `sync`,
 * turns of each team in `taboo`, cards in `mime`, turns of each player in `lie`.
 * `phones`: can be played without a big screen, each phone showing what it would have shown. Same list in src/components/party/games.tsx.
 * `min` comes from the game itself: a secret among two is no secret. `duo`: up to how many players its rules change. */
const GAMES = {
  bluff: { name: 'Le Bluff', phones: true, min: 2, max: 12, rounds: [4, 6, 8], Game: Bluff },
  who: { name: 'Qui de nous ?', phones: true, min: 2, max: 30, duo: 2, rounds: [6, 10, 15], Game: Who },
  draw: { name: 'Dessine et devine', min: 2, max: 12, rounds: [1, 2, 3], Game: Draw },
  number: { name: 'Le bon chiffre', phones: true, min: 2, max: 30, rounds: [5, 8, 12], Game: RightNumber },
  photo: { name: 'Photo mystère', min: 2, max: 30, rounds: [6, 10, 15], Game: Photo },
  /** One score for all: no podium, no winner. */
  together: { name: 'Tous ensemble', phones: true, min: 2, max: 30, rounds: [5, 8, 12], Game: Together },
  /** No score at all. */
  chain: { name: 'Le téléphone dessiné', min: 2, max: 12, duo: 2, rounds: [1, 2, 3], Game: Chain },
  world: { name: 'Le grand écran vivant', min: 2, max: 20, rounds: [1, 2, 3], Game: World },
  /** One score for all too. */
  band: { name: 'L’orchestre', min: 2, max: 12, rounds: [1, 3, 5], Game: Band },
  /** One score for all below four players, teams above. */
  sync: { name: 'Synchro', min: 2, max: 16, rounds: [3, 5, 8], Game: Sync },
  spy: { name: 'L’imposteur', phones: true, min: 3, max: 12, rounds: [2, 3, 5], Game: Spy },
  dial: { name: 'Le curseur', phones: true, min: 2, max: 16, duo: 2, rounds: [4, 6, 8], Game: Dial },
  taboo: { name: 'Sans le dire', phones: true, min: 2, max: 16, duo: 3, rounds: [2, 3, 4], Game: Taboo },
  mime: { name: 'Dis, mot, mime', phones: true, min: 2, max: 16, duo: 3, rounds: [12, 18, 24], Game: Mime },
  list: { name: 'Le petit bac', phones: true, min: 2, max: 12, rounds: [2, 3, 5], Game: List },
  wolf: { name: 'La nuit des loups', phones: true, min: 4, max: 16, rounds: [1, 2, 3], Game: Wolf },
  lie: { name: 'Deux vrais, un faux', phones: true, min: 2, max: 12, rounds: [1, 2, 3], Game: Lie },
  bomb: { name: 'La patate chaude', phones: true, min: 2, max: 16, rounds: [3, 5, 8], Game: Bomb },
  race: { name: 'La course folle', min: 2, max: 16, rounds: [1, 3, 5], Game: Race },
  steal: { name: 'Le voleur de trésor', phones: true, min: 2, max: 12, rounds: [5, 8, 12], Game: Steal },
  crazy: { name: 'Vrai ou fou ?', phones: true, min: 2, max: 30, rounds: [6, 10, 15], Game: Crazy },
  lynx: { name: 'L’œil de lynx', min: 2, max: 30, rounds: [4, 6, 10], Game: Lynx },
  spark: { name: 'Le grand huit', min: 2, max: 16, rounds: [1, 3, 5], Game: Spark },
  /** No score at all. */
  monster: { name: 'Le monstre à plusieurs', min: 2, max: 12, rounds: [1, 2, 3], Game: Monster },
  tale: { name: 'Spécial Disney', phones: true, min: 2, max: 30, rounds: [6, 9, 15], Game: Tale },
  sport: { name: 'Défis sportifs', min: 2, max: 12, rounds: [4, 6, 8], Game: Sport },
  chief: { name: 'Le chef d’orchestre secret', phones: true, min: 4, max: 16, rounds: [2, 4, 6], Game: Chief },
};

const createParty = (room, kind, rounds, draw, settings) => new GAMES[kind].Game(room, kind, GAMES[kind], rounds, draw, settings);

module.exports = { GAMES, createParty };
