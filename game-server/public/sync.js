/** Synchro on the phone: a ring closes on each beat, and the whole team must touch at that moment. */

const RING_MS = 900;

function syncParts(msg) {
  newStep(msg);
  const { stage, notes, beat, team, mates } = msg;
  const times = notes.map((n) => n.at);
  const now = () => msg.duration_ms - bandLeft(msg);
  const clap = (volume) => { if (band.ctx) quizeoBand.play(band.ctx, band.out, 'clap', [0], { volume }); };
  const who = el('p', 'party-hint');
  if (team !== null) who.append(teamDot(team), 'Équipe des ' + TEAMS[team].name + (mates.length ? ', avec ' + listNames(mates) : ''));
  else setText(who, mates.length ? 'Avec ' + listNames(mates) : 'En rythme avec le grand écran');

  const hit = () => {
    if (stage !== 'play') { clap(0.8); say('Clap !', '#ffd23f'); return; }
    const t = now();
    const best = nearest(times, t, msg.window);
    clap(best < 0 ? 0.3 : 0.8);
    if (best < 0) { say(t < times[0] ? 'Attends le départ' : 'Pas maintenant', '#ff8fb8'); return; }
    const off = Math.round(t - times[best]);
    band.played.add(best);
    wsSend('party_hit', { note: best, off });
    judge(off, msg.perfect);
  };

  const paint = (ctx, w, h, write) => {
    const [x, y, radius] = [w / 2, h * 0.56, Math.min(w * 0.24, h * 0.2)];
    if (stage !== 'play') {
      ctx.fillStyle = '#d6ee5a';
      ctx.beginPath(); ctx.arc(x, y, radius, 0, 7); ctx.fill();
      write('Essaie ici', h * 0.18, 30);
      paintWord(write, h * 0.3);
      return;
    }
    const t = now();
    const next = notes.findIndex((n) => n.at > t - 120);
    const dark = next >= 0 && !notes[next].seen;
    const last = notes.findLast((n) => n.seen && n.at <= t);
    const glow = last ? Math.max(0, 1 - (t - last.at) / 250) : 0;
    ctx.fillStyle = dark && !glow ? '#5b2a61' : '#d6ee5a';
    ctx.globalAlpha = dark ? 1 : 0.55 + 0.45 * glow;
    ctx.beginPath(); ctx.arc(x, y, radius * (1 + 0.16 * glow), 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#fff';
    for (const n of notes) {
      const ahead = n.at - t;
      if (!n.seen || ahead < 0 || ahead > RING_MS) continue;
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(x, y, radius * (1 + (1.1 * ahead) / RING_MS), 0, 7); ctx.stroke();
    }
    const count = Math.ceil((times[0] - t) / beat);
    if (count > 4) write('Prépare-toi', h * 0.14, 34);
    else if (count > 0) write(String(count), y, 90, '#2b0a2f');
    else if (next < 0) write('Terminé !', h * 0.14, 34);
    else if (dark) write('Continue au même rythme !', h * 0.14, 26);
    paintWord(write, h * 0.24);
  };
  return [el('h1', 'party-question', 'Niveau ' + msg.round + ' : ' + msg.question), el('p', 'party-hint', msg.tip), who, touchArea(msg, 'Taper en rythme', hit, paint)];
}
