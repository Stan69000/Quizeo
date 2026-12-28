/** Decoration of the home screen: string lights, confetti, spinning record and crowd. */

import { CSSProperties } from 'react';

const COLORS = ['#ffd23f', '#1fd1c1', '#ffffff', '#ff8fb8', '#ff9f1c'];

const SPAN = 400;
const BULBS = Array.from({ length: 24 }, (_, i) => {
  const x = i * (SPAN / 6) + SPAN / 12;
  const t = (x % SPAN) / SPAN;
  return { x, y: 14 + 58 * (1 - (2 * t - 1) ** 2), color: COLORS[i % COLORS.length] };
});

export function StringLights() {
  return (
    <svg className="party-lights" viewBox="0 0 1600 110" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <path
        d={`M0 14 ${Array.from({ length: 4 }, (_, i) => `Q${i * SPAN + SPAN / 2} 130 ${(i + 1) * SPAN} 14`).join(' ')}`}
        fill="none" stroke="var(--party-shade)" strokeWidth="4"
      />
      {BULBS.map((b, i) => (
        <g key={b.x} transform={`translate(${b.x} ${b.y})`}>
          <rect x="-5" y="-4" width="10" height="11" rx="2" fill="var(--party-shade)" />
          <ellipse className="party-bulb" cy="20" rx="11" ry="15" fill={b.color} style={{ animationDelay: `${(i % 4) * -0.6}s` }} />
          <ellipse cx="-4" cy="15" rx="2.5" ry="5" fill="#fff" opacity="0.7" />
        </g>
      ))}
    </svg>
  );
}

// Spread by a fixed rule rather than at random, so that they never clump together.
const CONFETTI = Array.from({ length: 36 }, (_, i) => ({
  left: `${(i * 61.8) % 100}%`,
  width: 8 + (i % 3) * 4,
  height: i % 4 === 0 ? 8 + (i % 3) * 4 : 16 + (i % 2) * 6,
  borderRadius: i % 4 === 0 ? '50%' : 2,
  background: COLORS[i % COLORS.length],
  animationDuration: `${8 + (i % 5) * 1.7}s`,
  animationDelay: `${-((i * 37) % 160) / 10}s`,
  '--rest': `${(i * 23) % 70}vh`,
}) as CSSProperties);

export function Confetti() {
  return (
    <div className="party-confetti" aria-hidden="true">
      {CONFETTI.map((style, i) => <i key={i} style={style} />)}
    </div>
  );
}

/** Concert behind the online game: spotlights, crowd and, once the answer is out, the cover. */
export function Concert({ round, cover, dancing }: { round: number; cover?: string | null; dancing: boolean }) {
  const light = (i: number) => ({ '--light': COLORS[(round + i) % COLORS.length] }) as CSSProperties;
  return (
    <div className={`party-concert${dancing ? ' is-dancing' : ''}`} aria-hidden="true">
      {cover && <img key={cover} src={cover} alt="" />}
      {[0, 1, 2, 3].map((i) => <i key={i} style={light(i)} />)}
      <Crowd />
    </div>
  );
}

export function Record() {
  return (
    <div className="party-record" aria-hidden="true">
      <div className="party-record-disc">
        <svg viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="50" fill="#ffd23f" />
          <path d="M0 50a50 50 0 0 0 100 0z" fill="#ff9f1c" />
          <path d="M40 66V32l27-6v33" fill="none" stroke="#2b0a2f" strokeWidth="6" strokeLinejoin="round" />
          <ellipse cx="33" cy="67" rx="9" ry="7" fill="#2b0a2f" />
          <ellipse cx="60" cy="60" rx="9" ry="7" fill="#2b0a2f" />
          <circle cx="50" cy="50" r="3" fill="#fff" />
        </svg>
      </div>
      <div className="party-record-shine" />
    </div>
  );
}

/** One person: head, shoulders and, for some, an arm holding a phone. */
function Person({ x, size, arm, screen }: { x: number; size: number; arm: -1 | 0 | 1; screen: string }) {
  return (
    <g transform={`translate(${x} 240) scale(${size})`}>
      <path d="M-46 20V-52C-46-82-24-92 0-92S46-82 46-52V20z" />
      <circle cy="-120" r="29" />
      {arm !== 0 && (
        <g transform={`scale(${arm} 1)`}>
          <path d="M34-62 58-128 50-176" fill="none" stroke="currentColor" strokeWidth="20" strokeLinecap="round" strokeLinejoin="round" />
          <g transform="rotate(-8 50 -196)">
            <rect x="35" y="-222" width="30" height="52" rx="6" />
            <rect x="39" y="-217" width="22" height="42" rx="3" fill={screen} />
          </g>
        </g>
      )}
    </g>
  );
}

const ARMS = [1, 0, -1, 1, 0, 1, -1, 0] as const;
const row = (count: number, step: number, shift: number, scale: number) =>
  Array.from({ length: count }, (_, i) => ({
    x: shift + i * step, size: scale * (0.9 + ((i * 7) % 5) * 0.045), arm: ARMS[(i * 3 + shift) % ARMS.length], screen: COLORS[(i * 2) % COLORS.length],
  }));
const BACK = row(22, 78, 10, 0.86);
const FRONT = row(18, 98, 33, 0.8);

export function Crowd() {
  return (
    <svg className="party-crowd" viewBox="0 0 1600 240" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <g className="party-crowd-back">{BACK.map((p) => <Person key={p.x} {...p} />)}</g>
      <g className="party-crowd-front">{FRONT.map((p) => <Person key={p.x} {...p} arm={0} />)}</g>
    </svg>
  );
}
