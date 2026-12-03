///////////// MUSIC THEORY ///////////////

// Contains the theory of chords, keys and progressions. 
// Used by the recogniser and the progression suggester to align logic with music theory.

export const notes = [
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
const flatNotes = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "Gb",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
];

// Scale degrees and their chord qualities. (Major Key)
const scale = [
  { step: 0, suffix: "" }, // I
  { step: 2, suffix: "m" }, // ii
  { step: 4, suffix: "m" }, // iii
  { step: 5, suffix: "" }, // IV
  { step: 7, suffix: "" }, // V
  { step: 9, suffix: "m" }, // vi
  { step: 11, suffix: "dim" }, // vii
];

// Chord qualities are the same as  major, but steps are different for minor keys. (Minor Key)
const ROMAN = { i: 0, ii: 1, iii: 2, iv: 3, v: 4, vi: 5, vii: 6 };
const NUMERALS = [
  "I",
  "bII",
  "II",
  "bIII",
  "III",
  "IV",
  "bV",
  "V",
  "bVI",
  "VI",
  "bVII",
  "VII",
];

const MAJOR_KEY = [
  [0, "M"],
  [2, "m"],
  [4, "m"],
  [5, "M"],
  [7, "M"],
  [9, "m"],
  [11, "d"],
];
const MINOR_KEY = [
  [0, "m"],
  [2, "d"],
  [3, "M"],
  [5, "m"],
  [7, "m"],
  [8, "M"],
  [10, "M"],
];
const MINOR_EXTRA = [
  [7, "M", 0.8],
  [11, "d", 0.5],
]; // the raised 7th of a minor key gives V and vii°
const FLAT_MAJOR = [5, 10, 3, 8, 1];
const FLAT_MINOR = [2, 7, 0, 5, 10, 3];

// Suffix to chord structure
export function classOf(suffix) {
  if (
    suffix === "m" ||
    suffix === "m7" ||
    suffix === "m9" ||
    suffix === "m6" ||
    suffix === "mmaj7"
  )
    return "m";
  if (suffix === "dim" || suffix === "dim7" || suffix === "m7b5") return "d";
  return "M";
}

// Numeral to chord structure
export function chordFromNumeral(rootIndex, numeral) {
  const m =
    /^(b|#)?(vii|vi|iv|v|iii|ii|i)(maj7|maj9|7sus4|7b9|7#9|dim7|°7|aug|add9|sus2|sus4|69|13|dim|°|ø|9|7|6|5)?$/i.exec(
      numeral,
    );
  if (!m) return null;
  const degree = ROMAN[m[2].toLowerCase()];
  const shift = m[1] === "b" ? -1 : m[1] === "#" ? 1 : 0;
  const index = (rootIndex + scale[degree].step + shift + 12) % 12;
  const isUpper = m[2] === m[2].toUpperCase();
  const extra = m[3] ? m[3].toLowerCase() : "";
  let suffix = isUpper ? "" : "m";
  if (extra === "°" || extra === "dim") suffix = "dim";
  else if (extra === "°7" || extra === "dim7") suffix = "dim7";
  else if (extra === "ø") suffix = "m7b5";
  else if (extra === "maj7") suffix = isUpper ? "maj7" : "mmaj7";
  else if (extra === "7" || extra === "9" || extra === "6")
    suffix = isUpper ? extra : "m" + extra;
  else if (extra) suffix = extra;
  return { index: index, suffix: suffix };
}

////////// KEYS ///////////

function makeKey(tonic, mode) {
  const flats =
    mode === "major"
      ? FLAT_MAJOR.indexOf(tonic) !== -1
      : FLAT_MINOR.indexOf(tonic) !== -1;
  const key = {
    tonic: tonic,
    mode: mode,
    frame: mode === "major" ? tonic : (tonic + 3) % 12,
    flats: flats,
  };
  key.name = spell(tonic, key) + (mode === "major" ? " major" : " minor");
  return key;
}

export function spell(pc, key) {
  return (key && key.flats ? flatNotes : notes)[((pc % 12) + 12) % 12];
}

// flat degrees
export function chordName(chord, key) {
  const rel = (chord.pc - key.tonic + 12) % 12;
  const flat = key.flats || [1, 3, 8, 10].indexOf(rel) !== -1;
  return (flat ? flatNotes : notes)[chord.pc] + chord.suffix;
}

// returns the relative major or minor key, e.g. C major to A minor
function relative(key) {
  return key.mode === "major"
    ? makeKey((key.tonic + 9) % 12, "minor")
    : makeKey((key.tonic + 3) % 12, "major");
}

// Scores the chords in the tray against the key, returning 1 or 0. 1 means the chord is in the key, 0 means it isn't.
function scoreKey(tray, tonic, mode) {
  const diatonic = mode === "major" ? MAJOR_KEY : MINOR_KEY;
  let score = 0;
  tray.forEach(function (c, i) {
    const rel = (c.pc - tonic + 12) % 12;
    const cls = classOf(c.suffix);
    let best = 0;
    diatonic.forEach(function (d) {
      if (d[0] === rel) best = Math.max(best, d[1] === cls ? 1 : 0.3);
    });
    if (mode === "minor")
      MINOR_EXTRA.forEach(function (d) {
        if (d[0] === rel && d[1] === cls) best = Math.max(best, d[2]);
      });
    score += best;
    const tonicClass = mode === "major" ? "M" : "m";
    if (rel === 0 && cls === tonicClass) {
      if (i === 0) score += 0.4; // songs usually start on the tonic
      if (i === tray.length - 1) score += 0.25; // ...and loops often end on something else, so this counts for less
    }
    if (rel === 7 && cls === "M") score += 0.25; // a V chord points at the key
  });
  return score;
}

// Returns the best key for the tray of chords, or null if there are no chords. 
export function estimateKey(tray) {
  if (!tray.length) return null;
  let best = null;
  ["major", "minor"].forEach(function (mode) {
    for (let t = 0; t < 12; t++) {
      const s = scoreKey(tray, t, mode);
      if (!best || s > best.score + 1e-9)
        best = { tonic: t, mode: mode, score: s };
    }
  });
  const key = makeKey(best.tonic, best.mode);
  key.alt = relative(key);
  return key;
}

function stateOf(chord, key) {
  return { semi: (chord.pc - key.frame + 12) % 12, cls: classOf(chord.suffix) };
}

function keyOf(state) {
  return state.semi + state.cls;
}

// the Roman numeral of a chord in the key, e.g. V7, vi, IVmaj7
export function numeralFor(chord, key) {
  const rel = (chord.pc - key.tonic + 12) % 12;
  const cls = classOf(chord.suffix);
  const base = cls === "M" ? NUMERALS[rel] : NUMERALS[rel].toLowerCase();
  const ext = { "": "", m: "", dim: "°", m7: "7", m7b5: "ø", dim7: "°7" }[
    chord.suffix
  ];
  return base + (ext !== undefined ? ext : chord.suffix);
}

///////////// PROGRESSIONS /////////////

// Builds a model of chord progressions from the given data

export function buildModel(data) {
  const entries = [];
  function add(genre, numerals, minor) {
    const chords = numerals.map(function (n) {
      return chordFromNumeral(0, n);
    });
    if (
      chords.some(function (c) {
        return !c;
      })
    )
      return;
    const shift = minor ? 3 : 0;
    entries.push({
      genre: genre,
      states: chords.map(function (c) {
        return {
          semi: (c.index - shift + 12) % 12,
          cls: classOf(c.suffix),
          suffix: c.suffix,
        };
      }),
    });
  }
  data.common.forEach(function (p) {
    add("Common", p.numerals, false);
  });
  Object.keys(data.genres).forEach(function (g) {
    data.genres[g].progressions.forEach(function (p) {
      add(g, p.numerals, g === "Minor key");
    });
  });
  (data.pool || []).forEach(function (p) {
    add("Common", p.numerals, false);
  });
  return { entries: entries, genres: Object.keys(data.genres), cache: {} };
}

const DIATONIC = MAJOR_KEY.map(function (d) {
  return d[0] + d[1];
});

// Returns the diatonic chords of the key
// An array is returned, with each chord having a pc and suffic. Tonic then supertonic
const COMMON = DIATONIC.filter(function (k) {
  return k !== "11d";
}).concat(["10M", "8M", "3M", "5m", "2M", "4M", "9M"]);
const ADVENTUROUS = ["Jazz", "Latin & Bossa", "Soul & R&B"];
function allowed(k, genre) {
  return ADVENTUROUS.indexOf(genre) !== -1 || COMMON.indexOf(k) !== -1;
}

// Bumps the weight of a transition
function bump(table, a, b, w) {
  table[a] = table[a] || {};
  table[a][b] = (table[a][b] || 0) + w;
}

// Returns the bi-trigram tables, differ in each genre
function tablesFor(model, genre) {
  const id = genre || "";
  if (model.cache[id]) return model.cache[id];
  const bi = {},
    tri = {},
    real = {};
  model.entries.forEach(function (e) {
    const w = !genre ? 1 : e.genre === genre ? 1 : 0.2;
    const ks = e.states.map(keyOf);
    ks.forEach(function (k, i) {
      const wrap = i === ks.length - 1;
      bump(bi, k, ks[(i + 1) % ks.length], wrap ? w * 0.5 : w); // progressions loop, so the last chord leads back to the first
      bump(real, k, ks[(i + 1) % ks.length], 1); // the same moves without the guesswork below, to tell data from filler
      if (i + 2 < ks.length) bump(tri, k + ">" + ks[i + 1], ks[i + 2], w);
    });
  });
  DIATONIC.forEach(function (a) {
    DIATONIC.forEach(function (b) {
      if (a !== b) bump(bi, a, b, 0.05);
    });
  }); // every chord of the key can follow every other
  model.cache[id] = { bi: bi, tri: tri, real: real };
  return model.cache[id];
}

// Returns the style of the tray of chords, either rich or plain
export function styleOf(tray) {
  const rich = tray.filter(function (c) {
    return (
      ["7", "maj7", "m7", "m7b5", "9", "m9", "maj9"].indexOf(c.suffix) !== -1
    );
  }).length;
  return tray.length && rich >= tray.length / 2 ? "rich" : "plain";
}

// Returns the state of the chord in the key
function stateToChord(k, key, style) {
  const m = /^(\d+)([Mmd])$/.exec(k);
  const semi = Number(m[1]),
    cls = m[2];
  let suffix = cls === "M" ? "" : cls === "m" ? "m" : "dim";
  if (style === "rich")
    suffix =
      cls === "M" ? (semi === 7 ? "7" : "maj7") : cls === "m" ? "m7" : "m7b5";
  return { pc: (key.frame + semi) % 12, suffix: suffix };
}

// Reasons for the chord transition, underneath each svg.
// Suggestions depend on where the user wants the song to go

const REASONS = {
  "7>0": "Resolves home: V pulls strongly back to I.",
  "5>7": "Builds tension: IV leads up to V.",
  "0>5": "Lifts the mood: a step away from home to IV.",
  "0>7": "A bright, open move from I to V.",
  "0>9": "Turns moody: I to vi, the relative minor.",
  "9>5": "A pop classic: vi to IV keeps the mood but lifts it.",
  "5>0": 'A warm, soft resolution (the "amen" cadence).',
  "2>7": "The classic set-up: ii leads straight into V.",
  "7>9": "A surprise: you expect home, but V goes to vi.",
  "9>2": "Keeps the circle of fifths moving, from vi to ii.",
  "9>7": "Moody to bright: vi up to V.",
  "9>0": "vi back to I: moody to home.",
  "4>9": "A gentle step from iii to vi.",
  "4>5": "A gentle step from iii up to IV.",
  "2>5": "ii to IV: a smooth, subtle lift.",
  "0>10": "Borrowed from rock: the flat seventh has a bluesy, open sound.",
  "10>5": "A rock favourite: bVII falls to IV.",
  "10>0": "The anthem resolution: bVII home to I.",
  "8>10": "An epic climb from bVI to bVII.",
  "0>3": "A rock move: the flat third borrowed from the minor key.",
};

// Writing each reason under the chord transition svg
function reasonFor(from, to, model) {
  const known = REASONS[from.semi + ">" + to.semi];
  if (known && from.cls !== "d") return known;
  const genres = {};
  model.entries.forEach(function (e) {
    e.states.forEach(function (s, i) {
      const n = e.states[(i + 1) % e.states.length];
      if (keyOf(s) === keyOf(from) && keyOf(n) === keyOf(to))
        genres[e.genre] = (genres[e.genre] || 0) + 1;
    });
  });
  const top = Object.keys(genres)
    .filter(function (g) {
      return g !== "Common";
    })
    .sort(function (a, b) {
      return genres[b] - genres[a];
    })
    .slice(0, 2);
  return top.length
    ? "Often heard in " + top.join(" and ") + "."
    : "A smooth, common move.";
}

// Returns the likelihood of a chord in the key (very common, common, less common)
function likelihood(score, best) {
  const r = score / best;
  return r >= 0.7 ? "very common" : r >= 0.3 ? "common" : "less common";
}

function describe(k, key, style, model, from, extra) {
  const chord = stateToChord(k, key, style);
  const state = { semi: Number(/^\d+/.exec(k)[0]), cls: k.slice(-1) };
  return Object.assign(
    chord,
    {
      name: chordName(chord, key),
      numeral: numeralFor(chord, key),
      reason: from ? reasonFor(from, state, model) : "",
      state: k,
    },
    extra || {},
  );
}

///////////// SUGGESTIONS /////////////

// Suggests chord that could follow the last chord in the tray.
// Dependent on the key, chord type selected and genre

export function chorusChords(model, key, tray, index, opts) {
  opts = opts || {};
  const T = tablesFor(model, opts.genre);
  const from = stateOf(tray[index], key),
    fromKey = keyOf(from);
  const scores = {};
  const row = T.bi[fromKey] || {};
  Object.keys(row).forEach(function (k) {
    scores[k] = (scores[k] || 0) + row[k];
  });
  if (index > 0) {
    const t = T.tri[keyOf(stateOf(tray[index - 1], key)) + ">" + fromKey] || {};
    Object.keys(t).forEach(function (k) {
      scores[k] = (scores[k] || 0) + 1.5 * t[k];
    });
  }
  if (!Object.keys(row).length)
    DIATONIC.forEach(function (k) {
      scores[k] = (scores[k] || 0) + 0.3;
    }); // an unfamiliar chord: fall back on the key
  delete scores[fromKey];
  const ranked = Object.keys(scores)
    .filter(function (k) {
      return allowed(k, opts.genre);
    })
    .sort(function (a, b) {
      return scores[b] - scores[a];
    })
    .slice(0, opts.limit || 5);
  const best = scores[ranked[0]] || 1;
  return ranked.map(function (k) {
    return describe(k, key, opts.style, model, from, {
      likelihood: likelihood(scores[k], best),
    });
  });
}

// Suggests chords that could bridge between two chords in the tray.
// Dependent on the key, chord type selected and genre
export function bridgeChords(model, key, tray, a, b, opts) {
  opts = opts || {};
  const T = tablesFor(model, opts.genre);
  const A = stateOf(tray[a], key),
    B = stateOf(tray[b], key);
  const aKey = keyOf(A),
    bKey = keyOf(B);
  const total = function (row) {
    return Object.keys(row || {}).reduce(function (s, k) {
      return s + row[k];
    }, 0);
  };
  const rowA = T.bi[aKey] || {},
    totA = total(rowA);
  const scores = {};
  Object.keys(rowA).forEach(function (x) {
    if (x === aKey || x === bKey || !allowed(x, opts.genre)) return;
    const rowX = T.bi[x] || {};
    if (!((T.real[aKey] || {})[x] || (T.real[x] || {})[bKey])) return;
    const toB = rowX[bKey] || 0;
    if (toB > 0) scores[x] = (rowA[x] / totA) * (toB / total(rowX));
  });
  const ranked = Object.keys(scores)
    .sort(function (p, q) {
      return scores[q] - scores[p];
    })
    .slice(0, opts.limit || 5);
  const best = scores[ranked[0]] || 1;
  return ranked.map(function (k) {
    return describe(k, key, opts.style, model, A, {
      likelihood: likelihood(scores[k], best),
      reason: "A common link: both the step in and the step out are well used.",
    });
  });
}
