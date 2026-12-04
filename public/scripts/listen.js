///////// LISTENER //////////

// Listens to the microphone, sends the sound to the chord recogniser, returns the chord or note once held



import { detectPitch, freqToNote } from "./detector.js";
import { createMeter } from "./meter.js";
import { chromaFromSpectrum, identify } from "./recognise.js";
import { createCapture } from "./capture.js";

const BUFFER_SIZE = 2048;
const CHORD_FFT_SIZE = 16384; // A longer window for lower notes
const CHECK_EVERY_MS = 100; // How often the mic is checked
const MIN_LEVEL = 0.003; // Silence cutoff 
const MIN_SCORE = 0.84; // Accuracy score for a chord to be valid
const MAX_PEAKS = 40; // Recogniser will ignore chords with anymore than 40 peaks
const MIN_NOTE_PEAKS = 3; // A note must have at least this many peaks to be considered
const SINGLE_NOTE = 0.85;
const MAYBE_NOTE = 0.6;


// createListener returns an object with start-stop methods. Checks if the mic is running.
export function createListener(meterCanvas, on) {
  const meter = createMeter(meterCanvas);
  const capture = createCapture();

  let audioCtx = null;
  let analyser = null;
  let chordAnalyser = null;
  let stream = null;
  let buffer = null;
  let spectrum = null;
  let timer = null;
  let recent = [];

  // Starts mic, begins listening
  async function start() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
    } catch (err) {
      on.status("Microphone blocked: " + err.message);
      return;
    }
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const source = audioCtx.createMediaStreamSource(stream);

    analyser = audioCtx.createAnalyser();
    analyser.fftSize = BUFFER_SIZE;
    source.connect(analyser);
    buffer = new Float32Array(analyser.fftSize);
    meter.start(analyser, audioCtx.sampleRate);

    chordAnalyser = audioCtx.createAnalyser(); 
    chordAnalyser.fftSize = CHORD_FFT_SIZE;
    chordAnalyser.smoothingTimeConstant = 0.4;
    source.connect(chordAnalyser);
    spectrum = new Float32Array(chordAnalyser.frequencyBinCount);

    recent = [];
    capture.reset();
    timer = setInterval(listen, CHECK_EVERY_MS);
    on.running(true);
    on.status("Listening... hold a chord until the bar fills.");
  }

  // Stops mic, stops listening

  function stop() {
    if (!stream) return;
    clearInterval(timer);
    meter.stop();
    stream.getTracks().forEach(function (t) {
      t.stop();
    });
    audioCtx.close();
    stream = null;
    audioCtx = null;
    on.running(false);
    on.status("Mic off.");
    on.frame({ silent: true, rms: 0 });
    on.progress(0);
  }

  // Listens to mic, if on.
  function listen() {
    analyser.getFloatTimeDomainData(buffer);
    let sum = 0;
    for (let i = 0; i < buffer.length; i++) sum += buffer[i] * buffer[i];
    const rms = Math.sqrt(sum / buffer.length);

    // a new strum shows up as a sudden jump in loudness
    const before = recent.slice(-4);
    const average = before.length
      ? before.reduce(function (a, b) {
          return a + b;
        }, 0) / before.length
      : 0;

    // Frame is chord or note info
    const frame = {
      silent: rms < MIN_LEVEL,
      attack: before.length >= 4 && rms > MIN_LEVEL * 2 && rms > 2 * average,
      rms: rms,
    };
    recent.push(rms);
    if (recent.length > 8) recent.shift();

    // If the sound is anything but silent, send it to the recogniser
    if (!frame.silent) {
      chordAnalyser.getFloatFrequencyData(spectrum);
      const c = chromaFromSpectrum(
        spectrum,
        audioCtx.sampleRate,
        CHORD_FFT_SIZE,
      );
      const r = identify(c.chroma, c.bassPc);
      if (r) {
        frame.score = r.best.score;
        frame.peaks = c.peaks;
        frame.dominance = r.dominance;
      }
      if (r && c.peaks <= MAX_PEAKS) {
        const chordLike = r.best.score >= MIN_SCORE;
        if (
          c.peaks >= MIN_NOTE_PEAKS &&
          (r.dominance >= SINGLE_NOTE ||
            (r.dominance >= MAYBE_NOTE && !chordLike))
        ) {
          const f = detectPitch(buffer, audioCtx.sampleRate);
          if (f) {
            frame.note = ((Math.round(freqToNote(f).midi) % 12) + 12) % 12;
            frame.freq = f;
          }
        }
        if (frame.note === undefined && chordLike)
          frame.chord = {
            pc: r.best.pc,
            suffix: r.best.suffix,
            ranked: r.ranked,
          };
      }
    }

    // Send the frame to the capture object, which decides if its stable enough to be locked in.
    on.frame(frame);
    const out = capture.push(frame);
    on.progress(out.progress);
    if (out.capture) on.capture(out.capture);
  }

  return {
    start: start,
    stop: stop,
    isRunning: function () {
      return !!stream;
    },
  };
}