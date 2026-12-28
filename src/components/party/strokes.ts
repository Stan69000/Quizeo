/** Drawings received from the phones, on a square of 1000 by 1000. */

import { Stroke } from '../../types';

/** Same palette and sizes as on the phone, in game-server/public/drawing.js. */
const INKS = ['#1d1d1f', '#e02b2b', '#ff8a00', '#ffd400', '#1f9d3a', '#1769e0', '#8b3fd9', '#8a5a2b', '#ffffff'];
const ERASER = INKS.length - 1;
const WIDTHS = [8, 20, 52];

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

const CUTOUT = 480;

/** The drawing without its sheet: what is enclosed by lines is filled in white, the rest is transparent. */
export function cutOut(strokes: Stroke[]): HTMLCanvasElement {
  const full = document.createElement('canvas');
  full.width = full.height = CUTOUT;
  const ctx = full.getContext('2d', { willReadFrequently: true })!;
  ctx.setTransform(CUTOUT / 1000, 0, 0, CUTOUT / 1000, 0, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const stroke of strokes) {
    ctx.globalCompositeOperation = stroke.color === ERASER ? 'destination-out' : 'source-over';
    ctx.strokeStyle = INKS[stroke.color];
    trace(ctx, stroke);
  }
  const image = ctx.getImageData(0, 0, CUTOUT, CUTOUT);
  const { data } = image;
  const outside = new Uint8Array(CUTOUT * CUTOUT);
  const queue: number[] = [];
  const visit = (x: number, y: number) => {
    const i = y * CUTOUT + x;
    if (x < 0 || y < 0 || x >= CUTOUT || y >= CUTOUT || outside[i] || data[i * 4 + 3] > 60) return;
    outside[i] = 1;
    queue.push(i);
  };
  for (let k = 0; k < CUTOUT; k++) { visit(k, 0); visit(k, CUTOUT - 1); visit(0, k); visit(CUTOUT - 1, k); }
  while (queue.length) {
    const i = queue.pop()!;
    const [x, y] = [i % CUTOUT, Math.floor(i / CUTOUT)];
    visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1);
  }
  let [left, top, right, bottom] = [CUTOUT, CUTOUT, 0, 0];
  for (let i = 0; i < outside.length; i++) {
    const alpha = data[i * 4 + 3];
    if (outside[i] && alpha === 0) continue;
    const [x, y] = [i % CUTOUT, Math.floor(i / CUTOUT)];
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    if (outside[i]) continue;
    for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.round((data[i * 4 + c] * alpha + 255 * (255 - alpha)) / 255);
    data[i * 4 + 3] = 255;
  }
  const cut = document.createElement('canvas');
  cut.width = Math.max(1, right - left + 1);
  cut.height = Math.max(1, bottom - top + 1);
  // Everything rubbed out: nothing to show.
  if (right >= left) {
    ctx.putImageData(image, 0, 0);
    cut.getContext('2d')!.drawImage(full, left, top, cut.width, cut.height, 0, 0, cut.width, cut.height);
  }
  return cut;
}
