/** The party games on the phone, and this player's evening. Loaded before player.js, whose `state` and helpers it uses once running. */

const partyBox = document.getElementById('party');
const PARTY_RULES = {
  bluff: ['Une question insolite s’affiche.', 'Invente une fausse réponse crédible.', 'Trouve la vraie, et marque aussi si on croit la tienne.'],
  draw: ['Chacun son tour, choisis un mot et dessine-le ici.', 'Les autres tapent ce qu’ils voient sur le grand écran.', 'Plus on trouve vite, plus on marque.'],
  number: ['Une question dont la réponse est un nombre s’affiche.', 'Tape ton estimation en secret.', 'Les plus proches marquent.'],
  together: ['Une question toute simple s’affiche.', 'Écris la réponse que les autres vont écrire aussi, sans parler.', 'Plus vous êtes d’accord, plus l’équipe marque. Personne ne perd.'],
  chain: ['Écris une phrase drôle.', 'Quelqu’un la dessine, un autre décrit le dessin, et ainsi de suite.', 'À la fin, le grand écran raconte ce que les phrases sont devenues.'],
  world: ['Dessine une créature ici.', 'Envoie-la : elle prend vie sur le grand écran.', 'Fais-la bouger, puis dessine la suivante.'],
  band: ['Ton téléphone devient un instrument : monte le son.', 'Touche l’écran quand la boule entre dans le cercle.', 'Joue juste : ton instrument s’entend aussi sur le grand écran.'],
  sync: ['Touche l’écran à chaque battement.', 'Tape exactement en même temps que ton équipe.', 'Chaque niveau est plus dur. Parfois, le signal disparaît : continue !'],
  photo: ['Une photo s’affiche de beaucoup trop près sur le grand écran.', 'Elle recule peu à peu : choisis ta réponse ici.', 'Une seule chance, et plus tu es rapide, plus tu marques.'],
  spy: ['Vous recevez tous le même mot secret, sauf un joueur qui a un mot proche. Il ne le sait pas !', 'Chacun son tour, donne un indice à voix haute sans dire ton mot.', 'Votez contre l’imposteur. S’il est pris, il peut encore deviner votre mot.'],
  dial: ['Un joueur voit une cible cachée entre deux extrêmes, comme froid et chaud.', 'Il donne un indice.', 'Place ton curseur : plus c’est près, plus vous marquez.'],
  taboo: ['Fais deviner un maximum de mots à ton équipe en une minute.', 'Ne dis jamais les quatre mots interdits.', 'Quand l’autre équipe parle, surveille-la et buzze !'],
  mime: ['Écris deux cartes à faire deviner.', 'On les devine en équipe : en parlant, puis en un seul mot, puis en mimant.', 'Ce sont toujours les mêmes cartes : retiens-les !'],
  list: ['Une lettre tombe : trouve une réponse par catégorie.', 'Le premier qui finit ne laisse que 15 secondes aux autres.', 'Une idée que tu es seul à avoir vaut double.'],
  wolf: ['Tu reçois un rôle secret : loup, voyante, voleur…', 'La nuit, touche un prénom. Des rôles peuvent changer de main !', 'Au matin, discutez, puis votez. Le village gagne si un loup est désigné.'],
  lie: ['Écris deux choses vraies sur toi, et une fausse.', 'Cherche la fausse chez les autres.', 'Tu marques en la trouvant, et chaque fois que la tienne passe.'],
  bomb: ['Un thème s’affiche.', 'Quand tu as la patate, dis une idée à voix haute, puis passe-la.', 'Elle explose sans prévenir : ne la garde pas !'],
  race: ['Un drôle de coureur t’attend sur le grand écran.', 'Tapote « Courir » le plus vite possible.', 'Devant une barrière, touche « Saute ! », sinon tu trébuches.'],
  steal: ['Un coffre s’ouvre. Tout le monde choisit en secret.', 'Prends ta part, monte la garde, ou vole quelqu’un.', 'Attention : un voleur surpris perd 200 points !'],
  crazy: ['Une affirmation bizarre s’affiche.', 'Choisis ta mise, puis dis si c’est vrai ou faux.', 'Tu gagnes ta mise, ou tu la perds.'],
  sport: ['Tout le monde bouge en même temps : squats, équilibre, 1, 2, 3, soleil…', 'Dans la main, ton téléphone sent tes mouvements. Posé, touche-le à chaque geste.', 'Fais de la place autour de toi, et arrête-toi quand tu veux.'],
  tale: ['Une question sur un film s’affiche, avec quatre réponses.', 'Une facile, une moyenne, une pour les vrais fans, et on recommence.', 'Après chaque réponse, une idée à découvrir.'],
  lynx: ['Un dessin plein de détails s’affiche dix secondes sur le grand écran.', 'Il disparaît, et une question arrive.', 'Réponds de mémoire : le plus rapide marque plus.'],
  spark: ['Une étincelle saute de téléphone en téléphone.', 'Touche ton écran dès qu’elle arrive chez toi, jamais avant.', 'Elle va de plus en plus vite. Le dernier à bord gagne !'],
  monster: ['Dessine une tête, puis un ventre, puis des jambes.', 'À chaque fois pour un monstre différent, sans voir le reste.', 'Le grand écran les assemble et les fait danser.'],
  chief: ['Un chef secret lance des gestes, tout le monde le copie.', 'L’enquêteur cherche qui mène la danse.', 'Change de geste sans te faire repérer !'],
  who: ['Une question s’affiche sur ton téléphone.', 'Vote en secret pour quelqu’un, même pour toi.', 'Tu marques si tu as voté comme le plus grand nombre.'],
};
/** For two players, or three at most in teams. Same in src/components/party/games.tsx. */
const PARTY_DUO = {
  who: 'À deux, vous gagnez ensemble : votez pour la même personne.', chain: 'À deux, Quizeo écrit les phrases de départ.', dial: 'À deux, vous gagnez ensemble : chacun son tour donne l’indice.',
  taboo: 'À deux ou trois, vous jouez ensemble contre le chrono.', mime: 'À deux ou trois, vous jouez ensemble : plus les cartes partent vite, plus elles rapportent.',
};
const partyState = { draft: '', round: 0, raf: null, error: '', stage: '' };

const place = (rank) => (rank === 1 ? '1er' : rank + 'e');
const points = (n) => n.toLocaleString('fr') + ' pts';
const listNames = (names) => (names.length > 1 ? names.slice(0, -1).join(', ') + ' et ' + names[names.length - 1] : names[0]);

function partyButton(className, text, onClick) {
  const btn = el('button', className, text);
  btn.type = 'button';
  btn.addEventListener('click', onClick);
  return btn;
}

function partyTimer(msg) {
  const wrap = el('div', 'timer-wrap');
  const bar = el('div', 'timer-bar');
  wrap.append(bar);
  if (msg.endless) { wrap.hidden = true; return wrap; }
  const end = performance.now() + msg.remaining_ms;
  const draw = () => {
    const ratio = Math.max(0, msg.paused ? msg.remaining_ms : end - performance.now()) / msg.duration_ms;
    bar.style.transform = 'scaleX(' + ratio + ')';
    bar.classList.toggle('urgent', ratio < 0.2);
    if (ratio > 0 && !msg.paused) partyState.raf = requestAnimationFrame(draw);
  };
  draw();
  return wrap;
}

/** One field and one button: what the player types goes to `onSend`. */
function partyField(msg, { id, label: text, button, onSend, ...options }) {
  const form = el('form', 'party-form');
  const label = el('label', '', text);
  const input = el('input', 'join-input');
  label.htmlFor = input.id = id;
  Object.assign(input, { type: 'text', maxLength: 40, autocomplete: 'off', value: partyState.draft, disabled: msg.paused, ...options });
  const error = el('p', 'join-error', partyState.error);
  error.id = 'party-error';
  error.setAttribute('role', 'alert');
  const send = el('button', 'btn-primary party-btn', button);
  const sync = () => { send.disabled = msg.paused || !input.value.trim(); };
  input.addEventListener('input', () => { partyState.draft = input.value; setText(error, ''); partyState.error = ''; sync(); });
  form.addEventListener('submit', (e) => { e.preventDefault(); if (!send.disabled) onSend(input.value); });
  sync();
  form.append(label, input, error, send);
  return form;
}

const numberForm = (msg) => partyField(msg, {
  id: 'party-number', label: msg.unit ? 'Ton nombre (' + msg.unit + ')' : 'Ton nombre', button: 'Envoyer', inputMode: 'decimal', maxLength: 16,
  onSend: (text) => { if (/\d/.test(text)) wsSend('party_number', { text }); else partyError('Écris un nombre, avec des chiffres.'); },
});

const togetherForm = (msg) => partyField(msg, {
  id: 'party-answer', label: 'La réponse que les autres vont écrire', button: 'Envoyer', onSend: (text) => wsSend('party_answer', { text }),
});

const guessForm = (msg) => partyField(msg, {
  id: 'party-guess', label: 'Qu’est-ce que c’est ?', button: 'Proposer', enterKeyHint: 'send', onSend: (text) => wsSend('party_guess', { text }),
});

function bluffForm(msg) {
  const form = partyField(msg, { id: 'party-bluff', label: 'Ta fausse réponse', button: 'Envoyer', onSend: (text) => wsSend('party_bluff', { text }) });
  const idea = partyButton('small-btn', 'Donne-moi une idée', () => wsSend('party_idea'));
  idea.disabled = msg.paused;
  form.append(idea);
  return form;
}

function partyChoices(msg) {
  const grid = el('div', 'party-choices' + (msg.game === 'who' ? ' two' : ''));
  msg.options.forEach((o, i) => {
    const btn = partyButton('option-btn', o.text, () => {
      grid.querySelectorAll('button').forEach(b => { b.disabled = true; });
      wsSend('party_vote', { choice: i });
    });
    if (o.own) btn.append(el('small', '', 'Ta réponse'));
    if (msg.game === 'who' && o.text === state.name) btn.append(el('small', '', 'C’est toi'));
    btn.disabled = o.own || msg.vote !== null || msg.paused;
    btn.classList.toggle('selected', msg.vote === i);
    btn.classList.toggle('dim', msg.vote !== null && msg.vote !== i);
    grid.append(btn);
  });
  return grid;
}

const UNSCORED = ['chain', 'world', 'monster'];

const revealDelay = (msg) => (msg.game === 'bluff' ? msg.options.length : msg.game === 'number' ? Math.min(6, msg.guesses.length) : msg.game === 'together' ? Math.min(11, msg.options.length) : 1) * 450;

/** Title and lines of the reveal, for each game. */
const REVEAL = {
  ...TALK_REVEAL,
  ...PLAY_REVEAL,
  draw(msg) {
    const lines = [];
    if (msg.drawing) lines.push(msg.finders.length ? listNames(msg.finders) + (msg.finders.length > 1 ? ' ont' : ' a') + ' trouvé ton dessin' : 'Personne n’a trouvé ton dessin');
    else if (msg.playing) lines.push(msg.found ? 'Tu as trouvé !' : 'Pas trouvé cette fois');
    return [msg.question, lines];
  },
  number(msg) {
    const show = (n) => (msg.year ? String(n) : n.toLocaleString('fr'));
    const lines = msg.guess === null ? [] : ['Tu as dit ' + show(msg.guess) + (msg.guess === msg.answer ? ' : pile !' : '')];
    if (msg.fact) lines.push(msg.fact);
    return [show(msg.answer) + ' ' + msg.unit, lines];
  },
  together(msg) {
    const [first] = msg.options;
    if (!first) return ['Pas de réponse cette fois', []];
    if (!msg.won) return ['Que des idées différentes !', ['On retente à la prochaine']];
    const all = msg.options.length === 1;
    return [all ? 'Tous ensemble !' : first.votes + ' d’accord', msg.options.filter(o => o.chosen).map(o => '« ' + o.text + ' » : ' + (o.voters.length > 6 ? o.voters.length + ' joueurs' : listNames(o.voters)))];
  },
  chain: () => ['À vous de voir !', ['Vos histoires passent sur le grand écran.']],
  world: (msg) => ['Bravo !', [msg.sent ? 'Tes créatures sont sur le grand écran.' : 'Regarde le grand écran.']],
  band: (msg) => [msg.won > 700 ? 'Quel concert !' : 'Bien joué !', msg.instrument ? ['Tu as joué ' + msg.hits.length + (msg.hits.length > 1 ? ' notes' : ' note') + ' sur ' + msg.notes.length] : []],
  sync: (msg) => [msg.gap === null ? 'Pas de battement cette fois' : msg.gap <= 60 ? 'Incroyable !' : msg.gap <= 110 ? 'Bien synchro !' : 'Ça se travaille !', msg.gap === null ? [] : [(msg.mates.length ? 'Écart moyen avec ton équipe : ' : 'Écart moyen avec le rythme : ') + msg.gap + ' millièmes de seconde']],
  photo(msg) {
    const truth = msg.options.findIndex(o => o.truth);
    return [msg.options[truth].text, msg.playing ? [msg.vote === truth ? 'Bien vu !' : msg.vote === null ? 'Pas de réponse' : 'Raté…'] : []];
  },
};
REVEAL.lynx = REVEAL.photo;
REVEAL.sport = sportReveal;
REVEAL.tale = (msg) => { const [title, lines] = REVEAL.photo(msg); return [title, [...lines, 'À découvrir : ' + msg.tale.idea + '.']]; };

function partyReveal(msg) {
  const box = el('div', 'party-result');
  // The big screen shows the bluffs one by one: do not spoil its ending.
  if (!msg.board) box.style.animationDelay = revealDelay(msg) + 'ms';
  const lines = [];
  let title;
  if (REVEAL[msg.game]) {
    const [heading, details] = REVEAL[msg.game](msg);
    title = heading;
    lines.push(...details);
  } else if (msg.game === 'bluff') {
    const truth = msg.options.find(o => o.truth);
    const found = truth.voters.includes(state.name);
    title = !msg.playing ? 'La réponse' : found ? 'Bien vu !' : 'Raté…';
    lines.push('La vraie réponse : ' + truth.text);
    if (msg.fooled.length) lines.push('Tu as piégé ' + listNames(msg.fooled) + ' !');
    if (msg.fact) lines.push(msg.fact);
  } else {
    const chosen = msg.options.filter(o => o.chosen);
    title = chosen.length ? listNames(chosen.map(o => o.text)) : 'Personne n’est d’accord';
    if (chosen.length) lines.push(chosen[0].votes + ' voix' + (chosen.length > 1 ? ' chacun' : '') + (chosen.some(o => o.text === state.name) ? '. C’est toi !' : ''));
    if (msg.playing && msg.gain) lines.push('Tu as voté comme le plus grand nombre.');
  }
  box.append(el('h2', 'party-title2', title));
  if (msg.playing && !UNSCORED.includes(msg.game)) box.append(el('p', 'party-gain', (msg.gain < 0 ? '−' : '+') + Math.abs(msg.gain).toLocaleString('fr')));
  box.append(...lines.map(l => el('p', '', l)));
  return box;
}

function drawParts(msg) {
  const title = (text) => el('h1', 'party-question', text);
  if (!msg.playing) return [title(msg.drawer + ' dessine'), el('p', 'party-note', 'Le jeu est complet : regarde le grand écran.')];
  if (msg.drawing && msg.stage === 'pick') {
    const grid = el('div', 'party-choices');
    grid.append(...msg.words.map((word, i) => {
      const btn = partyButton('option-btn', word, () => {
        grid.querySelectorAll('button').forEach(b => { b.disabled = true; });
        wsSend('party_word', { choice: i });
      });
      btn.disabled = msg.paused;
      return btn;
    }));
    return [title('À toi de dessiner\u00a0! Choisis un mot'), grid];
  }
  if (msg.drawing) return [title(msg.question), drawingPad(msg.strokes, msg.paused)];
  if (msg.stage === 'pick') return [title(msg.drawer + ' choisit un mot'), el('p', 'party-note', 'Prépare-toi à deviner')];
  return [title(msg.drawer + ' dessine'), msg.found ? el('p', 'party-note', 'Trouvé ! On attend les autres') : guessForm(msg)];
}

function chainParts(msg) {
  const title = (text) => el('h1', 'party-question', text);
  if (!msg.task) return [title('Les autres sont en pleine histoire'), el('p', 'party-note', 'Regarde le grand écran, tu joueras à la prochaine partie.')];
  if (msg.done) return [title('C’est envoyé'), el('p', 'party-note', 'On attend les autres')];
  if (msg.task === 'draw') return [title(msg.question), drawingPad(msg.strokes, msg.paused, { text: 'J’ai fini', onClick: () => wsSend('party_done') })];
  const describe = msg.task === 'describe';
  const form = partyField(msg, {
    id: 'party-phrase', label: describe ? 'Décris ce dessin en une phrase' : 'Une phrase drôle, facile à dessiner', button: 'Envoyer', maxLength: 70, onSend: (text) => wsSend('party_phrase', { text }),
  });
  if (describe) return [title('Que vois-tu ?'), drawingView(msg.seen), form];
  const idea = partyButton('small-btn', 'Donne-moi une idée', () => wsSend('party_idea'));
  idea.disabled = msg.paused;
  form.append(idea);
  return [title('Commence une histoire'), form];
}

function worldParts(msg) {
  if (padHelp.round !== msg.round) { resetHelp(); padHelp.round = msg.round; }
  const parts = [el('h1', 'party-question', msg.full ? 'Tu as tout envoyé' : msg.question)];
  const mine = [];
  if (msg.sent) {
    const tricks = el('div', 'world-tricks');
    tricks.append(el('p', '', msg.sent > 1 ? 'Tes ' + msg.sent + ' créatures :' : 'Ta créature :'), ...['Sauter', 'Tourner', 'Grandir'].map((name, trick) => {
      const btn = partyButton('small-btn', name, () => wsSend('party_poke', { trick }));
      btn.disabled = msg.paused;
      return btn;
    }));
    mine.push(tricks);
  }
  if (msg.full) return [...parts, ...mine, el('p', 'party-note', 'Bravo ! Regarde-les vivre sur le grand écran.')];
  return [...parts, ...(msg.sent ? mine : [el('p', 'party-hint', msg.tip)]), drawingPad(msg.strokes, msg.paused, { text: 'Lui donner vie', onClick: () => wsSend('party_done') }, MODELS[msg.place])];
}

const PARTS = { draw: drawParts, chain: chainParts, world: worldParts, band: bandParts, sync: syncParts, ...TALK_PARTS, ...PLAY_PARTS, sport: sportParts };

function renderParty(msg) {
  cancelAnimationFrame(partyState.raf);
  const turn = msg.round + '-' + (msg.step ?? (msg.game === 'spy' && msg.turn) ?? 0);
  if (partyState.round !== turn) Object.assign(partyState, { round: turn, draft: '', error: '' });
  // Whoever is typing must not lose the keyboard when the screen is drawn again.
  const typing = document.activeElement?.id.startsWith('party-') && document.activeElement.id;
  const step = turn + msg.stage;
  state.score = msg.score;
  const screen = document.getElementById('screen-party');
  screen.dataset.game = msg.game;
  screen.dataset.light = msg.sport?.light ?? '';
  const answered = msg.game === 'together' ? msg.answer !== null : msg.game === 'number' ? msg.guess !== null : msg.stage === 'write' ? msg.bluff !== null : msg.vote !== null;

  const full = msg.board ? 'Le jeu est complet : tu entreras dans le prochain.' : 'Le jeu est complet : regarde le grand écran.';
  if (msg.board) stayAwake(); else shared.board = null;

  const head = el('div', 'game-header');
  head.append(el('div', 'game-round', msg.name + (msg.round ? ' · ' + msg.round + ' / ' + msg.total : '')), el('div', 'game-score-badge', points(msg.score)));
  head.lastChild.hidden = UNSCORED.includes(msg.game);
  const parts = [head, msg.hidden && msg.game !== 'sport' ? el('p', 'party-hint', 'Tic, tac… personne ne sait quand elle explose') : partyTimer(msg)];
  if (msg.game === 'sport' && msg.hidden) parts.pop();

  if (msg.stage === 'intro') {
    const rules = el('ol', 'party-rules');
    rules.append(...PARTY_RULES[msg.game].map(r => el('li', '', r)));
    parts.push(el('h1', 'party-name', msg.name), rules);
    if (msg.duo && PARTY_DUO[msg.game]) parts.push(el('p', 'party-hint', PARTY_DUO[msg.game]));
    if (msg.playing && msg.game === 'sport') parts.push(...sportIntro(msg));
    else if (msg.playing) parts.push(msg.ready ? el('p', 'party-note', 'C’est noté, on attend les autres') : partyButton('btn-primary party-btn', 'Je suis prêt', () => { if (['band', 'sync'].includes(msg.game) || msg.board) wakeSound(); wsSend('party_ready'); }));
  } else if (PARTS[msg.game] && msg.stage !== 'reveal') {
    if (!msg.playing && msg.game !== 'draw') parts.push(el('h1', 'party-question', msg.name), el('p', 'party-note', full));
    else parts.push(...PARTS[msg.game](msg));
  } else {
    if (msg.stage !== 'reveal' || !PARTS[msg.game]) parts.push(el('h1', 'party-question', msg.question));
    if (msg.stage === 'reveal') parts.push(partyReveal(msg));
    else if (!msg.playing) parts.push(el('p', 'party-note', full));
    else if (msg.game === 'together') parts.push(answered ? el('p', 'party-note', '« ' + msg.answer + ' » : on attend les autres') : togetherForm(msg));
    else if (msg.game === 'number') parts.push(answered ? el('p', 'party-note', 'C’est noté, on attend les autres') : numberForm(msg));
    else if (msg.stage === 'write') parts.push(answered ? el('p', 'party-note', '« ' + msg.bluff + ' » : bien joué, on attend les autres') : bluffForm(msg));
    else {
      parts.push(el('p', 'party-hint', answered ? 'C’est noté, on attend les autres' : msg.game === 'who' ? 'Ton vote reste secret' : msg.game === 'photo' ? 'Une seule chance' : 'Laquelle est la vraie ?'), partyChoices(msg));
    }
  }
  if (msg.board) parts.push(boardBox(msg.board));
  if (msg.paused) parts.splice(2, 0, el('p', 'party-note', 'Pause'));
  partyBox.replaceChildren(...parts);
  document.getElementById('party-reactions').hidden = msg.stage !== 'reveal';
  if (typing) document.getElementById(typing)?.focus();
  if (step !== partyState.stage) {
    partyState.stage = step;
    screen.scrollTop = 0;
    if (msg.board && msg.game === 'bomb' && msg.stage === 'reveal') boom();
    if (msg.stage === 'reveal' && msg.gain > 0) setTimeout(() => { spawnConfetti(); navigator.vibrate?.([60, 40, 60]); }, msg.board ? 0 : revealDelay(msg));
    else navigator.vibrate?.(80);
  }
  showScreen('party');
}

function partyError(text) {
  partyState.error = text;
  const error = document.getElementById('party-error');
  if (error) setText(error, text);
}

function wrongGuess({ text, close }) {
  const input = document.getElementById('party-guess');
  if (!input) return;
  // Unless the next guess is already being typed.
  if (input.value.trim() === text) {
    input.value = '';
    input.dispatchEvent(new Event('input'));
  }
  partyError(close ? '« ' + text + ' » : tu chauffes !' : '« ' + text + ' » : non');
}

function refuseBluff() {
  partyError('C’est la vraie réponse, ou presque ! Invente autre chose.');
  document.getElementById('party-bluff')?.select();
}

function fillIdea({ text }) {
  const input = document.getElementById('party-bluff') ?? document.getElementById('party-phrase');
  if (!input || !text) return;
  input.value = text;
  input.dispatchEvent(new Event('input'));
}

// ── Evening ─────────────────────────────────────────────────────────────────

function renderEvening({ games, rankings }) {
  const me = rankings.find(r => r.name === state.name);
  document.querySelectorAll('.evening').forEach(box => {
    box.hidden = !me || !games.length;
    if (box.hidden) return;
    const figures = el('div', 'evening-figures');
    [['Ta place', place(me.rank)], ['Tes points', me.total]].forEach(([label, value]) => {
      const card = el('div', '', label);
      card.append(el('strong', '', String(value)));
      figures.append(card);
    });
    const list = el('ul', '');
    games.forEach((name, i) => {
      const row = el('li', '');
      const mine = me.points[i];
      row.append(el('span', '', name), el('span', '', mine ? mine + (mine > 1 ? ' points' : ' point') : 'pas joué'));
      list.append(row);
    });
    box.replaceChildren(el('h2', '', 'Ta partie'), figures, list);
  });
}
