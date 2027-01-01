// The demo, playing by itself on the public page. Not for whoever comes with a code, already plays,
// asks for less movement or counts every megabyte: they keep the link to it.

{
  const join = document.getElementById('screen-join');
  const box = document.getElementById('home-demo');
  /** The demo is drawn for a screen of this width at least, then reduced like a picture. */
  const DRAWN_WIDTH = 760;
  const unwanted = new URLSearchParams(location.search).has('pin')
    || matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData;

  const start = () => {
    // Its place is kept from the start, so that the form never moves under a finger.
    box.hidden = false;
    join.classList.add('with-demo');
    const frame = document.createElement('iframe');
    frame.title = 'Démo de Quizeo : des joueurs et des robots';
    // The form first: it must be ready to type in before anything else loads.
    addEventListener('load', () => setTimeout(() => {
      if (!join.classList.contains('active')) return;
      frame.src = '/demo';
      box.append(frame);
    }, 300));

    const fit = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = box;
      if (!w || !h) return;
      const scale = Math.min(1, w / DRAWN_WIDTH);
      frame.style.width = `${w / scale}px`;
      frame.style.height = `${h / scale}px`;
      frame.style.transform = `scale(${scale})`;
    });
    fit.observe(box);

    // In a game, the phone and the server have better to do.
    const gone = new MutationObserver(() => {
      if (join.classList.contains('active')) return;
      gone.disconnect();
      fit.disconnect();
      frame.remove();
      box.hidden = true;
      join.classList.remove('with-demo');
    });
    gone.observe(join, { attributeFilter: ['class'] });
  };

  if (!unwanted && join.classList.contains('active')) start();
}
