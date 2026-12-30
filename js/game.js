'use strict';

// Lightweight binary glTF 2.0 (GLB) parser tailored for Sculta watertight exports
function parseScultaGLB(arrayBuffer) {
  const dv = new DataView(arrayBuffer);
  const magic = dv.getUint32(0, true);
  if (magic !== 0x46546C67) throw new Error('Invalid GLB header');
  const jsonLen = dv.getUint32(12, true);
  const jsonBytes = new Uint8Array(arrayBuffer, 20, jsonLen);
  const gltf = JSON.parse(new TextDecoder('utf-8').decode(jsonBytes));

  let binOffset = 20 + jsonLen;
  if (binOffset % 4 !== 0) binOffset += 4 - (binOffset % 4);
  const binChunkStart = binOffset + 8;

  function readAccessor(accIdx) {
    const acc = gltf.accessors[accIdx];
    const bv = gltf.bufferViews[acc.bufferView];
    const byteOffset = binChunkStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const numComp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type] || 1;
    const count = acc.count * numComp;
    switch (acc.componentType) {
      case 5126: return new Float32Array(arrayBuffer, byteOffset, count);
      case 5125: return new Uint32Array(arrayBuffer, byteOffset, count);
      case 5123: return new Uint16Array(arrayBuffer, byteOffset, count);
      case 5121: return new Uint8Array(arrayBuffer, byteOffset, count);
      default: return new Float32Array(arrayBuffer, byteOffset, count);
    }
  }

  const materials = (gltf.materials || []).map((m) => {
    const pbr = m.pbrMetallicRoughness || {};
    const c = pbr.baseColorFactor || [0.85, 0.85, 0.85, 1];
    // Convert linear baseColorFactor to sRGB-friendly Three.js color
    const col = new THREE.Color(c[0], c[1], c[2]).convertLinearToSRGB();
    return new THREE.MeshStandardMaterial({
      name: m.name || 'sculta_mat',
      color: col,
      metalness: pbr.metallicFactor !== undefined ? pbr.metallicFactor : 0.0,
      roughness: pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 0.72
    });
  });

  const group = new THREE.Group();
  for (const node of (gltf.nodes || [])) {
    if (node.mesh === undefined) continue;
    const meshDef = gltf.meshes[node.mesh];
    for (const prim of meshDef.primitives) {
      const geo = new THREE.BufferGeometry();
      if (prim.attributes.POSITION !== undefined) {
        geo.setAttribute('position', new THREE.BufferAttribute(readAccessor(prim.attributes.POSITION), 3));
      }
      if (prim.attributes.NORMAL !== undefined) {
        geo.setAttribute('normal', new THREE.BufferAttribute(readAccessor(prim.attributes.NORMAL), 3));
      }
      if (prim.indices !== undefined) {
        geo.setIndex(new THREE.BufferAttribute(readAccessor(prim.indices), 1));
      }
      if (!geo.attributes.normal) geo.computeVertexNormals();
      const mat = (prim.material !== undefined && materials[prim.material])
        ? materials[prim.material].clone()
        : new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.7 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = node.name || meshDef.name || 'part';
      if (node.translation) mesh.position.fromArray(node.translation);
      if (node.rotation) mesh.quaternion.fromArray(node.rotation);
      if (node.scale) mesh.scale.fromArray(node.scale);
      group.add(mesh);
    }
  }
  return group;
}

// =========================================================================
// 1. SCULTA MODEL CATALOG & THREE-NODE MATERIAL GRAPH
// =========================================================================
const MODEL_CATALOG = [
  {
    id: 'hamster', name: 'Meadow Hamster', type: 'Playable Hero', playable: true,
    parts: 18, height: '50 cm', desc: 'Agile golden-ochre meadow explorer with plush cream cheeks and balanced jump physics.',
    gradient: 'linear-gradient(145deg, #f59e0b 0%, #d97706 100%)', speedMul: 1.0, jumpMul: 1.0
  },
  {
    id: 'bunny', name: 'Clover Bunny', type: 'Playable Hero', playable: true,
    parts: 13, height: '67 cm', desc: 'Ivory meadow rabbit with tall sculpted ears and an extra-springy vertical leap.',
    gradient: 'linear-gradient(145deg, #10b981 0%, #047857 100%)', speedMul: 1.02, jumpMul: 1.12
  },
  {
    id: 'cat', name: 'Pebble Cat', type: 'Playable Hero', playable: true,
    parts: 11, height: '52 cm', desc: 'Nimble slate-pebble climber with emerald eyes and quick wall-jump recovery.',
    gradient: 'linear-gradient(145deg, #64748b 0%, #334155 100%)', speedMul: 1.08, jumpMul: 1.05
  },
  {
    id: 'fox', name: 'Maple Fox', type: 'Playable Hero', playable: true,
    parts: 13, height: '55 cm', desc: 'Russet-maple sprinter with a cream-tipped tail and fast roll-dash momentum.',
    gradient: 'linear-gradient(145deg, #ea580c 0%, #9a3412 100%)', speedMul: 1.12, jumpMul: 1.02
  },
  {
    id: 'acorn', name: 'Golden Acorn', type: 'Quest Collectible', playable: false,
    parts: 3, height: '49 cm', desc: 'Revolved metallic-gold meadow acorn with a bronze cap and tilted woody stem.',
    gradient: 'linear-gradient(145deg, #eab308 0%, #a16207 100%)'
  },
  {
    id: 'burrow', name: 'Hamster Burrow', type: 'Home Portal', playable: false,
    parts: 5, height: '56 cm', desc: 'Beveled timber archway topped with meadow moss and a warm lantern post.',
    gradient: 'linear-gradient(145deg, #92400e 0%, #15803d 100%)'
  },
  {
    id: 'trampoline', name: 'Purple Trampoline', type: 'Shaman Prop', playable: false,
    parts: 4, height: '23 cm', desc: 'Coiled lilac-and-violet bounce pad from Tutorial 02 and Shaman Mode.',
    gradient: 'linear-gradient(145deg, #9333ea 0%, #581c87 100%)'
  }
];

// Authentic Animalia Levels (from nicojano200-stack/Animalia levels/*.json)
const LEVELS = {
  'tutorial-01': {
    id: 'tutorial-01', name: 'Tutorial 01', theme: 'First Jump',
    width: 1800, height: 540, spawn: { x: 850, y: 390 },
    platforms: [
      { id: 'ground', x: 0, y: 390, w: 1800, h: 150, kind: 'grass' },
      { id: 'jump-block', x: 1100, y: 320, w: 120, h: 70, kind: 'wood' }
    ],
    vines: [],
    acorn: { x: 1510, y: 361 },
    hole: { x: 270, y: 390 },
    jumpTargets: [
      { id: 'jt0', x: 1000, y: 390, radius: 85, label: 'Ground Marker' },
      { id: 'jt1', x: 1160, y: 320, radius: 68, label: 'Wood Block Marker' }
    ],
    farmPlots: []
  },
  'tutorial-02': {
    id: 'tutorial-02', name: 'Tutorial 02', theme: 'Meadow Discovery',
    width: 2200, height: 540, spawn: { x: 250, y: 390 },
    platforms: [
      { id: 'grass', x: 0, y: 390, w: 840, h: 150, kind: 'grass' },
      { id: 'ice', x: 840, y: 390, w: 360, h: 150, kind: 'ice' },
      { id: 'spring', x: 1200, y: 390, w: 120, h: 150, kind: 'spring' },
      { id: 'chocolate', x: 1320, y: 390, w: 400, h: 150, kind: 'chocolate' },
      { id: 'wood', x: 1720, y: 390, w: 480, h: 150, kind: 'wood' }
    ],
    vines: [{ x: 320, y: 120, length: 165 }],
    acorn: { x: 2020, y: 361 },
    hole: { x: 140, y: 390 },
    jumpTargets: [],
    farmPlots: []
  },
  'tutorial-03': {
    id: 'tutorial-03', name: 'Tutorial 03', theme: 'Wall Jump',
    width: 960, height: 790, spawn: { x: 480, y: 680 },
    platforms: [
      { id: 'ground', x: 0, y: 680, w: 960, h: 110, kind: 'grass' },
      { id: 'left-wall', x: 280, y: 225, w: 130, h: 455, kind: 'wall' },
      { id: 'right-wall', x: 550, y: 225, w: 130, h: 455, kind: 'wall' }
    ],
    vines: [],
    acorn: { x: 480, y: 200 },
    hole: { x: 480, y: 680 },
    jumpTargets: [],
    farmPlots: []
  },
  'tutorial-04': {
    id: 'tutorial-04', name: 'Tutorial 04', theme: 'Little Farmer',
    width: 1400, height: 540, spawn: { x: 420, y: 390 },
    platforms: [
      { id: 'ground', x: 0, y: 390, w: 1400, h: 150, kind: 'grass' }
    ],
    vines: [],
    acorn: null,
    hole: { x: 240, y: 390 },
    jumpTargets: [],
    farmPlots: [
      { x: 620, y: 390 }, { x: 745, y: 390 }, { x: 870, y: 390 }, { x: 995, y: 390 }, { x: 1120, y: 390 }
    ]
  },
  'home': {
    id: 'home', name: 'Home', theme: 'My Meadow Sandbox',
    width: 1600, height: 540, spawn: { x: 500, y: 390 },
    platforms: [
      { id: 'ground', x: 0, y: 390, w: 1600, h: 150, kind: 'grass' },
      { id: 'loft', x: 880, y: 285, w: 220, h: 36, kind: 'wood' },
      { id: 'bounce', x: 730, y: 390, w: 110, h: 150, kind: 'spring' }
    ],
    vines: [{ x: 1180, y: 110, length: 165 }],
    acorn: { x: 990, y: 256 },
    hole: { x: 240, y: 390 },
    jumpTargets: [],
    farmPlots: []
  }
};

// =========================================================================
// 2. WEB AUDIO SYNTHESIZER (Zero external audio files)
// =========================================================================
let audioCtx = null;
let sfxMuted = false;

function ensureAudio() {
  if (sfxMuted) return null;
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function playTone(freq, dur = 0.14, type = 'sine', endFreq = null, vol = 0.14) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  const now = ctx.currentTime;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
  gain.gain.setValueAtTime(vol, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

const SFX = {
  jump: () => playTone(260, 0.15, 'triangle', 540, 0.16),
  bounce: () => playTone(220, 0.28, 'sine', 780, 0.2),
  acorn: () => { playTone(587, 0.12, 'triangle', 880, 0.16); setTimeout(() => playTone(880, 0.18, 'triangle', 1174, 0.16), 90); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => playTone(f, 0.22, 'triangle', f * 1.02, 0.16), i * 85)),
  shaman: () => playTone(440, 0.2, 'sine', 660, 0.14),
  emote: () => playTone(520, 0.11, 'sine', 720, 0.12),
  plant: () => playTone(340, 0.15, 'triangle', 520, 0.14)
};

// =========================================================================
// 3. THREE.JS + THREE-NODE PROCEDURAL SHADER ENGINE
// =========================================================================
// (renderer, gameScene, studioScene & isMobileViewport initialized in js/textures.js)

const gameCamera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 260);
const studioCamera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 90);
studioCamera.position.set(0, 1.45, 3.8);

const orbitControls = {
  enabled: false,
  yaw: 0.35,
  pitch: 0.28,
  dist: 3.9,
  pointers: new Map(),
  lastPinchDist: 0,
  update() {
    const cp = Math.cos(this.pitch);
    studioCamera.position.set(
      Math.sin(this.yaw) * cp * this.dist,
      0.85 + Math.sin(this.pitch) * this.dist,
      Math.cos(this.yaw) * cp * this.dist
    );
    studioCamera.lookAt(0, 0.78, 0);
  }
};
canvas.addEventListener('pointerdown', (e) => {
  if (!orbitControls.enabled) return;
  orbitControls.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (orbitControls.pointers.size === 2) {
    const pts = Array.from(orbitControls.pointers.values());
    orbitControls.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }
});
window.addEventListener('pointermove', (e) => {
  if (!orbitControls.enabled || !orbitControls.pointers.has(e.pointerId)) return;
  const prev = orbitControls.pointers.get(e.pointerId);
  const dx = e.clientX - prev.x;
  const dy = e.clientY - prev.y;
  orbitControls.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (orbitControls.pointers.size === 1) {
    orbitControls.yaw -= dx * 0.0085;
    orbitControls.pitch = Math.max(-0.25, Math.min(1.15, orbitControls.pitch + dy * 0.0065));
  } else if (orbitControls.pointers.size === 2) {
    const pts = Array.from(orbitControls.pointers.values());
    const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    if (orbitControls.lastPinchDist > 0) {
      orbitControls.dist = Math.max(2.1, Math.min(6.8, orbitControls.dist - (d - orbitControls.lastPinchDist) * 0.014));
    }
    orbitControls.lastPinchDist = d;
  }
});
const endOrbitPointer = (e) => {
  orbitControls.pointers.delete(e.pointerId);
  if (orbitControls.pointers.size < 2) orbitControls.lastPinchDist = 0;
};
window.addEventListener('pointerup', endOrbitPointer);
window.addEventListener('pointercancel', endOrbitPointer);
canvas.addEventListener('wheel', (e) => {
  if (!orbitControls.enabled) return;
  orbitControls.dist = Math.max(2.1, Math.min(6.8, orbitControls.dist + e.deltaY * 0.003));
}, { passive: true });

// (Noise helpers moved to js/textures.js)
function enhanceScultaModel(root, modelId = '') {
  // Normalize scale so height is ~1.35 world units and base sits cleanly at y=0
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const targetH = 1.35;
  const s = targetH / maxDim;

  const wrapper = new THREE.Group();
  root.scale.setScalar(s);
  root.position.set(-center.x * s, -box.min.y * s, -center.z * s);

  const isAnimal = ['hamster', 'bunny', 'cat', 'fox'].includes(modelId);
  const shellQueue = [];

  root.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      if (child.material) {
        const baseCol = (child.material.color && child.material.color.isColor)
          ? child.material.color.clone()
          : new THREE.Color('#e2c799');
        const nm = (child.name || '').toLowerCase();
        const isPupil = nm.startsWith('eye_');
        const isSclera = nm.includes('sclera');
        const isIris = nm.includes('iris');
        const isSparkle = nm.includes('sparkle');
        const isBrow = nm.includes('brow');
        const isNose = nm.includes('nose');
        const isScarf = nm.includes('scarf') || (modelId === 'hamster' && nm === 'neck');
        const isBlush = nm.includes('blush');
        const isWhisker = nm.includes('whisker');
        const isEarIn = nm.includes('ear_in') || nm.includes('belly') || nm.includes('chest') || nm.includes('cheek');

        if (isPupil) {
          child.material = new THREE.MeshBasicMaterial({ color: 0x160f14 });
        } else if (isSclera) {
          child.material = new THREE.MeshBasicMaterial({ color: 0xfdfcf9 });
          shellQueue.push({ parent: child, thickness: 0.0044, ink: '#1d110c' });
        } else if (isIris) {
          child.material = createToon25DMaterial(baseCol, { rim: 0.12, spec: 0.18 });
        } else if (isSparkle) {
          child.material = new THREE.MeshBasicMaterial({ color: 0xffffff });
        } else if (isBrow) {
          child.material = createToon25DMaterial(baseCol, { rim: 0.08, spec: 0.0 });
        } else if (isNose) {
          child.material = createToon25DMaterial(baseCol, { rim: 0.18, spec: 0.55 });
          shellQueue.push({ parent: child, thickness: 0.0055, ink: '#3a1b1e' });
        } else if (isScarf) {
          child.material = createToon25DMaterial(baseCol, { rim: 0.28, spec: 0.08, shadowTint: '#13332a' });
          shellQueue.push({ parent: child, thickness: 0.0095, ink: '#142922' });
        } else if (isBlush) {
          child.material = new THREE.MeshBasicMaterial({ color: baseCol });
        } else if (isWhisker) {
          child.material = new THREE.MeshBasicMaterial({ color: 0x2a1810 });
        } else if (isAnimal) {
          // 2.5D Illustrated Cel-Shaded Character with Crisp Ink Outline!
          if (modelId === 'hamster') baseCol.lerp(new THREE.Color('#fff5e4'), 0.10);
          child.material = createToon25DMaterial(baseCol, {
            rim: isEarIn ? 0.16 : 0.34,
            spec: 0.06
          });
          // Add crisp inverted-hull ink outline to all outer silhouette parts (skip inner ear/belly patches so lines stay clean like 2D!)
          const skipOutline = nm.includes('ear_in') || nm.includes('belly') || nm.includes('muzzle') || nm.includes('cheek');
          if (!skipOutline) {
            const thick = (nm.includes('paw') || nm.includes('foot') || nm.includes('forearm') || nm.includes('shin')) ? 0.0095 : 0.0115;
            shellQueue.push({ parent: child, thickness: thick, ink: '#2a1810' });
          }
        } else if (modelId === 'acorn') {
          const isCap = nm.includes('cap') || nm.includes('stem') || nm.includes('hat');
          child.material = createAnimalFurMaterial(baseCol, {
            sss: isCap ? 0.12 : 0.22,
            furScale: isCap ? 34.0 : 18.0,
            roughness: isCap ? 0.86 : 0.30,
            isWood: true
          });
        } else {
          child.material = createAnimalFurMaterial(baseCol, {
            sss: 0.15,
            furScale: 20.0,
            roughness: 0.72,
            isWood: true
          });
        }
      }
    }
  });

  // Attach 2.5D crisp inverted-hull ink outline meshes as children so outlines animate seamlessly with every joint!
  for (const item of shellQueue) {
    const outline = new THREE.Mesh(
      item.parent.geometry,
      createInkOutlineMaterial(item.thickness || 0.0105, item.ink || '#2a1810')
    );
    outline.name = (item.parent.name || 'part') + '_furshell';
    outline.castShadow = false;
    outline.receiveShadow = false;
    item.parent.add(outline);
  }

  wrapper.add(root);
  return wrapper;
}

async function loadAllScultaModels() {
  const modelIds = ['acorn', 'bunny', 'burrow', 'cat', 'fox', 'hamster', 'trampoline'];
  await Promise.all(modelIds.map(async (id) => {
    try {
      const resp = await fetch('./assets/models/' + id + '.glb');
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const ab = await resp.arrayBuffer();
      const sceneGroup = parseScultaGLB(ab);
      loadedTemplates[id] = enhanceScultaModel(sceneGroup, id);
    } catch (err) {
      const fallback = new THREE.Mesh(
        new THREE.SphereGeometry(0.6, 20, 14),
        new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.6 })
      );
      fallback.position.y = 0.6;
      const g = new THREE.Group();
      g.add(fallback);
      loadedTemplates[id] = g;
    }
  }));
}

function cloneScultaModel(id, scaleMul = 1.0) {
  const src = loadedTemplates[id];
  const clone = src ? src.clone(true) : new THREE.Group();
  clone.traverse((c) => {
    if (c.isMesh && c.material) {
      c.material = c.material.clone();
      c.material.wireframe = shaderState.wireframe;
    }
  });
  clone.scale.setScalar(scaleMul);
  return clone;
}

// =========================================================================
// 5. GAME STATE, PHYSICS & WORLD BUILDER (2D coords -> 3D Meadow World)
// =========================================================================
const SCALE = 0.025; // 40px = 1.0 Three.js meter
const toWX = (px) => px * SCALE;
const toWY = (py, levelH) => (levelH - py) * SCALE;

let appMode = 'play'; // 'play' | 'studio'
let selectedHeroId = 'hamster';
let studioModelId = 'hamster';
let currentLevelId = 'tutorial-01';
let acornCoins = 0;
let shamanMode = false;
let selectedSpell = 'wood'; // 'wood' | 'ice' | 'spring' | 'crate'

const worldGroup = new THREE.Group();
gameScene.add(worldGroup);

const dynamicObjects = {
  playerMesh: null,
  rollPivot: null,
  contactShadow: null,
  acornMesh: null,
  burrowMesh: null,
  vineMesh: null,
  vineAnchor: null,
  markers: [],
  farmPlots: [],
  shamanMeshes: [],
  clouds: [],
  godRays: [],
  foliage: [],
  mistRibbons: [],
  windLeaves: [],
  pollenPoints: null,
  acornLight: null,
  burrowLight: null,
  floatingEmote: null,
  particles: []
};

const player = {
  x: 850, y: 390, prevX: 850, prevY: 390, vx: 0, vy: 0,
  w: 36, h: 48,
  facing: 1,
  grounded: false,
  wasGrounded: false,
  coyoteTimer: 0,
  jumpBufferTimer: 0,
  onSurface: 'grass',
  wallDir: 0,
  rolling: 0,
  rollDuration: 0.48,
  rollCooldown: 0,
  rollAngle: 0,
  prevRollAngle: 0,
  rollDir: 1,
  rollDustTimer: 0,
  stepDustSign: 1,
  squashY: 1.0,
  squashXZ: 1.0,
  runPhase: 0,
  earLag: 0,
  earLagVel: 0,
  bodyPitch: 0,
  bodyRoll: 0,
  headPitch: 0,
  headYaw: 0,
  headTilt: 0,
  blinkTimer: 2.6,
  blinkDur: 0,
  camShake: 0,
  camLookX: 0,
  camAnchorY: 390,
  camVelX: 0,
  camVelY: 0,
  camVelZ: 0,
  hasAcorn: false,
  onVine: null,
  vineAngle: 0,
  vineVel: 0,
  walkLeftSec: 0,
  walkRightSec: 0,
  landedMarkers: new Set(),
  touchedSurfaces: new Set(),
  usedVine: false,
  wallJumped: false,
  plantedCount: 0,
  levelComplete: false,
  emoteTimer: 0,
  parts: {}
};

// Zero-allocation pooled 3D particle system (eliminates GC stutter on mobile & desktop)
const PARTICLE_POOL_SIZE = 72;
const sharedParticleGeo = new THREE.SphereGeometry(0.105, 7, 5);
let particlePool = [];
let particleCursor = 0;

function initParticlePool() {
  particlePool = [];
  particleCursor = 0;
  for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.72, metalness: 0.0 });
    const mesh = new THREE.Mesh(sharedParticleGeo, mat);
    mesh.visible = false;
    worldGroup.add(mesh);
    particlePool.push({ mesh, mat, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.5, active: false });
  }
}

function spawnBurst(wx, wy, colorHex, count = 8, speed = 2.6) {
  if (!particlePool.length) return;
  for (let i = 0; i < count; i++) {
    const p = particlePool[particleCursor];
    particleCursor = (particleCursor + 1) % PARTICLE_POOL_SIZE;
    p.mat.color.setHex(colorHex);
    p.mesh.position.set(wx + (Math.random() - 0.5) * 0.36, wy + Math.random() * 0.22, (Math.random() - 0.5) * 0.36);
    p.mesh.scale.setScalar(1.0);
    p.mesh.visible = true;
    const ang = (Math.PI * 2 * i) / count + Math.random() * 0.45;
    p.vx = Math.cos(ang) * speed * (0.48 + Math.random() * 0.58);
    p.vy = (0.75 + Math.random() * 1.35) * speed * 0.62;
    p.vz = Math.sin(ang) * speed * 0.32;
    p.maxLife = 0.42 + Math.random() * 0.26;
    p.life = p.maxLife;
    p.active = true;
  }
}

const keys = { left: false, right: false, up: false, shift: false };
let activeLevel = LEVELS['tutorial-01'];
let shamanPlatforms = [];
let cachedPlatforms = [];
function rebuildPlatformCache() {
  cachedPlatforms = activeLevel.platforms.concat(shamanPlatforms);
}

// Critically-damped spring smoothing (frame-rate independent, zero overshoot jitter)
function smoothDamp(current, target, stateObj, velKey, smoothTime, dt) {
  const omega = 2.0 / Math.max(0.0001, smoothTime);
  const x = omega * dt;
  const exp = 1.0 / (1.0 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (stateObj[velKey] + omega * change) * dt;
  stateObj[velKey] = (stateObj[velKey] - omega * temp) * exp;
  return target + (change + temp) * exp;
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2400);
}

// Create layered depth meadow: rolling noise hills, 3D trees, volumetric sunbeams, pollen motes & clouds
function buildMeadowBackdrop(level) {
  const worldW = level.width * SCALE;
  dynamicObjects.foliage = [];
  dynamicObjects.mistRibbons = [];
  dynamicObjects.windLeaves = [];

  // Shared rolling background meadow hillside elevation so trees & hills are 100% grounded (zero floating!)
  function sampleHillY(wx, wz) {
    const depthLift = Math.max(0, (-wz - 4.0) * 0.14);
    const wave = Math.sin(wx * 0.11 + 0.6) * 0.65 + Math.cos(wx * 0.23 - 1.1) * 0.30;
    return -0.35 + depthLift + wave;
  }

  // Sunlit World-Space FBM Mountain & Foothill Ridges extending deeply downward (zero white/black voids!)
  const ridgeConfigs = [
    { z: -14.5, y: -4.2, hAmp: 5.2, freq: 0.080, grassCol: '#5d8547', rockCol: '#81857c', hazeAmt: 0.24, seed: 12 },
    { z: -26.0, y: -3.2, hAmp: 9.2, freq: 0.052, grassCol: '#50755b', rockCol: '#7b8792', hazeAmt: 0.46, seed: 29 },
    { z: -42.0, y: -2.0, hAmp: 15.0, freq: 0.036, grassCol: '#607d90', rockCol: '#8b9ba9', hazeAmt: 0.66, seed: 51 }
  ];
  for (const rc of ridgeConfigs) {
    const spanW = worldW + 96;
    const planeH = 34;
    const geo = new THREE.PlaneGeometry(spanW, planeH, 72, 16);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      // Only displace the upper ridge crest; lower half extends cleanly down to y = -21 so no void ever appears
      const crestT = Math.max(0, Math.min(1, (vy + 4.0) / (planeH * 0.5 + 4.0)));
      const n = fbm2D(vx * rc.freq * 0.18 + 5, rc.seed * 0.1, 4, 4, rc.seed);
      const crag = fbm2D(vx * rc.freq * 0.55 + 2, vy * 0.07 + 3, 6, 3, rc.seed + 7);
      const ridgeH = (n * 0.72 + crag * 0.28) * rc.hAmp * Math.pow(crestT, 1.35);
      pos.setY(i, vy * 0.58 + ridgeH);
      pos.setZ(i, (crag - 0.5) * 2.4 * crestT);
    }
    geo.computeVertexNormals();
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uGrassCol: { value: new THREE.Color(rc.grassCol) },
        uRockCol: { value: new THREE.Color(rc.rockCol) },
        uHazeCol: { value: new THREE.Color('#cde2f2') },
        uSunDir: skyUniforms.uSunDir,
        uSunCol: skyUniforms.uSunColor,
        uHazeAmt: { value: rc.hazeAmt }
      },
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNorm = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uGrassCol;
        uniform vec3 uRockCol;
        uniform vec3 uHazeCol;
        uniform vec3 uSunDir;
        uniform vec3 uSunCol;
        uniform float uHazeAmt;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n2(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), u.x),
                     mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.5;
          for (int i = 0; i < 4; i++) { v += a * n2(p); p *= 2.05; a *= 0.5; }
          return v;
        }
        void main() {
          vec2 wp = vWorldPos.xy * 0.22;
          float macro = fbm(wp);
          float detail = fbm(wp * 4.2);
          float slope = 1.0 - clamp(abs(vWorldNorm.y), 0.0, 1.0);
          float rockMix = smoothstep(0.46, 0.80, slope * 0.62 + macro * 0.50);
          float ridgeLines = fbm(wp * 2.1 + vec2(0.0, macro * 1.6));
          vec3 albedo = mix(uGrassCol * (0.78 + detail * 0.44), uRockCol * (0.80 + ridgeLines * 0.40), rockMix);
          float highPeak = smoothstep(8.0, 14.0, vWorldPos.y) * smoothstep(0.35, 0.75, macro);
          albedo = mix(albedo, vec3(0.92, 0.95, 0.98), highPeak * 0.52);
          float crest = smoothstep(1.5, 8.5, vWorldPos.y);
          albedo = mix(albedo, albedo * vec3(1.12, 1.14, 0.96), crest * 0.32);

          vec3 N = normalize(vWorldNorm + vec3((ridgeLines - 0.5) * 0.38, (detail - 0.5) * 0.24, 0.0));
          float ndl = max(dot(N, normalize(uSunDir)), 0.0);
          vec3 lit = albedo * (vec3(0.50, 0.58, 0.68) + uSunCol * ndl * 0.98);
          float lowMist = smoothstep(3.5, -6.0, vWorldPos.y) * 0.22;
          vec3 finalCol = mix(lit, uHazeCol, clamp(uHazeAmt + lowMist, 0.0, 0.82));
          gl_FragColor = vec4(finalCol, 1.0);
        }
      `
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(worldW * 0.5, rc.y, rc.z);
    worldGroup.add(mesh);
  }

  // Sunlit Rolling Near-Background Meadow Hillside (supports every background tree & fills below-platform view!)
  {
    const hillW = worldW + 72;
    const hillDepth = 11.5;
    const hillGeo = new THREE.PlaneGeometry(hillW, 24, 72, 14);
    const hPos = hillGeo.attributes.position;
    for (let i = 0; i < hPos.count; i++) {
      const lx = hPos.getX(i);
      const ly = hPos.getY(i);
      const wx = lx + worldW * 0.5;
      // Top edge (ly = +12) rides the exact sampleHillY curve; bottom edge extends deeply to y = -20
      const tTop = (ly + 12) / 24; // 0 at bottom, 1 at top
      const wz = -4.2 - tTop * hillDepth * 0.62;
      const topY = sampleHillY(wx, wz);
      const finalY = -19.5 + (topY + 19.5) * tTop;
      hPos.setY(i, finalY);
      hPos.setZ(i, wz);
    }
    hillGeo.computeVertexNormals();
    const hillMat = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: skyUniforms.uSunDir,
        uSunCol: skyUniforms.uSunColor,
        uHazeCol: { value: new THREE.Color('#c8e0ef') }
      },
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNorm = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform vec3 uSunCol;
        uniform vec3 uHazeCol;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n2(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), u.x),
                     mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.5;
          for (int i = 0; i < 4; i++) { v += a * n2(p); p *= 2.03; a *= 0.5; }
          return v;
        }
        void main() {
          vec2 wp = vWorldPos.xy * 0.35;
          float n = fbm(wp);
          float fine = fbm(wp * 4.5);
          vec3 sunlitGrass = vec3(0.45, 0.66, 0.31);
          vec3 meadowShade = vec3(0.28, 0.45, 0.24);
          vec3 deepValley = vec3(0.22, 0.34, 0.22);
          float depthT = smoothstep(1.2, -9.0, vWorldPos.y);
          vec3 col = mix(meadowShade, sunlitGrass, clamp(n * 0.72 + fine * 0.32, 0.0, 1.0));
          col = mix(col, deepValley, depthT * 0.68);
          float ndl = max(dot(normalize(vWorldNorm), normalize(uSunDir)), 0.0);
          col *= (vec3(0.54, 0.62, 0.58) + uSunCol * ndl * 0.72);
          // Gentle aerial distance haze on the distant crest
          float crestHaze = smoothstep(-5.5, -11.5, vWorldPos.z) * 0.20;
          col = mix(col, uHazeCol, crestHaze);
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    const hillMesh = new THREE.Mesh(hillGeo, hillMat);
    hillMesh.position.set(worldW * 0.5, 0, 0);
    worldGroup.add(hillMesh);
  }

  // Soft low-lying valley mist ribbons drifting between mountain layers
  for (let i = 0; i < 5; i++) {
    const mistMat = new THREE.MeshBasicMaterial({
      map: PROC_TEX.mistRibbon,
      transparent: true,
      opacity: 0.22,
      depthWrite: false
    });
    const mist = new THREE.Mesh(new THREE.PlaneGeometry(22, 4.4), mistMat);
    mist.position.set(i * (worldW / 4.5) - 4, 2.4 + (i % 2) * 1.1, -12.0 - (i % 3) * 5.0);
    worldGroup.add(mist);
    dynamicObjects.mistRibbons.push({ mesh: mist, baseY: mist.position.y, speed: 0.14 + (i % 3) * 0.05, phase: i * 1.3 });
  }

  // Grounded Multi-Tier Branching Oak & Conifer Trees (real tapered boughs, forks, twigs & dense botanical foliage)
  const barkMat = new THREE.MeshStandardMaterial({
    color: '#6b4e38', map: PROC_TEX.wood.map, normalMap: PROC_TEX.wood.normalMap,
    normalScale: new THREE.Vector2(0.75 * shaderState.noise, 0.75 * shaderState.noise),
    roughnessMap: PROC_TEX.wood.roughnessMap, roughness: 0.92
  });
  barkMat.userData.baseNormal = 0.75;

  const oakLeafSun = new THREE.MeshStandardMaterial({
    map: PROC_TEX.leafOak, color: '#edf5dd', alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.74, metalness: 0.0
  });
  const oakLeafMid = new THREE.MeshStandardMaterial({
    map: PROC_TEX.leafOak, color: '#bed4a6', alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.80, metalness: 0.0
  });
  const oakLeafShade = new THREE.MeshStandardMaterial({
    map: PROC_TEX.leafOak, color: '#7e9b6c', alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.86, metalness: 0.0
  });
  const pineLeafSun = new THREE.MeshStandardMaterial({
    map: PROC_TEX.leafPine, color: '#cfe0c0', alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.78, metalness: 0.0
  });
  const pineLeafShade = new THREE.MeshStandardMaterial({
    map: PROC_TEX.leafPine, color: '#8ca87d', alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.85, metalness: 0.0
  });
  const cardGeo = new THREE.PlaneGeometry(1.50, 1.50);
  const upVec = new THREE.Vector3(0, 1, 0);

  function addBranch(parent, p0, p1, rBot, rTop, segs = 7) {
    const dir = new THREE.Vector3().subVectors(p1, p0);
    const len = dir.length();
    if (len < 0.02) return;
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, segs), barkMat);
    mesh.position.copy(p0).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(upVec, dir.clone().normalize());
    parent.add(mesh);
    // Subtle bark knot at fork joints so limbs connect seamlessly
    const knot = new THREE.Mesh(new THREE.SphereGeometry(rBot * 0.96, 6, 5), barkMat);
    knot.position.copy(p0);
    parent.add(knot);
  }

  for (let i = 0; i < 11; i++) {
    const tree = new THREE.Group();
    const hScale = 0.95 + (i % 3) * 0.28;
    const isPine = i % 3 === 1;
    const lean = (i % 2 === 0 ? 1 : -1) * (0.06 + hash2(i, 2, 83) * 0.08);

    if (isPine) {
      // Natural slender conifer trunk (no cartoon bell-cone base!) + 7 tiers of woody whorl branches
      const t0 = new THREE.Vector3(0, -0.35 * hScale, 0);
      const t1 = new THREE.Vector3(lean * 0.4 * hScale, 2.2 * hScale, 0);
      const t2 = new THREE.Vector3(lean * 0.7 * hScale, 5.1 * hScale, 0);
      addBranch(tree, t0, t1, 0.21 * hScale, 0.13 * hScale, 8);
      addBranch(tree, t1, t2, 0.13 * hScale, 0.028 * hScale, 7);

      // Subtle grounded root buttresses tucked into the hillside
      for (let r = 0; r < 3; r++) {
        const ra = r * 2.1 + i;
        addBranch(
          tree,
          new THREE.Vector3(0, 0.25 * hScale, 0),
          new THREE.Vector3(Math.cos(ra) * 0.34 * hScale, -0.32 * hScale, Math.sin(ra) * 0.28 * hScale),
          0.085 * hScale, 0.04 * hScale, 5
        );
      }

      for (let tier = 0; tier < 7; tier++) {
        const frac = tier / 6;
        const yBase = (1.35 + frac * 3.45) * hScale;
        const trunkX = lean * (0.25 + frac * 0.45) * hScale;
        const bLen = (1.42 - frac * 1.04) * hScale;
        const bCount = tier < 4 ? 5 : (tier < 6 ? 4 : 3);
        for (let b = 0; b < bCount; b++) {
          const ang = (b / bCount) * Math.PI * 2 + tier * 0.78 + i * 0.3;
          const pStart = new THREE.Vector3(trunkX, yBase, 0);
          const pMid = new THREE.Vector3(
            trunkX + Math.cos(ang) * bLen * 0.58,
            yBase - 0.16 * hScale * (1 - frac * 0.6),
            Math.sin(ang) * bLen * 0.58
          );
          const pTip = new THREE.Vector3(
            trunkX + Math.cos(ang) * bLen,
            yBase - 0.04 * hScale * (1 - frac) + 0.08 * hScale,
            Math.sin(ang) * bLen
          );
          // Real tapered woody pine branch (droops gently then upturns at tip)
          addBranch(tree, pStart, pMid, (0.052 - frac * 0.024) * hScale, (0.032 - frac * 0.015) * hScale, 5);
          addBranch(tree, pMid, pTip, (0.032 - frac * 0.015) * hScale, 0.012 * hScale, 5);

          // Layered pine-needle boughs clothed along mid & tip of each woody branch
          const mat = tier >= 3 ? pineLeafSun : pineLeafShade;
          for (const [pt, scMul] of [[pMid, 0.84], [pTip, 0.68]]) {
            const card = new THREE.Mesh(cardGeo, mat);
            const sc = (0.98 - frac * 0.44) * scMul * hScale;
            card.scale.set(sc * 1.15, sc * 0.78, sc);
            card.position.copy(pt).add(new THREE.Vector3(0, 0.08 * hScale, 0));
            card.rotation.set(0.32 - frac * 0.12, -ang + Math.PI * 0.5, (hash2(tier, b, 31) - 0.5) * 0.3);
            tree.add(card);
          }
        }
      }
      // Pointed spire crown tip
      const topCard = new THREE.Mesh(cardGeo, pineLeafSun);
      topCard.scale.set(0.46 * hScale, 0.72 * hScale, 0.46 * hScale);
      topCard.position.set(t2.x, t2.y + 0.15 * hScale, 0);
      tree.add(topCard);
    } else {
      // Multi-tier organically branching Oak: curved trunk -> primary boughs -> secondary limbs -> twigs -> leaf crown
      const pRoot = new THREE.Vector3(0, -0.38 * hScale, 0);
      const pMid = new THREE.Vector3(lean * 0.65 * hScale, 1.25 * hScale, 0.04 * hScale);
      const pFork = new THREE.Vector3(lean * 0.30 * hScale, 2.38 * hScale, -0.02 * hScale);
      addBranch(tree, pRoot, pMid, 0.28 * hScale, 0.20 * hScale, 9);
      addBranch(tree, pMid, pFork, 0.20 * hScale, 0.15 * hScale, 8);

      // Grounded root flare spurs gripping the hillside
      for (let r = 0; r < 4; r++) {
        const ra = r * 1.57 + 0.4 + i * 0.5;
        addBranch(
          tree,
          new THREE.Vector3(Math.cos(ra) * 0.08 * hScale, 0.30 * hScale, Math.sin(ra) * 0.08 * hScale),
          new THREE.Vector3(Math.cos(ra) * 0.46 * hScale, -0.35 * hScale, Math.sin(ra) * 0.36 * hScale),
          0.11 * hScale, 0.045 * hScale, 6
        );
      }

      const tipPoints = [];
      const boughSpecs = [
        { ax: -1.18, ay: 1.05, az: 0.22, r0: 0.115, r1: 0.062 },
        { ax: 1.22, ay: 1.12, az: -0.18, r0: 0.112, r1: 0.060 },
        { ax: -0.35, ay: 1.38, az: -0.78, r0: 0.095, r1: 0.052 },
        { ax: 0.32, ay: 1.34, az: 0.72, r0: 0.095, r1: 0.052 },
        { ax: 0.06, ay: 1.55, az: 0.05, r0: 0.092, r1: 0.048 }
      ];

      for (let b = 0; b < boughSpecs.length; b++) {
        const bs = boughSpecs[b];
        const bStart = pFork.clone().add(new THREE.Vector3(0, -0.22 * hScale + (b % 2) * 0.14 * hScale, 0));
        const bEnd = bStart.clone().add(new THREE.Vector3(bs.ax * hScale, bs.ay * hScale, bs.az * hScale));
        addBranch(tree, bStart, bEnd, bs.r0 * hScale, bs.r1 * hScale, 7);
        tipPoints.push(bEnd);

        // 2 secondary limbs forking off each primary bough
        for (let s = 0; s < 2; s++) {
          const side = s === 0 ? -1 : 1;
          const sStart = bStart.clone().lerp(bEnd, 0.58 + s * 0.22);
          const sEnd = bEnd.clone().add(new THREE.Vector3(
            (bs.ax * 0.42 + side * 0.52) * hScale,
            (0.55 + hash2(b, s + i, 41) * 0.35) * hScale,
            (bs.az * 0.45 - side * 0.36) * hScale
          ));
          addBranch(tree, sStart, sEnd, bs.r1 * 0.85 * hScale, 0.022 * hScale, 5);
          tipPoints.push(sEnd);
        }
      }

      // Shaded interior leaf core for lush canopy depth
      const coreCount = isMobileViewport() ? 7 : 10;
      for (let k = 0; k < coreCount; k++) {
        const a = k * 2.39996 + i;
        const cr = (0.35 + hash2(k, i, 53) * 0.55) * hScale;
        const coreCard = new THREE.Mesh(cardGeo, oakLeafShade);
        coreCard.scale.setScalar((0.92 + hash2(k, i, 59) * 0.34) * hScale);
        coreCard.position.set(
          pFork.x + Math.cos(a) * cr,
          pFork.y + (1.05 + (hash2(k, i, 57) - 0.5) * 0.55) * hScale,
          Math.sin(a) * cr * 0.72
        );
        coreCard.rotation.set((hash2(k, i, 51) - 0.5) * 0.55, a, (hash2(k, i, 55) - 0.5) * 0.45);
        tree.add(coreCard);
      }

      // Botanical oak foliage sprigs anchored directly around branch & twig tips
      const sprigsPerTip = isMobileViewport() ? 2 : 3;
      for (let t = 0; t < tipPoints.length; t++) {
        const tp = tipPoints[t];
        for (let c = 0; c < sprigsPerTip; c++) {
          const ox = (hash2(t * 7 + c, i, 61) - 0.5) * 0.82 * hScale;
          const oy = (hash2(t * 7 + c, i, 63) - 0.35) * 0.62 * hScale;
          const oz = (hash2(t * 7 + c, i, 65) - 0.5) * 0.75 * hScale;
          const cy = tp.y + oy;
          const mat = cy > 3.95 * hScale ? oakLeafSun : (cy > 3.30 * hScale ? oakLeafMid : oakLeafShade);
          const card = new THREE.Mesh(cardGeo, mat);
          const sc = (0.82 + hash2(t * 5 + c, i, 67) * 0.44) * hScale;
          card.scale.setScalar(sc);
          card.position.set(tp.x + ox, cy, tp.z + oz);
          card.rotation.set(
            (hash2(t, c + i, 71) - 0.5) * 0.65,
            (t * 1.4 + c * 2.1) + (hash2(t, c, 73) - 0.5) * 0.7,
            (hash2(t, c + i, 79) - 0.5) * 0.55
          );
          tree.add(card);
        }
      }
    }

    const tx = i * (worldW / 9.4) - 2.5;
    const tz = -5.6 - (i % 3) * 2.2;
    const ty = sampleHillY(tx, tz) - 0.10;
    tree.position.set(tx, ty, tz);
    worldGroup.add(tree);
    dynamicObjects.foliage.push({ mesh: tree, phase: i * 0.9, amp: 0.016 });
  }

  // Gently tumbling wind-blown natural meadow leaves
  const leafGeo = new THREE.CircleGeometry(0.09, 6);
  const leafColors = ['#65a30d', '#ca8a04', '#b45309', '#4d7c0f'];
  const leafCount = isMobileViewport() ? 10 : 20;
  for (let i = 0; i < leafCount; i++) {
    const lMat = new THREE.MeshStandardMaterial({
      color: leafColors[i % leafColors.length], side: THREE.DoubleSide, roughness: 0.62
    });
    const leaf = new THREE.Mesh(leafGeo, lMat);
    leaf.scale.set(1.4, 0.58, 1);
    leaf.position.set(Math.random() * (worldW + 10) - 4, 2 + Math.random() * 11, (Math.random() - 0.5) * 6);
    worldGroup.add(leaf);
    dynamicObjects.windLeaves.push({
      mesh: leaf,
      vx: 0.55 + Math.random() * 0.55,
      vy: -(0.18 + Math.random() * 0.25),
      spin: 1.4 + Math.random() * 2.2,
      phase: Math.random() * 6.28
    });
  }

  // Subtle feathered sunbeam shafts (soft atmospheric glow, no harsh diagonal sky stripes)
  dynamicObjects.godRays = [];
  for (let i = 0; i < 4; i++) {
    const rayGeo = new THREE.ConeGeometry(3.8 + (i % 2) * 0.9, 26, 28, 1, true);
    const rayMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color('#fff6d8') },
        uOpacity: { value: 0.030 }
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNorm;
        void main() {
          vUv = uv;
          vNorm = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vNorm;
        void main() {
          float edge = pow(abs(vNorm.z), 3.4);
          float vert = smoothstep(0.0, 0.48, vUv.y) * smoothstep(1.0, 0.58, vUv.y);
          gl_FragColor = vec4(uColor, edge * vert * uOpacity);
        }
      `
    });
    const ray = new THREE.Mesh(rayGeo, rayMat);
    ray.position.set(i * (worldW / 3.4) + 3, 11.2, -5.5 - (i % 2) * 2.5);
    ray.rotation.z = -0.32;
    worldGroup.add(ray);
    dynamicObjects.godRays.push(ray);
  }

  // Soft glowing circular golden meadow pollen motes (uses radial glow map — zero square pixels!)
  const moteCount = isMobileViewport() ? 48 : 96;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = Math.random() * (worldW + 12) - 4;
    motePos[i * 3 + 1] = Math.random() * 13 + 0.8;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 8 - 1.5;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    map: PROC_TEX.pollenDot,
    color: '#fff6c4',
    size: 0.20,
    transparent: true,
    opacity: 0.58,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const pollen = new THREE.Points(moteGeo, moteMat);
  worldGroup.add(pollen);
  dynamicObjects.pollenPoints = pollen;

  // Seamless edge-feathered 3D parallax cumulus clouds drifting across the upper sky
  dynamicObjects.clouds = [];
  const cloudMat = new THREE.MeshBasicMaterial({
    map: PROC_TEX.cloudPuff,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    fog: false
  });
  const cloudCount = isMobileViewport() ? 5 : 8;
  for (let i = 0; i < cloudCount; i++) {
    const cGroup = new THREE.Group();
    const cw = 11.5 + (i % 3) * 4.2;
    const ch = 5.2 + (i % 2) * 1.8;
    const mainPuff = new THREE.Mesh(new THREE.PlaneGeometry(cw, ch), cloudMat);
    cGroup.add(mainPuff);
    cGroup.position.set(
      i * ((worldW + 30) / cloudCount) - 8,
      12.5 + (i % 3) * 2.6,
      -38 - (i % 3) * 11
    );
    worldGroup.add(cGroup);
    dynamicObjects.clouds.push(cGroup);
  }
}

function getSurfaceMaterial(kind, w = 2, h = 1) {
  const repX = Math.max(1, Math.round(w / 2.2));
  const repY = Math.max(1, Math.round(h / 1.8));
  const cloneSet = (set) => {
    const m = set.map.clone(), n = set.normalMap.clone(), r = set.roughnessMap.clone();
    m.repeat.set(repX, repY); n.repeat.set(repX, repY); r.repeat.set(repX, repY);
    m.needsUpdate = n.needsUpdate = r.needsUpdate = true;
    return { m, n, r };
  };
  let mat;
  switch (kind) {
    case 'ice': {
      const { m, n, r } = cloneSet(PROC_TEX.ice);
      mat = new THREE.MeshStandardMaterial({ color: '#cfefff', map: m, normalMap: n, normalScale: new THREE.Vector2(0.8 * shaderState.noise, 0.8 * shaderState.noise), roughnessMap: r, roughness: 0.5, metalness: 0.18 });
      mat.userData.baseNormal = 0.8;
      return mat;
    }
    case 'spring':
      mat = new THREE.MeshStandardMaterial({ color: '#9333ea', normalMap: PROC_TEX.fur.normalMap, normalScale: new THREE.Vector2(0.45 * shaderState.noise, 0.45 * shaderState.noise), roughness: 0.34, metalness: 0.15 });
      mat.userData.baseNormal = 0.45;
      return mat;
    case 'chocolate': {
      const { m, n, r } = cloneSet(PROC_TEX.chocolate);
      mat = new THREE.MeshStandardMaterial({ color: '#945a38', map: m, normalMap: n, normalScale: new THREE.Vector2(0.9 * shaderState.noise, 0.9 * shaderState.noise), roughnessMap: r, roughness: 0.72, metalness: 0.08 });
      mat.userData.baseNormal = 0.9;
      return mat;
    }
    case 'wood':
    case 'crate': {
      const { m, n, r } = cloneSet(PROC_TEX.wood);
      mat = new THREE.MeshStandardMaterial({ color: '#d4b38e', map: m, normalMap: n, normalScale: new THREE.Vector2(0.55 * shaderState.noise, 0.55 * shaderState.noise), roughnessMap: r, roughness: 0.84, metalness: 0.02 });
      mat.userData.baseNormal = 0.55;
      return mat;
    }
    case 'wall': {
      const { m, n, r } = cloneSet(PROC_TEX.wall);
      mat = new THREE.MeshStandardMaterial({ color: '#bfb0a6', map: m, normalMap: n, normalScale: new THREE.Vector2(0.75 * shaderState.noise, 0.75 * shaderState.noise), roughnessMap: r, roughness: 0.94, metalness: 0.02 });
      mat.userData.baseNormal = 0.75;
      return mat;
    }
    default: {
      const { m, n, r } = cloneSet(PROC_TEX.grass);
      mat = new THREE.MeshStandardMaterial({ color: '#5be382', map: m, normalMap: n, normalScale: new THREE.Vector2(0.85 * shaderState.noise, 0.85 * shaderState.noise), roughnessMap: r, roughness: 0.92, metalness: 0.0 });
      mat.userData.baseNormal = 0.85;
      return mat;
    }
  }
}

function createPlatformMesh(p, levelH) {
  const w = p.w * SCALE;
  const h = p.h * SCALE;
  const depth = 3.2;
  const group = new THREE.Group();

  if (p.kind === 'grass') {
    const repX = Math.max(1, Math.round(w / 2.4));
    const repY = Math.max(1, Math.round(h / 1.8));
    const dMap = PROC_TEX.dirt.map.clone(), dNorm = PROC_TEX.dirt.normalMap.clone(), dRough = PROC_TEX.dirt.roughnessMap.clone();
    dMap.repeat.set(repX, repY); dNorm.repeat.set(repX, repY); dRough.repeat.set(repX, repY);
    dMap.needsUpdate = dNorm.needsUpdate = dRough.needsUpdate = true;
    const dirtMat = new THREE.MeshStandardMaterial({
      color: '#b89272', map: dMap, normalMap: dNorm,
      normalScale: new THREE.Vector2(0.62 * shaderState.noise, 0.62 * shaderState.noise),
      roughnessMap: dRough, roughness: 0.94
    });
    dirtMat.userData.baseNormal = 0.62;

    const gMap = PROC_TEX.grass.map.clone(), gNorm = PROC_TEX.grass.normalMap.clone(), gRough = PROC_TEX.grass.roughnessMap.clone();
    gMap.repeat.set(repX, 1); gNorm.repeat.set(repX, 1); gRough.repeat.set(repX, 1);
    gMap.needsUpdate = gNorm.needsUpdate = gRough.needsUpdate = true;
    const turfMat = new THREE.MeshStandardMaterial({
      color: '#88b06c', map: gMap, normalMap: gNorm,
      normalScale: new THREE.Vector2(0.55 * shaderState.noise, 0.55 * shaderState.noise),
      roughnessMap: gRough, roughness: 0.88
    });
    turfMat.userData.baseNormal = 0.55;

    const turfH = Math.min(0.42, Math.max(0.24, h * 0.22));
    const dirtH = Math.max(0.2, h - turfH);
    const dirt = new THREE.Mesh(new THREE.BoxGeometry(w, dirtH, depth), dirtMat);
    dirt.position.y = -turfH * 0.5;
    dirt.receiveShadow = true;
    const turf = new THREE.Mesh(new THREE.BoxGeometry(w + 0.10, turfH, depth + 0.12), turfMat);
    turf.position.y = h * 0.5 - turfH * 0.5;
    turf.receiveShadow = true;
    turf.castShadow = true;

    // Organic alpha-cutout hanging mossy turf fringe draping over the soil bank (replaces artificial box/pipe edge!)
    const overTex = PROC_TEX.turfOverhang.clone();
    overTex.repeat.set(Math.max(1, Math.round(w / 1.8)), 1);
    overTex.needsUpdate = true;
    const overMat = new THREE.MeshStandardMaterial({
      map: overTex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.86
    });
    const fringeH = Math.min(0.52, dirtH * 0.42 + 0.22);
    const frontFringe = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.10, fringeH), overMat);
    frontFringe.position.set(0, h * 0.5 - turfH - fringeH * 0.42, (depth + 0.12) * 0.5 + 0.015);
    frontFringe.receiveShadow = true;
    group.add(dirt, turf, frontFringe);

    // Dense botanical alpha-cutout grass & wildflower tuft cards + mossy stones along meadow edge
    const tuftCount = Math.min(26, Math.max(3, Math.floor(w / 0.85)));
    const grassCardMat = new THREE.MeshStandardMaterial({
      map: PROC_TEX.grassCard, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 0.80
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: '#86827a', normalMap: PROC_TEX.wall.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.86
    });
    const tuftGeo = new THREE.PlaneGeometry(0.76, 0.54);
    for (let f = 0; f < tuftCount; f++) {
      const fx = -w * 0.46 + (f + 0.5) * (w * 0.92 / tuftCount);
      const fz = (f % 2 === 0 ? -1.18 : 1.18) + (hash2(f, 3, 19) - 0.5) * 0.28;
      const tuft = new THREE.Group();
      tuft.position.set(fx, h * 0.5 + 0.22, fz);
      const c1 = new THREE.Mesh(tuftGeo, grassCardMat);
      c1.rotation.y = (hash2(f, 1, 19) - 0.5) * 0.6;
      const c2 = new THREE.Mesh(tuftGeo, grassCardMat);
      c2.rotation.y = c1.rotation.y + Math.PI * 0.46;
      const sc = 0.82 + hash2(f, 2, 19) * 0.42;
      tuft.scale.set(sc, sc, sc);
      tuft.add(c1, c2);
      group.add(tuft);
      dynamicObjects.foliage.push({ mesh: tuft, phase: fx * 1.3 + f, amp: 0.085 });

      if (f % 6 === 2) {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 1), stoneMat);
        rock.position.set(fx + 0.14, h * 0.5 + 0.05, fz - 0.08);
        rock.scale.set(1.35, 0.58, 1.0);
        rock.receiveShadow = true;
        group.add(rock);
      }
    }
  } else {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), getSurfaceMaterial(p.kind, w, h));
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    group.add(mesh);

    if (p.kind === 'spring') {
      const tramp = cloneScultaModel('trampoline', 1.15);
      tramp.position.set(0, h / 2 - 0.05, 0);
      group.add(tramp);
    }
  }

  group.position.set(toWX(p.x + p.w / 2), toWY(p.y + p.h / 2, levelH), 0);
  return group;
}

function clearWorld() {
  while (worldGroup.children.length > 0) {
    worldGroup.remove(worldGroup.children[0]);
  }
  shamanPlatforms = [];
  dynamicObjects.markers = [];
  dynamicObjects.farmPlots = [];
  dynamicObjects.shamanMeshes = [];
  dynamicObjects.vineMesh = null;
  dynamicObjects.acornMesh = null;
  dynamicObjects.burrowMesh = null;
}

function loadLevel(levelId) {
  currentLevelId = levelId;
  activeLevel = LEVELS[levelId] || LEVELS['tutorial-01'];
  document.getElementById('level-select').value = currentLevelId;
  document.getElementById('victory-modal').classList.remove('show');

  clearWorld();
  buildMeadowBackdrop(activeLevel);
  initParticlePool();
  rebuildPlatformCache();

  // Reset player state
  const spX = activeLevel.spawn.x;
  const spY = activeLevel.spawn.y - 2;
  Object.assign(player, {
    x: spX, y: spY, prevX: spX, prevY: spY,
    vx: 0, vy: 0, facing: 1, grounded: false, wasGrounded: false, onSurface: 'grass',
    wallDir: 0, rolling: 0, rollAngle: 0, prevRollAngle: 0, rollDir: 1,
    bodyPitch: 0, bodyRoll: 0, headPitch: 0, headYaw: 0,
    camAnchorY: spY, camVelX: 0, camVelY: 0, camVelZ: 0, camLookX: 0,
    hasAcorn: false, onVine: null,
    walkLeftSec: 0, walkRightSec: 0,
    landedMarkers: new Set(), touchedSurfaces: new Set(),
    usedVine: false, wallJumped: false, plantedCount: 0, levelComplete: false
  });

  // Build 3D Platforms
  for (const p of activeLevel.platforms) {
    worldGroup.add(createPlatformMesh(p, activeLevel.height));
  }

  // Build Jump Target Markers
  for (const jt of activeLevel.jumpTargets) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.09, 14, 36),
      new THREE.MeshStandardMaterial({ color: '#fbbf24', emissive: '#f59e0b', emissiveIntensity: 0.55 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(toWX(jt.x), toWY(jt.y, activeLevel.height) + 0.08, 0);
    worldGroup.add(ring);
    dynamicObjects.markers.push({ data: jt, mesh: ring });
  }

  // Build Vines
  if (activeLevel.vines.length > 0) {
    const v = activeLevel.vines[0];
    const pivot = new THREE.Group();
    pivot.position.set(toWX(v.x), toWY(v.y, activeLevel.height), 0);
    const vineLen = v.length * SCALE;
    const rope = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, vineLen, 10),
      new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.7 })
    );
    rope.position.y = -vineLen / 2;
    const knot = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 12, 10),
      new THREE.MeshStandardMaterial({ color: '#84cc16', roughness: 0.6 })
    );
    knot.position.y = -vineLen;
    pivot.add(rope, knot);
    worldGroup.add(pivot);
    dynamicObjects.vineMesh = pivot;
    dynamicObjects.vineAnchor = v;
  }

  // Build Farm Plots (Tutorial 04)
  for (const fp of activeLevel.farmPlots) {
    const soil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.75, 0.16, 18),
      new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.92 })
    );
    soil.position.set(toWX(fp.x), toWY(fp.y, activeLevel.height) + 0.08, 0);
    worldGroup.add(soil);
    dynamicObjects.farmPlots.push({ x: fp.x, y: fp.y, planted: false, soilMesh: soil, sprout: null });
  }

  // Mount Sculta Golden Acorn + warm golden glow point light
  dynamicObjects.acornLight = null;
  if (activeLevel.acorn) {
    const acorn = cloneScultaModel('acorn', 0.78);
    acorn.position.set(toWX(activeLevel.acorn.x), toWY(activeLevel.acorn.y, activeLevel.height) + 0.18, 0);
    worldGroup.add(acorn);
    dynamicObjects.acornMesh = acorn;
    const aLight = new THREE.PointLight('#fbbf24', 1.35, 8.5, 1.8);
    aLight.position.copy(acorn.position).add(new THREE.Vector3(0, 0.5, 1.1));
    worldGroup.add(aLight);
    dynamicObjects.acornLight = aLight;
  }

  // Mount Sculta Hamster Burrow + cozy lantern point light
  dynamicObjects.burrowLight = null;
  if (activeLevel.hole) {
    const burrow = cloneScultaModel('burrow', 1.55);
    burrow.position.set(toWX(activeLevel.hole.x), toWY(activeLevel.hole.y, activeLevel.height), -0.35);
    worldGroup.add(burrow);
    dynamicObjects.burrowMesh = burrow;
    const bLight = new THREE.PointLight('#fb923c', 1.65, 10.5, 1.7);
    bLight.position.set(toWX(activeLevel.hole.x), toWY(activeLevel.hole.y, activeLevel.height) + 1.15, 0.9);
    worldGroup.add(bLight);
    dynamicObjects.burrowLight = bLight;
  }

  // Mount Sculta Player Hero & snap camera immediately to spawn
  mountPlayerHero();
  gameCamera.position.set(toWX(player.x), toWY(player.y, activeLevel.height) + 2.3, 16.5);
  gameCamera.lookAt(toWX(player.x), toWY(player.y, activeLevel.height) + 1.65, 0);
  updateQuestUI();
  showToast(`${activeLevel.name}: ${activeLevel.theme}`);
}

function getLevelTasks() {
  if (currentLevelId === 'tutorial-01') {
    return [
      { label: 'Walk left (A) & right (D)', done: player.walkLeftSec >= 0.8 && player.walkRightSec >= 0.8 },
      { label: 'Jump onto both glowing markers (W)', done: player.landedMarkers.size >= 2 },
      { label: 'Collect the Golden Acorn', done: player.hasAcorn || player.levelComplete },
      { label: 'Carry it to the Hamster Burrow', done: player.levelComplete }
    ];
  }
  if (currentLevelId === 'tutorial-02') {
    return [
      { label: 'Swing on the meadow vine (W + A/D)', done: player.usedVine },
      { label: 'Slide on Ice & bounce on Purple Trampoline', done: player.touchedSurfaces.has('ice') && player.touchedSurfaces.has('spring') },
      { label: 'Cross Chocolate & Wood to grab the Acorn', done: player.hasAcorn || player.levelComplete },
      { label: 'Return home to the Burrow', done: player.levelComplete }
    ];
  }
  if (currentLevelId === 'tutorial-03') {
    return [
      { label: 'Wall-jump up the twin shaft (W against walls)', done: player.wallJumped },
      { label: 'Reach the Acorn Summit', done: player.hasAcorn || player.levelComplete },
      { label: 'Drop back to the Hamster Burrow', done: player.levelComplete }
    ];
  }
  if (currentLevelId === 'tutorial-04') {
    return [
      { label: `Plant meadow clover plots (${player.plantedCount}/5)`, done: player.plantedCount >= 5 },
      { label: 'Walk over brown soil plots to sprout crops', done: player.plantedCount >= 1 }
    ];
  }
  return [
    { label: 'Free Play! Press Tab for Shaman Mode', done: shamanMode },
    { label: 'Click anywhere in Shaman Mode to spawn 3D props', done: shamanPlatforms.length > 0 },
    { label: 'Collect the Golden Acorn & return home', done: player.levelComplete }
  ];
}

function updateQuestUI() {
  document.getElementById('quest-tag').textContent = activeLevel.name;
  document.getElementById('quest-title').textContent = activeLevel.theme;
  document.getElementById('coin-num').textContent = String(acornCoins);

  const list = document.getElementById('task-list');
  list.innerHTML = '';
  for (const t of getLevelTasks()) {
    const li = document.createElement('li');
    li.className = 'task-item' + (t.done ? ' done' : '');
    li.innerHTML = `<span class="task-dot">${t.done ? '<svg style="width:10px;height:10px;stroke:#fff;fill:none;stroke-width:3" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>' : ''}</span><span>${t.label}</span>`;
    list.appendChild(li);
  }
}

const ICONS = {
  wood: '<svg class="ui-ico" viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="8" rx="2"/><line x1="8" y1="8" x2="8" y2="16"/><line x1="16" y1="8" x2="16" y2="16"/></svg>',
  ice: '<svg class="ui-ico" viewBox="0 0 24 24"><line x1="12" y1="2" x2="12" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/><line x1="4.9" y1="4.9" x2="19.1" y2="19.1"/><line x1="19.1" y1="4.9" x2="4.9" y2="19.1"/></svg>',
  spring: '<svg class="ui-ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polyline points="8 12 12 8 16 12"/><line x1="12" y1="16" x2="12" y2="8"/></svg>',
  crate: '<svg class="ui-ico" viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>',
  happy: '<svg class="ui-ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>',
  cheer: '<svg class="ui-ico" viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  love: '<svg class="ui-ico" viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
  wow: '<svg class="ui-ico" viewBox="0 0 24 24"><path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3z"/></svg>',
  sleep: '<svg class="ui-ico" viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>'
};

function renderContextBar() {
  const bar = document.getElementById('context-bar');
  bar.innerHTML = '';
  if (shamanMode) {
    const spells = [
      { id: 'wood', label: 'Wood' },
      { id: 'ice', label: 'Ice' },
      { id: 'spring', label: 'Bounce' },
      { id: 'crate', label: 'Crate' }
    ];
    for (const s of spells) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'emote-btn' + (selectedSpell === s.id ? ' active-spell' : '');
      btn.innerHTML = `${ICONS[s.id]}<span>${s.label}</span>`;
      btn.addEventListener('click', () => {
        selectedSpell = s.id;
        renderContextBar();
        showToast(`Shaman Spell: ${s.label} — click in meadow to place!`);
      });
      bar.appendChild(btn);
    }
  } else {
    const emotes = [
      { id: 'happy', label: 'Happy' },
      { id: 'cheer', label: 'Cheer' },
      { id: 'love', label: 'Love' },
      { id: 'wow', label: 'Sparkle' },
      { id: 'sleep', label: 'Rest' }
    ];
    for (const e of emotes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'emote-btn';
      btn.title = e.label;
      btn.setAttribute('aria-label', e.label);
      btn.innerHTML = ICONS[e.id];
      btn.addEventListener('click', () => triggerEmote(e.label));
      bar.appendChild(btn);
    }
  }
}

function triggerEmote(emoji) {
  SFX.emote();
  showToast(`${MODEL_CATALOG.find(m => m.id === selectedHeroId)?.name || 'Hero'} ${emoji}`);
  if (dynamicObjects.playerMesh) {
    player.emoteTimer = 0.55;
  }
}

function triggerVictory() {
  if (player.levelComplete) return;
  player.levelComplete = true;
  acornCoins += 25;
  SFX.win();
  updateQuestUI();

  const order = ['tutorial-01', 'tutorial-02', 'tutorial-03', 'tutorial-04', 'home'];
  const idx = order.indexOf(currentLevelId);
  const nextId = order[(idx + 1) % order.length];
  const nextLvl = LEVELS[nextId];

  document.getElementById('victory-title').textContent = `${activeLevel.name} Complete!`;
  document.getElementById('victory-body').textContent = `You earned +25 Acorn Coins! Ready for ${nextLvl.name}: ${nextLvl.theme}?`;
  document.getElementById('btn-next-level').textContent = `Next: ${nextLvl.theme}`;
  document.getElementById('btn-next-level').dataset.next = nextId;
  document.getElementById('victory-modal').classList.add('show');
}

// =========================================================================
// 7. PHYSICS STEP (Authentic Animalia surfaces: Grass, Ice, Spring, Chocolate, Wall-Jump, Vine)
// =========================================================================
function stepPhysics(dt, time) {
  const heroSpec = MODEL_CATALOG.find(m => m.id === selectedHeroId) || MODEL_CATALOG[0];
  const speedMul = heroSpec.speedMul || 1;
  const jumpMul = heroSpec.jumpMul || 1;

  // Vine swinging
  if (player.onVine) {
    const v = player.onVine;
    const accel = -Math.sin(player.vineAngle) * 14.5;
    let push = 0;
    if (keys.left) push = -6.5;
    if (keys.right) push = 6.5;
    player.vineVel += (accel + push) * dt;
    player.vineVel *= 0.992;
    player.vineAngle += player.vineVel * dt;
    player.x = v.x + Math.sin(player.vineAngle) * v.length;
    player.y = v.y + Math.cos(player.vineAngle) * v.length;
    if (dynamicObjects.vineMesh) dynamicObjects.vineMesh.rotation.z = player.vineAngle;
    if (keys.up) {
      player.vx = Math.cos(player.vineAngle) * player.vineVel * v.length * 0.95;
      player.vy = -510 * jumpMul;
      player.onVine = null;
      keys.up = false;
      SFX.jump();
    }
    return;
  }

  // Timers for responsive platforming (coyote time + jump buffer + roll cooldown)
  if (player.coyoteTimer > 0) player.coyoteTimer -= dt;
  if (player.jumpBufferTimer > 0) player.jumpBufferTimer -= dt;
  if (player.rollCooldown > 0) player.rollCooldown -= dt;
  player.wasGrounded = player.grounded;

  // Horizontal acceleration with organic surface traction, apex air-control boost & snappy turnaround
  const isIce = player.grounded && player.onSurface === 'ice';
  const isChoc = player.grounded && player.onSurface === 'chocolate';
  const nearApex = !player.grounded && Math.abs(player.vy) < 115;
  const maxSpeed = (isChoc ? 195 : 330) * speedMul * (player.rolling > 0 ? 1.48 : 1);
  const baseAccel = isIce ? 500 : (player.grounded ? 2450 : (nearApex ? 1720 : 1480));

  if (player.rolling > 0) {
    // Organic momentum roll envelope: strong forward tuck lunge that eases smoothly into stride on uncoil
    const prog = 1 - (player.rolling / player.rollDuration);
    const rollSpeedEnvelope = prog < 0.72
      ? (465 * speedMul * (isChoc ? 0.72 : 1.0) * (1.0 - prog * 0.22))
      : (320 * speedMul * (isChoc ? 0.72 : 1.0));
    const desiredRollVx = player.rollDir * rollSpeedEnvelope;
    player.vx += (desiredRollVx - player.vx) * Math.min(1, dt * 14);
    player.facing = player.rollDir;
  } else if (keys.left) {
    const turnBoost = player.vx > 20 ? 1.9 : 1.0;
    player.vx = Math.max(-maxSpeed, player.vx - baseAccel * turnBoost * dt);
    player.facing = -1;
    if (player.grounded) player.walkLeftSec += dt;
  } else if (keys.right) {
    const turnBoost = player.vx < -20 ? 1.9 : 1.0;
    player.vx = Math.min(maxSpeed, player.vx + baseAccel * turnBoost * dt);
    player.facing = 1;
    if (player.grounded) player.walkRightSec += dt;
  } else {
    const drag = isIce ? Math.pow(0.26, dt) : (player.grounded ? Math.pow(0.0005, dt) : Math.pow(0.20, dt));
    player.vx *= drag;
    if (Math.abs(player.vx) < 5) player.vx = 0;
  }

  if (player.rolling > 0) {
    player.rolling = Math.max(0, player.rolling - dt);
    const prog = 1 - (player.rolling / player.rollDuration);
    // Natural 3-phase somersault coupled smoothly to momentum: tuck dip -> full 360° roll -> spring uncoil
    if (prog < 0.13) {
      const p = prog / 0.13;
      player.rollAngle = -0.16 * Math.sin(p * Math.PI * 0.5);
    } else if (prog < 0.85) {
      const p = (prog - 0.13) / 0.72;
      const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      player.rollAngle = -0.16 + eased * (Math.PI * 2 + 0.22);
    } else {
      const p = (prog - 0.85) / 0.15;
      const smoothP = p * p * (3 - 2 * p);
      player.rollAngle = (Math.PI * 2 + 0.06) * (1 - smoothP) + (Math.PI * 2) * smoothP;
    }
    player.rollDustTimer -= dt;
    if (player.grounded && player.rollDustTimer <= 0 && prog > 0.10 && prog < 0.82) {
      player.rollDustTimer = 0.055;
      spawnBurst(toWX(player.x - player.facing * 14), toWY(player.y, activeLevel.height) + 0.05, 0xfef3c7, 2, 1.3);
    }
    if (player.rolling === 0) {
      player.rollAngle = 0;
      player.prevRollAngle = 0;
      player.squashY = 1.08;
      player.squashXZ = 0.95;
    }
  } else {
    player.rollAngle = 0;
  }

  // Gravity with expressive apex hang-time + snappier fall curve + controlled wall slide
  const falling = player.vy > 0;
  let grav = (player.wallDir !== 0 && falling) ? 510 : (falling ? 1620 : 1320);
  if (nearApex && player.wallDir === 0) grav *= 0.68;
  player.vy = Math.min(860, player.vy + grav * dt);

  // Move X & resolve wall collisions (zero-allocation cached platform list)
  const allPlatforms = cachedPlatforms;
  player.x += player.vx * dt;
  player.x = Math.max(20, Math.min(activeLevel.width - 20, player.x));
  player.wallDir = 0;

  for (const p of allPlatforms) {
    if (player.y > p.y + 4 && player.y - player.h < p.y + p.h - 4) {
      if (player.x + player.w / 2 > p.x && player.x - player.w / 2 < p.x + p.w) {
        if (player.vx > 0) {
          player.x = p.x - player.w / 2;
          player.vx = 0;
          player.wallDir = 1;
        } else if (player.vx < 0) {
          player.x = p.x + p.w + player.w / 2;
          player.vx = 0;
          player.wallDir = -1;
        }
      }
    }
  }

  // Move Y & resolve floor/ceiling collisions
  const prevY = player.y;
  const prevVy = player.vy;
  player.y += player.vy * dt;
  player.grounded = false;

  for (const p of allPlatforms) {
    if (player.x + player.w / 2 > p.x + 2 && player.x - player.w / 2 < p.x + p.w - 2) {
      if (player.vy >= 0 && prevY <= p.y + 12 && player.y >= p.y) {
        player.y = p.y;
        player.grounded = true;
        player.coyoteTimer = 0.13;
        player.onSurface = p.kind;
        player.touchedSurfaces.add(p.kind);

        if (p.kind === 'spring') {
          player.vy = -790 * jumpMul;
          player.grounded = false;
          player.coyoteTimer = 0;
          player.squashY = 1.28;
          player.squashXZ = 0.82;
          SFX.bounce();
          spawnBurst(toWX(player.x), toWY(player.y, activeLevel.height), 0xc084fc, 10, 3.4);
        } else {
          if (!player.wasGrounded && prevVy > 150) {
            const impact = Math.min(1, (prevVy - 150) / 560);
            player.squashY = 0.86 - impact * 0.16;
            player.squashXZ = 1.08 + impact * 0.14;
            player.earLagVel -= 3.5 + impact * 5.0;
            player.camShake = Math.max(player.camShake, impact * 0.16);
            spawnBurst(toWX(player.x), toWY(player.y, activeLevel.height) + 0.04, 0xf1f5f9, 5 + Math.round(impact * 5), 1.6 + impact * 1.4);
          }
          player.vy = 0;
        }
      } else if (player.vy < 0 && prevY - player.h >= p.y + p.h - 10 && player.y - player.h <= p.y + p.h) {
        player.y = p.y + p.h + player.h;
        player.vy = 0;
      }
    }
  }

  // Consume buffered jump immediately upon landing
  if (player.jumpBufferTimer > 0 && (player.grounded || player.coyoteTimer > 0)) {
    player.jumpBufferTimer = 0;
    executeJumpImpulse();
  }

  // Fall safety respawn
  if (player.y > activeLevel.height + 160) {
    player.x = activeLevel.spawn.x;
    player.y = activeLevel.spawn.y - 4;
    player.vx = 0;
    player.vy = 0;
  }

  // Vine catch check
  if (!player.grounded && dynamicObjects.vineAnchor && player.vy > -180) {
    const v = dynamicObjects.vineAnchor;
    const tipX = v.x + Math.sin(Math.sin(time * 2) * 0.14) * v.length;
    const tipY = v.y + Math.cos(Math.sin(time * 2) * 0.14) * v.length;
    if (Math.hypot(player.x - tipX, (player.y - 24) - tipY) < 58) {
      player.onVine = v;
      player.vineAngle = Math.atan2(player.x - v.x, Math.max(20, player.y - v.y));
      player.vineVel = (player.vx / v.length) * 0.7;
      player.usedVine = true;
      SFX.shaman();
    }
  }

  // Check Jump Target Markers
  for (const m of dynamicObjects.markers) {
    if (player.grounded && Math.abs(player.y - m.data.y) < 12 && Math.abs(player.x - m.data.x) <= m.data.radius) {
      if (!player.landedMarkers.has(m.data.id)) {
        player.landedMarkers.add(m.data.id);
        m.mesh.material.color.set('#22c55e');
        m.mesh.material.emissive.set('#16a34a');
        SFX.emote();
        updateQuestUI();
      }
    }
  }

  // Check Farm Plots (Tutorial 04)
  for (const fp of dynamicObjects.farmPlots) {
    if (!fp.planted && player.grounded && Math.abs(player.x - fp.x) < 42) {
      fp.planted = true;
      player.plantedCount++;
      acornCoins += 5;
      SFX.plant();
      const sprout = cloneScultaModel('acorn', 0.55);
      sprout.position.set(toWX(fp.x), toWY(fp.y, activeLevel.height) + 0.15, 0);
      worldGroup.add(sprout);
      fp.sprout = sprout;
      updateQuestUI();
      if (player.plantedCount >= 5) triggerVictory();
    }
  }

  // Check Golden Acorn Pickup
  if (activeLevel.acorn && !player.hasAcorn && dynamicObjects.acornMesh) {
    if (Math.hypot(player.x - activeLevel.acorn.x, (player.y - 24) - activeLevel.acorn.y) < 52) {
      player.hasAcorn = true;
      SFX.acorn();
      showToast('Golden Acorn collected! Bring it to the Burrow!');
      updateQuestUI();
    }
  }

  // Check Burrow Delivery
  if (activeLevel.hole && player.hasAcorn && !player.levelComplete) {
    if (Math.hypot(player.x - activeLevel.hole.x, player.y - activeLevel.hole.y) < 64) {
      triggerVictory();
    }
  }
}

function executeJumpImpulse() {
  const heroSpec = MODEL_CATALOG.find(m => m.id === selectedHeroId) || MODEL_CATALOG[0];
  const jumpMul = heroSpec.jumpMul || 1;
  player.vy = -585 * jumpMul;
  player.grounded = false;
  player.coyoteTimer = 0;
  player.squashY = 1.22;
  player.squashXZ = 0.86;
  SFX.jump();
  spawnBurst(toWX(player.x), toWY(player.y, activeLevel.height), 0xfef3c7, 6, 2.2);
}

function performJump() {
  ensureAudio();
  const heroSpec = MODEL_CATALOG.find(m => m.id === selectedHeroId) || MODEL_CATALOG[0];
  const jumpMul = heroSpec.jumpMul || 1;
  if (player.grounded || player.coyoteTimer > 0) {
    executeJumpImpulse();
  } else if (player.wallDir !== 0) {
    player.vy = -565 * jumpMul;
    player.vx = -player.wallDir * 355;
    player.facing = -player.wallDir;
    player.wallJumped = true;
    player.squashY = 1.2;
    player.squashXZ = 0.88;
    SFX.jump();
    spawnBurst(toWX(player.x), toWY(player.y - 24, activeLevel.height), 0xffffff, 7, 2.4);
    updateQuestUI();
  } else {
    player.jumpBufferTimer = 0.13;
  }
}

function releaseJump() {
  if (player.vy < -210) {
    player.vy *= 0.54;
  }
}

function performRoll() {
  ensureAudio();
  if (player.rollCooldown > 0 || player.rolling > 0) return;
  player.rollDuration = 0.48;
  player.rolling = player.rollDuration;
  player.rollCooldown = 0.60;
  player.rollDir = player.facing;
  player.rollAngle = 0;
  player.prevRollAngle = 0;
  player.rollDustTimer = 0.02;
  player.vx = player.facing * 460;
  player.squashY = 0.82;
  player.squashXZ = 1.14;
  SFX.shaman();
  spawnBurst(toWX(player.x - player.facing * 10), toWY(player.y, activeLevel.height) + 0.08, 0xfde68a, 7, 2.2);
}

// =========================================================================
// 8. SHAMAN CLICK-TO-SPAWN IN 3D MEADOW
// =========================================================================
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const zPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

canvas.addEventListener('pointerdown', (e) => {
  ensureAudio();
  if (appMode !== 'play' || !shamanMode) return;
  const rect = canvas.getBoundingClientRect();
  pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, gameCamera);
  const hit = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(zPlane, hit)) {
    const px = hit.x / SCALE;
    const py = activeLevel.height - hit.y / SCALE;
    const dims = selectedSpell === 'crate' ? { w: 72, h: 72 } : (selectedSpell === 'spring' ? { w: 96, h: 36 } : { w: 165, h: 28 });
    const newPlat = {
      id: 'shaman-' + Date.now(),
      x: px - dims.w / 2,
      y: py - dims.h / 2,
      w: dims.w,
      h: dims.h,
      kind: selectedSpell
    };
    shamanPlatforms.push(newPlat);
    rebuildPlatformCache();
    const mesh = createPlatformMesh(newPlat, activeLevel.height);
    worldGroup.add(mesh);
    dynamicObjects.shamanMeshes.push(mesh);
    SFX.shaman();
    updateQuestUI();
  }
});

// =========================================================================
// 9. 3D SCULTA STUDIO VIEW (REF_195 + REF_200 Card Deck)
// =========================================================================
function selectStudioModel(id) {
  studioModelId = id;
  const item = MODEL_CATALOG.find(m => m.id === id) || MODEL_CATALOG[0];
  document.getElementById('studio-kicker').textContent = `${item.type} · Sculta GLB`;
  document.getElementById('studio-name').textContent = item.name;
  document.getElementById('studio-desc').textContent = item.desc;
  document.getElementById('spec-parts').textContent = String(item.parts);
  document.getElementById('spec-size').textContent = item.height;

  const playBtn = document.getElementById('btn-play-hero');
  if (item.playable) {
    playBtn.textContent = `Play as ${item.name}`;
    playBtn.disabled = false;
    playBtn.style.opacity = '1';
  } else {
    playBtn.textContent = `Explore in Meadow`;
    playBtn.disabled = false;
    playBtn.style.opacity = '0.92';
  }

  while (studioPivot.children.length > 0) studioPivot.remove(studioPivot.children[0]);
  const mesh = cloneScultaModel(id, 1.38);
  studioPivot.add(mesh);
  applyNodeGraphParams();

  document.querySelectorAll('.model-card').forEach((card) => {
    card.classList.toggle('selected', card.dataset.id === id);
  });
}

function buildStudioCardDeck() {
  const deck = document.getElementById('card-deck');
  deck.innerHTML = '';
  for (const item of MODEL_CATALOG) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'model-card' + (item.id === studioModelId ? ' selected' : '');
    btn.dataset.id = item.id;
    btn.style.background = item.gradient;
    btn.innerHTML = `
      <div class="card-type">${item.playable ? 'Hero' : 'Prop'}</div>
      <div class="card-title">${item.name}</div>
      <div class="card-meta">${item.parts} parts · ${item.height}</div>
    `;
    btn.addEventListener('click', () => {
      SFX.emote();
      selectStudioModel(item.id);
    });
    deck.appendChild(btn);
  }
}

function applyNodeGraphParams() {
  const rad = (shaderState.sunElev * Math.PI) / 180;
  const dist = 26;
  const sx = Math.cos(rad) * dist * 0.72;
  const sy = Math.sin(rad) * dist;
  // Sync live custom GLSL character fur/rim/noise shaders
  charShaderUniforms.uRimStrength.value = shaderState.rim;
  charShaderUniforms.uFurDetail.value = Math.max(0.25, shaderState.noise * 1.25);
  charShaderUniforms.uSkyColor.value.set(shaderState.sunset ? '#f7b286' : '#a8d2f0');
  charShaderUniforms.uGroundColor.value.set(shaderState.sunset ? '#5e4c36' : '#5a7542');

  skyUniforms.uSunDir.value.set(sx, sy, -14).normalize();

  for (const l of [gameLights, studioLights]) {
    l.sun.position.set(sx, sy, 14);
    l.sun.color.set(shaderState.sunset ? '#fdba74' : '#fff5db');
    l.rim.intensity = 0.28 + shaderState.rim * 1.45;
    l.rim.color.set(shaderState.sunset ? '#f472b6' : '#7dd3fc');
  }

  if (shaderState.sunset) {
    skyUniforms.uTopColor.value.set('#1e2248');
    skyUniforms.uMidColor.value.set('#d97736');
    skyUniforms.uBotColor.value.set('#f6cba0');
    skyUniforms.uSunColor.value.set('#ffedd5');
    gameScene.fog.color.set('#e6b898');
    studioScene.fog.color.set('#edd0ba');
    // Sunset lighting handled by sky dome + cinema rig
  } else {
    skyUniforms.uTopColor.value.set('#2463a8');
    skyUniforms.uMidColor.value.set('#7cb8e4');
    skyUniforms.uBotColor.value.set('#dceaf5');
    skyUniforms.uSunColor.value.set('#fff5dc');
    gameScene.fog.color.set('#c6dceb');
    studioScene.fog.color.set('#d6e5f0');
    // Day lighting handled by sky dome + cinema rig
  }
  gameScene.fog.density = 0.002 + shaderState.fog * 0.022;
  studioScene.fog.density = 0.002 + shaderState.fog * 0.024;

  for (const ray of dynamicObjects.godRays) {
    if (ray.material && ray.material.uniforms) {
      ray.material.uniforms.uColor.value.set(shaderState.sunset ? '#fdba74' : '#fef08a');
      ray.material.uniforms.uOpacity.value = 0.022 + shaderState.fog * 0.045;
    }
  }

  for (const root of [studioPivot, worldGroup]) {
    root.traverse((c) => {
      if (c.isMesh && c.material) {
        c.material.wireframe = shaderState.wireframe;
        if (c.material.normalMap && c.material.userData && c.material.userData.baseNormal) {
          const ns = c.material.userData.baseNormal * shaderState.noise;
          c.material.normalScale.set(ns, ns);
        }
        if (c.material.emissiveIntensity !== undefined && c.material.emissive) {
          c.material.emissiveIntensity = 0.03 + shaderState.rim * 0.14;
        }
      }
    });
  }
}

function setAppMode(mode) {
  appMode = mode;
  const isPlay = mode === 'play';
  document.getElementById('btn-mode-play').classList.toggle('active', isPlay);
  document.getElementById('btn-mode-studio').classList.toggle('active', !isPlay);
  document.getElementById('quest-card').classList.toggle('hidden', !isPlay);
  document.getElementById('level-strip').classList.toggle('hidden', !isPlay);
  document.getElementById('bottom-dock').classList.toggle('hidden', !isPlay);
  document.getElementById('studio-overlay').classList.toggle('hidden', isPlay);
  orbitControls.enabled = !isPlay;
  if (!isPlay) selectStudioModel(studioModelId);
}

// =========================================================================
// 10. WIRE ALL CONTROLS & KEYBOARD / TOUCH INPUTS
// =========================================================================
document.getElementById('btn-mode-play').addEventListener('click', () => setAppMode('play'));
document.getElementById('btn-mode-studio').addEventListener('click', () => setAppMode('studio'));

document.getElementById('btn-shaman').addEventListener('click', () => {
  shamanMode = !shamanMode;
  const btn = document.getElementById('btn-shaman');
  document.getElementById('shaman-lbl').textContent = shamanMode ? 'Shaman: ON' : 'Shaman: Off';
  btn.classList.toggle('shaman-on', shamanMode);
  renderContextBar();
  updateQuestUI();
  showToast(shamanMode ? 'Shaman Mode ON — click in meadow to spawn 3D props!' : 'Back to Hamster Mode');
});

document.getElementById('btn-restart').addEventListener('click', () => loadLevel(currentLevelId));

document.getElementById('btn-mute').addEventListener('click', () => {
  sfxMuted = !sfxMuted;
  document.getElementById('mute-lbl').textContent = sfxMuted ? 'SFX Off' : 'SFX On';
});

document.getElementById('level-select').addEventListener('change', (e) => loadLevel(e.target.value));

document.getElementById('btn-next-level').addEventListener('click', (e) => {
  loadLevel(e.currentTarget.dataset.next || 'tutorial-02');
});

document.getElementById('btn-replay-level').addEventListener('click', () => loadLevel(currentLevelId));

document.getElementById('btn-play-hero').addEventListener('click', () => {
  const item = MODEL_CATALOG.find(m => m.id === studioModelId);
  if (item && item.playable) {
    selectedHeroId = item.id;
    mountPlayerHero();
    showToast(`Now playing as ${item.name}!`);
  }
  setAppMode('play');
});

// Collapsible Quest Card & Mobile Shader Drawer
document.getElementById('btn-quest-toggle').addEventListener('click', () => {
  document.getElementById('quest-card').classList.toggle('collapsed');
});
document.getElementById('btn-node-toggle').addEventListener('click', () => {
  document.getElementById('node-panel').classList.toggle('mobile-open');
});
if (isMobileViewport()) {
  document.getElementById('quest-card').classList.add('collapsed');
}

// ThreeNode Shader Sliders & Toggles
document.getElementById('slider-noise').addEventListener('input', (e) => {
  shaderState.noise = parseFloat(e.target.value);
  document.getElementById('val-noise').textContent = shaderState.noise.toFixed(2);
  applyNodeGraphParams();
});
document.getElementById('slider-fog').addEventListener('input', (e) => {
  shaderState.fog = parseFloat(e.target.value);
  document.getElementById('val-fog').textContent = shaderState.fog.toFixed(2);
  applyNodeGraphParams();
});
document.getElementById('slider-rim').addEventListener('input', (e) => {
  shaderState.rim = parseFloat(e.target.value);
  document.getElementById('val-rim').textContent = shaderState.rim.toFixed(2);
  applyNodeGraphParams();
});
document.getElementById('slider-sun').addEventListener('input', (e) => {
  shaderState.sunElev = parseInt(e.target.value, 10);
  document.getElementById('val-sun').textContent = `${shaderState.sunElev}°`;
  applyNodeGraphParams();
});
document.getElementById('slider-spin').addEventListener('input', (e) => {
  shaderState.spin = parseFloat(e.target.value);
  document.getElementById('val-spin').textContent = `${shaderState.spin.toFixed(1)}x`;
});
document.getElementById('btn-wire').addEventListener('click', (e) => {
  shaderState.wireframe = !shaderState.wireframe;
  e.currentTarget.classList.toggle('active', shaderState.wireframe);
  applyNodeGraphParams();
});
document.getElementById('btn-sunset').addEventListener('click', (e) => {
  shaderState.sunset = !shaderState.sunset;
  e.currentTarget.classList.toggle('active', shaderState.sunset);
  applyNodeGraphParams();
});

// Touch / On-screen pad bindings
function bindHoldBtn(id, onDown, onUp) {
  const el = document.getElementById(id);
  const start = (e) => { e.preventDefault(); el.classList.add('pressed'); onDown(); };
  const end = (e) => { e.preventDefault(); el.classList.remove('pressed'); if (onUp) onUp(); };
  el.addEventListener('pointerdown', start);
  el.addEventListener('pointerup', end);
  el.addEventListener('pointerleave', end);
  el.addEventListener('pointercancel', end);
}

bindHoldBtn('pad-left', () => { keys.left = true; }, () => { keys.left = false; });
bindHoldBtn('pad-right', () => { keys.right = true; }, () => { keys.right = false; });
bindHoldBtn('pad-jump', () => { keys.up = true; performJump(); }, () => { keys.up = false; releaseJump(); });
bindHoldBtn('pad-roll', () => { performRoll(); }, null);

// Keyboard bindings
window.addEventListener('keydown', (e) => {
  if (appMode !== 'play') return;
  const k = e.key.toLowerCase();
  if (k === 'a' || e.key === 'ArrowLeft') keys.left = true;
  if (k === 'd' || e.key === 'ArrowRight') keys.right = true;
  if (k === 'w' || e.key === ' ') {
    if (!keys.up) performJump();
    keys.up = true;
  }
  if (e.key === 'Shift') { performRoll(); }
  if (k === 'r') loadLevel(currentLevelId);
  if (e.key === 'Tab') {
    e.preventDefault();
    document.getElementById('btn-shaman').click();
  }
  if (shamanMode && ['1', '2', '3', '4'].includes(k)) {
    const map = { '1': 'wood', '2': 'ice', '3': 'spring', '4': 'crate' };
    selectedSpell = map[k];
    renderContextBar();
  } else if (!shamanMode && ['1', '2', '3', '4', '5'].includes(k)) {
    const emoteNames = ['Happy', 'Cheer', 'Love', 'Sparkle', 'Rest'];
    triggerEmote(emoteNames[parseInt(k, 10) - 1]);
  }
});

window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'a' || e.key === 'ArrowLeft') keys.left = false;
  if (k === 'd' || e.key === 'ArrowRight') keys.right = false;
  if (k === 'w' || e.key === ' ') { keys.up = false; releaseJump(); }
});

function handleResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  gameCamera.aspect = w / h;
  gameCamera.updateProjectionMatrix();
  studioCamera.aspect = w / h;
  studioCamera.updateProjectionMatrix();
}
window.addEventListener('resize', handleResize);

// =========================================================================
// 11. MAIN ANIMATION LOOP
// =========================================================================
let lastTime = performance.now();
let uiSyncTimer = 0;
const FIXED_DT = 1 / 120;
let physicsAcc = 0;
let simTime = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, Math.max(0.0001, (now - lastTime) / 1000));
  lastTime = now;
  const t = now * 0.001;
  skyUniforms.uTime.value = t;

  if (appMode === 'play') {
    // Fixed-timestep 120Hz simulation with render interpolation (butter-smooth at 60/90/120Hz)
    physicsAcc += dt;
    let steps = 0;
    while (physicsAcc >= FIXED_DT && steps < 6) {
      player.prevX = player.x;
      player.prevY = player.y;
      player.prevRollAngle = player.rollAngle;
      simTime += FIXED_DT;
      stepPhysics(FIXED_DT, simTime);
      physicsAcc -= FIXED_DT;
      steps++;
    }
    if (steps === 6) physicsAcc = 0;
    const alpha = Math.max(0, Math.min(1, physicsAcc / FIXED_DT));
    const renderPxX = player.prevX + (player.x - player.prevX) * alpha;
    const renderPxY = player.prevY + (player.y - player.prevY) * alpha;
    const renderRollAngle = player.rolling > 0
      ? (player.prevRollAngle + (player.rollAngle - player.prevRollAngle) * alpha)
      : 0;
    const targetX = toWX(renderPxX);
    const targetY = toWY(renderPxY, activeLevel.height);

    // Keep tight directional sun shadow frustum locked onto player for razor-sharp shadows
    if (gameLights && gameLights.sun) {
      const sunElRad = shaderState.sunElev * Math.PI / 180;
      const sx = Math.cos(sunElRad) * 18;
      const sy = Math.max(8, Math.sin(sunElRad) * 24);
      gameLights.sun.position.set(targetX + sx, targetY + sy, 14);
      gameLights.sun.target.position.set(targetX, targetY, 0);
      gameLights.sun.target.updateMatrixWorld();
    }

    // Natural Articulated Character Animation (Zero-Slide Velocity-Coupled Gait + Spring Secondary Motion)
    if (dynamicObjects.playerMesh && dynamicObjects.rollPivot) {
      const rig = dynamicObjects.playerMesh;
      const rp = dynamicObjects.rollPivot;
      const absVx = Math.abs(player.vx);
      const speedRatio = Math.min(1.25, absVx / 315);
      const isRolling = player.rolling > 0;
      const moveInput = !!(keys.left || keys.right);
      const isMoving = player.grounded && !isRolling && (speedRatio > 0.03 || moveInput);
      const isSkidding = player.grounded && !isRolling && ((keys.left && player.vx > 80) || (keys.right && player.vx < -80));

      // True ground-locked stride cadence (eliminates ice-skating/sliding & triggers on frame 1 of input!)
      if (isMoving) {
        const prevSin = Math.sin(player.runPhase);
        const effectiveSpeed = Math.max(absVx, moveInput ? 150 : 0);
        player.runPhase = (player.runPhase + effectiveSpeed * dt * 0.064) % (Math.PI * 2);
        const curSin = Math.sin(player.runPhase);
        if (speedRatio > 0.35 && ((prevSin < 0 && curSin >= 0) || (prevSin > 0 && curSin <= 0))) {
          spawnBurst(targetX, targetY + 0.03, 0xe7e5e4, 1, 0.90);
        }
      }
      if (isSkidding && Math.random() < Math.min(0.45, dt * 22)) {
        spawnBurst(targetX + player.facing * 0.25, targetY + 0.04, 0xf1f5f9, 2, 1.25);
      }

      // Frame-rate-independent exponential spring recovery for squash & stretch
      const sqBlend = 1 - Math.exp(-12.5 * dt);
      player.squashY += (1.0 - player.squashY) * sqBlend;
      player.squashXZ += (1.0 - player.squashXZ) * sqBlend;

      // Spring-damper secondary physics for ears & head follow-through
      const earTarget = isRolling ? -0.44 : (!player.grounded ? Math.max(-0.36, Math.min(0.44, player.vy * 0.00058)) : (isMoving ? -0.15 * speedRatio + Math.sin(player.runPhase * 2) * 0.075 : Math.sin(t * 2.3) * 0.035));
      const earForce = (earTarget - player.earLag) * 74 - player.earLagVel * 10.2;
      player.earLagVel += earForce * dt;
      player.earLag += player.earLagVel * dt;

      // Natural idle blink cycle
      player.blinkTimer -= dt;
      if (player.blinkTimer <= 0) {
        player.blinkDur = 0.125;
        player.blinkTimer = 2.5 + Math.random() * 2.6;
      }
      if (player.blinkDur > 0) player.blinkDur = Math.max(0, player.blinkDur - dt);
      const eyeOpenY = player.blinkDur > 0 ? 0.10 : 1.0;

      // Grounded world placement (feet stay planted on grass; stride bob is driven anatomically on Pelvis!)
      const breathe = Math.sin(t * 2.4) * 0.012;
      const runBounceGround = isMoving ? Math.max(0, -Math.cos(player.runPhase * 2)) * 0.028 * speedRatio : 0;
      rig.position.set(targetX, targetY + runBounceGround, 0);

      // Facing yaw (expressive 3/4 hero profile so 2.5D eyes & face always read clearly, razor-sharp turnaround)
      const targetYaw = player.facing > 0 ? (isRolling ? Math.PI * 0.48 : Math.PI * 0.33) : (isRolling ? -Math.PI * 0.48 : -Math.PI * 0.33);
      rig.rotation.y += (targetYaw - rig.rotation.y) * (1 - Math.exp(-(isRolling ? 28 : 26) * dt));

      // Center-of-mass pivot (rollPivot): dedicated to somersault roll, air arc, & wall/vine tilt (no double-pitching spine!)
      if (isRolling) {
        const prog = 1 - (player.rolling / player.rollDuration);
        const tuck = Math.sin(Math.min(1, Math.max(0, (prog - 0.07) / 0.86)) * Math.PI);
        rp.position.y = 0.58 - tuck * 0.11;
        rp.rotation.x = renderRollAngle;
        rp.rotation.z *= Math.exp(-16 * dt);
        const curlY = 1.0 - tuck * 0.15;
        const curlZ = 1.0 - tuck * 0.12;
        const curlX = 1.0 + tuck * 0.10;
        rp.scale.set(curlX * player.squashXZ, curlY * player.squashY, curlZ * player.squashXZ);
      } else {
        rp.position.y += (0.58 - rp.position.y) * (1 - Math.exp(-18 * dt));
        let targetPitchX = 0;
        if (player.wallDir !== 0 && !player.grounded) targetPitchX = -0.15;
        else if (!player.grounded) targetPitchX = Math.max(-0.18, Math.min(0.20, -player.vy * 0.00028));
        else if (player.onVine) targetPitchX = player.vineVel * 0.12;

        player.bodyPitch += (targetPitchX - player.bodyPitch) * (1 - Math.exp(-12 * dt));
        player.bodyRoll *= Math.exp(-14 * dt);
        rp.rotation.x = player.bodyPitch;
        rp.rotation.z = player.bodyRoll;

        let sY = player.squashY * (1 + (!isMoving && player.grounded ? breathe * 0.55 : 0));
        let sXZ = player.squashXZ * (1 - (!isMoving && player.grounded ? breathe * 0.28 : 0));
        if (player.emoteTimer > 0) {
          player.emoteTimer -= dt;
          const eb = 1 + Math.sin(player.emoteTimer * 22) * 0.14;
          sY *= eb;
          sXZ /= Math.sqrt(eb);
        }
        rp.scale.set(sXZ, sY, sXZ);
      }

      // Smooth 15-Joint Critically-Damped Spring Animation (Pelvis, Chest, Neck, Head, Ears, Shoulders, Elbows, Hips, Knees, Tail)
      const parts = player.parts;
      const J = player.joints || {};
      const A = player.anim || (player.anim = { runW: 0, airW: 0, rollW: 0, skidW: 0, landCushion: 0, s: {}, v: {} });
      if (!A.s) { A.s = {}; A.v = {}; }

      // Critically-damped spring integrator for silky-smooth zero-snap joint motion
      const springJ = (key, target, omega) => {
        const cur = A.s[key] || 0;
        let vel = A.v[key] || 0;
        const cdt = Math.min(dt, 0.05);
        const f = 1 + 2 * cdt * omega;
        const oo = omega * omega;
        const hoo = cdt * oo;
        const hhoo = cdt * hoo;
        const detInv = 1 / (f + hhoo);
        const nextCur = (f * cur + cdt * vel + hhoo * target) * detInv;
        const nextVel = (vel + hoo * (target - cur)) * detInv;
        A.s[key] = nextCur;
        A.v[key] = nextVel;
        return nextCur;
      };

      const runTarget = isMoving ? Math.min(1.08, Math.max(moveInput ? 0.55 : 0, speedRatio * 1.05)) : 0;
      const runRate = runTarget > A.runW ? 34 : 20;
      A.runW += (runTarget - A.runW) * (1 - Math.exp(-runRate * dt));
      A.airW += ((!player.grounded && !isRolling ? 1 : 0) - A.airW) * (1 - Math.exp(-36 * dt));
      A.rollW += ((isRolling ? 1 : 0) - A.rollW) * (1 - Math.exp(-28 * dt));
      A.skidW += ((isSkidding ? 1 : 0) - A.skidW) * (1 - Math.exp(-24 * dt));
      // Soft knee/pelvis landing absorption driven by squash compression
      const squashCompression = Math.max(0, 1 - player.squashY);
      A.landCushion += (Math.min(1, squashCompression * 3.8) - A.landCushion) * (1 - Math.exp(-16 * dt));

      const sinP = Math.sin(player.runPhase);
      const cosP = Math.cos(player.runPhase);
      const airVelNorm = Math.max(-1, Math.min(1, player.vy / 520));
      const idleW = (1 - A.runW) * (1 - A.airW) * (1 - A.rollW);

      // Shaped 4-Pose Pixar Run Cycle (Contact -> Down -> Passing -> Up) + Overlapping Action Phase Lags + Turn Banking + Scarf Wind!
      // Right-Hand Rule (+Z forward, -Y downward limbs): -X swings limb FORWARD, +X swings limb BACKWARD.
      const riseW = A.airW * Math.max(0, airVelNorm);
      const fallW = A.airW * Math.max(0, -airVelNorm);
      const apexW = A.airW * (1 - Math.abs(airVelNorm));
      const turnBank = Math.max(-0.28, Math.min(0.28, (targetYaw - rig.rotation.y) * 0.28));

      // Asymmetric wave shaping (eliminates robotic sine look: snappier forward reach, punchy push-off!)
      const pL = player.runPhase;
      const pR = player.runPhase + Math.PI;
      const gaitCurve = (p) => Math.sin(p) + 0.16 * Math.sin(2 * p - 0.35);
      const hipDriveL = gaitCurve(pL);
      const hipDriveR = gaitCurve(pR);

      // Overlapping action phase lags (Pelvis leads -> Chest lags 0.28 -> Head lags 0.45 -> Elbows lag 0.35 -> Ears/Scarf lag 0.65)
      const sinChest = Math.sin(pL - 0.28);
      const sinHead  = Math.sin(pL - 0.45);
      const sinElbL  = Math.sin(pL - 0.35);
      const sinElbR  = Math.sin(pR - 0.35);

      // 1. Pelvis: true Contact->Down->Passing->Up vertical bounce (drops sharpest right after contact!) + turn banking
      const pelvDipY = springJ('pelvDipY', -Math.cos(2 * pL - 0.55) * 0.062 * A.runW - A.landCushion * 0.09 + Math.sin(t * 2.4) * 0.012 * idleW, 42);
      const pelvX = springJ('pelvX', A.runW * 0.22 + A.rollW * 0.18 + A.landCushion * 0.16 - A.skidW * 0.22 - riseW * 0.10 + fallW * 0.08, 22);
      const pelvY = springJ('pelvY', -sinP * 0.20 * A.runW + Math.sin(t * 1.15) * 0.04 * idleW, 38);
      const pelvZ = springJ('pelvZ',  sinP * 0.08 * A.runW + turnBank * 0.55 + Math.sin(t * 1.15) * 0.025 * idleW, 20);
      if (J.pelvis) {
        J.pelvis.rotation.set(pelvX, pelvY, pelvZ);
        if (J.pelvis.userData.baseY !== undefined) J.pelvis.position.y = J.pelvis.userData.baseY + pelvDipY;
      }

      // 2. Chest: overlapping counter-twist (lags pelvis by 0.28 rad), rhythmic breathing, & proud jump arch
      const breath = Math.sin(t * 2.4) * 0.042 * idleW;
      const chestX = springJ('chestX', breath + A.runW * (0.12 + Math.cos(2 * pL - 0.7) * 0.045) + A.rollW * 0.22 + A.landCushion * 0.16 - A.skidW * 0.12 - riseW * 0.16 + fallW * 0.08, 21);
      const chestY = springJ('chestY',  sinChest * 0.26 * A.runW + Math.sin(t * 0.85) * 0.055 * idleW, 36);
      const chestZ = springJ('chestZ', -sinChest * 0.065 * A.runW + turnBank * 0.35 - Math.sin(t * 1.15) * 0.022 * idleW, 19);
      if (J.chest) J.chest.rotation.set(chestX, chestY, chestZ);

      // 3. Neck: leads gaze turns & counter-stabilizes torso pitch
      const neckX = springJ('neckX', -A.runW * 0.15 + A.rollW * 0.12 - A.landCushion * 0.14 + A.skidW * 0.14 + riseW * 0.10 - fallW * 0.08, 20);
      const neckY = springJ('neckY', Math.sin(t * 0.82 + 0.35) * 0.075 * idleW - sinHead * 0.06 * A.runW, 16);
      if (J.neck) J.neck.rotation.set(neckX, neckY, 0);

      // 4. Head: overlapping follow-through (lags chest by 0.45 rad), level horizon lock, curious idle look-around
      const headX = springJ('headX', -A.runW * (0.13 + Math.cos(2 * pL - 1.0) * 0.04) + A.rollW * 0.16 - A.landCushion * 0.12 + A.skidW * 0.12 + riseW * 0.08 - fallW * 0.10 + Math.sin(t * 1.45) * 0.04 * idleW, 19);
      const headY = springJ('headY', Math.sin(t * 0.82) * 0.14 * idleW, 14);
      const headZ = springJ('headZ',  sinHead * 0.045 * A.runW - turnBank * 0.30 + Math.sin(t * 1.05) * 0.05 * idleW, 15);
      if (J.head) J.head.rotation.set(headX, headY, headZ);

      // 5 & 6. Ears: spring-damped wind drag (lags head by 0.65 rad) + playful idle ear-flick
      const earFlick = Math.pow(Math.max(0, Math.sin(t * 0.72)), 12) * 0.28 * idleW;
      const earLRot = springJ('earL', player.earLag * 1.30 + A.runW * (-0.26 + Math.cos(2 * pL - 1.2) * 0.12) - earFlick, 18);
      const earRRot = springJ('earR', player.earLag * 1.22 + A.runW * (-0.26 - Math.cos(2 * pL - 1.2) * 0.12), 17);
      if (J.earL) J.earL.rotation.x = earLRot;
      if (J.earR) J.earR.rotation.x = earRRot;

      // Flowing Explorer Scarf Tails (pure wind & velocity secondary motion!)
      const scarfLift = A.runW * 0.58 + fallW * 0.85 - riseW * 0.35 + A.rollW * 0.40;
      const scarfFlutterL = Math.sin(t * (4.5 + A.runW * 13.0)) * (0.08 + A.runW * 0.24 + A.airW * 0.20);
      const scarfFlutterR = Math.sin(t * (4.8 + A.runW * 13.0) + 1.1) * (0.08 + A.runW * 0.22 + A.airW * 0.18);
      if (J.scarfL) {
        J.scarfL.rotation.x = springJ('scarfLX', scarfLift + scarfFlutterL, 16);
        J.scarfL.rotation.y = springJ('scarfLY', turnBank * 1.2 + scarfFlutterL * 0.6, 15);
      }
      if (J.scarfR) {
        J.scarfR.rotation.x = springJ('scarfRX', scarfLift * 0.92 + scarfFlutterR, 15);
        J.scarfR.rotation.y = springJ('scarfRY', turnBank * 1.1 - scarfFlutterR * 0.6, 14);
      }

      // 7–10. 2-Bone Arms: Snappy Zero-Lag Drive with Overlapping Elbow Whip
      const shLT =  hipDriveL * 1.02 * A.runW + ( 0.45 * riseW - 0.78 * apexW - 1.08 * fallW) - 0.72 * A.rollW - 0.55 * A.skidW + (-0.22 + Math.sin(t * 2.4) * 0.05) * idleW;
      const shRT =  hipDriveR * 1.02 * A.runW + (-1.58 * riseW - 0.96 * apexW - 1.16 * fallW) - 0.72 * A.rollW - 0.55 * A.skidW + (-0.22 - Math.sin(t * 2.4) * 0.05) * idleW;
      const armOut = springJ('armOut', 0.18 * idleW + 0.20 * A.runW + (0.28 * riseW + 0.52 * apexW + 0.68 * fallW) + 0.45 * A.skidW + 0.35 * A.landCushion - 0.10 * A.rollW, 30);
      const shL = springJ('shL', shLT, 50);
      const shR = springJ('shR', shRT, 50);
      const elLT = -(0.52 * idleW + (0.64 + Math.max(0, -sinElbL) * 0.80) * A.runW + (0.82 * riseW + 0.45 * apexW + 0.34 * fallW) + 1.18 * A.rollW + 0.42 * A.landCushion);
      const elRT = -(0.52 * idleW + (0.64 + Math.max(0, -sinElbR) * 0.80) * A.runW + (0.36 * riseW + 0.45 * apexW + 0.34 * fallW) + 1.18 * A.rollW + 0.42 * A.landCushion);
      const elL = springJ('elL', elLT, 52);
      const elR = springJ('elR', elRT, 52);
      if (J.shoulderL) { J.shoulderL.rotation.x = shL; J.shoulderL.rotation.z = armOut; }
      if (J.shoulderR) { J.shoulderR.rotation.x = shR; J.shoulderR.rotation.z = -armOut; }
      if (J.elbowL) J.elbowL.rotation.x = elL;
      if (J.elbowR) J.elbowR.rotation.x = elR;

      // 11–14. 2-Bone Legs: Ground-Locked Snappy Stride (zero-delay omega=54, full reach, crisp push-off!)
      const hipLT = -hipDriveL * 1.18 * A.runW + (-1.12 * riseW - 0.56 * apexW - 0.44 * fallW) - 0.88 * A.rollW - 0.62 * A.skidW - 0.62 * A.landCushion - 0.06 * idleW;
      const hipRT = -hipDriveR * 1.18 * A.runW + ( 0.52 * riseW + 0.16 * apexW + 0.20 * fallW) - 0.88 * A.rollW + 0.32 * A.skidW - 0.62 * A.landCushion - 0.06 * idleW;
      const hipL = springJ('hipL', hipLT, 54);
      const hipR = springJ('hipR', hipRT, 54);

      // Shaped knee curve: crisp high bend on passing swing (cos > 0), soft shock-absorb on down-contact, straight on push-off!
      const kneeShape = (p) => {
        const c = Math.cos(p), s = Math.sin(p);
        const swingLift = Math.pow(Math.max(0, c), 0.78) * 1.52;
        const downAbsorb = Math.max(0, -c) * Math.max(0, s) * 0.34;
        return swingLift + downAbsorb;
      };
      const kneeLT = 0.10 * idleW + (0.04 + kneeShape(pL)) * A.runW + (1.35 * riseW + 0.78 * apexW + 0.52 * fallW) + 1.25 * A.rollW + 0.28 * A.skidW + 1.15 * A.landCushion;
      const kneeRT = 0.10 * idleW + (0.04 + kneeShape(pR)) * A.runW + (0.36 * riseW + 0.58 * apexW + 0.42 * fallW) + 1.25 * A.rollW + 0.48 * A.skidW + 1.15 * A.landCushion;
      const kneeL = springJ('kneeL', kneeLT, 56);
      const kneeR = springJ('kneeR', kneeRT, 56);
      if (J.hipL) J.hipL.rotation.x = hipL;
      if (J.hipR) J.hipR.rotation.x = hipR;
      if (J.kneeL) J.kneeL.rotation.x = kneeL;
      if (J.kneeR) J.kneeR.rotation.x = kneeR;

      // Natural Synchronized 2.5D Eye Blink (scales centered eyeL/eyeR pivots in place — zero scale drift!)
      if (J.eyeL) J.eyeL.scale.set(1, eyeOpenY, 1);
      if (J.eyeR) J.eyeR.scale.set(1, eyeOpenY, 1);

      // 15. Tail: rhythmic wag & mid-air counterbalance
      const wagFreq = 3.8 + A.runW * 9.5 + A.rollW * 12;
      const wagAmp = 0.11 + A.runW * 0.19;
      const tailY = springJ('tailY', Math.sin(t * wagFreq) * wagAmp, 15);
      const tailX = springJ('tailX', -0.18 * A.runW + 0.28 * A.airW + 0.15 * A.landCushion, 14);
      if (J.tail) J.tail.rotation.set(tailX, tailY, 0);

      // Grounded contact shadow onto nearest surface directly below interpolated player position
      if (dynamicObjects.contactShadow) {
        let floorY = activeLevel.height + 200;
        for (let i = 0; i < cachedPlatforms.length; i++) {
          const p = cachedPlatforms[i];
          if (renderPxX + player.w * 0.45 > p.x && renderPxX - player.w * 0.45 < p.x + p.w && p.y >= renderPxY - 8) {
            if (p.y < floorY) floorY = p.y;
          }
        }
        if (floorY < activeLevel.height + 150) {
          const distPx = Math.max(0, floorY - renderPxY);
          const fade = Math.max(0, 1 - distPx / 280);
          dynamicObjects.contactShadow.visible = fade > 0.05;
          dynamicObjects.contactShadow.position.set(targetX, toWY(floorY, activeLevel.height) + 0.028, 0);
          const sc = (0.50 + 0.56 * fade) * (isRolling ? 0.85 : 1.0);
          dynamicObjects.contactShadow.scale.set(sc, sc, 1);
          dynamicObjects.contactShadow.material.opacity = 0.70 * fade;
        } else {
          dynamicObjects.contactShadow.visible = false;
        }
      }
    }

    // Update zero-allocation pooled 3D particles
    for (let i = 0; i < particlePool.length; i++) {
      const pt = particlePool[i];
      if (!pt.active) continue;
      pt.life -= dt;
      if (pt.life <= 0) {
        pt.active = false;
        pt.mesh.visible = false;
      } else {
        pt.vy -= 7.5 * dt;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y += pt.vy * dt;
        pt.mesh.position.z += pt.vz * dt;
        pt.mesh.scale.setScalar(Math.max(0.05, pt.life / pt.maxLife));
      }
    }

    // Animate Golden Acorn (floating bob or carried overhead!)
    if (dynamicObjects.acornMesh) {
      const a = dynamicObjects.acornMesh;
      if (player.hasAcorn) {
        a.position.set(targetX, targetY + 1.55 + Math.sin(t * 6) * 0.08, 0);
        a.rotation.y = t * 3.2;
      } else if (activeLevel.acorn) {
        a.position.set(toWX(activeLevel.acorn.x), toWY(activeLevel.acorn.y, activeLevel.height) + 0.25 + Math.sin(t * 3.2) * 0.14, 0);
        a.rotation.y = t * 1.8;
      }
    }

    // Gentle vine idle sway
    if (dynamicObjects.vineMesh && !player.onVine) {
      dynamicObjects.vineMesh.rotation.z = Math.sin(t * 2.0) * 0.14;
    }

    // Drift meadow clouds, shimmer sunbeams & gently float pollen motes
    for (const c of dynamicObjects.clouds) {
      c.position.x += dt * 0.35;
      if (c.position.x > activeLevel.width * SCALE + 10) c.position.x = -8;
    }
    for (let i = 0; i < dynamicObjects.godRays.length; i++) {
      const r = dynamicObjects.godRays[i];
      r.rotation.z = -0.34 + Math.sin(t * 0.45 + i) * 0.035;
    }
    if (dynamicObjects.pollenPoints) {
      dynamicObjects.pollenPoints.position.y = Math.sin(t * 0.6) * 0.35;
      dynamicObjects.pollenPoints.position.x = Math.cos(t * 0.35) * 0.45;
    }
    if (dynamicObjects.acornLight && dynamicObjects.acornMesh) {
      dynamicObjects.acornLight.position.set(
        dynamicObjects.acornMesh.position.x,
        dynamicObjects.acornMesh.position.y + 0.55,
        1.1
      );
      dynamicObjects.acornLight.intensity = 1.2 + Math.sin(t * 4.5) * 0.25;
    }
    if (dynamicObjects.burrowLight) {
      dynamicObjects.burrowLight.intensity = 1.55 + Math.sin(t * 7.2) * 0.22;
    }

    // Wind-swaying 3D foliage, drifting valley mist & tumbling meadow leaves
    for (const f of dynamicObjects.foliage) {
      f.mesh.rotation.z = Math.sin(t * 2.0 + f.phase) * f.amp + Math.sin(t * 4.3 + f.phase * 1.7) * (f.amp * 0.35);
    }
    for (const mr of dynamicObjects.mistRibbons) {
      mr.mesh.position.x += dt * mr.speed;
      mr.mesh.position.y = mr.baseY + Math.sin(t * 0.45 + mr.phase) * 0.25;
      if (mr.mesh.position.x > activeLevel.width * SCALE + 10) mr.mesh.position.x = -10;
    }
    for (const lf of dynamicObjects.windLeaves) {
      lf.mesh.position.x += dt * lf.vx;
      lf.mesh.position.y += dt * lf.vy + Math.sin(t * 2.2 + lf.phase) * dt * 0.35;
      lf.mesh.rotation.x += dt * lf.spin;
      lf.mesh.rotation.z += dt * lf.spin * 0.7;
      if (lf.mesh.position.x > activeLevel.width * SCALE + 8 || lf.mesh.position.y < -1) {
        lf.mesh.position.x = -5;
        lf.mesh.position.y = 5 + Math.random() * 9;
      }
    }

    // Critically-damped smooth cinema camera with velocity look-ahead, vertical jump deadzone & speed FOV breathing
    const vxNorm = Math.min(1.2, Math.abs(player.vx) / 315);
    const lookTarget = player.facing * (0.55 + vxNorm * 1.15);
    player.camLookX += (lookTarget - player.camLookX) * (1 - Math.exp(-4.2 * dt));
    player.camShake *= Math.exp(-12 * dt);
    const shakeY = player.camShake > 0.004 ? Math.sin(t * 48) * player.camShake : 0;

    // Gentle vertical deadzone on hops so small jumps never jolt the camera
    if (player.grounded) {
      player.camAnchorY += (renderPxY - player.camAnchorY) * (1 - Math.exp(-8.5 * dt));
    } else if (Math.abs(renderPxY - player.camAnchorY) > 68) {
      player.camAnchorY += (renderPxY - player.camAnchorY) * (1 - Math.exp(-5.0 * dt));
    }

    const camTargetX = targetX + player.camLookX;
    const camTargetY = toWY(player.camAnchorY, activeLevel.height) + 2.25 + shakeY;
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const desiredZ = aspect < 0.85 ? 21.2 : (aspect < 1.15 ? 18.2 : 16.2);
    const desiredFov = player.rolling > 0 ? 47.4 : (43.6 + vxNorm * 1.8);
    if (Math.abs(gameCamera.fov - desiredFov) > 0.03) {
      gameCamera.fov += (desiredFov - gameCamera.fov) * (1 - Math.exp(-7.5 * dt));
      gameCamera.updateProjectionMatrix();
    }
    gameCamera.position.x = smoothDamp(gameCamera.position.x, camTargetX, player, 'camVelX', 0.16, dt);
    gameCamera.position.y = smoothDamp(gameCamera.position.y, camTargetY, player, 'camVelY', 0.20, dt);
    gameCamera.position.z = smoothDamp(gameCamera.position.z, desiredZ, player, 'camVelZ', 0.22, dt);
    gameCamera.lookAt(gameCamera.position.x, gameCamera.position.y - 0.62, 0);

    uiSyncTimer += dt;
    if (uiSyncTimer > 0.25) {
      uiSyncTimer = 0;
      updateQuestUI();
    }

    renderer.render(gameScene, gameCamera);
  } else {
    studioPivot.rotation.y += dt * 0.7 * shaderState.spin;
    orbitControls.update();
    renderer.render(studioScene, studioCamera);
  }
}

// =========================================================================
// 12. BOOTSTRAP
// =========================================================================
window.onload = async () => {
  handleResize();
  await loadAllScultaModels();
  buildStudioCardDeck();
  renderContextBar();
  loadLevel('tutorial-01');
  requestAnimationFrame(animate);
};

