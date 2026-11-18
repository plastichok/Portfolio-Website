/*
 * 👋 Hello! This is an ml5.js example made and shared with ❤️.
 * Learn more about the ml5.js project: https://ml5js.org/
 * ml5.js license and Code of Conduct: https://github.com/ml5js/ml5-next-gen/blob/main/LICENSE.md
 *
 * This example demonstrates hand tracking on live video through ml5.handPose.
 *
 * Scratch card: a gray layer covers the webcam video, and moving the
 * right index finger scratches the gray away to reveal the video below.
 */

let handPose;
let video;
let hands = [];

// The gray layer that covers the video, like the coating on a scratch card
let scratchLayer;

// How wide the scratched line is
let scratchSize = 40;

// Where the right index finger was in the last frame,
// so we can scratch a line from there to where it is now
let previousX = null;
let previousY = null;

async function setup() {
  createCanvas(640, 480);

  // Create the gray scratch layer, the same size as the canvas
  scratchLayer = createGraphics(640, 480);
  scratchLayer.background(150);

  // Use WebGL instead of the default WebGPU, which can fail on a webcam
  // that has not sent its first frame yet and then stops detecting for good
  ml5.setBackend("webgl");

  // Load the handPose model asynchronously
  handPose = await ml5.handPose();

  // Create the webcam video and hide it
  video = createCapture(VIDEO);
  video.size(640, 480);
  video.hide();

  // start detecting hands once the webcam video has its first frame
  video.elt.addEventListener("loadeddata", function () {
    handPose.detectStart(video, gotHands);
  });
}

function draw() {
  // Wait until the webcam video has been created
  if (!video) {
    return;
  }

  // Mirror the canvas horizontally, so the video, the scratch layer
  // and the finger dot all flip together and the screen acts like a mirror
  push();
  translate(width, 0);
  scale(-1, 1);

  // Draw the webcam video
  image(video, 0, 0, width, height);

  // Find the tip of the right index finger.
  // ml5 labels hands as if the video were mirrored, but ml5 still sees
  // the unmirrored webcam video, so your right hand is labelled "Left".
  let fingerTip = null;
  for (let i = 0; i < hands.length; i++) {
    let hand = hands[i];
    if (hand.handedness === "Left") {
      fingerTip = hand.index_finger_tip;
    }
  }

  if (fingerTip) {
    // Scratch away the gray along the path the finger moved
    if (previousX !== null) {
      scratchLayer.erase();
      scratchLayer.strokeWeight(scratchSize);
      scratchLayer.line(previousX, previousY, fingerTip.x, fingerTip.y);
      scratchLayer.noErase();
    }
    previousX = fingerTip.x;
    previousY = fingerTip.y;
  } else {
    // No right hand: forget the last position, so the next
    // scratch does not draw a line from where the hand left
    previousX = null;
    previousY = null;
  }

  // Draw the gray scratch layer on top of the video
  image(scratchLayer, 0, 0);

  // Show where the finger is scratching
  if (fingerTip) {
    fill(0, 255, 0);
    noStroke();
    circle(fingerTip.x, fingerTip.y, 10);
  }
  pop();
}

// Callback function for when handPose outputs data
function gotHands(results) {
  // save the output to the hands variable
  hands = results;
}
