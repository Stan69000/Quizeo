/** Big screen of Synchro: the beat, and how close to each other the taps of each team are. */

import { useEffect, useRef } from 'react';
import '../../../game-server/public/instruments.js';
import { NetworkGameState } from '../../hooks/useNetworkGame';
import { getAudioCtx } from '../../lib/sound';
import { TEAMS } from '../../lib/teams';
import { PartyView } from '../../types';
import { SoundGate } from './SoundGate';

const CLOCK_TRIES = 5;
const AHEAD_MS = 200;
const RING_MS = 900;
/** Width of a lane, in milliseconds on each side of the beat. */
const REACH_MS = 300;
/** Goes up and down with the beats, always in tune. */
const TUNE = [60, 64, 67, 72, 69, 67, 64, 62];
const DOTS = ['#ffd23f', '#1fd1c1', '#ff8fb8', '#a9c1ff', '#ff9f1c', '#9ddb6a', '#d3b0ff', '#ffffff'];

interface SyncBoardProps {
  party: PartyView;
  sync: NetworkGameState['sync'];
  offs: NetworkGameState['offs'];
  send: (msg: { type: 'party_clock'; at: number }) => void;
}

export function SyncBoard({ party, sync, offs, send }: SyncBoardProps) {
  const { stage, round, paused, duration_ms, beat = 600, notes = [], squads = [] } = party;
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ sync, offs, party });
  live.current = { sync, offs, party };

  useEffect(() => {
    if (paused || stage !== 'play') return;
    const timers = Array.from({ length: CLOCK_TRIES }, (_, i) => window.setTimeout(() => send({ type: 'party_clock', at: performance.now() }), i * 220));
    return () => timers.forEach(window.clearTimeout);
  }, [stage, paused, round, send]);

  useEffect(() => {
    if (stage !== 'play') return;
    const elapsed = () => {
      const { sync: s, party: p } = live.current;
      return duration_ms - (p.paused || !s ? p.remaining_ms : s.end - performance.now());
    };
    const sounds = [
      ...[4, 3, 2, 1].map((n) => ({ at: notes[0].at - n * beat, instrument: 'click', key: 0 })),
      ...notes.filter((n) => n.seen).flatMap((n, i) => [{ at: n.at, instrument: 'drum', key: 0 }, { at: n.at, instrument: 'melody', key: TUNE[i % TUNE.length] }]),
    ];
    let done = elapsed();
    let ctx: AudioContext | null = null;
    try { ctx = getAudioCtx(); } catch { /* No sound: the beat is still seen. */ }
    const timer = window.setInterval(() => {
      if (live.current.party.paused || !ctx) return;
      const now = elapsed();
      for (const s of sounds) {
        if (s.at > done && s.at <= now + AHEAD_MS) globalThis.quizeoBand.play(ctx, ctx.destination, s.instrument, [s.key], { when: ctx.currentTime + (s.at - now) / 1000, length: 0.4, volume: 0.5 });
      }
      done = Math.max(done, now + AHEAD_MS);
    }, 40);
    let frame = 0;
    const draw = () => {
      if (ref.current) paintBeat(ref.current, live.current.party, live.current.offs, elapsed());
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => { window.clearInterval(timer); cancelAnimationFrame(frame); };
  }, [stage, round, duration_ms]);

  if (stage === 'play') {
    return (
      <div className="pg-stage pg-band-stage">
        <h1>{party.question}</h1>
        <SoundGate />
        <canvas ref={ref} className="pg-score" role="img" aria-label="Battements à suivre" />
      </div>
    );
  }
  const over = stage === 'reveal';
  const best = Math.max(...squads.map((s) => s.gain ?? 0));
  return (
    <div className="pg-stage">
      <h1>{party.question}</h1>
      <p className="pg-hint">{!over ? party.tip : best === 0 ? 'Personne n’a tapé cette fois' : squads.some((s) => s.gap != null && s.gap <= 60) ? 'Incroyable, comme une seule personne !' : 'Qui était le plus ensemble ?'}</p>
      <ul className="pg-squads">
        {squads.map(({ team, names, gain, gap }) => (
          <li key={team ?? 0} style={team === null ? undefined : { borderColor: TEAMS[team].color }}>
            {team !== null && <b>{TEAMS[team].name}</b>}
            {over && <strong>+{(gain ?? 0).toLocaleString('fr')}</strong>}
            {over && gap != null && <span>{gap} millièmes d’écart</span>}
            <small>{names.join(', ')}</small>
          </li>
        ))}
      </ul>
      {!over && <SoundGate />}
    </div>
  );
}

/** The beat on top, and one lane for each team: dots on the middle line are taps right on the beat. */
function paintBeat(canvas: HTMLCanvasElement, { notes = [], squads = [], beat = 600 }: PartyView, offs: NetworkGameState['offs'], t: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const ratio = window.devicePixelRatio || 1;
  const [w, h] = [canvas.clientWidth, canvas.clientHeight];
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const next = notes.findIndex((n) => n.at > t - 120);
  const dark = next >= 0 && !notes[next].seen;
  const last = [...notes].reverse().find((n) => n.seen && n.at <= t);
  const glow = last ? Math.max(0, 1 - (t - last.at) / 250) : 0;
  const top = h * (squads.length > 2 ? 0.46 : 0.56);
  const [x, y, radius] = [w / 2, top / 2, top * 0.24];
  const circle = (r: number) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); };
  const write = (text: string, size: number, colour: string) => {
    ctx.fillStyle = colour;
    ctx.font = `700 ${size}px Fredoka, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y, w * 0.92);
  };
  const count = Math.ceil((notes[0].at - t) / beat);
  if (dark && !glow) write('Continuez !', radius, '#d6ee5a');
  else if (next < 0) write('Terminé !', radius, '#d6ee5a');
  else {
    ctx.fillStyle = '#d6ee5a';
    ctx.globalAlpha = 0.55 + 0.45 * glow;
    circle(radius * (1 + 0.18 * glow));
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(4, radius * 0.08);
    for (const n of notes) {
      const ahead = n.at - t;
      if (!n.seen || ahead < 0 || ahead > RING_MS) continue;
      circle(radius * (1 + ahead / RING_MS));
      ctx.stroke();
    }
    if (count > 0 && count <= 4) write(String(count), radius * 1.3, '#2b0a2f');
  }

  // The beat whose taps are shown: the latest one that has begun to receive some.
  const shown = notes.reduce((found, n, i) => (n.at <= t + 60 ? i : found), -1);
  const row = (h - top) / squads.length;
  squads.forEach(({ team, names }, i) => {
    const middle = top + row * (i + 0.5);
    const tall = row * 0.78;
    ctx.fillStyle = team === null ? 'rgba(255,255,255,0.14)' : TEAMS[team].color;
    ctx.globalAlpha = team === null ? 1 : 0.45;
    ctx.beginPath(); ctx.roundRect(w * 0.04, middle - tall / 2, w * 0.92, tall, tall * 0.25); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff';
    ctx.fillRect(x - 3, middle - tall / 2, 6, tall);
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.min(tall * 0.24, h * 0.045)}px Nunito, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(team === null ? 'Trop tôt' : `${TEAMS[team].name} · trop tôt`, w * 0.06, middle, w * 0.2);
    ctx.textAlign = 'right';
    ctx.fillText('Trop tard', w * 0.94, middle, w * 0.2);
    if (shown < 0) return;
    const size = Math.min(tall * 0.2, w * 0.02);
    ctx.globalAlpha = Math.max(0.25, 1 - Math.max(0, t - notes[shown].at) / 1600);
    names.forEach((name, n) => {
      const off = offs[name]?.[shown];
      if (off === undefined) return;
      const at = x + (off / REACH_MS) * w * 0.28;
      const high = middle + (names.length > 1 ? (n / (names.length - 1) - 0.5) * (tall - size * 2.6) : 0);
      ctx.fillStyle = DOTS[n % DOTS.length];
      ctx.beginPath(); ctx.arc(at, high, size, 0, 7); ctx.fill();
      ctx.fillStyle = '#2b0a2f';
      ctx.font = `700 ${size * 1.2}px Fredoka, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText([...name][0].toUpperCase(), at, high);
    });
    ctx.globalAlpha = 1;
  });
}
