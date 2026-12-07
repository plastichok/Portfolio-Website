/*
 * Week 9: Who Is Moving the Planchette?
 *
 * A ouija board that everyone on this page pushes at the same time.
 *
 * - Press on the planchette and drag to push it.
 * - Everyone who is holding it pulls at once: it moves towards the
 *   AVERAGE of all the hands, plus a small drift nobody controls.
 * - Rest it on a letter and the board spells it out.
 * - YES and NO answer, GOODBYE clears the board.
 * - Leave the board alone and it starts spelling on its own.
 *
 * An interface tells us which actions are possible and shapes them.
 * Here no single person is in control of the pointer: every message
 * comes from the crowd, the drift, and the board's own rules.
 *
 * Networking uses p5.party (https://p5party.org).
 * The planchette's movement runs in ONE visitor's browser and is
 * copied to everyone else.
 */

// -----------------------------------
// SETTINGS
// -----------------------------------

const W = 640;
const H = 480;

const SERVER = "wss://demoserver.p5party.org";
const APP_NAME = "code-as-nature-f26_planchette";

// How long the planchette must rest on a letter to pick it (seconds)
const DWELL_TIME = 0.9;

// Faster than this, it is "passing over" a letter, not resting on it
const REST_SPEED = 45;

// How long nobody must touch the board before it moves on its own
const SPIRIT_DELAY = 15;

// The longest message shown
const MAX_MESSAGE = 26;

// What the board says when it is left alone
const SPIRIT_WORDS = [
  "HELLO",
  "WHO IS THERE",
  "I SEE YOU",
  "LOOK BEHIND YOU",
  "I AM THE INTERFACE",
  "CLICK",
  "YES",
  "NO",
  "LOG OFF",
  "STAY",
  "GOODBYE"
];

// -----------------------------------
// SHARED DATA
// -----------------------------------

let board;
let me;
let guests;

// -----------------------------------
// LOCAL STATE
// -----------------------------------

let sim = null;
let amBrain = false;

// Smoothed position for drawing
let shown = { x: W / 2, y: 300 };

// Every place the planchette can point at
let targets = [];

// Where I grabbed the planchette, so it doesn't jump to my mouse
let grabOffset = null;

// Effects
let flashes = [];
let goodbyeTime = -9999;

// Is my mouse over the canvas right now?
let mouseOver = false;

let previewMode = window.previewMode === true;
let viewScale = 1;
let viewX = 0;
let viewY = 0;


function preload() {
  partyConnect(SERVER, APP_NAME);

  board = partyLoadShared("board", {
    x: W / 2,
    y: 300,
    vx: 0,
    vy: 0,
    message: "",
    hit: "",
    dwell: 0,
    lastPick: "",
    idle: 0,
    spirit: false,
    word: "",
    wordIndex: 0
  });

  me = partyLoadMyShared({
    id: Math.random().toString(36).slice(2),
    preview: previewMode,
    awake: document.visibilityState === "visible",
    touching: false,
    tx: 0,
    ty: 0,
    mx: -100,
    my: -100
  });
}


function setup() {
  if (previewMode) {
    createCanvas(windowWidth, windowHeight);
  } else {
    let cnv = createCanvas(W, H);
    cnv.parent("sketch");
    cnv.elt.style.touchAction = "none";

    cnv.elt.addEventListener("pointerenter", () => (mouseOver = true));
    cnv.elt.addEventListener("pointerleave", () => (mouseOver = false));
  }

  updateViewScale();

  guests = partyLoadGuestShareds();
  makeTargets();

  partySubscribe("pick", onPick);
  partySubscribe("goodbye", onGoodbye);

  document.addEventListener("visibilitychange", () => {
    me.awake = document.visibilityState === "visible";
    if (!me.awake) me.touching = false;
  });

  textFont("Georgia");
}


function draw() {
  let dt = min(deltaTime / 1000, 0.1);

  // -----------------------------------
  // WHO IS THE BRAIN?
  // -----------------------------------

  let wasBrain = amBrain;
  amBrain = findBrain() === me;

  if (amBrain && !wasBrain) {
    sim = cleanBoard(board);
  }

  if (amBrain) {
    stepBoard(sim, dt);

    if (frameCount % 2 === 0) {
      // Send a copy, so p5.party sees a new object every time
      partySetShared(board, JSON.parse(JSON.stringify(sim)));
    }
  }

  let b = amBrain ? sim : cleanBoard(board);

  shown.x = lerp(shown.x, b.x, amBrain ? 1 : 0.3);
  shown.y = lerp(shown.y, b.y, amBrain ? 1 : 0.3);

  // -----------------------------------
  // MY HAND
  // -----------------------------------

  if (!previewMode) {
    let mx = mouseX;
    let my = mouseY;

    if (me.touching && grabOffset) {
      me.tx = round(mx - grabOffset.x);
      me.ty = round(my - grabOffset.y);
    }

    // Others see my hand only while my mouse is over the board
    if (frameCount % 2 === 0) {
      me.mx = mouseOver || me.touching ? round(mx) : -100;
      me.my = mouseOver || me.touching ? round(my) : -100;
    }
  }

  // -----------------------------------
  // DRAW
  // -----------------------------------

  background(12);

  push();
  translate(viewX, viewY);
  scale(viewScale);

  drawBoard(b);
  drawHands();
  drawPlanchette(b);
  drawFlashes(dt);
  drawMessage(b);

  if (!previewMode) {
    drawHUD(b);
  }

  pop();

  if (!previewMode) {
    let overPlanchette = dist(mouseX, mouseY, shown.x, shown.y + 20) < 55;
    cursor(me.touching ? "grabbing" : overPlanchette ? "grab" : ARROW);
  }
}


// ========================================
// THE BOARD LAYOUT
// ========================================

function makeTargets() {
  targets = [];

  // First arc: A to M
  let row1 = "ABCDEFGHIJKLM";
  for (let i = 0; i < row1.length; i++) {
    let a = map(i, 0, row1.length - 1, radians(208), radians(332));
    targets.push({
      id: row1[i],
      label: row1[i],
      x: W / 2 + cos(a) * 265,
      y: 430 + sin(a) * 265,
      r: 20,
      size: 30
    });
  }

  // Second arc: N to Z
  let row2 = "NOPQRSTUVWXYZ";
  for (let i = 0; i < row2.length; i++) {
    let a = map(i, 0, row2.length - 1, radians(207), radians(333));
    targets.push({
      id: row2[i],
      label: row2[i],
      x: W / 2 + cos(a) * 200,
      y: 430 + sin(a) * 200,
      r: 20,
      size: 30
    });
  }

  // Numbers
  let row3 = "1234567890";
  for (let i = 0; i < row3.length; i++) {
    targets.push({
      id: row3[i],
      label: row3[i],
      x: map(i, 0, row3.length - 1, 200, 440),
      y: 385,
      r: 14,
      size: 20
    });
  }

  // Words
  targets.push({ id: "YES", label: "YES", x: 75, y: 115, r: 34, size: 26 });
  targets.push({ id: "NO", label: "NO", x: W - 75, y: 115, r: 34, size: 26 });
  targets.push({ id: "GOODBYE", label: "GOODBYE", x: W / 2, y: 435, r: 38, size: 22 });
}


function targetAt(x, y) {
  let best = null;
  let bestD = Infinity;

  for (let t of targets) {
    let d = dist(x, y, t.x, t.y);
    if (d < t.r && d < bestD) {
      best = t;
      bestD = d;
    }
  }

  return best;
}


function findTarget(id) {
  return targets.find((t) => t.id === id);
}


// ========================================
// THE BRAIN
// ========================================

function findBrain() {
  let best = null;

  for (let g of guests) {
    if (!g || typeof g.id !== "string") continue;
    if (!g.awake || g.preview) continue;

    if (best === null || g.id < best.id) {
      best = g;
    }
  }

  return best;
}


function cleanBoard(src) {
  let num = (v, d) => (typeof v === "number" && isFinite(v) ? v : d);
  let str = (v, d) => (typeof v === "string" ? v : d);

  return {
    x: num(src.x, W / 2),
    y: num(src.y, 300),
    vx: num(src.vx, 0),
    vy: num(src.vy, 0),
    message: str(src.message, ""),
    hit: str(src.hit, ""),
    dwell: num(src.dwell, 0),
    lastPick: str(src.lastPick, ""),
    idle: num(src.idle, 0),
    spirit: src.spirit === true,
    word: str(src.word, ""),
    wordIndex: num(src.wordIndex, 0)
  };
}


function stepBoard(s, dt) {
  // ---- WHO IS PUSHING? ----

  let hands = guests.filter(
    (g) => g && g.touching && !g.preview &&
      typeof g.tx === "number" && typeof g.ty === "number"
  );

  let goal = null;
  let pull = 12;
  let damping = 7;

  if (hands.length > 0) {
    // Everyone's hands averaged together
    let sx = 0;
    let sy = 0;
    for (let g of hands) {
      sx += g.tx;
      sy += g.ty;
    }
    goal = { x: sx / hands.length, y: sy / hands.length };

    s.idle = 0;
    s.spirit = false;
  } else {
    s.idle += dt;

    // Nobody here for a while: the board takes over
    if (s.idle > SPIRIT_DELAY && !s.spirit) {
      s.spirit = true;
      s.word = random(SPIRIT_WORDS);
      s.wordIndex = 0;
      s.lastPick = "";
    }

    if (s.spirit) {
      goal = spiritGoal(s);
      pull = 3;
      damping = 3.5;
    }
  }

  // ---- MOVE ----

  let ax = -damping * s.vx;
  let ay = -damping * s.vy;

  if (goal) {
    // Pull towards the goal, like a spring
    let dx = constrain(goal.x - s.x, -250, 250);
    let dy = constrain(goal.y - s.y, -250, 250);
    ax += pull * dx;
    ay += pull * dy;

    // The drift nobody controls. Stronger with fewer hands.
    let t = millis() / 1000;
    let drift = hands.length === 0 ? 60 : hands.length === 1 ? 260 : 160;
    ax += (noise(t * 0.7) - 0.5) * 2 * drift;
    ay += (noise(t * 0.7 + 100) - 0.5) * 2 * drift;
  }

  s.vx += ax * dt;
  s.vy += ay * dt;

  // Speed limit
  let speed = sqrt(s.vx * s.vx + s.vy * s.vy);
  if (speed > 450) {
    s.vx *= 450 / speed;
    s.vy *= 450 / speed;
  }

  s.x = constrain(s.x + s.vx * dt, 30, W - 30);
  s.y = constrain(s.y + s.vy * dt, 40, H - 40);

  // ---- PICK A LETTER ----

  let t = targetAt(s.x, s.y);
  let id = t ? t.id : "";

  if (id !== s.hit) {
    s.hit = id;
    s.dwell = 0;
  }

  // Moved away from the last letter: it can be picked again
  if (id !== s.lastPick) {
    s.lastPick = id === "" ? "" : s.lastPick;
  }

  let resting = speed < REST_SPEED;

  // Only spell while someone is holding it, or the board is moving by itself.
  // The board spelling on its own may repeat a letter (HELLO).
  let someoneMoving = hands.length > 0 || s.spirit;
  let canPick = id !== "" && someoneMoving && (id !== s.lastPick || s.spirit);

  if (canPick && resting) {
    s.dwell += dt / DWELL_TIME;
  } else {
    s.dwell = max(0, s.dwell - dt * 2);
  }

  if (s.dwell >= 1) {
    s.dwell = 0;
    s.lastPick = id;
    pick(s, t);
  }
}


// Where the board wants to go when it spells on its own
function spiritGoal(s) {
  let word = s.word;

  // Whole-word answers
  if (word === "YES" || word === "NO" || word === "GOODBYE") {
    if (s.wordIndex > 0) return finishSpiritWord(s);
    return findTarget(word);
  }

  // Skip spaces
  while (s.wordIndex < word.length && word[s.wordIndex] === " ") {
    s.message = trimMessage(s.message + " ");
    s.wordIndex++;
  }

  if (s.wordIndex >= word.length) return finishSpiritWord(s);

  return findTarget(word[s.wordIndex]);
}


function finishSpiritWord(s) {
  // Rest for a moment, then spell something else
  s.spirit = false;
  s.idle = SPIRIT_DELAY - 4;
  return null;
}


function pick(s, t) {
  if (t.id === "GOODBYE") {
    s.message = "";
    s.lastPick = "GOODBYE";
    if (s.spirit) s.wordIndex++;
    partyEmit("goodbye", {});
    return;
  }

  if (t.id === "YES" || t.id === "NO") {
    s.message = trimMessage(s.message.trim() + " " + t.id + " ");
  } else {
    s.message = trimMessage(s.message + t.id);
  }

  // The board spelling on its own: move to the next letter,
  // but only if it landed on the one it wanted
  if (s.spirit) {
    let want = s.word === "YES" || s.word === "NO" ? s.word : s.word[s.wordIndex];
    if (t.id === want) s.wordIndex++;
  }

  partyEmit("pick", { id: t.id });
}


function trimMessage(m) {
  m = m.replace(/\s+/g, " ").replace(/^\s+/, "");
  if (m.length > MAX_MESSAGE) m = m.slice(m.length - MAX_MESSAGE);
  return m;
}


// ========================================
// EVENTS
// ========================================

function onPick(data) {
  if (!data || typeof data.id !== "string") return;
  let t = findTarget(data.id);
  if (t) flashes.push({ t, life: 1 });
}


function onGoodbye() {
  goodbyeTime = millis();
  let t = findTarget("GOODBYE");
  if (t) flashes.push({ t, life: 1 });
}


// ========================================
// MOUSE
// ========================================

function mousePressed() {
  if (previewMode) return;
  if (mouseX < 0 || mouseX > W || mouseY < 0 || mouseY > H) return;

  // You have to put your hand on the planchette
  if (dist(mouseX, mouseY, shown.x, shown.y + 20) < 55) {
    grabOffset = { x: mouseX - shown.x, y: mouseY - shown.y };
    me.tx = round(shown.x);
    me.ty = round(shown.y);
    me.touching = true;
  }
}


function mouseReleased() {
  me.touching = false;
  grabOffset = null;
}


// ========================================
// DRAWING
// ========================================

function drawBoard(b) {
  // A faint frame
  noFill();
  stroke(255, 60);
  strokeWeight(1);
  rect(12, 12, W - 24, H - 24, 18);

  // Sun and moon in the corners
  noStroke();
  fill(255, 140);
  textAlign(CENTER, CENTER);
  textSize(30);
  text("☼", 75, 62);
  text("☾", W - 75, 62);

  // Letters, numbers and words
  for (let t of targets) {
    let isHit = b.hit === t.id;

    fill(255, isHit ? 255 : 190);
    textSize(t.size);
    textStyle(t.id.length > 1 ? ITALIC : NORMAL);
    text(t.label, t.x, t.y);
  }

  textStyle(NORMAL);
}


function drawPlanchette(b) {
  let x = shown.x;
  let y = shown.y;
  let lens = 17;

  push();
  translate(x, y);

  // A little tilt in the direction it is moving
  rotate(constrain(b.vx * 0.0008, -0.25, 0.25));

  // The body: a teardrop shape with the lens at its tip,
  // with a hole cut out so you can see the letter underneath
  fill(235, 225, 205, 215);
  stroke(255);
  strokeWeight(1.5);

  beginShape();
  vertex(0, -lens - 14);
  bezierVertex(40, -lens - 10, 58, 40, 46, 70);
  bezierVertex(30, 92, -30, 92, -46, 70);
  bezierVertex(-58, 40, -40, -lens - 10, 0, -lens - 14);

  // The hole (drawn the other way around)
  beginContour();
  for (let a = TWO_PI; a > 0; a -= 0.2) {
    vertex(cos(a) * lens, sin(a) * lens);
  }
  endContour();
  endShape(CLOSE);

  // Little feet
  noStroke();
  fill(60);
  ellipse(-30, 70, 7, 7);
  ellipse(30, 70, 7, 7);

  // Decoration
  fill(60);
  textSize(16);
  textAlign(CENTER, CENTER);
  text("✧", 0, 45);

  // A ring around the lens fills up while it rests on a letter
  if (b.dwell > 0.02) {
    noFill();
    stroke(255);
    strokeWeight(3);
    arc(0, 0, lens * 2 + 8, lens * 2 + 8, -HALF_PI, -HALF_PI + TWO_PI * min(b.dwell, 1));
  }

  pop();
}


// Everyone's hands: a dot where their mouse is,
// and a thread to the planchette while they are holding it
function drawHands() {
  for (let g of guests) {
    if (!g || g.preview) continue;

    if (g.touching && typeof g.tx === "number" && typeof g.mx === "number") {
      stroke(255, g === me ? 140 : 90);
      strokeWeight(1);
      line(g.mx, g.my, shown.x, shown.y + 20);

      noStroke();
      fill(255, g === me ? 220 : 160);
      ellipse(g.mx, g.my, 12, 12);
    } else if (g !== me && typeof g.mx === "number") {
      noStroke();
      fill(255, 70);
      ellipse(g.mx, g.my, 6, 6);
    }
  }
}


function drawMessage(b) {
  let since = millis() - goodbyeTime;

  textAlign(CENTER, CENTER);
  noStroke();

  if (since < 2000) {
    fill(255, map(since, 0, 2000, 255, 0));
    textSize(30);
    textStyle(ITALIC);
    text("goodbye", W / 2, 55);
    textStyle(NORMAL);
    return;
  }

  // The message, with a blinking line after it
  let cursorMark = frameCount % 60 < 30 ? "_" : " ";
  fill(255);
  textSize(26);
  text(b.message + cursorMark, W / 2, 55);
}


function drawFlashes(dt) {
  for (let f of flashes) {
    f.life -= dt * 1.2;

    noFill();
    stroke(255, 255 * max(f.life, 0));
    strokeWeight(2);
    let r = f.t.r * 2 + (1 - f.life) * 40;
    ellipse(f.t.x, f.t.y, r, r);
  }

  flashes = flashes.filter((f) => f.life > 0);
}


function drawHUD(b) {
  let people = guests.filter((g) => g && !g.preview);
  let holding = people.filter((g) => g.touching).length;

  noStroke();
  fill(255, 150);
  textSize(12);
  textAlign(CENTER, CENTER);

  let line1;
  if (b.spirit) {
    line1 = "nobody is touching it.";
  } else if (holding === 0) {
    line1 = people.length + (people.length === 1 ? " person" : " people") +
      " at the board · press on the planchette to push it";
  } else {
    line1 = holding + (holding === 1 ? " hand" : " hands") + " on the planchette";
  }

  text(line1, W / 2, H - 22);
  textAlign(CENTER, CENTER);
}


// ========================================
// PREVIEW SCALING
// ========================================

function updateViewScale() {
  if (!previewMode) return;

  viewScale = max(width / W, height / H);
  viewX = (width - W * viewScale) / 2;
  viewY = (height - H * viewScale) / 2;
}


function windowResized() {
  if (previewMode) {
    resizeCanvas(windowWidth, windowHeight);
    updateViewScale();
  }
}
