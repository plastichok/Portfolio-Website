/*
 * Week 8: Someone's Pet
 *
 * One creature, raised by everyone who has this page open.
 *
 * - Click on the creature to pet it.
 * - Click anywhere else to drop food. Each visitor drops a different snack.
 * - Feed it too much and it burps everything back up.
 * - Pet it with someone else at the same time for a GROUP HUG.
 * - Leave it alone and it falls asleep. Forget to feed it and it gets sad.
 *
 * Networking uses p5.party (https://p5party.org).
 * There is no server of our own: the creature's "brain" (its hunger,
 * where it walks, what it eats) runs inside ONE visitor's browser,
 * and p5.party copies the result to everyone else.
 * Who that visitor is can change at any moment, like in Lauren Lee
 * McCarthy's SOMEONE, the thing taking care of you is somebody, somewhere.
 */

// -----------------------------------
// SETTINGS
// -----------------------------------

// The sketch is drawn at 640 x 480.
// In the homepage preview it is scaled up to fill the square.
const W = 640;
const H = 480;

// The ground the creature walks on
const FLOOR = 420;

// The creature's normal size (radius)
const BASE_SIZE = 50;

// Past this size it burps
const BURP_SIZE = 105;

// Everyone using this server + app name shares the same creature
const SERVER = "wss://demoserver.p5party.org";
const APP_NAME = "code-as-nature-f26_someones-pet";

// Colours
const INK = "#2b1b3d";
const SKY_TOP = "#bfe6ff";
const SKY_BOTTOM = "#ffe3cc";
const GRASS = "#69db7c";
const GRASS_DARK = "#2f9e44";
const HAPPY_COLOR = "#ff6fa5";
const SAD_COLOR = "#6c8cff";
const STARVING_COLOR = "#a8a3b3";
const HEART_COLOR = "#ff3d7f";

// Each visitor gets one snack to drop
const SNACKS = ["🍙", "🐟", "🍩", "🥕", "🍓", "🧀", "🍪", "🍤", "🥟", "🍌"];

// -----------------------------------
// SHARED DATA
// -----------------------------------

// The creature itself: shared by everyone
let pet;

// My own data (where my mouse is, which snack I drop):
// everyone else can see it
let me;

// Everyone's own data, including mine
let guests;

// -----------------------------------
// LOCAL STATE (only in this browser)
// -----------------------------------

// If I am running the creature's brain, this holds the simulation.
// It is copied into the shared "pet" object a few times per second.
let sim = null;
let amBrain = false;

// What is drawn on screen. Moves smoothly towards the shared values,
// so the creature doesn't jump when updates arrive.
let shown = { x: W / 2, size: BASE_SIZE };

// Little effects: hearts, crumbs, words
let particles = [];

// When something last happened, for faces and speech bubbles
let lastChomp = -9999;
let lastHug = -9999;
let lastBurp = -9999;

// Who petted the creature recently (only used by the brain)
let recentPets = [];

// Is my mouse over the canvas right now?
let mouseOver = false;

// Preview mode is turned on by preview.html
let previewMode = window.previewMode === true;

// The preview is scaled to fill its square
let viewScale = 1;
let viewX = 0;
let viewY = 0;


function preload() {
  partyConnect(SERVER, APP_NAME);

  pet = partyLoadShared("pet", {
    x: W / 2,
    size: BASE_SIZE,
    full: 70,
    happy: 70,
    idle: 0,
    sleeping: false,
    fed: 0,
    food: []
  });

  me = partyLoadMyShared({
    id: Math.random().toString(36).slice(2),
    preview: previewMode,
    awake: document.visibilityState === "visible",
    snack: random(SNACKS),
    x: -100,
    y: -100,
    inside: false
  });
}


function setup() {
  if (previewMode) {
    createCanvas(windowWidth, windowHeight);
  } else {
    let cnv = createCanvas(W, H);
    cnv.parent("sketch");

    // Stop phones from scrolling the page while you tap the canvas
    cnv.elt.style.touchAction = "none";

    // Only show my mouse to others while it is over the canvas
    cnv.elt.addEventListener("pointerenter", () => (mouseOver = true));
    cnv.elt.addEventListener("pointerleave", () => (mouseOver = false));
  }

  updateViewScale();

  guests = partyLoadGuestShareds();

  // Things that happen once, sent to everyone
  partySubscribe("feed", onFeed);
  partySubscribe("pet", onPet);
  partySubscribe("chomp", onChomp);
  partySubscribe("burp", onBurp);
  partySubscribe("hug", onHug);

  // When this tab is hidden, its draw() stops,
  // so it must stop being the creature's brain.
  document.addEventListener("visibilitychange", () => {
    me.awake = document.visibilityState === "visible";
  });

  textAlign(CENTER, CENTER);
}


function draw() {
  let dt = min(deltaTime / 1000, 0.1);

  // -----------------------------------
  // WHO IS THE BRAIN?
  // -----------------------------------

  let wasBrain = amBrain;
  amBrain = findBrain() === me;

  // I just became the brain: continue from the shared state
  if (amBrain && !wasBrain) {
    sim = cleanPet(pet);
    recentPets = [];
  }

  if (amBrain) {
    stepPet(sim, dt);

    // Send the result to everyone, about 30 times per second
    if (frameCount % 2 === 0) {
      // Send a copy, so p5.party sees a new object every time
      partySetShared(pet, JSON.parse(JSON.stringify(sim)));
    }
  }

  // The values to draw: my own simulation, or the shared one
  let p = amBrain ? sim : cleanPet(pet);

  shown.x = lerp(shown.x, p.x, amBrain ? 1 : 0.25);
  shown.size = lerp(shown.size, p.size, 0.2);

  // -----------------------------------
  // MY MOUSE
  // -----------------------------------

  if (!previewMode && frameCount % 2 === 0) {
    me.inside = mouseOver;
    me.x = round(mouseX);
    me.y = round(mouseY);
  }

  // -----------------------------------
  // DRAW
  // -----------------------------------

  background(255);

  push();
  translate(viewX, viewY);
  scale(viewScale);

  drawSky();
  drawGround();
  drawFood(p.food);
  drawPet(p);
  drawParticles(dt);
  drawCursors();

  if (!previewMode) {
    drawHUD(p);
  }

  pop();

  // Show a pointer hand over the creature
  if (!previewMode) {
    let overPet = dist(mouseX, mouseY, shown.x, petY(p)) < shown.size;
    cursor(overPet ? HAND : ARROW);
  }
}


// ========================================
// THE BRAIN
//
// Only one visitor runs this at a time:
// the awake, non-preview guest with the smallest id.
// Everyone can work this out on their own and they will all agree.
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


// Make a clean copy of the shared pet, filling in anything missing
// (an older version of this sketch might have saved different data)
function cleanPet(src) {
  let num = (v, d) => (typeof v === "number" && isFinite(v) ? v : d);

  let food = Array.isArray(src.food) ? src.food : [];

  return {
    x: num(src.x, W / 2),
    size: num(src.size, BASE_SIZE),
    full: num(src.full, 70),
    happy: num(src.happy, 70),
    idle: num(src.idle, 0),
    sleeping: src.sleeping === true,
    fed: num(src.fed, 0),
    food: food
      .filter((f) => f && typeof f.x === "number" && typeof f.y === "number")
      .map((f) => ({
        x: f.x,
        y: f.y,
        vx: num(f.vx, 0),
        vy: num(f.vy, 0),
        age: num(f.age, 0),
        s: typeof f.s === "string" ? f.s : "🍙"
      }))
  };
}


function stepPet(s, dt) {
  // Hunger and happiness slowly run out
  s.full = max(0, s.full - 1.2 * dt);
  s.happy = max(0, s.happy - 0.7 * dt);

  // Digest: shrink back to normal size
  if (s.size > BASE_SIZE) {
    s.size = max(BASE_SIZE, s.size - 2 * dt);
  }

  // Left alone for too long: fall asleep
  s.idle += dt;
  if (s.idle > 25) {
    s.sleeping = true;
  }

  // ---- FOOD FALLS ----

  for (let f of s.food) {
    f.vy += 900 * dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.vx *= 0.98;

    // Bounce on the ground
    if (f.y > FLOOR - 10) {
      f.y = FLOOR - 10;
      f.vy *= -0.3;
      f.vx *= 0.7;
      if (abs(f.vy) < 30) f.vy = 0;
    }

    // Bounce off the walls
    if (f.x < 12 || f.x > W - 12) {
      f.x = constrain(f.x, 12, W - 12);
      f.vx *= -0.6;
    }

    f.age += dt;
  }

  // Old food goes away
  s.food = s.food.filter((f) => f.age < 30);

  // ---- WHERE TO WALK ----

  let targetX = null;
  let speed = 60;

  let onGround = s.food.filter((f) => f.y >= FLOOR - 14);

  if (s.sleeping) {
    // Sleeping: food that lands nearby wakes it up
    for (let f of onGround) {
      if (abs(f.x - s.x) < 90) {
        s.sleeping = false;
        s.idle = 0;
      }
    }
  }

  if (!s.sleeping) {
    if (onGround.length > 0) {
      // Go for the nearest snack. Faster when hungry.
      let nearest = onGround[0];
      for (let f of onGround) {
        if (abs(f.x - s.x) < abs(nearest.x - s.x)) nearest = f;
      }
      targetX = nearest.x;
      speed = s.full < 40 ? 170 : 110;
    } else {
      // No food: walk towards the people
      let people = guests.filter((g) => g && g.inside && !g.preview);
      if (people.length > 0) {
        let sum = 0;
        for (let g of people) sum += g.x;
        targetX = sum / people.length;
      }
    }

    // Very hungry or sad: moves slowly
    if (s.full < 15 || s.happy < 15) speed *= 0.4;

    if (targetX !== null) {
      let dx = targetX - s.x;
      if (abs(dx) > 6) {
        s.x += Math.sign(dx) * min(abs(dx), speed * dt);
      }
    }
  }

  s.x = constrain(s.x, s.size, W - s.size);

  // ---- EAT ----

  for (let f of onGround) {
    if (!s.sleeping && abs(f.x - s.x) < s.size * 0.7) {
      f.eaten = true;
      s.full = min(100, s.full + 15);
      s.happy = min(100, s.happy + 4);
      s.size += 9;
      s.fed += 1;
      partyEmit("chomp", { x: round(f.x), s: f.s });
    }
  }
  s.food = s.food.filter((f) => !f.eaten);

  // ---- TOO MUCH FOOD: BURP ----

  if (s.size > BURP_SIZE) {
    s.size = BASE_SIZE + 5;
    s.happy = max(0, s.happy - 15);

    // Everything on the floor flies away
    for (let f of s.food) {
      f.vx = random(-500, 500);
      f.vy = random(-700, -300);
    }

    partyEmit("burp", { x: round(s.x) });
  }
}


// ========================================
// EVENTS
// Anyone can send these. Only the brain changes the creature.
// Everyone draws the effects.
// ========================================

function onFeed(data) {
  if (!amBrain || !sim || !data) return;
  if (typeof data.x !== "number" || typeof data.y !== "number") return;

  sim.food.push({
    x: constrain(data.x, 12, W - 12),
    y: constrain(data.y, 0, FLOOR - 10),
    vx: 0,
    vy: 0,
    age: 0,
    s: typeof data.s === "string" ? data.s : "🍙"
  });

  // Not too much food at once
  if (sim.food.length > 25) sim.food.shift();

  sim.idle = 0;
}


function onPet(data) {
  if (!data) return;

  // Everyone: draw hearts where it was petted
  for (let i = 0; i < 3; i++) {
    addParticle(data.x, data.y, "♥", random(-60, 60), random(-120, -60), 18, HEART_COLOR);
  }

  if (!amBrain || !sim) return;

  sim.happy = min(100, sim.happy + 8);
  sim.sleeping = false;
  sim.idle = 0;

  // Two or more different people petting within 2.5 seconds: GROUP HUG
  let now = millis();
  recentPets.push({ by: data.by, time: now });
  recentPets = recentPets.filter((r) => now - r.time < 2500);

  let people = new Set(recentPets.map((r) => r.by));
  if (people.size >= 2) {
    sim.happy = 100;
    recentPets = [];
    partyEmit("hug", { x: round(sim.x) });
  }
}


function onChomp(data) {
  lastChomp = millis();
  if (!data) return;

  for (let i = 0; i < 6; i++) {
    addParticle(data.x, FLOOR - 15, "●", random(-90, 90), random(-200, -80), 8, "#e8a33d");
  }
}


function onBurp(data) {
  lastBurp = millis();
  if (!data) return;
  addParticle(data.x, petY({ size: BASE_SIZE }) - 80, "BURP!", 0, -40, 32, "#37b24d");
}


function onHug(data) {
  lastHug = millis();
  if (!data) return;

  for (let i = 0; i < 20; i++) {
    let a = random(TWO_PI);
    let rainbow = ["#ff4d6d", "#ff922b", "#fcc419", "#51cf66", "#339af0", "#845ef7"];
    addParticle(data.x, FLOOR - 60, "♥", cos(a) * 200, sin(a) * 200 - 80, 18, random(rainbow));
  }
  addParticle(data.x, FLOOR - 150, "GROUP HUG", 0, -30, 28, HEART_COLOR);
}


// ========================================
// MOUSE
// ========================================

function mousePressed() {
  if (previewMode) return;

  // Ignore clicks outside the canvas
  if (mouseX < 0 || mouseX > W || mouseY < 0 || mouseY > H) return;

  let p = amBrain ? sim : cleanPet(pet);
  let d = dist(mouseX, mouseY, shown.x, petY(p));

  if (d < shown.size) {
    partyEmit("pet", { by: me.id, x: round(mouseX), y: round(mouseY) });
  } else {
    partyEmit("feed", { x: round(mouseX), y: round(mouseY), s: me.snack });
  }
}


// ========================================
// DRAWING
// ========================================

// The creature sits on the ground and hops a little as it walks.
// The hop is worked out from its position, so it looks the same
// on every screen.
function petY(p) {
  let hop = p.sleeping ? 0 : abs(sin((p.x || 0) * 0.06)) * 10;
  return FLOOR - (p.size || BASE_SIZE) * 0.85 - hop;
}


// A soft sky, from blue at the top to peach at the ground
function drawSky() {
  let ctx = drawingContext;
  let gradient = ctx.createLinearGradient(0, 0, 0, FLOOR);
  gradient.addColorStop(0, SKY_TOP);
  gradient.addColorStop(1, SKY_BOTTOM);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, FLOOR);
}


function drawGround() {
  noStroke();
  fill(GRASS);
  rect(0, FLOOR, W, H - FLOOR);

  stroke(GRASS_DARK);
  strokeWeight(2);
  line(0, FLOOR, W, FLOOR);

  // Little grass marks
  for (let x = 10; x < W; x += 37) {
    line(x, FLOOR, x + 4, FLOOR - 7);
    line(x + 6, FLOOR, x + 3, FLOOR - 5);
  }
}


function drawFood(food) {
  noStroke();
  textSize(22);
  for (let f of food) {
    text(f.s, f.x, f.y);
  }
}


function drawPet(p) {
  let x = shown.x;
  let y = petY(p);
  let r = shown.size;
  let t = millis() / 1000;

  let now = millis();
  let hugging = now - lastHug < 2500;
  let eating = now - lastChomp < 300;
  let burping = now - lastBurp < 800;

  push();
  translate(x, y);

  // Breathing, and a squash when it eats or burps
  let breathe = sin(t * (p.sleeping ? 1.5 : 3)) * 0.04;
  let squash = eating ? 0.08 : 0;
  if (burping) squash = -0.15 * sin((now - lastBurp) / 40);
  if (hugging) squash = 0.06 * sin(t * 25);
  scale(1 + breathe + squash, 1 - breathe - squash);

  // Body: a wobbly blob.
  // Pink when happy, blue when sad, grey when starving,
  // a little darker while asleep.
  let bodyColor = lerpColor(color(SAD_COLOR), color(HAPPY_COLOR), constrain(p.happy / 100, 0, 1));
  if (p.full < 15) bodyColor = color(STARVING_COLOR);
  if (p.sleeping) bodyColor = lerpColor(bodyColor, color(INK), 0.25);

  fill(bodyColor);
  noStroke();

  beginShape();
  for (let a = 0; a < TWO_PI; a += 0.15) {
    let wobble = noise(cos(a) + 1, sin(a) + 1, t * 0.6);
    let rr = r * (0.9 + 0.2 * wobble);
    vertex(cos(a) * rr, sin(a) * rr);
  }
  endShape(CLOSE);

  // Little feet, a darker shade of the body
  fill(lerpColor(bodyColor, color(INK), 0.35));
  ellipse(-r * 0.45, r * 0.8, r * 0.35, r * 0.2);
  ellipse(r * 0.45, r * 0.8, r * 0.35, r * 0.2);

  // Rosy cheeks
  if (!p.sleeping && p.full >= 15) {
    fill(255, 90, 140, 130);
    ellipse(-r * 0.55, r * 0.12, r * 0.22, r * 0.14);
    ellipse(r * 0.55, r * 0.12, r * 0.22, r * 0.14);
  }

  // ---- EYES ----

  // Look at the nearest mouse
  let look = nearestCursor(x, y);

  let eyeY = -r * 0.2;
  let eyeGap = r * 0.35;

  for (let side of [-1, 1]) {
    let ex = side * eyeGap;

    if (p.sleeping) {
      // Closed eyes
      stroke(INK);
      strokeWeight(3);
      noFill();
      arc(ex, eyeY, r * 0.25, r * 0.15, 0, PI);
      noStroke();
    } else if (hugging) {
      // Happy eyes: ^ ^
      stroke(INK);
      strokeWeight(3);
      noFill();
      arc(ex, eyeY + 4, r * 0.25, r * 0.25, PI, TWO_PI);
      noStroke();
    } else {
      fill(255);
      ellipse(ex, eyeY, r * 0.32, r * 0.38);

      let px = 0;
      let py = 0;
      if (look) {
        let a = atan2(look.y - (y + eyeY), look.x - (x + ex));
        px = cos(a) * r * 0.07;
        py = sin(a) * r * 0.08;
      }
      fill(INK);
      ellipse(ex + px, eyeY + py, r * 0.14, r * 0.16);

      // A tiny shine in each eye
      fill(255);
      ellipse(ex + px + r * 0.03, eyeY + py - r * 0.04, r * 0.05, r * 0.05);
    }
  }

  // ---- MOUTH ----

  let mouthY = r * 0.2;
  stroke(INK);
  strokeWeight(3);
  noFill();

  if (eating || burping) {
    fill(INK);
    noStroke();
    ellipse(0, mouthY + 4, r * 0.3, r * 0.3);
  } else if (p.sleeping) {
    line(-r * 0.08, mouthY + 6, r * 0.08, mouthY + 6);
  } else if (p.happy > 50 || hugging) {
    arc(0, mouthY, r * 0.4, r * 0.3, 0, PI);
  } else if (p.happy < 30) {
    arc(0, mouthY + 12, r * 0.35, r * 0.25, PI, TWO_PI);
  } else {
    line(-r * 0.12, mouthY + 6, r * 0.12, mouthY + 6);
  }

  pop();

  // ---- SPEECH BUBBLE ----

  let words = "";
  if (hugging) words = "♥ ♥ ♥";
  else if (p.sleeping) words = "z z z";
  else if (p.full < 20) words = "hungry...";
  else if (p.size > 85) words = "so full";
  else if (p.happy < 25) words = "lonely";
  else if (p.happy > 85) words = "♥";

  if (words) {
    let by = y - r - 30;
    textSize(16);
    let tw = textWidth(words) + 20;

    fill(255);
    stroke(INK);
    strokeWeight(1.5);
    rect(x - tw / 2, by - 14, tw, 28, 14);
    triangle(x - 6, by + 14, x + 6, by + 14, x, by + 22);

    noStroke();
    fill(hugging || words === "♥" ? HEART_COLOR : INK);
    text(words, x, by);
  }
}


// Everyone's mouse except mine (mine is the real cursor)
function drawCursors() {
  textSize(18);
  noStroke();

  for (let g of guests) {
    if (!g || g === me || !g.inside || g.preview) continue;
    if (typeof g.x !== "number" || typeof g.y !== "number") continue;

    // Every visitor gets their own colour, worked out from their id
    fill(guestColor(g));
    ellipse(g.x, g.y, 10, 10);
    fill(INK);
    text(typeof g.snack === "string" ? g.snack : "?", g.x + 14, g.y - 12);
  }
}


function guestColor(g) {
  let id = typeof g.id === "string" ? g.id : "";
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) % 360;
  }

  push();
  colorMode(HSB, 360, 100, 100);
  let c = color(hash, 70, 95);
  pop();
  return c;
}


function nearestCursor(x, y) {
  let best = null;
  let bestD = Infinity;

  for (let g of guests) {
    if (!g || !g.inside || g.preview) continue;
    if (typeof g.x !== "number" || typeof g.y !== "number") continue;

    let d = dist(x, y, g.x, g.y);
    if (d < bestD) {
      bestD = d;
      best = g;
    }
  }

  return best;
}


function drawHUD(p) {
  noStroke();
  fill(INK);
  textSize(13);
  textAlign(LEFT, CENTER);

  drawBar(16, 22, "FULL", p.full, "#ff922b");
  drawBar(16, 44, "HAPPY", p.happy, "#f06595");

  // How many people are raising it
  let people = guests.filter((g) => g && !g.preview).length;
  textAlign(RIGHT, CENTER);
  fill(INK);
  text(people === 1 ? "1 caretaker online" : people + " caretakers online", W - 16, 22);
  text("snacks eaten: " + p.fed, W - 16, 44);

  // Whose browser runs the creature
  textAlign(CENTER, CENTER);
  textSize(12);
  fill(INK);
  let brainText = amBrain
    ? "its brain is running in YOUR browser"
    : "its brain is running in someone else's browser";
  text(brainText + "  ·  you drop " + me.snack, W / 2, H - 28);

  textAlign(CENTER, CENTER);
}


function drawBar(x, y, label, value, barColor) {
  noStroke();
  fill(INK);
  text(label, x, y);

  fill(255, 180);
  stroke(INK);
  strokeWeight(1);
  rect(x + 50, y - 6, 100, 12, 6);

  noStroke();
  fill(barColor);
  rect(x + 50, y - 6, constrain(value, 0, 100), 12, 6);
}


// ========================================
// PARTICLES
// ========================================

function addParticle(x, y, txt, vx, vy, size = 18, col = INK) {
  let c = color(col);
  particles.push({
    x, y, vx, vy, txt, size, life: 1,
    rgb: [red(c), green(c), blue(c)]
  });
}


function drawParticles(dt) {
  noStroke();

  for (let pt of particles) {
    pt.vy += 200 * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt * 0.8;

    fill(pt.rgb[0], pt.rgb[1], pt.rgb[2], 255 * max(0, pt.life));
    textSize(pt.size);
    text(pt.txt, pt.x, pt.y);
  }

  particles = particles.filter((pt) => pt.life > 0);
}


// ========================================
// PREVIEW SCALING
// ========================================

function updateViewScale() {
  if (!previewMode) return;

  // Fill the whole window, cropping the edges if needed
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
