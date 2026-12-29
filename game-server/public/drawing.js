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

function sheet(label, tall = 1000) {
  const canvas = el('canvas', 'pad-canvas');
  canvas.width = 1000;
  canvas.height = tall;
  canvas.style.aspectRatio = 1000 / tall;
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

/** What is chosen in the help, kept when the screen is drawn again: `open`, `guide` to trace over, `part` about to be placed. */
const padHelp = {};
const resetHelp = () => Object.assign(padHelp, { open: false, guide: null, part: null });

/**
 * `done`: text of a last button, once something is drawn, and what it does. `models`: drawings offered to those who cannot draw.
 * With models only, `tall`: height of a sheet that is not a square, and `marks`: where the drawing meets the next one.
 */
function drawingPad(strokes, disabled, done, models, { tall = 1000, marks = {} } = {}) {
  const box = el('div', 'pad');
  const { canvas, segment, show } = sheet('Ta feuille de dessin', tall);
  const mine = strokes.map(s => ({ ...s, points: [...s.points] }));
  const finish = done && partyButton('btn-primary party-btn', done.text, () => { if (current) return; finish.disabled = true; resetHelp(); done.onClick(); });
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
    const at = (v, start, side, most) => Math.round(Math.min(most, Math.max(0, (most * (v - start)) / side)));
    const x = at(e.clientX, r.left, r.width, 1000);
    const y = at(e.clientY, r.top, r.height, tall);
    const { points } = current;
    if (points.length && Math.hypot(x - points.at(-2), y - points.at(-1)) < STEP) return;
    if (room <= 0) { showFull(); return; }
    room -= 1;
    points.push(x, y);
    segment(current, Math.max(0, points.length - 4));
    timer ??= setTimeout(flush, SEND_EVERY_MS);
  };
  /** Adds ready-made strokes in one go, as one thing to undo. */
  const stamp = (shapes) => {
    if (disabled || current) return;
    const added = shapes.map((s, i) => ({ ...s, ...(i ? { joined: true } : {}) }));
    if (used() + added.reduce((n, s) => n + s.points.length / 2, 0) > MAX_POINTS || mine.length + added.length > MAX_STROKES) { full.hidden = false; return; }
    mine.push(...added);
    redraw();
    wsSend('party_ink', { op: 'stamp', strokes: shapes });
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (disabled || finger !== null) return;
    e.preventDefault();
    if (models && padHelp.part) {
      const r = canvas.getBoundingClientRect();
      stamp(placePart(padHelp.part, (1000 * (e.clientX - r.left)) / r.width, (tall * (e.clientY - r.top)) / r.height, penInk()));
      return;
    }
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
  const undo = partyButton('small-btn', 'Annuler', () => { if (current || !mine.length) return; while (mine.pop().joined); redraw(); wsSend('party_ink', { op: 'undo' }); });
  const clear = partyButton('small-btn', 'Effacer', () => { if (current || !mine.length) return; mine.length = 0; redraw(); wsSend('party_ink', { op: 'clear' }); });
  sizes.append(undo, clear);
  if (models) {
    const [holder, help] = helpParts(canvas, models, disabled, stamp);
    for (const [side, mark] of Object.entries(marks)) {
      if (!mark) continue;
      const notch = el('i', '');
      Object.assign(notch.style, { [side]: 0, left: mark[0] / 10 + '%', width: (mark[1] - mark[0]) / 10 + '%' });
      holder.append(notch);
    }
    box.append(holder, help, full, inks, sizes);
  }
  else box.append(canvas, full, inks, sizes);
  if (finish) box.append(finish);
  return box;
}

const penInk = () => (pad.color === ERASER ? 0 : pad.color);

/** The sheet, with a model to trace over it, and the help under it. */
function helpParts(canvas, models, disabled, stamp) {
  const holder = el('div', 'pad-sheet');
  const guide = el('canvas', 'pad-guide');
  guide.width = 1000;
  guide.height = canvas.height;
  guide.setAttribute('aria-hidden', 'true');
  holder.append(canvas, guide);
  const help = el('div', 'pad-help');

  const paintOn = (target, strokes, zoom = 1) => {
    const ctx = target.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, target.width, target.height);
    const scale = (target.width / 1000) * zoom;
    ctx.setTransform(scale, 0, 0, scale, 500 * (target.width / 1000 - scale), 500 * (target.width / 1000 - scale));
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const { color, size, points } of strokes) {
      ctx.strokeStyle = INKS[color][1];
      ctx.lineWidth = WIDTHS[size][1] * (target === guide ? 1 : 1.6 / zoom);
      ctx.beginPath();
      ctx.moveTo(points[0], points[1]);
      for (let i = points.length > 2 ? 2 : 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
      ctx.stroke();
    }
  };
  const card = (name, strokes, pressed, onClick, zoom) => {
    const btn = partyButton('pad-model', '', onClick);
    const picture = el('canvas');
    picture.width = 220;
    picture.height = zoom ? 220 : (220 * canvas.height) / 1000;
    picture.style.aspectRatio = picture.width / picture.height;
    paintOn(picture, strokes, zoom);
    btn.append(picture, el('span', '', name));
    if (pressed !== null) btn.setAttribute('aria-pressed', pressed);
    btn.disabled = disabled;
    return btn;
  };
  const small = (text, pressed, onClick) => {
    const btn = partyButton('small-btn', text, onClick);
    if (pressed !== null) btn.setAttribute('aria-pressed', pressed);
    btn.disabled = disabled;
    return btn;
  };
  // What was chosen goes on the sheet: it must be in sight.
  const change = (what) => { Object.assign(padHelp, what); draw(); if (what.guide || what.part) holder.scrollIntoView({ block: 'nearest' }); };
  function draw() {
    const model = models.find(m => m.name === padHelp.guide);
    guide.hidden = !model;
    if (model) paintOn(guide, model.strokes(0));
    const toggle = small(padHelp.open ? 'Fermer l’aide' : 'Aide-moi à dessiner', null, () => change(padHelp.open ? { open: false, part: null } : { open: true }));
    toggle.setAttribute('aria-expanded', Boolean(padHelp.open));
    help.replaceChildren(toggle);
    if (!padHelp.open) return;
    const cards = el('div', 'pad-models');
    cards.append(...models.map(m => card(m.name, m.strokes(0), m === model, () => change({ guide: m === model ? null : m.name, part: null }))));
    help.append(el('p', '', model ? 'Repasse sur les traits gris, ou pose le dessin tout fait.' : 'Choisis un modèle.'), cards);
    if (model) help.append(small('Le poser tout fait', null, () => { stamp(model.strokes(penInk())); change({ guide: null }); }));
    const parts = el('div', 'pad-models');
    parts.append(...Object.entries(PARTS_TO_ADD).map(([name, part]) => card(name, part(500, 500, 0), padHelp.part === name, () => change({ part: padHelp.part === name ? null : name }), 1.7)));
    help.append(el('p', '', padHelp.part ? 'Touche ta feuille pour poser : ' + padHelp.part.toLowerCase() + '. Touche encore l’image pour redessiner.' : 'Ajoute des détails.'), parts);
  }
  draw();
  return [holder, help];
}
