////////////////// MAIN APP ///////////////////////////

// Sets up the page, handles user interaction, and renders the tray and suggestions.

// Importing modules
import { loadChords, drawChord, shapeLabel, getVoicing, notes } from "./chords.js";
import { buildModel, estimateKey, chorusChords, bridgeChords, chordName, numeralFor, styleOf } from "./theory.js";
import { createListener } from "./listen.js";
import { createSpeakerControls } from "./speaker.js";
import { createProgressionLibrary } from "./create.js";

// DOM helpers
const $ = (id) => document.getElementById(id);
const make = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

// Constants
const ROOTS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const TYPES = [
  ["Major", ""], ["Minor", "m"], ["7th", "7"], ["Major 7th", "maj7"],
  ["Minor 7th", "m7"], ["Sus2", "sus2"], ["Sus4", "sus4"], ["Diminished", "dim"],
];

const state = { tray: [], focus: -1, tab: "chorus", shapes: "open", genre: "", flip: false, fix: null };
let model = null;
let mutedUntil = 0;

const clean = (c) => ({ pc: c.pc, suffix: c.suffix });
const resetFix = () => { state.fix = null; state.flip = false; };

function currentKey() {
  const key = estimateKey(state.tray);
  if (!key) return null;
  return state.flip ? { ...key.alt, alt: key } : key;
}

function nameOf(chord) {
  const key = currentKey();
  return key ? chordName(chord, key) : notes[chord.pc] + chord.suffix;
}

function addChord(chord, at = state.tray.length) {
  state.tray.splice(at, 0, clean(chord));
  state.focus = at;
  resetFix();
}

const speakerControls = createSpeakerControls({
  getFrets: (c) => getVoicing(c.pc, c.suffix, state.shapes)?.frets ?? null,
  nameOf: nameOf,
  onPlay: (ms) => { mutedUntil = Date.now() + ms; },
});
const progressionLibrary = createProgressionLibrary({
  playback: speakerControls,
  getTray: () => state.tray,
  getKey: currentKey,
  nameOf,
  loadTray(chords) {
    state.tray = chords.map(clean);
    state.focus = state.tray.length - 1;
    resetFix();
    render();
  },
  saveMount: $("tray").parentElement,
  libraryMount: document.querySelector("main") || document.body,
});

/////////// TRAY RENDERING ///////////

// Renders the tray of chords, key and any 'fix' features.

function renderTray() {
  const list = $("tray");
  const key = currentKey();
  list.replaceChildren();
  state.tray.forEach((chord, i) => {
    const name = nameOf(chord);
    const li = make("li", "chip" + (i === state.focus ? " focus" : ""));
    const pick = make("button", "chip-name");
    pick.setAttribute("aria-pressed", String(i === state.focus));
    pick.append(make("strong", "", name), make("small", "", key ? numeralFor(chord, key) : ""));
    pick.onclick = () => { state.focus = i; render(); };
    const diagram = make("div", "chip-diagram");
    diagram.setAttribute("role", "img");
    diagram.setAttribute("aria-label", name + " guitar chord fingering");
    const remove = make("button", "chip-x", "\u00d7");
    remove.setAttribute("aria-label", "Remove " + name);
    remove.onclick = () => {
      state.tray.splice(i, 1);
      state.focus = Math.min(state.focus, state.tray.length - 1);
      resetFix();
      render();
    };
    li.append(pick, diagram, speakerControls.button(chord), remove);
    list.appendChild(li);
    drawChord(diagram, chord.pc, chord.suffix, state.shapes, name);
  });
  $("trayHelp").hidden = state.tray.length > 0;
  $("clearBtn").hidden = !state.tray.length;
}

// Renders the current key, if there is one, and a button to flip the alternate key.
function renderKey() {
  const key = currentKey();
  const line = $("keyLine");
  line.replaceChildren();
  if (!key) return;
  const flip = make("button", "link", "Try " + key.alt.name);
  flip.onclick = () => { state.flip = !state.flip; render(); };
  line.append("Key: " + key.name + " (best guess) ", flip);
}

// Renders the 'fix' bar when a chord hasnt been recognised correclty. 
function renderFix() {
  const bar = $("fixBar");
  const { fix } = state;
  const chord = fix && state.tray[fix.index];
  bar.replaceChildren();
  bar.hidden = !chord;
  if (!chord) return;
  bar.append((fix.note ? "Heard one note, added as " : "Heard ") + nameOf(chord) + ". Not right? ");
  fix.options.forEach((o) => {
    const b = make("button", "", nameOf(o));
    b.onclick = () => {
      state.tray[fix.index] = clean(o);
      resetFix();
      render();
    };
    bar.appendChild(b);
  });
}

/////////// SUGGESTIONS ///////////

// Renders the suggestions for the current tray, based on the selected section (chorus or bridge).

// Chord card for the suggestions list. Draws the chord diagram and adds a speaker button.
function chordCard(chord, onPick, draws) {
  const card = make("button", "card chord-card");
  const diagram = make("div", "diagram");
  const meta = make("span", "meta");
  meta.append(
    make("strong", "", chord.name),
    make("small", "", [chord.numeral, shapeLabel(chord.pc, chord.suffix, state.shapes)].filter(Boolean).join(" \u00b7 ")),
  );
  card.append(diagram, meta);
  if (chord.reason) card.appendChild(make("span", "why", chord.reason));
  card.onclick = onPick;
  draws.push(() => drawChord(diagram, chord.pc, chord.suffix, state.shapes, chord.name));
  const wrap = make("div", "chord-wrap");
  wrap.append(card, speakerControls.button(clean(chord), "Hear " + chord.name));
  return wrap;
}

// Suggestion renderer
function renderSuggestions() {
  const box = $("suggestions");
  const hint = $("suggestHint");
  const { tray } = state;
  box.replaceChildren();
  box.className = "cards";
  document.querySelectorAll("#tabs button").forEach((b) =>
    b.setAttribute("aria-pressed", String(b.dataset.tab === state.tab)),
  );

  if (!tray.length) {
    hint.textContent = "Play or add a chord and its chorus suggestions will show up here.";
    return;
  }
  const key = currentKey();
  const names = (c) => chordName(c, key);
  const opts = { genre: state.genre, style: styleOf(tray), limit: 5 };
  const focus = Math.max(0, Math.min(state.focus, tray.length - 1));
  let found, at;

  if (state.tab === "chorus") {
    hint.textContent = `Chords that could come after ${names(tray[focus])}. Tap one to add it.`;
    found = chorusChords(model, key, tray, focus, opts);
    at = focus + 1;
  } else {
    if (tray.length < 2) {
      hint.textContent = "Add a second chord and Kord can suggest what sits between the two.";
      return;
    }
    const b = focus + 1 < tray.length ? focus + 1 : 0;
    const loop = b === 0 && focus !== 0;
    found = bridgeChords(model, key, tray, focus, b, opts);
    at = loop ? tray.length : focus + 1;
    hint.textContent =
      `Chords that could sit between ${names(tray[focus])} and ${names(tray[b])}` +
      (loop ? " (leading back to the start of your loop)" : "") +
      ". Tap one to add it." +
      (found.length ? "" : " Nothing in the database links those two directly. Try Chorus instead.");
  }

  const draws = [];
  found.forEach((s) => box.appendChild(chordCard(s, () => { addChord(s, at); render(); }, draws)));
  draws.forEach((draw) => draw()); // after the cards are on the page, so the browser can measure them
}

function render() {
  renderTray();
  renderKey();
  renderFix();
  renderSuggestions();
  progressionLibrary.refresh();
}

///////////// LISTENER ///////////

// Sets up the listener and handles any event from it.

const debug = new URLSearchParams(location.search).has("debug");

const listener = createListener($("meter"), {
  status: (text) => { $("listenStatus").textContent = text; },
  running(on) {
    $("listenBtn").textContent = on ? "Stop listening" : "Start listening";
    $("listenBtn").setAttribute("aria-pressed", String(on));
  },
  progress: (p) => { $("holdBar").style.width = Math.round(p * 100) + "%"; },
  frame(f) {
    const heard = $("heard");
    if (Date.now() < mutedUntil) {
      heard.textContent = "\u266a";
      return;
    }
    heard.textContent = f.chord
      ? nameOf(f.chord)
      : f.note !== undefined
        ? notes[f.note] + " (note)"
        : f.silent ? "\u2014" : "...";
    if (debug) {
      $("debug").hidden = false;
      $("debug").textContent =
        `level ${f.rms.toFixed(4)} | match ${f.score ? f.score.toFixed(2) : "-"} | peaks ${f.peaks || "-"}` +
        (f.freq ? ` | ${f.freq.toFixed(2)} Hz` : "");
    }
  },
  capture(e) {
    if (Date.now() < mutedUntil) return;
    addChord(e);
    const options = e.note
      ? [{ pc: e.pc, suffix: "m" }, { pc: e.pc, suffix: "7" }]
      : e.ranked.filter((r) => r.pc !== e.pc || r.suffix !== e.suffix).slice(0, 3).map(clean);
    state.fix = { index: state.tray.length - 1, options, note: e.note };
    render();
  },
});

////////////// CONTROLS ///////////

// Sets up the buttons and knobs for any user interaction in the app. 

$("listenBtn").onclick = () => (listener.isRunning() ? listener.stop() : listener.start());

document.querySelectorAll("#tabs button").forEach((b) => {
  b.onclick = () => { state.tab = b.dataset.tab; render(); };
});

window.makeKnob({
  el: $("shapeKnob"),
  readout: $("shapeReadout"),
  name: "Chord shapes",
  labels: ["Open", "Barre"],
  onChange(i) { state.shapes = i === 1 ? "barre" : "open"; render(); },
});

$("clearBtn").onclick = () => {
  state.tray = [];
  state.focus = -1;
  resetFix();
  render();
};

ROOTS.forEach((r, i) => $("addRoot").add(new Option(r, i)));
TYPES.forEach(([label, suffix]) => $("addType").add(new Option(label, suffix)));
const picked = () => ({ pc: Number($("addRoot").value), suffix: $("addType").value });
$("addBtn").onclick = () => { addChord(picked()); render(); };
$("addBtn").after(speakerControls.button(picked, "Hear this chord"));

/////////// LOAD DATA ///////////
// Loads the chord database and the progression model, then renders the page.

Promise.all([fetch("/api/chords"), fetch("/api/progressions")].map((p) => p.then((r) => r.json())))
  .then(([chords, progressions]) => {
    loadChords(chords);
    model = buildModel(progressions);
    const genres = model.genres.filter((g) => g !== "Minor key");
    window.makeKnob({
      el: $("styleKnob"),
      readout: $("styleReadout"),
      name: "Style",
      labels: ["Any style", ...genres],
      onChange(i) { state.genre = i === 0 ? "" : genres[i - 1]; render(); },
    });
    render();
  })
  .catch(() => { $("trayHelp").textContent = "Could not load chords. Is the server running?"; });