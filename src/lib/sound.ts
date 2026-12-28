// Single shared AudioContext — avoids WebKit's ~6-instance hard limit which
// causes the audio element to stop working after many buzz sounds.
let _sharedAudioCtx: AudioContext | null = null;
function getAudioCtx(): AudioContext {
  if (!_sharedAudioCtx || _sharedAudioCtx.state === 'closed') {
    _sharedAudioCtx = new AudioContext();
  }
  if (_sharedAudioCtx.state === 'suspended') {
    _sharedAudioCtx.resume();
  }
  return _sharedAudioCtx;
}

export function playBuzzSound(playerIndex: number) {
  try {
    const ctx = getAudioCtx();
    const configs: Array<{ freq: number; times: number[]; dur: number }> = [
      { freq: 880, times: [0],              dur: 0.18 }, // high single
      { freq: 330, times: [0],              dur: 0.25 }, // low single
      { freq: 660, times: [0, 0.12],        dur: 0.10 }, // double
      { freq: 550, times: [0, 0.10, 0.20],  dur: 0.08 }, // triple
    ];
    const { freq, times, dur } = configs[playerIndex % configs.length];
    times.forEach((t) => {
      const osc  = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      osc.type = 'sine';
      gain.gain.setValueAtTime(0.28, ctx.currentTime + t);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + dur);
      osc.start(ctx.currentTime + t);
      osc.stop(ctx.currentTime + t + dur + 0.01);
    });
  } catch {
    // AudioContext unavailable — silent failure
  }
}
