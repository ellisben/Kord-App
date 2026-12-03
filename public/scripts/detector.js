////// AUTO CORRELATION PITCH DETECTION //////

// The pitch detection algorithm based on the auto-correlation function (ACF).

// Standard Tuning for Guitar (Can be used for other instruments but I haven't tested it yet) + (Alternative tunings to be added soon)

// Returns the nearest string in the given tuning for a frequency, along with the cents difference.

const MIN_RMS = 0.003; // Silence Cut Off
const PEAK_THRESHOLD_RATIO = 0.3; // Over 50% threshold of first peak

export function detectPitch(buffer, sampleRate, opts = {}) {
  const minFreq = opts.minFreq ?? 60;
  const maxFreq = opts.maxFreq ?? 1500;
  const N = buffer.length;

  // RMS gate
  let sumSq = 0;
  for (let i = 0; i < N; i++) sumSq += buffer[i] * buffer[i];
  const rms = Math.sqrt(sumSq / N);
  if (rms < MIN_RMS) return null;

  const minLag = Math.floor(sampleRate / maxFreq);
  const maxLag = Math.min(Math.floor(sampleRate / minFreq), N - 1);

  // ACF Range
  const r0 = autocorrAt(buffer, 0, N);
  if (r0 === 0) return null;

  let lag = minLag;
  while (
    lag < maxLag &&
    autocorrAt(buffer, lag, N) > autocorrAt(buffer, lag + 1, N)
  )
    lag++;

  // Pick local maximum in ACF range
  let bestLag = -1;
  let bestVal = -Infinity;
  while (lag < maxLag - 1) {
    const a = autocorrAt(buffer, lag - 1, N);
    const b = autocorrAt(buffer, lag, N);
    const c = autocorrAt(buffer, lag + 1, N);
    if (b > a && b >= c && b > bestVal) {
      bestVal = b;
      bestLag = lag;
    }
    lag++;
  }

  if (bestLag < 0 || bestVal / r0 < PEAK_THRESHOLD_RATIO) return null;

  // Parabolic Interpolation
  const a = autocorrAt(buffer, bestLag - 1, N);
  const b = bestVal;
  const c = autocorrAt(buffer, bestLag + 1, N);
  const denom = a - 2 * b + c;
  const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
  const period = bestLag + shift;

  return sampleRate / period;
}

function autocorrAt(buffer, lag, N) {
  let sum = 0;
  for (let i = 0; i < N - lag; i++) sum += buffer[i] * buffer[i + lag];
  return sum;
}

// Convert frequency to MIDI
export function freqToMidi(freq) {
  return 69 + 12 * Math.log2(freq / 440);
}

const NOTE_NAMES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
];

export function freqToNote(freq) {
  const midi = freqToMidi(freq);
  const nearest = Math.round(midi);
  const cents = Math.round((midi - nearest) * 100);
  const noteIndex = ((nearest % 12) + 12) % 12;
  const octave = Math.floor(nearest / 12) - 1;
  return { note: NOTE_NAMES[noteIndex], octave, cents, midi };
}
