import { useEffect, useState } from 'react';
import { Record } from '../PartyScene';

interface RoundTimerProps {
  clock: { duration: number; remaining: number };
  stopped: boolean;
}

const TICK_MS = 100;
const URGENT_S = 5;
const RADIUS = 47;
const LENGTH = 2 * Math.PI * RADIUS;

/** The record spins while the song plays, inside a ring that empties. */
export function RoundTimer({ clock, stopped }: RoundTimerProps) {
  const [left, setLeft] = useState(clock.remaining);

  useEffect(() => {
    setLeft(clock.remaining);
    if (stopped) return;
    const end = performance.now() + clock.remaining;
    const timer = window.setInterval(() => setLeft(Math.max(0, end - performance.now())), TICK_MS);
    return () => window.clearInterval(timer);
  }, [clock, stopped]);

  const seconds = Math.ceil(left / 1000);
  return (
    <div className={`net-timer${stopped ? ' is-stopped' : ''}${seconds <= URGENT_S ? ' is-urgent' : ''}`} role="timer">
      <Record />
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r={RADIUS} />
        <circle cx="50" cy="50" r={RADIUS} strokeDasharray={LENGTH} strokeDashoffset={LENGTH * (1 - (clock.duration ? left / clock.duration : 0))} transform="rotate(-90 50 50)" />
      </svg>
      <strong>{seconds}</strong>
    </div>
  );
}
