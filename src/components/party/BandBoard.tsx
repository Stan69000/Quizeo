/** Big screen of L'orchestre: the score rolls by, and the instruments that nobody plays are played here. */

import { useEffect, useRef } from 'react';
import '../../../game-server/public/instruments.js';
import { BandNote, PartyView } from '../../types';
import { NetworkGameState } from '../../hooks/useNetworkGame';
import { getAudioCtx } from '../../lib/sound';
import { SoundGate } from './SoundGate';

declare global {
  // Defined by instruments.js, which the phone pages load too.
  // eslint-disable-next-line no-var
  var quizeoBand: {
    play: (ctx: AudioContext, out: AudioNode, instrument: string, keys: number[], options: { when?: number; length?: number; volume?: number }) => void;
    NAMES: Record<string, string>;
  };
}

const CLOCK_TRIES = 5;
/** Sounds are asked for a little ahead, so that a slow frame is not heard. */
const AHEAD_S = 0.2;
const LOUD = 0.5;
/** An instrument whose player has just missed its notes. */
const QUIET = 0.1;
const SEEN_BEATS = 8;
const COLOURS = ['#ffd23f', '#1fd1c1', '#ff8fb8', '#ff9f1c', '#9ddb6a', '#a9c1ff'];

interface BandBoardProps {
  party: PartyView;
  sync: NetworkGameState['sync'];
  hits: NetworkGameState['hits'];
  send: (msg: { type: 'party_clock'; at: number }) => void;
}

export function BandBoard({ party, sync, hits, send }: BandBoardProps) {
  const { stage, bpm = 100, lead = 8, length = 0, parts = {}, musicians = [], paused, duration_ms, round } = party;
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ sync, hits, party });
  live.current = { sync, hits, party };

  useEffect(() => {
    if (paused || stage === 'reveal') return;
    const timers = Array.from({ length: CLOCK_TRIES }, (_, i) => window.setTimeout(() => send({ type: 'party_clock', at: performance.now() }), i * 220));
    return () => timers.forEach(window.clearTimeout);
  }, [stage, paused, round, send]);

  useEffect(() => {
    if (stage !== 'play') return;
    const beat = 60 / bpm;
    /** Seconds since the count-in began. */
    const elapsed = () => {
      const { sync: s, party: p } = live.current;
      return (duration_ms - (p.paused || !s ? p.remaining_ms : s.end - performance.now())) / 1000;
    };
    const players = (instrument: string) => musicians.filter((m) => m.instrument === instrument).map((m) => m.name);
    const taken = Object.fromEntries(Object.keys(parts).map((id) => [id, players(id)]));
    /** Heard while somebody plays it well, so that everybody hears what they bring. */
    const isPlayed = (names: string[], i: number) => i < 2 || names.some((name) => { const mine = live.current.hits[name] ?? {}; return i - 1 in mine || i - 2 in mine; });
    const score = Object.entries(parts).flatMap(([instrument, notes]) => notes.map((n, i) => ({ ...n, i, instrument, time: (lead + n.at) * beat })));
    for (let i = lead - 4; i < lead; i++) score.push({ i, at: i - lead, keys: [0], beats: 1, instrument: 'click', time: i * beat });
    score.sort((a, b) => a.time - b.time);
    let done = elapsed();
    let ctx: AudioContext | null = null;
    try { ctx = getAudioCtx(); } catch { /* No sound: the score still rolls. */ }
    const schedule = () => {
      if (live.current.party.paused || !ctx) return;
      const now = elapsed();
      const until = now + AHEAD_S;
      for (const n of score) {
        if (n.time <= done || n.time > until) continue;
        const volume = n.instrument === 'click' ? 0.4 : !taken[n.instrument].length || isPlayed(taken[n.instrument], n.i) ? LOUD : QUIET;
        globalThis.quizeoBand.play(ctx, ctx.destination, n.instrument, n.keys, { when: ctx.currentTime + n.time - now, length: n.beats * beat, volume });
      }
      done = Math.max(done, until);
    };
    const timer = window.setInterval(schedule, 40);

    let frame = 0;
    const draw = () => {
      if (ref.current) paintScore(ref.current, live.current.party, live.current.hits, elapsed() / beat - lead);
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => { window.clearInterval(timer); cancelAnimationFrame(frame); };
  }, [stage, round, bpm, lead, length, duration_ms]);

  const names = globalThis.quizeoBand.NAMES;
  if (stage === 'play') {
    return (
      <div className="pg-stage pg-band-stage">
        <h1>{party.question}</h1>
        <SoundGate />
        <canvas ref={ref} className="pg-score" role="img" aria-label="Partition qui défile" />
      </div>
    );
  }
  const over = stage === 'reveal';
  return (
    <div className="pg-stage">
      <h1>{party.question}</h1>
      {over ? (
        <>
          <p className="pg-answer">+{(party.won ?? 0).toLocaleString('fr')}</p>
          <p className="pg-hint">{(party.won ?? 0) > 700 ? 'Quel concert !' : (party.won ?? 0) > 350 ? 'Ça commence à sonner !' : 'Une répétition de plus, et c’est la gloire'}</p>
        </>
      ) : (
        <>
          <p className="pg-hint">Entraînement : touchez votre téléphone quand la boule entre dans le cercle</p>
          <p className="pg-fact">Montez le son des téléphones. Pendant le morceau, votre instrument sortira aussi d’ici tant que vous jouez juste.</p>
          <SoundGate />
        </>
      )}
      <ul className="pg-found">{musicians.map((m) => <li key={m.name}>{m.name} : {names[m.instrument].toLocaleLowerCase('fr')}</li>)}</ul>
    </div>
  );
}

/** One line for each musician, notes coming from the right. `at`: beats since the first note. */
function paintScore(canvas: HTMLCanvasElement, { musicians = [], parts = {} }: PartyView, hits: NetworkGameState['hits'], at: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const ratio = window.devicePixelRatio || 1;
  const [w, h] = [canvas.clientWidth, canvas.clientHeight];
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const row = h / Math.max(1, musicians.length);
  const size = Math.min(row * 0.34, w * 0.03, h * 0.07);
  const line = Math.min(w * 0.34, h * 0.62);
  const step = (w - line) / SEEN_BEATS;
  musicians.forEach(({ name, instrument }, i) => {
    const y = row * (i + 0.5);
    const mine = hits[name] ?? {};
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.12)';
    ctx.fillRect(0, row * i, w, row);
    const notes: BandNote[] = parts[instrument] ?? [];
    notes.forEach((note, n) => {
      const x = line + (note.at - at) * step;
      if (x < line - step || x > w + 40) return;
      const heard = mine[n] !== undefined;
      const age = heard ? (performance.now() - mine[n]) / 1000 : 0;
      ctx.globalAlpha = heard ? Math.max(0, 1 - age * 2) : x < line ? 0.35 : 1;
      ctx.beginPath();
      ctx.arc(heard ? line : x, y - ((note.keys[0] % 12) / 11 - 0.5) * row * 0.3, size * (heard ? 1 + age * 2 : 0.75), 0, 7);
      ctx.fillStyle = COLOURS[i % COLOURS.length];
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#2b0a2f';
    ctx.fillRect(0, row * i, line - size * 1.6, row);
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${size * 0.95}px Fredoka, sans-serif`;
    ctx.fillText(name, 16, y - size * 0.55, line - size * 1.6 - 24);
    ctx.font = `700 ${size * 0.65}px Nunito, sans-serif`;
    ctx.fillText(globalThis.quizeoBand.NAMES[instrument], 16, y + size * 0.55, line - size * 1.6 - 24);
  });
  ctx.fillStyle = '#fff';
  ctx.fillRect(line - 3, 0, 6, h);
  const count = Math.floor(at) + 5;
  if (at < 0 && count >= 1 && count <= 4) {
    ctx.font = `700 ${h * 0.5}px Fredoka, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(count), line + (w - line) / 2, h / 2);
    ctx.textAlign = 'start';
  }
}
