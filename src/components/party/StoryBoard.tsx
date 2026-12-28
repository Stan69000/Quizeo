/** Big screen of Le téléphone dessiné: how far everybody is, then each story, page by page. */

import { useEffect, useRef, useState } from 'react';
import { PartyView, StoryPage, Stroke } from '../../types';
import { playCountdownSound, playRevealSound } from '../../lib/sound';
import { paint, upTo } from './strokes';

/** Same as in game-server/lib/party/chain.js. */
const PAGE_MS = 4500;
const REPLAY_MS = 2800;

/** `replay`: draws it again from the first stroke. */
function Sheet({ strokes, name, replay = false }: { strokes: Stroke[]; name: string; replay?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const start = performance.now();
    let frame = 0;
    const draw = () => {
      const share = replay ? Math.min(1, (performance.now() - start) / REPLAY_MS) : 1;
      if (ref.current) paint(ref.current, share < 1 ? upTo(strokes, share) : strokes);
      if (share < 1) frame = requestAnimationFrame(draw);
    };
    draw();
    window.addEventListener('resize', draw);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize', draw); };
  }, [strokes, replay]);
  return <canvas ref={ref} className="pg-canvas" role="img" aria-label={`Dessin de ${name}`} />;
}

export function StoryBoard({ party }: { party: PartyView }) {
  if (party.stage === 'reveal') return <Story key={party.told} party={party} />;
  return (
    <div className="pg-stage">
      <h1>{party.stage === 'draw' ? 'À vos dessins !' : party.step === 1 ? 'Écrivez une phrase drôle' : 'Décrivez le dessin reçu'}</h1>
      <p className="pg-hint">Étape {party.step} sur {party.steps}, sur vos téléphones</p>
      <p className="pg-fact">{party.stage === 'draw' ? 'Dessinez la phrase que vous avez reçue, sans écrire de mots.' : 'Et ne montrez votre écran à personne.'}</p>
    </div>
  );
}

function Story({ party }: { party: PartyView }) {
  const { pages = [], told, stories, remaining_ms, duration_ms, paused } = party;
  const pageNow = () => Math.floor((duration_ms - remaining_ms) / PAGE_MS);
  const [at, setAt] = useState(pageNow);
  useEffect(() => {
    setAt(pageNow());
    if (paused) return;
    const start = performance.now() - (duration_ms - remaining_ms);
    const timer = window.setInterval(() => setAt(Math.floor((performance.now() - start) / PAGE_MS)), 100);
    return () => window.clearInterval(timer);
  }, [party]);
  const over = at >= pages.length;
  useEffect(() => { if (over) playRevealSound(true); else playCountdownSound(2); }, [at, over]);

  if (!pages.length) return <div className="pg-stage"><h1>Pas d’histoire cette fois</h1><p className="pg-fact">Personne n’a rien envoyé.</p></div>;
  const page = pages[at];
  return (
    <div className="pg-stage pg-story">
      <p className="pg-hint">{over ? 'Et voilà le travail !' : `Histoire ${told} sur ${stories}`}</p>
      {over ? (
        <ol className="pg-strip" style={{ gridTemplateColumns: `repeat(${Math.min(4, pages.length)}, minmax(0, 1fr))` }}>
          {pages.map((p, i) => <li key={i}><Page page={p} /></li>)}
        </ol>
      ) : <div className="pg-page" key={at}><Page page={page} replay first={at === 0} /></div>}
    </div>
  );
}

function Page({ page: { name, text, strokes }, replay, first }: { page: StoryPage; replay?: boolean; first?: boolean }) {
  return (
    <>
      <p>{strokes ? `${name} a dessiné` : first ? `Tout commence avec ${name}` : `${name} a écrit`}</p>
      {strokes ? <Sheet strokes={strokes} name={name} replay={replay} /> : <h1>« {text} »</h1>}
    </>
  );
}
