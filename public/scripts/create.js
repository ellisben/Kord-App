////////////// CREATE PROGRESSION LIBRARY /////////////

// Allows the user to save their chosen chord progressions in the browser, and playback.

const GAP = 1.2; // Seconds between each chord playback
const STORAGE_KEY = "kord.library.v1"; // DB Key
const MAX_ITEMS = 50; // Max storage limit

// Storage error message
const NO_STORAGE = {
  getItem: function () { return null; },
  setItem: function () { throw new Error("no storage"); },
};

// Validates a library item
function valid(item) {
  return (
    item &&
    typeof item.id === "string" &&
    typeof item.name === "string" &&
    Array.isArray(item.chords) &&
    item.chords.length > 0 &&
    item.chords.every(function (chord) {
      return (
        chord &&
        Number.isInteger(chord.pc) &&
        chord.pc >= 0 &&
        chord.pc < 12 &&
        typeof chord.suffix === "string"
      );
    }) &&
    (item.sections === undefined ||
      (Array.isArray(item.sections) &&
        item.sections.every(function (section) {
          return (
            section &&
            typeof section.name === "string" &&
            Array.isArray(section.chords) &&
            Array.isArray(section.names) &&
            section.chords.length > 0 &&
            section.names.length === section.chords.length &&
            section.chords.every(function (chord) {
              return (
                chord &&
                Number.isInteger(chord.pc) &&
                chord.pc >= 0 &&
                chord.pc < 12 &&
                typeof chord.suffix === "string"
              );
            }) &&
            section.names.every(function (name) {
              return typeof name === "string";
            })
          );
        })))
  );
}

// Creates a library for the given storage object
function createLibrary(storage) {
  function list() {
    try {
      const raw = storage.getItem(STORAGE_KEY);
      const items = raw ? JSON.parse(raw) : [];
      return Array.isArray(items) ? items.filter(valid) : [];
    } catch (error) {
      return [];
    }
  }

  // Writes the library items to storage
  function write(items) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(items));
      return true;
    } catch (error) {
      return false;
    }
  }

  // Adds a new item to the library
  function add(entry) {
    const sections = Array.isArray(entry.sections)
      ? entry.sections.map(function (section) {
          return {
            name: section.name,
            chords: (section.chords || []).map(function (chord) {
              return { pc: chord.pc, suffix: chord.suffix };
            }),
            names: (section.names || []).slice(),
          };
        }).filter(function (section) {
          return section.chords.length > 0;
        })
      : null;
    const chords = sections
      ? sections.flatMap(function (section) { return section.chords; })
      : (entry.chords || []).map(function (chord) {
          return { pc: chord.pc, suffix: chord.suffix };
        });
    if (chords.length < 2) return { ok: false, reason: "empty" };
    const items = list();
    if (items.length >= MAX_ITEMS) return { ok: false, reason: "full" };
    const names = sections
      ? sections.flatMap(function (section) { return section.names; })
      :
      Array.isArray(entry.names) && entry.names.length === chords.length
        ? entry.names.slice()
        : chords.map(function (chord) {
            return String(chord.pc) + chord.suffix;
          });
    const item = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      name: (entry.name || names.join(" \u2013 ")).slice(0, 60),
      chords: chords,
      names: names,
      ...(sections ? { sections: sections } : {}),
      key: entry.key || "",
      savedAt: entry.savedAt || Date.now(),
    };
    items.unshift(item);
    return write(items)
      ? { ok: true, item: item }
      : { ok: false, reason: "blocked" };
  }

  // Removes an item from the library by ID
  function remove(id) {
    return write(
      list().filter(function (item) {
        return item.id !== id;
      }),
    );
  }

  return { list: list, add: add, remove: remove };
}

// Creates a DOM element with a tag, class and optional text
function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

// Button for the library UI
function makeButton(label, onClick, className) {
  const element = make("button", className || "", label);
  element.type = "button";
  element.addEventListener("click", onClick);
  return element;
}

// Creates the library UI, and hooks it up to the playback and tray functions. 
export function createProgressionLibrary(opts) {
  let storage = opts.storage;
  if (!storage) {
    try {
      storage = window.localStorage;
    } catch (error) {
      storage = null;
    }
  }
  const library = createLibrary(storage || NO_STORAGE);
  let playbackState = opts.playback.getState();

  // UI Elements
  const nameBox = make("input");
  nameBox.type = "text";
  nameBox.maxLength = 60;
  nameBox.placeholder = "Progression Name";
  nameBox.setAttribute("aria-label", "Progression name");

  const note = make("p", "kord-note");
  note.setAttribute("aria-live", "polite");
  function say(text) {
    note.textContent = text;
  }


  // Save button, saves the current tray to the library
  const saveButton = makeButton("Save to library", function () {
    const tray = opts.getTray();
    if (tray.length < 2) {
      say("Add at least two chords to save a progression.");
      return;
    }
    const key = opts.getKey();
    const result = library.add({
      name: nameBox.value.trim(),
      chords: tray,
      names: tray.map(opts.nameOf),
      sections: opts.getSections ? opts.getSections() : undefined,
      key: key ? key.name : "",
    });
    if (result.ok) {
      say("Saved \u201c" + result.item.name + "\u201d to your library.");
      nameBox.value = "";
      renderList();
    } else {
      say(result.reason === "full"
        ? "Your library is full (50). Delete one to save another."
        : "This browser would not let Kord save. Private browsing can block it.");
    }
  }, "primary");

  // Play button
  const playButton = makeButton("Play my chords", function () {
    if (playbackState.active === "tray" && opts.playback.isPlaying()) {
      opts.playback.stop();
      return;
    }
    opts.playback.play("tray", opts.getTray(), GAP);
  });

  // Library UI Mount point
  const saveRow = make("div", "kord-save");
  saveRow.append(nameBox, saveButton, playButton, note);
  (opts.saveMount || document.body).appendChild(saveRow);

  const heading = make("h2");
  const help = make("p", "kord-note");
  const listElement = make("ul");
  const section = make("section", "kord-lib");
  section.setAttribute("aria-label", "Library");
  section.append(heading, help, listElement);
  (opts.libraryMount || document.body).appendChild(section);

  // Timestamps the savedAt value
  function dateText(ms) {
    try {
      return new Date(ms).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    } catch (error) {
      return "";
    }
  }

  // Renders the library list
  function renderList() {
    const items = library.list();
    heading.textContent = "Library (" + items.length + " saved)";
    help.textContent = items.length
      ? "Saved in this browser only."
      : "Save a progression and it will appear here.";
    listElement.replaceChildren();

    // Render each library item
    items.forEach(function (item) {
      const listItem = make("li", "kord-item");
      const header = make("header");
      header.append(
        make("strong", "", item.name),
        make("small", "", [item.key, dateText(item.savedAt)].filter(Boolean).join(" \u00b7 ")),
      );

      // Chord names for each section, retaining one playback index across the save.
      const progression = make("div", "kord-progression");
      const sections = item.sections || [{ name: "", chords: item.chords, names: item.names }];
      let step = 0;
      sections.forEach(function (section) {
        const group = make("div", "kord-section");
        if (section.name) group.appendChild(make("small", "kord-section-label", section.name));
        const chords = make("div", "kord-chords");
        section.names.forEach(function (name) {
          const isCurrent = playbackState.active === item.id && playbackState.step === step;
          chords.appendChild(make("span", isCurrent ? "now" : "", name));
          step++;
        });
        group.appendChild(chords);
        progression.appendChild(group);
      });

      // Playback state
      const isPlaying = playbackState.active === item.id && playbackState.playing;
      const play = makeButton(isPlaying ? "Stop" : "Play", function () {
        if (isPlaying) {
          opts.playback.stop();
          return;
        }
        opts.playback.play(item.id, item.chords, GAP);
      });
      // Open button
      const open = makeButton("Open", function () {
        opts.loadTray(item.chords, item.sections);
        say("Opened \u201c" + item.name + "\u201d.");
      });
      open.title = "Put these chords back in Your chords";

      // Copy button
      const copy = makeButton("Copy", function () {
        const progressionText = item.sections
          ? item.sections.map(function (section) {
              return section.name + ": " + section.names.join(" \u2013 ");
            }).join(" | ")
          : item.names.join(" \u2013 ");
        const text = item.name + ": " + progressionText +
          (item.key ? " (" + item.key + ")" : "");
        const done = function (ok) {
          copy.textContent = ok ? "Copied" : "Copy failed";
          setTimeout(function () {
            copy.textContent = "Copy";
          }, 1500);
        };
        if (!navigator.clipboard || !navigator.clipboard.writeText) {
          done(false);
          return;
        }
        navigator.clipboard.writeText(text).then(function () {
          done(true);
        }, function () {
          done(false);
        });
      });

      let armed = 0;

      // Delete button
      const remove = makeButton("Delete", function () {
        if (!armed) {
          armed = setTimeout(function () {
            armed = 0;
            remove.textContent = "Delete";
            remove.classList.remove("sure");
          }, 3000);
          remove.textContent = "Sure?";
          remove.classList.add("sure");
          return;
        }
        clearTimeout(armed);
        if (playbackState.active === item.id) opts.playback.stop();
        library.remove(item.id);
        renderList();
      }, "danger");

      const actions = make("div", "kord-actions");
      actions.append(play, open, copy, remove);
      listItem.append(header, progression, actions);
      listElement.appendChild(listItem);
    });
  }

  // Refreshes the save button and play button state
  function refresh() {
    const count = opts.getTray().length;
    saveButton.disabled = count < 2;
    playButton.disabled = count < 1;
    playButton.textContent =
      playbackState.active === "tray" && playbackState.playing
        ? "Stop"
        : "Play my chords";
    if (count < 2 && !note.textContent) {
      say("Play or add two chords to save a progression.");
    }
  }

  // Hooks up the library to the playback state, so the UI updates
  opts.playback.subscribe(function (state) {
    playbackState = state;
    renderList();
    refresh();
  });
  renderList();
  refresh();

  return { refresh: refresh };
}
