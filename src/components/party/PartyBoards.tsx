/** Big screen of the games with a board of their own: drawing, mystery photo and right number. */

import { CSSProperties, useEffect, useRef, useState } from 'react';
import { PartyView, Stroke } from '../../types';

/** Same palette and sizes as on the phone, in game-server/public/drawing.js. */
const INKS = ['#1d1d1f', '#e02b2b', '#ff8a00', '#ffd400', '#1f9d3a', '#1769e0', '#8b3fd9', '#8a5a2b', '#ffffff'];
const WIDTHS = [8, 20, 52];

function paint(canvas: HTMLCanvasElement, strokes: Stroke[]) {
  const side = Math.round(canvas.clientWidth * (window.devicePixelRatio || 1));
  if (canvas.width !== side) { canvas.width = side; canvas.height = side; }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(side / 1000, 0, 0, side / 1000, 0, 0);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 1000, 1000);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const { color, size, points } of strokes) {
    ctx.strokeStyle = INKS[color];
    ctx.lineWidth = WIDTHS[size];
    ctx.beginPath();
    ctx.moveTo(points[0], points[1]);
    // A single point still leaves a dot.
    for (let i = points.length > 2 ? 2 : 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
    ctx.stroke();
  }
}

export function Drawing({ party, strokes }: { party: PartyView; strokes: Stroke[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { stage, drawer, hint, finders = [], guesses = [], question } = party;
  useEffect(() => {
    const draw = () => { if (ref.current) paint(ref.current, strokes); };
    draw();
    window.addEventListener('resize', draw);
    return () => window.removeEventListener('resize', draw);
  }, [strokes, stage]);

  if (stage === 'pick') {
    return <div className="pg-stage"><h1>{drawer} choisit un mot</h1><p className="pg-hint">Les autres, préparez-vous à deviner</p></div>;
  }
  const over = stage === 'reveal';
  return (
    <div className="pg-stage pg-split">
      <canvas ref={ref} className="pg-canvas" role="img" aria-label={`Dessin de ${drawer}`} />
      <div className="pg-side">
        <p>{over ? 'C’était' : `${drawer} dessine`}</p>
        <h1 className={over ? '' : 'pg-letters'} aria-label={over ? undefined : 'Mot à deviner'}>{over ? question : hint?.split('').join(' ')}</h1>
        {over && finders.length === 0 && <p className="pg-hint">Personne n’a trouvé</p>}
        {finders.length > 0 && <ul className="pg-found">{finders.map((name) => <li key={name}>{name} a trouvé</li>)}</ul>}
        {!over && <ul className="pg-tries" aria-label="Essais">{guesses.map((g, i) => <li key={i}><b>{g.name}</b> {g.text}</li>)}</ul>}
      </div>
    </div>
  );
}

/** How much closer than the whole picture the round starts. */
const CLOSE_UP = 9;

export function MysteryPhoto({ party }: { party: PartyView }) {
  const { stage, photo, preload, options, remaining_ms, duration_ms, paused } = party;
  const over = stage === 'reveal';
  const [broken, setBroken] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);
  useEffect(() => { if (preload) new Image().src = preload; }, [preload]);
  useEffect(() => {
    const image = imageRef.current;
    if (!image) return;
    if (over) { image.style.transform = 'scale(1)'; return; }
    const end = performance.now() + remaining_ms;
    let frame = 0;
    const move = () => {
      const left = paused ? remaining_ms : Math.max(0, end - performance.now());
      image.style.transform = `scale(${CLOSE_UP ** (left / duration_ms)})`;
      if (left > 0 && !paused) frame = requestAnimationFrame(move);
    };
    move();
    return () => cancelAnimationFrame(frame);
  }, [over, paused, remaining_ms, duration_ms]);

  const truth = options.find((o) => o.truth);
  return (
    <div className="pg-stage pg-split">
      <figure className="pg-frame">
        {photo && !broken && (
          <img ref={imageRef} src={photo.image} alt={over ? truth?.text : 'Photo à reconnaître'}
            style={{ transformOrigin: `${photo.focus[0]}% ${photo.focus[1]}%` } as CSSProperties} onError={() => setBroken(true)} />
        )}
        {broken && <p>La photo ne se charge pas. Passez à la suivante.</p>}
        {photo?.credit && <figcaption>{photo.credit}</figcaption>}
      </figure>
      <div className="pg-side">
        <h1>{over ? truth?.text : party.question}</h1>
        {over
          ? <p className="pg-hint">{truth?.voters?.length ? `Trouvé par ${truth.voters.length > 6 ? `${truth.voters.length} joueurs` : truth.voters.join(', ')}` : 'Personne n’a trouvé'}</p>
          : <ul className="pg-options pg-options--side">{options.map((o) => <li key={o.text}>{o.text}</li>)}</ul>}
      </div>
    </div>
  );
}

const SHOWN = 6;
const delay = (i: number) => ({ animationDelay: `${i * 0.45}s` }) as CSSProperties;

/** The furthest guess first, then the true answer. */
export function NumberReveal({ party }: { party: PartyView }) {
  const { guesses = [], answer = 0, unit, year, fact } = party;
  const show = (n: number) => (year ? String(n) : n.toLocaleString('fr'));
  const shown = guesses.slice(0, SHOWN);
  return (
    <>
      <ol className="pg-guesses">
        {shown.map((g, i) => (
          <li key={g.name} className={g.gain ? 'is-paid' : ''} style={delay(shown.length - 1 - i)}>
            <span>{g.name}</span><strong>{show(g.guess ?? 0)}</strong><b>{g.gain ? `+${g.gain.toLocaleString('fr')}` : ''}</b>
          </li>
        ))}
      </ol>
      {guesses.length === 0 && <p className="pg-fact">Personne n’a répondu.</p>}
      <p className="pg-answer" style={delay(shown.length)}>{show(answer)} {unit}</p>
      {fact && <p className="pg-fact" style={delay(shown.length + 1)}>{fact}</p>}
    </>
  );
}

export function TogetherReveal({ party }: { party: PartyView }) {
  const { options, won = 0 } = party;
  const shown = [...options.slice(0, 11)].reverse();
  return (
    <>
      <ul className="pg-options pg-options--reveal">
        {shown.map((o, i) => (
          <li key={o.text} className={o.chosen ? 'is-shared' : ''} style={delay(i)}>
            <strong>{o.text}</strong>
            <small>{(o.voters?.length ?? 0) > 6 ? `${o.voters?.length} joueurs` : o.voters?.join(', ')}</small>
          </li>
        ))}
      </ul>
      <p className="pg-hint" style={delay(shown.length)}>
        {options.length === 0 ? 'Pas de réponse cette fois' : won === 0 ? 'Que des idées différentes !' : options.length === 1 ? `Tous ensemble ! +${won.toLocaleString('fr')}` : `+${won.toLocaleString('fr')} pour l’équipe`}
      </p>
    </>
  );
}
