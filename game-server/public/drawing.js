/** Drawing pad of the games where people draw: a square of 1000 by 1000, sent as it is drawn. */

// Same palette and sizes as on the big screen, in src/components/party/strokes.ts.
const INKS = [['Noir', '#1d1d1f'], ['Rouge', '#e02b2b'], ['Orange', '#ff8a00'], ['Jaune', '#ffd400'], ['Vert', '#1f9d3a'], ['Bleu', '#1769e0'], ['Violet', '#8b3fd9'], ['Marron', '#8a5a2b'], ['Gomme', '#ffffff']];
const ERASER = INKS.length - 1;
const WIDTHS = [['Fin', 8], ['Moyen', 20], ['Épais', 52]];
const pad = { color: 0, size: 1 };

// The server cuts off a phone that sends more than 20 messages per second.
const SEND_EVERY_MS = 100;
/** Below this, a move is only the finger shaking. */
const STEP = 4;
// Same as in game-server/lib/party/sheet.js: what the server refuses must not be shown here.
const MAX_POINTS = 12_000;
const MAX_STROKES = 600;

function sheet(label) {
  const canvas = el('canvas', 'pad-canvas');
  canvas.width = canvas.height = 1000;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  const ctx = canvas.getContext('2d');
  ctx.lineCap = ctx.lineJoin = 'round';

  const segment = ({ color, size, points }, from) => {
    ctx.strokeStyle = INKS[color][1];
    ctx.lineWidth = WIDTHS[size][1];
    ctx.beginPath();
    ctx.moveTo(points[from], points[from + 1]);
    for (let i = Math.min(from + 2, points.length - 2); i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.stroke();
  };
  const show = (strokes) => {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 1000, 1000);
    strokes.forEach(s => segment(s, 0));
  };
  return { canvas, segment, show };
}

function drawingView(strokes) {
  const { canvas, show } = sheet('Le dessin à décrire');
  canvas.classList.add('pad-view');
  show(strokes);
  return canvas;
}

/** `done`: text of a last button, once something is drawn, and what it does. */
function drawingPad(strokes, disabled, done) {
  const box = el('div', 'pad');
  const { canvas, segment, show } = sheet('Ta feuille de dessin');
  const mine = strokes.map(s => ({ ...s, points: [...s.points] }));
  const finish = done && partyButton('btn-primary party-btn', done.text, () => { if (current) return; finish.disabled = true; done.onClick(); });
  const sync = () => { if (finish) finish.disabled = disabled || !mine.length; };
  const redraw = () => { show(mine); sync(); showFull(); };

  const used = () => mine.reduce((n, s) => n + s.points.length / 2, 0);
  const full = el('p', 'pad-full', 'Ta feuille est pleine : efface un trait pour continuer.');
  const showFull = () => { full.hidden = used() < MAX_POINTS && mine.length < MAX_STROKES; };

  let current = null;
  let finger = null;
  let sent = 0;
  let room = 0;
  let timer = null;
  const flush = () => {
    clearTimeout(timer);
    timer = null;
    if (!current || sent >= current.points.length) return;
    const points = current.points.slice(sent);
    wsSend('party_ink', sent ? { op: 'more', points } : { op: 'start', color: current.color, size: current.size, points });
    sent = current.points.length;
  };
  redraw();
  const add = (e) => {
    const r = canvas.getBoundingClientRect();
    const at = (v, start, side) => Math.round(Math.min(1000, Math.max(0, (1000 * (v - start)) / side)));
    const x = at(e.clientX, r.left, r.width);
    const y = at(e.clientY, r.top, r.height);
    const { points } = current;
    if (points.length && Math.hypot(x - points.at(-2), y - points.at(-1)) < STEP) return;
    if (room <= 0) { showFull(); return; }
    room -= 1;
    points.push(x, y);
    segment(current, Math.max(0, points.length - 4));
    timer ??= setTimeout(flush, SEND_EVERY_MS);
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (disabled || finger !== null) return;
    e.preventDefault();
    room = MAX_POINTS - used();
    if (room <= 0 || mine.length >= MAX_STROKES) { showFull(); return; }
    finger = e.pointerId;
    canvas.setPointerCapture(finger);
    current = { color: pad.color, size: pad.size, points: [] };
    mine.push(current);
    sync();
    sent = 0;
    add(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger) return;
    const moves = e.getCoalescedEvents?.() ?? [];
    (moves.length ? moves : [e]).forEach(add);
  });
  const lift = (e) => {
    if (e.pointerId !== finger) return;
    if (e.type === 'pointerup') add(e);
    flush();
    finger = current = null;
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);

  const inks = el('div', 'pad-inks');
  const sizes = el('div', 'pad-tools');
  const press = (group, chosen) => [...group.querySelectorAll('[aria-pressed]')].forEach((b, i) => b.setAttribute('aria-pressed', i === chosen));
  INKS.forEach(([name, value], i) => {
    const btn = partyButton('pad-ink' + (i === ERASER ? ' pad-eraser' : ''), i === ERASER ? name : '', () => { pad.color = i; press(inks, i); });
    btn.setAttribute('aria-label', name);
    btn.setAttribute('aria-pressed', i === pad.color);
    btn.style.background = value;
    inks.append(btn);
  });
  WIDTHS.forEach(([name], i) => {
    const btn = partyButton('small-btn', name, () => { pad.size = i; press(sizes, i); });
    btn.setAttribute('aria-pressed', i === pad.size);
    sizes.append(btn);
  });
  const undo = partyButton('small-btn', 'Annuler', () => { if (current || !mine.length) return; mine.pop(); redraw(); wsSend('party_ink', { op: 'undo' }); });
  const clear = partyButton('small-btn', 'Effacer', () => { if (current || !mine.length) return; mine.length = 0; redraw(); wsSend('party_ink', { op: 'clear' }); });
  sizes.append(undo, clear);
  box.append(canvas, full, inks, sizes);
  if (finish) box.append(finish);
  return box;
}
