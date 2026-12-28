const KIND_LABEL = { title: 'Titre', artist: 'Artiste', both: 'Titre et artiste', film: 'Film ou série', decade: 'Décennie' };
const byId = (id) => document.getElementById(id);
const percent = (e) => (e.rounds ? Math.round((e.correct / e.rounds) * 100) : 0);

// Link from another phone: the key is after the "#", which is never sent to the server.
const moved = /^#([a-f0-9]{32})$/.exec(location.hash)?.[1];
if (moved) {
  history.replaceState(null, '', '/profil');
  const current = profileKey.get();
  if (!current || current === moved || confirm('Remplacer la progression de cet appareil par celle du lien ?')) profileKey.set(moved);
}

async function request(action) {
  const res = await fetch('/api/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: profileKey.get(), action }),
  });
  if (!res.ok) throw new Error((await res.json()).error);
  return (await res.json()).profile;
}

function fillList(id, entries) {
  byId(id).replaceChildren(...entries.map(([label, value]) => {
    const row = document.createElement('li');
    const name = document.createElement('span');
    const score = document.createElement('strong');
    name.textContent = label;
    score.textContent = value;
    row.append(name, score);
    return row;
  }));
}

function empty(message) {
  byId('headline').textContent = 'Ma progression';
  byId('detail').textContent = message;
  byId('content').hidden = true;
}

function show(p) {
  byId('headline').textContent = p.name;
  byId('detail').textContent = `${p.games} partie${p.games > 1 ? 's' : ''} en ligne`;
  byId('numbers').replaceChildren(...[
    [`${percent(p)} %`, 'de bonnes réponses'],
    [p.wins, p.wins > 1 ? 'victoires' : 'victoire'],
    [p.bestStreak, 'meilleure série'],
    [p.correct ? `${(p.correctMs / p.correct / 1000).toLocaleString('fr', { maximumFractionDigits: 1 })} s` : '–', 'pour bien répondre'],
  ].map(([value, label]) => {
    const box = document.createElement('div');
    const strong = document.createElement('strong');
    strong.textContent = value;
    box.append(strong, label);
    return box;
  }));
  const games = p.history.slice(-20);
  byId('chart').setAttribute('aria-label', `Réussite des dernières parties : ${games.map((g) => `${percent(g)} %`).join(', ')}`);
  byId('chart').replaceChildren(...games.map((g) => {
    const bar = document.createElement('i');
    bar.style.height = `${percent(g)}%`;
    return bar;
  }));
  fillList('themes', [...p.themes].sort((a, b) => b.games - a.games || b.rounds - a.rounds).slice(0, 5)
    .map((t) => [`${t.name} (${t.games} partie${t.games > 1 ? 's' : ''})`, `${percent(t)} %`]));
  fillList('kinds', p.kinds.map((k) => [KIND_LABEL[k.name] ?? k.name, `${percent(k)} %`]));
  byId('content').hidden = false;
}

byId('move').addEventListener('click', () => shareText(`${location.origin}/profil#${profileKey.get()}`, byId('move')));
byId('delete').addEventListener('click', () => {
  if (!confirm('Effacer définitivement ta progression ?')) return;
  request('delete').then(() => { profileKey.set(null); empty('Ta progression est effacée.'); }).catch((e) => { byId('detail').textContent = e.message; });
});

if (!profileKey.get()) empty('Coche « Garder ma progression » en rejoignant une partie.');
else request().then((p) => (p ? show(p) : empty('Termine une première partie en ligne pour la voir ici.'))).catch((e) => empty(e.message));
