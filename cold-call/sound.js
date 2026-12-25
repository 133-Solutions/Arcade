// Cold Call's sound, made on the spot with the Web Audio API: no recordings.
// The compressor hums, and labours when it is overworked; the fans blow; a leak hisses; switches clunk.
// It holds no rules. If the browser has no sound, every call quietly does nothing.

const ColdCallSound = (() => {
  const KEY = 'coldcall.muted';

  function create() {
    let audio = null, out, hum, air, hiss, low, high;
    let muted = false, mood = 'healthy', running = false, power = null, tries = 0;
    try { muted = window.localStorage.getItem(KEY) === '1'; } catch (error) { /* it just won't be remembered */ }

    const gain = (value, to) => { const g = audio.createGain(); g.gain.value = value; g.connect(to); return g; };
    const glide = (param, value, seconds = 0.4) => param.setTargetAtTime(value, audio.currentTime, seconds);

    function build() {
      out = gain(muted ? 0 : 0.7, audio.destination);
      const size = audio.sampleRate * 2, buffer = audio.createBuffer(1, size, audio.sampleRate), data = buffer.getChannelData(0);
      for (let i = 0; i < size; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = (type, frequency, q, level) => {
        const source = audio.createBufferSource(), filter = audio.createBiquadFilter();
        source.buffer = buffer; source.loop = true; filter.type = type; filter.frequency.value = frequency; filter.Q.value = q;
        const g = gain(level, out); source.connect(filter); filter.connect(g); source.start();
        return g;
      };
      hum = gain(0, out);
      const soft = audio.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 260; soft.connect(hum);
      low = audio.createOscillator(); low.type = 'sawtooth'; low.frequency.value = 58; low.connect(soft); low.start();
      high = audio.createOscillator(); high.type = 'triangle'; high.frequency.value = 117; high.connect(soft); high.start();
      air = noise('lowpass', 520, 0.4, 0);
      hiss = noise('highpass', 5200, 0.6, 0);
      settle();
    }

    // How loud each running sound is for what the cooler is doing.
    function settle() {
      if (!audio) return;
      const on = running ? 1 : 0;
      const strain = mood === 'condenser';
      hum.gain.cancelScheduledValues(audio.currentTime); // a hum that was about to click off
      const has = (part) => (!power || power.out[part] ? 1 : 0); // on the electrical side, only what has power makes a noise
      glide(hum.gain, on * has('motor') * (strain ? 0.075 : 0.042));
      glide(low.frequency, strain ? 47 : 58); glide(high.frequency, strain ? 97 : 117);
      glide(air.gain, on * has('blower') * (mood === 'fan' ? 0.018 : 0.034));
      glide(hiss.gain, on * (mood === 'leak' ? 0.011 : 0));
    }

    // A compressor that can't start hums, then its overload clicks off and lets it rest.
    function struggle() {
      if (!audio || audio.state !== 'running') return;
      const t = audio.currentTime;
      hum.gain.cancelScheduledValues(t); hum.gain.setTargetAtTime(0.08, t, 0.05); hum.gain.setTargetAtTime(0, t + 1.25, 0.03);
      note(1500, 1.28, 0.05, 0.09, 'square');
    }

    function note(frequency, at = 0, long = 0.18, level = 0.16, type = 'sine') {
      const o = audio.createOscillator(), t = audio.currentTime + at, g = gain(0, out);
      o.type = type; o.frequency.value = frequency; o.connect(g);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t + long);
      o.start(t); o.stop(t + long + 0.05);
    }
    const SOUNDS = {
      tap: () => note(660, 0, 0.09, 0.07, 'triangle'),
      right: () => [523, 659, 784].forEach((f, i) => note(f, i * 0.09, 0.35)),
      clunk: () => { note(92, 0, 0.16, 0.3, 'triangle'); note(1250, 0, 0.035, 0.05, 'square'); },
      live: () => [1320, 1320].forEach((f, i) => note(f, i * 0.12, 0.09, 0.08)),
      dead: () => note(196, 0, 0.22, 0.12, 'triangle'),
      wrong: () => [311, 233].forEach((f, i) => note(f, i * 0.13, 0.3, 0.13, 'triangle')),
      phone: () => [0, 0.09, 0.18, 0.27, 0.7, 0.79, 0.88, 0.97].forEach((at, i) => note(i % 2 ? 1040 : 880, at, 0.1, 0.07)),
      done: () => [523, 659, 784, 1047, 1319].forEach((f, i) => note(f, i * 0.11, 0.7, 0.13)),
    };

    return {
      // Phones only allow sound after a touch, so this is called on the first one.
      unlock() {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;
        try {
          if (!audio) { audio = new Audio(); build(); }
          if (audio.state !== 'running') audio.resume().catch(() => {});
        } catch (error) { audio = null; }
      },
      play(name) { if (audio && !muted && SOUNDS[name]) SOUNDS[name](); },
      // `circuit` is what circuit.js says, on the electrical side.
      mood(state, on = true, circuit = null) {
        mood = state; running = on; power = circuit; settle();
        const trying = Boolean(on && circuit && circuit.humming);
        if (trying && !tries) { struggle(); tries = window.setInterval(struggle, 4000); }
        if (!trying) { window.clearInterval(tries); tries = 0; }
      },
      rest(quiet) { if (audio) (quiet ? audio.suspend() : audio.resume()).catch(() => {}); },
      setMuted(value) {
        muted = value;
        if (audio) glide(out.gain, muted ? 0 : 0.7, 0.05);
        try { window.localStorage.setItem(KEY, muted ? '1' : '0'); } catch (error) { /* it just won't be remembered */ }
      },
      isMuted: () => muted,
    };
  }

  return { create };
})();
