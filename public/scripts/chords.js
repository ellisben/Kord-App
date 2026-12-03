////////////// CHORD SHAPES //////////

// Loads the chord database and provides functions to get a chord shape and draw it in the SVGuitar format. 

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

// Pull chords from database
const chordDb = {};

export function loadChords(list) {
  list.forEach(function (c) {
    chordDb[c.name] = c.voicings;
  });
}

//////// SHARP & FLAT CONVERSION ////////

// Converts a chord name to its root index and suffix. Returns null if chord isnt recognised.

export function getVoicing(rootIndex, suffix, mode) {
  const list = chordDb[notes[rootIndex] + suffix];
  if (!list || !list.length) return null;
  const reach = function (v) {
    const fretted = v.frets.filter(function (f) {
      return f > 0;
    });
    return fretted.length ? Math.max.apply(null, fretted) : 0;
  };
  const barre = list.filter(function (v) {
    return v.kind === "barre";
  });
  const easy = list.filter(function (v) {
    return v.kind !== "barre" && reach(v) <= 5;
  });
  if (mode === "barre" && barre.length) return barre[0];
  if (easy.length) return easy[0];
  if (barre.length) return barre[0];
  return list[0];
}

/////// LABBELING & DRAWING /////////

// Returns a label for each chord shape, then draws the chord diagram using the SVGuitar library. 

export function shapeLabel(rootIndex, suffix, mode) {
  const v = getVoicing(rootIndex, suffix, mode);
  if (!v) return "";
  if (v.kind === "power") return "power";
  if (v.kind === "barre") return "barre " + v.barre.fret;
  if (v.kind === "open") return "open";
  const fretted = v.frets.filter(function (f) {
    return f > 0;
  });
  return "fret " + Math.min.apply(null, fretted);
}

// SVGuitar chord formatting

function toSvguitarChord(shape, title, barre) {
  const fretted = shape.filter(function (f) {
    return f > 0;
  });
  const minFret = Math.min.apply(null, fretted);
  const maxFret = Math.max.apply(null, fretted);
  const shift = maxFret > 4 ? minFret - 1 : 0;

  const fingers = [];
  shape.forEach(function (fret, i) {
    const string = 6 - i;
    if (fret === -1) fingers.push([string, "x"]);
    else if (fret === 0) fingers.push([string, 0]);
    else fingers.push([string, fret - shift]);
  });

  // Barre chords

  const barres = [];
  if (barre) {
    barres.push({
      fromString: barre.from,
      toString: barre.to,
      fret: barre.fret - shift,
    });
  }

  return {
    fingers: fingers,
    barres: barres,
    position: shift + 1,
    title: title,
  };
}

// Draws the final chord diagram in the given container.

export function drawChord(container, rootIndex, suffix, mode, displayTitle) {
  const title = displayTitle || notes[rootIndex] + suffix;
  const voicing = getVoicing(rootIndex, suffix, mode);
  if (!voicing) {
    container.textContent = title;
    return;
  }
  const chart = new svguitar.SVGuitarChord(container);
  chart
    .configure({
      title: title,
      frets: 4,
      strings: 6,
      titleFontSize: title.length > 4 ? 30 : 40,
    })
    .chord(toSvguitarChord(voicing.frets, title, voicing.barre))
    .draw();
}
