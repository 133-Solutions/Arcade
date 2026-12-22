// Evensong's sound, all made on the spot with the Web Audio API: no recordings.
//
// The music is written as it plays. Each sky has its own key, chords, speed and voice, and the
// layers come and go with how well the flock is doing: at first a soft bed of chords, then a bass,
// a harp, a heartbeat, a shaker and at last a choir. The lights the flock gathers are the melody:
// each rings on the next beat of the music, high lights high and low lights low.
// It holds no rules. If the browser has no sound, every call quietly does nothing.

const EvensongSound = (() => {
  const VOLUME = 0.8;
  const KEY = 'evensong.muted';
  const hertz = (note) => 440 * 2 ** ((note - 69) / 12);

  function create(options = {}) {
    let audio = options.context || null;
    let out, room, music, noise, wings, air, rain, crickets;
    let muted = false;
    let sky = null, next = 0, beat = 0, playing = false;
    let level = 1, gathered = 0;
    let lastMote = 0, lastJoin = 0, lastLoss = -1;

    try { muted = window.localStorage.getItem(KEY) === '1'; } catch (error) { /* it just won't be remembered */ }

    function gain(value, to) { const g = audio.createGain(); g.gain.value = value; if (to) g.connect(to); return g; }
    function filter(type, frequency, q, to) { const f = audio.createBiquadFilter(); f.type = type; f.frequency.value = frequency; f.Q.value = q; if (to) f.connect(to); return f; }

    // The room the music plays in: a few seconds of fading echo.
    function echo(seconds, dull) {
      const rate = audio.sampleRate, length = Math.floor(rate * seconds);
      const buffer = audio.createBuffer(2, length, rate);
      for (let c = 0; c < 2; c += 1) {
        const d = buffer.getChannelData(c);
        let soft = 0;
        for (let i = 0; i < length; i += 1) {
          const t = i / length;
          soft += ((Math.random() * 2 - 1) - soft) * (1 - t * dull);
          d[i] = soft * (1 - t) ** 2.6 * Math.min(1, i / (rate * 0.012));
        }
      }
      return buffer;
    }

    function build() {
      const press = audio.createDynamicsCompressor();
      press.threshold.value = -15; press.ratio.value = 5; press.attack.value = 0.004; press.release.value = 0.22;
      out = gain(muted ? 0 : VOLUME, press);
      press.connect(audio.destination);
      const hall = audio.createConvolver();
      hall.buffer = echo(3.4, 0.86);
      const back = gain(0.62, out);
      hall.connect(back);
      room = gain(1, hall);
      music = gain(0, out);
      music.connect(gain(0.55, room));

      const size = audio.sampleRate * 3;
      noise = audio.createBuffer(1, size, audio.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < size; i += 1) data[i] = Math.random() * 2 - 1;

      // The rustle of wings, the wind, and the rain: hiss, shaped, always running, mostly silent.
      const hiss = (type, frequency, q) => {
        const source = audio.createBufferSource();
        source.buffer = noise; source.loop = true;
        const g = gain(0, out), f = filter(type, frequency, q, g);
        source.connect(f);
        source.start(0, Math.random() * 2);
        return { g, f };
      };
      wings = hiss('bandpass', 900, 0.8);
      air = hiss('lowpass', 320, 0.4);
      rain = hiss('highpass', 2600, 0.3);
      // Crickets over the marsh.
      const chirp = audio.createOscillator(), chop = audio.createOscillator(), slow = audio.createOscillator();
      chirp.frequency.value = 4300; chop.frequency.value = 27; slow.frequency.value = 0.9;
      const a = gain(0.5), b = gain(0.5);
      crickets = gain(0, out);
      chop.connect(a.gain); slow.connect(b.gain);
      chirp.connect(a); a.connect(b); b.connect(crickets);
      chirp.start(); chop.start(); slow.start();
    }

    // Starts the sound on a tap or a key, the only time a browser allows it.
    function unlock() {
      try {
        if (!audio) {
          const Context = window.AudioContext || window.webkitAudioContext;
          if (!Context) return;
          audio = new Context();
        }
        if (!out) build();
        if (audio.state !== 'running' && audio.resume) audio.resume().catch(() => {});
      } catch (error) { audio = null; }
    }

    // ---- Instruments ------------------------------------------------------------------------

    function voice(type, frequency, at, attack, hold, fade, peak, to, detune = 0) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = type; o.frequency.setValueAtTime(frequency, at); o.detune.value = detune;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(peak, at + attack);
      g.gain.setValueAtTime(peak, at + attack + hold);
      g.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + fade);
      o.connect(g); g.connect(to);
      o.start(at); o.stop(at + attack + hold + fade + 0.05);
      return o;
    }

    // A struck bell: a pure note with a quick bright edge.
    function bell(note, at, peak, length, to) {
      const f = hertz(note);
      voice('sine', f, at, 0.003, 0, length, peak, to);
      voice('sine', f * 2.001, at, 0.002, 0, length * 0.55, peak * 0.32, to);
      voice('sine', f * 5.03, at, 0.001, 0, 0.09, peak * 0.16, to);
    }
    // A plucked string, for the harp.
    function pluck(note, at, peak, length, to) {
      const f = filter('lowpass', hertz(note) * 5, 0.8, to);
      f.frequency.setValueAtTime(hertz(note) * 6, at);
      f.frequency.exponentialRampToValueAtTime(hertz(note) * 1.2, at + length * 0.7);
      voice('triangle', hertz(note), at, 0.004, 0, length, peak, f);
      voice('sawtooth', hertz(note), at, 0.004, 0, length * 0.5, peak * 0.16, f, 4);
    }
    function whoosh(at, from, to, length, peak, q = 1.2) {
      const s = audio.createBufferSource(), g = audio.createGain();
      s.buffer = noise; s.loop = true;
      const f = filter('bandpass', from, q, g);
      f.frequency.setValueAtTime(from, at);
      f.frequency.exponentialRampToValueAtTime(to, at + length);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(peak, at + length * 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, at + length);
      s.connect(f); g.connect(out); g.connect(gain(0.4, room));
      s.start(at, Math.random() * 1.5); s.stop(at + length + 0.05);
    }
    function thump(at, from, to, length, peak) {
      const o = voice('sine', from, at, 0.003, 0, length, peak, out);
      o.frequency.exponentialRampToValueAtTime(to, at + length * 0.6);
    }
    // Voices singing "ah".
    function choir(note, at, length, peak, to) {
      const mix = gain(1);
      for (const [f, q, k] of [[700, 7, 1], [1150, 9, 0.55], [2700, 10, 0.2]]) { const form = filter('bandpass', f, q, gain(k * 3, to)); mix.connect(form); }
      const shake = audio.createOscillator(), depth = gain(9);
      shake.frequency.value = 5.1; shake.connect(depth); shake.start(at); shake.stop(at + length + 1.4);
      for (const detune of [-9, 0, 8]) { const o = voice('sawtooth', hertz(note), at, length * 0.35, length * 0.45, length * 0.4 + 0.5, peak, mix, detune); depth.connect(o.detune); }
    }

    function pad(kind, notes, at, length) {
      const f = filter('lowpass', kind === 'dark' ? 520 : 900 + level * 170, 0.5, music);
      f.frequency.linearRampToValueAtTime((kind === 'dark' ? 520 : 900 + level * 170) * 1.35, at + length * 0.5);
      notes.forEach((note, i) => {
        const p = 0.040 - i * 0.004;
        if (kind === 'glass') {
          voice('sine', hertz(note + 12), at, length * 0.3, length * 0.55, length * 0.6, p * 1.25, f);
          voice('triangle', hertz(note), at, length * 0.25, length * 0.6, length * 0.6, p * 1.1, f, 5);
          voice('triangle', hertz(note), at, length * 0.25, length * 0.6, length * 0.6, p * 0.9, f, -6);
        } else {
          voice('sawtooth', hertz(note), at, length * 0.28, length * 0.58, length * 0.6, p * 0.8, f, 7);
          voice('sawtooth', hertz(note), at, length * 0.28, length * 0.58, length * 0.6, p * 0.8, f, -7);
          voice('sine', hertz(note), at, length * 0.2, length * 0.5, length * 0.6, p * 1.2, f);
        }
      });
    }

    // ---- The band ----------------------------------------------------------------------------

    const HARP = [0, 2, 1, 3, 2, 1, 3, 2];
    function chordAt(step) { return sky.music.chords[Math.floor(step / 32) % 4]; } // two bars each

    function compose(step, at, sixteenth) {
      const { root, pad: kind } = sky.music;
      const chord = chordAt(step);
      const inBar = step % 16;
      if (step % 32 === 0) pad(kind, chord.map((n) => root + 12 + n), at, sixteenth * 32);
      if (level >= 2 && (inBar === 0 || inBar === 10)) {
        const n = hertz(root - 12 + chord[0] + (root > 47 ? 0 : 12));
        voice('triangle', n * 2, at, 0.012, 0.12, sixteenth * 7, 0.10, music); // an octave up as well, for a phone's small speaker
        voice('sine', n, at, 0.012, 0.12, sixteenth * 7, 0.12, music);
      }
      if (level >= 3 && step % (level >= 5 ? 1 : 2) === 0) {
        const k = Math.floor(step / (level >= 5 ? 1 : 2)) % 8;
        pluck(root + 24 + chord[HARP[k]] + (k === 6 && level >= 6 ? 12 : 0), at, 0.030 + (step % 4 === 0 ? 0.014 : 0), 0.65, music);
      }
      if (level >= 4 && step % 8 === 0) thump(at, 105, 46, 0.24, 0.20);
      if (level >= 5 && step % 2 === 0) {
        const s = audio.createBufferSource(), g = audio.createGain();
        s.buffer = noise;
        const f = filter('highpass', 6800, 0.6, g);
        g.gain.setValueAtTime(step % 8 === 4 ? 0.045 : 0.018, at);
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.06);
        s.connect(f); g.connect(music);
        s.start(at, Math.random() * 2); s.stop(at + 0.08);
      }
      if (level >= 6 && step % 32 === 0) for (const n of [0, 2, 3]) choir(root + 24 + chord[n], at, sixteenth * 30, 0.010 + (level - 6) * 0.003, music);
    }

    // The note a light rings: the higher it is in the sky, the higher the note.
    function noteAt(y) {
      const { root, scale } = sky.music;
      const step = Math.max(0, Math.min(17, Math.round((y - 2) * 0.95)));
      return root + 24 + scale[step % scale.length] + 12 * Math.floor(step / scale.length);
    }

    function nextStep() { // the time of the next sixteenth, so everything the player does lands in time
      const sixteenth = 15 / sky.bpm;
      let at = next;
      while (at - sixteenth > audio.currentTime + 0.01) at -= sixteenth;
      return Math.max(at, audio.currentTime);
    }

    // Once a frame: writes the music a little way ahead, and moves the wind and the wings.
    function update(state) {
      if (!audio || !out || !sky) return;
      const now = audio.currentTime;
      if (playing) {
        const sixteenth = 15 / sky.bpm;
        if (next < now - 0.5) next = now + 0.05; // the phone was asleep
        while (next < now + 0.16) { compose(beat, next, sixteenth); beat += 1; next += sixteenth; }
      }
      if (!state) return;
      level = state.multiplier;
      const ease = (g, v, t = 0.12) => g.setTargetAtTime(v, now, t);
      const many = Math.min(1, Math.cbrt(state.count) / 14);
      gathered += (state.gather - gathered) * 0.2;
      ease(wings.g.gain, (0.012 + 0.16 * state.rush) * (0.35 + many));
      ease(wings.f.frequency, 620 + 1500 * state.rush + 500 * gathered);
      ease(air.g.gain, sky.id === 'coast' ? 0.30 : sky.id === 'dawn' || sky.id === 'frost' ? 0.13 : 0.055, 0.6);
      ease(air.f.frequency, 260 + 140 * Math.sin(now * 0.4) + (sky.id === 'coast' ? 150 : 0), 0.4);
      ease(rain.g.gain, sky.id === 'coast' ? 0.028 : 0, 0.8);
      ease(crickets.gain, sky.id === 'marsh' ? 0.009 : 0, 1);
    }

    function start(nextSky) {
      unlock();
      if (!audio) return;
      const same = sky === nextSky && playing;
      sky = nextSky;
      if (!same) { beat = 0; next = audio.currentTime + 0.12; }
      playing = true;
      music.gain.setTargetAtTime(1, audio.currentTime, 0.4);
    }
    // Moves to another sky's music at the next chord, for the long night.
    function change(nextSky) {
      if (!audio || !sky || sky === nextSky) return;
      sky = nextSky;
      beat = 0;
    }
    function hush(low = 0) { if (audio && out) music.gain.setTargetAtTime(low, audio.currentTime, 0.35); if (low === 0) playing = false; }

    // ---- What happened ------------------------------------------------------------------------

    function play(event) {
      if (!audio || !out || !sky) return;
      const now = audio.currentTime;
      try {
        switch (event.type) {
          case 'mote': {
            let at = nextStep();
            if (at <= lastMote + 0.01) at = lastMote + 7.5 / sky.bpm; // never two at once: a run instead
            if (at > now + 0.5) return;
            lastMote = at;
            const note = noteAt(event.y);
            bell(note, at, event.big ? 0.13 : 0.075, event.big ? 1.6 : 0.8, out);
            bell(note, at, 0.05, 1.2, room);
            if (event.big) for (const n of [4, 7, 12]) bell(note + n, at + n * 0.012, 0.06, 1.4, room);
            break;
          }
          case 'join':
            if (now - lastJoin < 0.07) return;
            lastJoin = now;
            for (let i = 0; i < Math.min(3, event.count); i += 1) {
              const f = 2500 + Math.random() * 1900, at = now + i * 0.05 + Math.random() * 0.03;
              const o = voice('sine', f, at, 0.006, 0.01, 0.07, 0.022, out);
              o.frequency.exponentialRampToValueAtTime(f * (Math.random() < 0.5 ? 1.35 : 0.75), at + 0.07);
            }
            if (event.all) { const at = nextStep(); [0, 1, 2].forEach((i) => bell(noteAt(6 + i * 2.2), at + i * 0.07, 0.045, 0.9, room)); }
            break;
          case 'gather': whoosh(now, 380, 1300, 0.34, 0.085); break;
          case 'bloom': {
            whoosh(now, 1700, 320, 0.45 + event.charge * 0.35, 0.10 + event.charge * 0.13, 0.8);
            if (event.charge > 0.4) { const at = nextStep(), c = chordAt(beat); c.forEach((n, i) => pluck(sky.music.root + 24 + n, at + i * 0.035, 0.05 * event.charge, 1.3, room)); }
            break;
          }
          case 'ring': {
            const at = nextStep(), c = chordAt(beat), n = sky.music.root + 24;
            [c[0], c[2], c[3], c[0] + 24].slice(0, event.whole ? 4 : 2).forEach((v, i) => { bell(n + v, at + i * 0.06, 0.085, 1.7, out); bell(n + v, at + i * 0.06, 0.07, 2, room); });
            if (event.whole) thump(at, 130, 55, 0.35, 0.22);
            break;
          }
          case 'ringMissed': bell(sky.music.root + 24, now, 0.03, 0.5, room); break;
          case 'feather': [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => { bell(sky.music.root + 24 + n, now + i * 0.075, 0.08, 1.6, out); bell(sky.music.root + 24 + n, now + i * 0.075, 0.07, 2.4, room); }); break;
          case 'falcon': // its cry, falling, twice
            for (let i = 0; i < 3; i += 1) {
              const at = now + i * 0.24, band = filter('bandpass', 2500, 2.5, gain(0.75, out));
              band.connect(gain(0.9, room));
              const o = voice('sawtooth', 2350, at, 0.02, 0.08, 0.13, 0.085, band);
              o.frequency.linearRampToValueAtTime(2650, at + 0.05); o.frequency.exponentialRampToValueAtTime(1700, at + 0.22);
            }
            thump(now, 74, 62, 0.9, 0.22);
            break;
          case 'stoop': whoosh(now, 420, 3000, 0.85, 0.26, 3); break;
          case 'baffle': {
            thump(now, 150, 40, 0.5, 0.42);
            whoosh(now, 2400, 300, 0.7, 0.2, 0.7);
            const c = chordAt(beat), n = sky.music.root + 24;
            const run = [...c, ...c.map((v) => v + 12)];
            run.slice(0, event.perfect ? 8 : 4).forEach((v, i) => { bell(n + v, now + 0.04 + i * 0.05, 0.075, 1.4, out); bell(n + v, now + 0.04 + i * 0.05, 0.05, 2, room); });
            break;
          }
          case 'loss':
            if (now - lastLoss < 0.12) return;
            lastLoss = now;
            thump(now, 175, 52, 0.28, 0.28 + Math.min(0.22, event.count * 0.01));
            whoosh(now, 1500, 420, 0.4, 0.17, 0.7);
            voice('triangle', hertz(sky.music.root + 13), now, 0.01, 0.02, 0.35, 0.05, room);
            break;
          case 'thunder': {
            whoosh(now, 3200, 180, 0.35, 0.4, 0.4);
            const s = audio.createBufferSource(), g = audio.createGain();
            s.buffer = noise; s.loop = true;
            const f = filter('lowpass', 420, 0.5, g);
            f.frequency.exponentialRampToValueAtTime(70, now + 2.6);
            g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(0.75, now + 0.04); g.gain.setTargetAtTime(0.0001, now + 0.12, 0.62);
            s.connect(f); g.connect(out); s.start(now); s.stop(now + 3.6);
            break;
          }
          case 'figure': {
            const n = sky.music.root + 12, c = sky.music.chords[0];
            [...c, ...c.map((v) => v + 12), ...c.map((v) => v + 24)].forEach((v, i) => { bell(n + v, now + 0.3 + i * 0.13, 0.07, 2.6, room); pluck(n + v, now + 0.3 + i * 0.13, 0.05, 1.8, out); });
            for (const v of [c[0], c[1], c[2]]) choir(n + 12 + v, now + 0.5, 5.2, 0.016, music);
            break;
          }
          case 'home': [0, 4, 7, 12].forEach((v, i) => bell(sky.music.root + 24 + (sky.music.scale.includes(3) && v === 4 ? 3 : v), now + i * 0.11, 0.08, 2.2, room)); break;
          case 'lost': [12, 10, 7, 3, 0].forEach((v, i) => pluck(sky.music.root + 12 + v, now + i * 0.22, 0.10, 1.8, room)); break;
          default: break;
        }
      } catch (error) { /* a sound that can't play is just silence */ }
    }

    function mute(on) {
      muted = on;
      try { window.localStorage.setItem(KEY, on ? '1' : '0'); } catch (error) { /* it lasts until the page closes */ }
      if (audio && out) out.gain.setTargetAtTime(on ? 0 : VOLUME, audio.currentTime, 0.05);
    }
    function rest() { if (audio && audio.suspend) audio.suspend().catch(() => {}); }
    function wake() { if (audio && audio.resume) audio.resume().catch(() => {}); }

    return { unlock, start, change, hush, update, play, mute, rest, wake, isMuted: () => muted, playing: () => sky };
  }

  return { create };
})();

if (typeof module !== 'undefined') module.exports = EvensongSound;
