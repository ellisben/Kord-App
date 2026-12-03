// Builds data/chords.json from the open-source chords-db guitar chord database.

const fs = require("fs");
const path = require("path");

const projectRoot = path.resolve(__dirname, "..", "..");
const dbFile = path.join(
  projectRoot,
  "node_modules",
  "@tombatossals",
  "chords-db",
  "lib",
  "guitar.json",
);
const db = JSON.parse(fs.readFileSync(process.env.CHORDS_DB || dbFile, "utf8"));

const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const KEY_TO_ROOT = {
  C: 0,
  "C#": 1,
  D: 2,
  Eb: 3,
  E: 4,
  F: 5,
  "F#": 6,
  G: 7,
  Ab: 8,
  A: 9,
  Bb: 10,
  B: 11,
};
const OPEN = [4, 9, 2, 7, 11, 4]; // E A D G B E

// our suffix -> chords-db suffix, the notes that must be there, and every note that is allowed (semitones from the root)
const SUFFIXES = {
  "": { db: "major", need: [0, 4], allow: [0, 4, 7] },
  m: { db: "minor", need: [0, 3], allow: [0, 3, 7] },
  dim: { db: "dim", need: [0, 3, 6], allow: [0, 3, 6] },
  dim7: { db: "dim7", need: [0, 3, 6, 9], allow: [0, 3, 6, 9], anyBass: true },
  aug: { db: "aug", need: [0, 4, 8], allow: [0, 4, 8], anyBass: true },
  sus2: { db: "sus2", need: [0, 2], allow: [0, 2, 7] },
  sus4: { db: "sus4", need: [0, 5], allow: [0, 5, 7] },
  "7sus4": { db: "7sus4", need: [0, 5, 10], allow: [0, 5, 7, 10] },
  6: { db: "6", need: [0, 4, 9], allow: [0, 4, 7, 9] },
  m6: { db: "m6", need: [0, 3, 9], allow: [0, 3, 7, 9] },
  7: { db: "7", need: [0, 4, 10], allow: [0, 4, 7, 10] },
  maj7: { db: "maj7", need: [0, 4, 11], allow: [0, 4, 7, 11] },
  m7: { db: "m7", need: [0, 3, 10], allow: [0, 3, 7, 10] },
  m7b5: { db: "m7b5", need: [0, 3, 6, 10], allow: [0, 3, 6, 10] },
  mmaj7: { db: "mmaj7", need: [0, 3, 11], allow: [0, 3, 7, 11] },
  add9: { db: "add9", need: [0, 4, 2], allow: [0, 4, 7, 2] },
  9: { db: "9", need: [0, 4, 10, 2], allow: [0, 4, 7, 10, 2] },
  m9: { db: "m9", need: [0, 3, 10, 2], allow: [0, 3, 7, 10, 2] },
  maj9: { db: "maj9", need: [0, 4, 11, 2], allow: [0, 4, 7, 11, 2] },
  69: { db: "69", need: [0, 4, 9, 2], allow: [0, 4, 7, 9, 2] },
  "7b9": { db: "7b9", need: [0, 4, 10, 1], allow: [0, 4, 7, 10, 1] },
  "7#9": { db: "7#9", need: [0, 4, 10, 3], allow: [0, 4, 7, 10, 3] },
  13: { db: "13", need: [0, 4, 10, 9], allow: [0, 4, 7, 10, 2, 9] },
};

const stats = { seen: 0, kept: 0, rejected: {} };
const reject = (why) => {
  stats.rejected[why] = (stats.rejected[why] || 0) + 1;
};

// frets in chords-db are counted from baseFret, so convert them to real fret numbers.
// Many chords-db shapes also play the 5th in the bass (an inversion), so the lowest strings are muted
// until the root is the lowest note. That turns [3,3,5,5,5,3] into the standard A-shape barre [x,3,5,5,5,3].
function convert(pos, root, spec) {
  const base = pos.baseFret || 1;
  const frets = pos.frets.map((f) => (f > 0 ? f + base - 1 : f));
  if (!spec.anyBass) {
    for (let i = 0; i < 6; i++) {
      if (frets[i] < 0) continue;
      if ((OPEN[i] + frets[i]) % 12 === root) break; // lowest sounded note is the root: done
      frets[i] = -1; // otherwise mute it and look at the next string
    }
  }
  let barre = null;
  if (pos.barres && pos.barres.length) {
    const fret = pos.barres[0] + base - 1;
    const strings = [];
    frets.forEach((f, i) => {
      if (f === fret) strings.push(6 - i);
    });
    if (strings.length >= 2)
      barre = {
        fret: fret,
        from: Math.max.apply(null, strings),
        to: Math.min.apply(null, strings),
      };
  }
  const played = frets.filter((f) => f > 0);
  const kind = barre ? "barre" : frets.indexOf(0) !== -1 ? "open" : "closed";
  return {
    frets: frets,
    kind: kind,
    barre: barre,
    low: played.length ? Math.min.apply(null, played) : 0,
  };
}

function valid(frets, root, spec) {
  if (frets.length !== 6) return "length";
  const sounded = frets.map((f, i) => (f < 0 ? null : (OPEN[i] + f) % 12));
  const rel = sounded
    .filter((x) => x !== null)
    .map((pc) => (pc - root + 12) % 12);
  if (rel.length < 4) return "fewer than 4 strings"; // thin shapes do not sound like a full chord
  if (rel.some((iv) => spec.allow.indexOf(iv) === -1))
    return "note outside the chord";
  if (spec.need.some((iv) => rel.indexOf(iv) === -1))
    return "missing a defining note";
  if (!spec.anyBass && rel[0] !== 0) return "inversion (root not lowest)";
  if (Math.max.apply(null, frets) > 12) return "above fret 12";
  return null;
}

const rank = { open: 0, closed: 1, barre: 2 };
const out = [];
const gaps = [];

Object.keys(SUFFIXES).forEach((suffix) => {
  const spec = SUFFIXES[suffix];
  for (let root = 0; root < 12; root++) {
    const key = Object.keys(KEY_TO_ROOT).find((k) => KEY_TO_ROOT[k] === root);
    const entry = Object.values(db.chords)
      .flat()
      .find((e) => e.key === key && e.suffix === spec.db);
    const keep = [];
    (entry ? entry.positions : []).forEach((pos) => {
      stats.seen++;
      const v = convert(pos, root, spec);
      const why = valid(v.frets, root, spec);
      if (why) return reject(why);
      if (keep.some((k) => k.frets.join() === v.frets.join()))
        return reject("duplicate");
      keep.push(v);
    });
    // easiest first: open shapes, then closed shapes, then barre shapes; each from the nut upwards
    keep.sort((a, b) => rank[a.kind] - rank[b.kind] || a.low - b.low);
    const chosen = [].concat(
      keep.filter((v) => v.kind !== "barre").slice(0, 2),
      keep.filter((v) => v.kind === "barre").slice(0, 2),
    );
    if (!chosen.length) {
      gaps.push(NOTES[root] + suffix);
      continue;
    }
    stats.kept += chosen.length;
    out.push({
      name: NOTES[root] + suffix,
      root: NOTES[root],
      suffix: suffix,
      notes: spec.allow
        .slice()
        .sort((a, b) => a - b)
        .filter((iv) => spec.need.indexOf(iv) !== -1 || iv === 7)
        .map((iv) => NOTES[(root + iv) % 12]),
      voicings: chosen.map((v) => ({
        frets: v.frets,
        kind: v.kind,
        barre: v.barre,
      })),
    });
  }
});

// power chords are not in chords-db, so build them from the two standard shapes (root, fifth, octave)
for (let root = 0; root < 12; root++) {
  const e = (root - 4 + 12) % 12,
    a = (root - 9 + 12) % 12;
  const shapes = [
    { frets: [e, e + 2, e + 2, -1, -1, -1], low: e },
    { frets: [-1, a, a + 2, a + 2, -1, -1], low: a },
  ].sort((x, y) => x.low - y.low);
  out.push({
    name: NOTES[root] + "5",
    root: NOTES[root],
    suffix: "5",
    notes: [NOTES[root], NOTES[(root + 7) % 12]],
    voicings: shapes.map((s) => ({
      frets: s.frets,
      kind: "power",
      barre: null,
    })),
  });
}

fs.writeFileSync(
  path.join(projectRoot, "data", "chords.json"),
  "[\n" + out.map((c) => "  " + JSON.stringify(c)).join(",\n") + "\n]\n",
);

console.log(
  "chords-db positions read:",
  stats.seen,
  "| kept as voicings:",
  stats.kept,
);
console.log("rejected:", JSON.stringify(stats.rejected));
console.log(
  "chords written:",
  out.length,
  "(",
  Object.keys(SUFFIXES).length + 1,
  "types x 12 roots )",
);
console.log(
  "chord/root pairs with no valid voicing:",
  gaps.length ? gaps.join(", ") : "none",
);
