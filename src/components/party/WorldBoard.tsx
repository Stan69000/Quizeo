/** Big screen of Le grand écran vivant: the drawings swim, jump or float, each with its own pace. */

import { useEffect, useRef, useState } from 'react';
import { Creature, PartyView } from '../../types';
import { playBuzzSound } from '../../lib/sound';
import { cutOut, paint, SMALLEST } from './strokes';

type Place = 'sea' | 'forest' | 'space';
type Scene = { ctx: CanvasRenderingContext2D; w: number; h: number; t: number };

/** Always the same number for the same creature. */
const chance = (id: number, n: number) => { const x = Math.sin((id + 1) * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x); };
/** Goes to and fro between 0 and 1. */
const shuttle = (x: number) => { const r = ((x % 2) + 2) % 2; return r < 1 ? r : 2 - r; };

const ARRIVAL_S = 2.6;
const TRICK_S = 1;
const SLICES = 28;

function gradient({ ctx, w, h }: Scene, ...colours: string[]) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  colours.forEach((c, i) => g.addColorStop(i / (colours.length - 1), c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

const BACKDROPS: Record<Place, (s: Scene) => void> = {
  sea(s) {
    const { ctx, w, h, t } = s;
    gradient(s, '#5fd3f0', '#1b86c9', '#0c3f7d');
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let i = 0; i < 6; i++) {
      const x = w * (0.1 + i * 0.17) + Math.sin(t * 0.3 + i) * w * 0.03;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + w * 0.05, 0); ctx.lineTo(x - w * 0.06, h); ctx.lineTo(x - w * 0.2, h); ctx.fill();
    }
    ctx.fillStyle = '#e8cf93';
    ctx.beginPath(); ctx.moveTo(0, h);
    for (let i = 0; i <= 24; i++) ctx.lineTo((w * i) / 24, h * 0.93 + Math.sin(i * 0.375) * h * 0.012);
    ctx.lineTo(w, h); ctx.fill();
    ctx.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const x = w * chance(i, 1);
      const tall = h * (0.08 + 0.16 * chance(i, 2));
      ctx.strokeStyle = i % 2 ? '#1c9a6c' : '#12805a';
      ctx.lineWidth = h * 0.012;
      ctx.beginPath(); ctx.moveTo(x, h * 0.96);
      ctx.quadraticCurveTo(x + Math.sin(t + i) * h * 0.03, h * 0.96 - tall / 2, x + Math.sin(t * 1.2 + i) * h * 0.05, h * 0.96 - tall);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      const y = h * (1 - ((t * (0.03 + 0.05 * chance(i, 3)) + chance(i, 4)) % 1));
      ctx.beginPath(); ctx.arc(w * chance(i, 5) + Math.sin(t + i) * 8, y, 3 + 7 * chance(i, 6), 0, 7); ctx.stroke();
    }
  },
  forest(s) {
    const { ctx, w, h, t } = s;
    gradient(s, '#ffd9a0', '#ffb3a7', '#b58bd6');
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.arc(w * 0.82, h * 0.24, h * 0.1, 0, 7); ctx.fill();
    ['#7a62b3', '#5b8f5a', '#3f7a45'].forEach((colour, layer) => {
      const base = h * (0.55 + layer * 0.13);
      ctx.fillStyle = colour;
      ctx.beginPath(); ctx.moveTo(0, h);
      for (let i = 0; i <= 30; i++) ctx.lineTo((w * i) / 30, base + Math.sin((i / 30) * (7 + layer * 3) + layer * 2) * h * 0.035);
      ctx.lineTo(w, h); ctx.fill();
      if (layer === 2) return;
      for (let i = 0; i < 9; i++) {
        const x = w * ((i + chance(i + layer * 20, 1)) / 9);
        const tall = h * (0.14 + 0.1 * chance(i, 2 + layer));
        const sway = Math.sin(t * 0.8 + i) * h * 0.006;
        const y = base + h * 0.05;
        ctx.fillStyle = layer ? '#3c6e41' : '#67519c';
        ctx.beginPath(); ctx.moveTo(x - tall * 0.3, y); ctx.lineTo(x + sway, y - tall); ctx.lineTo(x + tall * 0.3, y); ctx.fill();
      }
    });
  },
  space(s) {
    const { ctx, w, h, t } = s;
    gradient(s, '#0d0b2e', '#2a1458', '#4a1a63');
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 130; i++) {
      ctx.globalAlpha = 0.35 + 0.6 * Math.abs(Math.sin(t * (0.4 + chance(i, 1)) + i));
      ctx.beginPath(); ctx.arc(w * chance(i, 2), h * chance(i, 3), 1 + 2.2 * chance(i, 4), 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ff9f6b';
    ctx.beginPath(); ctx.arc(w * 0.13, h * 0.76, h * 0.13, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ffe0b8'; ctx.lineWidth = h * 0.014;
    ctx.beginPath(); ctx.ellipse(w * 0.13, h * 0.76, h * 0.21, h * 0.045, -0.35, 0, 7); ctx.stroke();
    ctx.fillStyle = '#8fd8ff';
    ctx.beginPath(); ctx.arc(w * 0.88, h * 0.2, h * 0.07, 0, 7); ctx.fill();
  },
};

interface Pose { x: number; y: number; turn: number; wide: number; tall: number; wave: number }

/** Where a creature is, by its middle. `size`: its width at sea, where it leaves by the side, else its longest side. `age`: seconds since it joined the others. Never mirrored: a drawing stays as it was made. */
const MOVES: Record<Place, (id: number, s: Scene, size: number, age: number) => Pose> = {
  sea(id, { w, h, t }, size, age) {
    // Always to the right, then back in from the left.
    const speed = 0.03 + 0.035 * chance(id, 1);
    const wide = w + size * 1.1;
    return {
      x: ((((0.5 + age * speed) % 1) + 1) % 1) * wide - size * 0.55,
      y: h * (0.2 + 0.58 * chance(id, 3)) + Math.sin(t * 0.9 + id) * h * 0.025,
      turn: Math.sin(t * 0.9 + id + 1) * 0.06, wide: 1, tall: 1, wave: 0.05,
    };
  },
  forest(id, { w, h, t }, size) {
    const pace = 1.4 + chance(id, 1);
    const hop = Math.abs(Math.sin(t * pace + id));
    const margin = size * 0.6;
    const landing = 1 - Math.min(1, hop * 4);
    return {
      x: margin + (w - 2 * margin) * shuttle(t * (0.015 + 0.025 * chance(id, 2)) + chance(id, 3) * 2),
      y: h * (0.66 + 0.24 * chance(id, 4)) - size * 0.3 - hop * h * 0.06,
      turn: Math.sin(t * pace + id) * 0.07, wide: 1 + landing * 0.08, tall: 1 - landing * 0.1, wave: 0,
    };
  },
  space(id, { w, h, t }, size) {
    return {
      x: w / 2 + (w / 2 - size * 0.6) * Math.sin(t * (0.05 + 0.06 * chance(id, 1)) + id * 2.4),
      y: h * 0.52 + h * 0.31 * Math.sin(t * (0.07 + 0.06 * chance(id, 2)) + id * 1.7),
      turn: Math.sin(t * 0.4 + id) * 0.18, wide: 1, tall: 1, wave: 0,
    };
  },
};

/** What its author makes it do, same order as in game-server/public/party.js. `p` goes from 0 to 1. */
const TRICKS: ((pose: Pose, p: number, h: number) => Pose)[] = [
  (pose, p, h) => ({ ...pose, y: pose.y - Math.sin(p * Math.PI) * h * 0.25 }),
  (pose, p) => ({ ...pose, turn: pose.turn + p * Math.PI * 2 }),
  (pose, p) => { const big = 1 + Math.sin(p * Math.PI) * 0.9; return { ...pose, wide: pose.wide * big, tall: pose.tall * big }; },
];

interface Living { image: HTMLCanvasElement; bornAt: number; pokes: number; pokedAt: number }

export function WorldBoard({ party, creatures }: { party: PartyView; creatures: Creature[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const now = useRef({ creatures, paused: party.paused });
  now.current = { creatures, paused: party.paused };
  const place = party.place ?? 'sea';

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const living = new Map<number, Living>();
    let frame = 0;
    let t = 0;
    let before = performance.now();
    let first = true;

    const draw = () => {
      const time = performance.now();
      const { creatures: all, paused } = now.current;
      if (!paused) t += (Math.min(100, time - before) / 1000) * (calm ? 0.25 : 1);
      before = time;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const [w, h] = [canvas.clientWidth, canvas.clientHeight];
      if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const scene = { ctx, w, h, t };
      BACKDROPS[place](scene);

      // More of them, smaller each.
      const base = Math.min(w, h) * Math.max(0.17, 0.36 - all.length * 0.012);
      for (const c of all) {
        let it = living.get(c.id);
        if (!it) {
          it = { image: cutOut(c.strokes), bornAt: first ? -ARRIVAL_S - 100 * chance(c.id, 2) : t, pokes: c.pokes ?? 0, pokedAt: -TRICK_S };
          living.set(c.id, it);
          if (!first) playBuzzSound(c.id);
        }
        if ((c.pokes ?? 0) !== it.pokes) { it.pokes = c.pokes ?? 0; it.pokedAt = t; }
        const { image } = it;
        const scale = (base * (0.85 + 0.3 * chance(c.id, 7))) / Math.max(image.width, image.height, SMALLEST);
        const [iw, ih] = [image.width * scale, image.height * scale];
        const trick = Math.min(1, (t - it.pokedAt) / TRICK_S) % 1;
        const idle = MOVES[place](c.id, scene, place === 'sea' ? iw : Math.max(iw, ih), t - it.bornAt - ARRIVAL_S);
        const pose = calm ? idle : TRICKS[c.trick ?? 0](idle, trick, h);
        // Comes in big, in the middle, upright and still, then joins the others.
        const age = Math.min(1, (t - it.bornAt) / ARRIVAL_S);
        const joined = age < 0.6 ? 0 : 1 - (1 - (age - 0.6) / 0.4) ** 3;
        const x = w / 2 + (pose.x - w / 2) * joined;
        const y = h * 0.54 + (pose.y - h * 0.54) * joined;
        const zoom = Math.min(1, age * 5) * (1 + 0.9 * (1 - joined));

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(pose.turn * joined);
        ctx.scale(pose.wide * zoom, pose.tall * zoom);
        if (pose.wave && !calm) {
          const slice = image.width / SLICES;
          for (let i = 0; i < SLICES; i++) {
            // The tail, on the left, moves more than the head. One soft bend, in proportion to the thinner side: a thin line must not break up.
            const bend = Math.sin(t * 5 + c.id - (i / SLICES) * 2.5) * Math.min(iw, ih) * pose.wave * (1 - i / SLICES) * joined;
            ctx.drawImage(image, i * slice, 0, slice, image.height, -iw / 2 + (i * iw) / SLICES, -ih / 2 + bend, iw / SLICES + 0.6, ih);
          }
        } else ctx.drawImage(image, -iw / 2, -ih / 2, iw, ih);
        ctx.restore();

        const size = Math.max(16, h * 0.026);
        ctx.font = `700 ${size}px Nunito, sans-serif`;
        ctx.textAlign = 'center';
        const wide = ctx.measureText(c.name).width + size;
        const under = Math.min(h - size * 0.9, y + (ih / 2) * zoom + size * 1.3);
        ctx.fillStyle = 'rgba(43, 10, 47, 0.8)';
        ctx.beginPath(); ctx.roundRect(x - wide / 2, under - size, wide, size * 1.45, size); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.fillText(c.name, x, under);
      }
      first = false;
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [place]);

  const shown = useParade(party, creatures.length);
  const authors = [...new Set(creatures.map((c) => c.name))];
  return (
    <div className="pg-world-board">
      <canvas ref={ref} role="img" aria-label={creatures.length ? `Créatures de ${authors.join(', ')}` : 'Décor encore vide'} />
      {shown && <Portrait key={shown.id} creature={creatures[shown.id]} />}
      <h1>{party.stage !== 'reveal' ? party.question : shown ? 'Le défilé des artistes' : 'Bravo les artistes !'}</h1>
    </div>
  );
}

/** Which drawing is shown alone at the end, if any. */
function useParade({ stage, parade = 0, paused, duration_ms, remaining_ms }: PartyView, count: number) {
  const [at, setAt] = useState(count);
  useEffect(() => {
    if (stage !== 'reveal' || !parade) return;
    const start = performance.now() - (duration_ms - remaining_ms);
    const look = () => setAt(Math.floor((performance.now() - start) / parade));
    look();
    if (paused) return;
    const timer = window.setInterval(look, 100);
    return () => window.clearInterval(timer);
  }, [stage, parade, paused, duration_ms, remaining_ms]);
  return stage === 'reveal' && parade && at < count ? { id: at } : null;
}

/** The sheet itself, exactly as it was drawn. */
function Portrait({ creature: { name, strokes } }: { creature: Creature }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const draw = () => { if (ref.current) paint(ref.current, strokes); };
    draw();
    window.addEventListener('resize', draw);
    return () => window.removeEventListener('resize', draw);
  }, [strokes]);
  return (
    <div className="pg-parade">
      <figure>
        <canvas ref={ref} className="pg-canvas" role="img" aria-label={`Dessin de ${name}`} />
        <figcaption>{name}</figcaption>
      </figure>
    </div>
  );
}
