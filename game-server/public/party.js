/** Le Bluff and Qui de nous ? on the phone, and this player's evening. Loaded before player.js, whose `state` and helpers it uses once running. */

const partyBox = document.getElementById('party');
const PARTY_RULES = {
  bluff: ['Une question insolite s’affiche.', 'Invente une fausse réponse crédible.', 'Trouve la vraie, et marque aussi si on croit la tienne.'],
  who: ['Une question s’affiche sur ton téléphone.', 'Vote en secret pour quelqu’un, même pour toi.', 'Tu marques si tu as voté comme le plus grand nombre.'],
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

function bluffForm(msg) {
  const form = el('form', 'party-form');
  const label = el('label', '', 'Ta fausse réponse');
  const input = el('input', 'join-input');
  label.htmlFor = input.id = 'party-bluff';
  Object.assign(input, { type: 'text', maxLength: 40, autocomplete: 'off', value: partyState.draft, disabled: msg.paused });
  const error = el('p', 'join-error', partyState.error);
  error.id = 'party-error';
  error.setAttribute('role', 'alert');
  const send = el('button', 'btn-primary party-btn', 'Envoyer');
  const sync = () => { send.disabled = msg.paused || !input.value.trim(); };
  input.addEventListener('input', () => { partyState.draft = input.value; setText(error, ''); partyState.error = ''; sync(); });
  form.addEventListener('submit', (e) => { e.preventDefault(); if (!send.disabled) wsSend('party_bluff', { text: input.value }); });
  const idea = partyButton('small-btn', 'Donne-moi une idée', () => wsSend('party_idea'));
  idea.disabled = msg.paused;
  sync();
  form.append(label, input, error, send, idea);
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

const revealDelay = (msg) => (msg.game === 'bluff' ? msg.options.length : 1) * 450;

function partyReveal(msg) {
  const box = el('div', 'party-result');
  // The big screen shows the bluffs one by one: do not spoil its ending.
  box.style.animationDelay = revealDelay(msg) + 'ms';
  const lines = [];
  let title;
  if (msg.game === 'bluff') {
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
  if (msg.playing) box.append(el('p', 'party-gain', '+' + msg.gain.toLocaleString('fr')));
  box.append(...lines.map(l => el('p', '', l)));
  return box;
}

function renderParty(msg) {
  cancelAnimationFrame(partyState.raf);
  if (partyState.round !== msg.round) Object.assign(partyState, { round: msg.round, draft: '', error: '' });
  // Whoever is typing must not lose the keyboard when the screen is drawn again.
  const typing = document.activeElement?.id === 'party-bluff';
  const step = msg.round + msg.stage;
  state.score = msg.score;
  const screen = document.getElementById('screen-party');
  screen.dataset.game = msg.game;
  const answered = msg.stage === 'write' ? msg.bluff !== null : msg.vote !== null;

  const head = el('div', 'game-header');
  head.append(el('div', 'game-round', msg.name + (msg.round ? ' · ' + msg.round + ' / ' + msg.total : '')), el('div', 'game-score-badge', points(msg.score)));
  const parts = [head, partyTimer(msg)];

  if (msg.stage === 'intro') {
    const rules = el('ol', 'party-rules');
    rules.append(...PARTY_RULES[msg.game].map(r => el('li', '', r)));
    parts.push(el('h1', 'party-name', msg.name), rules);
    if (msg.playing) parts.push(msg.ready ? el('p', 'party-note', 'C’est noté, on attend les autres') : partyButton('btn-primary party-btn', 'Je suis prêt', () => wsSend('party_ready')));
  } else {
    parts.push(el('h1', 'party-question', msg.question));
    if (msg.stage === 'reveal') parts.push(partyReveal(msg));
    else if (!msg.playing) parts.push(el('p', 'party-note', 'Le jeu est complet : regarde le grand écran.'));
    else if (msg.stage === 'write') parts.push(answered ? el('p', 'party-note', '« ' + msg.bluff + ' » : bien joué, on attend les autres') : bluffForm(msg));
    else {
      parts.push(el('p', 'party-hint', answered ? 'C’est noté, on attend les autres' : msg.game === 'who' ? 'Ton vote reste secret' : 'Laquelle est la vraie ?'), partyChoices(msg));
    }
  }
  if (msg.paused) parts.splice(2, 0, el('p', 'party-note', 'Pause'));
  partyBox.replaceChildren(...parts);
  document.getElementById('party-reactions').hidden = msg.stage !== 'reveal';
  if (typing) document.getElementById('party-bluff')?.focus();
  if (step !== partyState.stage) {
    partyState.stage = step;
    screen.scrollTop = 0;
    if (msg.stage === 'reveal' && msg.gain > 0) setTimeout(() => { spawnConfetti(); navigator.vibrate?.([60, 40, 60]); }, revealDelay(msg));
    else navigator.vibrate?.(80);
  }
  showScreen('party');
}

function refuseBluff() {
  partyState.error = 'C’est la vraie réponse, ou presque ! Invente autre chose.';
  const error = document.getElementById('party-error');
  if (error) setText(error, partyState.error);
  document.getElementById('party-bluff')?.select();
}

function fillIdea({ text }) {
  const input = document.getElementById('party-bluff');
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
    box.replaceChildren(el('h2', '', 'Ta soirée'), figures, list);
  });
}
