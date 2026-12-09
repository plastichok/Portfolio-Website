/* ========================================
   THE WEEK WHEEL

   Places every week ("station") around a ring
   and makes the circles near the mouse grow,
   like the macOS Dock. The circles next to the
   big one move aside to make room.

   - The ring slowly turns clockwise. It stops while
     the mouse is on a circle.
   - Move the mouse along the ring to pick a week.
   - Click a circle to open that week.
   - Scroll, or use the arrow keys, to step through the weeks.
     Enter opens the selected week.
   - On a phone: tap once to select, tap again to open.

   This file is loaded at the end of index.html with:

   <script src="radio.js"></script>
======================================== */


const wheel = document.querySelector("#wheel");
const stations = Array.from(wheel.querySelectorAll(".station"));
const count = stations.length;

const tunerTitle = document.querySelector("#tuner-title");

/* The title shown when no week is picked ("Code as Nature") */
const homeTitle = tunerTitle.textContent;


/* ----------------------------------------
   SETTINGS
---------------------------------------- */

/* How big the circle under the mouse gets */
const MAX_SCALE = 1.9;

/* The selected week stays a little bigger */
const SELECTED_SCALE = 1.2;

/* How smoothly the circles grow and shrink (0 to 1, higher = faster) */
const EASE = 0.18;

/* The ring's size, compared to the window */
const RING_SIZE = 0.37;

/* How many seconds the ring takes to turn all the way round */
const SPIN_SECONDS = 60;

/* Some visitors ask their computer to reduce motion: then it doesn't turn */
const stillRing = window.matchMedia("(prefers-reduced-motion: reduce)");


/* ----------------------------------------
   STATE
---------------------------------------- */

let centerX = 0;
let centerY = 0;
let radius = 0;
let base = 0;

/* Where the mouse is, or null when it is off the page */
let pointer = null;
let pointerType = "mouse";

/* "pointer" when the mouse picks the week, "keys" when the keyboard does */
let mode = "pointer";

let selected = -1;

/* The current size of every circle (1 = normal) */
let scales = stations.map(() => 1);

/*
The spot on the ring that stays still while the
circles around it grow, so the ring doesn't spin.
Measured in "stations": 0.5 is the middle of the first one.
*/
let anchor = 0.5;

/* How far the ring has turned, and how fast it is turning now */
let spin = 0;
let spinSpeed = 0;
let lastTime = performance.now();


/* ----------------------------------------
   LAYOUT

   Work out the size of the ring and the circles
   from the size of the window.
---------------------------------------- */

function layout() {
  const box = wheel.getBoundingClientRect();

  centerX = box.width / 2;
  centerY = box.height / 2;
  radius = Math.min(box.width, box.height) * RING_SIZE;

  /* Make the circles fill about three quarters of the ring */
  base = ((2 * Math.PI * radius) / count) * 0.74;

  /*
  Every circle is built at its BIGGEST size and shrunk with
  transform: scale(), so the previews stay sharp when they grow.
  */
  for (const station of stations) {
    station.style.width = base * MAX_SCALE + "px";
    station.style.height = base * MAX_SCALE + "px";
  }

  /* Keep the middle text inside the ring */
  wheel.style.setProperty("--inner", (radius - base) * 2 + "px");
}


/* The angle of station i when every circle is the same size.
   Week 1 sits at the top, the rest go clockwise. */
function restingAngle(i) {
  return -Math.PI / 2 + spin + (i / count) * Math.PI * 2;
}

function restingPosition(i) {
  const a = restingAngle(i);
  return {
    x: centerX + Math.cos(a) * radius,
    y: centerY + Math.sin(a) * radius
  };
}


/* ----------------------------------------
   HOW BIG SHOULD EACH CIRCLE BE?
---------------------------------------- */

function targetScales() {
  /* The point the circles grow around */
  let focus = null;
  let strength = 0;

  if (mode === "keys" && selected >= 0) {
    focus = restingPosition(selected);
    strength = 1;
  } else if (pointer) {
    focus = pointer;

    /* Only grow when the mouse is close to the ring */
    const fromCenter = Math.hypot(pointer.x - centerX, pointer.y - centerY);
    const fromRing = Math.abs(fromCenter - radius);
    strength = 1 - smoothstep(base * 0.8, base * 1.8, fromRing);
  }

  return stations.map((station, i) => {
    let s = 1;

    if (focus && strength > 0) {
      const p = restingPosition(i);
      const d = Math.hypot(p.x - focus.x, p.y - focus.y);

      /* A soft bump: biggest under the mouse, smaller further away */
      const spread = base * 0.9;
      const bump = Math.exp(-(d * d) / (2 * spread * spread));

      s = 1 + (MAX_SCALE - 1) * strength * bump;
    }

    if (i === selected) {
      s = Math.max(s, SELECTED_SCALE);
    }

    return s;
  });
}


function smoothstep(edge0, edge1, x) {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
}


/* ----------------------------------------
   WHICH WEEK IS UNDER THE MOUSE?
---------------------------------------- */

/* Is the mouse close enough to the ring to pick a week? */
function nearRing() {
  if (!pointer) return false;

  const fromCenter = Math.hypot(pointer.x - centerX, pointer.y - centerY);
  return Math.abs(fromCenter - radius) <= base * 1.1;
}

function updateFromPointer() {
  if (mode !== "pointer") return;

  /* Not on any circle: show "Code as Nature" again */
  if (!nearRing()) {
    deselect();
    return;
  }

  /* The mouse's position around the ring, in "stations" */
  let a = Math.atan2(pointer.y - centerY, pointer.x - centerX) + Math.PI / 2 - spin;
  a = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const position = (a / (Math.PI * 2)) * count;

  anchor = position + 0.5;
  select(Math.round(position) % count);
}


/* ----------------------------------------
   SELECTING A WEEK
---------------------------------------- */

function select(i) {
  if (i === selected) return;

  if (selected >= 0) {
    stations[selected].classList.remove("is-selected");
  }

  selected = i;
  const station = stations[i];
  station.classList.add("is-selected");

  /* Show its title in the middle (or its topic, if it has no title) */
  showTitle(station.dataset.title || station.dataset.topic || "");
}


function deselect() {
  if (selected < 0) return;

  stations[selected].classList.remove("is-selected");
  selected = -1;
  showTitle(homeTitle);
}


function showTitle(text) {
  tunerTitle.textContent = text;

  /* Restart the little fade-in */
  wheel.classList.remove("tuned");
  void wheel.offsetWidth;
  wheel.classList.add("tuned");
}


function step(direction) {
  mode = "keys";
  const next = selected < 0 ? 0 : (selected + direction + count) % count;
  anchor = next + 0.5;
  select(next);
}


/* ----------------------------------------
   DRAWING EVERY FRAME
---------------------------------------- */

/* Is the mouse resting on one of the circles? */
function isHovering() {
  if (!pointer || mode !== "pointer") return false;

  const fromCenter = Math.hypot(pointer.x - centerX, pointer.y - centerY);
  return Math.abs(fromCenter - radius) < base * 0.75;
}


function frame(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;

  /*
  Turn clockwise, unless the mouse is on a circle
  or a week was picked with the keyboard or a tap.
  The speed eases in and out, so it never jumps.
  */
  const paused = isHovering() || mode === "keys" || stillRing.matches;
  const targetSpeed = paused ? 0 : (Math.PI * 2) / SPIN_SECONDS;
  spinSpeed += (targetSpeed - spinSpeed) * Math.min(dt * 4, 1);
  spin = (spin + spinSpeed * dt) % (Math.PI * 2);

  /* The ring turns under a still mouse too, so check every frame */
  updateFromPointer();

  const targets = targetScales();

  for (let i = 0; i < count; i++) {
    scales[i] += (targets[i] - scales[i]) * EASE;
  }

  /*
  Share the ring between the circles: a bigger circle
  takes a bigger slice, so its neighbours move aside.
  */
  let total = 0;
  for (const s of scales) total += s;

  /* How much of the ring comes before each station's middle */
  const before = [];
  let sum = 0;
  for (let i = 0; i < count; i++) {
    before.push(sum + scales[i] / 2);
    sum += scales[i];
  }

  /* The same for the anchor, so that spot stays where it was */
  const anchorIndex = Math.floor(anchor) % count;
  const anchorFraction = anchor - Math.floor(anchor);
  let anchorBefore = 0;
  for (let i = 0; i < anchorIndex; i++) anchorBefore += scales[i];
  anchorBefore += anchorFraction * scales[anchorIndex];

  const anchorAngle = -Math.PI / 2 + spin + ((anchor - 0.5) / count) * Math.PI * 2;

  for (let i = 0; i < count; i++) {
    const angle = anchorAngle + ((before[i] - anchorBefore) / total) * Math.PI * 2;

    const x = centerX + Math.cos(angle) * radius;
    const y = centerY + Math.sin(angle) * radius;

    /* The circle is built at MAX_SCALE, so shrink it to its current size */
    const shrink = scales[i] / MAX_SCALE;

    const station = stations[i];
    station.style.transform =
      `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${shrink})`;

    /* Bigger circles sit on top */
    station.style.zIndex = Math.round(scales[i] * 100);
  }

  requestAnimationFrame(frame);
}


/* ----------------------------------------
   MOUSE AND TOUCH
---------------------------------------- */

window.addEventListener("pointermove", (event) => {
  const box = wheel.getBoundingClientRect();

  pointer = {
    x: event.clientX - box.left,
    y: event.clientY - box.top
  };
  pointerType = event.pointerType;
  mode = "pointer";

  updateFromPointer();
});

window.addEventListener("pointerdown", (event) => {
  pointerType = event.pointerType;

  /* Tapping or clicking outside the circles lets the ring turn again */
  if (!event.target.closest(".station")) {
    mode = "pointer";
    if (event.pointerType !== "mouse") pointer = null;
  }
});

/* A finger lifted off the screen is no longer "on" a circle */
window.addEventListener("pointerup", (event) => {
  if (event.pointerType !== "mouse") pointer = null;
});

/* The mouse left the window: everything shrinks back */
document.documentElement.addEventListener("pointerleave", () => {
  pointer = null;
});


stations.forEach((station, i) => {
  /*
  On a touch screen there is no hover,
  so the first tap selects and the second tap opens.
  */
  station.addEventListener("click", (event) => {
    if (pointerType === "touch" && i !== selected) {
      event.preventDefault();
      mode = "keys";
      anchor = i + 0.5;
      select(i);
    }
  });

  /* Moving through the weeks with the Tab key */
  station.addEventListener("focus", () => {
    if (mode === "keys" || pointerType !== "mouse") {
      anchor = i + 0.5;
      select(i);
    }
  });
});


/* ----------------------------------------
   KEYBOARD AND SCROLL WHEEL
---------------------------------------- */

window.addEventListener("keydown", (event) => {
  if (event.key === "ArrowRight" || event.key === "ArrowDown") {
    step(1);
  } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
    step(-1);
  } else if (event.key === "Tab") {
    mode = "keys";
    return;
  } else {
    return;
  }

  event.preventDefault();

  /* Focus the link, so Enter opens it */
  stations[selected].focus({ preventScroll: true });
});


/* Scrolling steps through the weeks, one at a time */
let lastScroll = 0;

window.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();

    const now = performance.now();
    if (now - lastScroll < 140 || Math.abs(event.deltaY) < 4) return;
    lastScroll = now;

    step(event.deltaY > 0 ? 1 : -1);
  },
  { passive: false }
);


window.addEventListener("resize", layout);


/* ----------------------------------------
   START
---------------------------------------- */

layout();
requestAnimationFrame(frame);
