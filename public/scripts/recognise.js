//////////// CHORD RECOGNISER ////////////

// Picks the loudest peaks in the spectrum, puts them into 12 note names (chromagram, see my project docs)
// Compares the profile with a template of every chord, in the chord database. 
// Best match is picked, close second is also returned. This is where the manual correction feature comes in. 

//chord types that can be recognised:
export const RECOGNISED = ["", "m", "7", "m7", "maj7", "sus2", "sus4"];

// Recogniser Settings
export const settings = {
  lowHz: 70, // As low as possible, for the bass note
  highHz: 800, // Ignore higher frequencies, not possible on a guitar
  peakRatio: 0.06, // Ignore peaks too quiet
  centLimit: 0.4, // Ignore peaks that are too far out of tune
  compress: 0.35,
  rollFrom: 330,
  rollOff: 3,
  harmonicNeed: 0.15, // Need a louder lower peak to consider this one a note
  harmonicGain: 0.25, // If peak is too close to a louder peak, reduce its weight
  bassBonus: 0.1, // For chords with the bass note as its root
  seventh: 0.6, // How much a 7th matters when matching a chord
};

// how much each note of a chord matters when matching (semitones above the root)
function template(suffix) {
  const s = settings.seventh;
  return {
    "": { 0: 1, 4: 0.9, 7: 0.7 },
    m: { 0: 1, 3: 0.9, 7: 0.7 },
    7: { 0: 1, 4: 0.9, 7: 0.6, 10: s },
    m7: { 0: 1, 3: 0.9, 7: 0.6, 10: s },
    maj7: { 0: 1, 4: 0.9, 7: 0.6, 11: s },
    sus2: { 0: 1, 2: 0.9, 7: 0.7 },
    sus4: { 0: 1, 5: 0.9, 7: 0.7 },
  }[suffix];
}

// Chroma from a spectrum in decibels (what AnalyserNode.getFloatFrequencyData returns)
export function chromaFromSpectrum(db, sampleRate, fftSize) {
  const binHz = sampleRate / fftSize;
  const lo = Math.max(2, Math.floor(settings.lowHz / binHz));
  const hi = Math.min(db.length - 2, Math.ceil(settings.highHz / binHz));

  const mag = new Float64Array(hi + 2);
  let loudest = 0;
  for (let i = lo - 1; i <= hi + 1; i++) {
    mag[i] = Math.pow(10, db[i] / 20);
    if (mag[i] > loudest) loudest = mag[i];
  }
  if (loudest <= 0)
    return { chroma: new Float64Array(12), peaks: 0, bassPc: -1 };

  // local peaks, with the frequency refined between bins
  const peaks = [];
  for (let i = lo; i <= hi; i++) {
    if (
      mag[i] > mag[i - 1] &&
      mag[i] >= mag[i + 1] &&
      mag[i] > loudest * settings.peakRatio
    ) {
      const a = db[i - 1],
        b = db[i],
        c = db[i + 1];
      const denom = a - 2 * b + c;
      const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
      peaks.push({ freq: (i + shift) * binHz, mag: mag[i] });
    }
  }

  // the typical distance of the peaks from the nearest note tells us how far out of tune the guitar is
  const midis = peaks.map(function (p) {
    return 69 + 12 * Math.log2(p.freq / 440);
  });
  const devs = midis.map(function (m) {
    return m - Math.round(m);
  });
  const tuning = weightedMedian(
    devs,
    peaks.map(function (p) {
      return p.mag;
    }),
  );

  const chroma = new Float64Array(12);
  let bassPc = -1;
  peaks.forEach(function (p, k) {
    const dev = devs[k] - tuning;
    if (Math.abs(dev) > settings.centLimit) return;
    const pc = ((Math.round(midis[k] - tuning) % 12) + 12) % 12;
    // lower notes carry the chord; peaks that sit on a multiple of a louder lower peak are probably overtones
    let weight =
      Math.pow(p.mag / loudest, settings.compress) *
      (p.freq > settings.rollFrom
        ? Math.pow(settings.rollFrom / p.freq, settings.rollOff)
        : 1);
    for (let j = 0; j < k; j++) {
      const ratio = p.freq / peaks[j].freq;
      const nearest = Math.round(ratio);
      if (
        nearest >= 2 &&
        nearest <= 6 &&
        Math.abs(ratio - nearest) < 0.03 &&
        peaks[j].mag > p.mag * settings.harmonicNeed
      ) {
        weight *= settings.harmonicGain;
        break;
      }
    }
    chroma[pc] += weight;
    if (bassPc < 0 && weight >= 0.35 && p.freq < 400) bassPc = pc; // the lowest clear peak is the bass note
  });
  return { chroma: chroma, peaks: peaks.length, bassPc: bassPc };
}

function weightedMedian(values, weights) {
  if (!values.length) return 0;
  const order = values
    .map(function (v, i) {
      return i;
    })
    .sort(function (a, b) {
      return values[a] - values[b];
    });
  const total = weights.reduce(function (s, w) {
    return s + w;
  }, 0);
  let running = 0;
  for (let i = 0; i < order.length; i++) {
    running += weights[order[i]];
    if (running >= total / 2) return values[order[i]];
  }
  return 0;
}

// Match a chroma profile against every chord template
export function identify(chroma, bassPc) {
  let norm = 0;
  for (let i = 0; i < 12; i++) norm += chroma[i] * chroma[i];
  norm = Math.sqrt(norm);
  if (norm === 0) return null;

  const scores = [];
  RECOGNISED.forEach(function (suffix) {
    const tpl = template(suffix);
    let tplNorm = 0;
    Object.keys(tpl).forEach(function (k) {
      tplNorm += tpl[k] * tpl[k];
    });
    tplNorm = Math.sqrt(tplNorm);
    for (let root = 0; root < 12; root++) {
      let dot = 0;
      Object.keys(tpl).forEach(function (k) {
        dot += tpl[k] * chroma[(root + Number(k)) % 12];
      });
      scores.push({
        pc: root,
        suffix: suffix,
        score:
          dot / (norm * tplNorm) + (root === bassPc ? settings.bassBonus : 0),
      });
    }
  });
  scores.sort(function (a, b) {
    return b.score - a.score;
  });

  // a different chord (not just a different root position of the same notes) as the runner-up
  const best = scores[0];
  const alt = scores.slice(1).find(function (s) {
    return s.pc !== best.pc || s.suffix !== best.suffix;
  });

  let total = 0,
    top = 0,
    topPc = 0;
  for (let i = 0; i < 12; i++) {
    total += chroma[i];
    if (chroma[i] > top) {
      top = chroma[i];
      topPc = i;
    }
  }
  // the best few distinct chords, so the person can pick the right one if the first guess is off
  const ranked = scores.slice(0, 4);
  return {
    best: best,
    alt: alt,
    ranked: ranked,
    margin: best.score - alt.score,
    dominance: top / total,
    topPc: topPc,
  };
}
