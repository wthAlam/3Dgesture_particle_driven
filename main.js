import { TEMPLATES, PALETTES } from './templates.js';
import { ParticleSystemController } from './particleSystem.js';
import { HandGestureTracker } from './handTracker.js';

const canvas = document.getElementById('particle-canvas');
const particleSystem = new ParticleSystemController(canvas);

// HUD elements
const hudShapeName = document.getElementById('hud-shape-name');
const hudGestureName = document.getElementById('hud-gesture-name');
const hudFps = document.getElementById('hud-fps');

const btnToggleCamera = document.getElementById('btn-toggle-camera');
const cameraStatusDot = document.getElementById('camera-status-dot');
const cameraStatusText = document.getElementById('camera-status-text');
const cameraPlaceholder = document.getElementById('camera-placeholder');
const webcamVideo = document.getElementById('webcam-video');
const landmarkCanvas = document.getElementById('landmark-canvas');

const dwellIndicator = document.getElementById('dwell-indicator');
const dwellCircle = document.getElementById('dwell-progress-circle');
const dwellLabel = document.getElementById('dwell-label');

const meterExpansion = document.getElementById('meter-expansion');
const valExpansion = document.getElementById('val-expansion');
const meterHue = document.getElementById('meter-hue');
const valHue = document.getElementById('val-hue');

// Controls
const controlsDrawer = document.getElementById('controls-drawer');
const btnToggleControls = document.getElementById('btn-toggle-controls');
const sliderExpansion = document.getElementById('slider-expansion');
const labelExpansion = document.getElementById('label-expansion');
const sliderHue = document.getElementById('slider-hue');
const labelHue = document.getElementById('label-hue');
const sliderTurbulence = document.getElementById('slider-turbulence');
const labelTurbulence = document.getElementById('label-turbulence');
const sliderSize = document.getElementById('slider-size');
const labelSize = document.getElementById('label-size');
const toggleBloom = document.getElementById('toggle-bloom');
const toggleAutoRotate = document.getElementById('toggle-autorotate');
const btnBurst = document.getElementById('btn-burst');

const templateButtonsEl = document.getElementById('template-buttons');
const paletteGridEl = document.getElementById('palette-grid');
const guideOverlay = document.getElementById('guide-overlay');
const btnToggleGuide = document.getElementById('btn-toggle-guide');
const btnCloseGuide = document.getElementById('btn-close-guide');
const toastEl = document.getElementById('toast');

let currentPaletteIndex = 0;
let toastTimer = null;

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.add('hidden');
  }, 2100);
}

function selectTemplate(templateId, viaGesture = false) {
  const tpl = particleSystem.setTemplate(templateId);
  if (!tpl) return;
  hudShapeName.textContent = tpl.name;

  for (const btn of templateButtonsEl.querySelectorAll('.tpl-btn')) {
    btn.classList.toggle('active', btn.dataset.id === tpl.id);
  }
  if (viaGesture) {
    showToast(`${tpl.icon} Morphed to ${tpl.name}`);
  }
}

function selectPalette(paletteId, viaGesture = false) {
  const idx = PALETTES.findIndex((p) => p.id === paletteId);
  if (idx === -1) return;
  currentPaletteIndex = idx;
  const pal = particleSystem.setPalette(paletteId);
  for (const btn of paletteGridEl.querySelectorAll('.palette-chip')) {
    btn.classList.toggle('active', btn.dataset.id === paletteId);
  }
  if (viaGesture && pal) {
    showToast(`🎨 Palette: ${pal.name}`);
  }
}

function cyclePalette(viaGesture = false) {
  const nextIdx = (currentPaletteIndex + 1) % PALETTES.length;
  selectPalette(PALETTES[nextIdx].id, viaGesture);
}

function syncExpansionUI(val) {
  const clamped = Math.max(0.25, Math.min(2.6, val));
  sliderExpansion.value = clamped.toFixed(2);
  labelExpansion.textContent = `${clamped.toFixed(2)}x`;
  valExpansion.textContent = `${clamped.toFixed(2)}x`;
  const pct = ((clamped - 0.25) / (2.6 - 0.25)) * 100;
  meterExpansion.style.width = `${Math.max(0, Math.min(100, pct))}%`;
}

function syncHueUI(deg) {
  const d = Math.round(((deg % 360) + 360) % 360);
  sliderHue.value = String(d);
  labelHue.textContent = `${d}°`;
  valHue.textContent = `${d}°`;
  meterHue.style.left = `${(d / 360) * 100}%`;
}

// Build template dock buttons
TEMPLATES.forEach((tpl, index) => {
  const btn = document.createElement('button');
  btn.className = `tpl-btn${index === 0 ? ' active' : ''}`;
  btn.dataset.id = tpl.id;
  btn.innerHTML = `
    <span class="tpl-icon">${tpl.icon}</span>
    <span class="tpl-meta">
      <span class="tpl-name">${tpl.name}</span>
      <span class="tpl-key">${index + 1}</span>
    </span>
  `;
  btn.addEventListener('click', () => selectTemplate(tpl.id));
  templateButtonsEl.appendChild(btn);
});

// Build palette swatches
PALETTES.forEach((pal, index) => {
  const btn = document.createElement('button');
  btn.className = `palette-chip${index === 0 ? ' active' : ''}`;
  btn.dataset.id = pal.id;
  btn.title = pal.name;
  btn.innerHTML = `
    <span class="palette-dots">
      <i style="background:${pal.colors[0]}"></i>
      <i style="background:${pal.colors[1]}"></i>
      <i style="background:${pal.colors[2]}"></i>
    </span>
    <span>${pal.name}</span>
  `;
  btn.addEventListener('click', () => selectPalette(pal.id));
  paletteGridEl.appendChild(btn);
});

// Slider listeners
sliderExpansion.addEventListener('input', (e) => {
  const v = parseFloat(e.target.value);
  particleSystem.setExpansion(v);
  syncExpansionUI(v);
});

sliderHue.addEventListener('input', (e) => {
  const deg = parseFloat(e.target.value);
  particleSystem.setHueShift(deg);
  syncHueUI(deg);
});

sliderTurbulence.addEventListener('input', (e) => {
  const v = parseFloat(e.target.value);
  particleSystem.setTurbulence(v);
  labelTurbulence.textContent = v.toFixed(2);
});

sliderSize.addEventListener('input', (e) => {
  const v = parseFloat(e.target.value);
  particleSystem.setPointScale(v);
  labelSize.textContent = `${v.toFixed(2)}x`;
});

toggleBloom.addEventListener('change', (e) => {
  particleSystem.setBloomEnabled(e.target.checked);
});

toggleAutoRotate.addEventListener('change', (e) => {
  particleSystem.setAutoRotate(e.target.checked);
});

btnBurst.addEventListener('click', () => {
  particleSystem.triggerPulse(1.15);
});

btnToggleControls.addEventListener('click', () => {
  controlsDrawer.classList.toggle('collapsed');
});

btnToggleGuide.addEventListener('click', () => {
  guideOverlay.classList.toggle('hidden');
});

btnCloseGuide.addEventListener('click', () => {
  guideOverlay.classList.add('hidden');
});

guideOverlay.addEventListener('click', (e) => {
  if (e.target === guideOverlay) guideOverlay.classList.add('hidden');
});

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const num = parseInt(e.key, 10);
  if (num >= 1 && num <= TEMPLATES.length) {
    selectTemplate(TEMPLATES[num - 1].id);
  } else if (e.code === 'Space') {
    e.preventDefault();
    particleSystem.triggerPulse(1.2);
  } else if (e.key === 'ArrowRight') {
    const tpl = particleSystem.nextTemplate(1);
    if (tpl) selectTemplate(tpl.id);
  } else if (e.key === 'ArrowLeft') {
    const tpl = particleSystem.nextTemplate(-1);
    if (tpl) selectTemplate(tpl.id);
  } else if (e.key === 'Escape') {
    guideOverlay.classList.add('hidden');
  }
});

// Hand gesture tracker
const DWELL_CIRCUMFERENCE = 2 * Math.PI * 18;
dwellCircle.style.strokeDasharray = `${DWELL_CIRCUMFERENCE}`;
dwellCircle.style.strokeDashoffset = `${DWELL_CIRCUMFERENCE}`;

const tracker = new HandGestureTracker({
  videoEl: webcamVideo,
  canvasEl: landmarkCanvas,
  onStatus(state, text) {
    cameraStatusDot.dataset.state = state;
    cameraStatusText.textContent = text;
    if (state === 'active') {
      cameraPlaceholder.classList.add('hidden');
      btnToggleCamera.textContent = 'Stop Camera';
      btnToggleCamera.classList.remove('primary');
    } else if (state === 'loading') {
      btnToggleCamera.disabled = true;
      btnToggleCamera.textContent = 'Loading...';
    } else {
      btnToggleCamera.disabled = false;
      btnToggleCamera.textContent = 'Enable Camera';
      btnToggleCamera.classList.add('primary');
      cameraPlaceholder.classList.remove('hidden');
      dwellIndicator.classList.remove('visible');
      hudGestureName.textContent = 'Mouse / Idle';
      particleSystem.clearHandField();
    }
    if (state === 'active') {
      btnToggleCamera.disabled = false;
    }
  },
  onGestureFrame(frame) {
    hudGestureName.textContent = frame.gestureLabel;

    if (!frame.detected) {
      dwellIndicator.classList.remove('visible');
      particleSystem.clearHandField();
      return;
    }

    // Apply expansion
    particleSystem.setExpansion(frame.expansion);
    syncExpansionUI(frame.expansion);

    // Apply hue sweep during pinch
    if (frame.hueDeg !== null) {
      particleSystem.setHueShift(frame.hueDeg);
      syncHueUI(frame.hueDeg);
    }

    // Apply 3D tilt & hand magnetic field
    particleSystem.setHandTiltAndField(frame.normX, frame.normY, frame.handForce);

    // Fist -> Open release burst
    if (frame.triggerBurst) {
      particleSystem.triggerPulse(1.35);
      showToast('✨ Energy Burst!');
    }

    // Horizontal swipe -> Next/Prev shape
    if (frame.swipeDir !== 0) {
      const tpl = particleSystem.nextTemplate(frame.swipeDir);
      if (tpl) selectTemplate(tpl.id, true);
    }

    // Dwell progress indicator
    if (frame.dwellProgress > 0.04) {
      dwellIndicator.classList.add('visible');
      dwellLabel.textContent = frame.dwellLabel;
      const offset = DWELL_CIRCUMFERENCE * (1 - frame.dwellProgress);
      dwellCircle.style.strokeDashoffset = `${offset}`;
    } else {
      dwellIndicator.classList.remove('visible');
    }

    if (frame.triggerNextShape) {
      const tpl = particleSystem.nextTemplate(1);
      if (tpl) selectTemplate(tpl.id, true);
    }

    if (frame.triggerNextPalette) {
      cyclePalette(true);
    }
  },
});

btnToggleCamera.addEventListener('click', async () => {
  if (tracker.running) {
    tracker.stop();
  } else {
    try {
      await tracker.start();
      showToast('📷 Hand tracking active — show your palm!');
    } catch (err) {
      showToast(`Camera unavailable: ${err.message || 'Check permissions'}`);
    }
  }
});

// Subtle pointer magnetic interaction when camera is off
canvas.addEventListener('pointermove', (e) => {
  if (tracker.running) return;
  const nx = (e.clientX / window.innerWidth) * 2 - 1;
  const ny = (e.clientY / window.innerHeight) * 2 - 1;
  particleSystem.setHandTiltAndField(nx * 0.4, ny * 0.4, 0.25);
});

canvas.addEventListener('pointerleave', () => {
  if (!tracker.running) particleSystem.clearHandField();
});

// Initialize UI meters
syncExpansionUI(1.0);
syncHueUI(0);

// Animation & FPS loop
let prevTime = performance.now();
let startTime = prevTime;
let fpsFrames = 0;
let fpsLastUpdate = prevTime;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - prevTime) / 1000);
  prevTime = now;

  const elapsed = (now - startTime) / 1000;
  particleSystem.update(dt, elapsed);

  fpsFrames++;
  if (now - fpsLastUpdate >= 500) {
    const fps = Math.round((fpsFrames * 1000) / (now - fpsLastUpdate));
    hudFps.textContent = String(fps);
    fpsFrames = 0;
    fpsLastUpdate = now;
  }
}

requestAnimationFrame(animate);
