/** L'orchestre on the phone: notes fall into a circle, and touching the screen at that moment plays them. Sounds come from the phone itself. */

const NOTE_COLOURS = ['#ff5a5a', '#ff9f1c', '#ffd400', '#5fd068', '#1fd1c1', '#6aa8ff', '#c08bff'];
/** How long a note is seen before it must be played. */
const FALL_MS = 2200;
const CLOCK_TRIES = 5;
/** Beats between two notes of the rehearsal. */
const REHEARSAL = 2;
const band = { ctx: null, out: null, end: 0, trip: Infinity, step: '', played: new Set(), word: null, raf: 0, msg: null };

/** Phones only let a page make sounds after a touch: called on each one until it works. */
function wakeSound() {
  try {
    // Otherwise the silent switch of an iPhone also silences the instrument.
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    if (!band.ctx) {
      band.ctx = new AudioContext({ latencyHint: 'interactive' });
      // Small speakers: as loud as possible, without crackling.
      const press = band.ctx.createDynamicsCompressor();
      band.out = band.ctx.createGain();
      band.out.gain.value = 2.2;
      band.out.connect(press).connect(band.ctx.destination);
    }
    if (band.ctx.state !== 'running') band.ctx.resume().catch(() => {});
  } catch { /* No sound: the notes can still be played. */ }
}
// The start of a touch is not enough for a browser, only its end is. A locked phone also cuts the sound.
for (const event of ['pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(event, () => { if (['band', 'sync'].includes(document.getElementById('screen-party').dataset.game)) wakeSound(); });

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

/** A new stage: nothing played yet, and the clock to set again. */
function newStep(msg) {
  cancelAnimationFrame(band.raf);
  band.msg = msg;
  band.played = new Set(msg.hits);
  const step = [msg.game, msg.round, msg.stage, msg.paused].join('-');
  if (band.step === step) return;
  band.step = step;
  band.word = null;
  askClock(msg, step);
}

/** The whole area is one button. `paint` draws it at each frame, `hit` is called on each touch. */
function touchArea(msg, label, hit, paint) {
  const pad = partyButton('band-pad', '', () => {});
  pad.id = 'party-pad';
  pad.setAttribute('aria-label', label);
  const canvas = el('canvas', 'band-lane');
  pad.append(canvas);
  const touch = () => {
    if (msg.paused) return;
    wakeSound();
    pad.classList.remove('is-hit');
    void pad.offsetWidth;
    pad.classList.add('is-hit');
    navigator.vibrate?.(15);
    hit();
  };
  pad.addEventListener('pointerdown', (e) => { e.preventDefault(); touch(); });
  pad.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); touch(); } });
  const draw = () => {
    if (!canvas.isConnected) return;
    const ratio = devicePixelRatio || 1;
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    paint(ctx, w, h, (text, y, size, colour = '#fff') => { ctx.fillStyle = colour; ctx.font = '700 ' + size + 'px Fredoka, sans-serif'; ctx.fillText(text, w / 2, y, w - 24); });
    if (!msg.paused) band.raf = requestAnimationFrame(draw);
  };
  band.raf = requestAnimationFrame(draw);
  return pad;
}

/** The note this touch is for, among those not played yet, or -1. */
function nearest(times, t, reach) {
  let best = -1;
  times.forEach((time, i) => { if (!band.played.has(i) && Math.abs(t - time) <= reach && (best < 0 || Math.abs(t - time) < Math.abs(t - times[best]))) best = i; });
  return best;
}

const say = (text, colour) => { band.word = { text, colour, at: performance.now() }; };
const judge = (off, perfect) => (Math.abs(off) <= perfect ? say('Parfait !', '#ffd23f') : say(off < 0 ? 'Un peu tôt' : 'Un peu tard', '#fff'));

function bandParts(msg) {
  const { instrument, bpm, lead, stage } = msg;
  if (!instrument) return [el('h1', 'party-question', msg.question), el('p', 'party-note', 'Écoute ce morceau, tu joues le suivant.')];
  newStep(msg);
  const beat = 60_000 / bpm;
  const rehearsal = stage === 'tune';
  const notes = rehearsal
    ? Array.from({ length: Math.floor(msg.duration_ms / beat / REHEARSAL) - 2 }, (_, i) => ({ ...msg.notes[i % msg.notes.length], at: (i + 2) * REHEARSAL }))
    : msg.notes;
  const times = notes.map((note) => ((rehearsal ? 0 : lead) + note.at) * beat);
  const now = () => msg.duration_ms - bandLeft(msg);
  const sound = (note, volume) => {
    if (band.ctx) quizeoBand.play(band.ctx, band.out, instrument, note.keys, { length: (note.beats * beat) / 1000, volume });
  };

  const hit = () => {
    const t = now();
    const best = nearest(times, t, msg.window);
    if (best < 0) {
      // Still heard, softly: a silent touch looks like a phone without sound.
      sound(notes[Math.max(0, times.findIndex((time) => time > t))], 0.35);
      say('Attends la boule', '#ff8fb8');
      return;
    }
    const off = Math.round(t - times[best]);
    band.played.add(best);
    sound(notes[best], 0.8);
    if (!rehearsal) wsSend('party_hit', { note: best, off });
    judge(off, msg.perfect);
  };

  const paint = (ctx, w, h, write) => {
    const t = now();
    const radius = Math.min(w * 0.2, h * 0.15);
    const target = h - radius - 34;
    const near = times.some((time, i) => !band.played.has(i) && Math.abs(t - time) <= msg.perfect);
    ctx.lineWidth = near ? 12 : 6;
    ctx.strokeStyle = near ? '#ffd23f' : '#fff';
    ctx.beginPath(); ctx.arc(w / 2, target, radius, 0, 7); ctx.stroke();
    notes.forEach((note, i) => {
      const late = t - times[i];
      if (late < -FALL_MS || late > 400 || band.played.has(i)) return;
      ctx.globalAlpha = late > 0 ? 1 - late / 400 : 1;
      ctx.beginPath();
      ctx.arc(w / 2, target + (target + radius) * (Math.min(0, late) / FALL_MS), radius * 0.72, 0, 7);
      ctx.fillStyle = NOTE_COLOURS[note.keys[0] % NOTE_COLOURS.length];
      ctx.fill();
      ctx.globalAlpha = 1;
    });
    const count = rehearsal ? 0 : lead - Math.floor(t / beat);
    if (count > 0 && count <= 4) write(String(count), h * 0.4, 96);
    else if (count > 4) write('Prépare-toi', h * 0.4, 34);
    paintWord(write, h * 0.4);
  };
  return [
    el('h1', 'party-question', quizeoBand.NAMES[instrument] + (rehearsal ? ' : entraîne-toi' : '')),
    el('p', 'party-hint', rehearsal ? 'Touche l’écran quand la boule entre dans le cercle. Rien ne compte encore.' : msg.question),
    touchArea(msg, 'Jouer une note', hit, paint),
  ];
}

function paintWord(write, y) {
  const age = band.word ? performance.now() - band.word.at : Infinity;
  if (age < 700) write(band.word.text, y - age * 0.03, 34, band.word.colour);
}
