/** Sounds of L'orchestre, made on the fly. Loaded by the phone pages and by the big screen (src/components/party/BandBoard.tsx). */

(() => {
  const hertz = (key) => 440 * 2 ** ((key - 69) / 12);

  function tone(ctx, out, { freq, when, length, type = 'sine', volume, attack = 0.005, slideTo }) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, when + length);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(volume, when + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + length);
    osc.connect(gain).connect(out);
    osc.start(when);
    osc.stop(when + length + 0.02);
  }

  let noise = null;
  function hiss(ctx, out, { when, length, volume, freq }) {
    if (noise?.sampleRate !== ctx.sampleRate) {
      noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = noise;
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    gain.gain.setValueAtTime(volume, when);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + length);
    source.connect(filter).connect(gain).connect(out);
    source.start(when);
    source.stop(when + length);
  }

  const SOUNDS = {
    melody(ctx, out, freq, when, length, volume) {
      tone(ctx, out, { freq, when, length: Math.max(0.5, length), volume: volume * 0.5, type: 'triangle' });
      tone(ctx, out, { freq: freq * 4, when, length: 0.12, volume: volume * 0.12 });
    },
    drum(ctx, out, freq, when, length, volume) {
      tone(ctx, out, { freq: 150, slideTo: 45, when, length: 0.32, volume });
      // A phone's small speaker plays nothing below 400 Hz or so: without these two, the drum is silent there.
      tone(ctx, out, { freq: 620, slideTo: 260, when, length: 0.14, volume: volume * 0.7, type: 'triangle' });
      hiss(ctx, out, { when, length: 0.07, volume, freq: 1400 });
    },
    bass(ctx, out, freq, when, length, volume) {
      tone(ctx, out, { freq, when, length: length * 0.95, volume: volume * 0.6, type: 'triangle', attack: 0.015 });
      tone(ctx, out, { freq: freq * 2, when, length: length * 0.7, volume: volume * 0.3, type: 'triangle', attack: 0.015 });
      // For the phones, as for the drum.
      tone(ctx, out, { freq: freq * 6, when, length: length * 0.5, volume: volume * 0.3, type: 'triangle', attack: 0.01 });
    },
    guitar(ctx, out, freq, when, length, volume) {
      tone(ctx, out, { freq, when, length: 0.6, volume: volume * 0.34, type: 'sawtooth' });
      tone(ctx, out, { freq, when, length: 0.9, volume: volume * 0.3, type: 'triangle' });
    },
    bells(ctx, out, freq, when, length, volume) {
      tone(ctx, out, { freq, when, length: 1.4, volume: volume * 0.24 });
      tone(ctx, out, { freq: freq * 2.76, when, length: 0.5, volume: volume * 0.08 });
    },
    clap(ctx, out, freq, when, length, volume) {
      [0, 0.012, 0.026].forEach((late, i) => hiss(ctx, out, { when: when + late, length: i === 2 ? 0.16 : 0.02, volume: volume * 1.6, freq: 1500 }));
    },
    click(ctx, out, freq, when, length, volume) { tone(ctx, out, { freq: 1100, when, length: 0.05, volume: volume * 0.5, type: 'square' }); },
  };

  /** Same names on the phones and on the big screen. */
  const NAMES = { melody: 'Le xylophone', drum: 'Le tambour', bass: 'La basse', guitar: 'La guitare', bells: 'Les cloches', clap: 'Les mains' };

  /** @param when time of `ctx`, at once by default. `length` in seconds. */
  function play(ctx, out, instrument, keys, { when = ctx.currentTime, length = 0.5, volume = 0.6 } = {}) {
    for (const key of keys) SOUNDS[instrument](ctx, out, hertz(key), Math.max(when, ctx.currentTime), length, volume);
  }

  globalThis.quizeoBand = { play, NAMES };
})();
