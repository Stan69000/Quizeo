// Single shared AudioContext — avoids WebKit's ~6-instance hard limit which
// causes the audio element to stop working after many buzz sounds.
let _sharedAudioCtx: AudioContext | null = null;
export function getAudioCtx(): AudioContext {
  if (!_sharedAudioCtx || _sharedAudioCtx.state === 'closed') {
    _sharedAudioCtx = new AudioContext();
  }
  if (_sharedAudioCtx.state !== 'running') _sharedAudioCtx.resume().catch(() => {});
  return _sharedAudioCtx;
}
// After a reload, browsers keep the sound blocked until somebody touches the page.
for (const event of ['pointerup', 'keydown']) document.addEventListener(event, () => { if (_sharedAudioCtx) getAudioCtx(); });

interface Note { freq: number; at?: number; dur: number; type?: OscillatorType; volume?: number }

/** On the public page, the demo says nothing until asked to. */
let silent = false;
export const setSilent = (value: boolean) => { silent = value; };

function playNotes(notes: Note[]) {
  if (silent) return;
  try {
    const ctx = getAudioCtx();
    for (const { freq, at = 0, dur, type = 'sine', volume = 0.28 } of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      osc.type = type;
      gain.gain.setValueAtTime(volume, ctx.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + dur);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + dur + 0.01);
    }
  } catch {
    // AudioContext unavailable — silent failure
  }
}

const BUZZES = [
  { freq: 880, times: [0], dur: 0.18 },
  { freq: 330, times: [0], dur: 0.25 },
  { freq: 660, times: [0, 0.12], dur: 0.1 },
  { freq: 550, times: [0, 0.1, 0.2], dur: 0.08 },
];

export function playBuzzSound(playerIndex: number) {
  const { freq, times, dur } = BUZZES[playerIndex % BUZZES.length];
  playNotes(times.map((at) => ({ freq, at, dur })));
}

/**
 * Three, two, one before a song. A soft note fills the second between two beeps: televisions and wireless loudspeakers
 * go to sleep as soon as it is silent, and would swallow the next beep while waking up.
 */
export const playCountdownStep = (n: number) => {
  const freq = [880, 698, 587][n - 1] ?? 587;
  playNotes([{ freq, dur: 0.45, type: 'triangle' }, { freq: freq / 2, dur: 1.15, type: 'triangle', volume: 0.07 }]);
};

/** One beep per second, the last one higher. */
export const playCountdownSound = (n: number) => playNotes([{ freq: n === 1 ? 880 : 587, dur: 0.22, type: 'triangle' }]);

/** Short, because the song goes on underneath. */
export const playRevealSound = (someoneFound: boolean) => playNotes(someoneFound
  ? [523, 659, 784, 1047].map((freq, i) => ({ freq, at: i * 0.07, dur: 0.3, type: 'triangle', volume: 0.2 }))
  : [311, 294, 277].map((freq, i) => ({ freq, at: i * 0.16, dur: 0.28, type: 'triangle', volume: 0.2 })));

/** Two low notes: the end is near. */
export const playWarningSound = () => playNotes([0, 0.25].map((at) => ({ freq: 220, at, dur: 0.22, type: 'sawtooth', volume: 0.1 })));

/** Third, second, then first place, on the same beat as the podium in party.css. */
export function playPodiumSound() {
  const chord = (at: number, notes: number[], dur: number): Note[] => notes.map((freq) => ({ freq, at, dur, type: 'triangle', volume: 0.12 }));
  playNotes([
    ...chord(0.4, [262, 330], 0.5),
    ...chord(1.4, [330, 392], 0.5),
    ...[0, 0.14, 0.28].flatMap((d) => chord(2.4 + d, [392, 523], 0.13)),
    ...chord(2.84, [523, 659, 784, 1047], 1.6),
  ]);
}

/** La patate chaude. Always the same pace: it must not tell when it bursts. */
export const playTickSound = () => playNotes([{ freq: 1250, dur: 0.05, type: 'square', volume: 0.08 }]);
export const playBoomSound = () => playNotes([[180, 0, 0.9], [90, 0, 1.1], [130, 0.05, 0.7], [320, 0, 0.25]].map(([freq, at, dur]) => ({ freq, at, dur, type: 'sawtooth', volume: 0.22 })));

/** A home-made tune under the demo, in a loop. Returns what stops it. */
export function startDemoTune(): () => void {
  let ctx: AudioContext;
  try { ctx = getAudioCtx(); } catch { return () => {}; }
  const out = ctx.createGain();
  out.gain.value = 1.6;
  // Loud enough for a living room, without ever crackling.
  const limit = ctx.createDynamicsCompressor();
  out.connect(limit).connect(ctx.destination);
  const EIGHTH = 60 / 124 / 2;
  /** Bass, then the three notes of the chord: la mineur, fa, do, sol. */
  const CHORDS = [[110, 440, 523, 659], [87, 440, 523, 698], [131, 392, 523, 659], [98, 392, 494, 587]];
  const MELODY = [3, 0, 2, 3, 0, 2, 1, 2];
  const note = (freq: number, at: number, dur: number, type: OscillatorType, volume: number, slideTo?: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + dur);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + dur + 0.01);
  };
  let step = 0;
  let at = 0;
  // A little ahead of the clock: timers are too rough to keep a rhythm.
  const timer = window.setInterval(() => {
    if (ctx.state !== 'running') return;
    if (at < ctx.currentTime) at = ctx.currentTime + 0.05;
    for (; at < ctx.currentTime + 0.4; at += EIGHTH, step += 1) {
      const chord = CHORDS[Math.floor(step / 8) % CHORDS.length];
      if (step % 2 === 0) note(150, at, 0.16, 'sine', 0.5, 45);
      else note(chord[0] * 2, at, 0.18, 'triangle', 0.3);
      note(chord[0], at, 0.2, 'triangle', 0.35);
      if (MELODY[step % 8]) note(chord[MELODY[step % 8]] * (step % 64 >= 32 ? 2 : 1), at, 0.22, 'square', 0.16);
      // The chord, high enough for the small loudspeakers of a laptop.
      if (step % 4 === 2) chord.slice(1).forEach((freq) => note(freq, at, 0.26, 'triangle', 0.16));
    }
  }, 100);
  return () => {
    window.clearInterval(timer);
    out.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    window.setTimeout(() => { out.disconnect(); limit.disconnect(); }, 800);
  };
}
