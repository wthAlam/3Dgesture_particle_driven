import * as THREE from 'three';

export const PARTICLE_COUNT = 16000;

export const TEMPLATES = [
  {
    id: 'heart',
    name: 'Heart',
    icon: '♥',
    hint: 'Pulse of passion',
    shaderMode: 0,
  },
  {
    id: 'flower',
    name: 'Lotus Flower',
    icon: '❀',
    hint: 'Fibonacci bloom',
    shaderMode: 1,
  },
  {
    id: 'saturn',
    name: 'Saturn',
    icon: '🪐',
    hint: 'Orbital rings',
    shaderMode: 2,
  },
  {
    id: 'fireworks',
    name: 'Fireworks',
    icon: '✦',
    hint: 'Multi-shell burst',
    shaderMode: 3,
  },
  {
    id: 'galaxy',
    name: 'Spiral Galaxy',
    icon: '🌀',
    hint: 'Cosmic arms',
    shaderMode: 4,
  },
  {
    id: 'dna',
    name: 'DNA Helix',
    icon: '🧬',
    hint: 'Double strand',
    shaderMode: 5,
  },
];

export const PALETTES = [
  { id: 'natural', name: 'Natural', colors: ['#ff4d8d', '#ffbe55', '#5eead4'] },
  { id: 'aurora', name: 'Aurora', colors: ['#22d3ee', '#34d399', '#a78bfa'] },
  { id: 'ember', name: 'Solar Ember', colors: ['#fb7185', '#f97316', '#fde047'] },
  { id: 'sakura', name: 'Sakura', colors: ['#f472b6', '#fbcfe8', '#c084fc'] },
  { id: 'cyber', name: 'Cyber Ice', colors: ['#38bdf8', '#818cf8', '#f0abfc'] },
  { id: 'biolum', name: 'Deep Sea', colors: ['#2dd4bf', '#0ea5e9', '#bef264'] },
];

// Deterministic-friendly fast PRNG helper for clean symmetric distributions
function randRange(min, max) {
  return min + Math.random() * (max - min);
}

function setColorRGB(colors, idx, color) {
  colors[idx * 3] = color.r;
  colors[idx * 3 + 1] = color.g;
  colors[idx * 3 + 2] = color.b;
}

function setVec3(arr, idx, x, y, z) {
  arr[idx * 3] = x;
  arr[idx * 3 + 1] = y;
  arr[idx * 3 + 2] = z;
}

/**
 * Generates particle attributes for a given template id.
 * Returns positions, colors, sizes, velocities, roles (0=primary, 1=secondary/ring/core).
 */
export function generateTemplateData(templateId, count = PARTICLE_COUNT) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const velocities = new Float32Array(count * 3);
  const roles = new Float32Array(count);

  const c1 = new THREE.Color();
  const c2 = new THREE.Color();
  const c3 = new THREE.Color();
  const tmp = new THREE.Color();

  if (templateId === 'heart') {
    c1.set('#ff1e56'); // deep crimson rose
    c2.set('#ff6fb5'); // neon pink
    c3.set('#ffd166'); // warm gold inner highlight

    for (let i = 0; i < count; i++) {
      const t = Math.random() * Math.PI * 2;
      // Volumetric shell bias: mostly near outer heart surface, some inner glow
      const shell = Math.pow(Math.random(), 0.28);
      const x2d = 16 * Math.pow(Math.sin(t), 3);
      const y2d =
        13 * Math.cos(t) -
        5 * Math.cos(2 * t) -
        2 * Math.cos(3 * t) -
        Math.cos(4 * t);

      // 3D depth profile: thicker near center, tapering cleanly at edges
      const edgeFactor = Math.sqrt(Math.max(0.05, 1.0 - Math.pow(Math.abs(x2d) / 16.5, 1.5)));
      const zThickness = 6.2 * edgeFactor;
      const zSign = Math.random() < 0.5 ? -1 : 1;
      const zProfile = zSign * Math.pow(Math.random(), 0.6) * zThickness;

      const scale = 0.24 * shell;
      const x = x2d * scale + randRange(-0.08, 0.08);
      const y = (y2d + 2.0) * scale + randRange(-0.08, 0.08);
      const z = zProfile * 0.24 * shell;

      setVec3(positions, i, x, y, z);

      // Outward radial velocity for pulse/burst
      const len = Math.hypot(x, y, z) || 1;
      setVec3(velocities, i, x / len, y / len, z / len);

      const mixVal = (y2d + 17) / 30;
      tmp.copy(c1).lerp(c2, THREE.MathUtils.clamp(mixVal, 0, 1));
      if (shell < 0.45) {
        tmp.lerp(c3, 0.55 * (1 - shell / 0.45));
        roles[i] = 1.0;
      } else {
        roles[i] = 0.0;
      }
      setColorRGB(colors, i, tmp);
      sizes[i] = randRange(0.7, 1.75) * (shell > 0.85 ? 1.15 : 0.9);
    }
  } else if (templateId === 'flower') {
    c1.set('#ff5fa2'); // sakura magenta
    c2.set('#a855f7'); // luminous violet
    c3.set('#fde047'); // golden stamen core

    const stamenCount = Math.floor(count * 0.18);
    const innerCount = Math.floor(count * 0.34);
    const outerStart = stamenCount + innerCount;

    for (let i = 0; i < count; i++) {
      if (i < stamenCount) {
        // Golden Fibonacci spiral core
        const n = i;
        const goldenAngle = Math.PI * (3 - Math.sqrt(5));
        const r = 1.25 * Math.sqrt(n / stamenCount);
        const theta = n * goldenAngle;
        const domeY = 0.55 * Math.cos((r / 1.25) * (Math.PI * 0.5)) - 0.35;

        const x = r * Math.cos(theta) + randRange(-0.03, 0.03);
        const z = r * Math.sin(theta) + randRange(-0.03, 0.03);
        const y = domeY + randRange(-0.04, 0.04);

        setVec3(positions, i, x, y, z);
        setVec3(velocities, i, x, 1.0, z);
        tmp.copy(c3).lerp(new THREE.Color('#fb923c'), r / 1.25 * 0.4);
        setColorRGB(colors, i, tmp);
        sizes[i] = randRange(0.85, 1.6);
        roles[i] = 1.0;
      } else {
        // Layered 3D lotus petals
        const isInner = i < outerStart;
        const numPetals = isInner ? 6 : 10;
        const petalIdx = Math.floor(Math.random() * numPetals);
        const baseAngle =
          (petalIdx / numPetals) * Math.PI * 2 + (isInner ? 0.25 : 0.0);

        // u along petal length [0..1], v across petal width [-1..1]
        const u = Math.pow(Math.random(), 0.72);
        const v = randRange(-1, 1);

        // Teardrop / lotus petal width envelope
        const widthProfile = Math.sin(u * Math.PI) * (isInner ? 0.72 : 1.05);
        const localWidth = v * widthProfile * (1.0 - 0.15 * u);
        const radius = (isInner ? 0.7 : 1.0) + u * (isInner ? 2.5 : 3.7);

        // Cupping & graceful upward curve
        const cupCurve = Math.pow(Math.abs(v), 1.6) * 0.35 * Math.sin(u * Math.PI);
        const elevation =
          (isInner ? 1.55 : 0.85) * Math.pow(u, 1.35) -
          0.45 * Math.pow(u, 3.0) +
          cupCurve -
          0.35;

        const cosA = Math.cos(baseAngle);
        const sinA = Math.sin(baseAngle);
        const x = radius * cosA - localWidth * sinA + randRange(-0.04, 0.04);
        const z = radius * sinA + localWidth * cosA + randRange(-0.04, 0.04);
        const y = elevation + randRange(-0.04, 0.04);

        setVec3(positions, i, x, y, z);
        setVec3(velocities, i, cosA, 0.6, sinA);

        // Tip highlight + edge glow
        const edgeGlow = Math.abs(v);
        tmp.copy(isInner ? c1 : c2).lerp(c1, u * 0.6);
        if (edgeGlow > 0.72 || u > 0.85) {
          tmp.lerp(new THREE.Color('#fdf2f8'), 0.45);
        }
        setColorRGB(colors, i, tmp);
        sizes[i] = randRange(0.65, 1.55) * (edgeGlow > 0.8 ? 1.2 : 1.0);
        roles[i] = 0.0;
      }
    }
  } else if (templateId === 'saturn') {
    c1.set('#f6d365'); // warm golden ochre
    c2.set('#d97706'); // amber band
    c3.set('#67e8f9'); // icy cyan ring
    const ringViolet = new THREE.Color('#c084fc');

    const planetCount = Math.floor(count * 0.42);
    const moonCount = Math.floor(count * 0.03);
    const ringEnd = count - moonCount;

    // 26.7 degree axial tilt
    const tilt = THREE.MathUtils.degToRad(26.7);
    const tiltQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, 0, 0.22));
    const vec = new THREE.Vector3();

    for (let i = 0; i < count; i++) {
      if (i < planetCount) {
        // Fibonacci-jittered sphere for smooth gas giant globe
        const u = Math.random() * 2 - 1;
        const theta = Math.random() * Math.PI * 2;
        const r = 1.95 * (0.94 + 0.06 * Math.pow(Math.random(), 0.2));
        const sq = Math.sqrt(Math.max(0, 1 - u * u));

        vec.set(r * sq * Math.cos(theta), r * u, r * sq * Math.sin(theta));
        vec.applyQuaternion(tiltQuat);
        setVec3(positions, i, vec.x, vec.y, vec.z);
        setVec3(velocities, i, vec.x, vec.y, vec.z);

        // Latitudinal cloud bands
        const band = 0.5 + 0.5 * Math.sin(u * 14.0 + Math.sin(theta * 2.0) * 0.25);
        tmp.copy(c1).lerp(c2, band * 0.78);
        if (Math.abs(u) > 0.75) {
          tmp.lerp(new THREE.Color('#fef3c7'), 0.4);
        }
        setColorRGB(colors, i, tmp);
        sizes[i] = randRange(0.8, 1.5);
        roles[i] = 0.0;
      } else if (i < ringEnd) {
        // Multi-band planetary rings with Cassini division gap
        const bandChoice = Math.random();
        let ringRadius;
        if (bandChoice < 0.18) {
          ringRadius = randRange(2.45, 2.95); // C-ring (faint inner)
        } else if (bandChoice < 0.65) {
          ringRadius = randRange(3.05, 4.15); // B-ring (dense bright)
        } else {
          // Cassini gap between 4.15 and 4.42!
          ringRadius = randRange(4.42, 5.45); // A-ring (outer)
        }

        const theta = Math.random() * Math.PI * 2;
        const thickness = randRange(-0.055, 0.055);
        vec.set(
          ringRadius * Math.cos(theta),
          thickness,
          ringRadius * Math.sin(theta)
        );
        vec.applyQuaternion(tiltQuat);
        setVec3(positions, i, vec.x, vec.y, vec.z);
        setVec3(velocities, i, -vec.z, 0, vec.x);

        const normR = (ringRadius - 2.45) / 3.0;
        tmp.copy(c1).lerp(c3, normR * 0.8);
        if (bandChoice > 0.65) tmp.lerp(ringViolet, 0.35);
        setColorRGB(colors, i, tmp);
        sizes[i] = randRange(0.55, 1.35);
        roles[i] = 1.0; // marked as orbital ring particle
      } else {
        // Tiny icy moonlets & sparkles outside ring
        const moonIndex = i % 3;
        const centers = [
          [5.9, 0.4, 1.2],
          [-5.6, -0.7, -2.1],
          [2.4, 1.6, -5.2],
        ];
        const mc = centers[moonIndex];
        const r = randRange(0.05, 0.24);
        const a = Math.random() * Math.PI * 2;
        const b = Math.random() * Math.PI;
        vec.set(
          mc[0] + r * Math.sin(b) * Math.cos(a),
          mc[1] + r * Math.cos(b),
          mc[2] + r * Math.sin(b) * Math.sin(a)
        );
        vec.applyQuaternion(tiltQuat);
        setVec3(positions, i, vec.x, vec.y, vec.z);
        setVec3(velocities, i, 0, 1, 0);
        tmp.set('#e0f2fe');
        setColorRGB(colors, i, tmp);
        sizes[i] = randRange(1.0, 2.0);
        roles[i] = 1.0;
      }
    }
  } else if (templateId === 'fireworks') {
    // 5 multi-layered 3D firework burst shells with ray trails
    const shells = [
      { center: [0, 0.7, 0], radius: 3.1, cA: '#38bdf8', cB: '#f472b6', rays: 42 },
      { center: [-2.8, 1.6, -1.2], radius: 2.1, cA: '#fde047', cB: '#fb7185', rays: 28 },
      { center: [2.7, 1.4, 0.9], radius: 2.2, cA: '#34d399', cB: '#22d3ee', rays: 28 },
      { center: [-1.4, -1.5, 1.7], radius: 1.7, cA: '#c084fc', cB: '#facc15', rays: 24 },
      { center: [1.8, -1.3, -1.8], radius: 1.8, cA: '#fb923c', cB: '#f43f5e', rays: 24 },
    ];

    // Precompute ray directions per shell using golden spiral on sphere
    const shellDirs = shells.map((s) => {
      const dirs = [];
      const golden = Math.PI * (3 - Math.sqrt(5));
      for (let k = 0; k < s.rays; k++) {
        const y = 1 - (k / (s.rays - 1)) * 2;
        const r = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = golden * k;
        dirs.push([
          Math.cos(theta) * r + randRange(-0.08, 0.08),
          y + randRange(-0.08, 0.08),
          Math.sin(theta) * r + randRange(-0.08, 0.08),
        ]);
      }
      return dirs;
    });

    for (let i = 0; i < count; i++) {
      const sIdx = i % shells.length;
      const shell = shells[sIdx];
      const dirs = shellDirs[sIdx];
      const dir = dirs[Math.floor(Math.random() * dirs.length)];

      // Distribute along each burst ray (bright tip + glowing tail)
      const along = Math.pow(Math.random(), 0.45);
      const jitter = 0.09 * (1.0 - along * 0.4);
      const dist = along * shell.radius;

      const dx = dir[0] + randRange(-jitter, jitter);
      const dy = dir[1] + randRange(-jitter, jitter);
      const dz = dir[2] + randRange(-jitter, jitter);

      // Slight willow gravity droop near outer tips
      const droop = -0.35 * along * along * shell.radius * 0.35;

      const x = shell.center[0] + dx * dist;
      const y = shell.center[1] + dy * dist + droop;
      const z = shell.center[2] + dz * dist;

      setVec3(positions, i, x, y, z);
      // Store ray vector in velocities for dynamic firework shader burst!
      setVec3(velocities, i, dx * shell.radius * 0.55, dy * shell.radius * 0.55, dz * shell.radius * 0.55);

      c1.set(shell.cA);
      c2.set(shell.cB);
      tmp.copy(c1).lerp(c2, along);
      if (along > 0.88) {
        tmp.lerp(new THREE.Color('#ffffff'), 0.65);
      }
      setColorRGB(colors, i, tmp);
      sizes[i] = along > 0.85 ? randRange(1.2, 2.2) : randRange(0.5, 1.15);
      roles[i] = along;
    }
  } else if (templateId === 'galaxy') {
    c1.set('#fff3c4'); // hot galactic core
    c2.set('#60a5fa'); // sapphire spiral arm
    c3.set('#c084fc'); // nebula violet

    const arms = 4;
    const coreCount = Math.floor(count * 0.22);

    for (let i = 0; i < count; i++) {
      if (i < coreCount) {
        // Dense glowing bulge
        const r = 1.35 * Math.pow(Math.random(), 1.4);
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const x = r * Math.sin(phi) * Math.cos(theta);
        const y = r * Math.cos(phi) * 0.52;
        const z = r * Math.sin(phi) * Math.sin(theta);

        setVec3(positions, i, x, y, z);
        setVec3(velocities, i, -z, 0, x);
        tmp.copy(c1).lerp(new THREE.Color('#fbbf24'), r / 1.35 * 0.65);
        setColorRGB(colors, i, tmp);
        sizes[i] = randRange(0.9, 1.9);
        roles[i] = 1.0;
      } else {
        const arm = i % arms;
        const radius = 0.6 + Math.pow(Math.random(), 0.85) * 4.8;
        const spinAngle = radius * 1.15;
        const armAngle = (arm / arms) * Math.PI * 2;

        const scatter = (0.28 + radius * 0.11) * (Math.random() - 0.5) * 2.0;
        const angle = armAngle + spinAngle + randRange(-0.26, 0.26);

        const x = Math.cos(angle) * radius + scatter * 0.5;
        const z = Math.sin(angle) * radius + scatter * 0.5;
        const y = randRange(-1, 1) * (0.45 / (1.0 + radius * 0.45));

        setVec3(positions, i, x, y, z);
        setVec3(velocities, i, -z, 0, x);

        const t = THREE.MathUtils.clamp(radius / 5.4, 0, 1);
        tmp.copy(c1).lerp(c2, Math.min(1, t * 1.25));
        if (t > 0.45) tmp.lerp(c3, (t - 0.45) * 1.1);
        setColorRGB(colors, i, tmp);
        sizes[i] = randRange(0.6, 1.6) * (Math.random() > 0.92 ? 1.5 : 1.0);
        roles[i] = 0.0;
      }
    }
  } else if (templateId === 'dna') {
    c1.set('#22d3ee'); // strand A cyan
    c2.set('#f472b6'); // strand B magenta
    c3.set('#a3e635'); // base-pair lime/gold

    const strandCount = Math.floor(count * 0.62);
    const rungCount = Math.floor(count * 0.28);

    const turns = 2.6;
    const height = 7.6;
    const radius = 1.65;

    for (let i = 0; i < count; i++) {
      if (i < strandCount) {
        const strand = i % 2;
        const t = Math.random();
        const y = (t - 0.5) * height;
        const angle = t * Math.PI * 2 * turns + strand * Math.PI;
        const tubeR = randRange(0, 0.19);
        const tubeA = Math.random() * Math.PI * 2;

        const x = Math.cos(angle) * radius + Math.cos(tubeA) * tubeR;
        const z = Math.sin(angle) * radius + Math.sin(tubeA) * tubeR;

        setVec3(positions, i, x, y, z);
        setVec3(velocities, i, x, 0, z);
        tmp.copy(strand === 0 ? c1 : c2);
        setColorRGB(colors, i, tmp);
        sizes[i] = randRange(0.85, 1.65);
        roles[i] = 0.0;
      } else if (i < strandCount + rungCount) {
        // Horizontal base-pair rungs at discrete steps
        const numRungs = 26;
        const rungIdx = i % numRungs;
        const t = (rungIdx + 0.5) / numRungs;
        const y = (t - 0.5) * height + randRange(-0.04, 0.04);
        const angle = t * Math.PI * 2 * turns;
        const span = randRange(-1, 1);

        const x = Math.cos(angle) * radius * span + randRange(-0.04, 0.04);
        const z = Math.sin(angle) * radius * span + randRange(-0.04, 0.04);

        setVec3(positions, i, x, y, z);
        setVec3(velocities, i, 0, 1, 0);

        tmp.copy(span < 0 ? c1 : c2).lerp(c3, 1.0 - Math.abs(span) * 0.65);
        setColorRGB(colors, i, tmp);
        sizes[i] = randRange(0.7, 1.35);
        roles[i] = 1.0;
      } else {
        // Ambient molecular aura particles
        const r = randRange(2.1, 4.2);
        const a = Math.random() * Math.PI * 2;
        const y = randRange(-4.2, 4.2);
        setVec3(positions, i, Math.cos(a) * r, y, Math.sin(a) * r);
        setVec3(velocities, i, -Math.sin(a), 0.3, Math.cos(a));
        tmp.copy(c1).lerp(c2, Math.random()).multiplyScalar(0.85);
        setColorRGB(colors, i, tmp);
        sizes[i] = randRange(0.45, 1.0);
        roles[i] = 1.0;
      }
    }
  }

  return { positions, colors, sizes, velocities, roles };
}
