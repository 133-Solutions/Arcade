// Sound: the hiss of pouring sand, a click as a mould slides, a chime when one is full and a few
// notes for a cleared level, all made on the spot with the Web Audio API, so there are no audio files.
// It holds no rules: the main file tells it what happened.
// If the browser has no audio, or refuses it, every call quietly does nothing.

const GrainworksSound = (() => {
  const VOLUME = 0.5;
  const STORAGE_KEY = 'grainworks.muted';

  function create() {
    let audio = null; // the AudioContext, made on the first tap
    let output = null;
    let hiss = null; // the gain on a loop of filtered noise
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
          const filter = audio.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.value = 3200;
          filter.Q.value = 0.6;
          hiss = audio.createGain();
          hiss.gain.value = 0;
          source.connect(filter).connect(hiss).connect(output);
          source.start();
        }
        if (audio.state === 'suspended') audio.resume();
      } catch (error) {
        audio = null;
      }
    }

    function tone(frequency, start, length, peak, type = 'sine') {
      if (!audio) return;
      try {
        const at = audio.currentTime + start;
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = type;
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(peak, at + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
        oscillator.connect(gain).connect(output);
        oscillator.start(at);
        oscillator.stop(at + length + 0.02);
      } catch (error) {
        // A sound that can't play is skipped.
      }
    }

    return {
      unlock,
      // How many gates are pouring right now: none is silence.
      pour(gates) {
        if (!audio || !hiss) return;
        const level = gates > 0 ? Math.min(0.2, 0.07 + gates * 0.035) : 0;
        hiss.gain.setTargetAtTime(level, audio.currentTime, 0.06);
      },
      slide() {
        tone(190, 0, 0.06, 0.12, 'triangle');
      },
      filled() {
        tone(880, 0, 0.35, 0.22);
        tone(1318.5, 0.08, 0.45, 0.18);
      },
      won() {
        [523.3, 659.3, 784, 1046.5].forEach((note, i) => tone(note, 0.15 + i * 0.12, 0.5, 0.2));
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
