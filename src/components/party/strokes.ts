/** Drawings received from the phones, on a square of 1000 by 1000. */

import { Stroke } from '../../types';

/** Same palette and sizes as on the phone, in game-server/public/drawing.js. */
export const INKS = ['#1d1d1f', '#e02b2b', '#ff8a00', '#ffd400', '#1f9d3a', '#1769e0', '#8b3fd9', '#8a5a2b', '#ffffff'];
const ERASER = INKS.length - 1;
export const WIDTHS = [8, 20, 52];

function trace(ctx: CanvasRenderingContext2D, { size, points }: Stroke) {
  ctx.lineWidth = WIDTHS[size];
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  // A single point still leaves a dot.
  for (let i = points.length > 2 ? 2 : 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.stroke();
}

export function paint(canvas: HTMLCanvasElement, strokes: Stroke[]) {
  const side = Math.round(canvas.clientWidth * (window.devicePixelRatio || 1));
  if (canvas.width !== side) { canvas.width = side; canvas.height = side; }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(side / 1000, 0, 0, side / 1000, 0, 0);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 1000, 1000);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const stroke of strokes) {
    ctx.strokeStyle = INKS[stroke.color];
    trace(ctx, stroke);
  }
}

/** The beginning of a drawing, to show it being made. `share` goes from 0 to 1. */
export function upTo(strokes: Stroke[], share: number): Stroke[] {
  let left = Math.ceil(strokes.reduce((n, s) => n + s.points.length / 2, 0) * share);
  const shown: Stroke[] = [];
  for (const s of strokes) {
    if (left <= 0) break;
    shown.push({ ...s, points: s.points.slice(0, left * 2) });
    left -= s.points.length / 2;
  }
  return shown;
}

const CUTOUT = 720;
/** White edge around the drawing, like a sticker: a black line stays visible on a dark scenery. */
const EDGE = 13;

/**
 * The drawing cut out of its sheet, without changing a line of it. What the lines enclose stays white like the sheet,
 * even when they do not quite meet.
 */
export function cutOut(strokes: Stroke[]): HTMLCanvasElement {
  const ink = document.createElement('canvas');
  ink.width = ink.height = CUTOUT;
  const pen = ink.getContext('2d')!;
  pen.setTransform(CUTOUT / 1000, 0, 0, CUTOUT / 1000, 0, 0);
  pen.lineCap = 'round';
  pen.lineJoin = 'round';
  for (const stroke of strokes) {
    pen.globalCompositeOperation = stroke.color === ERASER ? 'destination-out' : 'source-over';
    pen.strokeStyle = INKS[stroke.color];
    trace(pen, stroke);
  }

  const side = CUTOUT + EDGE * 2 + 2;
  const full = document.createElement('canvas');
  full.width = full.height = side;
  const ctx = full.getContext('2d', { willReadFrequently: true })!;
  for (let i = 0; i < 32; i++) {
    const angle = (i / 32) * Math.PI * 2;
    ctx.drawImage(ink, EDGE + 1 + Math.cos(angle) * EDGE, EDGE + 1 + Math.sin(angle) * EDGE);
  }
  ctx.drawImage(ink, EDGE + 1, EDGE + 1);
  const image = ctx.getImageData(0, 0, side, side);
  const { data } = image;
  const outside = new Uint8Array(side * side);
  const queue: number[] = [];
  const visit = (x: number, y: number) => {
    const i = y * side + x;
    if (x < 0 || y < 0 || x >= side || y >= side || outside[i] || data[i * 4 + 3] > 128) return;
    outside[i] = 1;
    queue.push(i);
  };
  // The border is always empty, so one corner reaches all that is outside.
  visit(0, 0);
  while (queue.length) {
    const i = queue.pop()!;
    const [x, y] = [i % side, Math.floor(i / side)];
    visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1);
  }
  let [left, top, right, bottom] = [side, side, 0, 0];
  for (let i = 0; i < outside.length; i++) {
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
    if (!outside[i]) data[i * 4 + 3] = 255;
    if (!data[i * 4 + 3]) continue;
    const [x, y] = [i % side, Math.floor(i / side)];
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  const cut = document.createElement('canvas');
  cut.width = Math.max(1, right - left + 1);
  cut.height = Math.max(1, bottom - top + 1);
  // Everything rubbed out: nothing to show.
  if (right >= left) {
    ctx.putImageData(image, 0, 0);
    ctx.drawImage(ink, EDGE + 1, EDGE + 1);
    cut.getContext('2d')!.drawImage(full, left, top, cut.width, cut.height, 0, 0, cut.width, cut.height);
  }
  return cut;
}

/** Half a sheet: a smaller drawing stays smaller on the big screen too. */
export const SMALLEST = CUTOUT / 2;
