// ── State ──────────────────────────────────────────────────────────────────

const state = {
  ws: null,
  pin: '',
  name: '',
  score: 0,
  streak: 0,
  token: null,
  answer: null,
  timerRaf: null,
  revealTimer: null,
  /** Nothing left to reconnect to. */
  over: false,
  /** On the podium: the next game may start in the same room. */
  ended: false,
  /** Arrived on the podium of a game played without this phone. */
  early: false,
  result: null,
  shareText: '',
  buzzer: false,
  buzzed: false,
  clock: null,
  lockTimer: null,
};

const TEAMS = [
  { name: 'Rouges', color: '#ef4444' },
  { name: 'Bleus', color: '#3b82f6' },
  { name: 'Verts', color: '#22c55e' },
  { name: 'Jaunes', color: '#eab308' },
];
// Same order as on the host screen.
const REACTIONS = ['👏', '😂', '😍', '🔥', '😱', '👎'];

// ── Screen routing ──────────────────────────────────────────────────────────

function showScreen(id) {
  // A pending reveal must not cover a screen the host has already moved on to.
  clearTimeout(state.revealTimer);
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById('screen-' + id).classList.add('active');
  if (id !== 'party') letSleep();
}

// ── DOM helpers ─────────────────────────────────────────────────────────────

/** Safe text node — never allows XSS. */
function setText(el, text) {
  el.textContent = text;
}

/** Create an element with a className and optional textContent. */
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

function initials(name) {
  return name.slice(0, 2).toUpperCase();
}

// ── The host's own seat ─────────────────────────────────────────────────────

/** Without a big screen, the host plays in a frame of the host page, which gives the first name: /?pin=123456#siege=Ana */
const seat = window.parent !== window && location.hash.startsWith('#siege=') ? decodeURIComponent(location.hash.slice('#siege='.length)) : '';
const tellHost = (problem) => { if (seat) window.parent.postMessage({ quizeoSeat: problem }, location.origin); };

// ── Join ────────────────────────────────────────────────────────────────────

const inputPin  = document.getElementById('input-pin');
const inputName = document.getElementById('input-name');
const btnJoin   = document.getElementById('btn-join');
const joinError = document.getElementById('join-error');
const inputKeep = document.getElementById('input-keep');
inputKeep.checked = Boolean(profileKey.get());
document.getElementById('profile-link').hidden = !profileKey.get();

function updateJoinBtn() {
  btnJoin.disabled = inputPin.value.length !== 6 || inputName.value.trim().length < 1;
}

inputPin.addEventListener('input', () => { updateJoinBtn(); if (inputPin.value.length === 6) loadGuests(); });
inputName.addEventListener('input', updateJoinBtn);
inputPin.addEventListener('keydown', e => { if (e.key === 'Enter') inputName.focus(); });
inputName.addEventListener('keydown', e => { if (e.key === 'Enter' && !btnJoin.disabled) joinRoom(); });
btnJoin.addEventListener('click', joinRoom);

// First names already used on this phone, latest first.
const NAMES_KEY = 'quizeo:names';
const NAMES_MAX = 6;

function knownNames() {
  try {
    const names = JSON.parse(localStorage.getItem(NAMES_KEY) || '[]');
    return Array.isArray(names) ? names.filter(n => typeof n === 'string') : [];
  } catch { return []; }
}

function rememberName(name) {
  try {
    localStorage.setItem(NAMES_KEY, JSON.stringify([name, ...knownNames().filter(n => n !== name)].slice(0, NAMES_MAX)));
  } catch { /* private browsing */ }
}

/** The big screen knows who came before, even when the code opens in another browser than last time. */
let guests = [];
async function loadGuests() {
  try {
    const res = await fetch('/api/guests?pin=' + inputPin.value);
    guests = res.ok ? await res.json() : [];
  } catch { return; }
  offerNames();
}

function offerNames() {
  const own = knownNames();
  const names = [...new Set([...own, ...guests])];
  if (!inputName.value && own[0]) inputName.value = own[0];
  document.getElementById('known-names').replaceChildren(...names.map(name => {
    const btn = el('button', 'name-btn', name);
    btn.type = 'button';
    btn.addEventListener('click', () => { inputName.value = name; updateJoinBtn(); });
    if (!own.includes(name)) return btn;
    const both = el('span', 'name-own');
    const forget = el('button', 'name-forget', '✕');
    forget.type = 'button';
    forget.setAttribute('aria-label', 'Oublier ' + name);
    forget.addEventListener('click', () => {
      try { localStorage.setItem(NAMES_KEY, JSON.stringify(knownNames().filter(n => n !== name))); } catch { /* private browsing */ }
      guests = guests.filter(n => n !== name);
      if (inputName.value === name) inputName.value = '';
      offerNames();
    });
    both.append(btn, forget);
    return both;
  }));
  updateJoinBtn();
}

function setError(msg) {
  setText(joinError, msg);
  btnJoin.disabled = false;
}

// ── WebSocket ───────────────────────────────────────────────────────────────

function joinRoom() {
  const pin  = inputPin.value.trim();
  const name = inputName.value.trim();
  if (!pin || !name) return;

  state.pin  = pin;
  state.name = name;
  state.over = false;
  state.ended = false;
  state.early = false;
  state.token = loadToken();
  setText(joinError, '');
  btnJoin.disabled = true;

  connect();
}

const tokenKey = () => 'quizeo:' + state.pin + ':' + state.name.toLowerCase();

function loadToken() {
  try { return localStorage.getItem(tokenKey()); } catch { return null; }
}

function saveToken(token) {
  state.token = token;
  try {
    if (token) localStorage.setItem(tokenKey(), token);
    else localStorage.removeItem(tokenKey());
  } catch { /* private browsing: reconnecting still works until the page is closed */ }
}

function connect() {
  const proto  = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const params = new URLSearchParams({ role: 'player', pin: state.pin, name: state.name });
  if (state.token) params.set('token', state.token);
  const ws = new WebSocket(`${proto}//${location.host}/ws?${params}`);
  state.ws = ws;

  ws.addEventListener('message', e => {
    if (state.ws === ws) handleMessage(JSON.parse(e.data));
  });

  ws.addEventListener('close', () => {
    if (state.ws !== ws || state.over) return;
    if (document.getElementById('screen-join').classList.contains('active')) {
      if (!joinError.textContent) setError('Connexion impossible. Réessaie.');
      return;
    }
    if (state.ended || state.early) { setTimeout(connect, 3000); return; }
    showWait('Déconnecté', 'Reconnexion en cours…');
    setTimeout(connect, 2000);
  });
}

// Phones drop the connection while locked: come back as soon as the page is visible.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && state.ws?.readyState === WebSocket.CLOSED && !state.over
      && (state.ended || document.getElementById('screen-wait').classList.contains('active'))) connect();
});

function wsSend(type, payload) {
  if (state.ws?.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify({ type, ...payload }));
  }
}

// ── Message handler ─────────────────────────────────────────────────────────

function handleMessage(msg) {
  switch (msg.type) {
    case 'joined':
      state.name = msg.name;
      state.score = msg.score;
      state.streak = msg.streak;
      state.early = false;
      saveToken(msg.token);
      rememberName(msg.name);
      wsSend('keep_progress', { key: inputKeep.checked ? profileKey.get() || profileKey.create() : null });
      break;
    case 'lobby':
      state.ended = false;
      showLobby();
      break;
    case 'players':
      renderPlayers(msg.players);
      syncScore(msg.players);
      renderTeamPicker(msg);
      boardScores(msg);
      break;
    case 'party_board':
      showBoard(msg.board);
      break;
    case 'reaction':
      floatReaction(msg);
      break;
    case 'party':
      state.ended = false;
      renderParty(msg);
      break;
    case 'party_refused':
      refuseBluff();
      break;
    case 'party_clock':
      bandClock(msg);
      break;
    case 'party_wrong':
      wrongGuess(msg);
      break;
    case 'party_idea':
      fillIdea(msg);
      break;
    case 'evening':
      renderEvening(msg);
      break;
    case 'countdown':
      showCountdown(msg);
      break;
    case 'round_started':
      state.answer = msg.answered ?? null;
      showGame(msg);
      break;
    case 'clock':
      renderClock(msg);
      break;
    case 'jokers':
      renderJokers(msg);
      break;
    case 'answer_revealed':
      showReveal(msg);
      break;
    case 'scoreboard':
      showScoreboard(msg.rankings);
      break;
    case 'game_ended':
      // A phone that comes back finds the podium as it left it.
      if (!state.ended) showFinal(msg);
      state.ended = true;
      break;
    case 'ping':
      wsSend('pong');
      break;
    case 'kicked':
      state.over = true;
      saveToken(null);
      tellHost('kicked');
      showWait('Tu as été exclu', "L'hôte t'a retiré de la partie.");
      break;
    case 'room_closed':
      if (state.over) break;
      state.over = true;
      if (state.ended) break;
      showWait('Partie terminée', "L'hôte a fermé la partie.");
      break;
    case 'host_disconnected':
      if (state.ended) break;
      showWait('Hôte déconnecté', "En attente du retour de l'hôte…");
      break;
    case 'error':
      handleServerError(msg.code);
      break;
  }
}

function handleServerError(code) {
  if (code === 'GAME_OVER') {
    state.early = true;
    showWait('Une partie vient de finir', "Tu entreras dans la prochaine dès que l'hôte la lance.");
    return;
  }
  // The room closed while the podium was on screen: leave it there.
  if (state.ended && code === 'ROOM_NOT_FOUND') { state.over = true; saveToken(null); return; }
  // The next game started without this phone, which was asleep: come in as a latecomer.
  if (state.ended && code === 'REMOVED') { saveToken(null); return; }
  state.ended = false;
  const msgs = {
    ROOM_NOT_FOUND: 'Partie introuvable. Vérifie le code.',
    ROOM_FULL:      'La partie est complète.',
    ROOM_LOCKED:    'Les entrées sont fermées. Demande à l’organisateur.',
    NAME_TAKEN:     'Ce prénom est déjà pris dans cette partie.',
    REMOVED:        "Tu n'es plus dans cette partie. Tu peux la rejoindre à nouveau.",
    RATE_LIMITED:   'Trop de tentatives. Réessaie dans une minute.',
    INVALID_NAME:   'Prénom invalide.',
  };
  if (code === 'REMOVED' || code === 'ROOM_NOT_FOUND') saveToken(null);
  // Put aside while its phone was asleep: nothing to ask, the same person comes back.
  if (seat && code === 'REMOVED') { connect(); return; }
  tellHost(msgs[code] || 'Erreur : ' + code);
  setError(msgs[code] || 'Erreur : ' + code);
  showScreen('join');
}

// ── Lobby ───────────────────────────────────────────────────────────────────

function showLobby() {
  setText(document.getElementById('lobby-name'), state.name);
  setText(document.getElementById('lobby-pin'),  state.pin);
  showScreen('lobby');
}

/** The host may correct a score at any time. */
function syncScore(rankings) {
  const i = rankings.findIndex(p => p.name === state.name);
  if (i < 0) return;
  state.score = rankings[i].score;
  state.streak = rankings[i].streak;
  setText(document.getElementById('game-score'), state.score.toLocaleString('fr') + ' pts');
  setText(document.getElementById('reveal-total'),
    state.score.toLocaleString('fr') + ' pts · ' + (i === 0 ? '1er' : (i + 1) + 'e') + ' sur ' + rankings.length);
}

function renderPlayers(players) {
  const online = players.filter(p => p.connected);
  setText(document.getElementById('lobby-count'), online.length);
  document.getElementById('lobby-players').replaceChildren();
  online.forEach(p => appendLobbyPlayer(p, p.name === state.name));
}

function teamDot(team) {
  const dot = el('span', 'team-dot');
  dot.style.background = TEAMS[team].color;
  return dot;
}

function renderTeamPicker(msg) {
  const mine = msg.players.find(p => p.name === state.name)?.team;
  document.getElementById('team-picker').replaceChildren(...TEAMS.slice(0, msg.options.teams).map((team, i) => {
    const btn = el('button', 'team-btn');
    btn.append(teamDot(i), team.name);
    btn.setAttribute('aria-pressed', String(i === mine));
    btn.addEventListener('click', () => wsSend('choose_team', { team: i }));
    return btn;
  }));
}

function appendLobbyPlayer({ name, team }, isMe) {
  const list = document.getElementById('lobby-players');
  const row  = el('div', 'lobby-player');
  const av   = el('div', 'player-avatar', initials(name));
  const nm   = el('div', 'player-name');
  if (team !== null) nm.appendChild(teamDot(team));
  nm.append(name);
  if (isMe) {
    const tag = el('span', 'player-me', ' (toi)');
    nm.appendChild(tag);
  }
  row.appendChild(av);
  row.appendChild(nm);
  list.appendChild(row);
}

// ── Countdown ───────────────────────────────────────────────────────────────

/** Same rule as finalStretch in src/lib/quiz.ts. */
function finalStretch(round, total) {
  if (total >= 8 && total - round === 3) return '⚠️ Attention, ce sont les 4 dernières chansons !';
  return total > 1 && round === total ? 'Dernière chanson !' : '';
}

function showCountdown({ n, round, total }) {
  const stretch = finalStretch(round, total);
  const label = document.getElementById('countdown-label');
  setText(label, stretch || "C'est parti !");
  label.classList.toggle('stretch', Boolean(stretch));
  const numEl = document.getElementById('countdown-number');
  numEl.style.animation = 'none';
  numEl.offsetHeight; // reflow to restart animation
  numEl.style.animation = '';
  setText(numEl, n);
  showScreen('countdown');
}

// ── Game ────────────────────────────────────────────────────────────────────

function showGame(msg) {
  setText(document.getElementById('game-round'),
    'Manche ' + msg.round + ' / ' + msg.total);
  setText(document.getElementById('game-score'),
    state.score.toLocaleString('fr') + ' pts');

  setText(document.getElementById('options-label'), msg.label || 'Quelle est la réponse ?');

  const grid = document.getElementById('options-grid');
  grid.innerHTML = '';
  msg.options.forEach((opt, i) => {
    const btn = el('button', 'option-btn', opt);
    btn.addEventListener('click', () => submitAnswer(i));
    grid.appendChild(btn);
  });

  document.getElementById('finale-badge').hidden = !msg.finale;
  renderJokers(msg);
  if (state.answer !== null) lockOptions(state.answer);
  state.buzzer = msg.buzzer;
  state.buzzed = false;
  renderClock(msg);
  showScreen('game');
}

// ── Buzzer, pause and lives ─────────────────────────────────────────────────

const buzzer = document.getElementById('buzzer');
const LIVES = 3;

function showLives(id, lives) {
  const box = document.getElementById(id);
  box.hidden = lives == null;
  if (lives == null) return;
  setText(box, lives ? '❤️'.repeat(lives) + '🖤'.repeat(LIVES - lives) : '💀 Éliminé');
  box.setAttribute('aria-label', lives ? lives + ' vie' + (lives > 1 ? 's' : '') : 'Éliminé');
}

/** The clock stops during a pause or while somebody answers aloud. */
function renderClock(msg) {
  clearTimeout(state.lockTimer);
  state.clock = msg;
  const stopped = msg.paused || Boolean(msg.buzz);
  const out = msg.lives === 0;
  const mine = msg.buzz?.name === state.name;
  const locked = msg.locked_ms > 0;
  startTimer(msg.duration_ms, msg.remaining_ms, stopped);
  showLives('game-lives', msg.lives);

  let notice = '';
  if (msg.buzz) notice = mine ? 'À toi ! Dis ta réponse à voix haute.' : msg.buzz.name + ' a buzzé !';
  else if (msg.paused) notice = '⏸ Pause';
  else if (out) notice = 'Tu es éliminé, mais tu peux suivre la partie.';
  else if (state.buzzer && locked) notice = 'Raté ! Tu pourras rebuzzer dans un instant.';
  const box = document.getElementById('game-notice');
  setText(box, notice);
  box.hidden = !notice;

  document.getElementById('options-grid').hidden = state.buzzer;
  document.querySelectorAll('.option-btn').forEach((b, i) => {
    b.disabled = stopped || out || state.answer !== null || msg.hidden.includes(i);
  });
  document.querySelectorAll('.joker-btn').forEach(b => { if (stopped || out) b.disabled = true; });
  if (!stopped && !out && msg.jokers) renderJokers(msg);

  buzzer.hidden = !state.buzzer || out;
  buzzer.disabled = stopped || locked;
  buzzer.classList.toggle('mine', mine);
  if (mine && !state.buzzed) navigator.vibrate?.(150);
  state.buzzed = mine;
  if (state.buzzer && locked && !stopped) {
    state.lockTimer = setTimeout(() => renderClock({ ...msg, locked_ms: 0, remaining_ms: Math.max(0, msg.remaining_ms - msg.locked_ms) }), msg.locked_ms);
  }
}

// On touch, not on release: every millisecond counts.
buzzer.addEventListener('pointerdown', () => { if (!buzzer.disabled) wsSend('buzz'); });
buzzer.addEventListener('click', e => { if (e.detail === 0) wsSend('buzz'); }); // keyboard

// ── Jokers ──────────────────────────────────────────────────────────────────

function renderJokers({ jokers, hidden, doubled }) {
  document.querySelectorAll('.option-btn').forEach((b, i) => {
    if (!hidden.includes(i)) return;
    b.disabled = true;
    b.classList.add('hidden-by-joker');
  });
  const joker = (kind, label, active) => {
    const btn = el('button', 'joker-btn', label);
    btn.disabled = !jokers[kind] || state.answer !== null;
    btn.setAttribute('aria-pressed', String(active));
    btn.addEventListener('click', () => { btn.disabled = true; wsSend('use_joker', { kind }); });
    return btn;
  };
  document.getElementById('jokers').replaceChildren(...(jokers ? [
    joker('fifty', '✂️ 50/50', hidden.length > 0),
    joker('double', '🚀 Points doublés', doubled),
  ] : []));
}

function lockOptions(index) {
  document.querySelectorAll('.joker-btn').forEach(b => { b.disabled = true; });
  document.querySelectorAll('.option-btn').forEach((b, i) => {
    b.disabled = true;
    b.classList.add(i === index ? 'selected' : 'dim');
  });
}

function submitAnswer(index) {
  if (state.answer !== null) return;
  state.answer = index;
  lockOptions(index);
  wsSend('submit_answer', { choice_index: index });
}

// ── Timer ───────────────────────────────────────────────────────────────────

function startTimer(durationMs, remainingMs, stopped) {
  cancelAnimationFrame(state.timerRaf);
  const bar   = document.getElementById('timer-bar');
  const start = Date.now() - (durationMs - remainingMs);
  bar.classList.remove('urgent');
  bar.style.transform = 'scaleX(' + remainingMs / durationMs + ')';
  if (stopped) return;

  function tick() {
    const ratio = Math.max(0, 1 - (Date.now() - start) / durationMs);
    bar.style.transform = 'scaleX(' + ratio + ')';
    if (ratio < 0.2) bar.classList.add('urgent');
    if (ratio > 0) state.timerRaf = requestAnimationFrame(tick);
  }
  state.timerRaf = requestAnimationFrame(tick);
}

// ── Reveal ──────────────────────────────────────────────────────────────────

function showReveal(msg) {
  cancelAnimationFrame(state.timerRaf);
  clearTimeout(state.lockTimer);
  buzzer.disabled = true;

  // Colour the option buttons before switching screens
  document.querySelectorAll('.option-btn').forEach((btn, i) => {
    btn.disabled = true;
    btn.classList.remove('selected', 'dim');
    if (i === msg.correct_index) {
      btn.classList.add('correct');
    } else if (i === state.answer && state.answer !== msg.correct_index) {
      btn.classList.add('wrong');
    } else {
      btn.classList.add('dim');
    }
  });

  const me      = (msg.deltas || []).find(d => d.name === state.name);
  const correct = me?.correct ?? false;
  const delta   = me?.delta   ?? 0;

  const myself  = msg.rankings.find(r => r.name === state.name);
  const lives   = myself?.lives ?? null;
  const justOut = msg.out.includes(state.name);
  const winner  = msg.buzzer ? msg.deltas.find(d => d.correct)?.name : null;
  // Neither right nor wrong: already out, or did not buzz.
  const watched = !me?.tried;
  syncScore(msg.rankings);

  clearTimeout(state.revealTimer);
  state.revealTimer = setTimeout(() => {
    setText(document.getElementById('reveal-icon'),  correct ? '🎉' : justOut ? '💀' : watched ? '🎵' : '😔');
    const titleEl = document.getElementById('reveal-title');
    setText(titleEl, correct ? 'Bonne réponse !' : justOut ? 'Tu es éliminé !'
      : !watched ? 'Raté…' : !msg.buzzer ? 'Manche terminée' : winner ? winner + ' a trouvé !' : 'Personne n’a trouvé');
    titleEl.className = 'reveal-title ' + (correct ? 'correct' : watched ? '' : 'wrong');

    const deltaEl = document.getElementById('reveal-delta');
    setText(deltaEl, correct ? '+' + delta.toLocaleString('fr') : '+0');
    deltaEl.className = 'reveal-delta ' + (delta > 0 ? 'positive' : 'zero');
    deltaEl.hidden = watched;
    showLives('reveal-lives', justOut ? null : lives);

    const streakBadge = document.getElementById('streak-badge');
    if (correct && state.streak >= 2) {
      setText(document.getElementById('streak-count'), state.streak);
      streakBadge.classList.add('visible');
    } else {
      streakBadge.classList.remove('visible');
    }

    const jibe = document.getElementById('reveal-jibe');
    setText(jibe, msg.jibe || '');
    jibe.hidden = !msg.jibe;
    const screen = document.getElementById('screen-reveal');
    screen.classList.toggle('good', correct);
    screen.classList.toggle('bad', !correct && !watched);
    navigator.vibrate?.(correct ? [60, 40, 60] : watched ? 0 : 200);

    resetReport();
    if (correct) spawnConfetti();
    showScreen('reveal');
  }, 800);
}

// ── Reactions and reports ───────────────────────────────────────────────────

document.querySelectorAll('.reactions').forEach(bar => {
  REACTIONS.forEach((emoji, i) => {
    const btn = el('button', 'reaction-btn', emoji);
    btn.setAttribute('aria-label', 'Envoyer ' + emoji);
    btn.addEventListener('click', () => wsSend('react', { emoji: i }));
    bar.appendChild(btn);
  });
});

const reportBtn = document.getElementById('report-btn');
const reportChoices = document.getElementById('report-choices');

function resetReport() {
  setText(reportBtn, 'Signaler une erreur');
  reportBtn.disabled = false;
  reportBtn.hidden = false;
  reportChoices.hidden = true;
}
reportBtn.addEventListener('click', () => { reportBtn.hidden = true; reportChoices.hidden = false; });
[['answer', 'Mauvaise réponse'], ['film', 'Mauvais film ou série'], ['sound', 'Problème de son'], ['other', 'Autre']].forEach(([kind, label]) => {
  const btn = el('button', 'small-btn', label);
  btn.addEventListener('click', () => {
    wsSend('report', { kind });
    resetReport();
    setText(reportBtn, 'Merci, c’est signalé');
    reportBtn.disabled = true;
  });
  reportChoices.appendChild(btn);
});

const shareBtn = document.getElementById('share-btn');
shareBtn.addEventListener('click', () => shareText(state.shareText, shareBtn));

const shareImageBtn = document.getElementById('share-image-btn');
shareImageBtn.addEventListener('click', () => shareResult(state.result, shareImageBtn));

function spawnConfetti() {
  const colors = ['#ffd23f', '#1fd1c1', '#ffffff', '#ff8fb8', '#ff9f1c'];
  for (let i = 0; i < 28; i++) {
    const bit = el('i', 'confetti');
    bit.style.left = (i * 61.8) % 100 + '%';
    bit.style.background = colors[i % colors.length];
    bit.style.animationDelay = (i * 7) % 10 / 14 + 's';
    document.body.appendChild(bit);
    setTimeout(() => bit.remove(), 3400);
  }
}

// ── Scoreboard ──────────────────────────────────────────────────────────────

const RANK_EMOJI  = ['🥇', '🥈', '🥉'];
const RANK_CLASS  = ['gold', 'silver', 'bronze'];

function buildScoreRow(r, i, delay) {
  const isMe = r.name === state.name;
  const row  = el('div', 'score-row' + (isMe ? ' me' : ''));
  row.style.animationDelay = (delay || i * 0.05) + 's';

  const rank = el('div', 'score-rank ' + (RANK_CLASS[i] || ''),
    i < 3 ? RANK_EMOJI[i] : String(r.rank || i + 1));
  const name = el('div', 'score-name', r.name);
  if (isMe) name.appendChild(el('span', 'score-me-tag', ' ✦'));
  if (r.lives != null) name.appendChild(el('div', 'score-lives', r.lives ? '❤️'.repeat(r.lives) : 'Éliminé à la manche ' + r.out));
  const pts  = el('div', 'score-pts', r.score.toLocaleString('fr') + ' pts');

  row.appendChild(rank);
  row.appendChild(name);
  row.appendChild(pts);
  return row;
}

/** The first ten, then this player's own place when it is further down. */
function fillRanking(id, rankings) {
  const rows = rankings.slice(0, 10).map((r, i) => buildScoreRow(r, i));
  const mine = rankings.findIndex(r => r.name === state.name);
  if (mine >= 10) rows.push(buildScoreRow(rankings[mine], mine, 0.5));
  document.getElementById(id).replaceChildren(...rows);
}

function showScoreboard(rankings) {
  fillRanking('scoreboard-list', rankings);
  showScreen('scoreboard');
}

// ── Final ────────────────────────────────────────────────────────────────────

/** Same words on the big screen, in src/components/network/NetworkFinal.tsx. */
const teamWord = ({ score, best }) => (!best ? 'Merci les artistes !' : score >= best * 0.7 ? 'Vous lisez dans les pensées !' : score >= best * 0.35 ? 'Quelle belle équipe !' : 'Chacun ses idées, et c’est très bien !');

function showFinal({ rankings, teams, theme, together }) {
  const rank = rankings.findIndex(r => r.name === state.name) + 1;
  const mine = rankings[rank - 1];
  if (mine) {
    state.shareText = 'Quizeo' + (['Le Bluff', 'Qui de nous ?', 'Dessine et devine', 'Le bon chiffre', 'Photo mystère', 'Tous ensemble', 'Le téléphone dessiné', 'Le grand écran vivant', 'L’orchestre', 'Synchro'].includes(theme) ? ', ' + theme : ', blind test') + ' : ' + (rank === 1 ? '1er' : rank + 'e') + ' sur ' + rankings.length
      + ' avec ' + mine.score.toLocaleString('fr') + ' pts !';
    state.result = {
      headline: mine.name + (rank === 1 ? ' gagne la partie !' : ' termine ' + rank + 'e sur ' + rankings.length),
      detail: [theme, mine.score.toLocaleString('fr') + ' pts'].filter(Boolean).join(' · '),
      players: rankings, me: mine.name, text: state.shareText,
    };
  }
  // In Synchro only teams score: ranking their members would make no sense.
  const teamsOnly = teams.length > 0 && rankings.every(r => r.score === teams.find(t => t.id === r.team)?.score);
  const won = mine && teams.length > 0 && mine.score === teams[0].score;
  const alone = Boolean(together) || teamsOnly;
  setText(document.getElementById('final-place'), teamsOnly ? (won ? 'Ton équipe a gagné !' : 'Bien joué, la revanche vous attend !') : together ? teamWord(together) + (together.best ? ' ' + together.score.toLocaleString('fr') + ' points ensemble' : '') : mine ? 'Tu termines ' + (rank === 1 ? '1er' : rank + 'e') + ' sur ' + rankings.length : '');
  shareBtn.hidden = !mine || alone;
  shareImageBtn.hidden = !mine || alone;
  document.getElementById('podium').hidden = alone;
  document.getElementById('final-list').hidden = alone;
  document.getElementById('final-profile').hidden = !(inputKeep.checked && profileKey.get());
  document.getElementById('final-teams').replaceChildren(...teams.filter(t => t.size > 0).map((t, i) => {
    const row = el('div', 'score-row' + (mine?.team === t.id ? ' me' : ''));
    const name = el('div', 'score-name');
    name.append(teamDot(t.id), 'Équipe des ' + TEAMS[t.id].name);
    row.append(el('div', 'score-rank', RANK_EMOJI[i] || String(i + 1)), name, el('div', 'score-pts', t.score.toLocaleString('fr') + ' pts'));
    return row;
  }));

  buildPodium(rankings.slice(0, 3));

  fillRanking('final-list', rankings);

  showScreen('final');
}

function buildPodium(top3) {
  // Display order: 2nd | 1st | 3rd
  const slots = [
    { player: top3[1], cls: 'second', emoji: '🥈' },
    { player: top3[0], cls: 'first',  emoji: '🥇' },
    { player: top3[2], cls: 'third',  emoji: '🥉' },
  ];

  const podium = document.getElementById('podium');
  podium.innerHTML = '';

  slots.forEach(({ player, cls, emoji }) => {
    if (!player) return;
    const slot  = el('div', 'podium-slot ' + cls);
    const av    = el('div', 'podium-avatar', initials(player.name));
    const name  = el('div', 'podium-name',  player.name);
    const score = el('div', 'podium-score', player.score.toLocaleString('fr') + ' pts');
    const bar   = el('div', 'podium-bar',   emoji);
    slot.appendChild(av);
    slot.appendChild(name);
    slot.appendChild(score);
    slot.appendChild(bar);
    podium.appendChild(slot);
  });
}

// ── Wait ─────────────────────────────────────────────────────────────────────

function showWait(title, sub) {
  setText(document.getElementById('wait-title'), title);
  setText(document.getElementById('wait-sub'),   sub || '');
  showScreen('wait');
}

// ── QR code link: /?pin=123456 ──────────────────────────────────────────────

const linkedPin = new URLSearchParams(location.search).get('pin');
if (/^\d{6}$/.test(linkedPin || '')) {
  inputPin.value = linkedPin;
  // Whoever scanned the code is invited.
  document.getElementById('invite').hidden = true;
  document.getElementById('see-demo').hidden = true;
}
offerNames();
if (seat) {
  document.getElementById('join-error').textContent = '';
  inputName.value = seat;
  showWait('Connexion…');
  joinRoom();
} else if (inputPin.value) loadGuests();
