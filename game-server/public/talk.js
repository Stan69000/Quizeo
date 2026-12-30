/** The games played aloud, on the phone. Loaded before party.js, whose helpers it uses once running. */

/** What is being typed or placed, kept while the screen is drawn again. */
const talk = { key: '', draft: null };
const SAFE_MS = 450;

function keep(msg, blank) {
  const key = msg.game + msg.round + msg.stage;
  if (talk.key !== key) Object.assign(talk, { key, draft: blank() });
  return talk.draft;
}

const talkTitle = (text) => el('h1', 'party-question', text);
const talkHint = (text) => el('p', 'party-hint', text);
const talkNote = (text) => el('p', 'party-note', text);

function talkButton(msg, text, onClick, className = 'btn-primary party-btn') {
  const btn = partyButton(className, text, () => { btn.disabled = true; onClick(); });
  btn.disabled = msg.paused;
  return btn;
}

/** Buttons that change card at each touch: a second touch in a hurry must not count for the next card. */
function cardButton(msg, text, type, className) {
  const btn = talkButton(msg, text, () => wsSend(type, { card: msg.cardNo }), 'talk-btn ' + className);
  btn.disabled = true;
  setTimeout(() => { btn.disabled = msg.paused; }, SAFE_MS);
  return btn;
}

/** Hidden until touched, so that neighbours do not read it. */
function secretCard(label, word, more) {
  const btn = partyButton('secret-card', '', () => show(!shown));
  let shown = false;
  function show(on) {
    shown = on;
    btn.classList.toggle('is-open', on);
    btn.replaceChildren(...(on ? [el('small', '', label), el('strong', '', word), ...(more ? [el('span', '', more)] : []), el('small', '', 'Touche pour cacher')] : [el('strong', '', 'Touche pour voir'), el('small', '', 'Cache bien ton écran')]));
  }
  show(false);
  return btn;
}

function pickName(msg, chosen) {
  const grid = el('div', 'party-choices two');
  grid.append(...msg.names.map((name) => {
    const btn = partyButton('option-btn', name, () => {
      grid.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      wsSend('party_pick', { name, stage: msg.stage });
    });
    btn.disabled = msg.paused || chosen !== null;
    btn.classList.toggle('selected', chosen === name);
    btn.classList.toggle('dim', chosen !== null && chosen !== name);
    return btn;
  }));
  return grid;
}

const wait = () => talkNote('C’est noté, on attend les autres');

function spyParts(msg) {
  if (!msg.mine) return [talkTitle('Manche en cours'), talkNote(msg.board ? 'Tu joueras à la prochaine manche.' : 'Regarde le grand écran, tu joueras à la prochaine manche.')];
  const card = secretCard('Ton mot', msg.mine);
  const ok = (text, extra = {}) => (msg.ready ? wait() : talkButton(msg, text, () => wsSend('party_ok', { stage: msg.stage, ...extra })));
  if (msg.stage === 'secret') return [talkTitle('Voici ton mot'), card, talkHint(msg.many ? 'Deux joueurs ont un autre mot. C’est peut-être toi !' : 'Quelqu’un a un autre mot. C’est peut-être toi !'), ok('J’ai vu mon mot')];
  if (msg.stage === 'clue') {
    if (msg.speaker !== state.name) return [talkTitle(msg.speaker + ' donne un indice'), talkHint('Écoute bien : est-ce que ça colle avec ton mot ?'), card];
    return [talkTitle('À toi de parler !'), talkHint('Un mot ou deux à voix haute. Ni trop clair, ni trop vague.'), card, ok('C’est dit', { turn: msg.turn })];
  }
  if (msg.stage === 'debate') return [talkTitle('Qui a un autre mot ?'), talkHint('Discutez tous ensemble. Et si l’imposteur, c’était toi ?'), card, ok('Je suis prêt à voter')];
  if (msg.stage === 'vote') return [talkTitle('Qui est l’imposteur ?'), talkHint(msg.vote ? 'C’est noté, on attend les autres' : 'Ton vote reste secret jusqu’à la fin'), pickName(msg, msg.vote)];
  if (msg.caught !== state.name) return [talkTitle('C’était ' + msg.caught + ' !'), talkNote('Chut ! Il lui reste une chance de trouver votre mot.')];
  return [talkTitle('Tu es l’imposteur !'), talkHint('Trouve le mot des autres et tu voles la victoire. Le tien : ' + msg.mine), msg.ready ? wait() : partyField(msg, { id: 'party-guess', label: 'Leur mot', button: 'Proposer', onSend: (text) => wsSend('party_guess', { text }) })];
}

const dialZones = (target) => [['far', 18], ['near', 10], ['hit', 4]].map(([name, half]) => {
  const zone = el('i', 'dial-' + name);
  const from = Math.max(0, target - half);
  zone.style.left = from + '%';
  zone.style.width = Math.min(100, target + half) - from + '%';
  return zone;
});

function dialParts(msg) {
  const place = el('div', 'dial');
  const ends = el('div', 'dial-ends');
  ends.append(el('span', '', msg.left), el('span', '', msg.right));
  const bar = el('div', 'dial-bar');
  if (msg.giving) bar.append(...dialZones(msg.target));
  place.append(ends, bar);
  if (msg.giving) {
    if (msg.stage === 'guess') return [talkTitle(msg.clue ? '« ' + msg.clue + ' »' : 'Trop tard pour ton indice'), talkNote('Les autres cherchent. Pas un mot, pas une grimace !'), place];
    return [talkTitle('Fais viser la zone verte'), place, partyField(msg, {
      id: 'party-phrase', label: 'Ton indice, sans aucun chiffre', button: 'Envoyer', maxLength: 50,
      onSend: (text) => { if (/\d/.test(text)) partyError('Pas de chiffre : ce serait trop facile.'); else wsSend('party_phrase', { text }); },
    })];
  }
  if (msg.stage === 'clue') return [talkTitle(msg.giver + ' cherche un indice'), place, talkNote('Prépare-toi à placer ton curseur')];
  const draft = keep(msg, () => ({ value: 50 }));
  const sent = msg.value !== null;
  const input = el('input', 'dial-input');
  Object.assign(input, { type: 'range', min: 0, max: 100, step: 1, id: 'party-dial', disabled: sent || msg.paused });
  input.value = sent ? msg.value : draft.value;
  input.setAttribute('aria-label', 'Entre ' + msg.left + ' et ' + msg.right);
  input.addEventListener('input', () => { draft.value = Number(input.value); });
  bar.append(input);
  return [talkTitle(msg.clue ? '« ' + msg.clue + ' »' : 'Pas d’indice, au hasard !'), talkHint(sent ? 'C’est noté, on attend les autres' : 'Fais glisser le curseur, puis valide'), place, ...(sent ? [] : [talkButton(msg, 'C’est ici !', () => wsSend('party_dial', { value: Number(input.value) }))])];
}

function cardParts(msg) {
  const { game, stage, speaker, speaking, ours } = msg;
  if (stage === 'write') {
    if (msg.written >= msg.each) return [talkTitle('Tes cartes sont prêtes'), wait()];
    const form = partyField(msg, { id: 'party-phrase', label: 'Carte ' + (msg.written + 1) + ' sur ' + msg.each, button: 'Ajouter', maxLength: 40, onSend: (text) => { partyState.draft = ''; wsSend('party_phrase', { text }); } });
    const idea = partyButton('small-btn', 'Donne-moi une idée', () => wsSend('party_idea'));
    idea.disabled = msg.paused;
    form.append(idea);
    return [talkTitle('Écris ' + msg.each + ' cartes à faire deviner'), talkHint('Un personnage, un métier, un animal… que tout le monde connaît, et qu’on peut mimer.'), form];
  }
  const tip = game === 'mime' ? msg.question + '. ' + msg.tip : 'Fais deviner le mot sans dire ceux qui sont interdits.';
  if (stage === 'pass') {
    if (speaking) return [talkTitle('À toi de faire deviner !'), talkHint(tip), talkButton(msg, 'C’est parti', () => wsSend('party_go'))];
    return [talkTitle(speaker + ' se prépare'), talkNote(ours ? 'C’est ton équipe : tu vas devoir deviner !' : game === 'mime' ? 'C’est l’autre équipe. Écoute bien : ce sont les mêmes cartes pour vous !' : 'C’est l’autre équipe : surveille les mots interdits.')];
  }
  const face = () => {
    const card = el('div', 'talk-card');
    card.append(el('strong', '', msg.card.text));
    if (msg.card.ban.length) {
      const ban = el('ul', '');
      ban.append(...msg.card.ban.map((w) => el('li', '', w)));
      card.append(el('small', '', 'Interdits'), ban);
    }
    return card;
  };
  if (speaking) return [talkTitle(game === 'mime' ? msg.question : 'Fais deviner'), face(), cardButton(msg, 'Trouvé !', 'party_found', 'is-good'), ...(msg.canSkip ? [cardButton(msg, 'Passer', 'party_skip', 'is-quiet')] : [])];
  if (msg.canBuzz) return [talkTitle('Écoute bien ' + speaker), face(), cardButton(msg, 'Mot interdit !', 'party_buzz', 'is-bad')];
  if (ours) return [talkTitle('Devine à voix haute !'), talkNote(msg.found + (msg.found > 1 ? ' trouvés' : ' trouvé') + (game === 'mime' ? ', encore ' + msg.left : ''))];
  return [talkTitle(speaker + ' fait deviner'), talkNote('Chut ! Retiens les cartes, elles reviendront.')];
}

function listParts(msg) {
  const title = el('div', 'list-letter', msg.letter);
  if (msg.stage === 'fill') {
    if (msg.done) return [title, talkNote('Tout est rempli ! Les autres se dépêchent…')];
    const draft = keep(msg, () => [...msg.texts]);
    const form = el('form', 'party-form list-form');
    const send = el('button', 'btn-primary party-btn', 'J’ai fini !');
    const save = (done) => wsSend('party_list', { round: msg.round, texts: draft, done });
    const sync = () => { send.disabled = msg.paused || !draft.every((t) => t.trim()); };
    let timer;
    msg.categories.forEach((text, i) => {
      const label = el('label', '', text);
      const input = el('input', 'join-input');
      label.htmlFor = input.id = 'party-list-' + i;
      Object.assign(input, { type: 'text', maxLength: 40, autocomplete: 'off', value: draft[i], disabled: msg.paused, enterKeyHint: i < 4 ? 'next' : 'done', placeholder: msg.letter + '…' });
      // Sent as they are typed: the time can run out at any moment.
      input.addEventListener('input', () => { draft[i] = input.value; sync(); clearTimeout(timer); timer = setTimeout(() => save(false), 250); });
      input.addEventListener('change', () => save(false));
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && i < 4) { e.preventDefault(); document.getElementById('party-list-' + (i + 1)).focus(); } });
      form.append(label, input);
    });
    form.addEventListener('submit', (e) => { e.preventDefault(); if (!send.disabled) { clearTimeout(timer); send.disabled = true; save(true); } });
    form.append(send);
    sync();
    return [title, ...(msg.first ? [talkNote(msg.first + ' a fini : dépêche-toi !')] : []), form];
  }
  const rows = el('div', 'party-choices');
  rows.append(...msg.answers.map((a) => {
    const mine = a.name === state.name;
    const against = msg.refused.includes(a.name);
    const btn = partyButton('option-btn', a.text, () => wsSend('party_refuse', { at: msg.at, name: a.name }));
    btn.append(el('small', '', mine ? 'Ta réponse' + (a.wrong ? ' : mauvaise lettre' : !a.gain ? ' : refusée' : '') : a.name + (a.wrong ? ' : mauvaise lettre' : against ? ' : tu refuses' : ' : touche pour refuser')));
    btn.disabled = mine || a.wrong || msg.paused;
    btn.setAttribute('aria-pressed', String(against));
    btn.classList.toggle('is-against', against || !a.gain);
    return btn;
  }));
  return [talkTitle(msg.category + ' en ' + msg.letter), rows, msg.ready ? wait() : talkButton(msg, 'C’est jugé', () => wsSend('party_ok', { at: msg.at }))];
}

/** Same names in src/components/party/TalkBoards.tsx. */
const ROLES = {
  wolf: { name: 'Loup', does: 'Fais croire que tu es innocent. Si aucun loup n’est désigné, tu gagnes.', night: 'Touche un prénom, n’importe lequel : personne ne doit voir que tu ne fais rien.' },
  seer: { name: 'Voyante', does: 'Cette nuit, tu découvriras le rôle de quelqu’un.', night: 'De qui veux-tu voir le rôle ?' },
  thief: { name: 'Voleur', does: 'Cette nuit, tu échangeras ton rôle avec quelqu’un. Tu deviens ce que tu voles !', night: 'Avec qui échanges-tu ton rôle ?' },
  watcher: { name: 'Insomniaque', does: 'Au matin, tu sauras si ton rôle a changé.', night: 'Touche un prénom, n’importe lequel : tu verras ton rôle au matin.' },
  fool: { name: 'Fou', does: 'Tu gagnes seul si le village te désigne. Aie l’air louche !', night: 'Touche un prénom, n’importe lequel.' },
  villager: { name: 'Villageois', does: 'Tu n’as pas de pouvoir. Écoute, pose des questions, et trouve le loup.', night: 'Touche un prénom, n’importe lequel.' },
};

function wolfNews({ role, learned }) {
  if (!learned) return role === 'wolf' ? 'La nuit a été calme. Prépare ton histoire !' : role === 'seer' || role === 'thief' ? 'Tu t’es endormi avant d’agir.' : 'Tu as bien dormi. Écoute ce que disent les autres.';
  const { name, role: found } = learned;
  if (role === 'seer') return name + ' avait ce rôle au début de la nuit : ' + ROLES[found].name + '.';
  if (role === 'thief') return 'Tu as échangé avec ' + name + '. Ton nouveau rôle : ' + ROLES[found].name + '.';
  return found === 'watcher' ? 'Ton rôle n’a pas bougé : tu es toujours Insomniaque.' : 'On t’a volé ton rôle ! Tu es maintenant : ' + ROLES[found].name + '.';
}

function wolfParts(msg) {
  const role = ROLES[msg.role];
  if (!role) return [talkTitle('La partie est en cours'), talkNote(msg.board ? 'Tu joueras à la prochaine nuit.' : 'Regarde le grand écran, tu joueras à la prochaine nuit.')];
  const mates = msg.mates.length ? ' Avec toi : ' + listNames(msg.mates) + '.' : '';
  const ok = (text) => (msg.ready ? wait() : talkButton(msg, text, () => wsSend('party_ok', { stage: msg.stage })));
  if (msg.stage === 'role') return [talkTitle('Voici ton rôle'), secretCard('Tu es', role.name, role.does + mates), ok('J’ai compris mon rôle')];
  if (msg.stage === 'night') return [talkTitle('La nuit tombe'), talkHint(msg.target ? 'C’est fait. Dors bien !' : role.night), pickName(msg, msg.target)];
  const news = secretCard('Au départ : ' + role.name, wolfNews(msg));
  news.classList.add('is-text');
  if (msg.stage === 'dawn') return [talkTitle('Le jour se lève'), news, talkHint('Garde-le pour toi, raconte-le… ou mens.'), ok('J’ai lu')];
  if (msg.stage === 'debate') return [talkTitle('Qui est le loup ?'), talkHint('Discutez tous ensemble, puis votez.'), news, ok('Je suis prêt à voter')];
  return [talkTitle('Qui faut-il chasser ?'), talkHint(msg.vote ? 'C’est noté, on attend les autres' : 'Ton vote reste secret'), pickName(msg, msg.vote)];
}

function lieParts(msg) {
  if (msg.stage === 'write') {
    if (!msg.writing) return [talkTitle('C’est envoyé'), wait()];
    const draft = keep(msg, () => ['', '', '']);
    const form = el('form', 'party-form');
    const error = el('p', 'join-error');
    error.setAttribute('role', 'alert');
    const send = el('button', 'btn-primary party-btn', 'Envoyer');
    const sync = () => { send.disabled = msg.paused || !draft.every((t) => t.trim()); };
    [['Une chose vraie', 'J’ai déjà mangé un criquet'], ['Une autre chose vraie', 'Je sais dire bonjour en japonais'], ['Une chose fausse', 'J’ai peur des papillons']].forEach(([text, placeholder], i) => {
      const label = el('label', '', text);
      const input = el('input', 'join-input' + (i === 2 ? ' is-lie' : ''));
      label.htmlFor = input.id = 'party-trio-' + i;
      Object.assign(input, { type: 'text', maxLength: 80, autocomplete: 'off', value: draft[i], placeholder, disabled: msg.paused });
      input.addEventListener('input', () => { draft[i] = input.value; setText(error, ''); sync(); });
      form.append(label, input);
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (send.disabled) return;
      if (new Set(draft.map((t) => t.trim().toLowerCase())).size < 3) setText(error, 'Il faut trois choses différentes.');
      else wsSend('party_trio', { texts: draft });
    });
    sync();
    form.append(error, send);
    return [talkTitle('Parle de toi : deux vraies, une fausse'), form];
  }
  if (msg.isAuthor) return [talkTitle('C’est ton tour'), talkNote('Les autres cherchent ton mensonge. Reste de marbre !')];
  const grid = el('div', 'party-choices');
  grid.append(...msg.items.map((o, i) => {
    const btn = partyButton('option-btn', o.text, () => { grid.querySelectorAll('button').forEach((b) => { b.disabled = true; }); wsSend('party_vote', { choice: i }); });
    btn.disabled = msg.vote !== null || msg.paused;
    btn.classList.toggle('selected', msg.vote === i);
    btn.classList.toggle('dim', msg.vote !== null && msg.vote !== i);
    return btn;
  }));
  return [talkTitle('Où est le mensonge de ' + msg.author + ' ?'), talkHint(msg.vote === null ? 'Touche ce qui est faux' : 'C’est noté, on attend les autres'), grid];
}

function bombParts(msg) {
  const theme = talkTitle(msg.question);
  if (msg.stage === 'card') return [theme, talkNote(msg.holding ? 'Tu commences : prépare une idée !' : msg.holder + ' commence. Prépare une idée !')];
  if (!msg.holding) return [theme, talkNote(msg.holder + ' a la patate'), talkHint('Prépare une idée : tu es peut-être le prochain !')];
  navigator.vibrate?.([120, 60, 120]);
  const btn = talkButton(msg, 'Passer la patate\u00a0!', () => wsSend('party_pass', { turn: msg.turn }), 'talk-btn is-hot');
  btn.disabled = true;
  // The server refuses a potato passed before anybody could speak.
  setTimeout(() => { btn.disabled = msg.paused; }, 800);
  return [theme, talkHint('Tu as la patate ! Dis une idée à voix haute, puis :'), btn];
}

const TALK_PARTS = { spy: spyParts, dial: dialParts, taboo: cardParts, mime: cardParts, list: listParts, wolf: wolfParts, lie: lieParts, bomb: bombParts };

const mots = (n) => n + (n > 1 ? ' cartes trouvées' : ' carte trouvée');
const TALK_REVEAL = {
  spy(msg) {
    const lines = ['Le mot : ' + msg.word + '. ' + listNames(msg.spies) + ' : ' + msg.other + '.'];
    if (!msg.mine) return ['Fin de la manche', lines];
    if (msg.isSpy) return [msg.gain ? (msg.caught ? 'Tu voles la victoire !' : 'Personne ne t’a démasqué !') : 'C’était toi, et ils t’ont eu !', lines];
    return [msg.stolen ? msg.caught + ' a trouvé votre mot !' : msg.caught ? 'Imposteur démasqué !' : 'L’imposteur vous a bien eus !', lines];
  },
  dial: (msg) => (msg.giving ? [msg.gain >= 600 ? 'Quel indice !' : msg.gain ? 'Pas mal, ton indice' : 'Indice difficile…', []] : [msg.value === null ? 'Pas de réponse' : msg.gain === 1000 ? 'En plein dans le mille !' : msg.gain ? 'Pas loin !' : 'À côté…', []]),
  taboo: (msg) => [msg.speaking ? 'Bien joué !' : msg.speaker + ' a fini', [mots(msg.found)]],
  mime: (msg) => [msg.left ? 'Temps écoulé !' : 'Toutes les cartes sont trouvées !', []],
  list: (msg) => ['Lettre ' + msg.letter, []],
  wolf: (msg) => [msg.winners === 'wolf' ? 'Les loups gagnent !' : msg.winners === 'fool' ? 'Le fou gagne !' : 'Le village gagne !', msg.now ? ['À la fin, tu étais : ' + ROLES[msg.now].name] : []],
  lie(msg) {
    const lie = msg.items.findIndex((o) => o.lie);
    const lines = ['Le mensonge : ' + msg.items[lie].text];
    if (msg.isAuthor) { const n = msg.items.filter((o) => !o.lie).flatMap((o) => o.voters).length; return [n ? 'Tu en as piégé ' + n + ' !' : 'Personne n’est tombé dans le piège', lines]; }
    return [msg.vote === null ? 'Pas de réponse' : msg.vote === lie ? 'Bien vu !' : 'Raté…', lines];
  },
  bomb: (msg) => [msg.holding ? 'Boum ! C’est pour toi' : 'Ouf ! C’est ' + msg.holder + ' qui explose', msg.holding ? [] : ['Tu l’as passée ' + msg.passes + ' fois']],
};
