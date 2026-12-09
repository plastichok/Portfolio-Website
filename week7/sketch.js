/*
 * Week 7: Brick Breaker
 *
 * - Move the mouse (or drag your finger, or use ← →) to move the paddle.
 * - Click / tap / press SPACE to launch the ball.
 * - Clear every brick and the pieces fly back together
 *   to form the CalArts logo.
 *
 * The logo is read from calarts-logo.png in this folder.
 * If that file isn't there, the word "CalArts" is drawn instead.
 */

// -----------------------------------
// SETTINGS
// -----------------------------------

// The sketch is drawn at 640 x 480.
// In the homepage preview it is scaled up to fill the square.
const W = 640;
const H = 480;

const COLS = 10;
const ROWS = 6;
const BRICK_W = 56;
const BRICK_H = 20;
const BRICK_GAP = 4;
const BRICKS_TOP = 70;

const PADDLE_W = 90;
const PADDLE_H = 10;
const PADDLE_Y = H - 40;

const BALL_R = 7;
const START_SPEED = 330;
const MAX_SPEED = 620;

const LIVES = 3;

// One colour per row of bricks, top to bottom
const ROW_COLORS = ["#ff4d6d", "#ff922b", "#fcc419", "#51cf66", "#339af0", "#845ef7"];

const PADDLE_COLOR = "#5f3dc4";
const BALL_COLOR = "#ff2d87";
const INK = "#2b1b3d";

// The logo is made of little squares this many pixels apart
const LOGO_STEP = 5;

// -----------------------------------
// STATE
// -----------------------------------

// "ready": ball sits on the paddle, waiting to launch
// "play": ball is moving
// "over": out of lives
// "win": all bricks gone, the logo forms
let state = "ready";

let bricks = [];
let paddle = { x: W / 2 };
let ball = { x: 0, y: 0, vx: 0, vy: 0 };
let lives = LIVES;
let score = 0;

// Broken brick pieces
let debris = [];

// The squares that build the logo
let logoDots = [];
let winTime = 0;

// Screen shake when a brick breaks
let shake = 0;

let logoImage = null;

let previewMode = window.previewMode === true;
let viewScale = 1;
let viewX = 0;
let viewY = 0;


function setup() {
  if (previewMode) {
    createCanvas(windowWidth, windowHeight);
  } else {
    let cnv = createCanvas(W, H);
    cnv.parent("sketch");

    // Stop phones from scrolling the page while you play
    cnv.elt.style.touchAction = "none";
  }

  updateViewScale();

  // Try to load the logo. If the file is missing, we use text instead.
  loadImage(
    "calarts-logo.png",
    (img) => (logoImage = img),
    () => (logoImage = null)
  );

  textFont("Plus Jakarta Sans");
  newGame();
}


function newGame() {
  lives = LIVES;
  score = 0;
  makeBricks();
  resetBall();
  debris = [];
  logoDots = [];
}


function makeBricks() {
  bricks = [];

  let totalW = COLS * BRICK_W + (COLS - 1) * BRICK_GAP;
  let left = (W - totalW) / 2;

  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      bricks.push({
        x: left + col * (BRICK_W + BRICK_GAP),
        y: BRICKS_TOP + row * (BRICK_H + BRICK_GAP),
        w: BRICK_W,
        h: BRICK_H,

        // The top two rows need two hits
        hits: row < 2 ? 2 : 1,

        // Its colour as [red, green, blue]
        rgb: hexToRgb(ROW_COLORS[row % ROW_COLORS.length]),

        // Flashes white when hit
        flash: 0
      });
    }
  }
}


function resetBall() {
  state = "ready";
  ball.vx = 0;
  ball.vy = 0;
}


function launch() {
  if (state !== "ready") return;

  let a = random(-PI * 0.7, -PI * 0.3);
  ball.vx = cos(a) * START_SPEED;
  ball.vy = sin(a) * START_SPEED;
  state = "play";
}


function draw() {
  let dt = min(deltaTime / 1000, 1 / 30);

  movePaddle(dt);

  if (state === "ready") {
    // The ball rides on the paddle
    ball.x = paddle.x;
    ball.y = PADDLE_Y - BALL_R - 1;

    // The preview launches by itself
    if (previewMode && frameCount % 60 === 0) launch();
  }

  if (state === "play") {
    // Move in small steps so a fast ball can't skip through a brick
    let steps = ceil((sqrt(ball.vx * ball.vx + ball.vy * ball.vy) * dt) / (BALL_R * 0.5));
    for (let i = 0; i < steps && state === "play"; i++) {
      stepBall(dt / steps);
    }
  }

  if (state === "win") {
    // The preview starts over after showing the logo
    if (previewMode && millis() - winTime > 6000) newGame();
  }

  // -----------------------------------
  // DRAW
  // -----------------------------------

  background(255);

  push();
  translate(viewX, viewY);
  scale(viewScale);

  // Shake
  if (shake > 0) {
    translate(random(-shake, shake), random(-shake, shake));
    shake = max(0, shake - dt * 30);
  }

  if (state === "win") {
    drawLogo(dt);
  } else {
    drawBricks(dt);
    drawPaddle();
    drawBall();
  }

  drawDebris(dt);
  drawHUD();

  pop();
}


// ========================================
// PADDLE
// ========================================

function movePaddle(dt) {
  if (previewMode) {
    // The preview plays by itself: follow the ball, a little late
    let target = state === "play" ? ball.x + sin(millis() / 700) * 25 : W / 2;
    paddle.x = lerp(paddle.x, target, 0.12);
  } else if (keyIsDown(LEFT_ARROW)) {
    paddle.x -= 520 * dt;
  } else if (keyIsDown(RIGHT_ARROW)) {
    paddle.x += 520 * dt;
  } else if (movedMouse) {
    paddle.x = mouseX;
  }

  paddle.x = constrain(paddle.x, PADDLE_W / 2, W - PADDLE_W / 2);
}

// Only follow the mouse after it has moved,
// so the arrow keys still work
let movedMouse = false;

function mouseMoved() {
  movedMouse = true;
}

function touchMoved() {
  movedMouse = true;
}


// ========================================
// BALL
// ========================================

function stepBall(dt) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  // Walls
  if (ball.x < BALL_R) {
    ball.x = BALL_R;
    ball.vx = abs(ball.vx);
  }
  if (ball.x > W - BALL_R) {
    ball.x = W - BALL_R;
    ball.vx = -abs(ball.vx);
  }
  if (ball.y < BALL_R) {
    ball.y = BALL_R;
    ball.vy = abs(ball.vy);
  }

  // Paddle
  let px = paddle.x - PADDLE_W / 2;
  if (
    ball.vy > 0 &&
    ball.y + BALL_R >= PADDLE_Y &&
    ball.y + BALL_R <= PADDLE_Y + PADDLE_H + 8 &&
    ball.x >= px - BALL_R &&
    ball.x <= px + PADDLE_W + BALL_R
  ) {
    // Where it hit the paddle decides the angle:
    // the edges send it off sideways, the middle sends it straight up
    let hit = constrain((ball.x - paddle.x) / (PADDLE_W / 2), -1, 1);
    let angle = -HALF_PI + hit * radians(60);
    let speed = min(MAX_SPEED, sqrt(ball.vx * ball.vx + ball.vy * ball.vy) * 1.02);

    ball.vx = cos(angle) * speed;
    ball.vy = sin(angle) * speed;
    ball.y = PADDLE_Y - BALL_R;
  }

  // Fell off the bottom
  if (ball.y > H + BALL_R) {
    if (previewMode) {
      resetBall();
      return;
    }

    lives--;
    shake = 8;
    if (lives <= 0) {
      state = "over";
    } else {
      resetBall();
    }
    return;
  }

  // Bricks
  for (let b of bricks) {
    if (b.hits <= 0) continue;

    // Closest point on the brick to the ball
    let cx = constrain(ball.x, b.x, b.x + b.w);
    let cy = constrain(ball.y, b.y, b.y + b.h);
    let dx = ball.x - cx;
    let dy = ball.y - cy;

    if (dx * dx + dy * dy > BALL_R * BALL_R) continue;

    // Bounce off the side it hit the most
    let overlapX = min(ball.x + BALL_R - b.x, b.x + b.w - (ball.x - BALL_R));
    let overlapY = min(ball.y + BALL_R - b.y, b.y + b.h - (ball.y - BALL_R));

    if (overlapX < overlapY) {
      ball.vx = ball.x < b.x + b.w / 2 ? -abs(ball.vx) : abs(ball.vx);
    } else {
      ball.vy = ball.y < b.y + b.h / 2 ? -abs(ball.vy) : abs(ball.vy);
    }

    hitBrick(b);

    // Only one brick per step
    break;
  }
}


function hitBrick(b) {
  b.hits--;
  b.flash = 1;

  if (b.hits > 0) {
    score += 5;
    return;
  }

  score += 10;
  shake = 3;
  breakIntoPieces(b);

  // Speed up a little with every brick
  let speed = sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
  let faster = min(MAX_SPEED, speed + 4);
  ball.vx *= faster / speed;
  ball.vy *= faster / speed;

  if (bricks.every((br) => br.hits <= 0)) {
    win();
  }
}


// A broken brick turns into little squares
function breakIntoPieces(b) {
  for (let x = b.x; x < b.x + b.w; x += LOGO_STEP * 2) {
    for (let y = b.y; y < b.y + b.h; y += LOGO_STEP * 2) {
      debris.push({
        x,
        y,
        vx: random(-120, 120) + ball.vx * 0.15,
        vy: random(-200, 40),
        life: random(0.6, 1.2),
        rgb: b.rgb
      });
    }
  }
}


// ========================================
// WINNING: THE LOGO
// ========================================

function win() {
  state = "win";
  winTime = millis();
  shake = 6;

  let points = logoPoints();

  // Every square starts where a brick used to be,
  // and flies to its place in the logo
  logoDots = points.map((p, i) => {
    let b = bricks[i % bricks.length];
    return {
      x: b.x + random(b.w),
      y: b.y + random(b.h),
      tx: p.x,
      ty: p.y,
      delay: random(0, 0.8),
      t: 0,

      // Starts in its brick's colour and ends in a rainbow across the logo
      from: b.rgb,
      to: rainbowAt(p.x / W)
    };
  });
}


// Draw the logo off screen, then find all its dark pixels
function logoPoints() {
  let g = createGraphics(W, H);
  g.pixelDensity(1);
  g.background(255);

  let boxW = W - 120;
  let boxH = 230;
  let boxY = 90;

  if (logoImage) {
    // Fit the image inside the box, keeping its shape
    let s = min(boxW / logoImage.width, boxH / logoImage.height);
    let w = logoImage.width * s;
    let h = logoImage.height * s;
    g.image(logoImage, (W - w) / 2, boxY + (boxH - h) / 2, w, h);
  } else {
    g.fill(0);
    g.noStroke();
    g.textFont("Plus Jakarta Sans");
    g.textStyle(BOLD);
    g.textAlign(CENTER, CENTER);
    g.textSize(130);
    g.text("CalArts", W / 2, boxY + boxH / 2);
  }

  g.loadPixels();

  let points = [];
  for (let y = 0; y < H; y += LOGO_STEP) {
    for (let x = 0; x < W; x += LOGO_STEP) {
      let i = (y * W + x) * 4;
      let r = g.pixels[i];
      let gr = g.pixels[i + 1];
      let bl = g.pixels[i + 2];
      let a = g.pixels[i + 3];

      // Dark and not see-through counts as part of the logo
      let brightness = (r + gr + bl) / 3;
      if (a > 128 && brightness < 140) {
        points.push({ x, y });
      }
    }
  }

  g.remove();
  return points;
}


function drawLogo(dt) {
  noStroke();

  let near = !previewMode && mouseX >= 0 && mouseX <= W && mouseY >= 0 && mouseY <= H;

  for (let d of logoDots) {
    d.t += dt;
    let k = constrain((d.t - d.delay) / 1.2, 0, 1);

    // Ease in and out
    let e = k < 0.5 ? 4 * k * k * k : 1 - pow(-2 * k + 2, 3) / 2;

    let x = lerp(d.x, d.tx, e);
    let y = lerp(d.y, d.ty, e);

    // Once formed, the mouse pushes the squares away a little
    if (near && k >= 1) {
      let dx = x - mouseX;
      let dy = y - mouseY;
      let dd = sqrt(dx * dx + dy * dy);
      if (dd < 50 && dd > 0.01) {
        let push = (50 - dd) * 0.4;
        x += (dx / dd) * push;
        y += (dy / dd) * push;
      }
    }

    fill(
      lerp(d.from[0], d.to[0], e),
      lerp(d.from[1], d.to[1], e),
      lerp(d.from[2], d.to[2], e)
    );
    rect(x, y, LOGO_STEP - 1, LOGO_STEP - 1);
  }
}


// ========================================
// DRAWING
// ========================================

function drawBricks(dt) {
  noStroke();

  for (let b of bricks) {
    if (b.hits <= 0) continue;

    // Flash white when hit
    let [r, g, bl] = b.rgb;
    fill(lerp(r, 255, b.flash), lerp(g, 255, b.flash), lerp(bl, 255, b.flash));
    noStroke();
    rect(b.x, b.y, b.w, b.h, 3);

    // Two-hit bricks have a dark border until their first hit
    if (b.hits >= 2) {
      noFill();
      stroke(INK);
      strokeWeight(2.5);
      rect(b.x + 1.5, b.y + 1.5, b.w - 3, b.h - 3, 3);
      noStroke();
    }

    // A little shine on top
    fill(255, 90);
    rect(b.x + 4, b.y + 3, b.w - 8, 3, 2);

    b.flash = max(0, b.flash - dt * 6);
  }
}


function drawPaddle() {
  noStroke();
  fill(PADDLE_COLOR);
  rect(paddle.x - PADDLE_W / 2, PADDLE_Y, PADDLE_W, PADDLE_H, 5);
}


function drawBall() {
  noStroke();
  fill(BALL_COLOR);
  ellipse(ball.x, ball.y, BALL_R * 2, BALL_R * 2);
}


function drawDebris(dt) {
  noStroke();

  for (let p of debris) {
    p.vy += 600 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;

    fill(p.rgb[0], p.rgb[1], p.rgb[2], 255 * constrain(p.life, 0, 1));
    rect(p.x, p.y, LOGO_STEP, LOGO_STEP);
  }

  debris = debris.filter((p) => p.life > 0);
}


function drawHUD() {
  if (previewMode) return;

  noStroke();
  fill(INK);
  textSize(14);
  textStyle(NORMAL);

  textAlign(LEFT, CENTER);
  text("SCORE " + score, 16, 24);

  textAlign(RIGHT, CENTER);
  fill(BALL_COLOR);
  text("♥".repeat(max(lives, 0)), W - 16, 24);

  fill(INK);
  textAlign(CENTER, CENTER);

  if (state === "ready") {
    text("[ CLICK TO LAUNCH ]", W / 2, H / 2 + 60);
  }

  if (state === "over") {
    textSize(28);
    text("GAME OVER", W / 2, H / 2);
    textSize(14);
    text("[ CLICK TO TRY AGAIN ]", W / 2, H / 2 + 40);
  }

  if (state === "win" && millis() - winTime > 2500) {
    textSize(14);
    text("SCORE " + score + "  ·  [ CLICK TO PLAY AGAIN ]", W / 2, H - 60);
  }
}


// ========================================
// INPUT
// ========================================

function mousePressed() {
  if (previewMode) return;

  // Ignore clicks outside the canvas
  if (mouseX < 0 || mouseX > W || mouseY < 0 || mouseY > H) return;

  pressed();
}


function keyPressed() {
  if (previewMode) return;

  if (key === " ") {
    pressed();

    // Stop the page from scrolling
    return false;
  }
}


function pressed() {
  if (state === "ready") {
    launch();
  } else if (state === "over") {
    newGame();
  } else if (state === "win" && millis() - winTime > 2500) {
    newGame();
  }
}


// ========================================
// COLOUR HELPERS
// ========================================

// "#ff922b" -> [255, 146, 43]
function hexToRgb(hex) {
  let n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}


// A colour from the row colours, blended smoothly.
// t = 0 is the first colour, t = 1 the last.
function rainbowAt(t) {
  let colors = ROW_COLORS.map(hexToRgb);
  let pos = constrain(t, 0, 1) * (colors.length - 1);
  let i = min(floor(pos), colors.length - 2);
  let f = pos - i;

  return [
    lerp(colors[i][0], colors[i + 1][0], f),
    lerp(colors[i][1], colors[i + 1][1], f),
    lerp(colors[i][2], colors[i + 1][2], f)
  ];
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
