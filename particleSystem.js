import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { PARTICLE_COUNT, TEMPLATES, PALETTES, generateTemplateData } from './templates.js';

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 aPosTo;
  attribute vec3 aColorFrom;
  attribute vec3 aColorTo;
  attribute float aSizeFrom;
  attribute float aSizeTo;
  attribute vec3 aVelFrom;
  attribute vec3 aVelTo;
  attribute float aRoleFrom;
  attribute float aRoleTo;
  attribute vec3 aSeed;

  uniform float uTime;
  uniform float uMorph;
  uniform float uExpansion;
  uniform float uTurbulence;
  uniform float uPointScale;
  uniform float uPixelRatio;
  uniform float uPulse;
  uniform float uFromMode;
  uniform float uToMode;
  uniform vec3 uHandPos;
  uniform float uHandForce;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;

  vec3 rotateY(vec3 p, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  }

  vec3 applyModeMotion(vec3 p, vec3 vel, float role, float mode, float t) {
    // 0: Heart - rhythmic lub-dub heartbeat
    if (mode < 0.5) {
      float beatPhase = fract(t * 0.92);
      float d1 = (beatPhase - 0.12) * 14.0;
      float d2 = (beatPhase - 0.28) * 16.0;
      float lub = exp(-d1 * d1);
      float dub = 0.72 * exp(-d2 * d2);
      float beat = 1.0 + 0.11 * (lub + dub);
      return p * beat;
    }
    // 1: Flower - gentle petal breath & sway
    if (mode < 1.5) {
      float sway = sin(t * 1.4 + length(p.xz) * 0.9) * 0.08 * (1.0 - role);
      p.y += sway;
      p.xz *= 1.0 + sin(t * 0.8) * 0.035;
      return p;
    }
    // 2: Saturn - orbital ring swirl along tilted plane
    if (mode < 2.5) {
      if (role > 0.5) {
        float angle = t * (0.28 / max(1.0, length(p.xz) * 0.35));
        // Tilt normal ~26.7 deg around X and 0.22 around Z
        vec3 n = normalize(vec3(-0.21, 0.89, 0.40));
        float c = cos(angle);
        float s = sin(angle);
        p = p * c + cross(n, p) * s + n * dot(n, p) * (1.0 - c);
      }
      return p;
    }
    // 3: Fireworks - living burst cycles & shimmer trails
    if (mode < 3.5) {
      float cycle = fract(t * 0.24 + aSeed.x * 0.12);
      float burst = smoothstep(0.0, 0.35, cycle);
      float fade = 1.0 - smoothstep(0.65, 1.0, cycle);
      float expand = mix(0.28, 1.25, pow(max(0.0001, burst), 0.55));
      vec3 outPos = p * expand + vel * (cycle * 0.55);
      outPos.y -= cycle * cycle * 0.95;
      return mix(p, outPos, 0.65) + vec3(0.0, 0.15 * fade, 0.0);
    }
    // 4: Galaxy - differential Keplerian spiral rotation
    if (mode < 4.5) {
      float r = length(p.xz);
      float angularVel = 0.38 / (0.65 + r * 0.32);
      return rotateY(p, t * angularVel);
    }
    // 5: DNA - vertical wave & helical rotation
    float twist = t * 0.45;
    p = rotateY(p, twist);
    p.y += sin(t * 1.8 + aSeed.y * 6.2831) * 0.06;
    return p;
  }

  void main() {
    float m = smoothstep(0.0, 1.0, uMorph);

    vec3 baseFrom = applyModeMotion(position, aVelFrom, aRoleFrom, uFromMode, uTime);
    vec3 baseTo = applyModeMotion(aPosTo, aVelTo, aRoleTo, uToMode, uTime);
    vec3 pos = mix(baseFrom, baseTo, m);

    // Morph transition swirl arc
    float morphArc = sin(m * 3.14159265);
    pos = rotateY(pos, morphArc * (0.45 + aSeed.x * 0.5));
    pos += normalize(pos + vec3(0.001)) * morphArc * (0.35 + aSeed.y * 0.45);

    // Apply hand-controlled expansion
    pos *= uExpansion;

    // Pulse / shockwave burst
    vec3 radialDir = normalize(pos + vec3(0.0001, 0.0001, 0.0001));
    vec3 vel = mix(aVelFrom, aVelTo, m);
    pos += (radialDir * 1.4 + vel * 0.4) * uPulse * (0.5 + aSeed.z * 0.9);

    // Organic curl-like turbulence
    float turbAmp = uTurbulence * (0.35 + 0.65 * aSeed.z);
    pos.x += sin(pos.y * 1.7 + uTime * 1.5 + aSeed.x * 6.28) * turbAmp * 0.35;
    pos.y += cos(pos.z * 1.7 + uTime * 1.3 + aSeed.y * 6.28) * turbAmp * 0.35;
    pos.z += sin(pos.x * 1.7 + uTime * 1.4 + aSeed.z * 6.28) * turbAmp * 0.35;

    // Hand 3D magnetic attraction / repulsion field
    if (abs(uHandForce) > 0.01) {
      vec3 toHand = uHandPos - pos;
      float d = length(toHand);
      float influence = exp(-d * 0.32);
      pos += normalize(toHand + vec3(0.0001)) * influence * uHandForce * 1.35;
    }

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float baseSize = mix(aSizeFrom, aSizeTo, m);
    float twinkle = 0.84 + 0.22 * sin(uTime * (2.2 + aSeed.x * 3.0) + aSeed.y * 12.0);
    float perspectiveSize = baseSize * uPointScale * twinkle * (46.0 / max(1.0, -mvPosition.z));
    gl_PointSize = clamp(perspectiveSize * uPixelRatio, 1.2, 20.0);

    vColor = mix(aColorFrom, aColorTo, m);
    vAlpha = clamp(0.28 + 0.22 * twinkle, 0.16, 0.52);
    vSparkle = aSeed.x;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uHueShift;
  uniform float uPaletteMix;
  uniform vec3 uPalette0;
  uniform vec3 uPalette1;
  uniform vec3 uPalette2;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vSparkle;

  // Exact hue rotation around the (1,1,1) luminance axis
  vec3 shiftHue(vec3 col, float angle) {
    const vec3 k = vec3(0.57735026919);
    float cosA = cos(angle);
    return col * cosA + cross(k, col) * sin(angle) + k * dot(k, col) * (1.0 - cosA);
  }

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float dist = length(uv);
    if (dist > 0.5) discard;

    // Smooth hot core + luminous aura falloff
    float core = exp(-dist * dist * 28.0);
    float edge = max(0.0, 1.0 - dist * 2.0);
    float halo = edge * edge * 0.32;
    float alpha = (core * 0.85 + halo) * vAlpha;

    vec3 col = vColor;
    if (uPaletteMix > 0.001) {
      float lum = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 pal = vSparkle < 0.5
        ? mix(uPalette0, uPalette1, clamp(lum * 1.35, 0.0, 1.0))
        : mix(uPalette1, uPalette2, clamp(lum * 1.35, 0.0, 1.0));
      col = mix(col, pal, uPaletteMix);
    }

    col = clamp(shiftHue(col, uHueShift), 0.0, 1.05);
    // Subtle center highlight without washing out color saturation
    col = mix(col, vec3(1.0), core * 0.16);

    gl_FragColor = vec4(col, alpha);
  }
`;

export class ParticleSystemController {
  constructor(canvas) {
    this.canvas = canvas;
    this.count = PARTICLE_COUNT;

    // Cache generated templates for instant zero-lag morphing
    this.templateCache = new Map();
    for (const tpl of TEMPLATES) {
      this.templateCache.set(tpl.id, generateTemplateData(tpl.id, this.count));
    }

    this.currentTemplateIndex = 0;
    this.currentTemplateId = TEMPLATES[0].id;

    // Smoothed animation states
    this.state = {
      expansion: 1.0,
      targetExpansion: 1.0,
      hueDeg: 0,
      targetHueDeg: 0,
      turbulence: 0.18,
      targetTurbulence: 0.18,
      pointScale: 1.0,
      pulse: 0.0,
      morphProgress: 1.0,
      handPos: new THREE.Vector3(0, 0, 0),
      targetHandPos: new THREE.Vector3(0, 0, 0),
      handForce: 0.0,
      targetHandForce: 0.0,
      rotOffsetX: 0,
      rotOffsetY: 0,
      rotOffsetZ: 0,
      targetRotX: 0,
      targetRotY: 0,
      targetRotZ: 0,
      depthOffsetZ: 0,
      targetDepthZ: 0,
      vortexActive: false,
      vortexFactor: 0,
      spinAngle: 0,
      simTime: 0,
      timeScale: 1.0,
      targetTimeScale: 1.0,
      autoRotate: true,
      bloomEnabled: true,
    };

    this._initThree();
    this._initBackgroundStars();
    this._initParticleMesh();
    this._initHandCursorOrb();
    this._bindResize();
  }

  _initThree() {
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x040712, 0.022);

    const width = window.innerWidth;
    const height = window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(52, width / height, 0.1, 200);
    this.camera.position.set(0, 0.8, 13.8);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 28;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.65;

    // Post-processing with UnrealBloomPass
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.42, // strength
      0.35, // radius
      0.58  // threshold
    );
    this.composer.addPass(this.bloomPass);
  }

  _initBackgroundStars() {
    const starCount = 1400;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const c = new THREE.Color();

    for (let i = 0; i < starCount; i++) {
      const r = 24 + Math.random() * 65;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      c.setHSL(0.55 + Math.random() * 0.2, 0.4, 0.65 + Math.random() * 0.35);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });

    this.starField = new THREE.Points(geo, mat);
    this.scene.add(this.starField);
  }

  _initParticleMesh() {
    const initial = this.templateCache.get(this.currentTemplateId);
    const seeds = new Float32Array(this.count * 3);
    for (let i = 0; i < seeds.length; i++) {
      seeds[i] = Math.random();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(initial.positions), 3));
    geo.setAttribute('aPosTo', new THREE.BufferAttribute(new Float32Array(initial.positions), 3));
    geo.setAttribute('aColorFrom', new THREE.BufferAttribute(new Float32Array(initial.colors), 3));
    geo.setAttribute('aColorTo', new THREE.BufferAttribute(new Float32Array(initial.colors), 3));
    geo.setAttribute('aSizeFrom', new THREE.BufferAttribute(new Float32Array(initial.sizes), 1));
    geo.setAttribute('aSizeTo', new THREE.BufferAttribute(new Float32Array(initial.sizes), 1));
    geo.setAttribute('aVelFrom', new THREE.BufferAttribute(new Float32Array(initial.velocities), 3));
    geo.setAttribute('aVelTo', new THREE.BufferAttribute(new Float32Array(initial.velocities), 3));
    geo.setAttribute('aRoleFrom', new THREE.BufferAttribute(new Float32Array(initial.roles), 1));
    geo.setAttribute('aRoleTo', new THREE.BufferAttribute(new Float32Array(initial.roles), 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

    this.geometry = geo;

    const pal = PALETTES[0];
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uMorph: { value: 1.0 },
        uExpansion: { value: 1.0 },
        uTurbulence: { value: 0.18 },
        uPointScale: { value: 1.0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
        uPulse: { value: 0.0 },
        uFromMode: { value: 0 },
        uToMode: { value: 0 },
        uHandPos: { value: new THREE.Vector3(0, 0, 0) },
        uHandForce: { value: 0.0 },
        uHueShift: { value: 0.0 },
        uPaletteMix: { value: 0.0 },
        uPalette0: { value: new THREE.Color(pal.colors[0]) },
        uPalette1: { value: new THREE.Color(pal.colors[1]) },
        uPalette2: { value: new THREE.Color(pal.colors[2]) },
      },
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.pointsGroup = new THREE.Group();
    this.pointsGroup.add(this.points);
    this.scene.add(this.pointsGroup);
  }

  _initHandCursorOrb() {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.25, 'rgba(56, 189, 248, 0.8)');
    grad.addColorStop(0.6, 'rgba(168, 85, 247, 0.28)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.handOrb = new THREE.Sprite(mat);
    this.handOrb.scale.set(1.4, 1.4, 1.4);
    this.pointsGroup.add(this.handOrb);
  }

  _bindResize() {
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
      this.bloomPass.setSize(w, h);
      this.material.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, 2);
    });
  }

  /**
   * Smoothly morphs from current visual state to the target template.
   */
  setTemplate(templateId) {
    const idx = TEMPLATES.findIndex((t) => t.id === templateId);
    if (idx === -1) return null;

    const targetTpl = TEMPLATES[idx];
    const targetData = this.templateCache.get(targetTpl.id);

    // Snapshot current interpolated state into 'From' attributes so mid-morph transitions are seamless!
    const m = THREE.MathUtils.smoothstep(this.state.morphProgress, 0, 1);
    const posFrom = this.geometry.attributes.position.array;
    const posTo = this.geometry.attributes.aPosTo.array;
    const colFrom = this.geometry.attributes.aColorFrom.array;
    const colTo = this.geometry.attributes.aColorTo.array;
    const sizeFrom = this.geometry.attributes.aSizeFrom.array;
    const sizeTo = this.geometry.attributes.aSizeTo.array;
    const velFrom = this.geometry.attributes.aVelFrom.array;
    const velTo = this.geometry.attributes.aVelTo.array;
    const roleFrom = this.geometry.attributes.aRoleFrom.array;
    const roleTo = this.geometry.attributes.aRoleTo.array;

    for (let i = 0; i < posFrom.length; i++) {
      posFrom[i] = posFrom[i] + (posTo[i] - posFrom[i]) * m;
      colFrom[i] = colFrom[i] + (colTo[i] - colFrom[i]) * m;
      velFrom[i] = velFrom[i] + (velTo[i] - velFrom[i]) * m;
    }
    for (let i = 0; i < sizeFrom.length; i++) {
      sizeFrom[i] = sizeFrom[i] + (sizeTo[i] - sizeFrom[i]) * m;
      roleFrom[i] = roleFrom[i] + (roleTo[i] - roleFrom[i]) * m;
    }

    posTo.set(targetData.positions);
    colTo.set(targetData.colors);
    sizeTo.set(targetData.sizes);
    velTo.set(targetData.velocities);
    roleTo.set(targetData.roles);

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aPosTo.needsUpdate = true;
    this.geometry.attributes.aColorFrom.needsUpdate = true;
    this.geometry.attributes.aColorTo.needsUpdate = true;
    this.geometry.attributes.aSizeFrom.needsUpdate = true;
    this.geometry.attributes.aSizeTo.needsUpdate = true;
    this.geometry.attributes.aVelFrom.needsUpdate = true;
    this.geometry.attributes.aVelTo.needsUpdate = true;
    this.geometry.attributes.aRoleFrom.needsUpdate = true;
    this.geometry.attributes.aRoleTo.needsUpdate = true;

    this.material.uniforms.uFromMode.value = this.material.uniforms.uToMode.value;
    this.material.uniforms.uToMode.value = targetTpl.shaderMode;

    this.state.morphProgress = 0.0;
    this.currentTemplateIndex = idx;
    this.currentTemplateId = targetTpl.id;
    this.triggerPulse(0.65);

    return targetTpl;
  }

  nextTemplate(step = 1) {
    const nextIdx = (this.currentTemplateIndex + step + TEMPLATES.length) % TEMPLATES.length;
    return this.setTemplate(TEMPLATES[nextIdx].id);
  }

  setPalette(paletteId) {
    const pal = PALETTES.find((p) => p.id === paletteId);
    if (!pal) return null;

    if (pal.id === 'natural') {
      this.material.uniforms.uPaletteMix.value = 0.0;
    } else {
      this.material.uniforms.uPalette0.value.set(pal.colors[0]);
      this.material.uniforms.uPalette1.value.set(pal.colors[1]);
      this.material.uniforms.uPalette2.value.set(pal.colors[2]);
      this.material.uniforms.uPaletteMix.value = 0.88;
    }
    return pal;
  }

  setExpansion(val) {
    this.state.targetExpansion = THREE.MathUtils.clamp(val, 0.25, 2.8);
  }

  setHueShift(deg) {
    this.state.targetHueDeg = ((deg % 360) + 360) % 360;
  }

  setTurbulence(val) {
    this.state.targetTurbulence = THREE.MathUtils.clamp(val, 0.0, 1.5);
  }

  setPointScale(val) {
    this.state.pointScale = THREE.MathUtils.clamp(val, 0.4, 2.5);
    this.material.uniforms.uPointScale.value = this.state.pointScale;
  }

  setBloomEnabled(enabled) {
    this.state.bloomEnabled = enabled;
    this.bloomPass.enabled = enabled;
  }

  setAutoRotate(enabled) {
    this.state.autoRotate = enabled;
    this.controls.autoRotate = enabled;
  }

  setHandTiltAndField(normX, normY, force = 0, { depth = 0, roll = 0, vortex = false } = {}) {
    // normX, normY in [-1..1]
    this.state.targetRotY = normX * 0.62;
    this.state.targetRotX = normY * 0.42;
    this.state.targetRotZ = -roll * 0.65;
    this.state.targetDepthZ = depth * 1.75;
    this.state.targetHandPos.set(normX * 4.8, -normY * 3.8, 1.2 + depth * 1.6);
    this.state.targetHandForce = force;
    this.state.vortexActive = vortex;
  }

  clearHandField() {
    this.state.targetRotX = 0;
    this.state.targetRotY = 0;
    this.state.targetRotZ = 0;
    this.state.targetDepthZ = 0;
    this.state.targetHandForce = 0;
    this.state.vortexActive = false;
  }

  toggleSlowMo() {
    const isSlow = this.state.targetTimeScale < 0.5;
    this.state.targetTimeScale = isSlow ? 1.0 : 0.08;
    return !isSlow;
  }

  setSlowMo(enabled) {
    this.state.targetTimeScale = enabled ? 0.08 : 1.0;
  }

  triggerPulse(strength = 1.0) {
    this.state.pulse = Math.max(this.state.pulse, strength);
  }

  update(dt, _elapsed) {
    const damp = 1 - Math.exp(-8.0 * dt);
    const slowDamp = 1 - Math.exp(-4.5 * dt);

    this.state.timeScale += (this.state.targetTimeScale - this.state.timeScale) * damp;
    const simDt = dt * this.state.timeScale;
    this.state.simTime += simDt;

    if (this.state.morphProgress < 1.0) {
      this.state.morphProgress = Math.min(1.0, this.state.morphProgress + dt * 0.85);
    }

    this.state.expansion += (this.state.targetExpansion - this.state.expansion) * damp;
    this.state.turbulence += (this.state.targetTurbulence - this.state.turbulence) * damp;

    // Vortex spin boost smoothly accelerates & coasts
    const targetVortex = this.state.vortexActive ? 1.0 : 0.0;
    this.state.vortexFactor += (targetVortex - this.state.vortexFactor) * slowDamp;
    this.state.spinAngle += simDt * (this.state.vortexFactor * 2.6);

    // Shortest-angle hue interpolation
    let hueDiff = this.state.targetHueDeg - this.state.hueDeg;
    if (hueDiff > 180) hueDiff -= 360;
    if (hueDiff < -180) hueDiff += 360;
    this.state.hueDeg = ((this.state.hueDeg + hueDiff * damp) % 360 + 360) % 360;

    this.state.pulse *= Math.exp(-3.8 * dt);
    if (this.state.pulse < 0.002) this.state.pulse = 0;

    this.state.handPos.lerp(this.state.targetHandPos, damp);
    this.state.handForce += (this.state.targetHandForce - this.state.handForce) * damp;

    this.state.rotOffsetX += (this.state.targetRotX - this.state.rotOffsetX) * slowDamp;
    this.state.rotOffsetY += (this.state.targetRotY - this.state.rotOffsetY) * slowDamp;
    this.state.rotOffsetZ += (this.state.targetRotZ - this.state.rotOffsetZ) * slowDamp;
    this.state.depthOffsetZ += (this.state.targetDepthZ - this.state.depthOffsetZ) * slowDamp;

    this.pointsGroup.rotation.x = this.state.rotOffsetX;
    this.pointsGroup.rotation.y = this.state.rotOffsetY + this.state.spinAngle;
    this.pointsGroup.rotation.z = this.state.rotOffsetZ;
    this.pointsGroup.position.z = this.state.depthOffsetZ;

    // Update 3D hand magnetic orb visual
    if (this.handOrb) {
      this.handOrb.position.copy(this.state.handPos);
      const forceMag = Math.abs(this.state.handForce);
      const targetOpacity = forceMag > 0.28 ? Math.min(0.75, forceMag * 0.45) : 0.0;
      this.handOrb.material.opacity += (targetOpacity - this.handOrb.material.opacity) * damp;
      const orbScale = 0.9 + forceMag * 0.65;
      this.handOrb.scale.set(orbScale, orbScale, orbScale);
      if (this.state.vortexActive) {
        this.handOrb.material.color.setHex(0xfb923c);
      } else if (this.state.handForce < -0.2) {
        this.handOrb.material.color.setHex(0xfb7185);
      } else {
        this.handOrb.material.color.setHex(0x38bdf8);
      }
    }

    const u = this.material.uniforms;
    u.uTime.value = this.state.simTime;
    u.uMorph.value = this.state.morphProgress;
    u.uExpansion.value = this.state.expansion;
    u.uTurbulence.value = this.state.turbulence + this.state.vortexFactor * 0.55;
    u.uPulse.value = this.state.pulse;
    u.uHueShift.value = THREE.MathUtils.degToRad(this.state.hueDeg);
    u.uHandPos.value.copy(this.state.handPos);
    u.uHandForce.value = this.state.handForce;

    this.starField.rotation.y += simDt * 0.012;
    this.controls.update();

    if (this.state.bloomEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
