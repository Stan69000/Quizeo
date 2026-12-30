/** Without a big screen: what it would have shown to everybody, at the bottom of each phone. Loaded after play.js and before party.js, whose helpers it uses once running. */

const SHOWN_NAMES = 6;
const SHOWN_SCORES = 8;
const shared = { players: [], teams: [], lock: null };

const crowd = (names) => (names.length > SHOWN_NAMES ? names.length + ' joueurs' : names.join(', '));
const signed = (n) => (n < 0 ? '−' : '+') + Math.abs(n).toLocaleString('fr');

/** Rows of a name, a detail and a figure. */
function boardRows(rows) {
  const list = el('ul', 'board-rows');
  list.append(...rows.map(({ name, more, value, good, colour }) => {
    const row = el('li', good ? 'is-good' : '');
    const text = el('span', '');
    text.append(el('strong', '', name));
    if (more) text.append(el('small', '', more));
    if (colour) row.style.borderLeft = '10px solid ' + colour;
    row.append(text);
    if (value !== undefined && value !== '') row.append(el('b', '', String(value)));
    return row;
  }));
  return list;
}

function boardChips(items, current) {
  const list = el('ul', 'board-chips');
  list.append(...items.map((text) => el('li', text === current ? 'is-on' : '', text)));
  return list;
}

const boardTitle = (text) => el('h2', 'board-title', text);

function squadRows({ squads = [] }, gains) {
  if (squads.length < 2) return [];
  return [boardTitle('Les équipes'), boardRows(squads.map(({ team, names, gain }) => ({ name: TEAMS[team].name, more: names.join(', '), value: gains ? signed(gain ?? 0) : '', colour: TEAMS[team].color })))];
}

const HOW_CARD = { skipped: 'passé', buzzed: 'buzzé' };
const cardLog = ({ log }) => (log.length ? [boardChips(log.slice(-14).map((l) => l.text + (l.how === 'found' ? '' : ' (' + HOW_CARD[l.how] + (l.by ? ' par ' + l.by : '') + ')')))] : []);

/** What everybody may know of the roles. */
const castChips = ({ cast }) => [boardTitle('Dans ce village'), boardChips(Object.keys(ROLES).filter((r) => cast[r]).map((r) => ROLES[r].name + (cast[r] > 1 ? ' × ' + cast[r] : '')))];

/** While people play. */
const BOARD_NOW = {
  spy: ({ stage, spy }) => (['clue', 'debate'].includes(stage) ? [boardTitle(stage === 'clue' && spy.laps > 1 ? 'Tour ' + spy.lap + ' sur ' + spy.laps : 'Autour de la table'), boardChips(spy.order, spy.speaker)] : []),
  taboo: (board) => (board.stage === 'talk' ? cardLog(board.cards) : squadRows(board)),
  mime: (board) => (board.stage === 'talk' ? cardLog(board.cards) : squadRows(board)),
  wolf: ({ stage, wolf }) => (['role', 'debate'].includes(stage) ? castChips(wolf) : []),
};

const DEEDS = {
  take: ({ gain }) => (gain ? 'a pris sa part' : 's’est fait voler sa part'),
  guard: () => 'montait la garde',
  steal: ({ caught, gain, target }) => (caught ? 's’est fait attraper par ' + target : 'a volé ' + target + (gain ? '' : ', qui n’avait rien')),
};

/** Once the answer is known. */
const BOARD_REVEAL = {
  bluff: ({ options }) => [boardRows([...options].reverse().map(({ text, truth, authors, voters }) => ({
    name: text, good: truth,
    more: truth ? (voters.length ? 'La vraie, trouvée par ' + crowd(voters) : 'La vraie, et personne ne l’a trouvée') : (authors.length ? 'Inventé par ' + crowd(authors) : 'Un piège de Quizeo') + (voters.length ? ' · a piégé ' + crowd(voters) : ''),
  })))],
  who: ({ options }) => [boardRows(options.slice(0, SHOWN_SCORES).map((o) => ({ name: o.text, value: o.votes + ' voix', good: o.chosen })))],
  number: ({ guesses, year }) => [boardRows(guesses.slice(0, SHOWN_SCORES).map((g) => ({ name: g.name, more: 'a dit ' + (year ? g.guess : g.guess.toLocaleString('fr')), value: g.gain ? signed(g.gain) : '', good: g.gain > 0 })))],
  together: ({ options }) => [boardRows(options.slice(0, SHOWN_SCORES).map((o) => ({ name: o.text, more: crowd(o.voters), good: o.chosen })))],
  crazy: ({ crazy }) => [boardRows(crazy.bets.slice(0, SHOWN_SCORES).map((b) => ({ name: b.name, more: 'a dit ' + (b.said ? 'vrai' : 'faux'), value: signed(b.gain), good: b.said === crazy.truth })))],
  steal: ({ loot }) => [boardRows([...loot.moves].reverse().map((m) => ({ name: m.name, more: DEEDS[m.act](m), value: signed(m.gain), good: m.gain > 0 })))],
  tale: ({ options, fact }) => [boardRows(options.map((o) => ({ name: o.text, more: o.voters?.length ? crowd(o.voters) : '', good: o.truth }))), ...(fact ? [el('p', 'board-fact', fact)] : [])],
  spy: ({ spy }) => [...(spy.guess ? [el('p', 'board-fact', spy.caught + ' a proposé « ' + spy.guess + ' »')] : []), boardRows(spy.votes.map((v) => ({ name: v.name, more: 'Voix de ' + crowd(v.voters), value: v.voters.length, good: spy.spies.includes(v.name) })))],
  dial: ({ dial }) => [boardTitle('« ' + (dial.clue || 'Sans indice') + ' »'), dialScale(dial), boardRows(dial.guesses.map((g) => ({ name: g.name, value: signed(g.gain), good: g.gain === 1000 })))],
  taboo: (board) => [...cardLog(board.cards), ...squadRows(board, true)],
  mime: (board) => [...(board.cards.upcoming ? [el('p', 'board-fact', 'Ensuite, les mêmes cartes : ' + board.cards.upcoming.text.toLocaleLowerCase('fr') + ' !')] : []), ...squadRows(board, true)],
  list: ({ list }) => [boardRows(list.rows.map((r) => ({ name: r.name, value: signed(r.gain) })))],
  wolf: ({ wolf }) => [el('p', 'board-fact', wolf.out.length ? 'Le village a chassé ' + listNames(wolf.out) : 'Le village n’a chassé personne'), boardRows(wolf.people.map((p) => ({
    name: p.name, more: ROLES[p.now].name + (p.now === p.role ? '' : ' (au départ : ' + ROLES[p.role].name.toLocaleLowerCase('fr') + ')'), value: p.votes ? p.votes + ' voix' : '', good: p.now === 'wolf',
  })))],
  lie: ({ lie }) => [boardRows(lie.items.map((o) => ({ name: o.text, more: (o.lie ? 'Le mensonge' : 'Vrai !') + (o.voters.length ? (o.lie ? ' · trouvé par ' : ' · a piégé ') + crowd(o.voters) : ''), good: o.lie })))],
};

/** Everybody's place on the scale, and the target. */
function dialScale({ left, right, target, guesses }) {
  const box = el('div', 'dial');
  const ends = el('div', 'dial-ends');
  ends.append(el('span', '', left), el('span', '', right));
  const bar = el('div', 'dial-bar');
  bar.append(...dialZones(target), ...guesses.map((g, i) => {
    const mark = el('b', 'dial-mark', [...g.name][0].toUpperCase());
    mark.style.left = g.value + '%';
    mark.style.top = 6 + (i % 3) * 28 + '%';
    return mark;
  }));
  box.append(ends, bar);
  return box;
}

/** Stages where only one person acts, already named above. */
const BUSY = ['clue', 'guess', 'pass', 'talk', 'card', 'hot', 'follow'];

function progress({ game, stage, waiting, done }) {
  if (stage === 'reveal' || (BUSY.includes(stage) && !(game === 'dial' && stage === 'guess')) || !waiting.length) return [];
  const count = done.length + ' sur ' + (done.length + waiting.length) + (stage === 'intro' ? (done.length > 1 ? ' prêts' : ' prêt') : '');
  return [el('p', 'board-wait', count + (waiting.length <= SHOWN_NAMES ? ' · on attend ' + listNames(waiting) : ''))];
}

function scores({ together, squads = [], short }) {
  if (short) return [el('p', 'party-note', 'Il manque du monde : on attend le retour des téléphones')];
  if (together) return [el('p', 'board-fact', 'Ensemble : ' + points(together.score))];
  if (squads.length > 1) return [boardTitle('Classement'), boardRows(shared.teams.filter((t) => t.size).map((t) => ({ name: TEAMS[t.id].name, value: points(t.score), colour: TEAMS[t.id].color })))];
  return [boardTitle('Classement'), boardRows(shared.players.slice(0, SHOWN_SCORES).map((p, i) => ({ name: (i + 1) + '. ' + p.name, value: points(p.score), good: p.name === state.name })))];
}

function boardParts(board) {
  const more = board.stage === 'reveal' ? BOARD_REVEAL[board.game] : board.stage === 'intro' ? null : BOARD_NOW[board.game];
  return [...progress(board), ...(more ? more(board) : []), ...(board.stage === 'reveal' ? scores(board) : [])];
}

/** Changes the shared part only: whoever is typing or aiming is left alone. */
function showBoard(board) {
  shared.board = board;
  document.getElementById('party-board')?.replaceChildren(...boardParts(board));
}

/** Scores arrive just after the reveal. */
function boardScores({ players, teams, phones }) {
  Object.assign(shared, { players, teams });
  if (phones && shared.board?.stage === 'reveal') showBoard(shared.board);
}

function boardBox(board) {
  shared.board = board;
  const box = el('section', 'party-board');
  box.id = 'party-board';
  box.append(...boardParts(board));
  return box;
}

/** Nobody touches a phone during a debate, and there is nothing else to look at. */
async function stayAwake() {
  if (shared.lock || document.hidden) return;
  try {
    shared.lock = await navigator.wakeLock?.request('screen');
    shared.lock?.addEventListener('release', () => { shared.lock = null; });
  } catch { /* the phone keeps its own habits */ }
}
function letSleep() {
  shared.lock?.release().catch(() => {});
  shared.lock = null;
}
document.addEventListener('visibilitychange', () => { if (shared.board && document.getElementById('screen-party').classList.contains('active')) stayAwake(); });

/** The potato bursts on every phone at once. */
function boom() {
  if (band.ctx?.state !== 'running') return;
  quizeoBand.play(band.ctx, band.out, 'drum', [36], { volume: 1 });
  quizeoBand.play(band.ctx, band.out, 'clap', [60], { volume: 0.8 });
}

function floatReaction({ emoji, name }) {
  const bubble = el('div', 'board-reaction', REACTIONS[emoji]);
  bubble.append(el('small', '', name));
  bubble.style.left = 8 + Math.random() * 74 + '%';
  document.body.append(bubble);
  setTimeout(() => bubble.remove(), 2600);
}
