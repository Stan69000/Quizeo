/** The picture of L'œil de lynx: simple things, each in one colour, that nobody can mistake for another. */

import { ReactNode } from 'react';
import { PartyScene } from '../../types';

/** Same names as KINDS and COLOURS in game-server/lib/party/lynx.js. */
const COLOURS: Record<string, string> = { red: '#e02b2b', blue: '#1769e0', yellow: '#ffd400', green: '#1f9d3a', purple: '#8b3fd9', orange: '#ff8a00' };
const line = { fill: 'none' } as const;
const THINGS: Record<string, ReactNode> = {
  cat: <><path d="M18 40 22 10l18 14h20l18-14 4 30q4 44-32 46Q14 84 18 40z" /><path d="M36 48v5M64 48v5M50 60v6M50 66q-6 8-12 3M50 66q6 8 12 3M16 60 2 56M16 68 3 72M84 60l14-4M84 68l13 4" {...line} /></>,
  balloon: <><path d="M50 72Q18 56 20 34 24 6 50 6t30 28q2 22-30 38zM44 80l6-8 6 8z" /><path d="M50 80q-8 8 0 18M34 28q3-10 12-12" {...line} /></>,
  flower: <><path d="M50 58v40" {...line} /><path d="M50 84q18-2 22-16-20 0-22 16z" /><path d="M50 30q-10-26 6-26t0 26q22-18 28-2T60 40q22 14 8 24T50 46q-4 26-18 18t8-24Q12 44 16 28t24 2q4 4 10 0z" /><circle cx="50" cy="37" r="9" fill="#fff" /></>,
  car: <><path d="M6 68V50q0-6 8-7l12-3 12-18h28l14 18 8 3q8 2 8 8v17z" /><path d="M34 40l8-12h9v12zM58 28h6l9 12H58z" fill="#fff" /><circle cx="28" cy="70" r="11" fill="#fff" /><circle cx="74" cy="70" r="11" fill="#fff" /></>,
  umbrella: <><path d="M50 48v36q0 10-9 10t-9-9" {...line} /><path d="M6 50Q12 10 50 8t44 42q-8-9-15 0-7-9-14 0-8-9-15 0-7-9-15 0-7-9-14 0-8-9-15 0z" /></>,
  fish: <><path d="M8 50q28-38 62-6l22-20v52L70 56q-34 32-62-6z" /><path d="M46 36q8 14 0 28" {...line} /><circle cx="28" cy="46" r="3" fill="#2b0a2f" /></>,
  bird: <><path d="M18 40Q20 18 42 20q20 2 24 20l28-8q-8 40-42 42-32 0-34-34z" /><path d="M18 36 2 42l17 7z" fill="#fff" /><path d="M44 46q8 18 26 8M44 74v18M56 73v19" {...line} /><circle cx="33" cy="34" r="3" fill="#2b0a2f" /></>,
  house: <><path d="M16 46h68v46H16z" fill="#fff" /><path d="M6 48 50 10l44 38zM42 92V64h16v28z" /></>,
  mushroom: <><path d="M38 52h24q-2 22 6 40H32q8-18 6-40z" fill="#fff" /><path d="M6 54Q8 12 50 10t44 44z" /><circle cx="34" cy="34" r="6" fill="#fff" /><circle cx="60" cy="26" r="5" fill="#fff" /><circle cx="70" cy="43" r="5" fill="#fff" /></>,
  kite: <><path d="M56 4 84 36 44 70 26 30z" /><path d="M56 4 44 70M26 30l58 6M44 70q-14 4-10 12t-14 14" {...line} /></>,
  gift: <><path d="M14 42h72v50H14zM8 26h84v18H8z" /><path d="M44 26h12v66H44z" fill="#fff" /><path d="M50 26Q26 24 30 10t20 16q16-30 22-14T50 26z" fill="#fff" /></>,
  boat: <><path d="M6 66h88L80 90H22z" /><path d="M48 60V8M54 14l30 44H54zM42 22 16 58h26z" fill="#fff" /></>,
};
/** Never more than the room left between two of them in lynx.js. */
const SIZE = 215;

/** `mark`: those the answer is about, once it is known. */
export function LynxScene({ scene, over }: { scene: PartyScene; over: boolean }) {
  const { items, mark } = scene;
  return (
    <svg className="pg-scene" viewBox="0 0 1600 840" role="img" aria-label="Dessin à retenir">
      {items.map(({ kind, colour, flip, x, y }, i) => (
        <g key={i} opacity={over && mark.length > 0 && !mark.includes(i) ? 0.25 : 1} fill={COLOURS[colour]}
          transform={`translate(${x} ${y}) scale(${(flip ? -SIZE : SIZE) / 100} ${SIZE / 100}) translate(-50 -50)`}>
          {THINGS[kind]}
        </g>
      ))}
    </svg>
  );
}
