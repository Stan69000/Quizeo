/** Big screen of the games of speed, bluff and disguise: La course folle, Le voleur de trésor, Vrai ou fou ?, L'œil de lynx, Le grand huit, Le monstre à plusieurs, Le chef d'orchestre secret, Spécial Disney. */

import { CSSProperties, useEffect, useMemo } from 'react';
import { Runs } from '../../hooks/useNetworkGame';
import { playBoomSound, playTickSound } from '../../lib/sound';
import { PartyGameId, PartyView, Stroke } from '../../types';
import { GameArt } from './games';
import { LynxScene } from './LynxScene';
import { INKS, WIDTHS, cutOut } from './strokes';

const delay = (i: number, step = 0.35) => ({ animationDelay: `${i * step}s` }) as CSSProperties;
const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : names[0] ?? '');
const signed = (n: number) => `${n < 0 ? '−' : '+'}${Math.abs(n).toLocaleString('fr')}`;
const nth = (rank: number) => (rank === 1 ? '1er' : `${rank}e`);

type Lane = NonNullable<PartyView['race']>['lanes'][number];

function Runner({ lane, steps }: { lane: Lane; steps: number }) {
  // The name says it all: the strokes come again with each message.
  const picture = useMemo(() => cutOut(lane.strokes).toDataURL(), [lane.animal]);
  return (
    <div className="pg-runner" style={{ '--at': lane.at / steps } as CSSProperties}>
      <div key={lane.jumps} className={lane.jumps && !lane.place ? 'is-jumping' : ''}><img src={picture} alt={lane.animal} className={lane.at % 2 ? 'is-odd' : ''} /></div>
    </div>
  );
}

export function RaceBoard({ party, runs }: { party: PartyView; runs: Runs }) {
  const { race, stage } = party;
  if (!race) return null;
  const { steps, hurdles } = race;
  const lanes = race.lanes.map((lane) => ({ ...lane, ...runs[lane.name] }));
  const winner = lanes.find((l) => l.place === 1);
  const title = stage === 'marks' ? 'À vos marques…' : stage === 'run' ? 'Courez !' : winner ? `${winner.name} gagne la course !` : 'Personne n’est arrivé !';
  return (
    <div className="pg-stage pg-track" style={{ '--lanes': lanes.length } as CSSProperties}>
      <h1 className="is-long">{title}</h1>
      <ul>
        {lanes.map((lane) => (
          <li key={lane.name}>
            <strong>{lane.name}</strong>
            <div>
              {hurdles.map((h, i) => <i key={h} className={i < lane.jumps ? 'is-passed' : ''} style={{ '--at': h / steps } as CSSProperties} />)}
              <Runner lane={lane} steps={steps} />
            </div>
            <b>{lane.place ? nth(lane.place) : ''}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function StealBoard({ stage, loot, question }: PartyView) {
  if (!loot) return null;
  const { chest, moves } = loot;
  if (stage !== 'reveal') {
    return (
      <div className="pg-stage">
        <h1 className="is-long">{question}</h1>
        <GameArt id="steal" />
        <p className="pg-answer">{chest.toLocaleString('fr')} points</p>
        <ul className="pg-chips">
          <li>Prendre<small>Le coffre se partage</small></li>
          <li>Monter la garde<small>+100, et +200 par voleur attrapé</small></li>
          <li>Voler quelqu’un<small>Sa part, ou −200 s’il montait la garde</small></li>
        </ul>
      </div>
    );
  }
  const best = moves[moves.length - 1];
  return (
    <div className="pg-stage">
      <h1 className="is-long">{!best ? 'Personne n’a choisi' : best.gain > 0 ? 'Et le butin va à…' : 'Tout le monde repart les mains vides !'}</h1>
      <ul className={`pg-lines ${moves.length > 6 ? '' : 'is-single'}`}>
        {moves.map(({ name, act, target, caught, gain }, i) => (
          <li key={name} className={caught ? 'is-caught' : gain > 0 && gain === best.gain ? 'is-good' : ''} style={delay(i)}>
            <strong>{name}</strong>
            <span>{act === 'guard' ? 'montait la garde' : act === 'take' ? (gain ? 'a pris sa part' : 's’est fait voler sa part') : caught ? `s’est fait attraper par ${target}` : gain ? `a volé ${target}` : `a volé ${target}, qui n’avait rien`}</span>
            <b>{signed(gain)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CrazyBoard({ stage, crazy, question, fact }: PartyView) {
  if (!crazy) return null;
  if (stage !== 'reveal') {
    return (
      <div className="pg-stage">
        <h1>{question}</h1>
        <p className="pg-hint">Vrai ou faux ? Choisissez votre mise</p>
      </div>
    );
  }
  return (
    <div className="pg-stage">
      <h1 className="is-long">{question}</h1>
      <p className={`pg-answer ${crazy.truth ? '' : 'is-false'}`}>{crazy.truth ? 'C’est vrai !' : 'C’est faux !'}</p>
      <p className="pg-fact" style={delay(1)}>{fact}</p>
      <ul className="pg-lines is-tight">
        {crazy.bets.slice(0, 12).map(({ name, said, gain }, i) => <li key={name} className={said === crazy.truth ? 'is-good' : ''} style={delay(i + 2, 0.15)}><strong>{name}</strong><b>{signed(gain)}</b></li>)}
      </ul>
    </div>
  );
}

function LynxBoard({ stage, scene, question, options }: PartyView) {
  const truth = options.find((o) => o.truth);
  if (stage === 'vote') {
    return (
      <div className="pg-stage">
        <h1>{question}</h1>
        <ul className="pg-options pg-options--four">{options.map((o) => <li key={o.text}>{o.text}</li>)}</ul>
      </div>
    );
  }
  const over = stage === 'reveal';
  return (
    <div className="pg-stage pg-lynx-stage">
      <h1 className="is-long">{question}{over && <> <em>{truth?.text}</em></>}</h1>
      {scene && <LynxScene scene={scene} over={over} />}
      {over && <p className="pg-fact">{truth?.voters?.length ? `Bien vu ${truth.voters.length > 6 ? `par ${truth.voters.length} joueurs` : list(truth.voters)} !` : 'Personne n’a trouvé'}</p>}
    </div>
  );
}

const LEVELS = ['Pour tous', 'Pour ceux qui ont vu le film', 'Pour les vrais fans'];

function TaleBoard({ stage, tale, question, options, fact }: PartyView) {
  if (!tale) return null;
  const over = stage === 'reveal';
  const truth = options.find((o) => o.truth);
  return (
    <div className="pg-stage">
      <p className="pg-hint">{over ? tale.film : `${LEVELS[tale.level - 1]} · ${tale.prize} points`}</p>
      <h1 className={over ? 'is-long' : ''}>{question}</h1>
      <ul className="pg-options pg-options--four">{options.map((o) => <li key={o.text} className={!over ? '' : o.truth ? 'is-truth' : 'is-lost'}>{o.text}{truth && o.truth && o.voters && o.voters.length > 0 && <small>{o.voters.length > 6 ? `${o.voters.length} joueurs` : list(o.voters)}</small>}</li>)}</ul>
      {over && <p className="pg-fact" style={delay(1)}>{fact}</p>}
      {over && <p className="pg-idea" style={delay(3)}><strong>À découvrir :</strong> {tale.idea}</p>}
    </div>
  );
}

/** Along the track in the shape of an eight, half of the riders in each loop, never where it crosses itself. */
function seat(i: number, count: number): CSSProperties {
  const left = Math.ceil(count / 2);
  const [rank, size, turn] = i < left ? [i, left, Math.PI] : [i - left, count - left, 0];
  const t = turn - Math.PI / 2 + (Math.PI * (rank + 1)) / (size + 1);
  const x = `${50 + 42 * Math.cos(t)}%`;
  return { '--x': x, left: x, top: `${50 + 33 * Math.sin(2 * t)}%` } as CSSProperties;
}

function SparkBoard({ stage, spark }: PartyView) {
  const { holder, missed, riders, turn } = spark ?? { holder: null, missed: null, riders: [], turn: 0 };
  useEffect(() => { if (stage === 'ride') playTickSound(); }, [stage, turn]);
  useEffect(() => { if (missed) playBoomSound(); }, [missed, stage]);
  const at = riders.findIndex((r) => r.name === holder);
  const last = riders.filter((r) => r.lives);
  const title = stage === 'reveal' ? (last.length ? `${list(last.map((r) => r.name))} ${last.length > 1 ? 'restent' : 'reste'} à bord !` : 'Tout le monde est descendu !')
    : holder ? `Touche, ${holder} !` : missed ? `${missed} s’est brûlé les doigts !` : 'Attention au départ…';
  return (
    <div className="pg-stage pg-loop">
      <h1 className="is-long">{title}</h1>
      <div>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M50 50C62 9 92 6 92 50S62 91 50 50 8 6 8 50s30 41 42 0z" /></svg>
        <ul>
          {riders.map((r, i) => (
            <li key={r.name} className={r.name === holder ? 'is-on' : r.lives ? '' : 'is-out'} style={seat(i, riders.length)}>
              {r.name}<small>{r.lives ? '♥'.repeat(r.lives) : 'descendu'}</small>
            </li>
          ))}
        </ul>
        {at >= 0 && <i className="pg-spark-dot" style={seat(at, riders.length)} />}
      </div>
    </div>
  );
}

const PART_NAMES = ['Tête', 'Ventre', 'Jambes'];
const CALLS = ['Dessinez une tête', 'Dessinez un ventre et des bras', 'Dessinez des jambes'];
/** Height of one part. Same as TALL in game-server/public/models.js. */
const TALL = 600;

function Strokes({ strokes }: { strokes: Stroke[] }) {
  return <>{strokes.map(({ color, size, points }, i) => <polyline key={i} points={(points.length > 2 ? points : [...points, ...points]).join(' ')} stroke={INKS[color]} strokeWidth={WIDTHS[size]} />)}</>;
}

function MonsterBoard({ stage, monster, step = 1, steps, told, stories }: PartyView) {
  if (stage !== 'reveal' || !monster) {
    return (
      <div className="pg-stage">
        <h1>{CALLS[step - 1]}</h1>
        <p className="pg-hint">Étape {step} sur {steps}, sur vos téléphones</p>
        <p className="pg-fact">Finissez bien sur les repères : quelqu’un d’autre dessine la suite, sans voir votre feuille.</p>
      </div>
    );
  }
  return (
    <div className="pg-stage pg-split pg-dance">
      <svg viewBox={`-60 -40 1120 ${3 * TALL + 80}`} role="img" aria-label={`Le monstre ${monster.name}`}>
        {monster.parts.map((part, i) => <g key={i} transform={`translate(0 ${i * TALL})`}><g className={`is-part-${i}`}><Strokes strokes={part.strokes} /></g></g>)}
      </svg>
      <div className="pg-side">
        <p>Monstre {told} sur {stories}</p>
        <h1>Voici {monster.name} !</h1>
        <ul className="pg-tries">{monster.parts.map((part, i) => <li key={i}><b>{PART_NAMES[i]}</b> par {part.name}</li>)}</ul>
      </div>
    </div>
  );
}

function ChiefBoard({ stage, chief }: PartyView) {
  if (!chief) return null;
  const { detective, leader, found, wrong, tries, complete } = chief;
  if (stage === 'secret') {
    return (
      <div className="pg-stage">
        <h1>{detective} mène l’enquête</h1>
        <p className="pg-hint">Chacun regarde son rôle en secret</p>
        <p className="pg-fact">Un chef secret lancera des gestes. Tous les autres devront le copier, sauf {detective}, qui le cherche.</p>
      </div>
    );
  }
  if (stage === 'follow') {
    return (
      <div className="pg-stage">
        <GameArt id="chief" />
        <h1>Suivez le chef !</h1>
        <p className="pg-hint">{detective}, qui lance les gestes ?</p>
        <p className="pg-fact">{wrong.length ? `Ce n’est pas ${list(wrong)}. ` : ''}{tries - wrong.length > 1 ? `${tries - wrong.length} essais` : 'Un seul essai'} pour trouver.</p>
      </div>
    );
  }
  return (
    <div className="pg-stage">
      <GameArt id="chief" />
      <h1>{!complete ? 'Manche annulée' : found ? `${detective} a démasqué ${leader} !` : `C’était ${leader} !`}</h1>
      <p className="pg-hint">{!complete ? 'Quelqu’un est parti' : found ? 'Bien vu !' : 'Le secret était bien gardé'}</p>
    </div>
  );
}

const BOARDS: Partial<Record<PartyGameId, (party: PartyView) => React.JSX.Element | null>> = { steal: StealBoard, crazy: CrazyBoard, lynx: LynxBoard, spark: SparkBoard, monster: MonsterBoard, chief: ChiefBoard, tale: TaleBoard };
export const isPlayGame = (id: PartyGameId) => id in BOARDS;

export function PlayBoard({ party }: { party: PartyView }) {
  const Board = BOARDS[party.game]!;
  return <Board {...party} />;
}
