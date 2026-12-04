/////////// SERVER ////////////////

const express = require("express");
const fs = require("fs");
const path = require("path");

/////////// Server Config ///////////

const app = express();
const PORT = process.env.PORT || 3000;
const CHORDS_FILE = path.join(__dirname, "data", "chords.json");
const PROGRESSIONS_FILE = path.join(__dirname, "data", "progressions.json");

let chordsCache = null; // read the file once, not on every request
function loadChords() {
  if (!chordsCache) chordsCache = JSON.parse(fs.readFileSync(CHORDS_FILE, "utf8"));
  return chordsCache;
}

/////////// Import chord API ///////////

app.get("/api/chords", (req, res) => {
  res.json(loadChords());
});

app.get("/api/chords/:name", (req, res) => {
  const chord = loadChords().find((c) => c.name === req.params.name);
  if (!chord) return res.status(404).json({ error: "Chord not found" });
  res.json(chord);
});

/////////// Progressions API ///////////

app.get("/api/progressions", (req, res) => {
  res.json(JSON.parse(fs.readFileSync(PROGRESSIONS_FILE, "utf8")));
});

app.use(express.static(path.join(__dirname, "public")));

/////////// Start Server ///////////

app.listen(PORT, () => console.log(`Running at http://localhost:${PORT}`));