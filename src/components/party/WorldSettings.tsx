/** What the host can change before Le grand écran vivant, folded so that starting stays quick. */

import { ReactNode } from 'react';
import { WorldPlace, WorldSettings } from '../../types';

/** Same choices as in game-server/lib/party/world.js. */
const PLACES: [WorldPlace, string][] = [
  ['sea', 'La mer'], ['forest', 'La forêt'], ['space', 'L’espace'], ['sky', 'Le ciel'], ['city', 'La ville la nuit'],
  ['ice', 'La banquise'], ['castle', 'Le château hanté'], ['dance', 'La piste de danse'],
];
const MINUTES: [number, string][] = [[2, '2 minutes'], [4, '4 minutes'], [6, '6 minutes'], [0, 'Sans limite']];
const EACH: [number, string][] = [[1, '1'], [3, '3'], [5, '5'], [10, '10']];
const PACE: [WorldSettings['pace'], string][] = [['calm', 'Calmes'], ['normal', 'Normales'], ['wild', 'Folles']];
const PARADE: [boolean, string][] = [[true, 'Oui'], [false, 'Non']];

export const DEFAULT_WORLD: WorldSettings = { places: [], minutes: 4, each: 5, pace: 'normal', parade: true };

function Choices<T>({ label, choices, isOn, onPick, children }: { label: string; choices: [T, string][]; isOn: (value: T) => boolean; onPick: (value: T) => void; children?: ReactNode }) {
  return (
    <div className="pg-choices" role="group" aria-label={label}>
      <span>{label}</span>
      {children}
      {choices.map(([value, text]) => <button key={text} className="qz-cat" aria-pressed={isOn(value)} onClick={() => onPick(value)}>{text}</button>)}
    </div>
  );
}

export function WorldOptions({ settings, onChange }: { settings: WorldSettings; onChange: (settings: WorldSettings) => void }) {
  const { places } = settings;
  const one = <K extends keyof WorldSettings>(key: K) => ({ isOn: (value: WorldSettings[K]) => settings[key] === value, onPick: (value: WorldSettings[K]) => onChange({ ...settings, [key]: value }) });
  const toggle = (place: WorldPlace) => onChange({ ...settings, places: places.includes(place) ? places.filter((p) => p !== place) : [...places, place] });
  return (
    <details className="pg-more">
      <summary>Plus de réglages</summary>
      <Choices label="Quels décors" choices={PLACES} isOn={(p) => places.includes(p)} onPick={toggle}>
        <button className="qz-cat" aria-pressed={!places.length} onClick={() => onChange({ ...settings, places: [] })}>Surprise</button>
      </Choices>
      <Choices label="Temps de dessin" choices={MINUTES} {...one('minutes')} />
      <Choices label="Dessins par joueur" choices={EACH} {...one('each')} />
      <Choices label="Créatures" choices={PACE} {...one('pace')} />
      <Choices label="Défilé des dessins à la fin" choices={PARADE} {...one('parade')} />
    </details>
  );
}
