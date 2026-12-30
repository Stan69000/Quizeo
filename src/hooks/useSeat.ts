import { useCallback, useEffect, useState } from 'react';

/** Kept for this tab, like the room itself. */
const SEAT_KEY = 'quizeo-seat';
const saved = () => { try { return sessionStorage.getItem(SEAT_KEY) ?? ''; } catch { return ''; } };

/** Without a big screen, whoever opened the room plays on the same phone: the players' page runs in a frame of this one (see SeatFrame.tsx). */
export function useSeat(send: (msg: { type: 'kick_player'; name: string }) => void) {
  const [name, setName] = useState(saved);
  const [problem, setProblem] = useState('');

  const change = useCallback((next: string, why = '') => {
    try { if (next) sessionStorage.setItem(SEAT_KEY, next); else sessionStorage.removeItem(SEAT_KEY); } catch { /* private browsing */ }
    setName(next);
    setProblem(why);
  }, []);

  useEffect(() => {
    const listen = ({ origin, data }: MessageEvent) => {
      if (origin !== window.location.origin || typeof data?.quizeoSeat !== 'string') return;
      change('', data.quizeoSeat === 'kicked' ? '' : data.quizeoSeat);
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, [change]);

  return { name, problem, take: (next: string) => change(next), leave: () => { send({ type: 'kick_player', name }); change(''); } };
}

export type Seat = ReturnType<typeof useSeat>;
