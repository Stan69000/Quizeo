/** Below, it would be hard to read: the stage scrolls instead. */
const SMALLEST = 0.55;
const SMALLEST_ZOOM = 0.8;
/** Nobody scrolls a demo: better small than cut. */
const SMALLEST_DEMO_ZOOM = 0.4;
/** On a phone, one scrolls. */
const NARROW = 760;
const STAGE = '.pg-stage, .pg-demo-card';

/** Height taken by what is in the stage, whatever the entrance animations are doing: neither scrollHeight nor getBoundingClientRect ignore them. */
function tooTall(stage: HTMLElement): boolean {
  const { flexDirection, rowGap, paddingTop, paddingBottom } = getComputedStyle(stage);
  const heights = [...stage.children].flatMap((e) => {
    const { position, display, height, marginTop, marginBottom } = getComputedStyle(e);
    if (display === 'none' || position === 'absolute' || position === 'fixed') return [];
    // A drawing has no offsetHeight.
    return [(e instanceof HTMLElement ? e.offsetHeight : parseFloat(height)) + parseFloat(marginTop) + parseFloat(marginBottom)];
  });
  const total = flexDirection.startsWith('row') ? Math.max(0, ...heights) : heights.reduce((sum, h) => sum + h, 0) + (parseFloat(rowGap) || 0) * Math.max(0, heights.length - 1);
  return total > stage.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom);
}

function fit(stage: HTMLElement) {
  stage.style.removeProperty('--u');
  stage.style.removeProperty('zoom');
  const demo = stage.closest('.pg-demo') !== null;
  if (window.innerWidth < NARROW && !demo) return;
  const smallest = demo ? SMALLEST_DEMO_ZOOM : SMALLEST_ZOOM;
  for (let scale = 0.95; scale >= SMALLEST && tooTall(stage); scale -= 0.05) stage.style.setProperty('--u', `calc(min(1vw, 1.78vh) * ${scale.toFixed(2)})`);
  // In a low window, sizes are at their minimum in pixels and no longer follow the unit.
  for (let zoom = 0.96; zoom >= smallest && tooTall(stage); zoom -= 0.04) stage.style.setProperty('zoom', zoom.toFixed(2));
}

/** Ref of a party screen, or of a card of the demo: long texts or many players make its stage a little smaller, so that nothing is cut. */
export function fitStage(screen: HTMLElement | null) {
  if (!screen) return undefined;
  let stage: HTMLElement | null = null;
  const sizes = new ResizeObserver(() => { if (stage) fit(stage); });
  const look = () => {
    const now = screen.matches(STAGE) ? screen : screen.querySelector<HTMLElement>(STAGE);
    if (now !== stage) {
      sizes.disconnect();
      stage = now;
      if (stage) sizes.observe(stage);
    }
    if (stage) fit(stage);
  };
  // The countdown changes every second, outside of the stage.
  const changes = new MutationObserver((list) => { if (!stage?.isConnected || list.some((m) => stage?.contains(m.target))) look(); });
  changes.observe(screen, { childList: true, characterData: true, subtree: true });
  look();
  void document.fonts.ready.then(look);
  return () => { changes.disconnect(); sizes.disconnect(); };
}
