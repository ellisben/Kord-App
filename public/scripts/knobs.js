////// ROTATION KNOB CONTROLLER ///////

// A knob style controller used for selecting chord types and progression genres.

const KNOB_SWEEP = 135; // Degree range
const KNOB_C = 28; // Center location
const SVG_NS = "http://www.w3.org/2000/svg";

// Returns the coordinates of the knob pointer
function knobPoint(r, deg) {
  const a = (deg * Math.PI) / 180;
  return { x: KNOB_C + r * Math.sin(a), y: KNOB_C - r * Math.cos(a) };
}
// Creates a knob controller in the given element, with customizable labels, readout and change callbacks.
function makeKnob(opts) {
  const el = opts.el;
  const labels = opts.labels;
  const readout = opts.readout || null;
  let index = opts.index || 0;

  let startY = 0;
  let startIndex = 0;
  let dragging = false;
  let moved = false;

  function angleFor(i) {
    return -KNOB_SWEEP + (i * (2 * KNOB_SWEEP)) / (labels.length - 1);
  }

  // Moves inner html to index, building a template for the knob.
  const template = document.getElementById("knobTemplate");
  if (!template || !template.content.firstElementChild) {
    throw new Error("Knob SVG template is missing from index.html.");
  }

  // Build the knob SVG with ticks and pointer
  const svg = template.content.firstElementChild.cloneNode(true);
  const tickGroup = svg.querySelector(".knob-ticks");
  labels.forEach(function (label, i) {
    const a = knobPoint(21, angleFor(i));
    const b = knobPoint(24, angleFor(i));
    const tick = document.createElementNS(SVG_NS, "line");
    tick.setAttribute("class", "knob-tick");
    tick.setAttribute("x1", a.x.toFixed(2));
    tick.setAttribute("y1", a.y.toFixed(2));
    tick.setAttribute("x2", b.x.toFixed(2));
    tick.setAttribute("y2", b.y.toFixed(2));
    tickGroup.appendChild(tick);
  });

  el.replaceChildren(svg);

  el.setAttribute("role", "slider");
  el.setAttribute("tabindex", "0");
  el.setAttribute("aria-label", opts.name || "Knob");
  el.setAttribute("aria-valuemin", "0");
  el.setAttribute("aria-valuemax", String(labels.length - 1));

  const arc = el.querySelector(".knob-arc");
  const pointer = el.querySelector(".knob-pointer");

  // Draws the knob pointer based on the current index
  function draw() {
    const a = angleFor(index);
    const p1 = knobPoint(4, a);
    const p2 = knobPoint(14, a);
    pointer.setAttribute("x1", p1.x.toFixed(2));
    pointer.setAttribute("y1", p1.y.toFixed(2));
    pointer.setAttribute("x2", p2.x.toFixed(2));
    pointer.setAttribute("y2", p2.y.toFixed(2));

    // Draw the arc to display the current value
    const s = knobPoint(26, -KNOB_SWEEP);
    const e = knobPoint(26, a);
    const large = a + KNOB_SWEEP > 180 ? 1 : 0;
    arc.setAttribute(
      "d",
      index === 0
        ? ""
        : "M" +
            s.x.toFixed(2) +
            " " +
            s.y.toFixed(2) +
            " A26 26 0 " +
            large +
            " 1 " +
            e.x.toFixed(2) +
            " " +
            e.y.toFixed(2),
    );

    el.setAttribute("aria-valuenow", String(index));
    el.setAttribute("aria-valuetext", labels[index]);
    if (readout) readout.textContent = labels[index];
  }

  function setIndex(i) {
    i = Math.max(0, Math.min(labels.length - 1, i));
    if (i === index) return;
    index = i;
    draw();
    if (opts.onChange) opts.onChange(index, labels[index]);
  }

  function cycle() {
    setIndex(index + 1 >= labels.length ? 0 : index + 1);
  }

  el.addEventListener("pointerdown", function (e) {
    dragging = true;
    moved = false;
    startY = e.clientY;
    startIndex = index;
    el.setPointerCapture(e.pointerId);
  });

  el.addEventListener("pointermove", function (e) {
    if (!dragging) return;
    const dy = startY - e.clientY;
    if (Math.abs(dy) > 4) moved = true;
    if (moved) setIndex(startIndex + Math.round(dy / 20));
  });

  el.addEventListener("pointerup", function () {
    if (!dragging) return;
    dragging = false;
    if (!moved) cycle();
  });

  el.addEventListener("pointercancel", function () {
    dragging = false;
  });

  el.addEventListener("keydown", function (e) {
    if (e.key === "ArrowUp" || e.key === "ArrowRight") setIndex(index + 1);
    else if (e.key === "ArrowDown" || e.key === "ArrowLeft")
      setIndex(index - 1);
    else if (e.key === "Home") setIndex(0);
    else if (e.key === "End") setIndex(labels.length - 1);
    else if (e.key === "Enter" || e.key === " ") cycle();
    else return;
    e.preventDefault();
  });

  draw();
  return { setIndex: setIndex };
}
