/** A drawing received from a phone, stroke by stroke, in whole numbers on a square of 1000 by 1000. */

const SIDE = 1000;
const COLOURS = 9;
const SIZES = 3;
// Same limits on the phone, in game-server/public/drawing.js, which says so when the sheet is full.
const MAX_STROKES = 600;
const MAX_POINTS = 12_000;

class Sheet {
  constructor() {
    // `open`: whether the last stroke can go on. The rest of a refused one must not join the previous one.
    Object.assign(this, { strokes: [], points: 0, open: false });
  }

  /** Returns what a screen following the drawing needs, or null when the message is refused. */
  apply({ op, color, size, points }) {
    const { open } = this;
    if (op !== 'more') this.open = false;
    if (op === 'undo') this.points -= (this.strokes.pop()?.points.length ?? 0) / 2;
    else if (op === 'clear') { this.strokes = []; this.points = 0; }
    else {
      if (!Array.isArray(points) || points.length < 2 || points.length % 2 || !points.every((n) => Number.isInteger(n) && n >= 0 && n <= SIDE)) return null;
      if (this.points + points.length / 2 > MAX_POINTS) { this.open = false; return null; }
      if (op === 'start') {
        if (!Number.isInteger(color) || color < 0 || color >= COLOURS || !Number.isInteger(size) || size < 0 || size >= SIZES || this.strokes.length >= MAX_STROKES) return null;
        this.strokes.push({ color, size, points });
        this.open = true;
      } else if (op === 'more' && open) this.strokes.at(-1).points.push(...points);
      else return null;
      this.points += points.length / 2;
      return op === 'start' ? { op, stroke: { color, size, points } } : { op, points };
    }
    return { op: 'all', strokes: this.strokes };
  }
}

module.exports = { Sheet };
