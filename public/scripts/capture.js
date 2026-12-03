// ----------------- CAPTURE ----------------- //

// Detects when a chord or note has been held for a set amount of time, and returns it once locked. 

const STABLE_TICKS = 6; // Every check is 100ms, so a note has to be held for 600ms to be captured.
const GAP_TICKS = 3; 
const MISS_LIMIT = 1; // Grace period

export function createCapture() {
  let candidate = null;
  let count = 0;
  let misses = 0;
  let gap = 0;
  let lastKey = null;
  let armed = true;

  // Frame is chord or note info
  function push(frame) {
    if (frame.attack) {
      armed = true;
      candidate = null;
      count = 0;
      misses = 0;
    }

    // Key for chord or note identification (C = chord, N = note)
    const key = frame.chord
      ? "c" + frame.chord.pc + frame.chord.suffix
      : frame.note !== undefined
        ? "n" + frame.note
        : null;

    if (!key) {
      if (frame.silent) {
        gap++;
        if (gap >= GAP_TICKS) armed = true;
      }
      if (candidate && count >= 3 && misses < MISS_LIMIT) misses++;
      else {
        candidate = null;
        count = 0;
        misses = 0;
      }
      return { progress: candidate ? count / STABLE_TICKS : 0, capture: null };
    }

    // If the same key has been held for enough ticks, and the capture is armed, return it. Otherwise, keep counting.
    gap = 0;
    if (key === candidate) {
      count++;
      misses = 0;
    } else if (candidate && count >= 3 && misses < MISS_LIMIT) {
      misses++;
      return { progress: count / STABLE_TICKS, capture: null };
    } else {
      candidate = key;
      count = 1;
      misses = 0;
    }

    if (count >= STABLE_TICKS && (armed || key !== lastKey)) {
      lastKey = key;
      armed = false;
      return {
        progress: 1,
        capture: frame.chord
          ? {
              pc: frame.chord.pc,
              suffix: frame.chord.suffix,
              ranked: frame.chord.ranked || [],
              note: false,
            }
          : { pc: frame.note, suffix: "", ranked: [], note: true },
      };
    }
    return { progress: Math.min(1, count / STABLE_TICKS), capture: null };
  }

  /////// RESET ///////

  // Resets the capture state so that a new chord can be recognised.

  function reset() {
    candidate = null;
    count = 0;
    misses = 0;
    gap = 0;
    lastKey = null;
    armed = true;
  }

  return { push: push, reset: reset };
}
