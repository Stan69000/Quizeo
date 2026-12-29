/** Big screen of Le grand écran vivant: the drawings swim, jump or float, each with its own pace. */

import { useEffect, useRef, useState } from 'react';
import { Creature, PartyView, WorldPlace, WorldSettings } from '../../types';
import { playBuzzSound } from '../../lib/sound';
import { cutOut, paint, SMALLEST } from './strokes';

type Scene = { ctx: CanvasRenderingContext2D; w: number; h: number; t: number };

/** Always the same number for the same creature. */
const chance = (id: number, n: number) => { const x = Math.sin((id + 1) * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x); };
/** Goes to and fro between 0 and 1. */
const shuttle = (x: number) => { const r = ((x % 2) + 2) % 2; return r < 1 ? r : 2 - r; };

const ARRIVAL_S = 2.6;
const TRICK_S = 1;
const SLICES = 28;
/** Beats per second on the dance floor. */
const BEAT = 1.8;
/** How long a ghost stays before it comes back elsewhere. */
const HAUNT_S = 7;
const PACES: Record<WorldSettings['pace'], number> = { calm: 0.5, normal: 1, wild: 2 };

function gradient({ ctx, w, h }: Scene, ...colours: string[]) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  colours.forEach((c, i) => g.addColorStop(i / (colours.length - 1), c));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function cloud({ ctx, h }: Scene, x: number, y: number, size: number) {
  const r = h * size;
  ctx.beginPath();
  for (const [dx, dy, dr] of [[-1.1, 0.15, 0.6], [-0.35, -0.2, 0.85], [0.5, -0.05, 0.75], [1.2, 0.2, 0.5]]) { ctx.moveTo(x + (dx + dr) * r, y + dy * r); ctx.arc(x + dx * r, y + dy * r, dr * r, 0, 7); }
  ctx.rect(x - 1.1 * r, y, 2.3 * r, 0.7 * r);
  ctx.fill();
}

const BACKDROPS: Record<WorldPlace, (s: Scene) => void> = {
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
  sky(s) {
    const { ctx, w, h, t } = s;
    gradient(s, '#3f9be8', '#8fd0fb', '#fdf1d3');
    ctx.fillStyle = 'rgba(255, 224, 120, 0.35)';
    ctx.beginPath(); ctx.arc(w * 0.86, h * 0.22, h * (0.15 + 0.008 * Math.sin(t)), 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd95c';
    ctx.beginPath(); ctx.arc(w * 0.86, h * 0.22, h * 0.095, 0, 7); ctx.fill();
    ['#c5dcab', '#9cc584'].forEach((colour, layer) => {
      ctx.fillStyle = colour;
      ctx.beginPath(); ctx.moveTo(0, h);
      for (let i = 0; i <= 30; i++) ctx.lineTo((w * i) / 30, h * (0.88 + layer * 0.055) + Math.sin((i / 30) * (6 + layer * 4) + layer * 2) * h * 0.022);
      ctx.lineTo(w, h); ctx.fill();
    });
    for (let i = 0; i < 9; i++) {
      const near = chance(i, 1);
      const wide = w + h * 0.5;
      ctx.fillStyle = `rgba(255, 255, 255, ${0.5 + 0.35 * near})`;
      cloud(s, ((chance(i, 2) + t * (0.004 + 0.008 * near)) % 1) * wide - h * 0.25, h * (0.16 + 0.62 * chance(i, 3)), 0.04 + 0.05 * near);
    }
  },
  city(s) {
    const { ctx, w, h, t } = s;
    gradient(s, '#131a4a', '#3d2f7a', '#c2628f');
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 60; i++) { ctx.globalAlpha = 0.3 + 0.5 * chance(i, 1); ctx.beginPath(); ctx.arc(w * chance(i, 2), h * 0.4 * chance(i, 3), 1 + 1.4 * chance(i, 4), 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fdf3cf';
    ctx.beginPath(); ctx.arc(w * 0.14, h * 0.2, h * 0.07, 0, 7); ctx.fill();
    const road = h * 0.66;
    ['#4a3f8c', '#1b1745'].forEach((colour, layer) => {
      const count = layer ? 9 : 12;
      for (let i = 0; i < count; i++) {
        const seed = i + layer * 40;
        const x = (w * i) / count;
        const wide = w / count - (layer ? w * 0.008 : -1);
        const top = road - h * ((layer ? 0.12 : 0.2) + (layer ? 0.2 : 0.12) * chance(seed, 1));
        ctx.fillStyle = colour;
        ctx.fillRect(x, top, wide, road - top);
        if (!layer) continue;
        const [columns, step] = [4, h * 0.045];
        for (let r = 0; top + (r + 1) * step < road - h * 0.01; r++) for (let c = 0; c < columns; c++) {
          // Each window has its own slow rhythm.
          const lit = Math.sin(t * 0.12 * (0.5 + chance(seed * 50 + r * 7 + c, 2)) + 20 * chance(seed * 50 + r * 7 + c, 3)) > 0.1;
          ctx.fillStyle = lit ? '#ffd76a' : '#2d2866';
          ctx.fillRect(x + wide * (0.14 + c * 0.2), top + (r + 0.45) * step, wide * 0.12, step * 0.5);
        }
      }
    });
    ctx.fillStyle = '#6b6783'; ctx.fillRect(0, road, w, h * 0.025);
    ctx.fillStyle = '#34324a'; ctx.fillRect(0, road + h * 0.025, w, h);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    for (const y of [0.79, 0.895]) for (let i = 0; i < 14; i++) ctx.fillRect((w * (i + 0.2)) / 14, h * y, w * 0.035, h * 0.007);
    for (let i = 0; i < 5; i++) {
      const x = (w * (i + 0.5)) / 5;
      ctx.fillStyle = 'rgba(255, 226, 140, 0.16)';
      ctx.beginPath(); ctx.moveTo(x, h * 0.47); ctx.lineTo(x - h * 0.1, road + h * 0.02); ctx.lineTo(x + h * 0.1, road + h * 0.02); ctx.fill();
      ctx.fillStyle = '#0f0c2b'; ctx.fillRect(x - h * 0.004, h * 0.47, h * 0.008, road - h * 0.465);
      ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(x, h * 0.465, h * 0.014, 0, 7); ctx.fill();
    }
  },
  ice(s) {
    const { ctx, w, h, t } = s;
    gradient(s, '#0b1c4d', '#1f4f8f', '#8fd3e8');
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 70; i++) { ctx.globalAlpha = 0.3 + 0.5 * chance(i, 1); ctx.beginPath(); ctx.arc(w * chance(i, 2), h * 0.45 * chance(i, 3), 1 + 1.5 * chance(i, 4), 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
    ['120, 255, 190', '150, 180, 255', '230, 140, 255'].forEach((colour, band) => {
      const sway = (i: number) => h * (0.2 + band * 0.07) + Math.sin(i * 0.22 + t * 0.25 + band * 2) * h * 0.05 + Math.sin(i * 0.09 - t * 0.16) * h * 0.04;
      const g = ctx.createLinearGradient(0, h * 0.02, 0, h * 0.42);
      g.addColorStop(0, `rgba(${colour}, 0)`); g.addColorStop(0.6, `rgba(${colour}, 0.38)`); g.addColorStop(1, `rgba(${colour}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(0, sway(0) - h * 0.18);
      for (let i = 0; i <= 40; i++) ctx.lineTo((w * i) / 40, sway(i) - h * 0.18);
      for (let i = 40; i >= 0; i--) ctx.lineTo((w * i) / 40, sway(i) + h * 0.05);
      ctx.fill();
    });
    ctx.fillStyle = '#2a78ad'; ctx.fillRect(0, h * 0.5, w, h * 0.12);
    for (let i = 0; i < 6; i++) {
      const [x, tall, wide] = [w * ((i + 0.2 + 0.5 * chance(i, 5)) / 6), h * (0.08 + 0.12 * chance(i, 6)), h * (0.1 + 0.08 * chance(i, 7))];
      ctx.fillStyle = '#d9f1fb';
      ctx.beginPath(); ctx.moveTo(x - wide, h * 0.54); ctx.lineTo(x - wide * 0.3, h * 0.54 - tall); ctx.lineTo(x + wide * 0.25, h * 0.54 - tall * 0.7); ctx.lineTo(x + wide, h * 0.54); ctx.fill();
      ctx.fillStyle = '#a9d8ee';
      ctx.beginPath(); ctx.moveTo(x - wide * 0.3, h * 0.54 - tall); ctx.lineTo(x + wide * 0.25, h * 0.54 - tall * 0.7); ctx.lineTo(x + wide, h * 0.54); ctx.lineTo(x, h * 0.54); ctx.fill();
    }
    ctx.fillStyle = '#eef9ff';
    ctx.beginPath(); ctx.moveTo(0, h);
    for (let i = 0; i <= 24; i++) ctx.lineTo((w * i) / 24, h * 0.6 + Math.sin(i * 0.8) * h * 0.008);
    ctx.lineTo(w, h); ctx.fill();
    ctx.strokeStyle = 'rgba(120, 190, 225, 0.6)'; ctx.lineWidth = h * 0.004; ctx.lineCap = 'round';
    for (let i = 0; i < 12; i++) { const [x, y] = [w * chance(i, 8), h * (0.66 + 0.3 * chance(i, 9))]; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + h * 0.1, y - h * 0.008); ctx.lineTo(x + h * 0.16, y + h * 0.008); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    for (let i = 0; i < 50; i++) {
      const y = (chance(i, 10) + t * (0.03 + 0.03 * chance(i, 11))) % 1;
      ctx.beginPath(); ctx.arc(w * chance(i, 12) + Math.sin(t * 0.6 + i) * h * 0.02, h * y, 1.5 + 2.5 * chance(i, 13), 0, 7); ctx.fill();
    }
  },
  castle(s) {
    const { ctx, w, h, t } = s;
    gradient(s, '#1c1038', '#4b2a6b', '#8d4a78');
    ctx.fillStyle = '#fbeeb8';
    ctx.beginPath(); ctx.arc(w * 0.76, h * 0.27, h * 0.13, 0, 7); ctx.fill();
    const u = h * 0.01;
    const base = h * 0.74;
    const wall = (x: number, wide: number, tall: number) => {
      ctx.fillRect(w / 2 + (x - wide / 2) * u, base - tall * u, wide * u, tall * u + h * 0.1);
      for (let i = 0; i < 4; i++) ctx.fillRect(w / 2 + (x - wide / 2 + (i * wide * 2) / 7) * u, base - (tall + 3) * u, (wide / 7) * u, 3.2 * u);
    };
    const roof = (x: number, wide: number, tall: number, up: number) => {
      ctx.beginPath(); ctx.moveTo(w / 2 + (x - wide / 2) * u, base - up * u); ctx.lineTo(w / 2 + x * u, base - (up + tall) * u); ctx.lineTo(w / 2 + (x + wide / 2) * u, base - up * u); ctx.fill();
    };
    ctx.fillStyle = '#150b2c';
    wall(0, 56, 22); wall(0, 20, 38);
    for (const [x, tall] of [[-32, 34], [32, 34], [-16, 44], [16, 44]]) { ctx.fillRect(w / 2 + (x - 5) * u, base - tall * u, 10 * u, tall * u + h * 0.1); roof(x, 14, 15, tall); }
    ctx.fillStyle = '#ffb84d';
    [[-32, 25], [32, 25], [-16, 35], [16, 35], [0, 29], [-22, 12], [22, 12]].forEach(([x, y], i) => {
      ctx.globalAlpha = 0.6 + 0.35 * Math.sin(t * 0.8 + i * 2);
      ctx.beginPath(); ctx.arc(w / 2 + x * u, base - y * u, 1.6 * u, Math.PI, 0); ctx.rect(w / 2 + (x - 1.6) * u, base - y * u, 3.2 * u, 3 * u); ctx.fill();
    });
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#4a2350';
    ctx.beginPath(); ctx.arc(w / 2, base - 8 * u, 5 * u, Math.PI, 0); ctx.rect(w / 2 - 5 * u, base - 8 * u, 10 * u, 12 * u); ctx.fill();
    ctx.fillStyle = '#231444';
    ctx.beginPath(); ctx.moveTo(0, h);
    for (let i = 0; i <= 30; i++) ctx.lineTo((w * i) / 30, h * 0.8 - Math.sin((i / 30) * Math.PI) * h * 0.08);
    ctx.lineTo(w, h); ctx.fill();
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = 'rgba(214, 190, 235, 0.13)';
      cloud(s, ((chance(i, 1) + t * 0.008 * (1 + chance(i, 2))) % 1) * (w + h * 0.8) - h * 0.4, h * (0.84 + 0.12 * chance(i, 3)), 0.13);
    }
  },
  dance(s) {
    const { ctx, w, h, t } = s;
    gradient(s, '#1d0b3d', '#43136b', '#6d1f7f');
    const far = h * 0.56;
    const [columns, rows] = [12, 6];
    const at = (c: number, r: number): [number, number] => { const near = (r / rows) ** 1.5; return [w / 2 + (c / columns - 0.5) * w * (0.95 + 0.75 * near), far + (h - far) * near]; };
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
      // The colours melt slowly into each other: no flashing light.
      ctx.fillStyle = `hsl(${(c * 28 + r * 46 + t * 14) % 360} 72% ${40 + 9 * Math.sin(t * 0.9 + c * 1.3 + r * 2)}%)`;
      ctx.beginPath(); ctx.moveTo(...at(c, r)); ctx.lineTo(...at(c + 1, r)); ctx.lineTo(...at(c + 1, r + 1)); ctx.lineTo(...at(c, r + 1)); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(29, 11, 61, 0.65)'; ctx.lineWidth = h * 0.005;
    for (let r = 0; r <= rows; r++) { ctx.beginPath(); ctx.moveTo(...at(0, r)); ctx.lineTo(...at(columns, r)); ctx.stroke(); }
    for (let c = 0; c <= columns; c++) { ctx.beginPath(); ctx.moveTo(...at(c, 0)); for (let r = 1; r <= rows; r++) ctx.lineTo(...at(c, r)); ctx.stroke(); }
    ['255, 110, 180', '110, 220, 255', '255, 225, 110', '150, 255, 170'].forEach((colour, i) => {
      const [x, aim] = [w * (0.14 + i * 0.24), w * (0.5 + 0.42 * Math.sin(t * 0.35 + i * 1.7))];
      const g = ctx.createLinearGradient(0, 0, 0, h * 0.85);
      g.addColorStop(0, `rgba(${colour}, 0.42)`); g.addColorStop(1, `rgba(${colour}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(x - h * 0.01, 0); ctx.lineTo(x + h * 0.01, 0); ctx.lineTo(aim + h * 0.14, h * 0.85); ctx.lineTo(aim - h * 0.14, h * 0.85); ctx.fill();
    });
    const [x, y, r] = [w * 0.5, h * 0.27, h * 0.075];
    ctx.strokeStyle = '#cfc6e8'; ctx.lineWidth = h * 0.004;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, y); ctx.stroke();
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = '#8b84ad'; ctx.fill(); ctx.clip();
    for (let row = -4; row < 4; row++) for (let c = 0; c < 9; c++) {
      const turn = ((c / 9 + t * 0.03) % 1) * Math.PI;
      ctx.fillStyle = `hsl(${(c * 40 + row * 25 + 360) % 360} 60% ${72 + 14 * Math.sin(t * 0.7 + c * 2 + row)}%)`;
      const half = Math.sqrt(Math.max(0, 1 - ((row + 0.5) / 4) ** 2)) * r;
      ctx.fillRect(x - Math.cos(turn) * half, y + (row / 4) * r + 1, Math.max(1, Math.sin(turn) * half * 0.3), r / 4 - 2);
    }
    ctx.restore();
  },
};

interface Pose { x: number; y: number; turn: number; wide: number; tall: number; wave: number; alpha?: number }

/** Where a creature is, by its middle. `size`: its width where it leaves by the side, else its longest side. `age`: seconds since it joined the others. Never mirrored: a drawing stays as it was made. */
const MOVES: Record<WorldPlace, (id: number, s: Scene, size: number, age: number, tall: number) => Pose> = {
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
  sky(id, { w, h, t }, size, age) {
    const wide = w + size * 1.1;
    const climb = t * 0.6 + id * 2;
    return {
      x: ((((0.5 + age * (0.035 + 0.035 * chance(id, 1))) % 1) + 1) % 1) * wide - size * 0.55,
      y: h * (0.27 + 0.42 * chance(id, 3)) + Math.sin(climb) * h * 0.06,
      turn: Math.cos(climb) * 0.1, wide: 1, tall: 1 + Math.sin(t * 5 + id) * 0.05, wave: 0,
    };
  },
  city(id, { w, h, t }, size, age, tall) {
    const wide = w + size * 1.1;
    const lane = id % 3;
    return {
      x: ((((0.5 + age * (0.045 + 0.02 * lane + 0.02 * chance(id, 1))) % 1) + 1) % 1) * wide - size * 0.55,
      y: h * (0.76 + 0.09 * lane) - tall / 2 - Math.abs(Math.sin(t * 7 + id)) * h * 0.004,
      turn: Math.sin(t * 3 + id) * 0.012, wide: 1, tall: 1, wave: 0,
    };
  },
  ice(id, { w, h, t }, size, _age, tall) {
    const glide = t * (0.22 + 0.2 * chance(id, 1)) + id * 2.4;
    return {
      x: w / 2 + (w / 2 - size * 0.6) * Math.sin(glide),
      y: h * (0.72 + 0.2 * chance(id, 4)) - tall / 2,
      // Leans into the slide.
      turn: Math.cos(glide) * 0.2, wide: 1, tall: 1, wave: 0,
    };
  },
  castle(id, { w, h, t }, size, age) {
    const time = Math.max(0, age) / (HAUNT_S * (0.8 + 0.5 * chance(id, 1)));
    const visit = Math.floor(time);
    const part = time - visit;
    const margin = size * 0.6;
    return {
      x: margin + (w - 2 * margin) * chance(id * 17 + visit, 2) + Math.sin(t * 0.5 + id) * h * 0.03,
      y: h * (0.3 + 0.42 * chance(id * 17 + visit, 3)) + Math.sin(t * 1.1 + id) * h * 0.03,
      turn: Math.sin(t * 0.7 + id) * 0.09, wide: 1, tall: 1, wave: 0,
      alpha: Math.min(1, visit ? part / 0.18 : 1, (1 - part) / 0.18),
    };
  },
  dance(id, { w, h, t }, size, _age, tall) {
    // Everybody on the same beat, one half to the left while the other half goes to the right.
    const beat = t * BEAT;
    const side = Math.sin(beat * Math.PI) * (id % 2 ? 1 : -1);
    const hop = Math.abs(Math.sin(beat * Math.PI));
    const margin = size * 0.7;
    return {
      x: margin + (w - 2 * margin) * ((id * 0.381966 + 0.2) % 1) + side * size * 0.08,
      y: h * (0.72 + 0.2 * chance(id, 4)) - tall / 2 - hop * h * 0.035,
      turn: side * 0.13, wide: 1 + (1 - hop) * 0.05, tall: 1 - (1 - hop) * 0.07, wave: 0,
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
  const pace = PACES[party.settings?.pace ?? 'normal'];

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
        const idle = MOVES[place](c.id, { ...scene, t: t * pace }, ['sea', 'sky', 'city'].includes(place) ? iw : Math.max(iw, ih), (t - it.bornAt - ARRIVAL_S) * pace, ih);
        const pose = calm ? idle : TRICKS[c.trick ?? 0](idle, trick, h);
        // Comes in big, in the middle, upright and still, then joins the others.
        const age = Math.min(1, (t - it.bornAt) / ARRIVAL_S);
        const joined = age < 0.6 ? 0 : 1 - (1 - (age - 0.6) / 0.4) ** 3;
        const x = w / 2 + (pose.x - w / 2) * joined;
        const y = h * 0.54 + (pose.y - h * 0.54) * joined;
        const zoom = Math.min(1, age * 5) * (1 + 0.9 * (1 - joined));

        // Called by its author, a ghost shows itself.
        ctx.globalAlpha = trick > 0 ? 1 : pose.alpha ?? 1;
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
        ctx.globalAlpha = 1;
      }
      first = false;
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [place, pace]);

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
