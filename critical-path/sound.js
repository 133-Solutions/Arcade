// Sound: every effect, the site's background noise and the percussion loop are made on the spot
// with the Web Audio API (tones and bursts of noise), so the game needs no audio files.
// It holds no rules: the main file tells it what happened.
// If the browser has no audio, or refuses it, every call quietly does nothing.

const CriticalPathSound = (() => {
  const VOLUME = 0.55;
  const STORAGE_KEY = 'critical-path.muted';
  // The notes a streak climbs, one step per on-schedule drop (a major pentatonic scale from C5).
  const SCALE = [523.3, 587.3, 659.3, 784, 880, 1046.5, 1174.7, 1318.5, 1568, 1760, 2093];
  // What each material sounds like when it lands: the thump's pitch, how much it rings, how much it hisses.
  const THUD = {
    foundation: { low: 62, ring: 0, hiss: 0.5, long: 0.28 },
    steel: { low: 90, ring: 0.5, hiss: 0.2, long: 0.5 },
    concrete: { low: 70, ring: 0, hiss: 0.45, long: 0.26 },
    plumbing: { low: 110, ring: 0.3, hiss: 0.2, long: 0.35 },
    electrical: { low: 120, ring: 0.2, hiss: 0.3, long: 0.25 },
    hvac: { low: 100, ring: 0.4, hiss: 0.35, long: 0.4 },
    drywall: { low: 140, ring: 0, hiss: 0.6, long: 0.14 },
    finishes: { low: 130, ring: 0.25, hiss: 0.25, long: 0.3 },
  };
  const BEAT = 60 / 104 / 2; // seconds per half-beat of the percussion loop

  function create() {
    let audio = null; // the AudioContext, made on the first tap
    let output = null;
    let noise = null; // two seconds of hiss, reused for every burst
    let muted = false;
    let beds = null; // the looping background layers
    let loop = { timer: null, next: 0, step: 0, layers: 0, on: false };

    try {
      muted = window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch (error) {
      // Private browsing can refuse storage; the choice just won't be remembered.
    }

    // Starts the audio on a tap, which is the only time a browser allows it.
    function unlock() {
      try {
        if (!audio) {
          const Context = window.AudioContext || window.webkitAudioContext;
          if (!Context) return;
          audio = new Context();
          output = audio.createGain();
          output.gain.value = muted ? 0 : VOLUME;
          output.connect(audio.destination);
          const length = audio.sampleRate * 2;
          noise = audio.createBuffer(1, length, audio.sampleRate);
          const data = noise.getChannelData(0);
          for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
          startBeds();
        }
        if (audio.state === 'suspended') audio.resume();
        // Newer iPhones play a page's sound with the silent switch on only when asked this way.
        const session = window.navigator && window.navigator.audioSession;
        if (session) session.type = muted ? 'ambient' : 'playback';
      } catch (error) {
        audio = null;
      }
    }

    function ready() {
      return Boolean(audio && output && audio.state === 'running' && !muted);
    }

    // A tone that starts at once and fades away.
    function tone(pitch, long, { kind = 'sine', loud = 0.3, at = 0, slideTo = null } = {}) {
      const start = audio.currentTime + at;
      const voice = audio.createOscillator();
      const level = audio.createGain();
      voice.type = kind;
      voice.frequency.setValueAtTime(pitch, start);
      if (slideTo) voice.frequency.exponentialRampToValueAtTime(slideTo, start + long);
      level.gain.setValueAtTime(0.0001, start);
      level.gain.exponentialRampToValueAtTime(loud, start + 0.008);
      level.gain.exponentialRampToValueAtTime(0.0001, start + long);
      voice.connect(level).connect(output);
      voice.start(start);
      voice.stop(start + long + 0.05);
    }

    // A burst of hiss through a filter: thuds, crunches, dust and cheers are all made of these.
    function burst(long, { loud = 0.3, at = 0, kind = 'lowpass', pitch = 800, pitchTo = null, sharp = 1 } = {}) {
      const start = audio.currentTime + at;
      const source = audio.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = audio.createBiquadFilter();
      filter.type = kind;
      filter.frequency.setValueAtTime(pitch, start);
      if (pitchTo) filter.frequency.exponentialRampToValueAtTime(pitchTo, start + long);
      filter.Q.value = sharp;
      const level = audio.createGain();
      level.gain.setValueAtTime(0.0001, start);
      level.gain.exponentialRampToValueAtTime(loud, start + 0.01);
      level.gain.exponentialRampToValueAtTime(0.0001, start + long);
      source.connect(filter).connect(level).connect(output);
      source.start(start, Math.random());
      source.stop(start + long + 0.05);
    }

    const SOUNDS = {
      // A floor lands: the material's own thud, and on a streak a note that climbs one step per drop.
      land({ trade, streak, onSchedule }) {
        const thud = THUD[trade] || THUD.concrete;
        tone(thud.low, thud.long, { loud: 0.5, slideTo: thud.low * 0.6 });
        burst(thud.long * 0.7, { loud: thud.hiss * 0.5, pitch: 900, pitchTo: 200 });
        if (thud.ring) {
          tone(thud.low * 7.3, thud.long * 1.4, { kind: 'triangle', loud: thud.ring * 0.18 });
          tone(thud.low * 11.1, thud.long, { kind: 'sine', loud: thud.ring * 0.1 });
        }
        if (onSchedule) {
          const note = SCALE[Math.min(SCALE.length - 1, streak - 1)];
          tone(note, 0.34, { kind: 'triangle', loud: 0.2, at: 0.03 });
          tone(note * 2, 0.2, { loud: 0.06, at: 0.03 });
        }
      },
      // Rework: a crunch, then the debris clattering away.
      rework() {
        burst(0.22, { loud: 0.45, kind: 'bandpass', pitch: 1400, pitchTo: 300, sharp: 0.8 });
        for (let i = 0; i < 5; i += 1) {
          burst(0.06, { loud: 0.16, at: 0.16 + i * 0.07 + Math.random() * 0.03, kind: 'bandpass', pitch: 1800 + Math.random() * 1800, sharp: 4 });
        }
      },
      miss() {
        tone(220, 0.7, { kind: 'sawtooth', loud: 0.14, slideTo: 60 });
        burst(0.6, { loud: 0.4, at: 0.45, pitch: 500, pitchTo: 80 });
      },
      // The rubber stamp of a red tag.
      redTag() {
        tone(80, 0.12, { loud: 0.6, slideTo: 50 });
        burst(0.09, { loud: 0.5, pitch: 600 });
        tone(196, 0.3, { kind: 'square', loud: 0.07, at: 0.1 });
        tone(185, 0.4, { kind: 'square', loud: 0.07, at: 0.24 });
      },
      passed() {
        tone(880, 0.12, { kind: 'triangle', loud: 0.2 });
        tone(1318.5, 0.3, { kind: 'triangle', loud: 0.2, at: 0.1 });
      },
      // The truck's horn: two blasts.
      honk() {
        for (const at of [0, 0.26]) {
          tone(311, 0.2, { kind: 'square', loud: 0.1, at });
          tone(392, 0.2, { kind: 'square', loud: 0.1, at });
        }
      },
      // Topping out: an air horn and a small cheer.
      toppedOut() {
        for (const pitch of [233, 294, 349]) tone(pitch, 0.7, { kind: 'sawtooth', loud: 0.09 });
        burst(1.1, { loud: 0.22, at: 0.25, kind: 'bandpass', pitch: 1200, pitchTo: 2200, sharp: 0.6 });
        for (let i = 0; i < 4; i += 1) tone(700 + Math.random() * 500, 0.25, { kind: 'triangle', loud: 0.04, at: 0.3 + i * 0.12, slideTo: 1100 + Math.random() * 400 });
      },
      // The crane climbing: a mechanical clunk and a ratchet.
      clunk() {
        tone(70, 0.25, { loud: 0.6, slideTo: 40 });
        tone(520, 0.12, { kind: 'square', loud: 0.07 });
        for (let i = 0; i < 6; i += 1) burst(0.03, { loud: 0.2, at: 0.2 + i * 0.07, kind: 'bandpass', pitch: 2400, sharp: 6 });
      },
      whistle() {
        for (const at of [0, 0.5]) {
          tone(2350, 0.4, { kind: 'square', loud: 0.07, at });
          tone(2420, 0.4, { kind: 'square', loud: 0.07, at });
        }
      },
      owner() {
        for (const [i, pitch] of [523.3, 659.3, 784, 1046.5].entries()) tone(pitch, 0.3, { kind: 'triangle', loud: 0.16, at: i * 0.09 });
      },
      carDoor() {
        tone(90, 0.1, { loud: 0.4, slideTo: 60 });
        burst(0.05, { loud: 0.2, pitch: 1500 });
      },
      won() {
        for (const [i, pitch] of [523.3, 659.3, 784, 1046.5, 1318.5].entries()) tone(pitch, 0.5, { kind: 'triangle', loud: 0.18, at: i * 0.12 });
      },
      hold() {
        tone(196, 0.5, { kind: 'square', loud: 0.08, slideTo: 130 });
      },
      click() {
        tone(660, 0.06, { kind: 'triangle', loud: 0.12 });
      },
    };

    function play(name, details = {}) {
      if (!ready() || !SOUNDS[name]) return;
      try {
        SOUNDS[name](details);
      } catch (error) {
        // A sound that fails is only a missing sound.
      }
    }

    // The background: distant traffic, wind that grows with height, rain, and the crane's motor.
    function startBeds() {
      const bed = (kind, pitch, sharp) => {
        const source = audio.createBufferSource();
        source.buffer = noise;
        source.loop = true;
        const filter = audio.createBiquadFilter();
        filter.type = kind;
        filter.frequency.value = pitch;
        filter.Q.value = sharp;
        const level = audio.createGain();
        level.gain.value = 0;
        source.connect(filter).connect(level).connect(output);
        source.start();
        return { level, filter };
      };
      const motor = audio.createOscillator();
      motor.type = 'sawtooth';
      motor.frequency.value = 58;
      const motorFilter = audio.createBiquadFilter();
      motorFilter.type = 'lowpass';
      motorFilter.frequency.value = 260;
      const motorLevel = audio.createGain();
      motorLevel.gain.value = 0;
      motor.connect(motorFilter).connect(motorLevel).connect(output);
      motor.start();
      beds = {
        traffic: bed('lowpass', 220, 0.5),
        wind: bed('bandpass', 520, 1.2),
        rain: bed('highpass', 3200, 0.5),
        motor: { level: motorLevel, voice: motor },
      };
    }

    // Tells the sound what the site is like right now, so the background follows the game.
    // `scene` is { playing, height (floors up), windy, rain, sliding, speed, storey }.
    function setScene(scene) {
      if (!audio || !beds) return;
      const now = audio.currentTime;
      const set = (level, value) => level.gain.setTargetAtTime(value, now, 0.25);
      const on = scene.playing ? 1 : 0;
      set(beds.traffic.level, on * Math.max(0.02, 0.09 - scene.height * 0.002));
      set(beds.wind.level, on * (Math.min(0.12, 0.01 + scene.height * 0.003) + (scene.windy ? 0.1 : 0)));
      beds.wind.filter.frequency.setTargetAtTime(scene.windy ? 760 : 480, now, 0.5);
      set(beds.rain.level, on && scene.rain ? 0.09 : 0);
      set(beds.motor.level, on && scene.sliding ? 0.035 : 0);
      beds.motor.voice.frequency.setTargetAtTime(48 + (scene.speed || 8) * 1.6, now, 0.2);
      loop.layers = scene.storey || 0;
      if (scene.playing && !loop.on) startLoop();
      else if (!scene.playing && loop.on) stopLoop();
    }

    // The percussion loop: a light pattern that adds a layer every storey.
    function drum(step, at) {
      const layers = loop.layers;
      const beat = step % 8;
      if (beat === 0 || beat === 5) tone(96, 0.16, { loud: 0.22, at, slideTo: 52 }); // kick
      if (layers >= 1 && beat % 2 === 1) burst(0.03, { loud: 0.05, at, kind: 'highpass', pitch: 7000 }); // hat
      if (layers >= 2 && (beat === 2 || beat === 6)) burst(0.09, { loud: 0.1, at, kind: 'bandpass', pitch: 1900, sharp: 1.5 }); // snap
      if (layers >= 3 && (beat === 3 || beat === 4 || beat === 7)) tone(beat === 4 ? 880 : 660, 0.06, { kind: 'triangle', loud: 0.07, at }); // woodblock
      if (layers >= 4) burst(0.02, { loud: 0.03, at: at + BEAT / 2, kind: 'highpass', pitch: 9000 }); // shaker
      if (layers >= 5 && beat === 0) tone(65.4, 0.3, { kind: 'triangle', loud: 0.14, at }); // a low note under it all
    }

    function startLoop() {
      loop.on = true;
      loop.step = 0;
      loop.next = audio.currentTime + 0.1;
      loop.timer = window.setInterval(() => {
        if (!ready()) {
          loop.next = audio ? audio.currentTime + 0.1 : 0;
          return;
        }
        while (loop.next < audio.currentTime + 0.25) {
          try {
            drum(loop.step, Math.max(0, loop.next - audio.currentTime));
          } catch (error) {
            // Skip the beat.
          }
          loop.step += 1;
          loop.next += BEAT;
        }
      }, 80);
    }

    function stopLoop() {
      loop.on = false;
      window.clearInterval(loop.timer);
    }

    function setMuted(value) {
      muted = Boolean(value);
      try {
        window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
      } catch (error) {
        // Not remembered, that's all.
      }
      if (output) output.gain.value = muted ? 0 : VOLUME;
      unlock();
    }

    // A buzz in the hand, where the phone supports it: light for a landing, heavier for rework.
    function buzz(pattern) {
      if (muted) return;
      try {
        if (window.navigator && window.navigator.vibrate) window.navigator.vibrate(pattern);
      } catch (error) {
        // No haptics here.
      }
    }

    return { unlock, play, setScene, setMuted, buzz, isMuted: () => muted };
  }

  return { create };
})();
