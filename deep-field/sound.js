// Deep Field's sounds, all made on the spot with the Web Audio API, so there are no audio files:
// the thump of a flipper, a pulsar's pop, chimes for targets and lanes, a whoosh round the comet
// loop, little tunes for missions and ranks, and a low hum of space under it all.
// It holds no rules: the main file tells it what happened.
// If the browser has no audio, or refuses it, every call quietly does nothing.

const DeepFieldSound = (() => {
  const VOLUME = 0.55;
  const STORAGE_KEY = 'deepfield.muted';
  // The notes the chimes are picked from, so whatever rings together sounds in tune.
  const SCALE = [392, 440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5];

  function create() {
    let audio = null; // the AudioContext, made on the first tap
    let output = null;
    let noise = null; // a second of hiss, reused for every thump and whoosh
    let hum = null;
    let muted = false;
    const last = {}; // when each kind of sound last played, to stop a rattle becoming a roar

    try {
      muted = window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch (error) {
      // Private browsing can refuse storage; the choice just won't be remembered.
    }

    // Starts the audio on a tap or a key, which is the only time a browser allows it.
    function unlock() {
      try {
        if (!audio) {
          const Context = window.AudioContext || window.webkitAudioContext;
          if (!Context) return;
          audio = new Context();
          const squeeze = audio.createDynamicsCompressor();
          squeeze.threshold.value = -16;
          squeeze.ratio.value = 6;
          output = audio.createGain();
          output.gain.value = muted ? 0 : VOLUME;
          output.connect(squeeze).connect(audio.destination);
          const length = audio.sampleRate;
          noise = audio.createBuffer(1, length, audio.sampleRate);
          const data = noise.getChannelData(0);
          for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
        }
        if (audio.state === 'suspended') audio.resume();
      } catch (error) {
        audio = null;
      }
    }

    // One note. `slide` is the pitch it glides to by the end.
    function tone(frequency, start, length, peak, type = 'sine', slide = 0) {
      if (!audio) return;
      try {
        const at = audio.currentTime + start;
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(frequency, at);
        if (slide) oscillator.frequency.exponentialRampToValueAtTime(slide, at + length);
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(peak, at + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
        oscillator.connect(gain).connect(output);
        oscillator.start(at);
        oscillator.stop(at + length + 0.03);
      } catch (error) {
        // A sound that can't be made is skipped.
      }
    }

    // A burst of hiss through a filter: thumps, snaps and whooshes.
    function hiss(start, length, peak, kind, from, to = 0) {
      if (!audio) return;
      try {
        const at = audio.currentTime + start;
        const source = audio.createBufferSource();
        source.buffer = noise;
        source.loop = true;
        const filter = audio.createBiquadFilter();
        filter.type = kind;
        filter.frequency.setValueAtTime(from, at);
        if (to) filter.frequency.exponentialRampToValueAtTime(to, at + length);
        filter.Q.value = kind === 'bandpass' ? 1.2 : 0.7;
        const gain = audio.createGain();
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(peak, at + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
        source.connect(filter).connect(gain).connect(output);
        source.start(at, Math.random() * 0.5);
        source.stop(at + length + 0.03);
      } catch (error) {
        // Skipped.
      }
    }

    function tune(notes, gap, length, peak, type = 'triangle') {
      notes.forEach((note, i) => tone(note, i * gap, length, peak, type));
    }

    // True if this kind of sound may play now; it may not play again for `gap` seconds.
    function ready(kind, gap) {
      if (!audio) return false;
      const now = audio.currentTime;
      if (last[kind] !== undefined && now - last[kind] < gap) return false;
      last[kind] = now;
      return true;
    }

    // The hum of space: two low notes a hair apart, slowly breathing. It runs while a game does.
    function startHum() {
      if (!audio || hum) return;
      try {
        const gain = audio.createGain();
        gain.gain.value = 0.0001;
        gain.gain.exponentialRampToValueAtTime(0.05, audio.currentTime + 3);
        const filter = audio.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 420;
        const breath = audio.createOscillator();
        breath.frequency.value = 0.07;
        const depth = audio.createGain();
        depth.gain.value = 160;
        breath.connect(depth).connect(filter.frequency);
        const voices = [65.4, 65.9, 98, 130.4].map((frequency, i) => {
          const voice = audio.createOscillator();
          voice.type = i < 2 ? 'sawtooth' : 'triangle';
          voice.frequency.value = frequency;
          voice.connect(filter);
          voice.start();
          return voice;
        });
        filter.connect(gain).connect(output);
        breath.start();
        hum = { gain, voices, breath };
      } catch (error) {
        hum = null;
      }
    }

    function stopHum() {
      if (!audio || !hum) return;
      try {
        const ending = hum;
        hum = null;
        ending.gain.gain.cancelScheduledValues(audio.currentTime);
        ending.gain.gain.setValueAtTime(ending.gain.gain.value, audio.currentTime);
        ending.gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 1.2);
        for (const voice of [...ending.voices, ending.breath]) voice.stop(audio.currentTime + 1.3);
      } catch (error) {
        hum = null;
      }
    }

    // Plays the sound for something that happened in the game. `event` is one of the rules' events.
    function play(event) {
      if (!audio || muted) return;
      switch (event.type) {
        case 'flipper':
          if (event.up) {
            hiss(0, 0.05, 0.5, 'lowpass', 1400, 300);
            tone(120, 0, 0.07, 0.5, 'sine', 62);
          } else {
            hiss(0, 0.03, 0.14, 'lowpass', 700);
          }
          break;
        case 'knock':
          if (ready('knock', 0.05)) {
            const loud = Math.min(0.3, event.speed / 5000);
            hiss(0, 0.035, loud, 'bandpass', event.on === 'flipper' ? 900 : 1800);
            tone(event.on === 'ball' ? 2400 : 190, 0, 0.04, loud * 0.6, 'triangle');
          }
          break;
        case 'bumper':
          tone(560, 0, 0.11, 0.42, 'square', 170);
          hiss(0, 0.05, 0.3, 'highpass', 2400);
          tone(SCALE[2 + event.index * 2], 0.01, 0.3, 0.16, 'sine');
          break;
        case 'sling':
          hiss(0, 0.05, 0.4, 'bandpass', 2600);
          tone(310, 0, 0.07, 0.3, 'sawtooth', 140);
          break;
        case 'drop':
          tone(230, 0, 0.12, 0.45, 'triangle', 105);
          hiss(0, 0.06, 0.3, 'lowpass', 900);
          tone(SCALE[5 - event.index], 0.02, 0.22, 0.14, 'sine');
          break;
        case 'dropsDone':
          tune([523.25, 659.25, 783.99, 1046.5], 0.07, 0.25, 0.22);
          break;
        case 'dropsUp':
          hiss(0, 0.08, 0.2, 'lowpass', 500);
          break;
        case 'standup':
          tone(SCALE[6 + event.index], 0, 0.26, 0.3, 'triangle');
          break;
        case 'standupsDone':
          tune([880, 1108.7, 1318.5], 0.06, 0.3, 0.22);
          break;
        case 'lane':
          tone(event.fresh ? SCALE[7 + event.index] : 880, 0, event.fresh ? 0.22 : 0.08, event.fresh ? 0.26 : 0.12, 'sine');
          break;
        case 'lanesDone':
          tune([659.25, 783.99, 987.77, 1318.5, 1568], 0.06, 0.3, 0.22);
          break;
        case 'skill':
          tune([1046.5, 1318.5, 1568, 2093, 2637], 0.05, 0.35, 0.2, 'sine');
          break;
        case 'spin':
          if (ready('spin', 0.03)) {
            tone(1500 + Math.random() * 300, 0, 0.03, 0.16, 'square');
          }
          break;
        case 'loop':
          hiss(0, 0.5, 0.35, 'bandpass', 500, 3200);
          tune([587.33, 880, 1174.66], 0.09, 0.3, 0.2);
          break;
        case 'rampEnter':
          hiss(0, 0.45, 0.28, 'bandpass', 700, 2600);
          tone(260, 0, 0.45, 0.2, 'sawtooth', 780);
          break;
        case 'rampBack':
          tone(500, 0, 0.3, 0.16, 'sawtooth', 180);
          break;
        case 'rampDone':
          tune([783.99, 1046.5, 1318.5].map((note) => note * (1 + Math.min(4, event.combo - 1) * 0.06)), 0.07, 0.3, 0.24);
          break;
        case 'saucerIn':
          tone(660, 0, 0.3, 0.3, 'sine', 200);
          hiss(0, 0.08, 0.2, 'lowpass', 600);
          break;
        case 'saucerOut':
          tone(180, 0, 0.14, 0.4, 'square', 620);
          hiss(0, 0.06, 0.3, 'highpass', 1800);
          break;
        case 'launch':
          hiss(0, 0.16, 0.4, 'bandpass', 500, 1800);
          tone(90, 0, 0.2, 0.4, 'sawtooth', 240 + event.power * 220);
          break;
        case 'kickback':
          tone(160, 0, 0.25, 0.42, 'sawtooth', 1200);
          hiss(0, 0.12, 0.3, 'highpass', 1500);
          break;
        case 'inlane':
          tone(1318.5, 0, 0.06, 0.1, 'sine');
          break;
        case 'outlane':
          tone(220, 0, 0.3, 0.25, 'sawtooth', 110);
          break;
        case 'drain':
          tune([392, 329.63, 261.63, 196], 0.12, 0.3, 0.26, 'triangle');
          break;
        case 'saved':
          tune([523.25, 783.99, 1046.5], 0.08, 0.22, 0.24);
          break;
        case 'missionStart':
          tune([392, 523.25, 659.25, 783.99], 0.1, 0.35, 0.26);
          tone(196, 0, 0.6, 0.2, 'sawtooth');
          break;
        case 'missionStep':
          if (!event.done && ready('step', 0.08)) tone(1174.66, 0, 0.12, 0.16, 'triangle');
          break;
        case 'missionDone':
          tune([523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5, 1568], 0.1, 0.4, 0.26);
          tune([261.63, 329.63, 392], 0.4, 0.7, 0.16, 'sawtooth');
          hiss(0.7, 0.8, 0.14, 'highpass', 5000);
          break;
        case 'rankUp':
          tune([440, 554.37, 659.25, 880, 1108.7, 1318.5, 1760], 0.09, 0.5, 0.24, 'triangle');
          break;
        case 'extraBall':
          tune([783.99, 987.77, 1174.66, 1568, 1174.66, 1568, 1975.5], 0.08, 0.3, 0.26, 'square');
          break;
        case 'multiball':
          tune([392, 392, 523.25, 392, 523.25, 659.25, 783.99], 0.09, 0.3, 0.24, 'square');
          break;
        case 'gate':
          hiss(0, 0.5, 0.3, 'bandpass', 3000, 300);
          tone(880, 0, 0.5, 0.2, 'sine', 110);
          break;
        case 'gateOut':
          hiss(0, 0.3, 0.26, 'bandpass', 300, 2600);
          tone(110, 0, 0.3, 0.2, 'sine', 880);
          break;
        case 'star':
          tone(SCALE[4 + event.index * 2], 0, 0.3, 0.2, 'sine');
          break;
        case 'starsDone':
          tune([1046.5, 1318.5, 1568, 2093], 0.07, 0.4, 0.2, 'sine');
          break;
        case 'cell':
          if (ready('cell', 0.05)) tone(1568, 0, 0.05, 0.1, 'sine');
          break;
        case 'post':
          tone(196, 0, 0.18, 0.4, 'square', 392);
          hiss(0, 0.06, 0.3, 'lowpass', 800);
          break;
        case 'discovery':
          tune([659.25, 987.77, 1318.5], 0.1, 0.4, 0.22, 'sine');
          break;
        case 'lensOn':
          tone(220, 0, 1.2, 0.2, 'sine', 880);
          break;
        case 'lensCaught':
          tune([440, 659.25, 880, 1318.5, 1760], 0.08, 0.5, 0.24, 'sine');
          break;
        case 'missionLost':
          tune([392, 311.13, 233.08], 0.16, 0.4, 0.22, 'sawtooth');
          break;
        case 'nudge':
          hiss(0, 0.09, 0.4, 'lowpass', 260);
          break;
        case 'tiltWarning':
          tone(150, 0, 0.3, 0.4, 'sawtooth', 140);
          tone(150, 0.36, 0.3, 0.4, 'sawtooth', 140);
          break;
        case 'tilt':
          tone(110, 0, 1.1, 0.5, 'sawtooth', 55);
          break;
        case 'ballOver':
          if (event.bonus > 0) tune([523.25, 587.33, 659.25, 783.99, 880, 1046.5], 0.11, 0.16, 0.18, 'square');
          break;
        case 'shootAgain':
          tune([783.99, 1046.5], 0.12, 0.3, 0.24);
          break;
        case 'gameOver':
          tune([523.25, 493.88, 440, 392, 329.63, 261.63], 0.2, 0.6, 0.24, 'triangle');
          break;
        default:
      }
    }

    function toggle() {
      muted = !muted;
      if (output) output.gain.value = muted ? 0 : VOLUME;
      try {
        window.localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
      } catch (error) {
        // Not remembered.
      }
      return muted;
    }

    return { unlock, play, toggle, startHum, stopHum, isMuted: () => muted };
  }

  return { create };
})();

if (typeof module !== 'undefined') {
  module.exports = DeepFieldSound;
}
