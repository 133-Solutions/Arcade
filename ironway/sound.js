// Sound: short effects made on the spot with the Web Audio API (tones and bursts of noise),
// so the game needs no audio files. It holds no rules: the main file tells it what happened.
// If the browser has no audio, or refuses it, every call quietly does nothing.

const IronwaySound = (() => {
  const VOLUME = 0.5;
  const SHORTEST_GAP = 0.22; // seconds between two plays of the same sound, so busy moments don't pile up
  const STORAGE_KEY = 'ironway.muted';
  const NOTE = { // frequencies in hertz
    A3: 220, C4: 261.6, E4: 329.6, G4: 392, A4: 440, C5: 523.3, D5: 587.3, E5: 659.3, G5: 784,
    B5: 987.8, C6: 1046.5, D6: 1174.7, E6: 1318.5, G6: 1568, C7: 2093,
  };

  function create() {
    let audio = null; // the AudioContext, made on the first tap
    let output = null;
    let noise = null; // one second of hiss, reused for every burst
    let muted = false;
    const lastPlayed = {};

    try {
      muted = window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch (error) {
      // Private browsing can refuse storage; the choice just won't be remembered.
    }

    // Half a second of silence as a WAV file, made here so the game still needs no audio files.
    function silentWav() {
      const rate = 8000;
      const samples = rate / 2;
      const bytes = new Uint8Array(44 + samples);
      const data = new DataView(bytes.buffer);
      const text = (at, letters) => {
        for (let i = 0; i < letters.length; i += 1) bytes[at + i] = letters.charCodeAt(i);
      };
      text(0, 'RIFF');
      data.setUint32(4, 36 + samples, true);
      text(8, 'WAVEfmt ');
      data.setUint32(16, 16, true); // size of the format block
      data.setUint16(20, 1, true); // plain samples
      data.setUint16(22, 1, true); // one channel
      data.setUint32(24, rate, true);
      data.setUint32(28, rate, true); // bytes a second
      data.setUint16(32, 1, true); // bytes a sample
      data.setUint16(34, 8, true); // bits a sample
      text(36, 'data');
      data.setUint32(40, samples, true);
      bytes.fill(128, 44); // 128 is silence at 8 bits
      let letters = '';
      for (const byte of bytes) letters += String.fromCharCode(byte);
      return `data:audio/wav;base64,${window.btoa(letters)}`;
    }

    // With the ring/silent switch on silent, an iPhone silences a web page's sound unless the
    // page plays like a media app. Newer iPhones (iOS 17 on) can be asked directly. Older ones
    // treat the page that way while an ordinary audio element is playing, so a silent one loops.
    // Muted, the game goes back to ordinary behaviour, so it doesn't stop the player's music.
    let silentLoop = null; // the looping silent audio element, on phones that need it
    let loopFailed = false;
    // Only iPhones and iPads have the switch, so nothing else gets the silent loop.
    // (An iPad can say it is a Mac; a Mac with a touch screen is an iPad.)
    function isApplePhoneOrTablet() {
      const { userAgent = '', platform = '', maxTouchPoints = 0 } = window.navigator || {};
      return /iPad|iPhone|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
    }
    function playThroughSilentSwitch(inTap) {
      try {
        const session = window.navigator && window.navigator.audioSession;
        if (session) {
          const type = muted ? 'ambient' : 'playback';
          if (session.type !== type) session.type = type;
          return;
        }
      } catch (error) {
        // Fall through to the silent loop.
      }
      try {
        if (muted) {
          if (silentLoop) silentLoop.pause();
          return;
        }
        if (!inTap || loopFailed || !isApplePhoneOrTablet()) return; // only a tap may start it
        if (!silentLoop) {
          if (typeof window.Audio !== 'function' || typeof window.btoa !== 'function') {
            loopFailed = true;
            return;
          }
          silentLoop = new window.Audio(silentWav());
          silentLoop.loop = true;
          silentLoop.preload = 'auto';
          silentLoop.setAttribute('playsinline', '');
          silentLoop.setAttribute('x-webkit-airplay', 'deny');
        }
        if (silentLoop.paused) {
          const started = silentLoop.play();
          if (started && typeof started.catch === 'function') started.catch(() => {});
        }
      } catch (error) {
        loopFailed = true; // this device can't; sound still plays with the switch off silent
      }
    }

    // iPhones only allow sound that starts from a tap, so this runs on the first tap
    // (and again on later ones, in case the phone put the sound to sleep).
    function unlock() {
      playThroughSilentSwitch(true);
      try {
        if (!audio) {
          const AudioContext = window.AudioContext || window.webkitAudioContext;
          if (!AudioContext) return;
          audio = new AudioContext();
          output = audio.createGain();
          output.gain.value = muted ? 0 : VOLUME;
          output.connect(audio.destination);
          noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
          const samples = noise.getChannelData(0);
          for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;
          // Some iPhones only wake the sound once something has played inside the tap itself,
          // so play a moment of silence now.
          const silence = audio.createBufferSource();
          silence.buffer = audio.createBuffer(1, 1, audio.sampleRate);
          silence.connect(audio.destination);
          silence.start(0);
        }
        // A phone that puts the sound to sleep may call it 'suspended' or 'interrupted'.
        if (audio.state !== 'running') {
          const woken = audio.resume();
          if (woken && typeof woken.catch === 'function') woken.catch(() => {});
        }
      } catch (error) {
        audio = null; // no sound on this device; the game carries on silently
      }
    }
    // Only these count as a tap to an iPhone. A finger going down ('pointerdown') does not.
    const skipSetup = typeof IronwayFlags !== 'undefined' && IronwayFlags.nosound;
    for (const type of skipSetup ? [] : ['touchend', 'pointerup', 'click', 'keydown']) {
      window.addEventListener(type, unlock, { capture: true, passive: true });
    }

    // Away from the page, the silent loop stops, so it never holds on to the phone's sound.
    // The next tap starts it again.
    try {
      document.addEventListener('visibilitychange', () => {
        try {
          if (document.hidden && silentLoop) silentLoop.pause();
        } catch (error) {
          // Nothing to stop.
        }
      });
    } catch (error) {
      // No page to listen to.
    }

    // One note: a tone that starts at once and dies away.
    function tone(frequency, { at = 0, length = 0.15, shape = 'sine', loud = 0.3, slideTo = null }) {
      const start = audio.currentTime + at;
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = shape;
      oscillator.frequency.setValueAtTime(frequency, start);
      if (slideTo) oscillator.frequency.exponentialRampToValueAtTime(slideTo, start + length);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(loud, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      oscillator.connect(gain).connect(output);
      oscillator.start(start);
      oscillator.stop(start + length + 0.02);
    }

    // A burst of hiss through a filter: high for a click, low for a puff of steam.
    function burst({ at = 0, length = 0.08, pitch = 1200, loud = 0.3 }) {
      const start = audio.currentTime + at;
      const source = audio.createBufferSource();
      const filter = audio.createBiquadFilter();
      const gain = audio.createGain();
      source.buffer = noise;
      filter.type = 'bandpass';
      filter.frequency.value = pitch;
      gain.gain.setValueAtTime(loud, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      source.connect(filter).connect(gain).connect(output);
      source.start(start, Math.random() * 0.5, length + 0.02);
    }

    const SOUNDS = {
      // Two hammer blows on a spike.
      trackBuilt: () => {
        burst({ pitch: 2400, length: 0.05, loud: 0.5 });
        tone(NOTE.G5, { length: 0.06, shape: 'square', loud: 0.08 });
        burst({ at: 0.11, pitch: 2000, length: 0.06, loud: 0.5 });
        tone(NOTE.E5, { at: 0.11, length: 0.07, shape: 'square', loud: 0.08 });
      },
      // A station bell.
      stationBuilt: () => {
        tone(NOTE.E6, { length: 0.5, shape: 'triangle', loud: 0.3 });
        tone(NOTE.B5, { at: 0.16, length: 0.6, shape: 'triangle', loud: 0.25 });
      },
      // A two-note whistle.
      trainBought: () => {
        for (const frequency of [NOTE.A4 * 2, NOTE.C6 * 1.06]) {
          tone(frequency, { length: 0.16, loud: 0.16 });
          tone(frequency, { at: 0.22, length: 0.42, loud: 0.18 });
        }
        burst({ pitch: 5000, length: 0.5, loud: 0.05 });
      },
      // A soft puff of steam as a train pulls in.
      trainArrived: () => {
        burst({ pitch: 500, length: 0.12, loud: 0.22 });
        burst({ at: 0.13, pitch: 420, length: 0.14, loud: 0.16 });
      },
      // A small rising chime; a bigger payment climbs higher and rings louder.
      money: (amount) => {
        const notes = [NOTE.E6, NOTE.G6, NOTE.C7, NOTE.C7 * 1.25];
        const count = amount >= 4000 ? 4 : amount >= 1500 ? 3 : 2;
        const loud = Math.min(0.3, 0.12 + amount / 30000);
        for (let i = 0; i < count; i += 1) {
          tone(notes[i], { at: i * 0.07, length: 0.22, shape: 'triangle', loud });
        }
      },
      // A sagging groan and a hiss of escaping steam.
      breakdown: () => {
        tone(NOTE.A3, { length: 0.5, shape: 'sawtooth', loud: 0.16, slideTo: 70 });
        burst({ at: 0.05, pitch: 3000, length: 0.5, loud: 0.12 });
      },
      // Two low double beeps.
      cashWarning: () => {
        for (const at of [0, 0.36]) {
          tone(NOTE.A4, { at, length: 0.14, shape: 'square', loud: 0.12 });
          tone(NOTE.E4, { at: at + 0.16, length: 0.16, shape: 'square', loud: 0.12 });
        }
      },
      // A short bright fanfare.
      newModel: () => {
        [NOTE.G5, NOTE.B5, NOTE.D6, NOTE.G6].forEach((frequency, i) => {
          tone(frequency, { at: i * 0.11, length: i === 3 ? 0.55 : 0.14, shape: 'triangle', loud: 0.24 });
        });
      },
      // A long climbing run that ends on a chord.
      win: () => {
        [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6].forEach((frequency, i) => {
          tone(frequency, { at: i * 0.12, length: 0.3, shape: 'triangle', loud: 0.24 });
        });
        for (const frequency of [NOTE.C6, NOTE.E6, NOTE.G6, NOTE.C7]) {
          tone(frequency, { at: 0.78, length: 1.2, shape: 'triangle', loud: 0.16 });
        }
      },
      // Three slow falling notes.
      gameOver: () => {
        [NOTE.E4, NOTE.C4, NOTE.A3].forEach((frequency, i) => {
          tone(frequency, { at: i * 0.32, length: i === 2 ? 0.9 : 0.34, shape: 'triangle', loud: 0.26 });
        });
        tone(NOTE.A3 / 2, { at: 0.64, length: 0.9, loud: 0.2 });
      },
      // A dull knock when something can't be done.
      refused: () => {
        tone(150, { length: 0.12, shape: 'square', loud: 0.08 });
      },
    };

    // Plays a sound by name, unless the same one has only just played.
    function play(name, amount = 0) {
      if (!audio || muted || audio.state !== 'running' || !SOUNDS[name]) return;
      try {
        const now = audio.currentTime;
        if (now - (lastPlayed[name] ?? -1) < SHORTEST_GAP) return;
        lastPlayed[name] = now;
        SOUNDS[name](amount);
      } catch (error) {
        // A sound that fails to play is not worth stopping the game for.
      }
    }

    function setMuted(nowMuted) {
      muted = nowMuted;
      try {
        window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
      } catch (error) {
        // Not remembered, but still muted for now.
      }
      if (output) output.gain.value = muted ? 0 : VOLUME;
      // The mute button is pressed with a tap, so unmuting may start the silent loop here.
      playThroughSilentSwitch(true);
    }

    return { play, setMuted, isMuted: () => muted, names: Object.keys(SOUNDS) };
  }

  return { create };
})();
