/** Big screen of the games played aloud: L'imposteur, Le curseur, Sans le dire, Dis, mot, mime, Le petit bac, La nuit des loups, Deux vrais, un faux, La patate chaude. */

import { CSSProperties, ReactNode, useEffect } from 'react';
import { TEAMS } from '../../lib/teams';
import { playBoomSound, playTickSound } from '../../lib/sound';
import { PartyView, WolfRole } from '../../types';
import { GameArt } from './games';

const delay = (i: number, step = 0.3) => ({ animationDelay: `${i * step}s` }) as CSSProperties;
const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : names[0] ?? '');
const some = (names: string[]) => (names.length > 5 ? `${names.length} joueurs` : names.join(', '));
const points = (n: number) => `+${n.toLocaleString('fr')}`;

function Stage({ title, hint, long, children }: { title: ReactNode; hint?: ReactNode; long?: boolean; children?: ReactNode }) {
  return (
    <div className="pg-stage">
      <h1 className={long ? 'is-long' : ''}>{title}</h1>
      {hint && <p className="pg-hint">{hint}</p>}
      {children}
    </div>
  );
}

const Chips = ({ names, current }: { names: string[]; current?: string | null }) => (
  <ul className="pg-chips">{names.map((n) => <li key={n} className={n === current ? 'is-on' : ''}>{n}</li>)}</ul>
);

function SpyBoard({ stage, spy }: PartyView) {
  if (!spy) return null;
  const { speaker, lap, laps, many, caught, order, word, other, spies = [], stolen, guess, votes } = spy;
  if (stage === 'secret') return <Stage title="Regarde ton mot en secret" hint={many ? 'Deux joueurs ont un autre mot, sans le savoir' : 'Un joueur a un autre mot, sans le savoir'}><Chips names={order} /></Stage>;
  if (stage === 'clue') return <Stage title={`${speaker}, un indice !`} hint={`À voix haute, sans dire ton mot${laps > 1 ? ` · tour ${lap} sur ${laps}` : ''}`}><Chips names={order} current={speaker} /></Stage>;
  if (stage === 'debate') return <Stage title="Qui a un autre mot ?" hint="Discutez : et si c’était toi ?"><Chips names={order} /></Stage>;
  if (stage === 'vote') return <Stage title={many ? 'Montre un des imposteurs' : 'Qui est l’imposteur ?'} hint="Votez en secret" />;
  if (stage === 'guess') return <Stage title={`C’était ${caught} !`} hint="Dernière chance : trouver le mot des autres" />;
  return (
    <Stage title={stolen ? `${caught} vole la victoire !` : caught ? 'Imposteur démasqué !' : spies.length > 1 ? 'Les imposteurs vous ont bien eus !' : 'L’imposteur vous a bien eus !'}>
      <ul className="pg-pair">
        <li><small>Votre mot</small><strong>{word}</strong></li>
        <li className="is-odd" style={delay(1)}><small>Le mot de {list(spies)}</small><strong>{other}</strong></li>
      </ul>
      {guess && <p className="pg-fact">{caught} a proposé « {guess} »{stolen ? ' : bien vu !' : ' : raté.'}</p>}
      {votes.length > 0 && <ul className="pg-lines">{votes.map((v) => <li key={v.name} className={spies.includes(v.name) ? 'is-good' : ''}><strong>{v.name}</strong><span>{some(v.voters)}</span><b>{v.voters.length} voix</b></li>)}</ul>}
    </Stage>
  );
}

/** Half widths of the zones that score, out of 100. Same as ZONES in game-server/lib/party/dial.js. */
const ZONES = [18, 10, 4];

function DialBoard({ stage, dial }: PartyView) {
  if (!dial) return null;
  const { left, right, giver, clue, target, guesses } = dial;
  const scale = (
    <div className="pg-scale">
      <strong>{left}</strong>
      <div>
        {target !== null && ZONES.map((half) => {
          const [from, to] = [Math.max(0, target - half), Math.min(100, target + half)];
          return <i key={half} className={`zone-${half}`} style={{ left: `${from}%`, width: `${to - from}%` }} />;
        })}
        {guesses.map((g, i) => <em key={g.name} style={{ left: `${g.value}%` }}><b style={{ top: `${8 + (i % 3) * 30}%` }}>{[...g.name][0].toUpperCase()}</b></em>)}
      </div>
      <strong>{right}</strong>
    </div>
  );
  if (stage === 'clue') return <Stage title={`${giver} cherche un indice`} hint="La cible est quelque part ici, en secret">{scale}</Stage>;
  if (stage === 'guess') return <Stage title={clue ? `« ${clue} »` : `${giver} n’a pas d’indice`} hint={clue ? `L’indice de ${giver} : placez votre curseur` : 'Placez votre curseur au hasard !'}>{scale}</Stage>;
  const best = guesses[0]?.gain ?? 0;
  return (
    <Stage title={`« ${clue || 'Sans indice'} »`} hint={!guesses.length ? 'Personne n’a joué' : best === 1000 ? 'En plein dans le mille !' : best ? 'Pas loin !' : 'Complètement à côté…'}>
      {scale}
      <ul className="pg-lines is-tight">{guesses.map((g, i) => <li key={g.name} className={g.gain === 1000 ? 'is-good' : ''} style={delay(i, 0.12)}><strong>{g.name}</strong><b>{g.gain ? points(g.gain) : '0'}</b></li>)}</ul>
    </Stage>
  );
}

const TeamName = ({ team }: { team: number }) => <>Équipe des {TEAMS[team].name}</>;

function Squads({ party, gains }: { party: PartyView; gains?: boolean }) {
  const { squads = [], cards, stage } = party;
  if (squads.length < 2) return null;
  return (
    <ul className="pg-squads">
      {squads.map(({ team, names, gain }) => team !== null && (
        <li key={team} className={!gains && stage !== 'write' && team !== cards?.speakerTeam ? 'is-off' : ''} style={{ borderColor: TEAMS[team].color }}>
          <b>{TEAMS[team].name}</b>
          {gains && <strong>{points(gain ?? 0)}</strong>}
          <small>{names.join(', ')}</small>
        </li>
      ))}
    </ul>
  );
}

const HOW = { found: 'trouvé', skipped: 'passé', buzzed: 'buzzé' };
const Log = ({ cards }: { cards: NonNullable<PartyView['cards']> }) => (
  <ul className="pg-chips pg-log">{cards.log.slice(-14).map((l, i) => <li key={`${i}-${l.text}`} className={`is-${l.how}`}>{l.text}{l.how !== 'found' && <small>{l.by ? `${HOW[l.how]} par ${l.by}` : HOW[l.how]}</small>}</li>)}</ul>
);

function TabooBoard({ party }: { party: PartyView }) {
  const { stage, cards, squads = [] } = party;
  if (!cards) return null;
  const teams = squads.length > 1;
  if (stage === 'pass') return <Stage title={`${cards.speaker} fait deviner`} hint={teams ? <><TeamName team={cards.speakerTeam} />, tenez-vous prêts</> : 'Une minute, le plus de mots possible'}><Squads party={party} /></Stage>;
  if (stage === 'talk') return <Stage title={`${cards.speaker} parle, criez vos réponses !`} hint={teams ? 'Les autres surveillent les mots interdits' : 'Attention aux mots interdits'}><p className="pg-answer">{cards.found}</p><Log cards={cards} /></Stage>;
  return <Stage title={cards.found ? `${cards.found} mot${cards.found > 1 ? 's' : ''} pour ${cards.speaker}` : 'Aucun mot cette fois'}><Log cards={cards} /><Squads party={party} gains /></Stage>;
}

function MimeBoard({ party }: { party: PartyView }) {
  const { stage, cards, question, tip, squads = [] } = party;
  if (!cards) return null;
  const { speaker, speakerTeam, left = 0, upcoming } = cards;
  if (stage === 'write') return <Stage title="Écrivez chacun deux cartes" hint="Un personnage, un métier, un animal… connu de tous"><Squads party={party} /></Stage>;
  if (stage === 'pass') return <Stage title={question} hint={tip}><p className="pg-fact"><strong>{speaker}</strong> fait deviner {squads.length > 1 ? <>à l’équipe des {TEAMS[speakerTeam].name}</> : 'les cartes'}</p><Squads party={party} /></Stage>;
  if (stage === 'talk') return <Stage title={question} hint={`${speaker} fait deviner · ${left} carte${left > 1 ? 's' : ''} à trouver`}><p className="pg-answer">{cards.found}</p><Log cards={cards} /></Stage>;
  return (
    <Stage title={left ? `Temps écoulé : il restait ${left} carte${left > 1 ? 's' : ''}` : 'Toutes les cartes sont trouvées !'} hint={upcoming ? `Ensuite, les mêmes cartes : ${upcoming.text.toLocaleLowerCase('fr')} !` : 'C’était la dernière manche'}>
      <Squads party={party} gains />
    </Stage>
  );
}

function ListBoard({ stage, list: view }: PartyView) {
  if (!view) return null;
  const { letter, categories, first, category, answers, rows } = view;
  if (stage === 'fill') {
    return (
      <Stage title={<span className="pg-letter">{letter}</span>} hint={first ? `${first} a fini : dépêchez-vous !` : `Tout commence par ${letter}`}>
        <ul className="pg-chips">{categories.map((c) => <li key={c}>{c}</li>)}</ul>
      </Stage>
    );
  }
  if (stage === 'check') {
    return (
      <Stage title={`${category} en ${letter}`} hint="Une réponse douteuse ? Refusez-la sur vos téléphones">
        <ul className="pg-options">
          {answers.map((a) => (
            <li key={a.name} className={a.gain ? '' : 'is-refused'}>
              <strong>{a.text}</strong>
              <small>{a.name} · {a.wrong ? `ne commence pas par ${letter}` : !a.gain ? 'refusé par le groupe' : `${points(a.gain)}${a.gain === 100 ? ' (à plusieurs)' : ''}`}{!a.wrong && a.gain > 0 && a.refusals > 0 && ` · ${a.refusals} contre`}</small>
            </li>
          ))}
        </ul>
      </Stage>
    );
  }
  return <Stage title={`La lettre ${letter}, c’est fini`} hint={rows[0]?.gain ? `${list(rows.filter((r) => r.gain === rows[0].gain).slice(0, 3).map((r) => r.name))} au sommet` : 'Personne n’a marqué'}><ul className="pg-lines">{rows.map((r, i) => <li key={r.name} style={delay(i, 0.12)}><strong>{r.name}</strong><b>{points(r.gain)}</b></li>)}</ul></Stage>;
}

/** Same names in game-server/public/talk.js. */
const ROLES: Record<WolfRole, { name: string; many: string; does: string }> = {
  wolf: { name: 'Loup', many: 'loups', does: 'se cache parmi vous' },
  seer: { name: 'Voyante', many: 'voyantes', does: 'découvre un rôle' },
  thief: { name: 'Voleur', many: 'voleurs', does: 'échange son rôle' },
  watcher: { name: 'Insomniaque', many: 'insomniaques', does: 'revoit son rôle au matin' },
  fool: { name: 'Fou', many: 'fous', does: 'veut être désigné' },
  villager: { name: 'Villageois', many: 'villageois', does: 'n’a que sa parole' },
};
const WON = { wolf: 'Les loups gagnent !', village: 'Le village gagne !', fool: 'Le fou gagne, seul contre tous !' };

function WolfBoard({ stage, wolf }: PartyView) {
  if (!wolf) return null;
  const { cast, winners, out = [], people = [] } = wolf;
  const roles = <ul className="pg-cast">{(Object.keys(ROLES) as WolfRole[]).filter((r) => cast[r]).map((r) => <li key={r}><strong>{cast[r]! > 1 ? `${cast[r]} ${ROLES[r].many}` : ROLES[r].name}</strong><small>{r === 'wolf' && cast[r]! > 1 ? 'se cachent parmi vous' : ROLES[r].does}</small></li>)}</ul>;
  if (stage === 'role') return <Stage title="Regarde ton rôle en secret" hint="Dans ce village, il y a :">{roles}</Stage>;
  if (stage === 'night') return <Stage title="La nuit tombe…" hint="Tout le monde touche un prénom sur son téléphone"><GameArt id="wolf" /></Stage>;
  if (stage === 'dawn') return <Stage title="Le jour se lève" hint="Regarde ce que tu as appris. À toi de le dire, ou de mentir" />;
  if (stage === 'debate') return <Stage title="Qui est le loup ?" hint="Parlez ! Attention, le voleur a pu échanger deux rôles">{roles}</Stage>;
  if (stage === 'vote') return <Stage title="Qui faut-il chasser ?" hint="Votez en secret. Une voix chacun : personne n’est chassé" />;
  return (
    <Stage title={winners && WON[winners]} hint={out.length ? `Le village a chassé ${list(out)}` : 'Le village n’a chassé personne'}>
      <ul className="pg-cast">
        {people.map((p, i) => (
          <li key={p.name} className={p.now === 'wolf' ? 'is-wolf' : ''} style={delay(i, 0.15)}>
            <strong>{p.name}</strong>
            <span>{ROLES[p.now].name}</span>
            <small>{p.now !== p.role ? `Au départ : ${ROLES[p.role].name.toLocaleLowerCase('fr')}` : ''}{p.now !== p.role && p.votes > 0 && ' · '}{p.votes > 0 && `${p.votes} voix`}</small>
          </li>
        ))}
      </ul>
    </Stage>
  );
}

function LieBoard({ stage, lie }: PartyView) {
  if (!lie) return null;
  if (stage === 'write') return <Stage title="Deux choses vraies, une fausse" hint="Écrivez-les sur vos téléphones">
    <p className="pg-fact">Une bonne idée : une vérité incroyable, et un mensonge tout simple.</p>
  </Stage>;
  const over = stage === 'reveal';
  const fooled = lie.items.filter((o) => !o.lie).flatMap((o) => o.voters ?? []);
  return (
    <Stage title={over ? (fooled.length ? `${lie.author} a piégé ${some(fooled)} !` : `Personne n’a cru ${lie.author}`) : `${lie.author} : où est le mensonge ?`} hint={over ? undefined : 'Deux sont vraies, une est fausse'}>
      <ul className="pg-options pg-options--tall">
        {lie.items.map((o) => (
          <li key={o.text} className={o.lie ? 'is-lie' : ''}>
            <strong>{o.text}</strong>
            {over && <small>{o.lie ? 'Le mensonge' : 'Vrai !'}{o.voters!.length > 0 && ` · ${o.lie ? 'trouvé par' : 'a piégé'} ${some(o.voters!)}`}</small>}
          </li>
        ))}
      </ul>
    </Stage>
  );
}

function BombBoard({ stage, question, bomb, paused }: PartyView) {
  const hot = stage === 'hot' && !paused;
  useEffect(() => {
    if (!hot) return;
    const timer = window.setInterval(playTickSound, 500);
    return () => window.clearInterval(timer);
  }, [hot]);
  useEffect(() => { if (stage === 'reveal') playBoomSound(); }, [stage]);
  if (!bomb) return null;
  return (
    <Stage title={question} hint={stage === 'card' ? `${bomb.holder} commence : prépare une idée` : stage === 'hot' ? 'Dis une idée, puis passe la patate !' : 'Tous les autres marquent'}>
      <div className={`pg-potato is-${stage}`}>
        <svg viewBox="0 0 220 180" aria-hidden="true">
          {stage === 'reveal' && <path className="pg-blast" d="M110 4l22 34 38-18-4 42 46 4-32 30 32 28-46 4 6 42-40-18-22 34-22-34-40 18 6-42-46-4 32-28-32-30 46-4-4-42 38 18z" />}
          <path d="M42 96c-6-40 34-62 74-54 44 8 72 32 64 66-8 32-44 44-82 38-34-4-52-20-56-50z" />
          <circle cx="86" cy="86" r="6" /><circle cx="130" cy="86" r="6" /><path className="pg-mouth" d={stage === 'reveal' ? 'M94 118q14-16 28 0' : 'M92 108q16 16 32 0'} />
        </svg>
        <strong key={bomb.turn}>{stage === 'reveal' ? `Boum ! ${bomb.holder}` : bomb.holder}</strong>
      </div>
    </Stage>
  );
}

const BOARDS: Partial<Record<PartyView['game'], (party: PartyView) => ReactNode>> = {
  spy: (p) => <SpyBoard {...p} />,
  dial: (p) => <DialBoard {...p} />,
  taboo: (p) => <TabooBoard party={p} />,
  mime: (p) => <MimeBoard party={p} />,
  list: (p) => <ListBoard {...p} />,
  wolf: (p) => <WolfBoard {...p} />,
  lie: (p) => <LieBoard {...p} />,
  bomb: (p) => <BombBoard {...p} />,
};
export const isTalkGame = (game: PartyView['game']) => game in BOARDS;
export const TalkBoard = ({ party }: { party: PartyView }) => <>{BOARDS[party.game]?.(party)}</>;
