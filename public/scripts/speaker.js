////// SPEAKER ///////

// Visual controls for playing the sound imported from sound.js

import { createPlayer } from "./sound.js";

// The speaker icon is in the index.html template, so it can be styled with CSS
const speakerIconTemplate = document.getElementById("speakerIconTemplate");
if (!speakerIconTemplate || !speakerIconTemplate.content.firstElementChild) {
  throw new Error("Speaker SVG template is missing from index.html.");
}


// Creates a speaker control object
export function createSpeakerControls(opts) {
  let active = null;
  let step = -1;
  const listeners = new Set();

  function notify() {
    const state = { active: active, step: step, playing: player.isPlaying() };
    listeners.forEach(function (listener) {
      listener(state);
    });
  }

  // The player object is created here, and it will call the hooks when playback starts
  const player = createPlayer({
    onStart: function (ms) {
      if (opts.onPlay) opts.onPlay(ms);
    },
    onEnd: function () {
      if (active && active.classList) active.classList.remove("playing");
      active = null;
      step = -1;
      notify();
    },
    onStep: function (index) {
      step = index;
      notify();
    },
  });

  // Plays a chord or a list of chords, and highlights the button if clicked
  function play(target, chords, gap) {
    const frames = chords.map(function (chord) {
      return chord ? opts.getFrets(chord) : null;
    }).filter(Boolean);
    if (!frames.length) return false;

    if (active && active.classList) active.classList.remove("playing");
    player.play(frames, gap);
    active = target;
    step = -1;
    if (target && target.classList) target.classList.add("playing");
    notify();
    return true;
  }

  // Creates a speaker button for a chord or a function that returns a chord.
  function speakerButton(chord, label) {
    const button = document.createElement("button");
    button.className = "speak";
    button.type = "button";
    button.appendChild(speakerIconTemplate.content.firstElementChild.cloneNode(true));
    const name = typeof chord === "function" ? "this chord" : opts.nameOf(chord);
    button.title = label || "Hear " + name;
    button.setAttribute("aria-label", button.title);
    button.addEventListener("click", function (event) {
      event.stopPropagation();
      const selected = typeof chord === "function" ? chord() : chord;
      if (active === button && player.isPlaying()) player.stop();
      else play(button, [selected], 0);
    });
    return button;
  }

  // Subscribes a listener to the speaker state. Returns a function to reverse
  function subscribe(listener) {
    listeners.add(listener);
    return function () {
      listeners.delete(listener);
    };
  }

  return {
    button: speakerButton,
    play: play,
    stop: function () {
      player.stop();
    },
    isPlaying: function () {
      return player.isPlaying();
    },
    getState: function () {
      return { active: active, step: step, playing: player.isPlaying() };
    },
    subscribe: subscribe,
  };
}
