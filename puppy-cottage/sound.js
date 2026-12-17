// Sound: pops, a paint swish, bubbles, running water, the dryer's hum, a happy yip and a little
// tune for the party, all made on the spot with the Web Audio API, so there are no audio files.
// It holds no rules: the main file tells it what happened.
// If the browser has no audio, or refuses it, every call quietly does nothing.

const PuppyCottageSound = (() => {
  const VOLUME = 0.5;
  const STORAGE_KEY = 'puppycottage.muted';

  function create() {
    let audio = null; // the AudioContext, made on the first tap
    let output = null;
    let hiss = null; // a loop of noise, shaped into water or warm air
    let hissFilter = null;
    let muted = false;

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
          const buffer = audio.createBuffer(1, length, audio.sampleRate);
          const data = buffer.getChannelData(0);
          for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
          const source = audio.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          hissFilter = audio.createBiquadFilter();
          hissFilter.type = 'bandpass';
          hissFilter.frequency.value = 2400;
          hissFilter.Q.value = 0.5;
          hiss = audio.createGain();
          hiss.gain.value = 0;
          source.connect(hissFilter).connect(hiss).connect(output);
          source.start();
        }
        if (audio.state === 'suspended') audio.resume();
      } catch (error) {
        audio = null;
      }
    }

    // One note that can slide from one pitch to another.
    function tone(from, to, start, length, peak, type = 'sine') {
      if (!audio) return;
      try {
        const at = audio.currentTime + start;
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(from, at);
        if (to !== from) oscillator.frequency.exponentialRampToValueAtTime(to, at + length);
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(peak, at + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
        oscillator.connect(gain).connect(output);
        oscillator.start(at);
        oscillator.stop(at + length + 0.03);
      } catch (error) {
        // A sound that can't play is skipped.
      }
    }

    return {
      unlock,
      pop() { tone(420, 760, 0, 0.12, 0.22); },
      tap() { tone(620, 620, 0, 0.06, 0.12, 'triangle'); },
      swish() { tone(300, 900, 0, 0.3, 0.1, 'triangle'); tone(450, 1200, 0.05, 0.3, 0.06); },
      poof() { tone(500, 160, 0, 0.22, 0.18, 'triangle'); },
      bubble() { const pitch = 500 + Math.random() * 700; tone(pitch, pitch * 1.6, 0, 0.09, 0.07); },
      brush() { tone(1500 + Math.random() * 900, 2400, 0, 0.07, 0.035); },
      yip() { tone(520, 980, 0, 0.09, 0.16, 'triangle'); tone(640, 1180, 0.13, 0.11, 0.16, 'triangle'); },
      chime() { [784, 1046.5, 1318.5, 1568].forEach((note, i) => tone(note, note, i * 0.08, 0.5, 0.14)); },
      fanfare() { [523.3, 659.3, 784, 1046.5, 784, 1046.5, 1318.5].forEach((note, i) => tone(note, note, i * 0.13, 0.45, 0.16)); },
      // The steady sounds: 'water', 'air' or null for quiet.
      steady(kind) {
        if (!audio || !hiss) return;
        hissFilter.frequency.setTargetAtTime(kind === 'air' ? 700 : 3000, audio.currentTime, 0.05);
        hiss.gain.setTargetAtTime(kind ? (kind === 'air' ? 0.22 : 0.14) : 0, audio.currentTime, 0.06);
      },
      muted: () => muted,
      toggle() {
        muted = !muted;
        if (output) output.gain.value = muted ? 0 : VOLUME;
        try {
          window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
        } catch (error) {
          // Not remembered; it still works until the page closes.
        }
        return muted;
      },
    };
  }

  return { create };
})();
