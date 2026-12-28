/** Ready-made searches. Queries match the suggestions of the quiz screen. */

export const THEMES: { label: string; query: string }[] = [
  { label: 'Top France', query: 'top france hits' },
  { label: 'Années 80', query: 'hits années 80' },
  { label: 'Chanson française', query: 'chanson française classique' },
  { label: 'Disney', query: 'disney chansons' },
  { label: 'Musiques de films', query: 'bandes originales films' },
  { label: 'Dessins animés', query: 'génériques dessins animés' },
];

const QUICK_MUSIC = [
  'hits années 80', 'top france hits', 'disney chansons',
  'pop international hits', 'hits années 90', 'chanson française classique',
  'bandes originales films', 'hits 2000 2010', 'hip hop rnb french',
];

export const randomMusic = () => QUICK_MUSIC[Math.floor(Math.random() * QUICK_MUSIC.length)];
