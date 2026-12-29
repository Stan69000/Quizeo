/** The games of speed, bluff and disguise, on the phone. Loaded after talk.js, whose helpers it uses, and before party.js. */

/** Faster than this, a tap does not count: the server would refuse it (see MAX_PACE in game-server/lib/party/race.js). */
const STEP_MS = 60;
const TRIP_MS = 700;
const RUN_SEND_MS = 250;
/** Touching before the spark comes. */
const EARLY_MS = 1000;
/** A double tap on one's own spark is not cheating. */
const DOUBLE_TAP_MS = 350;
const STAKES = [100, 300, 500];
const IDEAS = 4;

const quick = { timer: null, lockedUntil: 0, passedAt: 0 };

/** Answers as soon as the finger lands, and to a keyboard too. */
function tapButton(className, text, onTap) {
  const btn = el('button', 'talk-btn ' + className, text);
  btn.type = 'button';
  btn.addEventListener('pointerdown', (e) => { e.preventDefault(); if (!btn.disabled) onTap(); });
  btn.addEventListener('click', (e) => { if (e.detail === 0 && !btn.disabled) onTap(); });
  return btn;
}

function picture(strokes, label) {
  const { canvas, show } = sheet(label);
  canvas.classList.add('run-animal');
  show(strokes);
  return canvas;
}

function raceParts(msg) {
  clearInterval(quick.timer);
  const animal = picture(msg.strokes, msg.animal);
  if (msg.stage === 'marks') return [talkTitle('Voici ton coureur\u00a0!'), animal, talkHint('Prépare tes pouces : « Courir » pour avancer, « Saute ! » devant chaque barrière.')];
  if (msg.place) return [talkTitle(msg.place === 1 ? 'Premier\u00a0!' : 'Arrivé ' + place(msg.place) + '\u00a0!'), animal, talkNote('On attend les autres')];

  const run = keep(msg, () => ({ at: msg.at, jumps: msg.jumps, stepped: 0, stuck: 0, sent: -1 }));
  const wall = () => msg.hurdles[run.jumps] ?? msg.steps;
  const blocked = () => run.at >= wall() && wall() !== msg.steps;
  const title = talkTitle('');
  const track = el('div', 'run-track');
  const dot = el('b', '');
  track.setAttribute('aria-hidden', 'true');
  track.append(...msg.hurdles.map((h) => { const bar = el('i', ''); bar.style.left = (100 * h) / msg.steps + '%'; return bar; }), dot);
  const send = () => { run.sent = run.at; wsSend('party_run', { at: run.at, jumps: run.jumps }); };
  const stumble = (text) => { run.stuck = performance.now() + TRIP_MS; navigator.vibrate?.(150); setText(title, text); setTimeout(draw, TRIP_MS); };
  const buttons = [
    tapButton('is-run', 'Courir', () => {
      const now = performance.now();
      if (now < run.stuck || now - run.stepped < STEP_MS || run.at >= msg.steps) return;
      if (blocked()) { stumble('Aïe, la barrière\u00a0!'); return; }
      run.stepped = now;
      run.at += 1;
      draw();
    }),
    tapButton('is-jump', 'Saute\u00a0!', () => {
      if (performance.now() < run.stuck || run.at >= msg.steps) return;
      if (!blocked()) { stumble('Trop tôt\u00a0!'); return; }
      run.jumps += 1;
      send();
      draw();
    }),
  ];
  function draw() {
    if (performance.now() < run.stuck) return;
    dot.style.left = (100 * run.at) / msg.steps + '%';
    const text = run.at >= msg.steps ? 'Arrivé\u00a0!' : blocked() ? 'Saute\u00a0!' : 'Cours\u00a0!';
    if (title.textContent !== text) setText(title, text);
    buttons[1].classList.toggle('is-now', blocked());
  }
  buttons.forEach((b) => { b.disabled = msg.paused; });
  draw();
  // The last message is sent again until the server has seen the arrival.
  if (!msg.paused) quick.timer = setInterval(() => { if (!track.isConnected) clearInterval(quick.timer); else if (run.at !== run.sent || run.at >= msg.steps) send(); }, RUN_SEND_MS);
  const pads = el('div', 'run-pads');
  pads.append(...buttons);
  return [title, track, pads];
}

function stealParts(msg) {
  const chest = 'Dans le coffre : ' + points(msg.chest);
  if (msg.act) return [talkTitle({ take: 'Tu prends ta part', guard: 'Tu montes la garde', steal: 'Tu vas voler ' + msg.target }[msg.act]), talkNote('Garde un visage innocent, on attend les autres')];
  const act = (text, more, payload, className) => {
    const btn = talkButton(msg, text, () => { document.querySelectorAll('#party button').forEach((b) => { b.disabled = true; }); wsSend('party_act', payload); }, 'talk-btn ' + className);
    if (more) btn.append(el('small', '', more));
    return btn;
  };
  const names = el('div', 'party-choices two');
  names.append(...msg.others.map((name) => act(name, '', { act: 'steal', name }, 'is-name')));
  return [talkTitle(msg.question), talkHint(chest), act('Prendre ma part', 'Le coffre se partage entre ceux qui prennent', { act: 'take' }, 'is-good'), act('Monter la garde', '+100, et +200 par voleur attrapé', { act: 'guard' }, ''),
    talkHint('Ou voler la part de quelqu’un. S’il monte la garde, tu perds 200 points :'), names];
}

function crazyParts(msg) {
  if (msg.said !== null) return [talkTitle(msg.question), talkNote('Tu as misé ' + msg.stake + ' sur « ' + (msg.said ? 'vrai' : 'faux') + ' »')];
  const draft = keep(msg, () => ({ stake: STAKES[1] }));
  const stakes = el('div', 'party-choices three');
  stakes.append(...STAKES.map((n) => {
    const btn = partyButton('option-btn', String(n), () => { draft.stake = n; [...stakes.children].forEach((b, i) => { b.setAttribute('aria-pressed', STAKES[i] === n); b.classList.toggle('selected', STAKES[i] === n); }); });
    btn.setAttribute('aria-pressed', draft.stake === n);
    btn.classList.toggle('selected', draft.stake === n);
    btn.disabled = msg.paused;
    return btn;
  }));
  const say = el('div', 'party-choices two');
  say.append(...[['Vrai', true, 'is-good'], ['Faux', false, 'is-bad']].map(([text, said, className]) => talkButton(msg, text, () => { say.querySelectorAll('button').forEach((b) => { b.disabled = true; }); wsSend('party_bet', { said, stake: draft.stake }); }, 'talk-btn ' + className)));
  return [talkTitle(msg.question), talkHint('Ta mise : gagnée si tu as raison, perdue sinon'), stakes, say];
}

function lynxParts(msg) {
  if (msg.stage === 'look') return [talkTitle('Regarde le grand écran\u00a0!'), talkNote('Retiens tout : la question arrive quand le dessin aura disparu.')];
  return [talkTitle(msg.question), talkHint(msg.vote === null ? 'De mémoire ! Une seule chance' : 'C’est noté, on attend les autres'), partyChoices(msg)];
}

const TALE_LEVELS = ['Pour tous', 'Pour ceux qui ont vu le film', 'Pour les vrais fans'];
function taleParts(msg) {
  const { level, prize } = msg.tale;
  return [talkTitle(msg.question), talkHint(msg.vote === null ? TALE_LEVELS[level - 1] + ' : ' + prize + ' points. Prends ton temps !' : 'C’est noté, on attend les autres'), partyChoices(msg)];
}

function sparkParts(msg) {
  const lives = talkHint(msg.lives > 1 ? 'Il te reste ' + msg.lives + ' vies' : 'C’est ta dernière vie');
  if (!msg.lives) return [talkTitle(msg.out ? 'Tu es descendu du train' : 'Le train est déjà parti'), talkNote('Regarde le grand écran : qui tiendra le plus longtemps ?')];
  if (msg.stage === 'marks') return [talkTitle(msg.missed ? 'Trop tard, tu perds une vie\u00a0!' : 'Garde le doigt prêt'), talkNote('Touche l’écran dès que l’étincelle arrive chez toi, jamais avant.'), lives];
  if (msg.holding) navigator.vibrate?.(200);
  const btn = tapButton('is-spark' + (msg.holding ? ' is-now' : ''), '', () => {
    if (msg.holding) {
      btn.disabled = true;
      quick.passedAt = performance.now();
      wsSend('party_pass', { turn: msg.turn });
    } else if (performance.now() - quick.passedAt > DOUBLE_TAP_MS) {
      quick.lockedUntil = performance.now() + EARLY_MS;
      lock();
    }
  });
  function lock() {
    const left = quick.lockedUntil - performance.now();
    btn.disabled = msg.paused || left > 0;
    setText(btn, left > 0 ? 'Trop tôt\u00a0!' : msg.holding ? 'Touche\u00a0!' : 'Attends…');
    if (left > 0) setTimeout(() => { if (btn.isConnected) lock(); }, left + 5);
  }
  lock();
  return [lives, btn];
}

function monsterParts(msg) {
  if (!msg.part) return [talkTitle('Les monstres sont en route'), talkNote('Regarde le grand écran, tu dessineras au prochain tour.')];
  if (msg.done) return [talkTitle('C’est envoyé'), talkNote('On attend les autres')];
  const key = 'monster' + msg.round + msg.step;
  if (padHelp.round !== key) { resetHelp(); padHelp.round = key; }
  const [top, bottom] = MARKS[msg.part];
  return [talkTitle(msg.question), talkHint(top && bottom ? 'Pars des repères du haut et finis sur ceux du bas : le reste sera dessiné par d’autres.' : top ? 'Pars des repères du haut : quelqu’un d’autre a dessiné le reste.' : 'Finis sur les repères du bas : quelqu’un d’autre dessinera la suite.'),
    drawingPad(msg.strokes, msg.paused, { text: 'J’ai fini', onClick: () => wsSend('party_done') }, MONSTER_PARTS[msg.part], { tall: TALL, marks: { top, bottom } })];
}

function chiefParts(msg) {
  const { role, detective, leader } = msg;
  if (msg.stage === 'secret') {
    const card = role === 'detective' ? secretCard('Tu es', 'L’enquêteur', 'Trouve qui lance les gestes que tous copient.')
      : role === 'leader' ? secretCard('Tu es', 'Le chef secret', 'Fais des gestes, change souvent, et ne te fais pas repérer par ' + detective + '.')
      : secretCard('Le chef est', leader ?? 'secret', 'Copie ses gestes, sans trop le regarder !');
    return [talkTitle('Voici ton rôle'), card, msg.seen ? wait() : talkButton(msg, 'C’est compris', () => wsSend('party_ok', { stage: 'secret' }))];
  }
  if (role === 'detective') {
    const grid = el('div', 'party-choices two');
    grid.append(...msg.suspects.map((name) => {
      const btn = partyButton('option-btn', name, () => { grid.querySelectorAll('button').forEach((b) => { b.disabled = true; }); wsSend('party_pick', { name }); });
      const out = msg.wrong.includes(name);
      btn.disabled = msg.paused || out;
      btn.classList.toggle('dim', out);
      return btn;
    }));
    return [talkTitle('Qui lance les gestes ?'), talkHint((msg.wrong.length ? 'Ce n’était pas ' + listNames(msg.wrong) + '. ' : 'Observe bien avant de toucher un prénom. ') + (msg.left > 1 ? 'Tu as ' + msg.left + ' essais.' : 'Un seul essai !')), grid];
  }
  if (role === 'follower') return [talkTitle('Copie ' + (leader ?? 'les autres')), talkNote('Pose ton téléphone et fais les mêmes gestes, sans le trahir.')];
  const draft = keep(msg, () => ({ from: 0 }));
  const list = el('ul', 'party-ideas');
  const fill = () => list.replaceChildren(...Array.from({ length: IDEAS }, (_, i) => el('li', '', msg.moves[(draft.from + i) % msg.moves.length])));
  fill();
  return [talkTitle('Change de geste sans te faire voir'), talkHint('Des idées, si tu en manques :'), list, partyButton('small-btn', 'D’autres idées', () => { draft.from += IDEAS; fill(); })];
}

const PLAY_PARTS = { race: raceParts, steal: stealParts, crazy: crazyParts, lynx: lynxParts, tale: taleParts, spark: sparkParts, monster: monsterParts, chief: chiefParts };

const PLAY_REVEAL = {
  race: (msg) => [msg.place === 1 ? 'Tu gagnes la course !' : msg.place ? 'Arrivé ' + place(msg.place) : 'Pas arrivé cette fois', msg.animal ? ['Ton coureur : ' + msg.animal.toLowerCase()] : []],
  steal(msg) {
    const { act, target, robbers, gain } = msg;
    if (act === 'take') return robbers.length ? ['On t’a volé !', ['Ta part est partie avec ' + listNames(robbers) + '.']] : ['Ta part est à toi', []];
    if (act === 'guard') return robbers.length ? ['Attrapé !', ['Tu as surpris ' + listNames(robbers) + '.']] : ['Rien à signaler', ['Personne n’est venu te voler.']];
    if (act === 'steal') return msg.caught ? ['Pris la main dans le sac !', [target + ' montait la garde.']] : gain ? ['Le vol parfait !', ['Tu as vidé les poches de ' + target + '.']] : ['Les poches étaient vides', [target + ' n’avait rien pris.']];
    return ['Trop tard cette fois', []];
  },
  crazy: (msg) => [msg.truth ? 'C’est vrai !' : 'C’est faux !', [...(msg.said === null ? [] : [msg.said === msg.truth ? 'Tu avais raison' : 'Tu t’es fait avoir']), msg.fact]],
  spark: (msg) => [msg.lives ? 'Tu as tenu jusqu’au bout !' : msg.out ? 'Terminus !' : 'Fin du tour', msg.passes ? ['Étincelles passées : ' + msg.passes] : []],
  monster: () => ['Ils sont vivants !', ['Vos monstres dansent sur le grand écran.']],
  chief(msg) {
    if (!msg.complete) return ['Manche annulée', ['Quelqu’un est parti.']];
    const lines = ['Le chef secret : ' + msg.leader + '.'];
    if (msg.role === 'detective') return [msg.found ? 'Bien vu !' : 'Le chef t’a échappé', lines];
    if (msg.role === 'leader') return [msg.found ? 'Démasqué !' : 'Personne ne t’a vu !', []];
    return [msg.found ? msg.detective + ' a trouvé' : 'Le secret est bien gardé !', lines];
  },
};
