/** Drawing pad of Dessine et devine: a square of 1000 by 1000, sent to the big screen as it is drawn. */

// Same palette and sizes as on the big screen, in src/components/party/PartyBoards.tsx.
const INKS = [['Noir', '#1d1d1f'], ['Rouge', '#e02b2b'], ['Orange', '#ff8a00'], ['Jaune', '#ffd400'], ['Vert', '#1f9d3a'], ['Bleu', '#1769e0'], ['Violet', '#8b3fd9'], ['Marron', '#8a5a2b'], ['Gomme', '#ffffff']];
const ERASER = INKS.length - 1;
const WIDTHS = [['Fin', 8], ['Moyen', 20], ['Épais', 52]];
const pad = { color: 0, size: 1 };

// The server cuts off a phone that sends more than 20 messages per second.
const SEND_EVERY_MS = 100;
/** Below this, a move is only the finger shaking. */
const STEP = 4;

function drawingPad(strokes, disabled) {
  const box = el('div', 'pad');
  const canvas = el('canvas', 'pad-canvas');
  canvas.width = canvas.height = 1000;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Ta feuille de dessin');
  const ctx = canvas.getContext('2d');
  ctx.lineCap = ctx.lineJoin = 'round';
  const mine = strokes.map(s => ({ ...s, points: [...s.points] }));

  const segment = ({ color, size, points }, from) => {
    ctx.strokeStyle = INKS[color][1];
    ctx.lineWidth = WIDTHS[size][1];
    ctx.beginPath();
    ctx.moveTo(points[from], points[from + 1]);
    for (let i = Math.min(from + 2, points.length - 2); i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.stroke();
  };
  const redraw = () => {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 1000, 1000);
    mine.forEach(s => segment(s, 0));
  };
  redraw();

  let current = null;
  let finger = null;
  let sent = 0;
  let timer = null;
  const flush = () => {
    clearTimeout(timer);
    timer = null;
    if (!current || sent >= current.points.length) return;
    const points = current.points.slice(sent);
    wsSend('party_ink', sent ? { op: 'more', points } : { op: 'start', color: current.color, size: current.size, points });
    sent = current.points.length;
  };
  const add = (e) => {
    const r = canvas.getBoundingClientRect();
    const at = (v, start, side) => Math.round(Math.min(1000, Math.max(0, (1000 * (v - start)) / side)));
    const x = at(e.clientX, r.left, r.width);
    const y = at(e.clientY, r.top, r.height);
    const { points } = current;
    if (points.length && Math.hypot(x - points.at(-2), y - points.at(-1)) < STEP) return;
    points.push(x, y);
    segment(current, Math.max(0, points.length - 4));
    timer ??= setTimeout(flush, SEND_EVERY_MS);
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (disabled || finger !== null) return;
    e.preventDefault();
    finger = e.pointerId;
    canvas.setPointerCapture(finger);
    current = { color: pad.color, size: pad.size, points: [] };
    mine.push(current);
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
  box.append(canvas, inks, sizes);
  return box;
}
