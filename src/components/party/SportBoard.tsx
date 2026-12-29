/** Big screen of Défis sportifs: what to do, then how everybody is doing. */

import { ReactNode, useEffect } from 'react';
import { Runs } from '../../hooks/useNetworkGame';
import { playBuzzSound, playCountdownSound } from '../../lib/sound';
import { PartyView } from '../../types';

const line = { fill: 'none', stroke: '#2b0a2f', strokeWidth: 7, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const head = { fill: '#fff', stroke: '#2b0a2f', strokeWidth: 6 };
/** `is-top` goes down in a squat. */
const POSES: Record<string, ReactNode> = {
  squat: <><g className="is-top"><circle cx="50" cy="17" r="10" {...head} /><path d="M50 29v26M50 36l20 6 14-4M50 36l-6 8 22 2" {...line} /></g><path d="M50 62 68 70l-8 24M50 62 34 74l4 20" {...line} /></>,
  jump: <><circle cx="50" cy="15" r="10" {...head} /><path d="M50 27v30M50 34 30 22M50 34l20-12M50 57l-8 14 4 16M50 57l8 14-4 16" {...line} /></>,
  knee: <><circle cx="50" cy="15" r="10" {...head} /><path d="M50 27v30M50 34 34 46l10 10M50 34l16 8-4 14M50 57l20-4 2 18M50 57l-4 18-2 18" {...line} /></>,
  light: <><rect x="32" y="6" width="36" height="66" rx="14" {...head} fill="#2b0a2f" /><circle cx="50" cy="24" r="11" fill="#ff5b50" /><circle cx="50" cy="53" r="11" fill="#5fdc6a" /><path d="M50 74v20M36 94h28" {...line} /></>,
  flamingo: <><circle cx="50" cy="15" r="10" {...head} /><path d="M50 27v32M50 34 20 30M50 34l30-4M50 59v35h7M50 59l18 8-18 10" {...line} /></>,
  statue: <><circle cx="50" cy="15" r="10" {...head} /><path d="M50 27v32M50 36 32 24l6-16M50 36l20 8-14 10M50 59 36 94M50 59l16 14v21M22 97h56" {...line} /></>,
  tiptoe: <><circle cx="50" cy="20" r="9" {...head} /><path d="M50 32v26M50 38Q16 32 34 6M50 38q34-6 16-32M50 58l-9 27 2 10M50 58l9 27-2 10" {...line} /></>,
};

const seconds = (ms: number) => `${Math.round(ms / 1000)} s`;

export function SportBoard({ party, runs }: { party: PartyView; runs: Runs }) {
  const { sport, effort, stage, question } = party;
  const light = sport?.light;
  useEffect(() => { if (light) (light === 'red' ? () => playBuzzSound(1) : () => playCountdownSound(1))(); }, [light]);
  if (!sport || !effort) return null;
  const hold = sport.kind === 'hold';
  const over = stage === 'reveal';
  const lanes = effort.lanes.map((l) => ({ ...l, at: over ? l.at : runs[l.name]?.at ?? l.at }));
  const best = Math.max(0, ...lanes.map((l) => l.gain));

  if (stage === 'marks') {
    return (
      <div className="pg-stage">
        <svg viewBox="0 0 100 100" className={`pg-sport-art is-${sport.id}`} aria-hidden="true">{POSES[sport.id]}</svg>
        <h1>{question}</h1>
        <p className="pg-hint">{sport.call}</p>
        <p className="pg-fact">Faites de la place autour de vous. Regardez votre écran pour savoir comment le tenir.</p>
      </div>
    );
  }
  const title = over ? question : stage === 'check' ? 'Ont-ils vraiment tenu ?' : light === 'red' ? 'Stop, plus un geste !' : light === 'green' ? 'Courez sur place !' : sport.call;
  return (
    <div className="pg-stage">
      {!over && stage !== 'check' && <svg viewBox="0 0 100 100" className={`pg-sport-art is-${light ? (light === 'green' ? 'knee' : 'statue') : sport.id}`} aria-hidden="true">{POSES[light ? (light === 'green' ? 'knee' : 'statue') : sport.id]}</svg>}
      <h1 className={over ? 'is-long' : ''}>{title}</h1>
      <ul className="pg-efforts">
        {(over ? [...lanes].sort((a, b) => b.gain - a.gain) : lanes).map((l) => (
          <li key={l.name} className={over && best > 0 && l.gain === best ? 'is-best' : !over && l.fell ? 'is-down' : ''}>
            <strong>{l.name}</strong>
            {hold ? <b>{l.held === null ? (over ? '0 s' : 'tient bon') : seconds(l.held)}{over && l.doubted && <small> a bougé</small>}</b> : <b>{l.at}{l.caught > 0 && over && <small> vu {l.caught} fois</small>}</b>}
          </li>
        ))}
      </ul>
    </div>
  );
}
