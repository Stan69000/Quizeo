/**
 * Tunes of L'orchestre, all in the public domain, in C and four beats to the bar.
 * `melody`: notes as name, octave and beats ("E4:1.5", one beat by default), bars separated by "|".
 * `chords`: one letter for each half bar, "m" for minor.
 */

const SONGS = [
  {
    title: 'Au clair de la lune', bpm: 100,
    melody: 'C4 C4 C4 D4|E4:2 D4:2|C4 E4 D4 D4|C4:4|C4 C4 C4 D4|E4:2 D4:2|C4 E4 D4 D4|C4:4|D4 D4 D4 D4|A3:2 A3:2|D4 C4 B3 A3|G3:4|C4 C4 C4 D4|E4:2 D4:2|C4 E4 D4 D4|C4:4',
    chords: 'C C|C G|C G|C C|C C|C G|C G|C C|G G|Dm Dm|G Dm|G G|C C|C G|C G|C C',
  },
  {
    title: 'Frère Jacques', bpm: 104,
    melody: 'C4 D4 E4 C4|C4 D4 E4 C4|E4 F4 G4:2|E4 F4 G4:2|G4:.5 A4:.5 G4:.5 F4:.5 E4 C4|G4:.5 A4:.5 G4:.5 F4:.5 E4 C4|C4 G3 C4:2|C4 G3 C4:2',
    chords: 'C C|C C|C C|C C|C C|C C|C C|C C', twice: true,
  },
  {
    title: 'L’hymne à la joie', bpm: 108,
    melody: 'E4 E4 F4 G4|G4 F4 E4 D4|C4 C4 D4 E4|E4:1.5 D4:.5 D4:2|E4 E4 F4 G4|G4 F4 E4 D4|C4 C4 D4 E4|D4:1.5 C4:.5 C4:2|D4 D4 E4 C4|D4 E4:.5 F4:.5 E4 C4|D4 E4:.5 F4:.5 E4 D4|C4 D4 G3:2|E4 E4 F4 G4|G4 F4 E4 D4|C4 C4 D4 E4|D4:1.5 C4:.5 C4:2',
    chords: 'C C|G G|C C|C G|C C|G G|C C|G C|G C|G C|G C|Am G|C C|G G|C C|G C',
  },
  {
    title: 'Vive le vent', bpm: 116,
    melody: 'E4 E4 E4:2|E4 E4 E4:2|E4 G4 C4:1.5 D4:.5|E4:4|F4 F4 F4:1.5 F4:.5|F4 E4 E4 E4:.5 E4:.5|E4 D4 D4 E4|D4:2 G4:2|E4 E4 E4:2|E4 E4 E4:2|E4 G4 C4:1.5 D4:.5|E4:4|F4 F4 F4:1.5 F4:.5|F4 E4 E4 E4:.5 E4:.5|G4 G4 F4 D4|C4:4',
    chords: 'C C|C C|C C|C C|F F|C C|G G|G G|C C|C C|C C|C C|F F|C C|G G|C C',
  },
  {
    title: 'Ah ! vous dirai-je, maman', bpm: 104,
    melody: 'C4 C4 G4 G4|A4 A4 G4:2|F4 F4 E4 E4|D4 D4 C4:2|G4 G4 F4 F4|E4 E4 D4:2|G4 G4 F4 F4|E4 E4 D4:2|C4 C4 G4 G4|A4 A4 G4:2|F4 F4 E4 E4|D4 D4 C4:2',
    chords: 'C C|F C|F C|G C|C F|C G|C F|C G|C C|F C|F C|G C',
  },
  {
    title: 'Sur le pont d’Avignon', bpm: 112,
    melody: 'C4 C4 C4:2|D4 D4 D4:2|E4 F4 G4 C4|B3 C4 D4 G3|C4 C4 C4:2|D4 D4 D4:2|E4 F4 G4 C4|D4 B3 C4:2',
    chords: 'C C|G G|C C|G G|C C|G G|C C|G C', twice: true,
  },
];

const BAR = 4;
const LETTERS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = (name) => 12 * (Number(name[1]) + 1) + LETTERS[name[0]];

/** Notes of each instrument, `{ at, keys, beats }` in beats from the start of the song. */
function arrange({ melody, chords, twice }) {
  const bars = melody.split('|');
  const tune = [];
  bars.forEach((bar, b) => {
    let at = b * BAR;
    for (const note of bar.split(' ')) {
      const [name, beats = '1'] = note.split(':');
      tune.push({ at, keys: [midi(name) + 12], beats: Number(beats) });
      at += Number(beats);
    }
    if (at !== (b + 1) * BAR) throw new Error(`bar ${b + 1} has ${at - b * BAR} beats`);
  });
  const halves = chords.split('|').flatMap((bar) => bar.split(' ')).map((name) => {
    const root = LETTERS[name[0]];
    return { root, third: root + (name.endsWith('m') ? 3 : 4), fifth: root + 7 };
  });
  if (halves.length !== bars.length * 2) throw new Error('one chord for each half bar');
  const beats = Array.from({ length: bars.length * BAR }, (_, at) => at);
  const parts = {
    melody: tune,
    drum: beats.filter((at) => at % 2 === 0).map((at) => ({ at, keys: [0], beats: 1 })),
    bass: halves.map(({ root, fifth }, i) => ({ at: i * 2, keys: [36 + (i % 2 && halves[i - 1].root === root ? fifth : root)], beats: 2 })),
    guitar: halves.map(({ root, third, fifth }, i) => ({ at: i * 2 + 1, keys: [48 + root, 48 + third, 48 + fifth], beats: 1 })),
    bells: halves.map(({ third, fifth }, i) => ({ at: i * 2, keys: [72 + (i % 2 ? fifth : third)], beats: 2 })),
    clap: beats.filter((at) => at % 2 === 1).map((at) => ({ at, keys: [0], beats: 1 })),
  };
  const length = bars.length * BAR;
  if (twice) for (const id of Object.keys(parts)) parts[id] = [...parts[id], ...parts[id].map((n) => ({ ...n, at: n.at + length }))];
  return { parts, length: twice ? length * 2 : length };
}

module.exports = SONGS.map((song) => ({ text: song.title, bpm: song.bpm, ...arrange(song) }));
