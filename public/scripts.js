const notes = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

  const scale = [
    { step: 0,  suffix: ""    }, // I
    { step: 2,  suffix: "m"   }, // ii
    { step: 4,  suffix: "m"   }, // iii
    { step: 5,  suffix: ""    }, // IV
    { step: 7,  suffix: ""    }, // V
    { step: 9,  suffix: "m"   }, // vi
    { step: 11, suffix: "dim" }  // vii
  ];

  // pulling chords from database
  const chordDb = {};

  // what the chord lists show: "triads", "7ths", "9ths" or "power" (set by the Chords knob)
  let chordStyle = "triads";
  const STYLE_SUFFIXES = {
    "7ths": ["maj7", "m7", "m7", "maj7", "7", "m7", "m7b5"],
    "9ths": ["maj9", "m9", "m7", "maj9", "9", "m9", "m7b5"]
  };   // the chord on each step of the major scale (I, ii, iii, IV, V, vi, vii)

  // which shapes are preferred: "open" (no barre where there is a choice) or "barre" (movable barre shapes)
  let shapeMode = "open";

  // Sharp and Diminished Chord Shapes
  function getVoicing(rootIndex, suffix) {
    const list = chordDb[notes[rootIndex] + suffix];
    if (!list || !list.length) return null;
    const barre = list.filter(function (v) { return v.kind === "barre"; });
    const easy = list.filter(function (v) { return v.kind !== "barre"; });
    if (shapeMode === "barre" && barre.length) return barre[0];
    return (easy.length ? easy : list)[0];
  }

  // A short label for each shape: open, barre 3, fret 5 or power

  function shapeLabel(rootIndex, suffix) {
    const v = getVoicing(rootIndex, suffix);
    if (!v) return "";
    if (v.kind === "power") return "power";
    if (v.kind === "barre") return "barre " + v.barre.fret;
    if (v.kind === "open") return "open";
    const fretted = v.frets.filter(function (f) { return f > 0; });
    return "fret " + Math.min.apply(null, fretted);
  }

  // SVG Formatting

  function toSvguitarChord(shape, title, barre) {
    const fretted = shape.filter(function (f) { return f > 0; });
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

    // Bar Chords

    const barres = [];
    if (barre) {
      barres.push({ fromString: barre.from, toString: barre.to, fret: barre.fret - shift });
    }

    return { fingers: fingers, barres: barres, position: shift + 1, title: title };
  }

  function drawChord(container, rootIndex, suffix, displayTitle) {
    const title = displayTitle || notes[rootIndex] + suffix;
    const voicing = getVoicing(rootIndex, suffix);
    if (!voicing) { container.textContent = title; return; }
    const chart = new svguitar.SVGuitarChord(container);
    chart
      .configure({ title: title, frets: 4, strings: 6, titleFontSize: title.length > 4 ? 30 : 40 })
      .chord(toSvguitarChord(voicing.frets, title, voicing.barre))
      .draw();
  }

  const select = document.getElementById("chordSelect");
  const selectedBox = document.getElementById("selected");
  const relatedBox = document.getElementById("related");
  const pickerBox = document.getElementById("relatedPicker");
  const DEGREE_LABELS = ["I", "ii", "iii", "IV", "V", "vi", "vii\u00b0"];
  let relatedDegree = 1;

  notes.forEach(function (note) {
    const option = document.createElement("option");
    option.value = note;
    option.textContent = note;
    select.appendChild(option);
  });

  function chordAt(rootIndex, degree) {
    const s = scale[degree];
    let suffix = s.suffix;
    if (STYLE_SUFFIXES[chordStyle]) suffix = STYLE_SUFFIXES[chordStyle][degree];
    else if (chordStyle === "power") suffix = "5";
    return { index: (rootIndex + s.step) % 12, suffix: suffix };
  }

  function chordName(c) { return notes[c.index] + c.suffix; }

  function update() {
    const rootIndex = notes.indexOf(select.value);
    selectedBox.innerHTML = "";

    drawChord(selectedBox, rootIndex, chordAt(rootIndex, 0).suffix);

    showRelated(rootIndex);
    showProgressions(rootIndex); 
  }

  function showRelated(rootIndex) {
    relatedBox.innerHTML = "";
    pickerBox.innerHTML = "";

    for (let d = 1; d < scale.length; d++) {
      const c = chordAt(rootIndex, d);
      const b = document.createElement("button");
      b.innerHTML = "<small>" + DEGREE_LABELS[d] + "</small>" + chordName(c);
      b.setAttribute("aria-pressed", String(d === relatedDegree));
      b.addEventListener("click", function () { relatedDegree = d; showRelated(rootIndex); });
      pickerBox.appendChild(b);
    }

    const shown = chordAt(rootIndex, relatedDegree);
    drawChord(relatedBox, shown.index, shown.suffix);
  }

  select.addEventListener("change", update);

  // Await the chords and progressions from the server, then render.

  document.addEventListener("DOMContentLoaded", function () {
    Promise.all([
      fetch("/api/chords").then(function (res) { return res.json(); }),
      fetch("/api/progressions").then(function (res) { return res.json(); })
    ])
      .then(function (results) {
        results[0].forEach(function (c) { chordDb[c.name] = c.voicings; });
        setProgressionData(results[1]);
        update();
      })
      .catch(function () {
        selectedBox.textContent = "Could not load chords. Is the server running?";
      });
  });