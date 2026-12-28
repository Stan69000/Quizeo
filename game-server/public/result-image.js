/**
 * Draws the results as a picture and shares it. Used by the phone pages and by the
 * host screens. Nothing leaves the device: the picture is drawn in the browser.
 *
 * result: { headline, detail, players: [{ name, score }] ranked, me: name of the player who shares, text }
 */
(() => {
  const W = 1080;
  const H = 1350;
  const INK = '#2b0a2f';
  const YELLOW = '#ffd23f';
  const PARTY = [YELLOW, '#1fd1c1', '#ffffff', '#ff8fb8', '#ff9f1c'];
  const DISPLAY = 'Fredoka, sans-serif';
  const BODY = 'Nunito, sans-serif';
  const points = (n) => `${n.toLocaleString('fr')} pts`;

  function fit(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let cut = [...text];
    while (cut.length > 1 && ctx.measureText(`${cut.join('')}…`).width > maxWidth) cut = cut.slice(0, -1);
    return `${cut.join('')}…`;
  }

  function write(ctx, text, x, y, { size, font = DISPLAY, weight = 700, color = '#fff', align = 'center', maxWidth = W - 120, minSize = size }) {
    let s = size;
    ctx.font = `${weight} ${s}px ${font}`;
    while (s > minSize && ctx.measureText(text).width > maxWidth) { s -= 2; ctx.font = `${weight} ${s}px ${font}`; }
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.fillText(fit(ctx, text, maxWidth), x, y);
  }

  function box(ctx, x, y, w, h, radii, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radii);
    ctx.fill();
  }

  function background(ctx) {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#7a0d4d');
    sky.addColorStop(0.65, '#bd1d50');
    sky.addColorStop(1, '#f2662f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    for (let i = 0; i < 20; i++) {
      ctx.beginPath();
      ctx.moveTo(W / 2, 420);
      ctx.arc(W / 2, 420, 1600, (i * Math.PI) / 10, (i * Math.PI) / 10 + Math.PI / 20);
      ctx.fill();
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6;
    for (let s = 0; s < 3; s++) {
      ctx.beginPath();
      ctx.moveTo(s * 360, 0);
      ctx.quadraticCurveTo(s * 360 + 180, 120, (s + 1) * 360, 0);
      ctx.stroke();
      for (let b = 0; b < 4; b++) {
        const t = (b + 0.5) / 4;
        ctx.fillStyle = PARTY[(s * 4 + b) % PARTY.length];
        ctx.beginPath();
        ctx.ellipse(s * 360 + t * 360, 240 * t * (1 - t) + 22, 15, 21, 0, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
    for (let i = 0; i < 40; i++) {
      ctx.save();
      // On both sides, never behind the text.
      ctx.translate(i % 2 ? 30 + ((i * 0.618) % 1) * 130 : W - 30 - ((i * 0.618) % 1) * 130, 120 + ((i * 0.271) % 1) * (H - 260));
      ctx.rotate(i * 1.3);
      ctx.fillStyle = PARTY[i % PARTY.length];
      ctx.globalAlpha = 0.7;
      ctx.fillRect(-7, -11, 14, 22);
      ctx.restore();
    }
  }

  function podium(ctx, players, me, floor) {
    const scale = (floor - 600) / 290;
    const slots = [[1, 200, '#1fd1c1'], [0, 290, YELLOW], [2, 140, '#ff9f1c']];
    slots.forEach(([rank, height, color], i) => {
      const p = players[rank];
      if (!p) return;
      const x = 90 + i * 305;
      const top = floor - height * scale;
      box(ctx, x, top, 290, height * scale, [28, 28, 0, 0], color);
      write(ctx, String(rank + 1), x + 145, top + 100, { size: 92, color: INK });
      write(ctx, p.name, x + 145, top - 66, { size: 44, minSize: 28, weight: 600, maxWidth: 285, color: p.name === me ? YELLOW : '#fff' });
      write(ctx, points(p.score), x + 145, top - 22, { size: 32, font: BODY, weight: 800, maxWidth: 285 });
    });
  }

  async function draw({ headline, detail = '', players = [], me }) {
    await Promise.all([document.fonts.load(`700 40px ${DISPLAY}`), document.fonts.load(`800 40px ${BODY}`)]);
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    background(ctx);

    for (const [d, color] of [[10, INK], [5, INK], [0, '#fff']]) write(ctx, 'Quizeo', W / 2 + d * 0.7, 230 + d, { size: 130, color });
    write(ctx, headline, W / 2, players.length ? 350 : 640, { size: players.length ? 68 : 110, minSize: 40, color: YELLOW });
    write(ctx, detail, W / 2, players.length ? 415 : 740, { size: 38, minSize: 26, font: BODY });

    if (players.length) {
      const rows = players.slice(3, 7).map((p, i) => [p, i + 4]);
      const floor = 890 + (4 - rows.length) * 75;
      podium(ctx, players, me, floor);
      box(ctx, 60, floor, W - 120, 14, 7, INK);
      const mine = players.findIndex((p) => p.name === me);
      if (mine > 6) rows.splice(3, 1, [players[mine], mine + 1]);
      rows.forEach(([p, rank], i) => {
        const y = floor + 34 + i * 84;
        const own = p.name === me;
        box(ctx, 90, y, W - 180, 72, 24, own ? YELLOW : 'rgba(43, 10, 47, 0.62)');
        const color = own ? INK : '#fff';
        write(ctx, `${rank}.  ${p.name}`, 122, y + 48, { size: 36, weight: 600, align: 'left', maxWidth: 560, color });
        write(ctx, points(p.score), W - 122, y + 48, { size: 34, font: BODY, weight: 800, align: 'right', maxWidth: 260, color });
      });
    }
    const today = new Date().toLocaleDateString('fr', { day: 'numeric', month: 'long', year: 'numeric' });
    write(ctx, `Blind test · ${today}`, W / 2, H - 40, { size: 32, font: BODY, weight: 700 });
    return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('empty picture'))), 'image/png'));
  }

  /** Share sheet on a phone, download elsewhere. Resolves to the message for the button, empty when there is nothing to say. */
  async function share(result) {
    const file = new File([await draw(result)], 'quizeo.png', { type: 'image/png' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text: result.text });
        return '';
      } catch (e) {
        if (e.name === 'AbortError') return ''; // closed by the user
      }
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    return 'Image enregistrée';
  }

  globalThis.quizeoResult = { draw, share };
})();
