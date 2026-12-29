/** A drawing received from a phone, stroke by stroke, in whole numbers on a square of 1000 by 1000. */

const SIDE = 1000;
const COLOURS = 9;
const SIZES = 3;
// Same limits on the phone, in game-server/public/drawing.js, which says so when the sheet is full.
const MAX_STROKES = 600;
const MAX_POINTS = 12_000;

const areCoordinates = (points) => Array.isArray(points) && points.length >= 2 && points.length % 2 === 0 && points.every((n) => Number.isInteger(n) && n >= 0 && n <= SIDE);
const isPen = (color, size) => Number.isInteger(color) && color >= 0 && color < COLOURS && Number.isInteger(size) && size >= 0 && size < SIZES;

class Sheet {
  constructor() {
    // `open`: whether the last stroke can go on. The rest of a refused one must not join the previous one.
    Object.assign(this, { strokes: [], points: 0, open: false });
  }

  /** Returns what a screen following the drawing needs, or null when the message is refused. */
  apply({ op, color, size, points, strokes }) {
    const { open } = this;
    if (op !== 'more') this.open = false;
    if (op === 'undo') {
      // A model or a part goes away as it came: in one go.
      let last;
      do {
        last = this.strokes.pop();
        this.points -= (last?.points.length ?? 0) / 2;
      } while (last?.joined);
    } else if (op === 'stamp') {
      if (!Array.isArray(strokes) || !strokes.length || this.strokes.length + strokes.length > MAX_STROKES || !strokes.every((s) => s && isPen(s.color, s.size) && areCoordinates(s.points))) return null;
      const added = strokes.reduce((n, s) => n + s.points.length / 2, 0);
      if (this.points + added > MAX_POINTS) return null;
      this.strokes.push(...strokes.map((s, i) => ({ color: s.color, size: s.size, points: s.points, ...(i ? { joined: true } : {}) })));
      this.points += added;
    } else if (op === 'clear') { this.strokes = []; this.points = 0; }
    else {
      if (!areCoordinates(points)) return null;
      if (this.points + points.length / 2 > MAX_POINTS) { this.open = false; return null; }
      if (op === 'start') {
        if (!isPen(color, size) || this.strokes.length >= MAX_STROKES) return null;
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
