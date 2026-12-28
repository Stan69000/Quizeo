/**
 * Score opened from the QR code of the host screen. Everything is after the "#",
 * which browsers never send to the server.
 */
const params = new URLSearchParams(location.hash.slice(1));
const number = (key) => Math.max(0, Math.min(1e7, Number(params.get(key)) || 0));
const fr = (n) => n.toLocaleString('fr');
const byId = (id) => document.getElementById(id);

const players = params.getAll('j').slice(0, 20).map((entry) => {
  const cut = entry.lastIndexOf('~');
  return { name: entry.slice(0, cut).slice(0, 40), score: Number(entry.slice(cut + 1)) || 0 };
});
const time = (params.get('t') || '').slice(0, 12);
const total = number('n');
let text;

if (players.length) {
  byId('headline').textContent = `🏆 ${players[0].name}`;
  byId('detail').textContent = 'remporte la partie';
  players.forEach((p, i) => {
    const row = document.createElement('li');
    const name = document.createElement('span');
    const score = document.createElement('strong');
    name.textContent = `${['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`} ${p.name}`;
    score.textContent = `${fr(p.score)} pts`;
    row.append(name, score);
    byId('players').append(row);
  });
  text = `🎵 Blind test Quizeo\n${players.map((p, i) => `${i + 1}. ${p.name} : ${fr(p.score)} pts`).join('\n')}`;
} else if (total) {
  const main = time ? `⏱ ${time}` : `${fr(number('s'))} pts`;
  byId('headline').textContent = main;
  byId('detail').textContent = `${time ? '' : `sur ${fr(number('m'))} · `}${number('c')} / ${total} bonnes réponses`;
  text = `🎵 Mon score au blind test Quizeo : ${main}, ${number('c')} / ${total} bonnes réponses`;
} else {
  byId('headline').textContent = 'Aucun score';
  byId('detail').textContent = 'Ce lien est incomplet.';
}

const button = byId('share');
button.hidden = !text;
button.addEventListener('click', () => shareText(`${text}\n${location.href}`, button));

const imageButton = byId('share-image');
imageButton.hidden = !text;
imageButton.addEventListener('click', () => shareResult({
  headline: players.length ? `Victoire pour ${players[0].name} !` : byId('headline').textContent,
  detail: players.length ? '' : byId('detail').textContent, players, text,
}, imageButton));
