/*
 * 👋 Hello! This is an ml5.js example made and shared with ❤️.
 * Learn more about the ml5.js project: https://ml5js.org/
 * ml5.js license and Code of Conduct: https://github.com/ml5js/ml5-next-gen/blob/main/LICENSE.md
 *
 * This example demonstrates hand tracking on live video through ml5.handPose.
 *
 * Fist slit scan: make a fist and the picture splits into horizontal
 * slices, each one showing the webcam from a moment further in the past,
 * while rainbow colours cycle across the slices.
 */

let handPose;
let video;
let hands = [];

// The sketch is drawn at 640 x 480.
// In the homepage preview it is stretched to fill the square.
let designWidth = 640;
let designHeight = 480;

// -----------------------------------
// SLIT SCAN
// -----------------------------------

// The picture is cut into this many horizontal slices.
// Each slice shows a frame from one step further in the past.
let sliceCount = 40;
let sliceHeight;

// The last sliceCount frames, stored in a loop (a "ring buffer")
let frames = [];
let currentFrame = 0;

// Keep the effect on for a short moment after the fist opens,
// so it doesn't flicker when the detection misses a frame
let lastFistTime = -1000;
let fistHoldTime = 300;

// In the homepage preview there is no webcam,
// so moving shapes are drawn into this instead
let previewSource;

async function setup() {
  if (window.previewMode) {
    createCanvas(windowWidth, windowHeight);
  } else {
    createCanvas(designWidth, designHeight);
  }

  sliceHeight = designHeight / sliceCount;

  // Create the frame buffers.
  // pixelDensity(1) keeps them small on high-resolution screens.
  for (let i = 0; i < sliceCount; i++) {
    let frame = createGraphics(designWidth, designHeight);
    frame.pixelDensity(1);
    frame.background(0);
    frames.push(frame);
  }

  if (window.previewMode) {
    previewSource = createGraphics(designWidth, designHeight);
    previewSource.pixelDensity(1);
    return;
  }

  // Use WebGL instead of the default WebGPU, which can fail on a webcam
  // that has not sent its first frame yet and then stops detecting for good
  ml5.setBackend("webgl");

  // Load the handPose model asynchronously
  handPose = await ml5.handPose();

  // Create the webcam video and hide it
  video = createCapture(VIDEO);
  video.size(designWidth, designHeight);
  video.hide();

  // start detecting hands once the webcam video has its first frame
  video.elt.addEventListener("loadeddata", function () {
    handPose.detectStart(video, gotHands);
  });
}

function draw() {
  // Wait until there is something to draw
  if (!video && !window.previewMode) {
    return;
  }

  // Save the newest frame into the ring buffer
  currentFrame = (currentFrame + 1) % sliceCount;
  let frame = frames[currentFrame];

  if (window.previewMode) {
    drawPreviewSource();
    frame.image(previewSource, 0, 0);
  } else {
    // Mirror the webcam, so the screen acts like a mirror
    frame.push();
    frame.translate(designWidth, 0);
    frame.scale(-1, 1);
    frame.image(video, 0, 0, designWidth, designHeight);
    frame.pop();
  }

  // Check every hand for a fist
  for (let i = 0; i < hands.length; i++) {
    if (isFist(hands[i])) {
      lastFistTime = millis();
    }
  }

  // The preview always shows the effect
  let effectOn = window.previewMode || millis() - lastFistTime < fistHoldTime;

  background(0);

  push();
  scale(width / designWidth, height / designHeight);

  if (effectOn) {
    drawSlitScan();
    drawRainbow();
  } else {
    image(frame, 0, 0);
    drawHandPoints();
  }

  pop();
}

// -----------------------------------
// FIST DETECTION
// -----------------------------------

// A finger is curled when its tip is closer to the wrist
// than its middle joint (the "pip" joint) is.
// If at least 3 of the 4 fingers are curled, the hand is a fist.
function isFist(hand) {
  let fingers = ["index_finger", "middle_finger", "ring_finger", "pinky_finger"];
  let curled = 0;

  for (let i = 0; i < fingers.length; i++) {
    let tip = hand[fingers[i] + "_tip"];
    let pip = hand[fingers[i] + "_pip"];

    let tipToWrist = dist(tip.x, tip.y, hand.wrist.x, hand.wrist.y);
    let pipToWrist = dist(pip.x, pip.y, hand.wrist.x, hand.wrist.y);

    if (tipToWrist < pipToWrist) {
      curled++;
    }
  }

  return curled >= 3;
}

// -----------------------------------
// DRAWING
// -----------------------------------

// Each slice is copied from an older frame:
// the top slice is now, the bottom slice is sliceCount frames ago
function drawSlitScan() {
  for (let i = 0; i < sliceCount; i++) {
    let index = (currentFrame - i + sliceCount) % sliceCount;
    let y = i * sliceHeight;

    image(frames[index], 0, y, designWidth, sliceHeight, 0, y, designWidth, sliceHeight);
  }
}

// Colour every slice with a different hue that keeps moving.
// DIFFERENCE turns dark parts into the colour and light parts into
// its opposite colour, so the picture stays visible.
function drawRainbow() {
  push();
  colorMode(HSB, 360, 100, 100);
  blendMode(DIFFERENCE);
  noStroke();

  for (let i = 0; i < sliceCount; i++) {
    let hue = (frameCount * 4 + i * (360 / sliceCount)) % 360;
    fill(hue, 90, 100);
    rect(0, i * sliceHeight, designWidth, sliceHeight);
  }

  pop();
}

// Draw all the tracked hand points, mirrored to match the video
function drawHandPoints() {
  for (let i = 0; i < hands.length; i++) {
    let hand = hands[i];
    for (let j = 0; j < hand.keypoints.length; j++) {
      let keypoint = hand.keypoints[j];
      fill(0, 255, 0);
      noStroke();
      circle(designWidth - keypoint.x, keypoint.y, 10);
    }
  }
}

// Moving black circles on white, used instead of the webcam in the preview
function drawPreviewSource() {
  previewSource.background(255);
  previewSource.noStroke();
  previewSource.fill(0);

  for (let i = 0; i < 5; i++) {
    let x = designWidth / 2 + cos(frameCount * 0.02 + i * 1.3) * 220;
    let y = designHeight / 2 + sin(frameCount * 0.03 + i) * 160;
    previewSource.circle(x, y, 130);
  }
}

function windowResized() {
  if (window.previewMode) {
    resizeCanvas(windowWidth, windowHeight);
  }
}

// Callback function for when handPose outputs data
function gotHands(results) {
  // save the output to the hands variable
  hands = results;
}
