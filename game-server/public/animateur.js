/**
 * Controls of the host, on their own phone. The game code and the key are after
 * the "#", which browsers never send in requests nor in the Referer.
 */
const [pin, key] = location.hash.slice(1).split('.');
const byId = (id) => document.getElementById(id);
const STEP = 500;
let ws;
let over = false;
let paused = false;

const send = (type, payload) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type, ...payload })); };

function status(text) {
  byId('status').textContent = text;
  byId('status').hidden = !text;
  byId('game').hidden = Boolean(text);
}

function stop(text) {
  over = true;
  status(text);
}

function playerRow(p, i) {
  const row = document.createElement('li');
  const name = document.createElement('span');
  const detail = document.createElement('small');
  name.textContent = `${i + 1}. ${p.name}`;
  detail.textContent = `${p.score.toLocaleString('fr')} pts${p.lives == null ? '' : p.lives ? ` · ${'❤️'.repeat(p.lives)}` : ' · éliminé'}`;
  name.append(detail);
  row.append(name, ...[-STEP, STEP].map((delta) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = delta > 0 ? `+${delta}` : `−${-delta}`;
    button.setAttribute('aria-label', `${delta > 0 ? 'Ajouter' : 'Retirer'} ${STEP} points à ${p.name}`);
    button.addEventListener('click', () => send('adjust_score', { name: p.name, delta }));
    return button;
  }));
  return row;
}

function render(msg) {
  if (msg.phase === 'lobby') { status('Prêt ! Lance la partie depuis le grand écran. La réponse s’affichera ici.'); return; }
  if (msg.phase === 'party') { status('Ce jeu se pilote depuis le grand écran. Garde cette page ouverte pour le prochain blind test.'); return; }
  if (msg.phase === 'final') { status('Partie terminée, bravo ! Garde cette page ouverte pour animer la prochaine.'); return; }
  status('');
  paused = msg.paused;
  const playing = msg.phase === 'playing';
  const revealed = msg.phase === 'reveal';
  byId('round').textContent = `Manche ${msg.round} / ${msg.total}`;
  byId('label').textContent = msg.label || 'La chanson suivante arrive…';
  byId('answer').textContent = msg.answer;
  byId('song').textContent = msg.track ? [msg.track.title, msg.track.artist, msg.track.film].filter((x) => x && x !== msg.answer).join(' · ') : '';
  byId('buzz-box').hidden = !msg.buzz;
  byId('buzz').textContent = msg.buzz ? `🔔 ${msg.buzz} répond` : '';
  byId('controls').hidden = !playing && !revealed;
  byId('pause').textContent = paused ? '▶ Reprendre' : '⏸ Pause';
  byId('skip').hidden = !playing;
  byId('reveal').hidden = !playing;
  byId('next').hidden = !revealed;
  byId('next').textContent = msg.over ? 'Voir le podium' : 'Manche suivante';
  byId('players').replaceChildren(...msg.players.map(playerRow));
}

const ON = {
  remote_state: render,
  ping: () => send('pong'),
  replaced: () => stop('Un autre téléphone anime maintenant la partie.'),
  room_closed: () => stop('La partie est fermée.'),
  error: ({ code }) => stop(code === 'RATE_LIMITED' ? 'Trop de tentatives. Réessaie dans une minute.' : 'Partie introuvable. Scanne à nouveau le QR code.'),
};

function connect() {
  const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/ws?${new URLSearchParams({ role: 'remote', pin: pin ?? '', key: key ?? '' })}`);
  ws = socket;
  socket.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data);
    if (ws === socket && !over) ON[msg.type]?.(msg);
  });
  socket.addEventListener('close', () => {
    if (ws !== socket || over) return;
    status('Reconnexion…');
    setTimeout(connect, 2000);
  });
}

byId('right').addEventListener('click', () => send('judge', { correct: true }));
byId('wrong').addEventListener('click', () => send('judge', { correct: false }));
byId('pause').addEventListener('click', () => send(paused ? 'resume' : 'pause'));
byId('skip').addEventListener('click', () => send('skip_round'));
byId('reveal').addEventListener('click', () => send('reveal_answer'));
byId('next').addEventListener('click', () => send('next_round'));
connect();
