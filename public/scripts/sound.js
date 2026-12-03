//////////// SOUND //////////////

// Plays a chord by synthesizing the sound of plucked strings using the Karplus-Strong algorithm.
// Repo (https://github.com/ShiyangWang929/karplus-strong-synth)

const OPEN_HZ = [82.407, 110, 146.832, 195.998, 246.942, 329.628]; // Standard tuning (EADGBE)
const STRUM_SECONDS = 0.028; // the gap between one string and the next, so it sounds strummed
const RING_SECONDS = 2.4; // how long one chord sample lasts
const DECAY_SECONDS = 2.2; // how long a string takes to silence

// Pluck Function (fills the output buffer, starting at the given index, with a plucked string of the given frequency and gain)
function pluck(out, start, freq, sampleRate, random, gain) {
  const cycle = sampleRate / freq;
  const whole = Math.max(2, Math.floor(cycle - 1)); 
  const rest = cycle - 0.5 - whole;
  const c = (1 - rest) / (1 + rest);
  const line = new Float32Array(whole);
  let soft = 0;
  for (let k = 0; k < whole; k++) {
    soft = 0.6 * (random() * 2 - 1) + 0.4 * soft;
    line[k] = soft;
  }
  // The Karplus-Strong algorithm
  const loss = Math.exp(-6.9078 / (freq * DECAY_SECONDS)); // Loss per sample
  let p = 0,
    prevX = 0,
    prevLow = 0,
    prevY = 0;
  for (let n = start; n < out.length; n++) {
    const x = line[p];
    out[n] += x * gain;
    const low = loss * 0.5 * (x + prevX); // Avceraging filter
    prevX = x;
    const y = c * low + prevLow - c * prevY; // All-pass filter
    prevLow = low;
    prevY = y;
    line[p] = y;
    p = (p + 1) % whole;
  }
}

// Frets (6 total, either muted, open or fretted)
export function synthChord(frets, sampleRate, rnd) {
  const random = rnd || Math.random;
  const out = new Float32Array(Math.round(sampleRate * RING_SECONDS));
  let order = 0;
  frets.forEach(function (fret, i) {
    if (fret < 0) return;
    const start = Math.round(sampleRate * STRUM_SECONDS * order++);
    pluck(
      out,
      start,
      OPEN_HZ[i] * Math.pow(2, fret / 12),
      sampleRate,
      random,
      0.85 + 0.15 * random(),
    );
  });
  let peak = 0;
  for (let n = 0; n < out.length; n++)
    if (Math.abs(out[n]) > peak) peak = Math.abs(out[n]);
  const scale = peak > 0 ? 0.8 / peak : 1;
  const fadeIn = Math.round(sampleRate * 0.003),
    fadeOut = Math.round(sampleRate * 0.25);
  for (let n = 0; n < out.length; n++) {
    let g = scale;
    if (n < fadeIn) g *= n / fadeIn; // no click at the start
    if (n > out.length - fadeOut) g *= (out.length - n) / fadeOut; // no click at the end
    out[n] *= g;
  }
  return out;
}

// Plays the chord by synthesizing it and sending it to the audio output
export function createPlayer(hooks) {
  hooks = hooks || {};
  let audio = null;
  let master = null;
  let sources = [];
  let timers = [];
  const cache = {};

  // Returns the AudioContext, creating if necessary
  function context() {
    if (!audio) {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      master = audio.createGain();
      master.gain.value = 0.9;
      master.connect(audio.destination);
    }
    if (audio.state === "suspended") audio.resume();
    return audio;
  }

  // Returns a buffer for the given frets, creating if necessary
  function bufferFor(frets) {
    const id = frets.join(",") + "@" + audio.sampleRate;
    if (!cache[id]) {
      const data = synthChord(frets, audio.sampleRate);
      const buffer = audio.createBuffer(1, data.length, audio.sampleRate);
      buffer.getChannelData(0).set(data);
      cache[id] = buffer;
    }
    return cache[id];
  }

  // True or false if sound is playing
  function isPlaying() {
    return sources.length > 0;
  }

  // Stop all sound
  function stop() {
    const was = isPlaying();
    sources.forEach(function (s) {
      try {
        s.stop();
      } catch (e) {
      }
    });
    timers.forEach(clearTimeout);
    sources = [];
    timers = [];
    if (was && hooks.onEnd) hooks.onEnd();
  }

  // Array of frets, second gap between each chord
  function play(list, gap) {
    stop();
    if (!list.length) return 0;
    const ctx = context();
    const begin = ctx.currentTime + 0.05;
    const step = gap || 0;
    list.forEach(function (frets, i) {
      const source = ctx.createBufferSource();
      source.buffer = bufferFor(frets);
      source.connect(master);
      source.start(begin + i * step);
      sources.push(source);
      if (hooks.onStep)
        timers.push(
          setTimeout(
            function () {
              hooks.onStep(i);
            },
            50 + i * step * 1000,
          ),
        );
    });
    const ms = ((list.length - 1) * step + RING_SECONDS) * 1000;
    if (hooks.onStart) hooks.onStart(ms + 400);
    timers.push(
      setTimeout(function () {
        sources = [];
        timers = [];
        if (hooks.onEnd) hooks.onEnd();
      }, ms),
    );
    return ms;
  }

  return { play: play, stop: stop, isPlaying: isPlaying };
}
