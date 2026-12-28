/** L'orchestre on the phone: notes fall on a line, one big button plays them. Sounds come from the phone itself. */

const NOTE_COLOURS = ['#e02b2b', '#ff8a00', '#ffd400', '#1f9d3a', '#1fd1c1', '#1769e0', '#8b3fd9'];
/** How long a note is seen before it must be played. */
const FALL_MS = 2200;
const LINE = 0.84;
const CLOCK_TRIES = 5;
const band = { ctx: null, end: 0, trip: Infinity, step: '', played: new Set(), free: 0, word: null, raf: 0, msg: null };

/** Phones only let a page make sounds after a touch: called on each one until it works. */
function wakeSound() {
  try {
    // Otherwise the silent switch of an iPhone also silences the instrument.
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    band.ctx ??= new AudioContext({ latencyHint: 'interactive' });
    if (band.ctx.state !== 'running') band.ctx.resume();
  } catch { /* No sound: the notes can still be played. */ }
}

const bandLeft = (msg) => (msg.paused ? msg.remaining_ms : band.end - performance.now());

/** Several round trips, the fastest being the most precise. */
function bandClock({ at, left }) {
  const now = performance.now();
  const trip = now - at;
  if (trip >= band.trip) return;
  band.trip = trip;
  band.end = now + left - trip / 2;
}

function askClock(msg, step) {
  band.trip = Infinity;
  band.end = performance.now() + msg.remaining_ms;
  for (let i = 0; i < CLOCK_TRIES; i++) setTimeout(() => { if (band.step === step) wsSend('party_clock', { at: performance.now() }); }, i * 220);
}

function bandParts(msg) {
  const { instrument, notes, bpm, lead, stage } = msg;
  if (!instrument) return [el('h1', 'party-question', msg.question), el('p', 'party-note', 'Écoute ce morceau, tu joues le suivant.')];
  cancelAnimationFrame(band.raf);
  band.msg = msg;
  const beat = 60_000 / bpm;
  const step = [msg.round, stage, msg.paused].join('-');
  if (band.step !== step) {
    band.step = step;
    band.word = null;
    askClock(msg, step);
  }
  band.played = new Set(msg.hits);
  const time = (note) => (lead + note.at) * beat;
  const now = () => msg.duration_ms - bandLeft(msg);

  const canvas = el('canvas', 'band-lane');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Les notes descendent vers la ligne');
  const pad = partyButton('band-pad', '', () => {});
  pad.id = 'party-pad';
  pad.append(el('strong', '', quizeoBand.NAMES[instrument]), el('span', '', stage === 'tune' ? 'Essaie-moi !' : 'Touche quand la note arrive sur la ligne'));

  const sound = (note, volume) => {
    if (band.ctx) quizeoBand.play(band.ctx, band.ctx.destination, note ? instrument : 'click', note?.keys ?? [0], { length: note ? (note.beats * beat) / 1000 : 0.05, volume });
  };
  const hit = () => {
    if (msg.paused) return;
    wakeSound();
    pad.classList.remove('is-hit');
    void pad.offsetWidth;
    pad.classList.add('is-hit');
    if (stage === 'tune') { sound(notes[band.free++ % notes.length], 0.8); return; }
    const t = now();
    let best = -1;
    notes.forEach((note, i) => {
      if (!band.played.has(i) && Math.abs(t - time(note)) <= msg.window && (best < 0 || Math.abs(t - time(note)) < Math.abs(t - time(notes[best])))) best = i;
    });
    if (best < 0) { sound(null, 0.15); return; }
    const off = Math.round(t - time(notes[best]));
    band.played.add(best);
    sound(notes[best], 0.8);
    wsSend('party_hit', { note: best, off });
    band.word = { text: Math.abs(off) <= msg.perfect ? 'Parfait !' : off < 0 ? 'Un peu tôt' : 'Un peu tard', at: performance.now() };
    navigator.vibrate?.(15);
  };
  pad.addEventListener('pointerdown', (e) => { e.preventDefault(); hit(); });
  pad.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); hit(); } });

  const draw = () => {
    if (!canvas.isConnected) return;
    paintLane(canvas, msg, { t: now(), time, beat });
    if (!msg.paused) band.raf = requestAnimationFrame(draw);
  };
  band.raf = requestAnimationFrame(draw);
  return [el('h1', 'party-question', msg.question), canvas, pad];
}

function paintLane(canvas, { notes, stage, lead }, { t, time, beat }) {
  const ratio = devicePixelRatio || 1;
  const [w, h] = [canvas.clientWidth, canvas.clientHeight];
  if (canvas.width !== Math.round(w * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const line = h * LINE;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(16, line - 3, w - 32, 6);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  const say = (text, y, size) => { ctx.font = '700 ' + size + 'px Fredoka, sans-serif'; ctx.fillText(text, w / 2, y); };
  if (stage === 'tune') { say('Ça commence bientôt', h * 0.45, 24); return; }
  notes.forEach((note, i) => {
    const late = t - time(note);
    if (late < -FALL_MS || late > 400 || (band.played.has(i) && late > 0)) return;
    const y = line * (1 + late / FALL_MS);
    ctx.globalAlpha = late > 0 ? Math.max(0, 1 - late / 400) : 1;
    ctx.beginPath();
    // One colour and one place for each pitch, so that the tune can be seen.
    ctx.arc(w * (0.2 + 0.6 * ((note.keys[0] % 12) / 11)), y, 21, 0, 7);
    ctx.fillStyle = NOTE_COLOURS[note.keys[0] % NOTE_COLOURS.length];
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
  });
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff';
  const count = lead - Math.floor(t / beat);
  if (count > 0 && count <= 4) say(String(5 - count), h * 0.4, 72);
  const age = band.word ? performance.now() - band.word.at : Infinity;
  if (age < 700) { ctx.globalAlpha = 1 - age / 700; say(band.word.text, h * 0.4, 32); ctx.globalAlpha = 1; }
}
