/** Défis sportifs, on the phone or the tablet. Loaded after talk.js, whose helpers it uses, and before party.js. */

const GRAVITY = 9.81;
/** Time to stop once the light is red, or to settle at the start of a pose. */
const GRACE_MS = 1000;
/** Changes of force, in m/s², that a still hand never makes. */
const SHAKE = 3;
const SENSOR_WAIT_MS = 1500;
const REPS_SEND_MS = 300;

/**
 * Counts movements from the force felt, in m/s². One counts when the force rises over gravity by `peak`,
 * once it has come back down, and never within `gap` milliseconds of the one before.
 */
function createCounter({ peak, gap }) {
  let up = false;
  let last = -Infinity;
  return (force, at) => {
    const more = force - GRAVITY;
    if (more < peak * 0.3) up = false;
    if (up || more < peak || at - last < gap) return false;
    up = true;
    last = at;
    return true;
  };
}

const sensor = { on: false, asked: false, note: '', heard: 0, feel: null, lock: null, timer: null };

function onMotion({ accelerationIncludingGravity: a }) {
  if (!a || a.x === null) return;
  sensor.heard += 1;
  if (sensor.on) sensor.feel?.(Math.hypot(a.x, a.y, a.z), performance.now());
}

async function stayAwake() {
  // Nobody touches the screen during a challenge: it must not go to sleep.
  try { sensor.lock = await navigator.wakeLock?.request('screen'); } catch { /* the phone keeps its own habits */ }
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (sensor.asked && !document.hidden) stayAwake(); });

function useSensor(on) {
  sensor.on = on;
  wsSend('party_sensor', { on });
}

/** iPhones only allow it right after a touch. */
async function startSensor() {
  sensor.asked = true;
  sensor.note = '';
  stayAwake();
  let allowed = typeof DeviceMotionEvent !== 'undefined';
  try { if (allowed && DeviceMotionEvent.requestPermission) allowed = await DeviceMotionEvent.requestPermission() === 'granted'; } catch { allowed = false; }
  if (allowed) {
    sensor.heard = 0;
    window.removeEventListener('devicemotion', onMotion);
    window.addEventListener('devicemotion', onMotion);
    await new Promise((done) => { setTimeout(done, SENSOR_WAIT_MS); });
  }
  const works = allowed && sensor.heard > 2;
  if (!works) sensor.note = 'Les mouvements ne passent pas ici : pose l’appareil et touche-le.';
  useSensor(works);
}

/** Two ways to play, chosen with the rules and again before each challenge. */
function sensorButtons(after) {
  const box = el('div', 'party-choices two sport-ways');
  const note = el('p', 'party-hint', sensor.note);
  const buttons = [['Je le tiens dans la main', true], ['Je le pose', false]].map(([text, on]) => {
    const btn = partyButton('option-btn', text, async () => {
      buttons.forEach((b) => { b.disabled = true; });
      if (on) await startSensor();
      else { sensor.asked = true; sensor.note = ''; stayAwake(); useSensor(false); }
      buttons.forEach((b, i) => { b.disabled = false; mark(b, i === 0); });
      setText(note, sensor.note);
      after?.();
    });
    mark(btn, on);
    return btn;
  });
  function mark(btn, on) {
    const chosen = sensor.asked && sensor.on === on;
    btn.classList.toggle('selected', chosen);
    btn.setAttribute('aria-pressed', chosen);
  }
  box.append(...buttons);
  return [box, note];
}

function sportIntro(msg) {
  if (msg.ready) return [talkNote('C’est noté, on attend les autres')];
  return [talkHint('Un téléphone se tient dans la main, une tablette se pose. Tu fais comment ?'), ...sensorButtons(() => wsSend('party_ready'))];
}

function sportParts(msg) {
  clearInterval(sensor.timer);
  sensor.feel = null;
  const { kind, call, light } = msg.sport;
  if (msg.stage === 'marks') {
    const tip = talkNote('');
    const say = () => setText(tip, sensor.on ? (kind === 'hold' ? 'Tiens ton téléphone bien fort, sans trembler.' : 'Tiens ton téléphone bien fort, à deux mains contre toi.') : msg.tap + '.');
    say();
    return [talkTitle(msg.question), talkHint(call), tip, ...sensorButtons(say), talkHint('Fais de la place autour de toi, et va à ton rythme.')];
  }
  if (msg.stage === 'check') return checkParts(msg);
  return kind === 'hold' ? holdParts(msg) : repsParts(msg, light);
}

function holdParts(msg) {
  if (msg.held !== null) return [talkTitle('Tu as tenu ' + Math.round(msg.held / 1000) + ' secondes'), talkNote('On attend les autres')];
  const pose = keep(msg, () => ({ since: performance.now(), usual: null, fallen: false }));
  const fall = () => { if (pose.fallen) return; pose.fallen = true; navigator.vibrate?.(200); wsSend('party_fall'); };
  if (!sensor.on) return [talkTitle(msg.sport.call), tapButtonFor(msg, 'J’ai bougé', 'is-bad is-still', fall)];
  if (!msg.paused) {
    sensor.feel = (force, at) => {
      // Compared with the last moments: no two phones weigh exactly the same.
      pose.usual = pose.usual === null ? force : pose.usual * 0.9 + force * 0.1;
      if (at - pose.since > GRACE_MS && Math.abs(force - pose.usual) > SHAKE) fall();
    };
  }
  return [talkTitle(msg.sport.call), el('p', 'sport-count is-word', 'Ne bouge plus')];
}

function tapButtonFor(msg, text, className, onTap) {
  const btn = tapButton(className, text, onTap);
  btn.disabled = msg.paused;
  return btn;
}

function repsParts(msg, light) {
  const reps = keep(msg, () => ({ n: msg.n, caught: msg.caught, counts: createCounter(msg), sent: '', light: null, since: 0 }));
  if (reps.light !== light) Object.assign(reps, { light, since: performance.now(), seen: false });
  const red = light === 'red';
  const count = el('p', 'sport-count', '');
  const steps = () => Math.max(0, reps.n - (light ? 5 * reps.caught : 0));
  const send = () => {
    const now = reps.n + '-' + reps.caught;
    if (now === reps.sent) return;
    reps.sent = now;
    wsSend('party_reps', { n: reps.n, caught: reps.caught });
  };
  const title = talkTitle(red ? 'Stop\u00a0!' : light ? 'Cours\u00a0!' : msg.sport.call);
  const draw = () => setText(count, String(steps()));
  const moved = () => {
    if (!red) reps.n += 1;
    // Once at each red light, and never in the time it takes to stop.
    else if (!reps.seen && performance.now() - reps.since > GRACE_MS) {
      reps.seen = true;
      reps.caught += 1;
      setText(title, 'Vu, tu as bougé\u00a0!');
      navigator.vibrate?.([80, 60, 80]);
    } else return;
    draw();
  };
  draw();
  if (!msg.paused) {
    if (sensor.on) sensor.feel = (force, at) => { if (reps.counts(force, at)) moved(); };
    sensor.timer = setInterval(() => { if (count.isConnected) send(); else clearInterval(sensor.timer); }, REPS_SEND_MS);
  }
  const parts = [title, count];
  if (!sensor.on) parts.push(tapButtonFor(msg, red ? 'Ne touche plus' : 'Touche', 'is-spark' + (red ? '' : ' is-go'), moved));
  if (red) parts[1].classList.add('is-red');
  return parts;
}

function checkParts(msg) {
  if (msg.judged || !msg.doubtful.length) return [talkTitle(msg.question), talkNote(msg.judged ? 'C’est noté, on attend les autres' : 'Les autres jugent')];
  const draft = keep(msg, () => ({ doubts: [] }));
  const grid = el('div', 'party-choices');
  grid.append(...msg.doubtful.map((name) => {
    const btn = partyButton('option-btn', '', () => { draft.doubts = draft.doubts.includes(name) ? draft.doubts.filter((n) => n !== name) : [...draft.doubts, name]; draw(); });
    const draw = () => { const no = draft.doubts.includes(name); setText(btn, name + (no ? ' a bougé' : ' a tenu')); btn.classList.toggle('selected', no); btn.setAttribute('aria-pressed', no); };
    draw();
    btn.disabled = msg.paused;
    return btn;
  }));
  return [talkTitle('Ont-ils vraiment tenu ?'), talkHint('Touche un prénom si la personne a bougé.'), grid, talkButton(msg, 'C’est jugé', () => wsSend('party_doubt', { names: draft.doubts }))];
}

function sportReveal(msg) {
  if (msg.sport.kind === 'hold') return [msg.held >= msg.sport.ms - 200 ? 'Tenu jusqu’au bout !' : 'Tu as tenu ' + Math.round((msg.held ?? 0) / 1000) + ' secondes', msg.doubted ? ['Les autres t’ont vu bouger : la moitié des points.'] : []];
  const lines = msg.caught ? ['Vu ' + msg.caught + ' fois au rouge'] : [];
  return [msg.sport.kind === 'light' ? msg.steps + ' pas' : msg.steps + (msg.steps > 1 ? ' mouvements' : ' mouvement'), lines];
}

if (typeof module !== 'undefined') module.exports = { createCounter, GRAVITY };
