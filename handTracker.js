import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],        // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],        // Index
  [0, 9], [9, 10], [10, 11], [11, 12],   // Middle
  [0, 13], [13, 14], [14, 15], [15, 16], // Ring
  [0, 17], [17, 18], [18, 19], [19, 20], // Pinky
  [5, 9], [9, 13], [13, 17],             // Palm arch
];

function dist2D(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * One-Euro adaptive low-pass filter:
 * Eliminates high-frequency landmark jitter when still, while staying responsive during fast motion.
 */
class OneEuroFilter {
  constructor(minCutoff = 1.2, beta = 0.04, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }

  _alpha(cutoff, dt) {
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / dt);
  }

  filter(x, tSec) {
    if (this.xPrev === null || this.tPrev === null) {
      this.xPrev = x;
      this.dxPrev = 0;
      this.tPrev = tSec;
      return x;
    }

    const dt = Math.max(1 / 120, Math.min(0.1, tSec - this.tPrev));
    this.tPrev = tSec;

    const dx = (x - this.xPrev) / dt;
    const aD = this._alpha(this.dCutoff, dt);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    this.dxPrev = dxHat;

    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = this._alpha(cutoff, dt);
    const xHat = a * x + (1 - a) * this.xPrev;
    this.xPrev = xHat;
    return xHat;
  }

  reset() {
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }
}

export class HandGestureTracker {
  constructor({ videoEl, canvasEl, onStatus, onGestureFrame }) {
    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.onStatus = onStatus;
    this.onGestureFrame = onGestureFrame;

    this.handLandmarker = null;
    this.stream = null;
    this.running = false;
    this.rafId = null;
    this.lastVideoTime = -1;

    // One-Euro filters for buttery-smooth continuous control
    this.filters = {
      normX: new OneEuroFilter(1.4, 0.06),
      normY: new OneEuroFilter(1.4, 0.06),
      depth: new OneEuroFilter(1.1, 0.03),
      roll: new OneEuroFilter(1.2, 0.04),
      expansion: new OneEuroFilter(1.3, 0.05),
      hue: new OneEuroFilter(1.5, 0.05),
      turbulence: new OneEuroFilter(1.3, 0.04),
    };

    // Pose hysteresis to prevent flickering
    this.candidatePose = 'relaxed';
    this.candidateFrames = 0;
    this.stablePose = 'relaxed';

    this.wasFist = false;
    this.fistFrames = 0;
    this.wasTwoHandsClose = false;

    this.dwellGesture = null;
    this.dwellStartMs = 0;
    this.dwellDurationMs = 460;
    this.cooldownUntilMs = 0;

    // Swipe velocity history
    this.posHistory = [];
    this.swipeCooldownUntilMs = 0;
  }

  _resetFilters() {
    for (const f of Object.values(this.filters)) {
      f.reset();
    }
    this.candidatePose = 'relaxed';
    this.candidateFrames = 0;
    this.stablePose = 'relaxed';
  }

  async ensureModel() {
    if (this.handLandmarker) return;

    this.onStatus('loading', 'Loading AI Model...');
    const vision = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
    );

    const modelPath =
      'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

    try {
      this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: modelPath,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
      });
    } catch {
      this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: modelPath,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
      });
    }
  }

  async start() {
    if (this.running) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.onStatus('error', 'Camera API unavailable');
      throw new Error('navigator.mediaDevices.getUserMedia is not supported in this context.');
    }

    try {
      await this.ensureModel();
      this.onStatus('loading', 'Starting Camera...');
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user',
        },
        audio: false,
      });

      this.videoEl.srcObject = this.stream;
      await new Promise((resolve) => {
        if (this.videoEl.readyState >= 2) {
          resolve();
        } else {
          this.videoEl.onloadedmetadata = () => resolve();
        }
      });
      await this.videoEl.play();

      this.canvasEl.width = this.videoEl.videoWidth || 640;
      this.canvasEl.height = this.videoEl.videoHeight || 480;

      this._resetFilters();
      this.running = true;
      this.lastVideoTime = -1;
      this.onStatus('active', 'Tracking Active');
      this._loop();
    } catch (err) {
      this.stop();
      const msg =
        err?.name === 'NotAllowedError'
          ? 'Permission Denied'
          : err?.name === 'NotFoundError'
            ? 'No Camera Found'
            : 'Camera Error';
      this.onStatus('error', msg);
      throw err;
    }
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.videoEl.srcObject = null;
    this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
    this._resetFilters();
    this.onStatus('off', 'Camera Off');
  }

  _loop() {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(() => this._loop());

    if (
      !this.handLandmarker ||
      this.videoEl.readyState < 2 ||
      this.videoEl.currentTime === this.lastVideoTime
    ) {
      return;
    }

    this.lastVideoTime = this.videoEl.currentTime;
    const nowMs = performance.now();
    const results = this.handLandmarker.detectForVideo(this.videoEl, nowMs);

    const hands = results.landmarks || [];
    const gestureInfo = this._processGestures(hands, nowMs);
    this._drawLandmarks(hands, gestureInfo);
  }

  _drawLandmarks(hands, gestureInfo) {
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    this.ctx.clearRect(0, 0, w, h);

    if (!hands.length) return;

    const poseColors = {
      open: '#38bdf8',
      fist: '#fb7185',
      pinch: '#fbbf24',
      point: '#34d399',
      peace: '#a78bfa',
      three: '#f472b6',
      rock: '#f97316',
      shaka: '#2dd4bf',
      thumbsUp: '#fde047',
      relaxed: '#60a5fa',
    };

    for (let hIdx = 0; hIdx < hands.length; hIdx++) {
      const lm = hands[hIdx];
      const strokeCol = hIdx === 0 ? (poseColors[gestureInfo?.pose] || '#38bdf8') : '#f472b6';

      // Glowing skeleton lines
      this.ctx.save();
      this.ctx.lineWidth = 2.4;
      this.ctx.strokeStyle = strokeCol;
      this.ctx.shadowColor = strokeCol;
      this.ctx.shadowBlur = 8;
      this.ctx.beginPath();
      for (const [a, b] of HAND_CONNECTIONS) {
        this.ctx.moveTo(lm[a].x * w, lm[a].y * h);
        this.ctx.lineTo(lm[b].x * w, lm[b].y * h);
      }
      this.ctx.stroke();

      // Pinch indicator ring between thumb & index
      if (hIdx === 0 && gestureInfo?.pose === 'pinch') {
        const mx = ((lm[4].x + lm[8].x) * 0.5) * w;
        const my = ((lm[4].y + lm[8].y) * 0.5) * h;
        this.ctx.beginPath();
        this.ctx.arc(mx, my, 10, 0, Math.PI * 2);
        this.ctx.strokeStyle = '#fde047';
        this.ctx.lineWidth = 2.2;
        this.ctx.stroke();
      }

      // Draw joint dots
      for (let i = 0; i < lm.length; i++) {
        const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
        this.ctx.beginPath();
        this.ctx.arc(lm[i].x * w, lm[i].y * h, isTip ? 4.4 : 2.3, 0, Math.PI * 2);
        this.ctx.fillStyle = isTip ? '#fde047' : '#e2e8f0';
        this.ctx.fill();
      }
      this.ctx.restore();
    }

    // Two-hand energy bridge line
    if (hands.length > 1) {
      const p1 = hands[0][9];
      const p2 = hands[1][9];
      this.ctx.save();
      this.ctx.setLineDash([5, 5]);
      this.ctx.lineWidth = 2;
      this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      this.ctx.beginPath();
      this.ctx.moveTo(p1.x * w, p1.y * h);
      this.ctx.lineTo(p2.x * w, p2.y * h);
      this.ctx.stroke();
      this.ctx.restore();
    }
  }

  _classifyHand(lm) {
    const wrist = lm[0];
    const palmCenter = lm[9]; // middle MCP
    const handScale = Math.max(0.06, dist2D(wrist, palmCenter));

    const indexExt = dist2D(wrist, lm[8]) > dist2D(wrist, lm[6]) * 1.12;
    const middleExt = dist2D(wrist, lm[12]) > dist2D(wrist, lm[10]) * 1.12;
    const ringExt = dist2D(wrist, lm[16]) > dist2D(wrist, lm[14]) * 1.12;
    const pinkyExt = dist2D(wrist, lm[20]) > dist2D(wrist, lm[18]) * 1.12;
    const thumbExt =
      dist2D(lm[4], lm[17]) > dist2D(lm[3], lm[17]) * 1.14 &&
      dist2D(lm[4], lm[5]) > handScale * 0.44;

    const pinchDist = dist2D(lm[4], lm[8]) / handScale;
    const isPinching = pinchDist < 0.36;

    // Average normalized fingertip spread from palm center
    const tipIndices = [4, 8, 12, 16, 20];
    let avgSpread = 0;
    for (const idx of tipIndices) {
      avgSpread += dist2D(palmCenter, lm[idx]) / handScale;
    }
    avgSpread /= tipIndices.length;

    const fingerCount = [indexExt, middleExt, ringExt, pinkyExt].filter(Boolean).length;

    let pose = 'relaxed';
    if (isPinching && (middleExt || ringExt)) {
      pose = 'pinch';
    } else if (fingerCount === 0) {
      if (thumbExt && lm[4].y < lm[2].y - handScale * 0.25) {
        pose = 'thumbsUp';
      } else {
        pose = 'fist';
      }
    } else if (indexExt && !middleExt && !ringExt && !pinkyExt && !thumbExt) {
      pose = 'point';
    } else if (indexExt && !middleExt && !ringExt && pinkyExt) {
      pose = 'rock';
    } else if (!indexExt && !middleExt && !ringExt && pinkyExt && thumbExt) {
      pose = 'shaka';
    } else if (indexExt && middleExt && !ringExt && !pinkyExt) {
      pose = 'peace';
    } else if (indexExt && middleExt && ringExt && !pinkyExt) {
      pose = 'three';
    } else if (fingerCount >= 4) {
      pose = 'open';
    }

    // Mirrored X so moving hand right on screen increases X
    const mirroredX = 1.0 - palmCenter.x;
    const y = palmCenter.y;

    // Hand roll angle from wrist -> middleMCP relative to vertical
    const rollDx = (1.0 - palmCenter.x) - (1.0 - wrist.x);
    const rollDy = wrist.y - palmCenter.y;
    const rollAngle = Math.atan2(rollDx, Math.max(0.02, rollDy));

    return {
      pose,
      avgSpread,
      handScale,
      mirroredX,
      y,
      rollAngle,
      tipMirroredX: 1.0 - lm[8].x,
      tipY: lm[8].y,
    };
  }

  _stabilizePose(rawPose) {
    if (rawPose === this.candidatePose) {
      this.candidateFrames++;
    } else {
      this.candidatePose = rawPose;
      this.candidateFrames = 1;
    }
    // Immediate transition for fast fist/open bursts, 3 frames for discrete poses
    const requiredFrames = rawPose === 'fist' || rawPose === 'open' ? 2 : 3;
    if (this.candidateFrames >= requiredFrames) {
      this.stablePose = rawPose;
    }
    return this.stablePose;
  }

  _processGestures(hands, nowMs) {
    if (!hands.length) {
      this.posHistory.length = 0;
      this.dwellGesture = null;
      this.wasTwoHandsClose = false;
      this._resetFilters();
      const emptyFrame = {
        detected: false,
        pose: 'idle',
        gestureLabel: 'No Hand',
        dwellProgress: 0,
        dwellLabel: '',
      };
      this.onGestureFrame(emptyFrame);
      return emptyFrame;
    }

    const tSec = nowMs / 1000;
    const primary = this._classifyHand(hands[0]);
    const secondary = hands.length > 1 ? this._classifyHand(hands[1]) : null;
    const pose = this._stabilizePose(primary.pose);

    // 1. Expansion computation + Two-hand clap/stretch burst
    let rawExpansion = 1.0;
    let triggerBurst = false;

    if (secondary) {
      const twoHandDist = Math.hypot(
        primary.mirroredX - secondary.mirroredX,
        primary.y - secondary.y
      );
      if (twoHandDist < 0.16) {
        this.wasTwoHandsClose = true;
      } else if (this.wasTwoHandsClose && twoHandDist > 0.34) {
        triggerBurst = true;
        this.wasTwoHandsClose = false;
      }
      rawExpansion = clamp(((twoHandDist - 0.14) / 0.56) * 2.15 + 0.4, 0.35, 2.65);
    } else if (pose === 'fist') {
      this.wasTwoHandsClose = false;
      rawExpansion = 0.35;
    } else {
      this.wasTwoHandsClose = false;
      rawExpansion = clamp(((primary.avgSpread - 0.78) / 0.88) * 1.8 + 0.55, 0.4, 2.5);
    }
    const smoothExpansion = this.filters.expansion.filter(rawExpansion, tSec);

    // 2. Fist -> Open release burst
    if (pose === 'fist') {
      this.fistFrames++;
      if (this.fistFrames >= 4) this.wasFist = true;
    } else {
      if (this.wasFist && (pose === 'open' || pose === 'relaxed')) {
        triggerBurst = true;
      }
      this.wasFist = false;
      this.fistFrames = 0;
    }

    // 3. Pinch -> Dual-axis Hue (X) + Turbulence (Y)
    let hueDeg = null;
    let pinchTurbulence = null;
    if (pose === 'pinch' && !secondary) {
      const rawHue = clamp((primary.mirroredX - 0.15) / 0.7, 0, 1) * 360;
      const rawTurb = clamp(1.0 - (primary.y - 0.15) / 0.7, 0, 1) * 1.35;
      hueDeg = this.filters.hue.filter(rawHue, tSec);
      pinchTurbulence = this.filters.turbulence.filter(rawTurb, tSec);
    } else {
      this.filters.hue.reset();
      this.filters.turbulence.reset();
    }

    // 4. Swipe detection (open/relaxed single hand)
    let swipeDir = 0;
    if (!secondary && (pose === 'open' || pose === 'relaxed')) {
      this.posHistory.push({ x: primary.mirroredX, t: nowMs });
      while (this.posHistory.length && nowMs - this.posHistory[0].t > 240) {
        this.posHistory.shift();
      }
      if (nowMs > this.swipeCooldownUntilMs && this.posHistory.length >= 4) {
        const oldest = this.posHistory[0];
        const dx = primary.mirroredX - oldest.x;
        const dt = (nowMs - oldest.t) / 1000;
        if (dt > 0.06 && Math.abs(dx) > 0.27 && Math.abs(dx / dt) > 1.18) {
          swipeDir = dx > 0 ? 1 : -1;
          this.swipeCooldownUntilMs = nowMs + 950;
          this.posHistory.length = 0;
        }
      }
    } else {
      this.posHistory.length = 0;
    }

    // 5. Dwell gestures: Peace (Next Shape), 3 Fingers (Palette), Shaka (Slow-Mo), Thumbs Up (Pulse)
    let triggerNextShape = false;
    let triggerNextPalette = false;
    let triggerSlowMoToggle = false;
    let dwellProgress = 0;
    let dwellLabel = '';

    const dwellMap = {
      peace: 'Next Shape',
      three: 'Palette',
      shaka: 'Slow-Mo',
      thumbsUp: 'Energy Pulse',
    };
    const activeDwellPose = dwellMap[pose] ? pose : null;

    if (activeDwellPose && nowMs > this.cooldownUntilMs && !secondary) {
      if (this.dwellGesture !== activeDwellPose) {
        this.dwellGesture = activeDwellPose;
        this.dwellStartMs = nowMs;
      }
      const elapsed = nowMs - this.dwellStartMs;
      dwellProgress = clamp(elapsed / this.dwellDurationMs, 0, 1);
      dwellLabel = dwellMap[activeDwellPose];

      if (dwellProgress >= 1) {
        if (activeDwellPose === 'peace') triggerNextShape = true;
        else if (activeDwellPose === 'three') triggerNextPalette = true;
        else if (activeDwellPose === 'shaka') triggerSlowMoToggle = true;
        else if (activeDwellPose === 'thumbsUp') triggerBurst = true;
        this.cooldownUntilMs = nowMs + 950;
        this.dwellGesture = null;
        dwellProgress = 0;
      }
    } else {
      this.dwellGesture = null;
    }

    // 6. Smooth 3D Hand Position, Depth, and Roll
    let rawX = primary.mirroredX;
    let rawY = primary.y;
    let rawRoll = primary.rollAngle;

    if (pose === 'point' && !secondary) {
      rawX = primary.tipMirroredX;
      rawY = primary.tipY;
    } else if (secondary) {
      // Midpoint & steering angle between both hands
      rawX = (primary.mirroredX + secondary.mirroredX) * 0.5;
      rawY = (primary.y + secondary.y) * 0.5;
      const left = primary.mirroredX < secondary.mirroredX ? primary : secondary;
      const right = left === primary ? secondary : primary;
      rawRoll = Math.atan2(left.y - right.y, Math.max(0.05, right.mirroredX - left.mirroredX));
    }

    const smoothX = this.filters.normX.filter((rawX - 0.5) * 2.0, tSec);
    const smoothY = this.filters.normY.filter((rawY - 0.5) * 2.0, tSec);
    const smoothRoll = this.filters.roll.filter(clamp(rawRoll, -1.2, 1.2), tSec);

    // Hand proximity depth: normal handScale ~ 0.14..0.34 -> depth [-1 .. +1]
    const rawDepth = clamp(((primary.handScale - 0.22) / 0.14), -1.0, 1.0);
    const smoothDepth = this.filters.depth.filter(rawDepth, tSec);

    // Magnetic field force
    let handForce = 0;
    if (pose === 'point') handForce = 1.45;
    else if (pose === 'fist') handForce = -1.15;
    else if (pose === 'open') handForce = 0.5;
    else if (pose === 'rock') handForce = 0.85;

    const vortexActive = pose === 'rock' && !secondary;

    const labelMap = {
      open: secondary ? 'Two-Hand Steer & Stretch' : 'Open Palm (Expand / Swipe)',
      fist: 'Fist (Implode / Charge)',
      pinch: 'Pinch (X: Hue · Y: Swirl)',
      point: 'Point (Gravity Wand)',
      peace: 'Peace (Hold: Next Shape)',
      three: '3 Fingers (Hold: Palette)',
      rock: 'Rock (Vortex Spin!)',
      shaka: 'Shaka (Hold: Slow-Mo)',
      thumbsUp: 'Thumbs Up (Hold: Pulse)',
      relaxed: 'Tracking Hand Position',
    };

    const frame = {
      detected: true,
      handCount: hands.length,
      pose,
      gestureLabel: secondary ? labelMap.open : (labelMap[pose] || 'Tracking'),
      expansion: smoothExpansion,
      hueDeg,
      pinchTurbulence,
      normX: smoothX,
      normY: smoothY,
      depth: smoothDepth,
      roll: smoothRoll,
      handForce,
      vortexActive,
      triggerBurst,
      swipeDir,
      triggerNextShape,
      triggerNextPalette,
      triggerSlowMoToggle,
      dwellProgress,
      dwellLabel,
    };

    this.onGestureFrame(frame);
    return frame;
  }
}
