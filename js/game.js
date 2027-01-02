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
    coins: [
      { x: 960, y: 345 }, { x: 1050, y: 295 }, { x: 1160, y: 260 }, { x: 1340, y: 335 }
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
    vines: [{ x: 380, y: 120, length: 180 }],
    acorn: { x: 2020, y: 361 },
    hole: { x: 140, y: 390 },
    checkpoints: [{ x: 1350, y: 390 }],
    coins: [
      { x: 440, y: 285 }, { x: 520, y: 265 }, { x: 920, y: 355 }, { x: 1040, y: 355 },
      { x: 1260, y: 255 }, { x: 1310, y: 220 }, { x: 1520, y: 350 }, { x: 1840, y: 350 }
    ],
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
    id: 'tutorial-04', name: 'Tutorial 04', theme: 'Turbo Roll Sprint',
    width: 1950, height: 560, spawn: { x: 260, y: 400 },
    platforms: [
      { id: 'sprint-start', x: 0, y: 400, w: 680, h: 160, kind: 'grass' },
      { id: 'mid-deck', x: 820, y: 350, w: 360, h: 210, kind: 'grass' },
      { id: 'sky-finish', x: 1360, y: 240, w: 590, h: 320, kind: 'grass' }
    ],
    updrafts: [
      { x: 1190, y: 420, w: 155, h: 270, force: 1680 }
    ],
    boostRings: [
      { x: 745, y: 315, vx: 500, vy: -330 }
    ],
    vines: [],
    acorn: { x: 1760, y: 208 },
    hole: { x: 140, y: 400 },
    checkpoints: [{ x: 990, y: 350 }],
    coins: [
      { x: 430, y: 362 }, { x: 520, y: 362 }, { x: 610, y: 362 },
      { x: 910, y: 312 }, { x: 1080, y: 312 },
      { x: 1265, y: 295 }, { x: 1265, y: 215 },
      { x: 1520, y: 202 }, { x: 1640, y: 202 }
    ],
    jumpTargets: [],
    farmPlots: []
  },
  'stage-05': {
    id: 'stage-05', name: 'Stage 05', theme: 'Cliffside Crossing',
    width: 2400, height: 540, spawn: { x: 290, y: 390 },
    platforms: [
      { id: 'start-cliff', x: 0, y: 390, w: 520, h: 150, kind: 'grass' },
      { id: 'ice-isle', x: 700, y: 390, w: 340, h: 150, kind: 'ice' },
      { id: 'ravine-spring', x: 1040, y: 390, w: 110, h: 150, kind: 'spring' },
      { id: 'sky-bridge', x: 1240, y: 270, w: 340, h: 42, kind: 'wood' },
      { id: 'choco-ledge', x: 1680, y: 340, w: 280, h: 150, kind: 'chocolate' },
      { id: 'summit-cliff', x: 2040, y: 300, w: 340, h: 160, kind: 'grass' }
    ],
    vines: [{ x: 610, y: 120, length: 165 }],
    checkpoints: [{ x: 1350, y: 270 }],
    coins: [
      { x: 560, y: 275 }, { x: 645, y: 260 }, { x: 840, y: 355 },
      { x: 1095, y: 235 }, { x: 1175, y: 195 }, { x: 1450, y: 232 },
      { x: 1790, y: 305 }, { x: 1995, y: 245 }, { x: 2115, y: 262 }
    ],
    acorn: { x: 2210, y: 271 },
    hole: { x: 170, y: 390 },
    jumpTargets: [],
    farmPlots: []
  },
  'stage-06': {
    id: 'stage-06', name: 'Stage 06', theme: 'Windmill Canopy',
    width: 2480, height: 600,
    platforms: [
      { id: 'start-bluff', x: 0, y: 390, w: 460, h: 160, kind: 'grass' },
      { id: 'ferry-1', x: 640, y: 375, w: 230, h: 38, kind: 'wood', move: { axis: 'x', range: 115, speed: 1.45, phase: 0 } },
      { id: 'canopy-hub', x: 980, y: 375, w: 320, h: 175, kind: 'grass' },
      { id: 'lift-spring', x: 1300, y: 375, w: 110, h: 175, kind: 'spring' },
      { id: 'sky-lift', x: 1470, y: 270, w: 190, h: 38, kind: 'wood', move: { axis: 'y', range: 78, speed: 1.65, phase: 0.9 } },
      { id: 'ferry-2', x: 1840, y: 245, w: 215, h: 38, kind: 'wood', move: { axis: 'x', range: 95, speed: 1.6, phase: 2.1 } },
      { id: 'windmill-peak', x: 2120, y: 245, w: 360, h: 215, kind: 'grass' }
    ],
    vines: [{ x: 1750, y: 80, length: 155 }],
    spawn: { x: 140, y: 390 },
    hole: { x: 110, y: 390 },
    acorn: { x: 2330, y: 210 },
    checkpoints: [{ x: 1120, y: 375 }],
    coins: [
      { x: 560, y: 325 }, { x: 680, y: 315 }, { x: 800, y: 325 },
      { x: 1355, y: 255 }, { x: 1355, y: 195 },
      { x: 1565, y: 165 },
      { x: 1790, y: 185 }, { x: 1930, y: 185 },
      { x: 2180, y: 205 }, { x: 2250, y: 205 }
    ],
    jumpTargets: [], farmPlots: []
  },
  'stage-07': {
    id: 'stage-07', name: 'Stage 07', theme: 'Frostbite Spire',
    width: 2560, height: 640,
    platforms: [
      { id: 'frost-start', x: 0, y: 410, w: 420, h: 180, kind: 'grass' },
      { id: 'crumb-1', x: 485, y: 400, w: 155, h: 36, kind: 'wood', crumble: true },
      { id: 'crumb-2', x: 705, y: 385, w: 155, h: 36, kind: 'wood', crumble: true },
      { id: 'glacier-deck', x: 925, y: 385, w: 360, h: 205, kind: 'ice' },
      { id: 'spire-spring', x: 1285, y: 385, w: 110, h: 205, kind: 'spring' },
      { id: 'crumb-3', x: 1475, y: 275, w: 155, h: 36, kind: 'wood', crumble: true },
      { id: 'frost-ferry', x: 1790, y: 255, w: 190, h: 38, kind: 'wood', move: { axis: 'x', range: 105, speed: 1.55, phase: 0.4 } },
      { id: 'spire-summit', x: 2150, y: 245, w: 410, h: 245, kind: 'ice' }
    ],
    vines: [{ x: 1690, y: 75, length: 150 }],
    spawn: { x: 130, y: 410 },
    hole: { x: 105, y: 410 },
    acorn: { x: 2375, y: 210 },
    checkpoints: [{ x: 1060, y: 385 }],
    coins: [
      { x: 560, y: 355 }, { x: 780, y: 340 },
      { x: 1020, y: 345 }, { x: 1140, y: 345 },
      { x: 1340, y: 265 }, { x: 1340, y: 205 },
      { x: 1550, y: 230 },
      { x: 1840, y: 205 },
      { x: 2220, y: 205 }, { x: 2295, y: 205 }
    ],
    jumpTargets: [], farmPlots: []
  },
  'stage-08': {
    id: 'stage-08', name: 'Stage 08', theme: 'Skyward Glade',
    width: 2620, height: 660,
    platforms: [
      { id: 'glade-base', x: 0, y: 460, w: 460, h: 170, kind: 'grass' },
      { id: 'wind-perch-1', x: 640, y: 315, w: 240, h: 42, kind: 'wood' },
      { id: 'glade-crumb', x: 945, y: 315, w: 160, h: 36, kind: 'wood', crumble: true },
      { id: 'glade-hub', x: 1170, y: 325, w: 320, h: 280, kind: 'grass' },
      { id: 'glade-ferry', x: 1680, y: 315, w: 195, h: 38, kind: 'wood', move: { axis: 'x', range: 95, speed: 1.5, phase: 0.3 } },
      { id: 'sky-sanctuary', x: 2150, y: 185, w: 470, h: 320, kind: 'grass' }
    ],
    updrafts: [
      { x: 470, y: 500, w: 155, h: 310, force: 1650 },
      { x: 1945, y: 420, w: 185, h: 340, force: 1780 }
    ],
    vines: [],
    spawn: { x: 130, y: 460 },
    hole: { x: 105, y: 460 },
    acorn: { x: 2410, y: 150 },
    checkpoints: [{ x: 1310, y: 325 }],
    coins: [
      { x: 545, y: 400 }, { x: 545, y: 320 }, { x: 545, y: 245 },
      { x: 760, y: 270 }, { x: 1025, y: 270 },
      { x: 1775, y: 265 },
      { x: 2035, y: 310 }, { x: 2035, y: 220 }, { x: 2035, y: 140 },
      { x: 2265, y: 145 }
    ],
    jumpTargets: [], farmPlots: []
  },
  'stage-09': {
    id: 'stage-09', name: 'Stage 09', theme: 'Starlight Canopy',
    width: 2780, height: 680,
    platforms: [
      { id: 'canopy-base', x: 0, y: 470, w: 430, h: 170, kind: 'grass' },
      { id: 'star-perch-1', x: 740, y: 360, w: 230, h: 40, kind: 'wood' },
      { id: 'canopy-crumb', x: 1030, y: 360, w: 165, h: 36, kind: 'wood', crumble: true },
      { id: 'canopy-hub', x: 1410, y: 275, w: 320, h: 330, kind: 'grass' },
      { id: 'canopy-lift', x: 1850, y: 330, w: 175, h: 38, kind: 'wood', move: { axis: 'y', range: 95, speed: 1.55, phase: 0.4 } },
      { id: 'star-crown', x: 2310, y: 195, w: 470, h: 340, kind: 'grass' }
    ],
    updrafts: [
      { x: 1225, y: 480, w: 165, h: 320, force: 1720 }
    ],
    boostRings: [
      { x: 565, y: 355, vx: 520, vy: -390 },
      { x: 2135, y: 210, vx: 490, vy: -470 }
    ],
    vines: [],
    spawn: { x: 125, y: 470 },
    hole: { x: 100, y: 470 },
    acorn: { x: 2565, y: 160 },
    checkpoints: [{ x: 1555, y: 275 }],
    coins: [
      { x: 475, y: 395 }, { x: 625, y: 320 }, { x: 680, y: 305 },
      { x: 855, y: 315 }, { x: 1110, y: 315 },
      { x: 1305, y: 340 }, { x: 1305, y: 255 },
      { x: 1935, y: 255 },
      { x: 2045, y: 248 }, { x: 2200, y: 185 }, { x: 2260, y: 160 },
      { x: 2435, y: 155 }
    ],
    jumpTargets: [], farmPlots: []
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
    coins: [
      { x: 650, y: 350 }, { x: 785, y: 255 }, { x: 845, y: 215 }, { x: 950, y: 245 }, { x: 1180, y: 245 }
    ],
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

const SCALE_SEMITONES = [0, 2, 4, 7, 9, 12, 14, 16];
const SFX = {
  jump: () => playTone(260, 0.15, 'triangle', 540, 0.16),
  bounce: () => playTone(220, 0.28, 'sine', 780, 0.2),
  bouncePunch: () => {
    playTone(170, 0.09, 'triangle', 110, 0.16);
    setTimeout(() => playTone(230, 0.28, 'sine', 820, 0.22), 38);
  },
  step: (pitch = 1.0) => playTone(125 * pitch + Math.random() * 18, 0.045, 'triangle', 75, 0.042),
  land: (impact = 0.5) => playTone(115 + impact * 25, 0.09, 'sine', 48, 0.07 + impact * 0.08),
  combo: (comboCount) => {
    const idx = Math.min(SCALE_SEMITONES.length - 1, Math.max(0, comboCount - 1));
    const f = 523.25 * Math.pow(2, SCALE_SEMITONES[idx] / 12);
    playTone(f, 0.13, 'triangle', f * 1.18, 0.15);
    if (comboCount >= 2) {
      setTimeout(() => playTone(f * 1.25, 0.16, 'sine', f * 1.5, 0.12), 55);
    }
  },
  acorn: () => { playTone(587, 0.12, 'triangle', 880, 0.16); setTimeout(() => playTone(880, 0.18, 'triangle', 1174, 0.16), 90); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => playTone(f, 0.22, 'triangle', f * 1.02, 0.16), i * 85)),
  shaman: () => playTone(440, 0.2, 'sine', 660, 0.14),
  emote: () => playTone(520, 0.11, 'sine', 720, 0.12),
  plant: () => playTone(340, 0.15, 'triangle', 520, 0.14),
  checkpoint: () => {
    playTone(523.25, 0.13, 'triangle', 659.25, 0.16);
    setTimeout(() => playTone(659.25, 0.14, 'triangle', 783.99, 0.15), 75);
    setTimeout(() => playTone(783.99, 0.22, 'sine', 1046.5, 0.15), 150);
  },
  boost: () => {
    playTone(587.33, 0.10, 'triangle', 880.0, 0.18);
    setTimeout(() => playTone(880.0, 0.13, 'sine', 1318.5, 0.16), 55);
  }
};

// v30: Guarded Android/mobile micro-haptic tactile feedback (silent when muted or unsupported)
function triggerHaptic(pattern) {
  if (sfxMuted) return;
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try { navigator.vibrate(pattern); } catch (_) {}
  }
}

// ===== v21: Inline SVG Badges, Par Times, Records, Combo & Pooled Floating Popups =====
const STAR_SVG_EMPTY = '<svg class="victory-star" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';
const STAR_SVG_FULL  = '<svg class="victory-star earned" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';
const POPUP_ICO_PLUS = '<svg class="ui-ico" style="width:13px;height:13px" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg>';

const LEVEL_PAR_TIMES = {
  'tutorial-01': [14, 24],
  'tutorial-02': [22, 36],
  'tutorial-03': [16, 28],
  'tutorial-04': [12, 22],
  'stage-05':    [24, 38],
  'stage-06':    [28, 44],
  'stage-07':    [29, 45],
  'stage-08':    [30, 48],
  'stage-09':    [32, 50],
  'home':        [25, 45]
};
const RECORDS_KEY = 'animalia3d_v21_records';
let levelTime = 0;
let lastTimerStr = '';
let questDirty = true;
const comboState = { count: 0, maxCount: 1, timer: 0, windowSec: 3.2 };

function loadRecords() {
  try { return JSON.parse(localStorage.getItem(RECORDS_KEY) || '{}'); }
  catch (_) { return {}; }
}
function saveRecord(levelId, timeSec, stars) {
  const recs = loadRecords();
  const prev = recs[levelId];
  const isNewBest = !prev || timeSec < prev.bestTime;
  recs[levelId] = {
    bestTime: isNewBest ? timeSec : prev.bestTime,
    bestStars: prev ? Math.max(prev.bestStars, stars) : stars
  };
  try { localStorage.setItem(RECORDS_KEY, JSON.stringify(recs)); } catch (_) {}
  return { isNewBest, bestTime: recs[levelId].bestTime };
}
function formatTime(sec) {
  const sSec = Math.max(0, sec);
  const mins = Math.floor(sSec / 60);
  const rem = sSec - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

const POPUP_POOL_SIZE = 10;
const popupPool = [];
let popupCursor = 0;
const _projVec = new THREE.Vector3();

function initPopupPool() {
  const layer = document.getElementById('fx-popup-layer');
  if (!layer || popupPool.length) return;
  for (let i = 0; i < POPUP_POOL_SIZE; i++) {
    const el = document.createElement('div');
    el.className = 'fx-popup';
    layer.appendChild(el);
    popupPool.push({ el, wx: 0, wy: 0, vy: 1.5, life: 0, maxLife: 0.9, active: false });
  }
}

function clearPopups() {
  for (let i = 0; i < popupPool.length; i++) {
    popupPool[i].active = false;
    popupPool[i].el.style.opacity = '0';
  }
}

function spawnPopup(wx, wy, label, kind = '', customIco = '') {
  if (!popupPool.length) initPopupPool();
  if (!popupPool.length) return;
  const p = popupPool[popupCursor];
  popupCursor = (popupCursor + 1) % POPUP_POOL_SIZE;
  p.wx = wx; p.wy = wy; p.vy = 1.65;
  p.maxLife = kind === 'combo' ? 1.05 : 0.85;
  p.life = p.maxLife;
  p.active = true;
  p.el.className = 'fx-popup' + (kind ? ' ' + kind : '');
  p.el.innerHTML = `${customIco || POPUP_ICO_PLUS}<span>${label}</span>`;
  p.el.style.opacity = '1';
}

function updatePopups(dt) {
  const halfW = window.innerWidth * 0.5;
  const halfH = window.innerHeight * 0.5;
  for (let i = 0; i < popupPool.length; i++) {
    const p = popupPool[i];
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) {
      p.active = false;
      p.el.style.opacity = '0';
      continue;
    }
    p.wy += p.vy * dt;
    p.vy *= Math.exp(-2.8 * dt);
    _projVec.set(p.wx, p.wy, 0).project(gameCamera);
    const sx = (_projVec.x * halfW) + halfW;
    const sy = (-_projVec.y * halfH) + halfH;
    const prog = 1 - p.life / p.maxLife;
    const sc = prog < 0.16 ? 0.72 + (prog / 0.16) * 0.42 : 1.14 - (prog - 0.16) * 0.24;
    p.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%) scale(${sc.toFixed(3)})`;
    p.el.style.opacity = (p.life < 0.28 ? p.life / 0.28 : 1).toFixed(2);
  }
}

function registerComboCollect(wx, wy, baseCoins, labelText) {
  comboState.count = comboState.timer > 0 ? comboState.count + 1 : 1;
  comboState.timer = comboState.windowSec;
  if (comboState.count > comboState.maxCount) comboState.maxCount = comboState.count;
  const bonusCoins = baseCoins + (comboState.count >= 2 ? comboState.count - 1 : 0);
  acornCoins += bonusCoins;
  SFX.combo(comboState.count);
  const text = comboState.count >= 2 ? `Combo x${comboState.count} (+${bonusCoins})` : (labelText || `+${bonusCoins}`);
  spawnPopup(wx, wy, text, comboState.count >= 2 ? 'combo' : '');
  questDirty = true;
}

// =========================================================================
// 3. THREE.JS + THREE-NODE PROCEDURAL SHADER ENGINE
// =========================================================================
// (renderer, gameScene, studioScene & isMobileViewport initialized in js/textures.js)
// v40: Graceful WebGL context loss & recovery guard for mobile browsers
let webglContextLost = false;
if (typeof renderer !== 'undefined' && renderer && renderer.domElement) {
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    webglContextLost = true;
  }, false);
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    webglContextLost = false;
    if (renderer.shadowMap) renderer.shadowMap.needsUpdate = true;
    if (typeof lastTime !== 'undefined') lastTime = performance.now();
    if (typeof physicsAcc !== 'undefined') physicsAcc = 0;
    if (typeof handleResize === 'function') handleResize();
    if (typeof applyNodeGraphParams === 'function') applyNodeGraphParams();
  }, false);
}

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
      const _cn = (child.name || '').toLowerCase();
      const _tinyFace = _cn.includes('sclera') || _cn.includes('iris') || _cn.startsWith('eye_') || _cn.includes('sparkle') || _cn.includes('brow') || _cn.includes('nose') || _cn.includes('blush');
      child.castShadow = !_tinyFace;
      child.receiveShadow = !_tinyFace;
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

async function loadAllScultaModels(onProgress) {
  const modelIds = ['acorn', 'bunny', 'burrow', 'cat', 'fox', 'hamster', 'trampoline'];
  let loadedCount = 0;
  if (onProgress) onProgress(8, 'Loading 3D Sculta models...');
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
    } finally {
      loadedCount++;
      if (onProgress) {
        const pct = Math.round(12 + (loadedCount / modelIds.length) * 70);
        onProgress(pct, `Loaded 3D model ${loadedCount}/${modelIds.length} (${id})...`);
      }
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
let gameScreen = 'loading'; // 'loading' | 'menu' | 'play'
let raceCountdown = { active: false, timer: 0, lastBeat: 0, goWindow: 0, rocketUsed: false, queuedRocket: false };
let selectedHeroId = 'hamster';
let studioModelId = 'hamster';
let currentLevelId = 'tutorial-01';
const SHOP_KEY = 'animalia3d_shop_v1';
const SHOP_CATALOG = [
  { id: 'band-emerald', cat: 'bands', name: 'Meadow Emerald', desc: 'Classic forest headband & gold ribbons', price: 0, primary: '#16a34a', accent: '#f59e0b' },
  { id: 'band-gold', cat: 'bands', name: 'Sunset Gold', desc: 'Sunlit amber racer headband & cream tails', price: 40, primary: '#f59e0b', accent: '#fef08a' },
  { id: 'band-cobalt', cat: 'bands', name: 'Royal Cobalt', desc: 'Aero sky-blue headband & cyan ribbons', price: 65, primary: '#0284c7', accent: '#38bdf8' },
  { id: 'band-crimson', cat: 'bands', name: 'Crimson Flame', desc: 'Champion red headband & golden trim', price: 90, primary: '#dc2626', accent: '#fbbf24' },
  { id: 'trail-meadow', cat: 'trails', name: 'Meadow Dust', desc: 'Warm natural meadow sprint puffs', price: 0, color: 0xfde68a, hex: '#fde68a' },
  { id: 'trail-gold', cat: 'trails', name: 'Golden Sparkles', desc: 'Shimmering golden acorn dash sparkles', price: 50, color: 0xfacc15, hex: '#facc15' },
  { id: 'trail-cyan', cat: 'trails', name: 'Wind Cyan Streaks', desc: 'High-velocity aero wind-jet mist', price: 75, color: 0x38bdf8, hex: '#38bdf8' },
  { id: 'trail-star', cat: 'trails', name: 'Starlight Petals', desc: 'Violet-pink twilight bloom sparks', price: 100, color: 0xf472b6, hex: '#f472b6' },
  { id: 'gear-boots', cat: 'gear', name: 'Sprint Boots', desc: '+6% top running & roll speed on all stages', price: 80, hex: '#22c55e' },
  { id: 'gear-scarf', cat: 'gear', name: 'Feather Scarf', desc: '+5% jump height & smoother air control', price: 95, hex: '#38bdf8' },
  { id: 'gear-magnet', cat: 'gear', name: 'Acorn Magnet', desc: '+40% coin pickup radius while racing', price: 110, hex: '#f59e0b' }
];
function loadShopState() {
  try {
    const raw = JSON.parse(localStorage.getItem(SHOP_KEY) || '{}');
    const owned = Array.isArray(raw.owned) ? raw.owned : ['band-emerald', 'trail-meadow'];
    if (!owned.includes('band-emerald')) owned.push('band-emerald');
    if (!owned.includes('trail-meadow')) owned.push('trail-meadow');
    return {
      coins: typeof raw.coins === 'number' ? raw.coins : 0,
      owned,
      equippedBand: raw.equippedBand || 'band-emerald',
      equippedTrail: raw.equippedTrail || 'trail-meadow'
    };
  } catch (e) {
    return { coins: 0, owned: ['band-emerald', 'trail-meadow'], equippedBand: 'band-emerald', equippedTrail: 'trail-meadow' };
  }
}
const shopState = loadShopState();
let acornCoins = shopState.coins;
function saveShopState() {
  shopState.coins = acornCoins;
  try { localStorage.setItem(SHOP_KEY, JSON.stringify(shopState)); } catch (e) {}
}
function getEquippedBandColors() {
  const it = SHOP_CATALOG.find(x => x.id === shopState.equippedBand) || SHOP_CATALOG[0];
  return { primary: it.primary || '#16a34a', accent: it.accent || '#f59e0b' };
}
function getEquippedTrailColor() {
  const it = SHOP_CATALOG.find(x => x.id === shopState.equippedTrail);
  return (it && it.color) ? it.color : 0xfde68a;
}
function getShopPerks() {
  return {
    speedMul: shopState.owned.includes('gear-boots') ? 1.06 : 1.0,
    jumpMul: shopState.owned.includes('gear-scarf') ? 1.05 : 1.0,
    coinRadius: shopState.owned.includes('gear-magnet') ? 62 : 44
  };
}
let shamanMode = false;
let selectedSpell = 'wood'; // 'wood' | 'ice' | 'spring' | 'crate'

const worldGroup = new THREE.Group();
gameScene.add(worldGroup);

const _tmpObj3D = new THREE.Object3D();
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
  mistRibbonsIM: null,
  windLeaves: [],
  windLeavesIM: null,
  cloudsIM: null,
  firefliesIM: null,
  fireflies: [],
  pollenPoints: null,
  sunGlow: null,
  heroShadow: null,
  acornShadow: null,
  butterfliesIM: null,
  butterflies: [],
  birdsIM: null,
  birds: [],
  ridgeMeshes: [],
  fgReedsIM: null,
  fgReeds: [],
  dandelionIM: null,
  dandelions: [],
  starfieldIM: null,
  stars: [],
  trampolines: [],
  checkpoints: [],
  movingPlatforms: [],
  crumblePlatforms: [],
  updrafts: [],
  updraftRingsIM: null,
  updraftStreamsIM: null,
  updraftParticlesIM: null,
  updraftFans: [],
  rival: null,
  boostRings: [],
  boostRingsIM: null,
  coinsIM: null,
  coins: [],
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
  wallCoyoteTimer: 0,
  wallCoyoteDir: 0,
  skidDustTimer: 0,
  rollBufferTimer: 0,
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
  squashYVel: 0,
  jumpCutAllowed: false,
  jumpHoldTime: 0,
  jumpHoldMax: 0.26,
  jumpMeterVal: 0,
  prevVx: 0,
  accelX: 0,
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
  vineLaunchTimer: 0,
  vineGraceTimer: 0,
  vineGrabLock: false,
  plantTimer: 0,
  vineVel: 0,
  walkLeftSec: 0,
  walkRightSec: 0,
  landedMarkers: new Set(),
  touchedSurfaces: new Set(),
  usedVine: false,
  wallJumped: false,
  onPlatform: null,
  rodeMover: false,
  triggeredCrumble: false,
  usedUpdraft: false,
  usedBoostRing: false,
  plantedCount: 0,
  levelComplete: false,
  emoteTimer: 0,
  emoteType: 'happy',
  chimneySmokeTimer: 0,
  parts: {}
};

// v21 Zero-allocation 2-draw-call InstancedMesh particle system (dustIM + fxIM)
const DUST_POOL_SIZE = isMobileViewport() ? 48 : 64;
const FX_POOL_SIZE   = isMobileViewport() ? 32 : 48;
const _pDummyMat  = new THREE.Matrix4();
const _pDummyPos  = new THREE.Vector3();
const _pDummyQuat = new THREE.Quaternion();
const _pDummyScl  = new THREE.Vector3();
const _pDummyEul  = new THREE.Euler();
const _pDummyCol  = new THREE.Color();

// Shared pebble geometry/material (hoisted to prevent per-pebble GPU bloat)
const sharedPebbleGeo = new THREE.DodecahedronGeometry(0.15, 1);
const sharedPebbleMat = new THREE.MeshLambertMaterial({ color: '#86827a' });
sharedPebbleMat.userData.shared = true;
const sharedCliffRockGeo = new THREE.DodecahedronGeometry(0.52, 0);
const sharedCliffRockMat = new THREE.MeshStandardMaterial({ color: '#8a7a68', roughness: 0.96, metalness: 0.02, flatShading: true });
sharedCliffRockMat.userData.shared = true;
// v1.0.61: Hoisted shared materials & scratch math objects (cuts duplicate shader programs & GC churn)
const sharedIceCliffMat = new THREE.MeshStandardMaterial({ color: 0xa5e4ff, flatShading: true, roughness: 0.25, metalness: 0.22 });
sharedIceCliffMat.userData.shared = true;
const sharedChocCliffMat = new THREE.MeshStandardMaterial({ color: 0x5c341f, flatShading: true, roughness: 0.85 });
sharedChocCliffMat.userData.shared = true;
const sharedRailMat = new THREE.MeshStandardMaterial({ color: 0xb48332, metalness: 0.62, roughness: 0.34 });
sharedRailMat.userData.shared = true;
const sharedBurrowPostMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.82 });
sharedBurrowPostMat.userData.shared = true;
const sharedBurrowFinialMat = new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.28, metalness: 0.8 });
sharedBurrowFinialMat.userData.shared = true;
const sharedBurrowFlagMatL = new THREE.MeshStandardMaterial({ color: '#10b981', emissive: '#065f46', emissiveIntensity: 0.18, roughness: 0.48, side: THREE.DoubleSide });
sharedBurrowFlagMatL.userData.shared = true;
const sharedBurrowFlagMatR = new THREE.MeshStandardMaterial({ color: '#f59e0b', emissive: '#92400e', emissiveIntensity: 0.18, roughness: 0.48, side: THREE.DoubleSide });
sharedBurrowFlagMatR.userData.shared = true;
// v64: Hoisted shared geometries & festive bunting materials for Burrow Finish-Line Arch & Acorn Sparkle Beacon
const sharedBurrowPostGeo = new THREE.CylinderGeometry(0.065, 0.085, 2.35, 8);
sharedBurrowPostGeo.userData.shared = true;
const sharedBurrowFinialGeo = new THREE.SphereGeometry(0.12, 10, 10);
sharedBurrowFinialGeo.userData.shared = true;
const sharedBurrowFlagGeo = new THREE.PlaneGeometry(0.76, 0.44, 4, 1);
sharedBurrowFlagGeo.userData.shared = true;
const sharedBurrowBuntingGeo = new THREE.ConeGeometry(0.135, 0.28, 3);
sharedBurrowBuntingGeo.rotateX(Math.PI);
sharedBurrowBuntingGeo.translate(0, -0.14, 0);
sharedBurrowBuntingGeo.userData.shared = true;
const sharedBurrowRopeGeo = new THREE.TubeGeometry(
  new THREE.QuadraticBezierCurve3(new THREE.Vector3(-1.55, 0, 0), new THREE.Vector3(0, -0.26, 0), new THREE.Vector3(1.55, 0, 0)),
  16, 0.022, 6, false
);
sharedBurrowRopeGeo.userData.shared = true;
const sharedBurrowRopeMat = new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.78 });
sharedBurrowRopeMat.userData.shared = true;
const sharedBurrowBuntingMats = [
  sharedBurrowFlagMatR,
  sharedBurrowFlagMatL,
  new THREE.MeshStandardMaterial({ color: '#ef4444', emissive: '#7f1d1d', emissiveIntensity: 0.18, roughness: 0.48, side: THREE.DoubleSide }),
  new THREE.MeshStandardMaterial({ color: '#fef3c7', emissive: '#78350f', emissiveIntensity: 0.10, roughness: 0.52, side: THREE.DoubleSide })
];
sharedBurrowBuntingMats.forEach((m) => { m.userData.shared = true; });
const sharedAcornHaloGeo = new THREE.TorusGeometry(0.62, 0.032, 8, 28);
sharedAcornHaloGeo.userData.shared = true;
const sharedAcornInnerHaloGeo = new THREE.TorusGeometry(0.46, 0.020, 6, 24);
sharedAcornInnerHaloGeo.userData.shared = true;
const sharedAcornSparkleGeo = new THREE.OctahedronGeometry(0.068, 0);
sharedAcornSparkleGeo.userData.shared = true;
const sharedAcornHaloMat = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.74 });
sharedAcornHaloMat.userData.shared = true;
const sharedAcornInnerHaloMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.58 });
sharedAcornInnerHaloMat.userData.shared = true;
const sharedAcornSparkleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
sharedAcornSparkleMat.userData.shared = true;
// v65: Register all hoisted Burrow Arch, Acorn Beacon & Rival Marker geometries in SHARED_GEOS so disposeObjectTree never disposes them across stage reloads
const sharedRivalMarkerGeo = new THREE.OctahedronGeometry(0.15, 0);
const sharedRivalMarkerMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
sharedRivalMarkerMat.userData.shared = true;
// v68: Hoisted golden Checkpoint Lantern Aura Ring (registered in SHARED_GEOS)
const sharedCpHaloGeo = new THREE.TorusGeometry(0.32, 0.022, 6, 20);
const sharedCpHaloMat = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.72 });
sharedCpHaloMat.userData.shared = true;
// v69: Hoisted contact shadow disc geometries & materials (zero per-stage reallocation)
const sharedAcornShadowGeo = new THREE.PlaneGeometry(1.15, 0.58);
const sharedHeroShadowGeo = new THREE.PlaneGeometry(1.38, 0.68);
const sharedRivalShadowGeo = new THREE.PlaneGeometry(1.30, 0.64);
const sharedAcornShadowMat = new THREE.MeshBasicMaterial({ map: PROC_TEX.shadowDisc, transparent: true, opacity: 0.36, depthWrite: false });
const sharedHeroShadowMat = new THREE.MeshBasicMaterial({ map: PROC_TEX.shadowDisc, transparent: true, opacity: 0.52, depthWrite: false });
const sharedRivalShadowMat = new THREE.MeshBasicMaterial({ map: PROC_TEX.shadowDisc, transparent: true, opacity: 0.44, depthWrite: false });
[sharedAcornShadowMat, sharedHeroShadowMat, sharedRivalShadowMat].forEach((m) => { m.userData.shared = true; });
[
  sharedBurrowPostGeo, sharedBurrowFinialGeo, sharedBurrowFlagGeo,
  sharedBurrowBuntingGeo, sharedBurrowRopeGeo,
  sharedAcornHaloGeo, sharedAcornInnerHaloGeo, sharedAcornSparkleGeo,
  sharedRivalMarkerGeo, sharedCpHaloGeo,
  sharedAcornShadowGeo, sharedHeroShadowGeo, sharedRivalShadowGeo
].forEach((g) => { SHARED_GEOS.add(g); });

// v65: Lazy-cached, dirty-checked HUD DOM helper to eliminate ~480+ per-second getElementById & style thrashing
const HUD_DOM = {
  _els: {},
  _state: { rankFirst: null, pPct: '', rPct: '', fPct: '', legTxt: '', jPct: -1, jMax: null },
  get(id) {
    let el = this._els[id];
    if (!el) { el = document.getElementById(id); if (el) this._els[id] = el; }
    return el;
  }
};
const _cliffM = new THREE.Matrix4(), _cliffP = new THREE.Vector3(), _cliffQ = new THREE.Quaternion(), _cliffS = new THREE.Vector3(), _cliffE = new THREE.Euler(), _cliffC = new THREE.Color();
// v37: Shared 5-petal stylized wildflower blossom geometry & wind-swayed material
const sharedFlowerGeo = (() => {
  const g = new THREE.BufferGeometry();
  const verts = [];
  const petals = 5;
  for (let i = 0; i < petals; i++) {
    const a0 = (i / petals) * Math.PI * 2;
    const a1 = a0 + 0.42;
    const a2 = a0 - 0.42;
    const rOuter = 0.145;
    const rSide = 0.075;
    verts.push(
      0, 0.02, 0,
      Math.cos(a2) * rSide, 0.045, Math.sin(a2) * rSide,
      Math.cos(a0) * rOuter, 0.065, Math.sin(a0) * rOuter,
      0, 0.02, 0,
      Math.cos(a0) * rOuter, 0.065, Math.sin(a0) * rOuter,
      Math.cos(a1) * rSide, 0.045, Math.sin(a1) * rSide
    );
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.computeVertexNormals();
  return g;
})();
const sharedFlowerMat = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide });
sharedFlowerMat.userData.shared = true;
sharedFlowerMat.onBeforeCompile = function (shader) {
  shader.uniforms.uWindTime = skyUniforms.uTime;
  shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader;
  shader.vertexShader = shader.vertexShader.replace(
    '#include <begin_vertex>',
    `#include <begin_vertex>
    float _fPhase = 0.0;
    #ifdef USE_INSTANCING
      _fPhase = instanceMatrix[3][0] * 0.55 + instanceMatrix[3][2] * 0.9;
    #endif
    transformed.x += sin(uWindTime * 2.1 + _fPhase) * 0.032;
    transformed.y += cos(uWindTime * 1.7 + _fPhase * 1.3) * 0.012;`
  );
};
// v40: Hoisted shared platform grass-card shader material & trim geometries (avoids per-platform shader recompiles)
const sharedGrassCardGeo = new THREE.PlaneGeometry(0.76, 0.54);
const sharedGrassCardMat = new THREE.MeshLambertMaterial({
  map: PROC_TEX.grassCard, alphaTest: 0.34, side: THREE.DoubleSide
});
sharedGrassCardMat.userData.shared = true;
sharedGrassCardMat.onBeforeCompile = function (shader) {
  shader.uniforms.uWindTime = skyUniforms.uTime;
  shader.vertexShader = 'uniform float uWindTime;\n' + shader.vertexShader;
  shader.vertexShader = shader.vertexShader.replace(
    '#include <begin_vertex>',
    `#include <begin_vertex>
    float _tip = clamp((transformed.y + 0.27) / 0.54, 0.0, 1.0);
    _tip = _tip * _tip;
    float _instPhase = 0.0;
    #ifdef USE_INSTANCING
      _instPhase = instanceMatrix[3][0] * 0.45 + instanceMatrix[3][2] * 0.85;
    #endif
    float _sway = sin(uWindTime * 1.9 + _instPhase) * 0.065
                + sin(uWindTime * 3.7 + _instPhase * 1.6) * 0.022;
    transformed.x += _sway * _tip;`
  );
};
const sharedBeamMat = new THREE.MeshStandardMaterial({ color: 0x6d4728, roughness: 0.88 });
sharedBeamMat.userData.shared = true;
// v73: Shared crumble-seam, moving-ferry beacon, and cached platform-cap materials (zero per-platform shader churn)
const sharedCrumbleCrackMat = new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.96 });
sharedCrumbleCrackMat.userData.shared = true;
const sharedMoveBeaconMat = new THREE.MeshStandardMaterial({
  color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.78, roughness: 0.25
});
sharedMoveBeaconMat.userData.shared = true;
const _sharedCapMatCache = {};
function getSharedPlatformCapMat(kind) {
  const key = kind || 'default';
  if (_sharedCapMatCache[key]) return _sharedCapMatCache[key];
  const capColorMap = {
    ice: 0xe6f7ff,
    chocolate: 0x4b2615,
    wood: 0xc59a6a,
    spring: 0x6b21a8,
    wall: 0x9c8f86
  };
  const m = new THREE.MeshStandardMaterial({
    color: capColorMap[kind] || 0xd6c7b2,
    roughness: kind === 'ice' ? 0.22 : (kind === 'chocolate' ? 0.35 : 0.78),
    metalness: kind === 'ice' ? 0.28 : (kind === 'spring' ? 0.22 : 0.04)
  });
  m.userData.shared = true;
  _sharedCapMatCache[key] = m;
  return m;
}
const sharedBoltGeo = new THREE.SphereGeometry(0.065, 6, 5);
const sharedBoltMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.65, roughness: 0.35 });
sharedBoltMat.userData.shared = true;
const sharedDripGeo = new THREE.SphereGeometry(0.22, 8, 6);
// v41: Shared faceted glacier crystal/icicle geometry & translucent frost material for ice platforms
const sharedIceCrystalGeo = new THREE.ConeGeometry(0.11, 0.36, 5);
const sharedIceCrystalMat = new THREE.MeshStandardMaterial({
  color: '#e0f2fe', emissive: '#38bdf8', emissiveIntensity: 0.22,
  roughness: 0.14, metalness: 0.25, transparent: true, opacity: 0.86, flatShading: true
});
sharedIceCrystalMat.userData.shared = true;
// v44: Shared updraft, coin, and checkpoint resources for O(1) instanced draw calls & zero reload churn
const sharedUpdraftColGeo = new THREE.CylinderGeometry(0.42, 0.34, 1.0, 12, 1, true);
// v54: Swirling rising wind-ribbon updrafts (replaces solid glass cylinder with airy wind gusts)
const sharedUpdraftColMat = new THREE.MeshBasicMaterial({
  color: 0xe0f2fe, transparent: true, opacity: 0.38,
  side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending
});
sharedUpdraftColMat.userData.shared = true;
const sharedUpdraftStreamGeo = new THREE.PlaneGeometry(0.11, 1.35, 1, 5);
{
  const sp = sharedUpdraftStreamGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const py = sp.getY(i);
    sp.setX(i, sp.getX(i) + Math.sin(py * 2.6) * 0.12);
    sp.setZ(i, Math.cos(py * 2.6) * 0.06);
  }
  sharedUpdraftStreamGeo.computeVertexNormals();
}
const sharedUpdraftRingGeo = new THREE.TorusGeometry(0.34, 0.022, 6, 20);
const sharedUpdraftRingMat = new THREE.MeshBasicMaterial({
  color: 0xf0f9ff, transparent: true, opacity: 0.36,
  depthWrite: false, blending: THREE.AdditiveBlending
});
sharedUpdraftRingMat.userData.shared = true;

// v54: Acorn-emblem stamped 3D Meadow Coin texture
function createAcornCoinTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  const cx = 128, cy = 128;
  const g = ctx.createRadialGradient(cx - 28, cy - 28, 12, cx, cy, 124);
  g.addColorStop(0, '#fef08a');
  g.addColorStop(0.65, '#f59e0b');
  g.addColorStop(1, '#b45309');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(cx, cy, 124, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#92400e'; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.arc(cx, cy, 108, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#fef9c3'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(cx, cy, 100, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#78350f';
  ctx.fillRect(cx - 7, 54, 14, 22);
  ctx.fillStyle = '#92400e';
  ctx.beginPath();
  ctx.ellipse(cx, 96, 52, 26, 0, Math.PI, 0, false);
  ctx.lineTo(cx + 52, 108);
  ctx.quadraticCurveTo(cx, 120, cx - 52, 108);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#d97706'; ctx.lineWidth = 3;
  for (let x = -32; x <= 32; x += 16) {
    ctx.beginPath(); ctx.moveTo(cx + x, 78); ctx.lineTo(cx + x + 10, 106); ctx.stroke();
  }
  ctx.fillStyle = '#b45309';
  ctx.beginPath();
  ctx.moveTo(cx - 42, 110);
  ctx.bezierCurveTo(cx - 42, 168, cx - 14, 194, cx, 202);
  ctx.bezierCurveTo(cx + 14, 194, cx + 42, 168, cx + 42, 110);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(254, 249, 195, 0.55)';
  ctx.beginPath(); ctx.ellipse(cx - 16, 142, 9, 22, -0.2, 0, Math.PI * 2); ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}
const sharedCoinFaceTex = createAcornCoinTexture();
const sharedCoinGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.068, 16);
sharedCoinGeo.rotateX(Math.PI * 0.5);
const sharedCoinMat = new THREE.MeshStandardMaterial({
  color: '#fde047', map: sharedCoinFaceTex, bumpMap: sharedCoinFaceTex, bumpScale: 0.025,
  emissive: '#d97706', emissiveIntensity: 0.28,
  metalness: 0.65, roughness: 0.26
});
sharedCoinMat.userData.shared = true;
const sharedCpPostMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.85, metalness: 0.05 });
sharedCpPostMat.userData.shared = true;
const sharedCpIronMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.65 });
sharedCpIronMat.userData.shared = true;
// v45: Shared woodland toadstool mushroom geometries & mood-reactive cap material
const sharedMushroomStemGeo = new THREE.CylinderGeometry(0.032, 0.046, 0.16, 6);
sharedMushroomStemGeo.translate(0, 0.08, 0);
const sharedMushroomCapGeo = new THREE.SphereGeometry(0.115, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.56);
sharedMushroomCapGeo.scale(1.12, 0.78, 1.12);
const sharedMushroomStemMat = new THREE.MeshStandardMaterial({ color: '#f5efe6', roughness: 0.90 });
sharedMushroomStemMat.userData.shared = true;
const sharedMushroomCapMat = new THREE.MeshStandardMaterial({
  color: '#ffffff', emissive: '#fef08a', emissiveIntensity: 0.04,
  roughness: 0.62, metalness: 0.04
});
sharedMushroomCapMat.userData.shared = true;
// v53: Distinct Aerodynamic Cyan-Cobalt Wind-Jet Booster Gate (hoisted shared geometries & materials; zero gold/coin look)
const sharedBoostRingGeo = new THREE.TorusGeometry(0.74, 0.068, 8, 8);
const sharedBoostInnerGeo = new THREE.TorusGeometry(0.60, 0.038, 8, 24);
const sharedBoostFinGeo = new THREE.BoxGeometry(0.14, 0.34, 0.16);
const sharedBoostArrowGeo = new THREE.ConeGeometry(0.20, 0.42, 4);
const sharedBoostFrameMat = new THREE.MeshStandardMaterial({
  color: '#1e293b', emissive: '#0284c7', emissiveIntensity: 0.25,
  metalness: 0.72, roughness: 0.28
});
sharedBoostFrameMat.userData.shared = true;
const sharedBoostRingMat = new THREE.MeshStandardMaterial({
  color: '#38bdf8', emissive: '#22d3ee', emissiveIntensity: 0.92,
  metalness: 0.35, roughness: 0.18
});
sharedBoostRingMat.userData.shared = true;
const sharedBoostArrowMat = new THREE.MeshStandardMaterial({
  color: '#e0f2fe', emissive: '#38bdf8', emissiveIntensity: 1.05,
  metalness: 0.20, roughness: 0.15
});
sharedBoostArrowMat.userData.shared = true;
// v49: Hoist checkpoint lantern, jump-marker & farm-plot geometries/materials to eliminate reload GPU churn
const sharedCpBaseGeo = new THREE.CylinderGeometry(0.24, 0.30, 0.16, 8);
const sharedCpPostGeo = new THREE.CylinderGeometry(0.065, 0.085, 1.85, 8);
const sharedCpArmGeo = new THREE.BoxGeometry(0.56, 0.075, 0.075);
const sharedCpBraceGeo = new THREE.BoxGeometry(0.32, 0.055, 0.055);
const sharedCpChainGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.18, 6);
const sharedCpCapGeo = new THREE.ConeGeometry(0.21, 0.14, 6);
const sharedCpGlassGeo = new THREE.CylinderGeometry(0.145, 0.125, 0.30, 6);
const sharedCpBottomGeo = new THREE.CylinderGeometry(0.16, 0.12, 0.07, 6);
const sharedMarkerOuterGeo = new THREE.TorusGeometry(0.70, 0.085, 12, 32);
const sharedMarkerOuterMat = new THREE.MeshStandardMaterial({ color: '#fbbf24', emissive: '#f59e0b', emissiveIntensity: 0.48, metalness: 0.4, roughness: 0.3 });
sharedMarkerOuterMat.userData.shared = true;
const sharedMarkerInnerGeo = new THREE.TorusGeometry(0.42, 0.045, 10, 24);
const sharedMarkerInnerMat = new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#fbbf24', emissiveIntensity: 0.65 });
sharedMarkerInnerMat.userData.shared = true;
const sharedMarkerBeaconGeo = new THREE.CylinderGeometry(0.46, 0.62, 1.35, 16, 1, true);
const sharedMarkerBeaconMat = new THREE.MeshBasicMaterial({ color: '#fde68a', transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
sharedMarkerBeaconMat.userData.shared = true;
const sharedFarmSoilGeo = new THREE.SphereGeometry(0.66, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
const sharedFarmSoilMat = new THREE.MeshStandardMaterial({ color: '#6b3a1e', roughness: 0.94 });
sharedFarmSoilMat.userData.shared = true;
const sharedFarmRimGeo = new THREE.TorusGeometry(0.68, 0.09, 8, 20);
const sharedFarmRimMat = new THREE.MeshStandardMaterial({ color: '#8b5e34', roughness: 0.88 });
sharedFarmRimMat.userData.shared = true;
// v50: Shared faceted starlight crystal geometry & additive twinkle material (1-draw-call starfield)
const sharedStarGeo = new THREE.OctahedronGeometry(0.14, 0);
const sharedStarMat = new THREE.MeshBasicMaterial({
  color: '#ffffff', transparent: true, opacity: 0.88,
  depthWrite: false, blending: THREE.AdditiveBlending, fog: false
});
sharedStarMat.userData.shared = true;
const SHARED_GEOS = new Set([sharedPebbleGeo, sharedCliffRockGeo, sharedFlowerGeo, sharedGrassCardGeo, sharedBoltGeo, sharedDripGeo, sharedIceCrystalGeo, sharedUpdraftColGeo, sharedUpdraftStreamGeo, sharedUpdraftRingGeo, sharedCoinGeo, sharedMushroomStemGeo, sharedMushroomCapGeo, sharedBoostRingGeo, sharedBoostInnerGeo, sharedBoostFinGeo, sharedBoostArrowGeo, sharedCpBaseGeo, sharedCpPostGeo, sharedCpArmGeo, sharedCpBraceGeo, sharedCpChainGeo, sharedCpCapGeo, sharedCpGlassGeo, sharedCpBottomGeo, sharedMarkerOuterGeo, sharedMarkerInnerGeo, sharedMarkerBeaconGeo, sharedFarmSoilGeo, sharedFarmRimGeo, sharedStarGeo]);

let dustIM = null, fxIM = null;
let dustPool = [], fxPool = [];
let dustActiveCount = 0, fxActiveCount = 0;
let dustCursor = 0, fxCursor = 0;

function makePoolArray(count) {
  const arr = new Array(count);
  for (let i = 0; i < count; i++) {
    arr[i] = {
      active: false, kind: 0,
      x: 0, y: 0, z: 0,
      vx: 0, vy: 0, vz: 0,
      rot: 0, vRot: 0,
      scale0: 1, scaleEnd: 0.1,
      grav: 7.5, drag: 1.5,
      life: 0, maxLife: 0.5
    };
  }
  return arr;
}

function hideParticleInstance(im, idx) {
  _pDummyMat.makeScale(0, 0, 0);
  im.setMatrixAt(idx, _pDummyMat);
}

function initParticlePool() {
  // v1.1.1: Hoist shared particle geometries & materials so stage reloads never re-compile or leak GPU buffers
  if (!initParticlePool._shared) {
    const dustGeo = new THREE.PlaneGeometry(0.28, 0.28);
    const fxGeo = new THREE.PlaneGeometry(0.32, 0.32);
    SHARED_GEOS.add(dustGeo);
    SHARED_GEOS.add(fxGeo);
    const dustMat = new THREE.MeshBasicMaterial({
      map: PROC_TEX.pollenDot,
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      depthWrite: false
    });
    dustMat.userData = { shared: true };
    const fxMat = new THREE.MeshBasicMaterial({
      map: PROC_TEX.pollenDot,
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    fxMat.userData = { shared: true };
    initParticlePool._shared = { dustGeo, dustMat, fxGeo, fxMat };
  }
  const { dustGeo, dustMat, fxGeo, fxMat } = initParticlePool._shared;
  dustIM = new THREE.InstancedMesh(dustGeo, dustMat, DUST_POOL_SIZE);
  dustIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  dustIM.frustumCulled = false;

  fxIM = new THREE.InstancedMesh(fxGeo, fxMat, FX_POOL_SIZE);
  fxIM.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  fxIM.frustumCulled = false;

  dustPool = makePoolArray(DUST_POOL_SIZE);
  fxPool   = makePoolArray(FX_POOL_SIZE);
  dustActiveCount = 0;
  fxActiveCount = 0;
  dustCursor = 0;
  fxCursor = 0;

  for (let i = 0; i < DUST_POOL_SIZE; i++) {
    hideParticleInstance(dustIM, i);
    dustIM.setColorAt(i, _pDummyCol.setHex(0xfef3c7));
  }
  for (let i = 0; i < FX_POOL_SIZE; i++) {
    hideParticleInstance(fxIM, i);
    fxIM.setColorAt(i, _pDummyCol.setHex(0xffffff));
  }
  dustIM.instanceMatrix.needsUpdate = true;
  if (dustIM.instanceColor) dustIM.instanceColor.needsUpdate = true;
  fxIM.instanceMatrix.needsUpdate = true;
  if (fxIM.instanceColor) fxIM.instanceColor.needsUpdate = true;

  worldGroup.add(dustIM, fxIM);
}

function spawnBurst(wx, wy, colorHex, count = 8, speed = 2.6, opts) {
  const isAdditive = !!(opts && opts.additive);
  const im   = isAdditive ? fxIM : dustIM;
  const pool = isAdditive ? fxPool : dustPool;
  const size = isAdditive ? FX_POOL_SIZE : DUST_POOL_SIZE;
  if (!im || !pool.length) return;
  if (typeof _perf !== 'undefined' && _perf.curDpr <= 0.85 && count > 3) {
    count = Math.max(3, Math.ceil(count * 0.6));
  }

  const grav = (opts && opts.grav !== undefined) ? opts.grav : (isAdditive ? 3.2 : 6.2);
  const scale0 = (opts && opts.scale0 !== undefined) ? opts.scale0 : (isAdditive ? 0.95 : 0.82);
  const scaleEnd = (opts && opts.scaleEnd !== undefined) ? opts.scaleEnd : 0.08;
  const maxLifeBase = (opts && opts.life !== undefined) ? opts.life : 0.40;
  const isRing = !!(opts && opts.ring);

  _pDummyCol.setHex(colorHex);
  for (let i = 0; i < count; i++) {
    const idx = isAdditive ? fxCursor : dustCursor;
    if (isAdditive) fxCursor = (fxCursor + 1) % size;
    else dustCursor = (dustCursor + 1) % size;

    const p = pool[idx];
    const ang = (Math.PI * 2 * i) / Math.max(1, count) + (Math.random() - 0.5) * 0.4;
    if (!p.active) {
      if (isAdditive) fxActiveCount++;
      else dustActiveCount++;
    }
    p.active = true;
    p.kind = isRing ? 1 : 0;
    p.x = wx + (Math.random() - 0.5) * (isRing ? 0.12 : 0.28);
    p.y = wy + Math.random() * 0.16;
    p.z = (Math.random() - 0.5) * 0.28 + 0.12;
    p.vx = Math.cos(ang) * speed * (isRing ? 1.0 : (0.45 + Math.random() * 0.6));
    p.vy = isRing ? 0.25 : (0.65 + Math.random() * 1.15) * speed * 0.58;
    p.vz = Math.sin(ang) * speed * 0.18;
    p.rot = Math.random() * Math.PI * 2;
    p.vRot = (Math.random() - 0.5) * 5.0;
    p.scale0 = scale0;
    p.scaleEnd = scaleEnd;
    p.grav = grav;
    p.drag = isRing ? 4.0 : 2.2;
    p.maxLife = maxLifeBase + Math.random() * 0.20;
    p.life = p.maxLife;
    im.setColorAt(idx, _pDummyCol);
  }
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
}

function stepParticlePool(im, pool, dt, isAdditive) {
  if (!im) return;
  let dirty = false;
  for (let i = 0; i < pool.length; i++) {
    const p = pool[i];
    if (!p.active) continue;
    dirty = true;
    p.life -= dt;
    if (p.life <= 0) {
      p.active = false;
      if (isAdditive) { if (fxActiveCount > 0) fxActiveCount--; }
      else { if (dustActiveCount > 0) dustActiveCount--; }
      hideParticleInstance(im, i);
      continue;
    }
    const damp = Math.exp(-p.drag * dt);
    p.vx *= damp;
    p.vz *= damp;
    p.vy -= p.grav * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.rot += p.vRot * dt;

    const tNorm = 1.0 - (p.life / p.maxLife);
    const sc = p.scale0 + (p.scaleEnd - p.scale0) * tNorm;
    _pDummyPos.set(p.x, p.y, p.z);
    _pDummyEul.set(0, 0, p.rot);
    _pDummyQuat.setFromEuler(_pDummyEul);
    if (p.kind === 1) _pDummyScl.set(sc * 1.45, sc * 0.45, 1);
    else _pDummyScl.set(sc, sc, 1);
    _pDummyMat.compose(_pDummyPos, _pDummyQuat, _pDummyScl);
    im.setMatrixAt(i, _pDummyMat);
  }
  if (dirty) im.instanceMatrix.needsUpdate = true;
}

function updateParticlePools(dt) {
  if (dustActiveCount > 0) stepParticlePool(dustIM, dustPool, dt, false);
  if (fxActiveCount > 0) stepParticlePool(fxIM, fxPool, dt, true);
}

const keys = { left: false, right: false, up: false, down: false, shift: false };
let activeLevel = LEVELS['tutorial-01'];
let shamanPlatforms = [];
let cachedPlatforms = [];
function rebuildPlatformCache() {
  cachedPlatforms = activeLevel.platforms.concat(shamanPlatforms);
}

function sweptPointDist(x0, y0, dx, dy, len2, tx, ty) {
  const t = len2 > 1e-4 ? Math.max(0, Math.min(1, ((tx - x0) * dx + (ty - y0) * dy) / len2)) : 1;
  return Math.hypot((x0 + dx * t) - tx, (y0 + dy * t) - ty);
}

// v59 + v1.1.7: Hoisted guaranteed-solid pit respawn helper (skips collapsed, non-solid, crumble & spring pads)
function findSafeRespawnPoint(prefX, prefY) {
  let best = null;
  let bestScore = Infinity;
  for (let pi = 0; pi < cachedPlatforms.length; pi++) {
    const p = cachedPlatforms[pi];
    if (p.collapsed || p.solid === false || p.crumble || p.kind === 'spring' || p.w < 60) continue;
    const pad = Math.min(34, p.w * 0.25);
    const cx = Math.max(p.x + pad, Math.min(p.x + p.w - pad, prefX));
    const score = Math.abs(cx - prefX) + Math.abs(p.y - prefY) * 0.35;
    if (score < bestScore) {
      bestScore = score;
      best = { x: cx, y: p.y };
    }
  }
  return best || { x: activeLevel.spawn.x, y: activeLevel.spawn.y };
}

// v1.1.9: Hoisted zero-allocation 15-joint animation helpers (removes 180-360 closure allocs/sec in animate())
function stepJointSpring(A, cdt, key, target, omega) {
  const cur = A.s[key] || 0;
  const vel = A.v[key] || 0;
  const f = 1 + 2 * cdt * omega;
  const hoo = cdt * omega * omega;
  const hhoo = cdt * hoo;
  const detInv = 1 / (f + hhoo);
  const nextCur = (f * cur + cdt * vel + hhoo * target) * detInv;
  A.s[key] = nextCur;
  A.v[key] = (vel + hoo * (target - cur)) * detInv;
  return nextCur;
}
function gaitCurve(p) {
  return Math.sin(p) + 0.16 * Math.sin(2 * p - 0.35);
}
function kneeShape(p) {
  const c = Math.cos(p), s = Math.sin(p);
  return Math.pow(Math.max(0, c), 0.78) * 1.52 + Math.max(0, -c) * Math.max(0, s) * 0.34;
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
  if (gameScreen !== 'play') return;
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
  dynamicObjects.mistRibbonsIM = null;
  dynamicObjects.windLeaves = [];
  dynamicObjects.windLeavesIM = null;
  dynamicObjects.cloudsIM = null;
  dynamicObjects.firefliesIM = null;
  dynamicObjects.fireflies = [];
  dynamicObjects.ridgeMeshes = [];
  dynamicObjects.fgReedsIM = null;
  dynamicObjects.fgReeds = [];
  dynamicObjects.dandelionIM = null;
  dynamicObjects.dandelions = [];
  dynamicObjects.starfieldIM = null;
  dynamicObjects.stars = [];

  // Shared rolling background meadow elevation: gentle sunlit hills right behind the platforms (y ~ -0.6 to +1.8)
  function sampleHillY(wx, wz) {
    const depthLift = Math.max(0, (-wz - 3.2) * 0.16);
    const wave = Math.sin(wx * 0.10 + 0.5) * 0.55 + Math.cos(wx * 0.21 - 0.9) * 0.25;
    return -0.55 + depthLift + wave;
  }

  // 1. Fast Vertex-Colored Sunlit Mountain Ridges (0 per-pixel FBM shader cost -> silky 60 FPS on mobile!)
  const ridgeConfigs = [
    { z: -18.5, y: -2.0, hAmp: 5.8, freq: 0.080, grassCol: '#699453', rockCol: '#8a9188', hazeAmt: 0.26, seed: 12 },
    { z: -30.0, y: -1.0, hAmp: 9.8, freq: 0.052, grassCol: '#5d846c', rockCol: '#83919c', hazeAmt: 0.48, seed: 29 },
    { z: -45.0, y:  0.2, hAmp: 15.2, freq: 0.036, grassCol: '#6c8ba0', rockCol: '#95a7b6', hazeAmt: 0.66, seed: 51 }
  ];
  const hazeColor = new THREE.Color('#cde2f2');
  const snowColor = new THREE.Color('#eef5fa');
  const cGrass = new THREE.Color(), cRock = new THREE.Color(), cVert = new THREE.Color();

  for (const rc of ridgeConfigs) {
    const spanW = worldW + 96;
    const planeH = 34;
    const geo = new THREE.PlaneGeometry(spanW, planeH, 52, 8);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    cGrass.set(rc.grassCol);
    cRock.set(rc.rockCol);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const crestT = Math.max(0, Math.min(1, (vy + 4.0) / (planeH * 0.5 + 4.0)));
      const n = fbm2D(vx * rc.freq * 0.18 + 5, rc.seed * 0.1, 4, 3, rc.seed);
      const crag = fbm2D(vx * rc.freq * 0.55 + 2, vy * 0.07 + 3, 5, 2, rc.seed + 7);
      const ridgeH = (n * 0.72 + crag * 0.28) * rc.hAmp * Math.pow(crestT, 1.35);
      const finalY = vy * 0.58 + ridgeH;
      pos.setY(i, finalY);
      pos.setZ(i, (crag - 0.5) * 2.0 * crestT);

      const rockMix = Math.max(0, Math.min(1, (crestT - 0.35) * 1.15 + (crag - 0.5) * 0.5));
      cVert.copy(cGrass).lerp(cRock, rockMix);
      if (finalY + rc.y > 7.5) cVert.lerp(snowColor, Math.min(0.45, (finalY + rc.y - 7.5) * 0.08));
      const shade = 0.78 + crestT * 0.32;
      cVert.multiplyScalar(shade).lerp(hazeColor, rc.hazeAmt);
      colors[i * 3] = cVert.r; colors[i * 3 + 1] = cVert.g; colors[i * 3 + 2] = cVert.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(worldW * 0.5, rc.y, rc.z);
    worldGroup.add(mesh);
    dynamicObjects.ridgeMeshes.push(mesh);
  }

  // 2. TRUE 3D HORIZONTAL ROLLING MEADOW GROUND (every tree stands directly on solid sunlit grass terrain!)
  {
    const hillW = worldW + 76;
    const segX = 48, segZ = 10;
    const hillGeo = new THREE.PlaneGeometry(hillW, 16, segX, segZ);
    const hPos = hillGeo.attributes.position;
    const hColors = new Float32Array(hPos.count * 3);
    const colNear = new THREE.Color('#66a342');
    const colMid = new THREE.Color('#4f8a36');
    const colFar = new THREE.Color('#5a8c4e');
    const colSkirt = new THREE.Color('#355e28');
    const tmpC = new THREE.Color();

    for (let i = 0; i < hPos.count; i++) {
      const lx = hPos.getX(i);
      const ly = hPos.getY(i); // +8 (back) to -8 (front)
      const wx = lx + worldW * 0.5;
      const tBack = (ly + 8) / 16; // 0 = front edge, 1 = back edge
      if (tBack < 0.14) {
        // Front skirt drops deeply to y = -20 at z = -2.8 so tall mobile screens never see a bottom void!
        const wz = -2.8;
        const crestY = sampleHillY(wx, wz);
        const skirtT = tBack / 0.14;
        const finalY = -20.0 + (crestY + 20.0) * skirtT;
        hPos.setY(i, finalY);
        hPos.setZ(i, wz);
        tmpC.copy(colSkirt).lerp(colNear, skirtT);
      } else {
        // True horizontal rolling meadow ground extending from z = -2.8 back to z = -16.8!
        const groundT = (tBack - 0.14) / 0.86;
        const wz = -2.8 - groundT * 14.0;
        const finalY = sampleHillY(wx, wz);
        hPos.setY(i, finalY);
        hPos.setZ(i, wz);
        const patch = 0.90 + fbm2D(wx * 0.12, wz * 0.12, 3, 2, 77) * 0.22;
        tmpC.copy(colNear).lerp(colMid, Math.min(1, groundT * 1.15)).lerp(colFar, Math.max(0, groundT - 0.55) * 0.9);
        tmpC.multiplyScalar(patch).lerp(hazeColor, groundT * 0.22);
      }
      hColors[i * 3] = tmpC.r; hColors[i * 3 + 1] = tmpC.g; hColors[i * 3 + 2] = tmpC.b;
    }
    hillGeo.setAttribute('color', new THREE.BufferAttribute(hColors, 3));
    hillGeo.computeVertexNormals();
    const hillGrassTex = PROC_TEX.grass.map.clone();
    hillGrassTex.userData = { isClone: true };
    hillGrassTex.needsUpdate = true;
    hillGrassTex.repeat.set(Math.max(4, Math.round(hillW / 10)), 2);
    const hillMat = new THREE.MeshLambertMaterial({
      map: hillGrassTex,
      vertexColors: true
    });
    const hillMesh = new THREE.Mesh(hillGeo, hillMat);
    hillMesh.position.set(worldW * 0.5, 0, 0);
    worldGroup.add(hillMesh);
  }

  // v36 + v1.0.77: Hoisted instanced valley mist ribbons (cached geo/mat — zero per-stage GPU churn)
  if (!buildMeadowBackdrop._mistShared) {
    const geo = new THREE.PlaneGeometry(24, 4.2);
    SHARED_GEOS.add(geo);
    const mat = new THREE.MeshBasicMaterial({
      map: PROC_TEX.mistRibbon,
      transparent: true,
      opacity: 0.18,
      depthWrite: false
    });
    mat.userData.shared = true;
    buildMeadowBackdrop._mistShared = { geo, mat };
  }
  const mistIM = new THREE.InstancedMesh(buildMeadowBackdrop._mistShared.geo, buildMeadowBackdrop._mistShared.mat, 3);
  for (let i = 0; i < 3; i++) {
    const mx = i * (worldW / 2.6) - 2;
    const my = 2.8 + (i % 2) * 1.1;
    const mz = -15.5 - i * 4.5;
    _tmpObj3D.position.set(mx, my, mz);
    _tmpObj3D.rotation.set(0, 0, 0);
    _tmpObj3D.scale.set(1, 1, 1);
    _tmpObj3D.updateMatrix();
    mistIM.setMatrixAt(i, _tmpObj3D.matrix);
    dynamicObjects.mistRibbons.push({ x: mx, y: my, z: mz, baseY: my, speed: 0.14 + (i % 3) * 0.05, phase: i * 1.3 });
  }
  mistIM.instanceMatrix.needsUpdate = true;
  worldGroup.add(mistIM);
  dynamicObjects.mistRibbonsIM = mistIM;

  // 3. INSTANCED MULTI-TIER BRANCHING FOREST (v1.0.81: Hoisted 9 materials + 5 geos -> zero per-stage GPU churn)
  if (!buildMeadowBackdrop._forestShared) {
    const mkL = (o) => { const m = new THREE.MeshLambertMaterial(o); m.userData.shared = true; return m; };
    const treeShadowMat = new THREE.MeshBasicMaterial({ map: PROC_TEX.shadowDisc, transparent: true, opacity: 0.56, depthWrite: false });
    treeShadowMat.userData.shared = true;
    const branchUnitGeo = new THREE.CylinderGeometry(0.72, 1.0, 1.0, 6);
    const moundUnitGeo = new THREE.SphereGeometry(1.0, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const cardGeo = new THREE.PlaneGeometry(1.52, 1.52);
    const discGeo = new THREE.PlaneGeometry(1.0, 1.0);
    const tuftGeo = new THREE.PlaneGeometry(0.85, 0.65);
    for (const g of [branchUnitGeo, moundUnitGeo, cardGeo, discGeo, tuftGeo]) SHARED_GEOS.add(g);
    buildMeadowBackdrop._forestShared = {
      barkMat: mkL({ color: '#75563e', map: PROC_TEX.wood.map }),
      moundMat: mkL({ color: '#578d39', map: PROC_TEX.grass.map }),
      oakLeafSun: mkL({ map: PROC_TEX.leafOak, color: '#edf5dd', alphaTest: 0.38, side: THREE.DoubleSide }),
      oakLeafMid: mkL({ map: PROC_TEX.leafOak, color: '#bed4a6', alphaTest: 0.38, side: THREE.DoubleSide }),
      oakLeafShade: mkL({ map: PROC_TEX.leafOak, color: '#7e9b6c', alphaTest: 0.38, side: THREE.DoubleSide }),
      pineLeafSun: mkL({ map: PROC_TEX.leafPine, color: '#cfe0c0', alphaTest: 0.36, side: THREE.DoubleSide }),
      pineLeafShade: mkL({ map: PROC_TEX.leafPine, color: '#8ca87d', alphaTest: 0.36, side: THREE.DoubleSide }),
      treeShadowMat,
      rootTuftMat: mkL({ map: PROC_TEX.grassCard, color: '#9ed16b', alphaTest: 0.34, side: THREE.DoubleSide }),
      branchUnitGeo, moundUnitGeo, cardGeo, discGeo, tuftGeo
    };
  }
  const {
    barkMat, moundMat, oakLeafSun, oakLeafMid, oakLeafShade,
    pineLeafSun, pineLeafShade, treeShadowMat, rootTuftMat,
    branchUnitGeo, moundUnitGeo, cardGeo, discGeo, tuftGeo
  } = buildMeadowBackdrop._forestShared;

  const branchMatrices = [];
  const moundMatrices = [];
  const shadowMatrices = [];
  const tuftMatrices = [];
  const leafBuckets = {
    oakSun: [], oakMid: [], oakShade: [],
    pineSun: [], pineShade: []
  };

  const _up = new THREE.Vector3(0, 1, 0);
  const _dir = new THREE.Vector3();
  const _mid = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _scl = new THREE.Vector3();
  const _eul = new THREE.Euler();

  function pushBranch(tx, ty, tz, p0, p1, rBot, rTop) {
    _dir.subVectors(p1, p0);
    const len = _dir.length();
    if (len < 0.02) return;
    _mid.copy(p0).addScaledVector(_dir, 0.5);
    _mid.x += tx; _mid.y += ty; _mid.z += tz;
    _quat.setFromUnitVectors(_up, _dir.clone().normalize());
    const rAvg = (rBot + rTop) * 0.5;
    _scl.set(rAvg, len, rAvg);
    branchMatrices.push(new THREE.Matrix4().compose(_mid, _quat, _scl));
  }

  function pushCard(bucket, tx, ty, tz, px, py, pz, sx, sy, sz, rx, ry, rz) {
    _mid.set(tx + px, ty + py, tz + pz);
    _eul.set(rx, ry, rz);
    _quat.setFromEuler(_eul);
    _scl.set(sx, sy, sz);
    bucket.push(new THREE.Matrix4().compose(_mid, _quat, _scl));
  }

  // Real-life organic forest groves & open meadow clearings (clustered, varied heights, natural species mix!)
  const treeSpecs = [];
  const groveCount = isMobileViewport() ? 4 : 5;
  for (let g = 0; g < groveCount; g++) {
    const groveCenter = ((g + 0.35 + hash2(g, 11, 91) * 0.45) / groveCount) * (worldW + 6) - 3.5;
    const treesInGrove = isMobileViewport() ? (g % 2 === 0 ? 2 : 3) : (2 + Math.floor(hash2(g, 19, 97) * 2));
    for (let k = 0; k < treesInGrove; k++) {
      const idx = treeSpecs.length;
      const spreadX = (hash2(g * 7 + k, 3, 101) - 0.5) * 5.2 + (k - (treesInGrove - 1) * 0.5) * 2.1;
      const tx = groveCenter + spreadX;
      const tz = -4.9 - hash2(g * 11 + k, 5, 103) * 6.4;
      const hScale = 0.72 + hash2(g * 13 + k, 7, 107) * 0.68; // mix of young saplings & tall mature trees
      const isPine = hash2(g * 17 + k, 9, 109) > 0.58;
      const lean = (hash2(idx, 13, 113) - 0.5) * 0.22;
      treeSpecs.push({ tx, tz, hScale, isPine, lean });
    }
  }

  for (let i = 0; i < treeSpecs.length; i++) {
    const { tx, tz, hScale, isPine, lean } = treeSpecs[i];
    const ty = sampleHillY(tx, tz);


    // Grounded grassy earth mound + dark contact shadow + root grass tufts around EVERY tree base!
    _mid.set(tx, ty - 0.14 * hScale, tz);
    _quat.identity();
    _scl.set(1.35 * hScale, 0.42 * hScale, 1.15 * hScale);
    moundMatrices.push(new THREE.Matrix4().compose(_mid, _quat, _scl));

    _mid.set(tx, ty + 0.06, tz + 0.15);
    _eul.set(-Math.PI * 0.5, 0, 0);
    _quat.setFromEuler(_eul);
    _scl.set(2.4 * hScale, 1.9 * hScale, 1);
    shadowMatrices.push(new THREE.Matrix4().compose(_mid, _quat, _scl));

    for (let g = 0; g < 3; g++) {
      const ga = g * 2.1 + i * 0.7;
      pushCard(tuftMatrices, tx, ty, tz, Math.cos(ga) * 0.52 * hScale, 0.18 * hScale, Math.sin(ga) * 0.35 * hScale + 0.18, 0.65 * hScale, 0.52 * hScale, 0.65 * hScale, 0, ga * 0.5, 0);
    }

    if (isPine) {
      // Natural slender conifer trunk planted deep (-0.45) into the grassy mound + 6 tiers of woody branches
      const t0 = new THREE.Vector3(0, -0.45 * hScale, 0);
      const t1 = new THREE.Vector3(lean * 0.4 * hScale, 2.2 * hScale, 0);
      const t2 = new THREE.Vector3(lean * 0.7 * hScale, 5.0 * hScale, 0);
      pushBranch(tx, ty, tz, t0, t1, 0.21 * hScale, 0.13 * hScale);
      pushBranch(tx, ty, tz, t1, t2, 0.13 * hScale, 0.03 * hScale);

      for (let r = 0; r < 3; r++) {
        const ra = r * 2.1 + i;
        pushBranch(tx, ty, tz,
          new THREE.Vector3(0, 0.24 * hScale, 0),
          new THREE.Vector3(Math.cos(ra) * 0.38 * hScale, -0.32 * hScale, Math.sin(ra) * 0.32 * hScale),
          0.09 * hScale, 0.04 * hScale
        );
      }

      const tiers = isMobileViewport() ? 5 : 6;
      for (let tier = 0; tier < tiers; tier++) {
        const frac = tier / (tiers - 1);
        const yBase = (1.30 + frac * 3.45) * hScale;
        const trunkX = lean * (0.25 + frac * 0.45) * hScale;
        const bLen = (1.38 - frac * 0.98) * hScale;
        const bCount = tier < 3 ? 4 : 3;
        for (let b = 0; b < bCount; b++) {
          const ang = (b / bCount) * Math.PI * 2 + tier * 0.85 + i * 0.3;
          const pStart = new THREE.Vector3(trunkX, yBase, 0);
          const pTip = new THREE.Vector3(
            trunkX + Math.cos(ang) * bLen,
            yBase - 0.10 * hScale * (1 - frac),
            Math.sin(ang) * bLen
          );
          pushBranch(tx, ty, tz, pStart, pTip, (0.048 - frac * 0.022) * hScale, 0.015 * hScale);
          const bucket = tier >= Math.floor(tiers * 0.5) ? leafBuckets.pineSun : leafBuckets.pineShade;
          const sc = (1.02 - frac * 0.42) * hScale;
          pushCard(bucket, tx, ty, tz,
            trunkX + Math.cos(ang) * bLen * 0.68,
            yBase + 0.06 * hScale,
            Math.sin(ang) * bLen * 0.68,
            sc * 1.18, sc * 0.82, sc,
            0.28 - frac * 0.10, -ang + Math.PI * 0.5, (hash2(tier, b, 31) - 0.5) * 0.28
          );
        }
      }
      pushCard(leafBuckets.pineSun, tx, ty, tz, t2.x, t2.y + 0.14 * hScale, 0, 0.50 * hScale, 0.74 * hScale, 0.50 * hScale, 0, 0, 0);
    } else {
      // Multi-tier organically branching Oak: curved trunk -> root spurs -> primary boughs -> secondary limbs -> leaf crown
      const pRoot = new THREE.Vector3(0, -0.45 * hScale, 0);
      const pMid = new THREE.Vector3(lean * 0.60 * hScale, 1.25 * hScale, 0.04 * hScale);
      const pFork = new THREE.Vector3(lean * 0.28 * hScale, 2.35 * hScale, -0.02 * hScale);
      pushBranch(tx, ty, tz, pRoot, pMid, 0.28 * hScale, 0.20 * hScale);
      pushBranch(tx, ty, tz, pMid, pFork, 0.20 * hScale, 0.15 * hScale);

      for (let r = 0; r < 4; r++) {
        const ra = r * 1.57 + 0.4 + i * 0.5;
        pushBranch(tx, ty, tz,
          new THREE.Vector3(Math.cos(ra) * 0.08 * hScale, 0.30 * hScale, Math.sin(ra) * 0.08 * hScale),
          new THREE.Vector3(Math.cos(ra) * 0.48 * hScale, -0.35 * hScale, Math.sin(ra) * 0.38 * hScale),
          0.11 * hScale, 0.045 * hScale
        );
      }

      const tipPoints = [];
      const boughSpecs = [
        { ax: -1.18, ay: 1.05, az: 0.22, r0: 0.115, r1: 0.062 },
        { ax:  1.22, ay: 1.12, az: -0.18, r0: 0.112, r1: 0.060 },
        { ax: -0.35, ay: 1.38, az: -0.75, r0: 0.095, r1: 0.052 },
        { ax:  0.32, ay: 1.34, az: 0.70, r0: 0.095, r1: 0.052 },
        { ax:  0.06, ay: 1.52, az: 0.05, r0: 0.090, r1: 0.048 }
      ];
      for (let b = 0; b < boughSpecs.length; b++) {
        const bs = boughSpecs[b];
        const bStart = pFork.clone().add(new THREE.Vector3(0, -0.20 * hScale + (b % 2) * 0.12 * hScale, 0));
        const bEnd = bStart.clone().add(new THREE.Vector3(bs.ax * hScale, bs.ay * hScale, bs.az * hScale));
        pushBranch(tx, ty, tz, bStart, bEnd, bs.r0 * hScale, bs.r1 * hScale);
        tipPoints.push(bEnd);

        const subLimbs = isMobileViewport() ? 1 : 2;
        for (let s = 0; s < subLimbs; s++) {
          const side = (s + b) % 2 === 0 ? -1 : 1;
          const sStart = bStart.clone().lerp(bEnd, 0.62);
          const sEnd = bEnd.clone().add(new THREE.Vector3(
            (bs.ax * 0.40 + side * 0.48) * hScale,
            (0.55 + hash2(b, s + i, 41) * 0.30) * hScale,
            (bs.az * 0.40 - side * 0.32) * hScale
          ));
          pushBranch(tx, ty, tz, sStart, sEnd, bs.r1 * 0.82 * hScale, 0.025 * hScale);
          tipPoints.push(sEnd);
        }
      }

      const coreCount = isMobileViewport() ? 5 : 8;
      for (let k = 0; k < coreCount; k++) {
        const a = k * 2.39996 + i;
        const cr = (0.35 + hash2(k, i, 53) * 0.55) * hScale;
        const sc = (0.98 + hash2(k, i, 59) * 0.34) * hScale;
        pushCard(leafBuckets.oakShade, tx, ty, tz,
          pFork.x + Math.cos(a) * cr,
          pFork.y + (1.05 + (hash2(k, i, 57) - 0.5) * 0.52) * hScale,
          Math.sin(a) * cr * 0.72,
          sc, sc, sc,
          (hash2(k, i, 51) - 0.5) * 0.55, a, (hash2(k, i, 55) - 0.5) * 0.45
        );
      }

      const sprigsPerTip = isMobileViewport() ? 2 : 3;
      for (let t = 0; t < tipPoints.length; t++) {
        const tp = tipPoints[t];
        for (let c = 0; c < sprigsPerTip; c++) {
          const ox = (hash2(t * 7 + c, i, 61) - 0.5) * 0.82 * hScale;
          const oy = (hash2(t * 7 + c, i, 63) - 0.35) * 0.60 * hScale;
          const oz = (hash2(t * 7 + c, i, 65) - 0.5) * 0.72 * hScale;
          const cy = tp.y + oy;
          const bucket = cy > 3.90 * hScale ? leafBuckets.oakSun : (cy > 3.25 * hScale ? leafBuckets.oakMid : leafBuckets.oakShade);
          const sc = (0.88 + hash2(t * 5 + c, i, 67) * 0.42) * hScale;
          pushCard(bucket, tx, ty, tz, tp.x + ox, cy, tp.z + oz, sc, sc, sc,
            (hash2(t, c + i, 71) - 0.5) * 0.62,
            (t * 1.4 + c * 2.1) + (hash2(t, c, 73) - 0.5) * 0.65,
            (hash2(t, c + i, 79) - 0.5) * 0.50
          );
        }
      }
    }
  }

  function addInstanced(geo, mat, mats, jitterHue = 0) {
    if (!mats.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    const _ic = new THREE.Color();
    for (let k = 0; k < mats.length; k++) {
      im.setMatrixAt(k, mats[k]);
      if (jitterHue > 0) {
        const j = (hash2(k, 31, 137) - 0.5) * jitterHue;
        const j2 = (hash2(k, 43, 149) - 0.5) * jitterHue * 0.6;
        _ic.setRGB(1.0 + j * 0.7, 1.0 + j + j2 * 0.4, 1.0 - j * 0.4);
        im.setColorAt(k, _ic);
      }
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    worldGroup.add(im);
    return im;
  }

  addInstanced(branchUnitGeo, barkMat, branchMatrices, 0.16);
  addInstanced(moundUnitGeo, moundMat, moundMatrices);
  addInstanced(discGeo, treeShadowMat, shadowMatrices);
  addInstanced(tuftGeo, rootTuftMat, tuftMatrices, 0.20);
  addInstanced(cardGeo, oakLeafSun, leafBuckets.oakSun, 0.18);
  addInstanced(cardGeo, oakLeafMid, leafBuckets.oakMid, 0.18);
  addInstanced(cardGeo, oakLeafShade, leafBuckets.oakShade, 0.16);
  addInstanced(cardGeo, pineLeafSun, leafBuckets.pineSun, 0.18);
  addInstanced(cardGeo, pineLeafShade, leafBuckets.pineShade, 0.16);

  // v28/v41 + v1.0.93: Hoisted atmospheric shaders & shared geometries (zero GLSL recompilation on stage switch)
  if (!buildMeadowBackdrop._atmosShared) {
    const leafGeoFrost = new THREE.CircleGeometry(0.08, 6);
    const leafGeoMeadow = new THREE.CircleGeometry(0.09, 5);
    const rayGeoA = new THREE.ConeGeometry(3.8, 26, 28, 1, true);
    const rayGeoB = new THREE.ConeGeometry(4.7, 26, 28, 1, true);
    const sunGlowGeo = new THREE.PlaneGeometry(38, 22);
    for (const g of [leafGeoFrost, leafGeoMeadow, rayGeoA, rayGeoB, sunGlowGeo]) SHARED_GEOS.add(g);
    const leafMatFrost = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide, transparent: true, opacity: 0.88 });
    const leafMatMeadow = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide });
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
    const sunGlowMat = new THREE.MeshBasicMaterial({
      map: PROC_TEX.pollenDot,
      color: 0xfff3c4,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false
    });
    const moteMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uMap: { value: PROC_TEX.pollenDot },
        uTime: skyUniforms.uTime,
        uColor: { value: new THREE.Color('#ffe8a3') },
        uSize: { value: 6.4 }
      },
      vertexShader: `
        attribute float aPhase;
        attribute float aSpeed;
        uniform float uTime;
        uniform float uSize;
        varying float vTwinkle;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.42 * aSpeed + aPhase) * 0.45;
          p.y += sin(uTime * 0.65 * aSpeed + aPhase * 1.7) * 0.28;
          vTwinkle = 0.35 + 0.65 * sin(uTime * 1.8 * aSpeed + aPhase * 2.3);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(uSize * (12.0 / max(2.0, -mv.z)), 1.5, 7.5);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        varying float vTwinkle;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float core = smoothstep(0.18, 0.92, tex.a);
          gl_FragColor = vec4(uColor, core * vTwinkle * 0.32);
        }
      `
    });
    for (const m of [leafMatFrost, leafMatMeadow, rayMat, sunGlowMat, moteMat]) m.userData.shared = true;
    buildMeadowBackdrop._atmosShared = {
      leafGeoFrost, leafGeoMeadow, leafMatFrost, leafMatMeadow,
      rayGeoA, rayGeoB, rayMat, sunGlowGeo, sunGlowMat, moteMat,
      scratchCol: new THREE.Color()
    };
  }
  const AS = buildMeadowBackdrop._atmosShared;
  const isFrostStage = level.id === 'stage-07';
  const leafColors = isFrostStage
    ? ['#ffffff', '#e0f2fe', '#bae6fd', '#f0f9ff']
    : ['#65a30d', '#ca8a04', '#b45309', '#4d7c0f'];
  const leafCount = isFrostStage ? (isMobileViewport() ? 18 : 34) : (isMobileViewport() ? 6 : 14);
  const windLeavesIM = new THREE.InstancedMesh(isFrostStage ? AS.leafGeoFrost : AS.leafGeoMeadow, isFrostStage ? AS.leafMatFrost : AS.leafMatMeadow, leafCount);
  const _lc = AS.scratchCol;
  for (let i = 0; i < leafCount; i++) {
    const lx = Math.random() * (worldW + 10) - 4;
    const ly = 2 + Math.random() * 11;
    const lz = (Math.random() - 0.5) * 6;
    const sx = isFrostStage ? 0.88 : 1.4;
    const sy = isFrostStage ? 0.88 : 0.58;
    _tmpObj3D.position.set(lx, ly, lz);
    _tmpObj3D.rotation.set(0, 0, 0);
    _tmpObj3D.scale.set(sx, sy, 1);
    _tmpObj3D.updateMatrix();
    windLeavesIM.setMatrixAt(i, _tmpObj3D.matrix);
    _lc.set(leafColors[i % leafColors.length]);
    windLeavesIM.setColorAt(i, _lc);
    dynamicObjects.windLeaves.push({
      x: lx, y: ly, z: lz, rx: 0, rz: 0, sx, sy,
      vx: isFrostStage ? (0.28 + Math.random() * 0.35) : (0.55 + Math.random() * 0.55),
      vy: isFrostStage ? -(0.42 + Math.random() * 0.36) : -(0.18 + Math.random() * 0.25),
      spin: isFrostStage ? (0.7 + Math.random() * 1.1) : (1.4 + Math.random() * 2.2),
      phase: Math.random() * 6.28
    });
  }
  windLeavesIM.instanceMatrix.needsUpdate = true;
  if (windLeavesIM.instanceColor) windLeavesIM.instanceColor.needsUpdate = true;
  worldGroup.add(windLeavesIM);
  dynamicObjects.windLeavesIM = windLeavesIM;

  // Subtle feathered sunbeam shafts (shared compiled ShaderMaterial + shared ConeGeometries)
  dynamicObjects.godRays = [];
  const rayCount = isMobileViewport() ? 2 : 4;
  for (let i = 0; i < rayCount; i++) {
    const ray = new THREE.Mesh((i % 2 === 0) ? AS.rayGeoA : AS.rayGeoB, AS.rayMat);
    ray.position.set(i * (worldW / 3.4) + 3, 11.2, -5.5 - (i % 2) * 2.5);
    ray.rotation.z = -0.32;
    worldGroup.add(ray);
    dynamicObjects.godRays.push(ray);
  }

  // Warm sunlit horizon glow behind distant rolling ridge (1 draw call, shared geometry & material)
  AS.sunGlowMat.color.setHex(shaderState.sunset ? 0xffb36b : 0xfff3c4);
  AS.sunGlowMat.opacity = shaderState.sunset ? 0.34 : 0.22;
  const sunGlow = new THREE.Mesh(AS.sunGlowGeo, AS.sunGlowMat);
  sunGlow.position.set(worldW * 0.62, 11.5, -52);
  sunGlow.renderOrder = -1;
  worldGroup.add(sunGlow);
  dynamicObjects.sunGlow = sunGlow;

  // Vertex-animated delicate sunlit meadow pollen motes (shared compiled ShaderMaterial)
  const moteCount = isMobileViewport() ? 36 : 68;
  const motePos = new Float32Array(moteCount * 3);
  const motePhase = new Float32Array(moteCount);
  const moteSpeed = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = Math.random() * (worldW + 10) - 3;
    motePos[i * 3 + 1] = Math.random() * 9.5 + 0.9;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 6 - 1.2;
    motePhase[i] = Math.random() * 6.28318;
    moteSpeed[i] = 0.50 + Math.random() * 0.65;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(motePhase, 1));
  moteGeo.setAttribute('aSpeed', new THREE.BufferAttribute(moteSpeed, 1));
  AS.moteMat.uniforms.uColor.value.set(shaderState.sunset ? '#ffd090' : '#ffe8a3');
  AS.moteMat.uniforms.uSize.value = isMobileViewport() ? 4.8 : 6.4;
  const pollen = new THREE.Points(moteGeo, AS.moteMat);
  worldGroup.add(pollen);
  dynamicObjects.pollenPoints = pollen;

  // Seamless edge-feathered 3D parallax cumulus clouds drifting across the upper sky
  dynamicObjects.clouds = [];
  // v28 + v1.0.77: Hoisted instanced meadow sky clouds (cached geo/mat — zero per-stage GPU churn)
  if (!buildMeadowBackdrop._cloudShared) {
    const geo = new THREE.PlaneGeometry(1, 1);
    SHARED_GEOS.add(geo);
    const mat = new THREE.MeshBasicMaterial({
      map: PROC_TEX.cloudPuff,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      fog: false
    });
    mat.userData.shared = true;
    buildMeadowBackdrop._cloudShared = { geo, mat };
  }
  const cloudCount = isMobileViewport() ? 5 : 8;
  const cloudsIM = new THREE.InstancedMesh(buildMeadowBackdrop._cloudShared.geo, buildMeadowBackdrop._cloudShared.mat, cloudCount);
  for (let i = 0; i < cloudCount; i++) {
    const cw = 11.5 + (i % 3) * 4.2;
    const ch = 5.2 + (i % 2) * 1.8;
    const cx = i * ((worldW + 30) / cloudCount) - 8;
    const cy = 12.5 + (i % 3) * 2.6;
    const cz = -38 - (i % 3) * 11;
    _tmpObj3D.position.set(cx, cy, cz);
    _tmpObj3D.rotation.set(0, 0, 0);
    _tmpObj3D.scale.set(cw, ch, 1);
    _tmpObj3D.updateMatrix();
    cloudsIM.setMatrixAt(i, _tmpObj3D.matrix);
    dynamicObjects.clouds.push({ x: cx, y: cy, z: cz, w: cw, h: ch });
  }
  cloudsIM.instanceMatrix.needsUpdate = true;
  worldGroup.add(cloudsIM);
  dynamicObjects.cloudsIM = cloudsIM;

  // v29 + v1.0.77: Hoisted instanced glowing meadow fireflies (cached geo/mat — zero per-stage GPU churn)
  if (!buildMeadowBackdrop._ffShared) {
    const geo = new THREE.SphereGeometry(0.065, 6, 6);
    SHARED_GEOS.add(geo);
    const mat = new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    mat.userData.shared = true;
    buildMeadowBackdrop._ffShared = { geo, mat };
  }
  const ffCount = isMobileViewport() ? 14 : 26;
  const firefliesIM = new THREE.InstancedMesh(buildMeadowBackdrop._ffShared.geo, buildMeadowBackdrop._ffShared.mat, ffCount);
  const _ffc = new THREE.Color();
  for (let i = 0; i < ffCount; i++) {
    const cx = 1.5 + hash2(i, 19, 101) * (worldW - 2.5);
    const cy = 0.65 + hash2(i, 23, 103) * 5.2;
    const cz = -2.2 + hash2(i, 29, 107) * 3.8;
    _tmpObj3D.position.set(cx, cy, cz);
    _tmpObj3D.rotation.set(0, 0, 0);
    _tmpObj3D.scale.setScalar(1.0);
    _tmpObj3D.updateMatrix();
    firefliesIM.setMatrixAt(i, _tmpObj3D.matrix);
    _ffc.set(i % 3 === 0 ? '#fde047' : '#bef264');
    firefliesIM.setColorAt(i, _ffc);
    dynamicObjects.fireflies.push({
      cx, cy, cz,
      ampX: 0.45 + hash2(i, 31, 109) * 0.85,
      ampY: 0.28 + hash2(i, 37, 113) * 0.55,
      speed: 0.65 + hash2(i, 41, 127) * 0.75,
      phase: hash2(i, 43, 131) * 6.283
    });
  }
  firefliesIM.instanceMatrix.needsUpdate = true;
  if (firefliesIM.instanceColor) firefliesIM.instanceColor.needsUpdate = true;
  const _initMood = (typeof shaderState !== 'undefined' && shaderState.skyMood) ? shaderState.skyMood : (shaderState.sunset ? 'sunset' : 'day');
  firefliesIM.visible = (_initMood === 'sunset' || _initMood === 'twilight');
  worldGroup.add(firefliesIM);
  dynamicObjects.firefliesIM = firefliesIM;

  // v23 + v1.0.81: Hoisted wildlife & foreground reed GPU assets (8 cached resources — zero per-stage churn)
  if (!buildMeadowBackdrop._wildlifeShared) {
    const bWingGeo = new THREE.BufferGeometry();
    bWingGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
      0, 0, -0.04,   -0.22, 0.14, 0.08,   -0.16, 0.02, -0.14,
      0, 0, -0.04,    0.16, 0.02, -0.14,   0.22, 0.14, 0.08
    ]), 3));
    bWingGeo.computeVertexNormals();
    const bFlyMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.92 });
    bFlyMat.userData.shared = true;

    const birdGeo = new THREE.BufferGeometry();
    birdGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
      0, 0, 0,   -0.48, 0.18, 0.08,  -0.16, -0.02, -0.06,
      0, 0, 0,    0.16, -0.02, -0.06,  0.48, 0.18, 0.08
    ]), 3));
    birdGeo.computeVertexNormals();
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x3b5870, side: THREE.DoubleSide, transparent: true, opacity: 0.62, fog: false });
    birdMat.userData.shared = true;

    const reedGeo = new THREE.BufferGeometry();
    reedGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
      -0.055, 0.00, 0.00,   0.055, 0.00, 0.00,  -0.036, 0.54, 0.03,
       0.055, 0.00, 0.00,   0.036, 0.54, 0.03,  -0.036, 0.54, 0.03,
      -0.036, 0.54, 0.03,   0.036, 0.54, 0.03,   0.000, 1.00, 0.11
    ]), 3));
    reedGeo.computeVertexNormals();
    const reedMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.88, fog: false });
    reedMat.userData.shared = true;

    const dGeo = new THREE.OctahedronGeometry(0.055, 0);
    const dMat = new THREE.MeshBasicMaterial({ color: '#fffbeb', transparent: true, opacity: 0.78, depthWrite: false });
    dMat.userData.shared = true;

    for (const g of [bWingGeo, birdGeo, reedGeo, dGeo]) SHARED_GEOS.add(g);
    buildMeadowBackdrop._wildlifeShared = { bWingGeo, bFlyMat, birdGeo, birdMat, reedGeo, reedMat, dGeo, dMat };
  }
  const WS = buildMeadowBackdrop._wildlifeShared;
  WS.birdMat.color.setHex(shaderState.sunset ? 0x4b3340 : 0x3b5870);

  const bFlyCount = isMobileViewport() ? 8 : 14;
  const bFlyIM = new THREE.InstancedMesh(WS.bWingGeo, WS.bFlyMat, bFlyCount);
  const bPalette = [0xfff3c4, 0xfdba74, 0xf9a8d4, 0xbae6fd, 0xfef08a];
  const bData = [];
  const tmpColor = new THREE.Color();
  for (let i = 0; i < bFlyCount; i++) {
    const cx = 1.5 + Math.random() * (worldW - 2.0);
    const cy = 2.0 + Math.random() * 4.2;
    const cz = 0.5 + (Math.random() - 0.5) * 3.4;
    bData.push({
      cx, cy, cz,
      ampX: 0.8 + Math.random() * 1.4,
      ampY: 0.35 + Math.random() * 0.55,
      speed: 0.55 + Math.random() * 0.55,
      flap: 11.0 + Math.random() * 5.0,
      phase: Math.random() * 6.28318,
      scale: 0.72 + Math.random() * 0.45
    });
    tmpColor.setHex(bPalette[i % bPalette.length]);
    bFlyIM.setColorAt(i, tmpColor);
  }
  if (bFlyIM.instanceColor) bFlyIM.instanceColor.needsUpdate = true;
  worldGroup.add(bFlyIM);
  dynamicObjects.butterfliesIM = bFlyIM;
  dynamicObjects.butterflies = bData;

  // v23: Instanced distant horizon gliding birds (1 draw call, cached geo/mat)
  const birdCount = isMobileViewport() ? 5 : 8;
  const birdIM = new THREE.InstancedMesh(WS.birdGeo, WS.birdMat, birdCount);
  const birdList = [];
  for (let i = 0; i < birdCount; i++) {
    birdList.push({
      x: Math.random() * (worldW + 24) - 8,
      y: 9.8 + Math.random() * 4.2,
      z: -32 - Math.random() * 14,
      speed: 0.75 + Math.random() * 0.65,
      flap: 4.5 + Math.random() * 2.2,
      phase: Math.random() * 6.28318,
      scale: 0.65 + Math.random() * 0.5
    });
  }
  worldGroup.add(birdIM);
  dynamicObjects.birdsIM = birdIM;
  dynamicObjects.birds = birdList;

  // v33: Instanced near-camera foreground parallax meadow reeds (1 draw call, cached geo/mat)
  const fgClusterCount = isMobileViewport() ? 7 : 12;
  const bladesPerCluster = 4;
  const fgTotal = fgClusterCount * bladesPerCluster;
  const fgReedsIM = new THREE.InstancedMesh(WS.reedGeo, WS.reedMat, fgTotal);
  const fgPalette = [0x1c4a2b, 0x245932, 0x2d6838, 0x173c24, 0x356e3a];
  const fgColor = new THREE.Color();
  const fgData = [];
  let fgIdx = 0;
  for (let c = 0; c < fgClusterCount; c++) {
    const cx = 1.2 + ((c + 0.35 + hash2(c, 41, 131) * 0.45) / fgClusterCount) * Math.max(8, worldW - 2.4);
    const cz = 2.45 + hash2(c, 43, 137) * 0.65;
    const cy = -1.78 + hash2(c, 47, 139) * 0.24;
    for (let b = 0; b < bladesPerCluster; b++) {
      const fan = (b - (bladesPerCluster - 1) * 0.5) * 0.22;
      const bx = cx + fan * 0.72 + (hash2(c * 7 + b, 53, 149) - 0.5) * 0.14;
      const bz = cz + (hash2(c * 7 + b, 59, 151) - 0.5) * 0.16;
      const sx = 0.85 + hash2(c * 7 + b, 61, 157) * 0.55;
      const sy = 0.72 + hash2(c * 7 + b, 67, 163) * 0.64;
      const rx = -0.06 + (hash2(c * 7 + b, 71, 167) - 0.5) * 0.14;
      const ry = (hash2(c * 7 + b, 73, 173) - 0.5) * 0.75;
      const rz = fan * 0.78 + (hash2(c * 7 + b, 79, 179) - 0.5) * 0.12;
      _tmpObj3D.position.set(bx, cy, bz);
      _tmpObj3D.rotation.set(rx, ry, rz);
      _tmpObj3D.scale.set(sx, sy, 1);
      _tmpObj3D.updateMatrix();
      fgReedsIM.setMatrixAt(fgIdx, _tmpObj3D.matrix);
      fgColor.setHex(fgPalette[(c + b) % fgPalette.length]);
      fgReedsIM.setColorAt(fgIdx, fgColor);
      fgData.push({
        x: bx, y: cy, z: bz,
        rx, ry, rz,
        sx, sy,
        phase: hash2(c * 7 + b, 83, 181) * 6.28318,
        amp: 0.045 + hash2(c * 7 + b, 89, 191) * 0.055
      });
      fgIdx++;
    }
  }
  fgReedsIM.instanceMatrix.needsUpdate = true;
  if (fgReedsIM.instanceColor) fgReedsIM.instanceColor.needsUpdate = true;
  worldGroup.add(fgReedsIM);
  dynamicObjects.fgReedsIM = fgReedsIM;
  dynamicObjects.fgReeds = fgData;

  // v41: Instanced drifting meadow dandelion fluff on warm meadow stages (1 draw call)
  if (level.id !== 'stage-07') {
    const dCount = isMobileViewport() ? 10 : 18;
    const dIM = new THREE.InstancedMesh(WS.dGeo, WS.dMat, dCount);
    const dList = [];
    for (let i = 0; i < dCount; i++) {
      const dx = hash2(i, 11, 211) * (worldW + 6) - 2;
      const dy = 1.4 + hash2(i, 13, 223) * 6.2;
      const dz = -2.4 + hash2(i, 17, 227) * 3.4;
      const sc = 0.65 + hash2(i, 19, 229) * 0.65;
      _tmpObj3D.position.set(dx, dy, dz);
      _tmpObj3D.rotation.set(0, 0, 0);
      _tmpObj3D.scale.setScalar(sc);
      _tmpObj3D.updateMatrix();
      dIM.setMatrixAt(i, _tmpObj3D.matrix);
      dList.push({ x: dx, y: dy, z: dz, baseY: dy, sc, vx: 0.22 + hash2(i, 23, 233) * 0.26, phase: hash2(i, 29, 239) * 6.28318 });
    }
    dIM.instanceMatrix.needsUpdate = true;
    worldGroup.add(dIM);
    dynamicObjects.dandelionIM = dIM;
    dynamicObjects.dandelions = dList;
  }
  // v50: 1-draw-call Instanced Twinkling Starlight Canopy Constellations (Twilight + Stage 09)
  {
    const starCount = isMobileViewport() ? 48 : 76;
    const starIM = new THREE.InstancedMesh(sharedStarGeo, sharedStarMat, starCount);
    starIM.frustumCulled = false;
    const starPalette = [0xfef9c3, 0xbae6fd, 0xddd6fe, 0xffffff];
    const _sc = new THREE.Color();
    const starList = [];
    for (let si = 0; si < starCount; si++) {
      const sx = -14 + hash2(si, 11, 211) * (worldW + 28);
      const sy = 6.2 + hash2(si, 17, 223) * 18.5;
      const sz = -56 - hash2(si, 23, 227) * 12;
      const baseSc = 0.55 + hash2(si, 29, 229) * 1.15;
      const phase = hash2(si, 31, 233) * Math.PI * 2;
      const speed = 1.6 + hash2(si, 37, 239) * 2.4;
      _tmpObj3D.position.set(sx, sy, sz);
      _tmpObj3D.rotation.set(0, 0, Math.PI * 0.25);
      _tmpObj3D.scale.setScalar(baseSc);
      _tmpObj3D.updateMatrix();
      starIM.setMatrixAt(si, _tmpObj3D.matrix);
      _sc.setHex(starPalette[si % starPalette.length]);
      starIM.setColorAt(si, _sc);
      starList.push({ x: sx, y: sy, z: sz, baseSc, phase, speed });
    }
    starIM.instanceMatrix.needsUpdate = true;
    if (starIM.instanceColor) starIM.instanceColor.needsUpdate = true;
    starIM.visible = false;
    worldGroup.add(starIM);
    dynamicObjects.starfieldIM = starIM;
    dynamicObjects.stars = starList;
  }
  syncBackdropMood();
}

// v1.0.85: Geometry UV tiling helper — eliminates per-platform texture clones & PBR shader churn
function scaleGeoUV(geo, repX, repY, offX = 0, offY = 0) {
  const uv = geo.attributes && geo.attributes.uv;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * repX + offX, uv.getY(i) * repY + offY);
  }
  uv.needsUpdate = true;
  return geo;
}

function getSurfaceMaterial(kind) {
  if (!getSurfaceMaterial._cache) getSurfaceMaterial._cache = {};
  const key = (kind === 'crate') ? 'wood' : (kind || 'grass');
  if (getSurfaceMaterial._cache[key]) return getSurfaceMaterial._cache[key];
  let mat;
  switch (key) {
    case 'ice': {
      const s = PROC_TEX.ice;
      mat = new THREE.MeshStandardMaterial({ color: '#cfefff', map: s.map, normalMap: s.normalMap, normalScale: new THREE.Vector2(0.8 * shaderState.noise, 0.8 * shaderState.noise), roughnessMap: s.roughnessMap, roughness: 0.5, metalness: 0.18 });
      mat.userData = { shared: true, baseNormal: 0.8 };
      break;
    }
    case 'spring':
      mat = new THREE.MeshStandardMaterial({ color: '#9333ea', normalMap: PROC_TEX.fur.normalMap, normalScale: new THREE.Vector2(0.45 * shaderState.noise, 0.45 * shaderState.noise), roughness: 0.34, metalness: 0.15 });
      mat.userData = { shared: true, baseNormal: 0.45 };
      break;
    case 'chocolate': {
      const s = PROC_TEX.chocolate;
      mat = new THREE.MeshStandardMaterial({ color: '#945a38', map: s.map, normalMap: s.normalMap, normalScale: new THREE.Vector2(0.9 * shaderState.noise, 0.9 * shaderState.noise), roughnessMap: s.roughnessMap, roughness: 0.72, metalness: 0.08 });
      mat.userData = { shared: true, baseNormal: 0.9 };
      break;
    }
    case 'wood': {
      const s = PROC_TEX.wood;
      mat = new THREE.MeshStandardMaterial({ color: '#d4b38e', map: s.map, normalMap: s.normalMap, normalScale: new THREE.Vector2(0.55 * shaderState.noise, 0.55 * shaderState.noise), roughnessMap: s.roughnessMap, roughness: 0.84, metalness: 0.02 });
      mat.userData = { shared: true, baseNormal: 0.55 };
      break;
    }
    case 'wall': {
      const s = PROC_TEX.wall;
      mat = new THREE.MeshStandardMaterial({ color: '#bfb0a6', map: s.map, normalMap: s.normalMap, normalScale: new THREE.Vector2(0.75 * shaderState.noise, 0.75 * shaderState.noise), roughnessMap: s.roughnessMap, roughness: 0.94, metalness: 0.02 });
      mat.userData = { shared: true, baseNormal: 0.75 };
      break;
    }
    default: {
      const s = PROC_TEX.grass;
      mat = new THREE.MeshStandardMaterial({ color: '#5be382', map: s.map, normalMap: s.normalMap, normalScale: new THREE.Vector2(0.85 * shaderState.noise, 0.85 * shaderState.noise), roughnessMap: s.roughnessMap, roughness: 0.92, metalness: 0.0 });
      mat.userData = { shared: true, baseNormal: 0.85 };
      break;
    }
  }
  getSurfaceMaterial._cache[key] = mat;
  return mat;
}

function createPlatformMesh(p, levelH, scenicBatch = null) {
  const w = p.w * SCALE;
  const h = p.h * SCALE;
  const depth = 3.2;
  const group = new THREE.Group();
  const baseWX = toWX(p.x + p.w / 2);
  const baseWY = toWY(p.y + p.h / 2, levelH);
  // v1.1.1: Stage-wide InstancedMesh batching for static platform cliff/foliage/trim details (moving/crumbling stay local)
  const canBatchStatic = Boolean(scenicBatch && !p.move && !p.crumble);
  const pushStaticInst = (key, geo, mat, lx, ly, lz, rx, ry, rz, sx, sy, sz, r = -1, g = -1, b = -1) => {
    let bucket = scenicBatch.get(key);
    if (!bucket) {
      bucket = { geo, mat, castShadow: false, items: [], colors: r >= 0 ? [] : null };
      scenicBatch.set(key, bucket);
    }
    bucket.items.push(baseWX + lx, baseWY + ly, lz, rx, ry, rz, sx, sy, sz);
    if (bucket.colors) bucket.colors.push(r, g, b);
  };

  if (p.kind === 'grass') {
    // Extend main ground platforms deeply beneath the viewport so ground NEVER looks like a floating block!
    const isDeepGround = (p.y + p.h >= levelH - 48) || (p.h >= 120);
    const extraDeep = isDeepGround ? 14.0 : 0.0;
    const turfH = Math.min(0.42, Math.max(0.24, h * 0.22));
    const dirtH = Math.max(0.2, h - turfH);
    const visualDirtH = dirtH + extraDeep;

    // Larger organic texture scale + per-platform random UV offset so dirt never looks like a tiled pattern!
    const uvOffX = hash2(p.x, p.y, 13);
    const uvOffY = hash2(p.y, p.x, 17);
    // v1.0.85: Hoisted shared grass/dirt/overhang PBR materials (zero per-platform texture clones!)
    if (!createPlatformMesh._grassShared) {
      const dMat = new THREE.MeshStandardMaterial({
        map: PROC_TEX.dirt.map, normalMap: PROC_TEX.dirt.normalMap,
        normalScale: new THREE.Vector2(0.75 * shaderState.noise, 0.75 * shaderState.noise),
        roughnessMap: PROC_TEX.dirt.roughnessMap, roughness: 0.95,
        vertexColors: true
      });
      dMat.userData = { shared: true, baseNormal: 0.75 };
      const tMat = new THREE.MeshStandardMaterial({
        map: PROC_TEX.grass.map, normalMap: PROC_TEX.grass.normalMap,
        normalScale: new THREE.Vector2(0.50 * shaderState.noise, 0.50 * shaderState.noise),
        roughnessMap: PROC_TEX.grass.roughnessMap, roughness: 0.88
      });
      tMat.userData = { shared: true, baseNormal: 0.50 };
      const oMat = new THREE.MeshStandardMaterial({
        map: PROC_TEX.turfOverhang, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.86
      });
      oMat.userData = { shared: true };
      createPlatformMesh._grassShared = { dirtMat: dMat, turfMat: tMat, overMat: oMat };
    }
    const { dirtMat, turfMat, overMat } = createPlatformMesh._grassShared;

    // Subdivided earthen bank with world-space organic vertex colors (breaks up tiling & adds natural subsoil depth!)
    const segX = Math.max(2, Math.min(20, Math.round(w / 1.5)));
    const segY = isDeepGround ? 10 : Math.max(2, Math.min(6, Math.round(visualDirtH / 1.2)));
    const dirtGeo = scaleGeoUV(new THREE.BoxGeometry(w, visualDirtH, depth, segX, segY, 1), Math.max(1, w / 4.8), Math.max(1, visualDirtH / 4.8), uvOffX, uvOffY);
    const dPos = dirtGeo.attributes.position;
    const dCols = new Float32Array(dPos.count * 3);
    const worldCenterX = toWX(p.x + p.w / 2);
    const colTopLoam = new THREE.Color('#d4bfa4');
    const colMidEarth = new THREE.Color('#b69779');
    const colDeepClay = new THREE.Color('#705947');
    const colBedrock = new THREE.Color('#473b33');
    const _dc = new THREE.Color();
    const colCliffStone = new THREE.Color('#776e64');
    for (let vi = 0; vi < dPos.count; vi++) {
      let vx = dPos.getX(vi);
      const vy = dPos.getY(vi);
      let vz = dPos.getZ(vi);
      const wx = worldCenterX + vx;
      const depthFrac = Math.max(0, Math.min(1, (visualDirtH * 0.5 - vy) / Math.max(0.5, visualDirtH)));
      const macroVar = fbm2D(wx * 0.14 + 3.1, vy * 0.16 + 1.7, 3, 3, 83);
      const strataVar = fbm2D(wx * 0.08 + macroVar * 0.4, vy * 0.32, 3, 2, 89);

      // Sculpt rugged natural cliff profile along left & right platform edges (keeps top rim aligned with physics)
      const edgeFrac = Math.abs(vx) / Math.max(0.5, w * 0.5);
      const isCliffEdge = edgeFrac > 0.92 && depthFrac > 0.04;
      if (isCliffEdge) {
        const edgeSign = Math.sign(vx);
        const crag = (fbm2D(vy * 0.48 + edgeSign * 2.1, vz * 0.65 + worldCenterX * 0.1, 3, 2, 71) - 0.46);
        const stepLedge = Math.sin(vy * 1.45 + worldCenterX * 0.3) * 0.14;
        const undercut = depthFrac < 0.22 ? -0.14 * (depthFrac / 0.22) : (depthFrac * 0.28);
        vx += edgeSign * (crag * 0.52 + stepLedge + undercut);
        vz += (fbm2D(vy * 0.55, vx * 0.4, 2, 2, 73) - 0.5) * 0.24;
        dPos.setXYZ(vi, vx, vy, vz);
      }

      if (depthFrac < 0.18) {
        _dc.copy(colTopLoam).lerp(colMidEarth, depthFrac / 0.18);
      } else if (depthFrac < 0.58) {
        _dc.copy(colMidEarth).lerp(colDeepClay, (depthFrac - 0.18) / 0.40);
      } else {
        _dc.copy(colDeepClay).lerp(colBedrock, (depthFrac - 0.58) / 0.42);
      }
      if (isCliffEdge) {
        _dc.lerp(colCliffStone, 0.38 + strataVar * 0.28);
      }
      const blotch = 0.84 + macroVar * 0.24 + (strataVar - 0.5) * 0.16;
      _dc.multiplyScalar(blotch);
      dCols[vi * 3] = _dc.r; dCols[vi * 3 + 1] = _dc.g; dCols[vi * 3 + 2] = _dc.b;
    }
    dirtGeo.computeVertexNormals();
    dirtGeo.setAttribute('color', new THREE.BufferAttribute(dCols, 3));
    const dirt = new THREE.Mesh(dirtGeo, dirtMat);
    dirt.position.y = -turfH * 0.5 - extraDeep * 0.5;
    dirt.receiveShadow = true;
    const turfGeo = scaleGeoUV(new THREE.BoxGeometry(w + 0.10, turfH, depth + 0.12), Math.max(1, w / 3.8), 1.2, uvOffX, uvOffY);
    const turf = new THREE.Mesh(turfGeo, turfMat);
    turf.position.y = h * 0.5 - turfH * 0.5;
    turf.receiveShadow = true;
    turf.castShadow = true;

    // Organic alpha-cutout hanging mossy turf fringe draping over the soil bank (shared overMat + UV tiling!)
    const fringeH = Math.min(0.52, dirtH * 0.42 + 0.22);
    const frontFringeGeo = scaleGeoUV(new THREE.PlaneGeometry(w + 0.10, fringeH), Math.max(1, Math.round(w / 1.8)), 1);
    const frontFringe = new THREE.Mesh(frontFringeGeo, overMat);
    frontFringe.position.set(0, h * 0.5 - turfH - fringeH * 0.42, (depth + 0.12) * 0.5 + 0.015);
    frontFringe.receiveShadow = true;
    // Side cliff-lip turf overhangs (left & right) so grass naturally drapes over the rocky cliff edges
    const sideFringeGeo = scaleGeoUV(new THREE.PlaneGeometry(depth + 0.12, fringeH * 1.15), Math.max(1, Math.round(depth / 1.8)), 1);
    const leftFringe = new THREE.Mesh(sideFringeGeo, overMat);
    leftFringe.rotation.y = -Math.PI / 2;
    leftFringe.position.set(-(w + 0.10) * 0.5 - 0.012, h * 0.5 - turfH - fringeH * 0.45, 0);
    const rightFringe = new THREE.Mesh(sideFringeGeo, overMat);
    rightFringe.rotation.y = Math.PI / 2;
    rightFringe.position.set((w + 0.10) * 0.5 + 0.012, h * 0.5 - turfH - fringeH * 0.45, 0);
    group.add(dirt, turf, frontFringe, leftFringe, rightFringe);

    // Instanced rugged cliff-face rock outcrops along left & right cliff walls (v1.1.1: stage-wide batched when static)
    const cliffRows = isDeepGround ? (isMobileViewport() ? 6 : 9) : Math.max(2, Math.min(4, Math.ceil(dirtH / 1.2)));
    const cliffCount = cliffRows * 2 * 2;
    const cliffIM = canBatchStatic ? null : new THREE.InstancedMesh(sharedCliffRockGeo, sharedCliffRockMat, cliffCount);
    const _cm = _cliffM, _cp = _cliffP, _cq = _cliffQ, _cs = _cliffS, _ce = _cliffE, _cc = _cliffC;
    let ci = 0;
    const cliffTopY = h * 0.5 - turfH - 0.35;
    const cliffSpanY = Math.min(visualDirtH - 0.6, isDeepGround ? 9.5 : dirtH);
    for (let side = -1; side <= 1; side += 2) {
      for (let r = 0; r < cliffRows; r++) {
        for (let k = 0; k < 2; k++) {
          const rf = (r + 0.2 + hash2(r * 3 + k, p.x + side * 7, 113) * 0.65) / cliffRows;
          const cy = cliffTopY - rf * cliffSpanY;
          const cz = (k === 0 ? 0.55 : -0.45) * (depth * 0.42) + (hash2(r, k + side * 5, 119) - 0.5) * 0.55;
          const outX = side * (w * 0.5 - 0.08 + (hash2(r + k, p.y, 127) - 0.3) * 0.26);
          const scX = 0.55 + hash2(r, k, 131) * 0.65;
          const scY = 0.45 + hash2(r, k, 137) * 0.85;
          const scZ = 0.65 + hash2(r, k, 139) * 0.75;
          const rx = hash2(r, k, 149) * 0.8, ry = hash2(r, k, 151) * Math.PI, rz = hash2(r, k, 157) * 0.6;
          const shade = 0.74 + hash2(r * 5 + k, side, 163) * 0.32 - rf * 0.18;
          if (canBatchStatic) {
            pushStaticInst('plat_cliff_rock', sharedCliffRockGeo, sharedCliffRockMat, outX, cy, cz, rx, ry, rz, scX, scY, scZ, shade * 0.96, shade * 0.90, shade * 0.82);
          } else {
            _cp.set(outX, cy, cz);
            _ce.set(rx, ry, rz);
            _cq.setFromEuler(_ce);
            _cs.set(scX, scY, scZ);
            _cm.compose(_cp, _cq, _cs);
            cliffIM.setMatrixAt(ci, _cm);
            _cc.setRGB(shade * 0.96, shade * 0.90, shade * 0.82);
            cliffIM.setColorAt(ci, _cc);
            ci++;
          }
        }
      }
    }
    if (cliffIM) {
      cliffIM.instanceMatrix.needsUpdate = true;
      if (cliffIM.instanceColor) cliffIM.instanceColor.needsUpdate = true;
      group.add(cliffIM);
    }

    // Real-life organic clustered meadow grass & wildflowers (natural clumps + open clearings + tint variation!)
    const clumpCount = Math.max(2, Math.min(isMobileViewport() ? 7 : 12, Math.floor(w / 2.2)));
    const tuftSpecs = [];
    const pebbleSpecs = [];
    const flowerSpecs = [];
    const mushroomSpecs = [];
    const platSeed = Math.round(p.x * 0.1 + p.y * 0.3);
    for (let cl = 0; cl < clumpCount; cl++) {
      // Irregular clump anchor along the platform (leaves natural open grass clearings between clumps)
      const baseFrac = (cl + 0.18 + hash2(cl, platSeed, 19) * 0.64) / clumpCount;
      const cx = -w * 0.46 + baseFrac * w * 0.92;
      const sideBias = hash2(cl, platSeed + 5, 23) > 0.46 ? -1 : 1;
      const cz = sideBias * (0.78 + hash2(cl, platSeed + 7, 29) * 0.56);
      const bladesInClump = 2 + Math.floor(hash2(cl, platSeed + 11, 31) * 3); // 2 to 4 tufts per clump
      for (let b = 0; b < bladesInClump; b++) {
        const fx = Math.max(-w * 0.47, Math.min(w * 0.47, cx + (hash2(cl * 7 + b, platSeed, 37) - 0.5) * 1.15));
        const fz = Math.max(-1.32, Math.min(1.32, cz + (hash2(cl * 7 + b, platSeed, 41) - 0.5) * 0.46));
        const sc = 0.56 + hash2(cl * 7 + b, platSeed, 43) * 0.82; // natural short-to-tall mix!
        const ry = hash2(cl * 7 + b, platSeed, 47) * Math.PI;
        const tiltX = (hash2(cl * 7 + b, platSeed, 53) - 0.5) * 0.18;
        const tiltZ = (hash2(cl * 7 + b, platSeed, 59) - 0.5) * 0.22;
        tuftSpecs.push({ fx, fz, sc, ry, tiltX, tiltZ });
      }
      // v32: Collect natural mossy pebbles for single-draw-call InstancedMesh
      if (hash2(cl, platSeed + 17, 61) > 0.62) {
        const pScale = 0.85 + hash2(cl, 2, 67) * 0.52;
        pebbleSpecs.push({
          x: cx + (hash2(cl, 3, 71) - 0.5) * 0.4,
          y: h * 0.5 + 0.04,
          z: cz - sideBias * 0.12,
          sx: (1.2 + hash2(cl, 4, 73) * 0.5) * pScale,
          sy: (0.48 + hash2(cl, 5, 79) * 0.25) * pScale,
          sz: (0.9 + hash2(cl, 6, 83) * 0.4) * pScale,
          ry: hash2(cl, 7, 89) * Math.PI
        });
      }
      // v37: Collect organic meadow wildflower blossoms nestled inside grass clumps
      if (hash2(cl, platSeed + 23, 91) > 0.36) {
        const flCount = 1 + (hash2(cl, platSeed + 29, 93) > 0.58 ? 1 : 0);
        for (let fl = 0; fl < flCount; fl++) {
          flowerSpecs.push({
            x: Math.max(-w * 0.45, Math.min(w * 0.45, cx + (hash2(cl * 5 + fl, platSeed, 109) - 0.5) * 0.85)),
            y: h * 0.5 + 0.16 + hash2(cl * 5 + fl, platSeed, 113) * 0.14,
            z: Math.max(-1.26, Math.min(1.26, cz + (hash2(cl * 5 + fl, platSeed, 127) - 0.5) * 0.42)),
            sc: 0.72 + hash2(cl * 5 + fl, platSeed, 131) * 0.52,
            ry: hash2(cl * 5 + fl, platSeed, 137) * Math.PI * 2,
            tiltX: (hash2(cl * 5 + fl, platSeed, 139) - 0.5) * 0.35,
            tiltZ: (hash2(cl * 5 + fl, platSeed, 149) - 0.5) * 0.35,
            colIdx: Math.floor(hash2(cl * 5 + fl, platSeed, 151) * 5)
          });
        }
      }
      // v45: Collect cozy clustered woodland toadstool mushrooms nestled at clump edges
      if (hash2(cl, platSeed + 31, 97) > 0.66) {
        const mCount = 2 + (hash2(cl, platSeed + 37, 103) > 0.55 ? 1 : 0);
        const mPaletteIdx = Math.floor(hash2(cl, platSeed + 41, 107) * 4);
        const mAnchorX = Math.max(-w * 0.44, Math.min(w * 0.44, cx + (hash2(cl, platSeed + 43, 113) - 0.5) * 0.55));
        const mAnchorZ = Math.max(-1.24, Math.min(1.24, cz + sideBias * 0.14));
        for (let mi = 0; mi < mCount; mi++) {
          const ang = (mi / mCount) * Math.PI * 2 + hash2(cl * 3 + mi, platSeed, 127);
          const rad = mi === 0 ? 0.0 : (0.11 + hash2(cl * 3 + mi, platSeed, 131) * 0.10);
          mushroomSpecs.push({
            x: Math.max(-w * 0.46, Math.min(w * 0.46, mAnchorX + Math.cos(ang) * rad)),
            y: h * 0.5 + 0.01,
            z: Math.max(-1.28, Math.min(1.28, mAnchorZ + Math.sin(ang) * rad)),
            sc: mi === 0 ? (0.95 + hash2(cl, mi, 137) * 0.35) : (0.58 + hash2(cl, mi, 139) * 0.32),
            tiltX: (hash2(cl * 3 + mi, platSeed, 149) - 0.5) * 0.24,
            tiltZ: (hash2(cl * 3 + mi, platSeed, 151) - 0.5) * 0.24,
            ry: hash2(cl * 3 + mi, platSeed, 157) * Math.PI * 2,
            colIdx: mPaletteIdx
          });
        }
      }
    }
    if (pebbleSpecs.length > 0) {
      if (canBatchStatic) {
        for (let pi = 0; pi < pebbleSpecs.length; pi++) {
          const ps = pebbleSpecs[pi];
          pushStaticInst('plat_pebble', sharedPebbleGeo, sharedPebbleMat, ps.x, ps.y, ps.z, 0, ps.ry, 0, ps.sx, ps.sy, ps.sz);
        }
      } else {
        const pebbleIM = new THREE.InstancedMesh(sharedPebbleGeo, sharedPebbleMat, pebbleSpecs.length);
        for (let pi = 0; pi < pebbleSpecs.length; pi++) {
          const ps = pebbleSpecs[pi];
          _tmpObj3D.position.set(ps.x, ps.y, ps.z);
          _tmpObj3D.rotation.set(0, ps.ry, 0);
          _tmpObj3D.scale.set(ps.sx, ps.sy, ps.sz);
          _tmpObj3D.updateMatrix();
          pebbleIM.setMatrixAt(pi, _tmpObj3D.matrix);
        }
        pebbleIM.instanceMatrix.needsUpdate = true;
        group.add(pebbleIM);
      }
    }
    if (flowerSpecs.length > 0) {
      const flowerPalette = [0xfde047, 0xfffbeb, 0xfda4af, 0x93c5fd, 0xd8b4fe];
      const _flCol = createPlatformMesh._scratchCol || (createPlatformMesh._scratchCol = new THREE.Color());
      if (canBatchStatic) {
        for (let fi = 0; fi < flowerSpecs.length; fi++) {
          const fs = flowerSpecs[fi];
          _flCol.setHex(flowerPalette[fs.colIdx % flowerPalette.length]);
          pushStaticInst('plat_flower', sharedFlowerGeo, sharedFlowerMat, fs.x, fs.y, fs.z, fs.tiltX, fs.ry, fs.tiltZ, fs.sc, fs.sc, fs.sc, _flCol.r, _flCol.g, _flCol.b);
        }
      } else {
        const flowerIM = new THREE.InstancedMesh(sharedFlowerGeo, sharedFlowerMat, flowerSpecs.length);
        for (let fi = 0; fi < flowerSpecs.length; fi++) {
          const fs = flowerSpecs[fi];
          _tmpObj3D.position.set(fs.x, fs.y, fs.z);
          _tmpObj3D.rotation.set(fs.tiltX, fs.ry, fs.tiltZ);
          _tmpObj3D.scale.setScalar(fs.sc);
          _tmpObj3D.updateMatrix();
          flowerIM.setMatrixAt(fi, _tmpObj3D.matrix);
          _flCol.setHex(flowerPalette[fs.colIdx % flowerPalette.length]);
          flowerIM.setColorAt(fi, _flCol);
        }
        flowerIM.instanceMatrix.needsUpdate = true;
        if (flowerIM.instanceColor) flowerIM.instanceColor.needsUpdate = true;
        group.add(flowerIM);
      }
    }
    if (mushroomSpecs.length > 0) {
      const mushPalette = [0xdc2626, 0xf59e0b, 0xeab308, 0xa78bfa];
      const _mCol = createPlatformMesh._scratchCol || (createPlatformMesh._scratchCol = new THREE.Color());
      if (canBatchStatic) {
        for (let mi = 0; mi < mushroomSpecs.length; mi++) {
          const ms = mushroomSpecs[mi];
          pushStaticInst('plat_mush_stem', sharedMushroomStemGeo, sharedMushroomStemMat, ms.x, ms.y, ms.z, ms.tiltX, ms.ry, ms.tiltZ, ms.sc, ms.sc, ms.sc);
          _mCol.setHex(mushPalette[ms.colIdx % mushPalette.length]);
          pushStaticInst(
            'plat_mush_cap', sharedMushroomCapGeo, sharedMushroomCapMat,
            ms.x - Math.sin(ms.tiltZ) * 0.145 * ms.sc,
            ms.y + 0.145 * ms.sc,
            ms.z + Math.sin(ms.tiltX) * 0.145 * ms.sc,
            ms.tiltX, ms.ry, ms.tiltZ, ms.sc, ms.sc, ms.sc,
            _mCol.r, _mCol.g, _mCol.b
          );
        }
      } else {
        const mushStemIM = new THREE.InstancedMesh(sharedMushroomStemGeo, sharedMushroomStemMat, mushroomSpecs.length);
        const mushCapIM = new THREE.InstancedMesh(sharedMushroomCapGeo, sharedMushroomCapMat, mushroomSpecs.length);
        for (let mi = 0; mi < mushroomSpecs.length; mi++) {
          const ms = mushroomSpecs[mi];
          _tmpObj3D.position.set(ms.x, ms.y, ms.z);
          _tmpObj3D.rotation.set(ms.tiltX, ms.ry, ms.tiltZ);
          _tmpObj3D.scale.setScalar(ms.sc);
          _tmpObj3D.updateMatrix();
          mushStemIM.setMatrixAt(mi, _tmpObj3D.matrix);
          _tmpObj3D.position.set(
            ms.x - Math.sin(ms.tiltZ) * 0.145 * ms.sc,
            ms.y + 0.145 * ms.sc,
            ms.z + Math.sin(ms.tiltX) * 0.145 * ms.sc
          );
          _tmpObj3D.updateMatrix();
          mushCapIM.setMatrixAt(mi, _tmpObj3D.matrix);
          _mCol.setHex(mushPalette[ms.colIdx % mushPalette.length]);
          mushCapIM.setColorAt(mi, _mCol);
        }
        mushStemIM.instanceMatrix.needsUpdate = true;
        mushCapIM.instanceMatrix.needsUpdate = true;
        if (mushCapIM.instanceColor) mushCapIM.instanceColor.needsUpdate = true;
        group.add(mushStemIM);
        group.add(mushCapIM);
      }
    }
    if (canBatchStatic) {
      for (let f = 0; f < tuftSpecs.length; f++) {
        const ts = tuftSpecs[f];
        const ty = h * 0.5 + 0.20 * ts.sc;
        const sy = ts.sc * (0.88 + hash2(f, platSeed, 97) * 0.26);
        const tShift = (hash2(f, platSeed, 101) - 0.5) * 0.24;
        const cr = 1.0 + tShift * 0.8, cg = 1.0 + tShift * 0.7, cb = 1.0 - tShift * 0.5;
        pushStaticInst('plat_grass_tuft', sharedGrassCardGeo, sharedGrassCardMat, ts.fx, ty, ts.fz, ts.tiltX, ts.ry, ts.tiltZ, ts.sc, sy, ts.sc, cr, cg, cb);
        pushStaticInst('plat_grass_tuft', sharedGrassCardGeo, sharedGrassCardMat, ts.fx, ty, ts.fz, -ts.tiltX * 0.6, ts.ry + Math.PI * 0.46, -ts.tiltZ * 0.6, ts.sc, sy, ts.sc, cr, cg, cb);
      }
    } else {
      const tuftIM = new THREE.InstancedMesh(sharedGrassCardGeo, sharedGrassCardMat, tuftSpecs.length * 2);
      if (!createPlatformMesh._tuftScratch) {
        createPlatformMesh._tuftScratch = { m: new THREE.Matrix4(), p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(), e: new THREE.Euler(), c: new THREE.Color() };
      }
      const { m: _tm, p: _tp, q: _tq, s: _ts, e: _te, c: _tc } = createPlatformMesh._tuftScratch;
      for (let f = 0; f < tuftSpecs.length; f++) {
        const ts = tuftSpecs[f];
        _tp.set(ts.fx, h * 0.5 + 0.20 * ts.sc, ts.fz);
        _ts.set(ts.sc, ts.sc * (0.88 + hash2(f, platSeed, 97) * 0.26), ts.sc);
        const tShift = (hash2(f, platSeed, 101) - 0.5) * 0.24;
        _tc.setRGB(1.0 + tShift * 0.8, 1.0 + tShift * 0.7, 1.0 - tShift * 0.5);
        _te.set(ts.tiltX, ts.ry, ts.tiltZ); _tq.setFromEuler(_te);
        _tm.compose(_tp, _tq, _ts);
        tuftIM.setMatrixAt(f * 2, _tm); tuftIM.setColorAt(f * 2, _tc);
        _te.set(-ts.tiltX * 0.6, ts.ry + Math.PI * 0.46, -ts.tiltZ * 0.6); _tq.setFromEuler(_te);
        _tm.compose(_tp, _tq, _ts);
        tuftIM.setMatrixAt(f * 2 + 1, _tm); tuftIM.setColorAt(f * 2 + 1, _tc);
      }
      tuftIM.instanceMatrix.needsUpdate = true;
      if (tuftIM.instanceColor) tuftIM.instanceColor.needsUpdate = true;
      group.add(tuftIM);
    }
  } else {
    // v24: Sculpted cliff platforms for ALL surface types (never flat boxes!)
    const isDeepGround = (p.y + p.h >= levelH - 48) || (p.h >= 120);
    const extraDeep = isDeepGround ? 14.0 : 0.0;
    const visualH = h + extraDeep;
    const capH = Math.min(0.46, Math.max(0.24, h * 0.26));
    const baseMat = getSurfaceMaterial(p.kind, w, visualH);

    // Check adjacent platforms so cliff outcrops only appear on genuinely EXPOSED edges
    let hasLeftNeighbor = false, hasRightNeighbor = false;
    if (activeLevel && Array.isArray(activeLevel.platforms)) {
      for (const op of activeLevel.platforms) {
        if (op === p || op.solid === false) continue;
        const yOverlap = (op.y < p.y + p.h - 4) && (op.y + op.h > p.y + 4);
        if (!yOverlap) continue;
        if (Math.abs((op.x + op.w) - p.x) <= 10) hasLeftNeighbor = true;
        if (Math.abs(op.x - (p.x + p.w)) <= 10) hasRightNeighbor = true;
      }
    }

    const segX = Math.max(2, Math.min(16, Math.round(w / 1.4)));
    const segY = isDeepGround ? 9 : Math.max(2, Math.min(6, Math.round(visualH / 1.2)));
    const bodyGeo = scaleGeoUV(new THREE.BoxGeometry(w, visualH, depth, segX, segY, 1), Math.max(1, Math.round(w / 2.2)), Math.max(1, Math.round(visualH / 1.8)));
    const bPos = bodyGeo.attributes.position;
    const worldCenterX = toWX(p.x + p.w / 2);

    // Displace exposed left/right walls into rugged stepped cliff silhouettes
    for (let vi = 0; vi < bPos.count; vi++) {
      let vx = bPos.getX(vi);
      const vy = bPos.getY(vi);
      let vz = bPos.getZ(vi);
      const edgeFrac = Math.abs(vx) / Math.max(0.5, w * 0.5);
      const depthFrac = Math.max(0, Math.min(1, (visualH * 0.5 - vy) / Math.max(0.5, visualH)));
      const sideSign = Math.sign(vx);
      const exposed = (sideSign < 0 && !hasLeftNeighbor) || (sideSign > 0 && !hasRightNeighbor);
      if (exposed && edgeFrac > 0.90 && depthFrac > 0.05) {
        const crag = fbm2D(vy * 0.52 + sideSign * 2.3, vz * 0.62 + worldCenterX * 0.12, 3, 2, 71) - 0.45;
        const ledge = Math.sin(vy * 1.55 + worldCenterX * 0.25) * 0.16;
        const flare = depthFrac * 0.26;
        vx += sideSign * (crag * 0.55 + ledge + flare);
        vz += (fbm2D(vy * 0.5, vx * 0.4, 2, 2, 73) - 0.5) * 0.22;
        bPos.setXYZ(vi, vx, vy, vz);
      }
    }
    bodyGeo.computeVertexNormals();
    const bodyMesh = new THREE.Mesh(bodyGeo, baseMat);
    bodyMesh.position.y = -extraDeep * 0.5;
    bodyMesh.receiveShadow = true;
    bodyMesh.castShadow = true;
    group.add(bodyMesh);

    // Surface-specific overhanging beveled top cap & craft trim
    const capMat = getSharedPlatformCapMat(p.kind);
    const capMesh = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, capH, depth + 0.16), capMat);
    capMesh.position.y = h * 0.5 - capH * 0.46;
    capMesh.receiveShadow = true;
    capMesh.castShadow = true;
    group.add(capMesh);

    // Wood cross-beam joists & brass corner bolts along front rim
    if (p.kind === 'wood' || p.kind === 'crate') {
      const frontBeam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.18, 0.14, 0.14), sharedBeamMat);
      frontBeam.position.set(0, h * 0.5 - capH - 0.04, depth * 0.5 + 0.06);
      group.add(frontBeam);
      const boltCount = Math.max(2, Math.min(6, Math.round(w / 1.8)));
      if (canBatchStatic) {
        for (let bi = 0; bi < boltCount; bi++) {
          const bx = -w * 0.44 + (bi / Math.max(1, boltCount - 1)) * w * 0.88;
          pushStaticInst('plat_wood_bolt', sharedBoltGeo, sharedBoltMat, bx, h * 0.5 - capH - 0.04, depth * 0.5 + 0.13, 0, 0, 0, 1, 1, 1);
        }
      } else {
        const boltIM = new THREE.InstancedMesh(sharedBoltGeo, sharedBoltMat, boltCount);
        for (let bi = 0; bi < boltCount; bi++) {
          const bx = -w * 0.44 + (bi / Math.max(1, boltCount - 1)) * w * 0.88;
          _tmpObj3D.position.set(bx, h * 0.5 - capH - 0.04, depth * 0.5 + 0.13);
          _tmpObj3D.rotation.set(0, 0, 0);
          _tmpObj3D.scale.setScalar(1.0);
          _tmpObj3D.updateMatrix();
          boltIM.setMatrixAt(bi, _tmpObj3D.matrix);
        }
        boltIM.instanceMatrix.needsUpdate = true;
        group.add(boltIM);
      }
      if (p.crumble) {
        for (let ci = -1; ci <= 1; ci += 2) {
          const seam = new THREE.Mesh(new THREE.BoxGeometry(0.11, capH + 0.04, depth + 0.19), sharedCrumbleCrackMat);
          seam.position.set(ci * w * 0.22, h * 0.5 - capH * 0.46, 0);
          group.add(seam);
        }
      }
      if (p.move) {
        // v37/v73: Underside brass carriage bracket + shared amber guide beacon (reuses sharedStarGeo in SHARED_GEOS)
        const railMat = sharedRailMat;
        const carriage = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.12, depth * 0.42), railMat);
        carriage.position.set(0, -h * 0.5 - 0.06, 0);
        group.add(carriage);
        const beacon = new THREE.Mesh(sharedStarGeo, sharedMoveBeaconMat);
        beacon.position.set(0, h * 0.5 - capH - 0.04, depth * 0.5 + 0.16);
        group.add(beacon);
      }
    }

    // v41 + v1.1.1: Translucent glacier icicle prisms along front edge (stage-wide batched when static)
    if (p.kind === 'ice') {
      const icCount = Math.max(3, Math.min(10, Math.round(w / 1.15)));
      if (canBatchStatic) {
        for (let ii = 0; ii < icCount; ii++) {
          const ix = -w * 0.44 + (ii + 0.5) * (w * 0.88 / icCount);
          const lenSc = 0.68 + hash2(ii, p.x, 53) * 0.92;
          pushStaticInst('plat_ice_crystal', sharedIceCrystalGeo, sharedIceCrystalMat, ix, h * 0.5 - capH - 0.14 * lenSc, depth * 0.5 + 0.06, Math.PI, hash2(ii, p.y, 59) * Math.PI, (hash2(ii, p.x, 61) - 0.5) * 0.14, 0.85, lenSc, 0.85);
        }
      } else {
        const icIM = new THREE.InstancedMesh(sharedIceCrystalGeo, sharedIceCrystalMat, icCount);
        for (let ii = 0; ii < icCount; ii++) {
          const ix = -w * 0.44 + (ii + 0.5) * (w * 0.88 / icCount);
          const lenSc = 0.68 + hash2(ii, p.x, 53) * 0.92;
          _tmpObj3D.position.set(ix, h * 0.5 - capH - 0.14 * lenSc, depth * 0.5 + 0.06);
          _tmpObj3D.rotation.set(Math.PI, hash2(ii, p.y, 59) * Math.PI, (hash2(ii, p.x, 61) - 0.5) * 0.14);
          _tmpObj3D.scale.set(0.85, lenSc, 0.85);
          _tmpObj3D.updateMatrix();
          icIM.setMatrixAt(ii, _tmpObj3D.matrix);
        }
        icIM.instanceMatrix.needsUpdate = true;
        group.add(icIM);
      }
    }

    // Chocolate glossy drip lip along front rim (v1.1.1: stage-wide batched when static)
    if (p.kind === 'chocolate') {
      const dripCount = Math.max(3, Math.min(10, Math.round(w / 1.1)));
      if (canBatchStatic) {
        for (let di = 0; di < dripCount; di++) {
          const dx = -w * 0.45 + (di + 0.5) * (w * 0.90 / dripCount);
          const dropLen = 0.7 + hash2(di, p.x, 41) * 1.15;
          pushStaticInst('plat_choc_drip', sharedDripGeo, capMat, dx, h * 0.5 - capH - dropLen * 0.08, depth * 0.5 + 0.06, 0, 0, 0, 0.85, dropLen, 0.45);
        }
      } else {
        const dripIM = new THREE.InstancedMesh(sharedDripGeo, capMat, dripCount);
        for (let di = 0; di < dripCount; di++) {
          const dx = -w * 0.45 + (di + 0.5) * (w * 0.90 / dripCount);
          const dropLen = 0.7 + hash2(di, p.x, 41) * 1.15;
          _tmpObj3D.position.set(dx, h * 0.5 - capH - dropLen * 0.08, depth * 0.5 + 0.06);
          _tmpObj3D.rotation.set(0, 0, 0);
          _tmpObj3D.scale.set(0.85, dropLen, 0.45);
          _tmpObj3D.updateMatrix();
          dripIM.setMatrixAt(di, _tmpObj3D.matrix);
        }
        dripIM.instanceMatrix.needsUpdate = true;
        group.add(dripIM);
      }
    }

    // Instanced cliff boulders / ice crystals / stone strata on EXPOSED left & right edges (v1.1.1: stage-wide batched when static)
    const sides = [];
    if (!hasLeftNeighbor) sides.push(-1);
    if (!hasRightNeighbor) sides.push(1);
    if (sides.length > 0) {
      const cliffRows = isDeepGround ? (isMobileViewport() ? 6 : 8) : Math.max(2, Math.min(4, Math.ceil(h / 1.1)));
      const cliffCount = cliffRows * sides.length * 2;
      const cliffKey = (p.kind === 'ice')
        ? 'plat_cliff_ice'
        : (p.kind === 'chocolate')
          ? 'plat_cliff_choc'
          : 'plat_cliff_rock';
      const cliffMat = (p.kind === 'ice')
        ? sharedIceCliffMat
        : (p.kind === 'chocolate')
          ? sharedChocCliffMat
          : sharedCliffRockMat;
      const cliffIM = canBatchStatic ? null : new THREE.InstancedMesh(sharedCliffRockGeo, cliffMat, cliffCount);
      const _cm = _cliffM, _cp = _cliffP, _cq = _cliffQ, _cs = _cliffS, _ce = _cliffE, _cc = _cliffC;
      let ci = 0;
      const cliffTopY = h * 0.5 - capH - 0.25;
      const cliffSpanY = Math.min(visualH - 0.5, isDeepGround ? 9.5 : h);
      for (const side of sides) {
        for (let r = 0; r < cliffRows; r++) {
          for (let k = 0; k < 2; k++) {
            const rf = (r + 0.2 + hash2(r * 3 + k, p.x + side * 7, 113) * 0.65) / cliffRows;
            const cy = cliffTopY - rf * cliffSpanY;
            const cz = (k === 0 ? 0.52 : -0.46) * (depth * 0.42) + (hash2(r, k + side * 5, 119) - 0.5) * 0.52;
            const outX = side * (w * 0.5 - 0.06 + (hash2(r + k, p.y, 127) - 0.28) * 0.28);
            const scX = 0.55 + hash2(r, k, 131) * 0.65;
            const scY = (p.kind === 'ice' ? 0.7 : 0.48) + hash2(r, k, 137) * 0.82;
            const scZ = 0.65 + hash2(r, k, 139) * 0.72;
            const rx = hash2(r, k, 149) * 0.75, ry = hash2(r, k, 151) * Math.PI, rz = hash2(r, k, 157) * 0.55;
            const shade = 0.76 + hash2(r * 5 + k, side, 163) * 0.30 - rf * 0.16;
            if (canBatchStatic) {
              pushStaticInst(cliffKey, sharedCliffRockGeo, cliffMat, outX, cy, cz, rx, ry, rz, scX, scY, scZ, shade * 0.98, shade * 0.95, shade * 0.92);
            } else {
              _cp.set(outX, cy, cz);
              _ce.set(rx, ry, rz);
              _cq.setFromEuler(_ce);
              _cs.set(scX, scY, scZ);
              _cm.compose(_cp, _cq, _cs);
              cliffIM.setMatrixAt(ci, _cm);
              _cc.setRGB(shade * 0.98, shade * 0.95, shade * 0.92);
              cliffIM.setColorAt(ci, _cc);
              ci++;
            }
          }
        }
      }
      if (cliffIM) {
        cliffIM.instanceMatrix.needsUpdate = true;
        if (cliffIM.instanceColor) cliffIM.instanceColor.needsUpdate = true;
        group.add(cliffIM);
      }
    }

    if (p.kind === 'spring') {
      const tramp = cloneScultaModel('trampoline', 1.15);
      tramp.position.set(0, h / 2 - 0.05, 0);
      group.add(tramp);
      dynamicObjects.trampolines.push({
        platform: p, mesh: tramp, baseY: tramp.position.y,
        baseScale: 1.15, comp: 0, vel: 0
      });
    }
  }

  // v59: Realistic biome-matched 3D trees, mossy boulders, lanterns & wildflowers behind non-moving platforms
  if (!p.move && !p.crumble && p.kind !== 'spring' && w >= 4.0) {
    if (!createPlatformMesh._scenic) {
      const trunkGeo = new THREE.CylinderGeometry(0.11, 0.21, 1.45, 7);
      const flareGeo = new THREE.ConeGeometry(0.28, 0.34, 7);
      const puffGeo = new THREE.IcosahedronGeometry(0.66, 1);
      const pineTierGeo = new THREE.ConeGeometry(0.76, 1.15, 7);
      const rockGeo = new THREE.DodecahedronGeometry(0.32, 0);
      const postGeo = new THREE.CylinderGeometry(0.055, 0.068, 0.88, 6);
      const bulbGeo = new THREE.SphereGeometry(0.11, 8, 8);
      const tuftGeo = new THREE.ConeGeometry(0.16, 0.34, 5);
      for (const g of [trunkGeo, flareGeo, puffGeo, pineTierGeo, rockGeo, postGeo, bulbGeo, tuftGeo]) SHARED_GEOS.add(g);
      const mkMat = (opts) => { const m = new THREE.MeshStandardMaterial(opts); m.userData.shared = true; return m; };
      createPlatformMesh._scenic = {
        trunkGeo, flareGeo, puffGeo, pineTierGeo, rockGeo, postGeo, bulbGeo, tuftGeo,
        barkMat: mkMat({ color: '#6b4423', roughness: 0.94 }),
        darkBarkMat: mkMat({ color: '#4a3222', roughness: 0.95 }),
        leafLushMat: mkMat({ color: '#2f8540', roughness: 0.82 }),
        leafSunMat: mkMat({ color: '#5cb84d', roughness: 0.78 }),
        leafShadeMat: mkMat({ color: '#1e5c2e', roughness: 0.88 }),
        pineMat: mkMat({ color: '#1f5e4b', roughness: 0.84 }),
        pineFrostMat: mkMat({ color: '#94c5cc', roughness: 0.72 }),
        rockMat: mkMat({ color: '#78716c', roughness: 0.92 }),
        mossRockMat: mkMat({ color: '#576850', roughness: 0.90 }),
        flowerMat: mkMat({ color: '#facc15', roughness: 0.70 }),
        flowerPinkMat: mkMat({ color: '#f472b6', roughness: 0.70 }),
        lanternMat: mkMat({ color: '#fef08a', emissive: '#f59e0b', emissiveIntensity: 1.4, roughness: 0.3 })
      };
    }
    const S = createPlatformMesh._scenic;
    const lvlId = (typeof currentLevelId === 'string') ? currentLevelId : '';
    const isAlpine = (lvlId === 'stage-07' || lvlId === 'stage-08' || lvlId === 'stage-09' || p.kind === 'ice');
    const isNight = (lvlId === 'stage-08' || lvlId === 'stage-09');
    const topY = h / 2;
    // v1.0.89 + v1.1.1: Stage-wide InstancedMesh scenic & platform detail batching
    const pushScenic = (key, geo, mat, lx, ly, lz, rx, ry, rz, sx, sy, sz, castShadow = false) => {
      if (scenicBatch) {
        let bucket = scenicBatch.get(key);
        if (!bucket) {
          bucket = { geo, mat, castShadow, items: [] };
          scenicBatch.set(key, bucket);
        }
        bucket.items.push(baseWX + lx, baseWY + ly, lz, rx, ry, rz, sx, sy, sz);
      } else {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(lx, ly, lz);
        m.rotation.set(rx, ry, rz);
        m.scale.set(sx, sy, sz);
        if (castShadow) m.castShadow = true;
        group.add(m);
      }
    };
    const treeSlots = Math.max(1, Math.min(5, Math.floor(w / 4.2)));
    const barkKey = isAlpine ? 'darkBark' : 'bark';
    const barkMat = isAlpine ? S.darkBarkMat : S.barkMat;
    for (let ti = 0; ti < treeSlots; ti++) {
      const frac = (ti + 0.5) / treeSlots;
      const jitter = (hash2(p.x + ti * 31, p.y, 41) - 0.5) * Math.min(1.6, w / (treeSlots * 1.8));
      const tx = -w * 0.44 + frac * (w * 0.88) + jitter;
      const tz = -1.16 - hash2(p.x, ti * 19, 53) * 0.38;
      const sc = 0.82 + hash2(ti * 17, p.x, 67) * 0.52;

      pushScenic('trunk_' + barkKey, S.trunkGeo, barkMat, tx, topY + 0.70 * sc, tz, 0, 0, 0, sc, sc, sc, true);
      pushScenic('flare_' + barkKey, S.flareGeo, barkMat, tx, topY + 0.14 * sc, tz, 0, 0, 0, sc, sc, sc, false);

      if (isAlpine) {
        for (let k = 0; k < 3; k++) {
          const isFrostTip = (k === 2 && lvlId === 'stage-07');
          const ks = 1.08 - k * 0.24;
          pushScenic(
            isFrostTip ? 'pine_frost' : 'pine_std',
            S.pineTierGeo,
            isFrostTip ? S.pineFrostMat : S.pineMat,
            tx, topY + (1.25 + k * 0.62) * sc, tz,
            0, k * 0.7, 0,
            ks * sc, 0.95 * sc, ks * sc,
            false
          );
        }
      } else {
        const crownSpec = [
          { x: 0, y: 1.72, z: 0, s: 1.05, k: 'puff_lush', m: S.leafLushMat },
          { x: -0.44, y: 1.48, z: 0.12, s: 0.78, k: 'puff_shade', m: S.leafShadeMat },
          { x: 0.46, y: 1.54, z: -0.08, s: 0.82, k: 'puff_lush', m: S.leafLushMat },
          { x: 0.08, y: 2.08, z: 0.10, s: 0.74, k: 'puff_sun', m: S.leafSunMat }
        ];
        for (let k = 0; k < crownSpec.length; k++) {
          const cs = crownSpec[k];
          pushScenic(
            cs.k, S.puffGeo, cs.m,
            tx + cs.x * sc, topY + cs.y * sc, tz + cs.z * sc,
            0, 0, 0,
            cs.s * sc, cs.s * 0.86 * sc, cs.s * sc,
            false
          );
        }
      }
    }

    const detailCount = Math.max(2, Math.min(6, Math.floor(w / 2.6)));
    for (let di = 0; di < detailCount; di++) {
      const dx = -w * 0.45 + ((di + 0.35) / detailCount) * (w * 0.9);
      const dz = -0.95 - hash2(di * 13, p.x, 73) * 0.45;
      const roll = hash2(p.x + di * 29, p.y, 79);
      if (roll < 0.42) {
        const rs = 0.65 + hash2(di, p.y, 83) * 0.75;
        pushScenic(
          isAlpine ? 'rock_alp' : 'rock_moss',
          S.rockGeo,
          isAlpine ? S.rockMat : S.mossRockMat,
          dx, topY + rs * 0.16, dz,
          roll * 2, di * 1.1, roll,
          rs * 1.2, rs * 0.72, rs,
          false
        );
      } else if (isNight && roll < 0.72) {
        pushScenic('post_dark', S.postGeo, S.darkBarkMat, dx, topY + 0.42, dz, 0, 0, 0, 1, 1, 1, false);
        pushScenic('bulb_lantern', S.bulbGeo, S.lanternMat, dx, topY + 0.90, dz, 0, 0, 0, 1, 1, 1, false);
      } else {
        pushScenic('tuft_lush', S.tuftGeo, S.leafLushMat, dx, topY + 0.14, dz, 0, 0, 0, 1, 1, 1, false);
        const isYellow = (di % 2 === 0);
        pushScenic(
          isYellow ? 'fl_yellow' : 'fl_pink',
          S.bulbGeo,
          isYellow ? S.flowerMat : S.flowerPinkMat,
          dx + 0.06, topY + 0.28, dz + 0.04,
          0, 0, 0,
          0.65, 0.65, 0.65,
          false
        );
      }
    }
  }

  group.position.set(toWX(p.x + p.w / 2), toWY(p.y + p.h / 2, levelH), 0);
  return group;
}

function disposeObjectTree(root) {
  root.traverse((obj) => {
    // v1.0.77: Free InstancedMesh GPU instanceMatrix/instanceColor buffers on stage clear
    if (obj.isInstancedMesh && typeof obj.dispose === 'function') {
      obj.dispose();
    }
    if (obj.geometry && !SHARED_GEOS.has(obj.geometry)) {
      obj.geometry.dispose();
    }
    if (!obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (!m || (m.userData && m.userData.shared)) continue;
      if (m.map && m.map.userData && m.map.userData.isClone) m.map.dispose();
      if (m.normalMap && m.normalMap.userData && m.normalMap.userData.isClone) m.normalMap.dispose();
      if (m.roughnessMap && m.roughnessMap.userData && m.roughnessMap.userData.isClone) m.roughnessMap.dispose();
      m.dispose();
    }
  });
}

function clearWorld() {
  while (worldGroup.children.length > 0) {
    const child = worldGroup.children[0];
    disposeObjectTree(child);
    worldGroup.remove(child);
  }
  shamanPlatforms = [];
  dynamicObjects.markers = [];
  dynamicObjects.farmPlots = [];
  dynamicObjects.shamanMeshes = [];
  dynamicObjects.trampolines = [];
  dynamicObjects.checkpoints = [];
  dynamicObjects.movingPlatforms = [];
  dynamicObjects.crumblePlatforms = [];
  dynamicObjects.updrafts = [];
  dynamicObjects.updraftRingsIM = null;
  dynamicObjects.updraftStreamsIM = null;
  dynamicObjects.updraftParticlesIM = null;
  dynamicObjects.updraftFans = [];
  dynamicObjects.boostRings = [];
  dynamicObjects.boostRingsIM = null;
  dynamicObjects.mistRibbons = [];
  dynamicObjects.mistRibbonsIM = null;
  dynamicObjects.coinsIM = null;
  dynamicObjects.coins = [];
  dynamicObjects.vineMesh = null;
  dynamicObjects.vineAnchor = null;
  dynamicObjects.rival = null;
  dynamicObjects.acornMesh = null;
  dynamicObjects.burrowMesh = null;
  dynamicObjects.contactShadow = null;
  dynamicObjects.sunGlow = null;
  dynamicObjects.pollenPoints = null;
  dynamicObjects.heroShadow = null;
  dynamicObjects.acornShadow = null;
  dynamicObjects.acornHalo = null;
  dynamicObjects.burrowPennants = [];
  dynamicObjects.butterfliesIM = null;
  dynamicObjects.butterflies = [];
  dynamicObjects.birdsIM = null;
  dynamicObjects.birds = [];
  dynamicObjects.ridgeMeshes = [];
  dynamicObjects.fgReedsIM = null;
  dynamicObjects.fgReeds = [];
  dynamicObjects.dandelionIM = null;
  dynamicObjects.dandelions = [];
  dynamicObjects.starfieldIM = null;
  dynamicObjects.stars = [];
  dynamicObjects.foliage = [];
  dynamicObjects.clouds = [];
  dynamicObjects.cloudsIM = null;
  dynamicObjects.godRays = [];
  dynamicObjects.windLeaves = [];
  dynamicObjects.windLeavesIM = null;
  dynamicObjects.fireflies = [];
  dynamicObjects.firefliesIM = null;
  dynamicObjects.acornLight = null;
  dynamicObjects.burrowLight = null;
  dustIM = null;
  fxIM = null;
  dustPool = [];
  fxPool = [];
  dustActiveCount = 0;
  fxActiveCount = 0;
  clearPopups();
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
  levelTime = 0;
  lastTimerStr = '';
  comboState.count = 0;
  comboState.maxCount = 1;
  comboState.timer = 0;
  questDirty = true;
  if (typeof HUD_DOM !== 'undefined' && HUD_DOM._state) {
    HUD_DOM._state.rankFirst = null;
    HUD_DOM._state.pPct = '';
    HUD_DOM._state.rPct = '';
    HUD_DOM._state.fPct = '';
    HUD_DOM._state.legTxt = '';
    HUD_DOM._state.jPct = -1;
    HUD_DOM._state.jMax = null;
    HUD_DOM._state.pAcorn = null;
    HUD_DOM._state.rAcorn = null;
  }
  const timerEl = document.getElementById('timer-num');
  if (timerEl) timerEl.textContent = '00:00.0';

  Object.assign(player, {
    x: spX, y: spY, prevX: spX, prevY: spY,
    vx: 0, vy: 0, prevVx: 0, accelX: 0, facing: 1, grounded: false, wasGrounded: false, onSurface: 'grass',
    coyoteTimer: 0, jumpBufferTimer: 0, wallCoyoteTimer: 0, wallCoyoteDir: 0, skidDustTimer: 0, rollBufferTimer: 0, rollCooldown: 0, jumpCutAllowed: false,
    squashY: 1.0, squashXZ: 1.0, squashYVel: 0, camShake: 0, earLag: 0, earLagVel: 0,
    wallDir: 0, rolling: 0, rollAngle: 0, prevRollAngle: 0, rollDir: 1,
    bodyPitch: 0, bodyRoll: 0, headPitch: 0, headYaw: 0,
    camAnchorY: spY, camVelX: 0, camVelY: 0, camVelZ: 0, camLookX: 0,
    hasAcorn: false, onVine: null, vineLaunchTimer: 0, vineGraceTimer: 0, vineGrabLock: false, plantTimer: 0,
    walkLeftSec: 0, walkRightSec: 0,
    landedMarkers: new Set(), touchedSurfaces: new Set(),
    usedVine: false, wallJumped: false, onPlatform: null, rodeMover: false, triggeredCrumble: false, usedUpdraft: false, usedBoostRing: false, plantedCount: 0, levelComplete: false,
    checkpoint: null, checkpointLit: false, lastSafeX: null, lastSafeY: null,
    wallDustTimer: 0, happyTimer: 0, exciteTimer: 0
  });

  // Build 3D Platforms (+ v1.0.89 stage-wide InstancedMesh scenic prop batching)
  const scenicBatch = new Map();
  for (const p of activeLevel.platforms) {
    if (p.move) {
      if (p.baseX === undefined) p.baseX = p.x;
      if (p.baseY === undefined) p.baseY = p.y;
      p.x = p.baseX;
      p.y = p.baseY;
      p.dx = 0;
      p.dy = 0;
    }
    const pMesh = createPlatformMesh(p, activeLevel.height, scenicBatch);
    worldGroup.add(pMesh);
    if (p.move) {
      dynamicObjects.movingPlatforms.push({
        platform: p,
        mesh: pMesh,
        baseWX: pMesh.position.x,
        baseWY: pMesh.position.y
      });
    }
    if (p.crumble) {
      p.crumbleState = 'solid';
      p.crumbleTimer = 0;
      p.collapsed = false;
      dynamicObjects.crumblePlatforms.push({
        platform: p,
        mesh: pMesh,
        baseWX: pMesh.position.x,
        baseWY: pMesh.position.y
      });
    }
  }
  if (scenicBatch.size > 0) {
    const _batchCol = loadLevel._batchCol || (loadLevel._batchCol = new THREE.Color());
    scenicBatch.forEach((bucket) => {
      const count = bucket.items.length / 9;
      if (count <= 0) return;
      const im = new THREE.InstancedMesh(bucket.geo, bucket.mat, count);
      if (bucket.castShadow) im.castShadow = true;
      im.frustumCulled = false;
      const cols = bucket.colors;
      for (let idx = 0, o = 0, co = 0; idx < count; idx++, o += 9, co += 3) {
        _tmpObj3D.position.set(bucket.items[o], bucket.items[o + 1], bucket.items[o + 2]);
        _tmpObj3D.rotation.set(bucket.items[o + 3], bucket.items[o + 4], bucket.items[o + 5]);
        _tmpObj3D.scale.set(bucket.items[o + 6], bucket.items[o + 7], bucket.items[o + 8]);
        _tmpObj3D.updateMatrix();
        im.setMatrixAt(idx, _tmpObj3D.matrix);
        if (cols) {
          _batchCol.setRGB(cols[co], cols[co + 1], cols[co + 2]);
          im.setColorAt(idx, _batchCol);
        }
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      worldGroup.add(im);
    });
  }

  // v59: Sculpted 3D Spinning Wind-Fan Turbines + Swirling Air-Streams + 18 Rising Wind Particles per Updraft
  const levelUpdrafts = activeLevel.updrafts || [];
  if (levelUpdrafts.length > 0) {
    if (!loadLevel._fanShared) {
      const ductGeo = new THREE.CylinderGeometry(1.0, 1.08, 0.42, 18, 1, false);
      const rimGeo = new THREE.TorusGeometry(1.02, 0.09, 10, 24);
      const hubGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.26, 12);
      const bladeGeo = new THREE.BoxGeometry(0.82, 0.045, 0.24);
      const barGeo = new THREE.BoxGeometry(1.96, 0.045, 0.055);
      const moteGeo = new THREE.OctahedronGeometry(0.085, 0);
      for (const g of [ductGeo, rimGeo, hubGeo, bladeGeo, barGeo, moteGeo]) SHARED_GEOS.add(g);
      const mkM = (o) => { const m = new THREE.MeshStandardMaterial(o); m.userData.shared = true; return m; };
      const moteMat = new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.82, depthWrite: false });
      moteMat.userData.shared = true;
      loadLevel._fanShared = {
        ductGeo, rimGeo, hubGeo, bladeGeo, barGeo, moteGeo, moteMat,
        ductMat: mkM({ color: '#334155', roughness: 0.48, metalness: 0.62 }),
        rimMat: mkM({ color: '#64748b', roughness: 0.36, metalness: 0.72 }),
        hubMat: mkM({ color: '#f59e0b', roughness: 0.32, metalness: 0.68 }),
        bladeMat: mkM({ color: '#cbd5e1', roughness: 0.35, metalness: 0.58 })
      };
    }
    const FS = loadLevel._fanShared;
    const STREAMS_PER = 12;
    const MOTES_PER = 18;
    const updraftStreamsIM = new THREE.InstancedMesh(sharedUpdraftStreamGeo, sharedUpdraftColMat, levelUpdrafts.length * STREAMS_PER);
    const updraftRingsIM = new THREE.InstancedMesh(sharedUpdraftRingGeo, sharedUpdraftRingMat, levelUpdrafts.length * 3);
    const updraftParticlesIM = new THREE.InstancedMesh(FS.moteGeo, FS.moteMat, levelUpdrafts.length * MOTES_PER);
    updraftStreamsIM.frustumCulled = false;
    updraftRingsIM.frustumCulled = false;
    updraftParticlesIM.frustumCulled = false;

    for (let ui = 0; ui < levelUpdrafts.length; ui++) {
      const ud = levelUpdrafts[ui];
      const uwx = toWX(ud.x + ud.w * 0.5);
      const uwy = toWY(ud.y, activeLevel.height);
      const uwW = ud.w * SCALE;
      const uwH = ud.h * SCALE;

      const fanGrp = new THREE.Group();
      const fanRadius = Math.max(0.9, uwW * 0.46);
      fanGrp.position.set(uwx, uwy - 0.16, 0);
      const duct = new THREE.Mesh(FS.ductGeo, FS.ductMat);
      duct.scale.set(fanRadius, 1.0, fanRadius * 0.72);
      fanGrp.add(duct);
      const rim = new THREE.Mesh(FS.rimGeo, FS.rimMat);
      rim.rotation.x = Math.PI * 0.5;
      rim.position.y = 0.21;
      rim.scale.set(fanRadius, fanRadius * 0.72, 1);
      fanGrp.add(rim);
      for (let gi = 0; gi < 2; gi++) {
        const bar = new THREE.Mesh(FS.barGeo, FS.rimMat);
        bar.position.y = 0.22;
        bar.rotation.y = gi * Math.PI * 0.5;
        bar.scale.set(fanRadius, 1, 1);
        fanGrp.add(bar);
      }
      const rotor = new THREE.Group();
      rotor.position.y = 0.08;
      const hub = new THREE.Mesh(FS.hubGeo, FS.hubMat);
      rotor.add(hub);
      for (let bi = 0; bi < 4; bi++) {
        const bWrap = new THREE.Group();
        bWrap.rotation.y = (bi / 4) * Math.PI * 2;
        const blade = new THREE.Mesh(FS.bladeGeo, FS.bladeMat);
        blade.position.set(fanRadius * 0.46, 0, 0);
        blade.scale.set(fanRadius * 0.92, 1, 1);
        blade.rotation.x = 0.42;
        bWrap.add(blade);
        rotor.add(bWrap);
      }
      fanGrp.add(rotor);
      worldGroup.add(fanGrp);
      dynamicObjects.updraftFans.push({ group: fanGrp, rotor, baseY: uwy - 0.16, boostSpin: 0 });

      for (let si = 0; si < STREAMS_PER; si++) {
        const ang = (si / STREAMS_PER) * Math.PI * 2;
        const rad = uwW * (0.16 + (si % 3) * 0.13);
        _tmpObj3D.position.set(uwx + Math.cos(ang) * rad, uwy + (si / STREAMS_PER) * uwH, Math.sin(ang) * rad * 0.55);
        _tmpObj3D.rotation.set(0, ang, 0);
        _tmpObj3D.scale.set(1.0, 0.95 + (si % 3) * 0.25, 1.0);
        _tmpObj3D.updateMatrix();
        updraftStreamsIM.setMatrixAt(ui * STREAMS_PER + si, _tmpObj3D.matrix);
      }
      for (let ri = 0; ri < 3; ri++) {
        _tmpObj3D.position.set(uwx, uwy + (ri / 3) * uwH, 0);
        _tmpObj3D.rotation.set(Math.PI * 0.5, 0, ri);
        _tmpObj3D.scale.set(uwW * 0.78, uwW * 0.78, 1);
        _tmpObj3D.updateMatrix();
        updraftRingsIM.setMatrixAt(ui * 3 + ri, _tmpObj3D.matrix);
      }
      for (let mi = 0; mi < MOTES_PER; mi++) {
        _tmpObj3D.position.set(uwx, uwy + (mi / MOTES_PER) * uwH, 0);
        _tmpObj3D.rotation.set(0, mi, 0);
        _tmpObj3D.scale.setScalar(0.8);
        _tmpObj3D.updateMatrix();
        updraftParticlesIM.setMatrixAt(ui * MOTES_PER + mi, _tmpObj3D.matrix);
      }
      dynamicObjects.updrafts.push({ data: ud, uwW, uwH, uwx, uwy, streamsPer: STREAMS_PER, motesPer: MOTES_PER });
    }
    updraftStreamsIM.instanceMatrix.needsUpdate = true;
    updraftRingsIM.instanceMatrix.needsUpdate = true;
    updraftParticlesIM.instanceMatrix.needsUpdate = true;
    worldGroup.add(updraftStreamsIM);
    worldGroup.add(updraftRingsIM);
    worldGroup.add(updraftParticlesIM);
    dynamicObjects.updraftStreamsIM = updraftStreamsIM;
    dynamicObjects.updraftRingsIM = updraftRingsIM;
    dynamicObjects.updraftParticlesIM = updraftParticlesIM;
  }

  // v53: Build Directional Wind-Jet Booster Gates (slate aero frame + 4 turbine fins + glowing cyan conduit + animated twin forward arrows)
  const levelBoostRings = activeLevel.boostRings || [];
  if (levelBoostRings.length > 0) {
    for (let bi = 0; bi < levelBoostRings.length; bi++) {
      const br = levelBoostRings[bi];
      const bwx = toWX(br.x);
      const bwy = toWY(br.y, activeLevel.height);
      const launchAngle = Math.atan2(-(br.vy || 0), br.vx || 1);
      const gate = new THREE.Group();
      gate.position.set(bwx, bwy, 0);
      gate.rotation.z = launchAngle;

      // Outer octagonal aero-turbine housing (aligned perpendicular to launch axis)
      const frame = new THREE.Mesh(sharedBoostRingGeo, sharedBoostFrameMat);
      frame.rotation.y = Math.PI * 0.42;
      frame.rotation.z = Math.PI / 8;
      gate.add(frame);

      // Inner glowing cyan wind conduit
      const inner = new THREE.Mesh(sharedBoostInnerGeo, sharedBoostRingMat);
      inner.rotation.y = Math.PI * 0.42;
      gate.add(inner);

      // 4 symmetrical turbine wing-fins around the outer rim
      for (let fi = 0; fi < 4; fi++) {
        const a = fi * Math.PI * 0.5 + Math.PI * 0.25;
        const fin = new THREE.Mesh(sharedBoostFinGeo, sharedBoostFrameMat);
        fin.position.set(0, Math.sin(a) * 0.84, Math.cos(a) * 0.36);
        fin.rotation.x = a;
        gate.add(fin);
      }

      // Twin animated 3D directional chevron arrows pointing strictly along +X (launchAngle)
      const chevrons = [];
      for (let ci = 0; ci < 2; ci++) {
        const arrow = new THREE.Mesh(sharedBoostArrowGeo, sharedBoostArrowMat);
        arrow.rotation.z = -Math.PI * 0.5;
        arrow.position.set(-0.22 + ci * 0.44, 0, 0);
        gate.add(arrow);
        chevrons.push(arrow);
      }

      worldGroup.add(gate);
      dynamicObjects.boostRings.push({
        data: br, wx: bwx, wy: bwy, launchAngle,
        mesh: gate, innerMesh: inner, chevrons,
        cooldown: 0, pop: 0, phase: bi * 1.4
      });
    }
  }

  // v27: Build Handcrafted 3D Meadow Lantern Checkpoint Posts
  for (const cp of (activeLevel.checkpoints || [])) {
    const cpGroup = new THREE.Group();
    const postMat = sharedCpPostMat;
    const ironMat = sharedCpIronMat;
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#cbd5e1', emissive: '#64748b', emissiveIntensity: 0.22,
      roughness: 0.25, metalness: 0.1
    });

    const baseStone = new THREE.Mesh(sharedCpBaseGeo, ironMat);
    baseStone.position.y = 0.08;
    cpGroup.add(baseStone);

    const post = new THREE.Mesh(sharedCpPostGeo, postMat);
    post.position.y = 0.98;
    cpGroup.add(post);

    const arm = new THREE.Mesh(sharedCpArmGeo, postMat);
    arm.position.set(0.24, 1.82, 0);
    cpGroup.add(arm);

    const brace = new THREE.Mesh(sharedCpBraceGeo, postMat);
    brace.position.set(0.14, 1.66, 0);
    brace.rotation.z = 0.78;
    cpGroup.add(brace);

    const lanternPivot = new THREE.Group();
    lanternPivot.position.set(0.46, 1.78, 0);

    const chain = new THREE.Mesh(sharedCpChainGeo, ironMat);
    chain.position.y = -0.09;
    lanternPivot.add(chain);

    const cap = new THREE.Mesh(sharedCpCapGeo, ironMat);
    cap.position.y = -0.22;
    lanternPivot.add(cap);

    const glass = new THREE.Mesh(sharedCpGlassGeo, glassMat);
    glass.position.y = -0.42;
    lanternPivot.add(glass);

    const bottom = new THREE.Mesh(sharedCpBottomGeo, ironMat);
    bottom.position.y = -0.59;
    lanternPivot.add(bottom);

    const glowLight = new THREE.PointLight('#fbbf24', 0.0, 5.5);
    glowLight.position.set(0, -0.42, 0.25);
    lanternPivot.add(glowLight);

    const haloRing = new THREE.Mesh(sharedCpHaloGeo, sharedCpHaloMat);
    haloRing.userData.shared = true;
    haloRing.position.set(0, -0.42, 0);
    haloRing.visible = false;
    lanternPivot.add(haloRing);

    cpGroup.add(lanternPivot);
    cpGroup.position.set(toWX(cp.x), toWY(cp.y, activeLevel.height), -0.35);
    worldGroup.add(cpGroup);
    dynamicObjects.checkpoints.push({
      data: cp,
      group: cpGroup,
      pivot: lanternPivot,
      glassMat,
      glowLight,
      haloRing,
      lit: false,
      swingAngle: 0,
      swingVel: 0
    });
  }

  // v31: Build 1-draw-call Instanced Collectible Meadow Coins along jump arcs
  const levelCoins = activeLevel.coins || [];
  if (levelCoins.length > 0) {
    const coinsIM = new THREE.InstancedMesh(sharedCoinGeo, sharedCoinMat, levelCoins.length);
    for (let i = 0; i < levelCoins.length; i++) {
      const c = levelCoins[i];
      const wx = toWX(c.x), wy = toWY(c.y, activeLevel.height);
      _tmpObj3D.position.set(wx, wy, 0);
      _tmpObj3D.rotation.set(0, i * 0.55, 0);
      _tmpObj3D.scale.setScalar(1.0);
      _tmpObj3D.updateMatrix();
      coinsIM.setMatrixAt(i, _tmpObj3D.matrix);
      dynamicObjects.coins.push({ x: c.x, y: c.y, wx, wy, collected: false, phase: i * 0.65 });
    }
    coinsIM.instanceMatrix.needsUpdate = true;
    worldGroup.add(coinsIM);
    dynamicObjects.coinsIM = coinsIM;
  }

  // Build Detailed Jump Target Markers (layered gilded ring + inner crystal ring + subtle glow column)
  for (const jt of activeLevel.jumpTargets) {
    const mkGroup = new THREE.Group();
    const outerRing = new THREE.Mesh(sharedMarkerOuterGeo, sharedMarkerOuterMat);
    const innerRing = new THREE.Mesh(sharedMarkerInnerGeo, sharedMarkerInnerMat);
    const beaconCol = new THREE.Mesh(sharedMarkerBeaconGeo, sharedMarkerBeaconMat);
    beaconCol.rotation.x = Math.PI / 2;
    beaconCol.position.z = -0.68;
    mkGroup.add(outerRing, innerRing, beaconCol);
    mkGroup.rotation.x = Math.PI / 2;
    mkGroup.position.set(toWX(jt.x), toWY(jt.y, activeLevel.height) + 0.09, 0);
    worldGroup.add(mkGroup);
    dynamicObjects.markers.push({ data: jt, mesh: mkGroup });
  }

  // Build Detailed Braided Meadow Vine / Rope with wooden branch anchor, spiraled leaves & woven grip knot
  if (activeLevel.vines.length > 0) {
    const v = activeLevel.vines[0];
    const pivot = new THREE.Group();
    pivot.position.set(toWX(v.x), toWY(v.y, activeLevel.height), 0);
    const vineLen = v.length * SCALE;

    // v69: Lazily hoist vine static geometries & materials once (zero per-stage shader/buffer churn)
    if (!loadLevel._vineShared) {
      const mkVM = (o) => { const m = new THREE.MeshStandardMaterial(o); m.userData.shared = true; return m; };
      const branchGeo = new THREE.CylinderGeometry(0.16, 0.22, 0.95, 8);
      const brassGeo = new THREE.TorusGeometry(0.16, 0.04, 8, 18);
      const leafGeo = new THREE.ConeGeometry(0.13, 0.34, 4);
      const knotGeo = new THREE.SphereGeometry(0.18, 12, 10);
      const bandGeo = new THREE.TorusGeometry(0.16, 0.045, 8, 16);
      const tasselGeo = new THREE.ConeGeometry(0.11, 0.28, 7);
      [branchGeo, brassGeo, leafGeo, knotGeo, bandGeo, tasselGeo].forEach((g) => SHARED_GEOS.add(g));
      loadLevel._vineShared = {
        branchGeo, brassGeo, leafGeo, knotGeo, bandGeo, tasselGeo,
        branchMat: mkVM({ color: '#6d4728', roughness: 0.92 }),
        brassMat: mkVM({ color: '#d4a13e', metalness: 0.68, roughness: 0.32 }),
        ropeMat: mkVM({ color: '#3f7d20', roughness: 0.80 }),
        ropeMatAlt: mkVM({ color: '#5c9c31', roughness: 0.78 }),
        leafMat: mkVM({ color: '#65a30d', roughness: 0.72, flatShading: true }),
        knotMat: mkVM({ color: '#9a7040', roughness: 0.86 }),
        bandMat: mkVM({ color: '#c49658', roughness: 0.82 })
      };
    }
    const VS = loadLevel._vineShared;

    // Overhead timber anchor stub + brass eyelet clamp
    const branchAnchor = new THREE.Mesh(VS.branchGeo, VS.branchMat);
    branchAnchor.rotation.z = Math.PI / 2;
    branchAnchor.position.y = 0.14;
    const brassRing = new THREE.Mesh(VS.brassGeo, VS.brassMat);
    brassRing.position.y = 0.0;
    pivot.add(branchAnchor, brassRing);

    // Twisted 2-strand braided vine rope geometry
    const ropeMat = VS.ropeMat;
    const ropeMatAlt = VS.ropeMatAlt;
    const coreRope = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, vineLen, 10), ropeMat);
    coreRope.position.y = -vineLen / 2;
    pivot.add(coreRope);

    for (let strand = 0; strand < 2; strand++) {
      const pts = [];
      const steps = 18;
      for (let s = 0; s <= steps; s++) {
        const f = s / steps;
        const ang = f * Math.PI * 6.5 + strand * Math.PI;
        pts.push(new THREE.Vector3(Math.cos(ang) * 0.055, -f * vineLen, Math.sin(ang) * 0.055));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const twistMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.032, 6, false), strand === 0 ? ropeMatAlt : ropeMat);
      pivot.add(twistMesh);
    }

    // v32: Instanced spiraled meadow leaves down the vine (1 draw call)
    const leafGeo = VS.leafGeo;
    const leafMat = VS.leafMat;
    const leafCount = Math.max(4, Math.floor(vineLen / 0.58));
    const vineLeafIM = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
    for (let li = 0; li < leafCount; li++) {
      const ly = -0.35 - li * (vineLen - 0.7) / leafCount;
      const ang = li * 2.1;
      _tmpObj3D.position.set(Math.cos(ang) * 0.11, ly, Math.sin(ang) * 0.11);
      _tmpObj3D.rotation.set(0.45, ang, -Math.PI * 0.36);
      _tmpObj3D.scale.set(1.0, 1.0, 0.32);
      _tmpObj3D.updateMatrix();
      vineLeafIM.setMatrixAt(li, _tmpObj3D.matrix);
    }
    vineLeafIM.instanceMatrix.needsUpdate = true;
    pivot.add(vineLeafIM);

    // Woven hemp-style braided grip knot + soft tassel at bottom
    const knotMat = VS.knotMat;
    const knotCore = new THREE.Mesh(VS.knotGeo, knotMat);
    knotCore.position.y = -vineLen;
    const knotBand = new THREE.Mesh(VS.bandGeo, VS.bandMat);
    knotBand.rotation.x = Math.PI / 2;
    knotBand.position.y = -vineLen + 0.05;
    const tassel = new THREE.Mesh(VS.tasselGeo, knotMat);
    tassel.rotation.x = Math.PI;
    tassel.position.y = -vineLen - 0.22;
    pivot.add(knotCore, knotBand, tassel);

    worldGroup.add(pivot);
    v.angle = 0;
    v.angVel = 0;
    dynamicObjects.vineMesh = pivot;
    dynamicObjects.vineAnchor = v;
  }

  // Build Detailed Farm Plots (timber planter border + mounded rich soil + rim pebbles)
  for (const fp of activeLevel.farmPlots) {
    const fpGroup = new THREE.Group();
    const soil = new THREE.Mesh(sharedFarmSoilGeo, sharedFarmSoilMat);
    soil.scale.set(1.0, 0.34, 1.0);
    const rim = new THREE.Mesh(sharedFarmRimGeo, sharedFarmRimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.04;
    fpGroup.add(soil, rim);
    fpGroup.position.set(toWX(fp.x), toWY(fp.y, activeLevel.height) + 0.02, 0);
    worldGroup.add(fpGroup);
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
    const aShad = new THREE.Mesh(sharedAcornShadowGeo, sharedAcornShadowMat);
    aShad.rotation.x = -Math.PI / 2;
    aShad.position.set(toWX(activeLevel.acorn.x), toWY(activeLevel.acorn.y, activeLevel.height) + 0.025, 0);
    worldGroup.add(aShad);
    dynamicObjects.acornShadow = aShad;
    // v64: Dual-ring Golden Aura Beacon + 4 orbiting diamond sparkle gems around uncollected Golden Acorn
    const haloGroup = new THREE.Group();
    haloGroup.position.set(toWX(activeLevel.acorn.x), toWY(activeLevel.acorn.y, activeLevel.height) + 0.52, 0);
    haloGroup.rotation.set(Math.PI * 0.38, 0.2, 0);
    const outerRing = new THREE.Mesh(sharedAcornHaloGeo, sharedAcornHaloMat);
    outerRing.userData.shared = true;
    haloGroup.add(outerRing);
    const innerRing = new THREE.Mesh(sharedAcornInnerHaloGeo, sharedAcornInnerHaloMat);
    innerRing.userData.shared = true;
    innerRing.rotation.set(Math.PI * 0.42, 0.5, 0);
    haloGroup.add(innerRing);
    haloGroup.userData.innerRing = innerRing;
    for (let si = 0; si < 4; si++) {
      const ang = (si / 4) * Math.PI * 2;
      const gem = new THREE.Mesh(sharedAcornSparkleGeo, sharedAcornSparkleMat);
      gem.userData.shared = true;
      gem.position.set(Math.cos(ang) * 0.68, Math.sin(ang) * 0.68, 0);
      haloGroup.add(gem);
    }
    worldGroup.add(haloGroup);
    dynamicObjects.acornHalo = haloGroup;
  }

  // Mount Sculta Hamster Burrow + cozy lantern point light
  dynamicObjects.burrowLight = null;
  const levelHole = activeLevel.hole || activeLevel.burrow;
  if (levelHole) {
    const burrow = cloneScultaModel('burrow', 2.85);
    burrow.traverse((c) => {
      if (c.isMesh && c.material) {
        const nm = (c.name || '').toLowerCase();
        if (nm.includes('glow') || nm.includes('lantern')) {
          c.material = c.material.clone();
          c.material.emissive = new THREE.Color('#fbbf24');
          c.material.emissiveIntensity = 0.85;
        }
      }
    });
    burrow.position.set(toWX(levelHole.x), toWY(levelHole.y, activeLevel.height) - 0.05, -0.78);
    worldGroup.add(burrow);
    dynamicObjects.burrowMesh = burrow;
    const bLight = new THREE.PointLight('#fb923c', 1.85, 11.5, 1.6);
    bLight.position.set(toWX(levelHole.x) - 0.35, toWY(levelHole.y, activeLevel.height) + 1.2, 0.95);
    worldGroup.add(bLight);
    dynamicObjects.burrowLight = bLight;
    // v64: High-craft Meadow Finish-Line Arch (hoisted posts + overhead festive bunting garland)
    if (activeLevel.acorn && activeLevel.id !== 'home') {
      const bx = toWX(levelHole.x);
      const by = toWY(levelHole.y, activeLevel.height);
      [-1.55, 1.55].forEach((ox, idx) => {
        const post = new THREE.Mesh(sharedBurrowPostGeo, sharedBurrowPostMat);
        post.userData.shared = true;
        post.position.set(bx + ox, by + 1.15, -0.18);
        post.castShadow = true;
        worldGroup.add(post);
        const fin = new THREE.Mesh(sharedBurrowFinialGeo, sharedBurrowFinialMat);
        fin.userData.shared = true;
        fin.position.set(bx + ox, by + 2.38, -0.18);
        worldGroup.add(fin);
        const flagPivot = new THREE.Group();
        flagPivot.position.set(bx + ox, by + 2.02, -0.18);
        const flag = new THREE.Mesh(sharedBurrowFlagGeo, idx === 0 ? sharedBurrowFlagMatL : sharedBurrowFlagMatR);
        flag.userData.shared = true;
        flag.position.set(idx === 0 ? -0.38 : 0.38, 0, 0);
        flagPivot.add(flag);
        worldGroup.add(flagPivot);
        dynamicObjects.burrowPennants.push({ pivot: flagPivot, phase: idx * Math.PI * 0.8, isBunting: false });
      });
      // Overhead rope garland spanning both finials with 7 alternating meadow bunting pennants
      const rope = new THREE.Mesh(sharedBurrowRopeGeo, sharedBurrowRopeMat);
      rope.userData.shared = true;
      rope.position.set(bx, by + 2.36, -0.18);
      worldGroup.add(rope);
      const BUNTING_N = 7;
      for (let bi = 0; bi < BUNTING_N; bi++) {
        const u = (bi + 0.5) / BUNTING_N;
        const rx = -1.55 + u * 3.10;
        const sag = 4 * u * (1 - u) * -0.13;
        const bPivot = new THREE.Group();
        bPivot.position.set(bx + rx, by + 2.36 + sag, -0.18);
        const bunt = new THREE.Mesh(sharedBurrowBuntingGeo, sharedBurrowBuntingMats[bi % sharedBurrowBuntingMats.length]);
        bunt.userData.shared = true;
        bPivot.add(bunt);
        worldGroup.add(bPivot);
        dynamicObjects.burrowPennants.push({ pivot: bPivot, phase: bi * 0.65, isBunting: true });
      }
    }
  }

  // v23: Ground-projected soft contact shadow beneath hero (height-aware scale & fade)
  sharedHeroShadowMat.opacity = 0.52;
  const hShad = new THREE.Mesh(sharedHeroShadowGeo, sharedHeroShadowMat);
  hShad.rotation.x = -Math.PI / 2;
  hShad.position.set(toWX(player.x), toWY(player.y, activeLevel.height) + 0.028, 0);
  worldGroup.add(hShad);
  dynamicObjects.heroShadow = hShad;

  // v56: Spawn Full 15-Joint Articulated 3D AI Rival Racer NPC (rotates Fox/Bunny/Cat per stage!)
  const isRaceStage = Boolean(activeLevel.acorn && (activeLevel.hole || activeLevel.burrow) && activeLevel.id !== 'home');
  const rankPill = document.getElementById('race-rank-pill');
  if (isRaceStage) {
    const rivalRoster = ['fox', 'bunny', 'cat'].filter((id) => id !== selectedHeroId);
    const stageHash = (currentLevelId || '').split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const rivalHeroId = rivalRoster[stageHash % rivalRoster.length] || 'fox';
    const rivalLabel = rivalHeroId === 'fox' ? 'FOX' : (rivalHeroId === 'bunny' ? 'BUNNY' : 'CAT');
    const rivalGroup = new THREE.Group();
    const rivalRollPivot = new THREE.Group();
    rivalRollPivot.position.set(0, 0.56, 0);
    const rivalModel = cloneScultaModel(rivalHeroId, 0.94);
    rivalModel.position.set(0, -0.56, 0);
    rivalRollPivot.add(rivalModel);
    rivalGroup.add(rivalRollPivot);

    const { parts: rParts, joints: rJoints } = rigCharacterSkeleton(rivalGroup, rivalModel);
    attachCharacterPolish(rJoints, rParts, true);

    const markerMesh = new THREE.Mesh(sharedRivalMarkerGeo, sharedRivalMarkerMat);
    markerMesh.userData.shared = true;
    markerMesh.position.set(0, 1.78, 0);
    rivalGroup.add(markerMesh);
    const rivalAcorn = cloneScultaModel('acorn', 0.44);
    rivalAcorn.position.set(0, 0.56, 0.34);
    rivalAcorn.visible = false;
    rivalGroup.add(rivalAcorn);

    const startX = Math.max(40, activeLevel.spawn.x - 36);
    const startY = activeLevel.spawn.y;
    rivalGroup.position.set(toWX(startX), toWY(startY, activeLevel.height), -0.42);
    worldGroup.add(rivalGroup);

    // Grounded contact shadow disc beneath AI Rival
    const rShad = new THREE.Mesh(sharedRivalShadowGeo, sharedRivalShadowMat);
    rShad.rotation.x = -Math.PI / 2;
    rShad.position.set(toWX(startX), toWY(startY, activeLevel.height) + 0.026, -0.42);
    worldGroup.add(rShad);

    const _rvSpec = MODEL_CATALOG.find(m => m.id === rivalHeroId) || {};
    const _rvSpdMul = Math.max(0.96, Math.min(1.05, 1.0 + ((_rvSpec.speedMul || 1.0) - 1.0) * 0.45));
    const _rvJmpMul = Math.max(0.96, Math.min(1.06, 1.0 + ((_rvSpec.jumpMul || 1.0) - 1.0) * 0.45));
    dynamicObjects.rival = {
      id: rivalHeroId,
      label: rivalLabel,
      speedMul: _rvSpdMul,
      jumpMul: _rvJmpMul,
      mesh: rivalGroup,
      rollPivot: rivalRollPivot,
      model: rivalModel,
      joints: rJoints,
      marker: markerMesh,
      acornMesh: rivalAcorn,
      shadowMesh: rShad,
      x: startX, y: startY, vx: 0, vy: 0,
      facing: 1, grounded: true,
      hasAcorn: false, finished: false,
      runPhase: 0, jumpCd: 0,
      rolling: 0, rollCd: 1.6, rollAngle: 0, wallKickCd: 0, boostCd: 0,
      stuckTimer: 0, lastX: startX, lastY: startY,
      lastSafeX: startX, lastSafeY: startY,
      wasFirst: true, leadCd: 1.5, dustTimer: 0, ridingPlat: null
    };
    if (rankPill) rankPill.style.display = '';
    const raceBar = document.getElementById('race-progress-bar');
    if (raceBar) raceBar.style.display = '';
  } else {
    if (rankPill) rankPill.style.display = 'none';
    const raceBar = document.getElementById('race-progress-bar');
    if (raceBar) raceBar.style.display = 'none';
  }

  // Mount Sculta Player Hero & snap camera immediately to spawn
  mountPlayerHero();
  gameCamera.position.set(toWX(player.x), toWY(player.y, activeLevel.height) + 2.3, 16.5);
  gameCamera.lookAt(toWX(player.x), toWY(player.y, activeLevel.height) + 1.65, 0);
  updateQuestUI();
  if (gameScreen === 'play' && activeLevel.id !== 'home' && dynamicObjects.rival) {
    startRaceCountdown();
  } else {
    resetRaceCountdown();
    showToast(`${activeLevel.name}: ${activeLevel.theme}`);
  }
}

function resetRaceCountdown() {
  raceCountdown.active = false;
  raceCountdown.timer = 0;
  raceCountdown.lastBeat = 0;
  raceCountdown.goWindow = 0;
  raceCountdown.rocketUsed = false;
  raceCountdown.queuedRocket = false;
  const el = document.getElementById('race-countdown');
  if (el) el.classList.remove('show');
}

function startRaceCountdown() {
  raceCountdown.active = true;
  raceCountdown.timer = 2.1;
  raceCountdown.lastBeat = 4;
  raceCountdown.goWindow = 0;
  raceCountdown.rocketUsed = false;
  raceCountdown.queuedRocket = false;
  const el = document.getElementById('race-countdown');
  if (el) el.classList.add('show');
  updateRaceCountdownUI(3, 'GET READY', false);
}

function updateRaceCountdownUI(text, sub, isGo) {
  const numEl = document.getElementById('race-cd-num');
  const subEl = document.getElementById('race-cd-sub');
  if (numEl) {
    numEl.textContent = String(text);
    numEl.classList.remove('pop', 'go');
    void numEl.offsetWidth;
    if (isGo) numEl.classList.add('go');
    numEl.classList.add('pop');
  }
  if (subEl) subEl.textContent = sub;
}

function fireRocketStartImpulse() {
  raceCountdown.rocketUsed = true;
  raceCountdown.queuedRocket = false;
  raceCountdown.goWindow = 0;
  const defaultDir = (activeLevel && activeLevel.acorn && activeLevel.acorn.x < player.x) ? -1 : 1;
  const dir = keys.left && !keys.right ? -1 : (keys.right && !keys.left ? 1 : defaultDir);
  player.vx = dir * 485;
  player.facing = dir;
  player.boostTrailTimer = 0.72;
  player.exciteTimer = Math.max(player.exciteTimer || 0, 0.65);
  spawnBurst(toWX(player.x), toWY(player.y, activeLevel.height) + 0.35, 0xfde047, 16, 4.2, { additive: true, grav: 1.5, scale0: 1.0, scaleEnd: 0.05, life: 0.55 });
  spawnPopup(toWX(player.x), toWY(player.y, activeLevel.height) + 1.55, 'ROCKET START!', 'combo');
  playTone(587, 0.12, 'triangle', 880, 0.22);
  triggerHaptic(22);
  return true;
}

function tryRocketStartBoost() {
  if (raceCountdown.rocketUsed) return false;
  if (raceCountdown.goWindow > 0) {
    return fireRocketStartImpulse();
  }
  // v1.0.86: Mobile-friendly 0.18s pre-GO queued ignition that fires in exact sync on GO!
  if (raceCountdown.active && raceCountdown.timer <= 0.18 && !raceCountdown.queuedRocket) {
    raceCountdown.queuedRocket = true;
    playTone(740, 0.07, 'sine', 880, 0.14);
    triggerHaptic(10);
    return true;
  }
  return false;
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
      { label: 'Dash through the Wind-Jet Boost Gate', done: (player.boostTrailTimer || 0) > 0 || player.usedUpdraft || player.hasAcorn || player.levelComplete },
      { label: 'Ride the spinning fan updraft to the ridge', done: player.usedUpdraft || player.hasAcorn || player.levelComplete },
      { label: 'Grab the Golden Acorn on the ridge', done: player.hasAcorn || player.levelComplete },
      { label: 'Race it back to the Hamster Burrow', done: player.levelComplete }
    ];
  }
  if (currentLevelId === 'stage-05') {
    return [
      { label: 'Swing across the ravine on the meadow vine', done: player.usedVine },
      { label: 'Light the Cliffside Lantern Checkpoint', done: player.checkpointLit },
      { label: 'Grab the Golden Acorn on the Summit', done: player.hasAcorn || player.levelComplete },
      { label: 'Carry it back to the Hamster Burrow', done: player.levelComplete }
    ];
  }
  if (currentLevelId === 'stage-06') {
    return [
      { label: 'Ride the moving timber ferry across the sky gap', done: player.rodeMover },
      { label: 'Light the Canopy Lantern Checkpoint', done: player.checkpointLit },
      { label: 'Grab the Golden Acorn on Windmill Peak', done: player.hasAcorn || player.levelComplete },
      { label: 'Carry it back to the Hamster Burrow', done: player.levelComplete }
    ];
  }
  if (currentLevelId === 'stage-07') {
    return [
      { label: 'Dash across the crumbling timber bridges', done: player.triggeredCrumble },
      { label: 'Light the Glacier Lantern Checkpoint', done: player.checkpointLit },
      { label: 'Grab the Golden Acorn on Frostbite Spire', done: player.hasAcorn || player.levelComplete },
      { label: 'Carry it back to the Hamster Burrow', done: player.levelComplete }
    ];
  }
  if (currentLevelId === 'stage-08') {
    return [
      { label: 'Ride the rising wind updraft to the sky perch', done: player.usedUpdraft },
      { label: 'Light the Glade Lantern Checkpoint', done: player.checkpointLit },
      { label: 'Grab the Golden Acorn in Skyward Glade', done: player.hasAcorn || player.levelComplete },
      { label: 'Carry it back to the Hamster Burrow', done: player.levelComplete }
    ];
  }
  if (currentLevelId === 'stage-09') {
    return [
      { label: 'Soar through a Starlight Boost Ring', done: player.usedBoostRing },
      { label: 'Light the Canopy Lantern Checkpoint', done: player.checkpointLit },
      { label: 'Grab the Golden Acorn at the Star Crown', done: player.hasAcorn || player.levelComplete },
      { label: 'Carry it back to the Hamster Burrow', done: player.levelComplete }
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
  saveShopState();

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
  sleep: '<svg class="ui-ico" viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  delete: '<svg class="ui-ico" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>'
};

function renderContextBar() {
  const bar = document.getElementById('context-bar');
  bar.innerHTML = '';
  bar.classList.toggle('shaman-active', !!shamanMode);
  if (shamanMode) {
    const spells = [
      { id: 'wood', label: 'Wood' },
      { id: 'ice', label: 'Ice' },
      { id: 'spring', label: 'Bounce' },
      { id: 'crate', label: 'Crate' },
      { id: 'delete', label: 'Delete' }
    ];
    for (const s of spells) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'spell-btn' + (s.id === 'delete' ? ' delete-spell' : '') + (selectedSpell === s.id ? ' active-spell' : '');
      btn.innerHTML = `${ICONS[s.id]}<span>${s.label}</span>`;
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        selectedSpell = s.id;
        renderContextBar();
        showToast(s.id === 'delete' ? 'Delete Mode — tap any placed platform to remove it!' : `Shaman Spell: ${s.label} — tap in meadow to place!`);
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
      btn.addEventListener('click', () => {
        btn.classList.add('emote-pop');
        setTimeout(() => btn.classList.remove('emote-pop'), 220);
        triggerEmote(e.id, e.label);
      });
      bar.appendChild(btn);
    }
  }
}

const EMOTE_META = {
  happy: { text: 'Happy!', color: 0xfde047, additive: true },
  cheer: { text: 'Yay!!', color: 0x34d399, additive: true },
  love:  { text: 'Love!', color: 0xfb7185, additive: true },
  wow:   { text: 'Sparkle!', color: 0x38bdf8, additive: true },
  sleep: { text: 'Zzz...', color: 0xc4b5fd, additive: false }
};

function triggerEmote(emoteIdOrLabel, optLabel) {
  ensureAudio();
  const key = EMOTE_META[emoteIdOrLabel] ? emoteIdOrLabel : (
    emoteIdOrLabel === 'Cheer' ? 'cheer' :
    emoteIdOrLabel === 'Love' ? 'love' :
    emoteIdOrLabel === 'Sparkle' ? 'wow' :
    emoteIdOrLabel === 'Rest' ? 'sleep' : 'happy'
  );
  const meta = EMOTE_META[key] || EMOTE_META.happy;
  if (key === 'cheer') SFX.combo(4);
  else if (key === 'love') SFX.combo(3);
  else if (key === 'wow') SFX.combo(5);
  else if (key === 'sleep') playTone(260, 0.24, 'sine', 190, 0.10);
  else SFX.emote();

  if (dynamicObjects.playerMesh && activeLevel) {
    player.emoteType = key;
    player.emoteTimer = 1.60;
    if (key === 'happy' || key === 'cheer') triggerSquash(1.22, 2.0);
    else if (key === 'love') triggerSquash(1.14, 1.2);
    else if (key === 'wow') triggerSquash(1.28, 2.2);
    else if (key === 'sleep') triggerSquash(0.88, -0.8);

    const wx = toWX(player.x), wy = toWY(player.y, activeLevel.height);
    spawnBurst(wx, wy + 0.95, meta.color, key === 'sleep' ? 5 : 11, key === 'sleep' ? 1.1 : 2.9, {
      additive: meta.additive,
      grav: key === 'sleep' ? -1.4 : 2.2,
      scale0: 0.9,
      scaleEnd: 0.08,
      life: 0.60
    });
    spawnPopup(wx, wy + 1.48, meta.text, 'emote', (typeof ICONS !== 'undefined' && ICONS[key]) ? ICONS[key] : '');
  }
}

function triggerVictory() {
  if (player.levelComplete) return;
  player.levelComplete = true;
  const hasRival = !!dynamicObjects.rival;
  const rvObj = dynamicObjects.rival;
  const beatRival = hasRival && !rvObj.finished;
  const vHole = activeLevel.hole || activeLevel.burrow || activeLevel.spawn;
  const vAcorn = activeLevel.acorn;
  let aheadM = null;
  if (beatRival && rvObj && vHole) {
    const remPx = rvObj.hasAcorn
      ? Math.hypot(rvObj.x - vHole.x, rvObj.y - vHole.y)
      : ((vAcorn ? Math.hypot(rvObj.x - vAcorn.x, rvObj.y - vAcorn.y) : 0) + (vAcorn ? Math.hypot(vHole.x - vAcorn.x, vHole.y - vAcorn.y) : 0));
    aheadM = Math.max(1, Math.round(remPx * SCALE));
  }
  const closeWin = beatRival && rvObj && rvObj.hasAcorn && (aheadM === null || aheadM <= 14);
  const rewardCoins = beatRival ? (closeWin ? 60 : 50) : 25;
  acornCoins += rewardCoins;
  // v1.2.0: Snap live race mini-track bar & rank pill cleanly to finish state on victory
  if (hasRival) {
    const hs = HUD_DOM._state;
    const rankPill = HUD_DOM.get('race-rank-pill');
    const rankNum = HUD_DOM.get('race-rank-num');
    if (rankPill && rankNum) {
      hs.rankFirst = beatRival;
      rankNum.textContent = beatRival ? '1st' : '2nd';
      rankPill.classList.toggle('rank-1st', beatRival);
      rankPill.classList.toggle('rank-2nd', !beatRival);
    }
    const pDot = HUD_DOM.get('race-dot-player');
    const tFill = HUD_DOM.get('race-track-fill');
    const legLbl = HUD_DOM.get('race-leg-lbl');
    if (pDot) { hs.pPct = '0.0%'; pDot.style.left = '0.0%'; }
    if (tFill) { hs.fPct = '100.0%'; tFill.style.width = '100.0%'; }
    if (legLbl) {
      const doneTxt = beatRival ? (closeWin ? 'PHOTO FINISH · 1ST!' : 'FINISH · 1ST!') : 'FINISH · 2ND';
      hs.legTxt = doneTxt;
      legLbl.textContent = doneTxt;
    }
  }
  SFX.win();
  if (activeLevel && activeLevel.hole) {
    const hx = toWX(activeLevel.hole.x);
    const hy = toWY(activeLevel.hole.y, activeLevel.height) + 0.9;
    const confettiColors = [0xfde047, 0x4ade80, 0xf43f5e, 0x38bdf8];
    for (let ci = 0; ci < confettiColors.length; ci++) {
      spawnBurst(hx + (ci - 1.5) * 0.45, hy + 0.25, confettiColors[ci], 10, 4.6, { grav: 4.2, scale0: 0.85, scaleEnd: 0.08, life: 1.05 });
    }
  }
  updateQuestUI();

  const order = ['tutorial-01', 'tutorial-02', 'tutorial-03', 'tutorial-04', 'stage-05', 'stage-06', 'stage-07', 'stage-08', 'stage-09', 'home'];
  const idx = order.indexOf(currentLevelId);
  const nextId = order[(idx + 1) % order.length];
  const nextLvl = LEVELS[nextId];

  const par = LEVEL_PAR_TIMES[currentLevelId] || [20, 35];
  const stars = levelTime <= par[0] ? 3 : (levelTime <= par[1] ? 2 : 1);
  const rec = saveRecord(currentLevelId, levelTime, stars);
  const starsEl = document.getElementById('victory-stars');
  if (starsEl) {
    starsEl.innerHTML =
      (stars >= 1 ? STAR_SVG_FULL : STAR_SVG_EMPTY) +
      (stars >= 2 ? STAR_SVG_FULL : STAR_SVG_EMPTY) +
      (stars >= 3 ? STAR_SVG_FULL : STAR_SVG_EMPTY);
  }
  const vtEl = document.getElementById('victory-time');
  const vbEl = document.getElementById('victory-best');
  const vcEl = document.getElementById('victory-combo');
  const pbEl = document.getElementById('victory-pb-badge');
  if (vtEl) vtEl.textContent = formatTime(levelTime);
  if (vbEl) vbEl.textContent = formatTime(rec.bestTime);
  if (vcEl) vcEl.textContent = `x${comboState.maxCount}`;
  if (pbEl) pbEl.classList.toggle('hidden', !rec.isNewBest);

  const rvName = (rvObj && rvObj.label) ? rvObj.label : 'Rival';
  const behindSec = (!beatRival && rvObj && typeof rvObj.finishTime === 'number')
    ? Math.max(0.1, levelTime - rvObj.finishTime).toFixed(1)
    : null;
  const placeTag = hasRival ? (beatRival ? (closeWin ? ' — 1st (Photo Finish!)' : ' — 1st Place!') : ' — 2nd Place') : '';
  const marginTxt = aheadM !== null ? ` by ${aheadM}m` : '';
  document.getElementById('victory-title').textContent = `${activeLevel.name}${placeTag}`;
  document.getElementById('victory-body').textContent = hasRival
    ? (beatRival
        ? `1st Place Victory! You beat ${rvName}${marginTxt}${closeWin ? ' in a thrilling photo finish' : ''} and earned +${rewardCoins} Acorn Coins (${closeWin ? '+25 Race +10 Photo Finish' : '+25 Race Bonus'})! Ready for ${nextLvl.name}: ${nextLvl.theme}?`
        : `2nd Place Finish — ${rvName} reached the burrow${behindSec ? ` ${behindSec}s` : ''} ahead (+${rewardCoins} Acorn Coins). Ready for ${nextLvl.name}: ${nextLvl.theme}?`)
    : `You earned +${rewardCoins} Acorn Coins! Ready for ${nextLvl.name}: ${nextLvl.theme}?`;
  document.getElementById('btn-next-level').textContent = `Next: ${nextLvl.theme}`;
  document.getElementById('btn-next-level').dataset.next = nextId;
  document.getElementById('victory-modal').classList.add('show');
}

// =========================================================================
// 7. PHYSICS STEP (Authentic Animalia surfaces: Grass, Ice, Spring, Chocolate, Wall-Jump, Vine)
// =========================================================================
var PHYS = {
  coyoteTime: 0.11,
  jumpBufferTime: 0.12,
  jumpVel: -590,
  jumpCutMul: 0.50,
  jumpCutMinVy: -200,
  apexVyThreshold: 125,
  apexGravMul: 0.58,
  riseGrav: 1360,
  fallGrav: 1840,
  wallSlideGrav: 480,
  maxFallSpeed: 880,
  groundAccel: 2650,
  airAccel: 1580,
  apexAirAccel: 1860,
  iceAccel: 520,
  turnBoostGround: 2.35,
  turnBoostAir: 1.55,
  turnBoostIce: 1.15,
  ledgeSnapPx: 10,
  rollJumpCarry: 1.16
};

var SQ = { stiffness: 210, damping: 16.5, minY: 0.62, maxY: 1.38 };
var _cachedHeroId = null;
var _cachedHeroSpec = null;
function getActiveHeroSpec() {
  if (_cachedHeroId !== selectedHeroId || !_cachedHeroSpec) {
    _cachedHeroId = selectedHeroId;
    _cachedHeroSpec = MODEL_CATALOG.find(m => m.id === selectedHeroId) || MODEL_CATALOG[0];
  }
  return _cachedHeroSpec;
}

function triggerSquash(targetY, velY = 0) {
  player.squashY = Math.max(SQ.minY, Math.min(SQ.maxY, targetY));
  player.squashYVel = velY;
  player.squashXZ = 1 / Math.sqrt(player.squashY);
}

function addCamShake(amount) {
  player.camShake = Math.min(0.32, Math.max(player.camShake, amount));
}

let _lastStepDt = 1 / 60;
function stepPhysics(dt, time) {
  _lastStepDt = Math.max(0.008, dt);
  // v58: Pre-race 3-2-1-GO! hold gate
  if (raceCountdown.active) {
    raceCountdown.timer = Math.max(0, raceCountdown.timer - dt);
    const beat = Math.ceil(raceCountdown.timer / 0.7);
    if (beat < raceCountdown.lastBeat && beat >= 1) {
      raceCountdown.lastBeat = beat;
      const tones = { 3: 440, 2: 523.25, 1: 659.25 };
      const subs = { 3: 'GET READY', 2: 'TAP JUMP ON GO!', 1: 'SET...' };
      updateRaceCountdownUI(beat, subs[beat] || 'SET...', false);
      playTone(tones[beat] || 440, 0.11, 'sine', tones[beat] || 440, 0.16);
    }
    if (raceCountdown.timer <= 0) {
      raceCountdown.active = false;
      raceCountdown.goWindow = 0.28;
      updateRaceCountdownUI('GO!', 'RACE!', true);
      playTone(880, 0.18, 'triangle', 1046.5, 0.22);
      if (raceCountdown.queuedRocket) fireRocketStartImpulse();
      if (dynamicObjects.rival && !dynamicObjects.rival.finished) {
        const rvStart = dynamicObjects.rival;
        const startDir = activeLevel.acorn && activeLevel.acorn.x < rvStart.x ? -1 : 1;
        rvStart.facing = startDir;
        rvStart.vx = startDir * 290;
        spawnBurst(toWX(rvStart.x - startDir * 12), toWY(rvStart.y, activeLevel.height) + 0.08, 0xfef3c7, 5, 1.8, { grav: 2.4, scale0: 0.5, scaleEnd: 0.05, life: 0.28 });
      }
      setTimeout(() => {
        const el = HUD_DOM.get('race-countdown');
        if (el && !raceCountdown.active) el.classList.remove('show');
      }, 520);
    }
    return;
  }
  if (raceCountdown.goWindow > 0) {
    raceCountdown.goWindow = Math.max(0, raceCountdown.goWindow - dt);
  }

  const heroSpec = getActiveHeroSpec();
  const _perks = getShopPerks();
  const speedMul = (heroSpec.speedMul || 1) * _perks.speedMul;
  const jumpMul = (heroSpec.jumpMul || 1) * _perks.jumpMul;
  if (!player.levelComplete) levelTime += dt;
  if (comboState.timer > 0) {
    comboState.timer = Math.max(0, comboState.timer - dt);
    if (comboState.timer === 0) comboState.count = 0;
  }

  if (player.vineGraceTimer > 0) player.vineGraceTimer = Math.max(0, player.vineGraceTimer - dt);
  if (player.vineLaunchTimer > 0) player.vineLaunchTimer = Math.max(0, player.vineLaunchTimer - dt);
  if (player.plantTimer > 0) player.plantTimer = Math.max(0, player.plantTimer - dt);

  // v35/v71: Update moving ferries & crumbling bridges BEFORE vine branch so world never freezes mid-swing
  if (dynamicObjects.movingPlatforms.length > 0) {
    for (let mi = 0; mi < dynamicObjects.movingPlatforms.length; mi++) {
      const mp = dynamicObjects.movingPlatforms[mi];
      const p = mp.platform;
      const off = Math.sin(levelTime * p.move.speed + (p.move.phase || 0)) * p.move.range;
      const nx = p.move.axis === 'x' ? p.baseX + off : p.baseX;
      const ny = p.move.axis === 'y' ? p.baseY + off : p.baseY;
      p.dx = nx - p.x;
      p.dy = ny - p.y;
      p.x = nx;
      p.y = ny;
      mp.mesh.position.x = mp.baseWX + (p.x - p.baseX) * SCALE;
      mp.mesh.position.y = mp.baseWY - (p.y - p.baseY) * SCALE;
      // v1.0.88: Subtle ferry glide bank & soft underside thrust shimmer on moving platforms
      if (p.move.axis === 'x') {
        const ferryTilt = Math.max(-0.045, Math.min(0.045, -(p.dx || 0) * 0.012));
        mp.mesh.rotation.z += (ferryTilt - mp.mesh.rotation.z) * Math.min(1, dt * 10);
        if (Math.abs(p.dx || 0) > 0.55 && Math.random() < dt * 5.5) {
          spawnBurst(mp.mesh.position.x - Math.sign(p.dx) * (p.w * SCALE * 0.35), mp.mesh.position.y - 0.16, 0x7dd3fc, 1, 0.8, { additive: true, grav: 0.6, scale0: 0.36, scaleEnd: 0.04, life: 0.24 });
        }
      }
      if (player.grounded && player.onPlatform === p) {
        player.x += p.dx;
        player.y += p.dy;
      }
    }
  }
  // v39 + v1.0.88: Crumbling timber bridges with escalating stress shudder & creak tilt before collapse
  if (dynamicObjects.crumblePlatforms.length > 0) {
    for (let ci = 0; ci < dynamicObjects.crumblePlatforms.length; ci++) {
      const cp = dynamicObjects.crumblePlatforms[ci];
      const p = cp.platform;
      if (p.crumbleState === 'shaking') {
        p.crumbleTimer -= dt;
        const crumbUrg = Math.max(0, Math.min(1, 1.0 - p.crumbleTimer / 0.65));
        const jx = Math.sin(levelTime * (50 + crumbUrg * 26) + ci) * (0.04 + crumbUrg * 0.095);
        const jy = Math.cos(levelTime * 46 + ci) * (0.02 + crumbUrg * 0.032);
        cp.mesh.position.set(cp.baseWX + jx, cp.baseWY + jy, 0);
        cp.mesh.rotation.z = Math.sin(levelTime * 48 + ci) * (0.015 + crumbUrg * 0.048);
        if (Math.random() < dt * (8 + crumbUrg * 12)) {
          spawnBurst(cp.baseWX + (Math.random() - 0.5) * (p.w * SCALE * 0.8), cp.baseWY - 0.12, 0xc9a374, 1, 0.9, { grav: 4.8, scale0: 0.55, scaleEnd: 0.05, life: 0.34 });
        }
        if (p.crumbleTimer <= 0) {
          p.crumbleState = 'collapsed';
          p.collapsed = true;
          p.crumbleTimer = 2.8;
          // v1.0.99: Grant full coyote-time grace leap if the bridge collapses right under the player
          if (player.grounded && player.onPlatform === p) {
            player.grounded = false;
            player.onPlatform = null;
            player.coyoteTimer = Math.max(player.coyoteTimer || 0, PHYS.coyoteTime);
          }
          cp.mesh.visible = false;
          cp.mesh.rotation.z = 0;
          spawnBurst(cp.baseWX, cp.baseWY, 0xd6b082, 8, 2.5, { grav: 5.2, scale0: 0.85, scaleEnd: 0.05, life: 0.45 });
          triggerHaptic(12);
        }
      } else if (p.crumbleState === 'collapsed') {
        p.crumbleTimer -= dt;
        if (p.crumbleTimer <= 0) {
          p.crumbleState = 'solid';
          p.collapsed = false;
          cp.mesh.visible = true;
          cp.mesh.position.set(cp.baseWX, cp.baseWY, 0);
          cp.mesh.rotation.z = 0;
          cp.mesh.scale.set(0.4, 0.4, 0.4);
          spawnBurst(cp.baseWX, cp.baseWY + 0.08, 0xfef3c7, 5, 1.8, { additive: true, grav: 1.5, scale0: 0.65, scaleEnd: 0.05, life: 0.32 });
        }
      } else if (cp.mesh.scale.x < 0.999) {
        const s = Math.min(1, cp.mesh.scale.x + dt * 5.2);
        cp.mesh.scale.set(s, s, s);
      }
    }
  }

  // v52/v71: Realistic gravity-driven pendulum vine physics + vineGrabLock preventing instant jump-hold eject
  if (player.onVine) {
    const v = player.onVine;
    const L = Math.max(90, v.length);
    const VINE_G = 1480;
    const inputDir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (inputDir !== 0) player.facing = inputDir;
    if (!keys.up) player.vineGrabLock = false;
    player.jumpMeterVal = Math.max(0, player.jumpMeterVal - dt * 4.5);
    const gravAccel = -(VINE_G / L) * Math.sin(player.vineAngle);
    const pumpingWith = inputDir === 0 || Math.abs(player.vineVel) < 0.55 || Math.sign(inputDir) === Math.sign(player.vineVel);
    const phaseScale = 0.28 + 0.72 * Math.max(0, Math.cos(player.vineAngle));
    const pumpAccel = inputDir * (490 / L) * phaseScale * (pumpingWith ? 1.0 : 0.52);
    player.vineVel += (gravAccel + pumpAccel) * dt;
    player.vineVel *= Math.exp(-0.22 * dt);
    player.vineVel = Math.max(-4.4, Math.min(4.4, player.vineVel));
    player.vineAngle += player.vineVel * dt;
    const maxAngle = 1.30;
    if (player.vineAngle > maxAngle) {
      player.vineAngle = maxAngle;
      if (player.vineVel > 0) player.vineVel *= -0.18;
    } else if (player.vineAngle < -maxAngle) {
      player.vineAngle = -maxAngle;
      if (player.vineVel < 0) player.vineVel *= -0.18;
    }
    v.angle = player.vineAngle;
    v.angVel = player.vineVel;
    const handOffset = player.h * 0.58;
    player.x = v.x + Math.sin(player.vineAngle) * L;
    player.y = v.y + Math.cos(player.vineAngle) * L + handOffset;
    player.vx = Math.cos(player.vineAngle) * player.vineVel * L;
    player.vy = -Math.sin(player.vineAngle) * player.vineVel * L;
    if (dynamicObjects.vineMesh) dynamicObjects.vineMesh.rotation.z = player.vineAngle;
    if ((keys.up || player.jumpBufferTimer > 0) && !player.vineGrabLock) {
      player.jumpBufferTimer = 0;
      const tangVx = Math.cos(player.vineAngle) * player.vineVel * L;
      const tangVy = -Math.sin(player.vineAngle) * player.vineVel * L;
      const jumpKickY = -270 * jumpMul;
      const jumpKickX = inputDir * 65;
      player.vx = Math.max(-720, Math.min(720, tangVx + jumpKickX));
      player.vy = Math.max(-680, Math.min(260, tangVy + jumpKickY));
      if (Math.abs(player.vx) > 40) player.facing = Math.sign(player.vx);
      v.angVel = player.vineVel * 0.68 - Math.sign(player.vx || player.facing) * 0.32;
      player.onVine = null;
      player.vineGrabLock = false;
      player.vineLaunchTimer = 0.60;
      player.vineGraceTimer = 0.38;
      player.jumpCutAllowed = false;
      keys.up = false;
      triggerSquash(1.24, 1.9);
      player.earLagVel += 3.2;
      player.exciteTimer = 0.55;
      triggerHaptic(16);
      spawnBurst(toWX(player.x), toWY(player.y - handOffset, activeLevel.height), 0xd9f99d, 9, 3.2, { additive: true, grav: 1.8, scale0: 0.9, scaleEnd: 0.05, life: 0.42 });
      SFX.jump();
    } else if (keys.down && !player.vineGrabLock) {
      // v1.0.83: Down-Release drop from vine for controlled downward landings
      const tangVx = Math.cos(player.vineAngle) * player.vineVel * L;
      const tangVy = -Math.sin(player.vineAngle) * player.vineVel * L;
      player.vx = Math.max(-520, Math.min(520, tangVx * 0.85));
      player.vy = Math.max(40, Math.min(340, tangVy));
      v.angVel = player.vineVel * 0.72;
      player.onVine = null;
      player.vineGrabLock = false;
      player.vineLaunchTimer = 0.25;
      player.vineGraceTimer = 0.42;
      player.jumpCutAllowed = false;
      triggerSquash(0.94, -0.6);
      triggerHaptic(10);
      spawnBurst(toWX(player.x), toWY(player.y - handOffset, activeLevel.height), 0x86efac, 6, 2.0, { grav: 2.2, scale0: 0.65, scaleEnd: 0.05, life: 0.32 });
    }
    return;
  } else if (dynamicObjects.vineAnchor) {
    const v = dynamicObjects.vineAnchor;
    const L = Math.max(90, v.length);
    const breeze = Math.sin(time * 1.45) * 0.36;
    const freeAccel = -(1480 / L) * Math.sin(v.angle || 0) + breeze;
    v.angVel = ((v.angVel || 0) + freeAccel * dt) * Math.exp(-0.95 * dt);
    v.angle = Math.max(-1.32, Math.min(1.32, (v.angle || 0) + v.angVel * dt));
  }

  // Timers for responsive platforming (coyote time + jump buffer + roll cooldown)
  if (player.coyoteTimer > 0) player.coyoteTimer -= dt;
  if (player.jumpBufferTimer > 0) player.jumpBufferTimer -= dt;
  if (player.wallCoyoteTimer > 0) player.wallCoyoteTimer -= dt;
  if (player.skidDustTimer > 0) player.skidDustTimer -= dt;
  if (player.rollBufferTimer > 0) player.rollBufferTimer -= dt;
  if (player.rollCooldown > 0) player.rollCooldown -= dt;
  if (player.updraftCrestCd > 0) player.updraftCrestCd = Math.max(0, player.updraftCrestCd - dt);
  if (player.rollBufferTimer > 0 && player.rollCooldown <= 0 && player.rolling <= 0) {
    player.rollBufferTimer = 0;
    performRoll();
  }
  player.wasGrounded = player.grounded;

  // v21 Precision horizontal acceleration, skid bite & ice separation
  player.prevVx = player.vx;
  const isIce = player.grounded && player.onSurface === 'ice';
  const isChoc = player.grounded && player.onSurface === 'chocolate';
  const nearApex = !player.grounded && Math.abs(player.vy) < PHYS.apexVyThreshold;
  const maxSpeed = (isChoc ? 195 : 330) * speedMul * (player.rolling > 0 ? 1.48 : 1);
  const baseAccel = isIce
    ? PHYS.iceAccel
    : (player.grounded
      ? PHYS.groundAccel
      : ((nearApex ? PHYS.apexAirAccel : PHYS.airAccel) * (player.inUpdraft ? 1.22 : 1.0)));
  const turnBoost = isIce
    ? PHYS.turnBoostIce
    : (player.grounded ? PHYS.turnBoostGround : PHYS.turnBoostAir);

  if (player.rolling > 0) {
    const prog = 1 - (player.rolling / player.rollDuration);
    const rollSpeedEnvelope = prog < 0.72
      ? (465 * speedMul * (isChoc ? 0.72 : 1.0) * (1.0 - prog * 0.22))
      : (320 * speedMul * (isChoc ? 0.72 : 1.0));
    const desiredRollVx = player.rollDir * rollSpeedEnvelope;
    player.vx += (desiredRollVx - player.vx) * Math.min(1, dt * 15);
    player.facing = player.rollDir;
  } else if (keys.left) {
    const reversing = player.vx > 20;
    if (reversing && player.grounded && !isIce && player.vx > 180) {
      player.vx -= 42;
      triggerSquash(0.92, -0.6);
      if (player.skidDustTimer <= 0) {
        player.skidDustTimer = 0.095;
        player.earLagVel -= 2.4;
        triggerHaptic(8);
        spawnBurst(toWX(player.x + 10), toWY(player.y, activeLevel.height) + 0.04, 0xe7d8c0, 3, 1.5, { grav: 3.4, scale0: 0.65, scaleEnd: 0.05, life: 0.28 });
      }
    }
    // v1.0.87: Preserve overspeed momentum from Rocket Start, Booster Gates, Vine Launches & Roll-Jumps with smooth aero decay
    const preserveOverL = ((player.boostTrailTimer || 0) > 0 || !player.grounded) && player.vx < -maxSpeed;
    if (preserveOverL) {
      player.vx = Math.min(-maxSpeed, player.vx * Math.pow(0.84, dt));
    } else {
      const effMaxL = (!player.grounded && player.vineLaunchTimer > 0) ? Math.max(maxSpeed, Math.abs(player.vx)) : maxSpeed;
      player.vx = Math.max(-effMaxL, player.vx - baseAccel * (reversing ? turnBoost : 1.0) * dt);
    }
    player.facing = -1;
    if (player.grounded) {
      const wasL = player.walkLeftSec >= 0.8;
      player.walkLeftSec += dt;
      if (!wasL && player.walkLeftSec >= 0.8) questDirty = true;
    }
  } else if (keys.right) {
    const reversing = player.vx < -20;
    if (reversing && player.grounded && !isIce && player.vx < -180) {
      player.vx += 42;
      triggerSquash(0.92, -0.6);
      if (player.skidDustTimer <= 0) {
        player.skidDustTimer = 0.095;
        player.earLagVel -= 2.4;
        triggerHaptic(8);
        spawnBurst(toWX(player.x - 10), toWY(player.y, activeLevel.height) + 0.04, 0xe7d8c0, 3, 1.5, { grav: 3.4, scale0: 0.65, scaleEnd: 0.05, life: 0.28 });
      }
    }
    const preserveOverR = ((player.boostTrailTimer || 0) > 0 || !player.grounded) && player.vx > maxSpeed;
    if (preserveOverR) {
      player.vx = Math.max(maxSpeed, player.vx * Math.pow(0.84, dt));
    } else {
      const effMaxR = (!player.grounded && player.vineLaunchTimer > 0) ? Math.max(maxSpeed, Math.abs(player.vx)) : maxSpeed;
      player.vx = Math.min(effMaxR, player.vx + baseAccel * (reversing ? turnBoost : 1.0) * dt);
    }
    player.facing = 1;
    if (player.grounded) {
      const wasR = player.walkRightSec >= 0.8;
      player.walkRightSec += dt;
      if (!wasR && player.walkRightSec >= 0.8) questDirty = true;
    }
  } else {
    const drag = isIce
      ? Math.pow(0.28, dt)
      : ((player.boostTrailTimer || 0) > 0
        ? Math.pow(0.72, dt)
        : (player.grounded ? Math.pow(0.00035, dt) : (player.vineLaunchTimer > 0 ? Math.pow(0.76, dt) : Math.pow(0.18, dt))));
    player.vx *= drag;
    if (Math.abs(player.vx) < 5) player.vx = 0;
  }
  player.accelX = (player.vx - player.prevVx) / dt;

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

  // v21 Gravity with apex hang-time softening + snappier fall curve + controlled wall slide
  const falling = player.vy > 0;
  const isWallSliding = !player.grounded && player.wallDir !== 0 && player.vy > 36;
  if (isWallSliding) {
    player.wallDustTimer = (player.wallDustTimer || 0) - dt;
    if (player.wallDustTimer <= 0) {
      player.wallDustTimer = 0.105;
      spawnBurst(
        toWX(player.x + player.wallDir * (player.w * 0.48)),
        toWY(player.y - player.h * 0.45, activeLevel.height),
        0xe7d8c0, 2, 1.15, { grav: 1.6, scale0: 0.55, scaleEnd: 0.05, life: 0.28 }
      );
    }
  } else {
    player.wallDustTimer = 0;
  }
  // v1.0.91: Holding Down while wall-sliding enables a crisp controlled fast-slide down vertical shafts
  let grav = (player.wallDir !== 0 && falling)
    ? (keys.down ? PHYS.wallSlideGrav * 2.15 : PHYS.wallSlideGrav)
    : (falling ? PHYS.fallGrav : PHYS.riseGrav);
  if (nearApex && player.wallDir === 0) grav *= PHYS.apexGravMul;
  const isFastFalling = Boolean(keys.down && !player.grounded && !player.onVine && player.wallDir === 0 && player.vy > -40);
  if (isFastFalling) {
    grav *= 1.38;
    if (player.vy > 120) {
      player.squashY += (1.12 - player.squashY) * Math.min(1, dt * 12);
      player.squashXZ += (0.92 - player.squashXZ) * Math.min(1, dt * 12);
      if (Math.random() < dt * 14) {
        spawnBurst(toWX(player.x + (Math.random() - 0.5) * 20), toWY(player.y - player.h * 0.5, activeLevel.height), 0xe0f2fe, 1, 1.1, { additive: true, grav: -1.8, scale0: 0.42, scaleEnd: 0.04, life: 0.22 });
      }
    }
  }
  const fallCap = isFastFalling ? PHYS.maxFallSpeed * 1.24 : PHYS.maxFallSpeed;
  player.vy = Math.min(fallCap, player.vy + grav * dt);
  // v54: Hold-longer-to-jump-higher continuous boost + live Jump Power Bar tracking
  if (keys.up && !player.grounded && !player.onVine && player.jumpCutAllowed && player.vy < 0 && player.jumpHoldTime < player.jumpHoldMax) {
    player.jumpHoldTime = Math.min(player.jumpHoldMax, player.jumpHoldTime + dt);
    const heroSpecJ = getActiveHeroSpec();
    const perksJ = getShopPerks();
    player.vy -= 940 * (heroSpecJ.jumpMul || 1) * (perksJ.jumpMul || 1) * dt;
    player.jumpMeterVal = player.jumpHoldTime / player.jumpHoldMax;
  } else if (!keys.up || player.grounded || player.vy >= 0) {
    player.jumpMeterVal = Math.max(0, player.jumpMeterVal - dt * 3.8);
    if (player.grounded) player.jumpHoldTime = 0;
  }

  // v54: Rising Meadow Updraft Wind Gusts (smoothly lifts player even from standing + swirling air burst)
  player.inUpdraft = false;
  if (dynamicObjects.updrafts.length > 0 && !player.onVine) {
    for (let ui = 0; ui < dynamicObjects.updrafts.length; ui++) {
      const ud = dynamicObjects.updrafts[ui].data;
      if (player.x >= ud.x - 6 && player.x <= ud.x + ud.w + 6 && player.y <= ud.y + 24 && player.y >= ud.y - ud.h) {
        player.inUpdraft = true;
        const liftBoost = (keys.up ? 1.24 : 1.04) * (player.grounded ? 1.35 : 1.0);
        if (player.grounded && player.vy >= 0) player.vy = -120;
        player.vy = Math.max(-470, player.vy - (ud.force + 260) * liftBoost * dt);
        player.grounded = false;
        player.onPlatform = null;
        player.jumpCutAllowed = false;
        player.exciteTimer = Math.max(player.exciteTimer || 0, 0.25);
        player.earLagVel += 4.5 * dt;
        if (!player.usedUpdraft) {
          player.usedUpdraft = true;
          questDirty = true;
          triggerHaptic(12);
          spawnPopup(toWX(player.x), toWY(player.y, activeLevel.height) + 1.0, 'UPDRAFT', 'combo');
        }
        // v1.0.91: Updraft Crest-Exit Vault when holding Left/Right near the top 56px of the wind column
        const crestDir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
        if (player.y <= ud.y - ud.h + 56 && crestDir !== 0 && (player.updraftCrestCd || 0) <= 0) {
          player.vx = crestDir * Math.max(Math.abs(player.vx), 325 * speedMul);
          player.vy = Math.min(player.vy, -330);
          player.updraftCrestCd = 0.45;
          player.boostTrailTimer = Math.max(player.boostTrailTimer || 0, 0.24);
          triggerSquash(1.14, 1.0);
          triggerHaptic(8);
          spawnBurst(toWX(player.x), toWY(player.y - 16, activeLevel.height), 0xbae6fd, 5, 2.2, { additive: true, grav: 0.5, scale0: 0.55, scaleEnd: 0.04, life: 0.28 });
        }
        if (Math.random() < dt * 16) {
          spawnBurst(toWX(player.x + (Math.random() - 0.5) * 40), toWY(player.y, activeLevel.height) + 0.08, 0xe0f2fe, 1, 1.8, { additive: true, grav: -4.2, scale0: 0.55, scaleEnd: 0.04, life: 0.40 });
        }
        break;
      }
    }
  }
  // v47: Air-Dash Boost Star Rings (directional burst launch + sparkle ring pop)
  if (dynamicObjects.boostRings.length > 0 && !player.onVine) {
    const pMidY = player.y - player.h * 0.5;
    const prevMidX = (typeof player.prevX === 'number') ? player.prevX : player.x;
    const prevMidY = ((typeof player.prevY === 'number') ? player.prevY : player.y) - player.h * 0.5;
    const segX = player.x - prevMidX;
    const segY = pMidY - prevMidY;
    const segLenSq = segX * segX + segY * segY;
    for (let bi = 0; bi < dynamicObjects.boostRings.length; bi++) {
      const bo = dynamicObjects.boostRings[bi];
      if (bo.cooldown > 0) bo.cooldown = Math.max(0, bo.cooldown - dt);
      if (bo.pop > 0) bo.pop = Math.max(0, bo.pop - dt * 2.6);
      if (bo.cooldown <= 0) {
        // v1.0.91: Swept segment-to-circle Booster-Gate check prevents high-speed tunneling on frame spikes
        const tProj = segLenSq > 1e-4 ? Math.max(0, Math.min(1, ((bo.data.x - prevMidX) * segX + (bo.data.y - prevMidY) * segY) / segLenSq)) : 1;
        const dx = (prevMidX + segX * tProj) - bo.data.x;
        const dy = (prevMidY + segY * tProj) - bo.data.y;
        if (dx * dx + dy * dy <= 36 * 36) {
          bo.cooldown = 1.15;
          bo.pop = 1.0;
          player.vx = bo.data.vx;
          player.vy = bo.data.vy;
          player.facing = bo.data.vx >= 0 ? 1 : -1;
          player.grounded = false;
          player.jumpCutAllowed = false;
          player.vineLaunchTimer = 0.55;
          player.boostTrailTimer = 0.58;
          player.rollCooldown = 0;
          player.exciteTimer = Math.max(player.exciteTimer || 0, 0.48);
          player.earLagVel -= 3.6;
          triggerSquash(1.22, 1.4);
          SFX.boost();
          triggerHaptic(16);
          spawnBurst(bo.wx, bo.wy, 0xfde047, 10, 3.6, { additive: true, grav: 1.5, scale0: 0.9, scaleEnd: 0.05, life: 0.45 });
          spawnBurst(bo.wx, bo.wy, 0x38bdf8, 8, 3.0, { additive: true, grav: 0.8, scale0: 0.75, scaleEnd: 0.05, life: 0.40 });
          spawnPopup(bo.wx, bo.wy + 0.95, 'BOOST!', 'combo');
          if (!player.usedBoostRing) {
            player.usedBoostRing = true;
            questDirty = true;
          }
        }
      }
    }
  }

  if (player.grounded || player.onVine) player.updraftCrestCd = 0;
  if (player.boostTrailTimer > 0) {
    player.boostTrailTimer = Math.max(0, player.boostTrailTimer - dt);
    if (player.grounded || player.onVine) {
      player.boostTrailTimer = 0;
    } else if (Math.random() < dt * 26) {
      const col = Math.random() < 0.55 ? 0xfde047 : 0x38bdf8;
      spawnBurst(
        toWX(player.x - player.facing * 12),
        toWY(player.y - player.h * 0.45, activeLevel.height),
        col, 1, 1.35, { additive: true, grav: 0.4, scale0: 0.62, scaleEnd: 0.04, life: 0.30 }
      );
    }
  }

  // v52: Unified-width swept X/wall & Y/ground collision (zero corner deadzones, moving-platform push/swept grounding, tight trampoline pad)
  const allPlatforms = cachedPlatforms;
  const bodyHalfW = player.w * 0.45;
  const prevOnPlatform = player.onPlatform;
  player.x += player.vx * dt;
  player.x = Math.max(bodyHalfW + 4, Math.min(activeLevel.width - bodyHalfW - 4, player.x));
  player.wallDir = 0;

  for (let pi = 0; pi < allPlatforms.length; pi++) {
    const p = allPlatforms[pi];
    if (p.collapsed || p.solid === false) continue;
    if (player.y > p.y + PHYS.ledgeSnapPx && player.y - player.h < p.y + p.h - 4) {
      const overlapL = (player.x + bodyHalfW) - p.x;
      const overlapR = (p.x + p.w) - (player.x - bodyHalfW);
      if (overlapL > 0 && overlapR > 0) {
        // v1.0.95: Toe-clip ledge step-up forgiveness when barely grazing top 10px of a ledge face
        const ledgeMantleTol = PHYS.ledgeSnapPx + 10;
        if (!player.grounded && player.vy >= -90 && player.vy <= 260 && player.y <= p.y + ledgeMantleTol) {
          let mantleClear = true;
          for (let mi = 0; mi < allPlatforms.length; mi++) {
            const mp = allPlatforms[mi];
            if (mp === p || mp.collapsed || mp.solid === false) continue;
            if (player.x + bodyHalfW > mp.x && player.x - bodyHalfW < mp.x + mp.w && p.y > mp.y + 4 && p.y - player.h < mp.y + mp.h - 4) {
              mantleClear = false;
              break;
            }
          }
          if (mantleClear) {
            player.y = p.y;
            player.vy = Math.min(player.vy, -65);
            triggerSquash(1.08, 0.7);
            spawnBurst(toWX(player.x), toWY(p.y, activeLevel.height) + 0.05, 0xe7d8c0, 4, 1.5, { grav: 3.6, scale0: 0.52, scaleEnd: 0.05, life: 0.28 });
            continue;
          }
        }
        const relVx = player.vx - ((p.dx || 0) / dt);
        const hitRightWall = (relVx > 0 || (relVx === 0 && overlapL <= overlapR));
        const hitWallSign = hitRightWall ? 1 : -1;
        if (hitRightWall) {
          player.x = p.x - bodyHalfW;
          if (player.vx > 0) player.vx = 0;
        } else {
          player.x = p.x + p.w + bodyHalfW;
          if (player.vx < 0) player.vx = 0;
        }
        player.wallDir = hitWallSign;
        player.wallCoyoteTimer = 0.115;
        player.wallCoyoteDir = hitWallSign;
        // v1.0.83: Roll-Dash wall-bonk cancels spin cleanly with tactile recoil instead of wall-pinning
        if (player.rolling > 0 && Math.sign(player.rollDir || hitWallSign) === hitWallSign) {
          player.rolling = 0;
          player.rollAngle = 0;
          player.prevRollAngle = 0;
          player.vx = -hitWallSign * 115;
          if (!player.grounded) player.vy = Math.min(player.vy, -135);
          triggerSquash(0.84, -1.5);
          addCamShake(0.08);
          triggerHaptic(14);
          spawnBurst(
            toWX(player.x + hitWallSign * bodyHalfW),
            toWY(player.y - player.h * 0.45, activeLevel.height),
            0xe7d8c0, 6, 2.2, { grav: 3.6, scale0: 0.62, scaleEnd: 0.05, life: 0.30 }
          );
        }
      } else if (!player.grounded) {
        if (keys.right && Math.abs((player.x + bodyHalfW) - p.x) <= 1.5) {
          player.wallDir = 1;
          player.wallCoyoteTimer = 0.115;
          player.wallCoyoteDir = 1;
        } else if (keys.left && Math.abs((player.x - bodyHalfW) - (p.x + p.w)) <= 1.5) {
          player.wallDir = -1;
          player.wallCoyoteTimer = 0.115;
          player.wallCoyoteDir = -1;
        }
      }
    }
  }

  // Move Y & resolve highest valid floor / trampoline pad / ceiling collisions
  const prevY = player.y;
  const prevVy = player.vy;
  player.y += player.vy * dt;
  player.grounded = false;
  player.onPlatform = null;

  let bestFloor = null;
  let bestSpringPad = null;
  let bestCeiling = null;

  for (let pi = 0; pi < allPlatforms.length; pi++) {
    const p = allPlatforms[pi];
    if (p.collapsed || p.solid === false) continue;
    if (player.x + bodyHalfW > p.x && player.x - bodyHalfW < p.x + p.w) {
      const prevPlatY = p.y - (p.dy || 0);
      const prevPlatBottom = (p.y + p.h) - (p.dy || 0);
      const relVy = player.vy - ((p.dy || 0) / dt);
      const snapTol = Math.max(PHYS.ledgeSnapPx, Math.abs(p.dy || 0) + 5);
      const wasRiding = (prevOnPlatform === p);

      // Tight visual trampoline pad check: only bounces when feet actually contact the centered purple mat (~52px wide, raised 14px)
      if (p.kind === 'spring') {
        const padCx = p.x + p.w * 0.5;
        const padHalfW = Math.min(26, p.w * 0.28);
        const padTopY = p.y - 14;
        if (Math.abs(player.x - padCx) <= padHalfW) {
          const hitPadFromAbove = player.vy >= 0 && prevY <= padTopY + 16 && player.y >= padTopY;
          const steppedOntoPad = prevVy >= 0 && Math.abs(player.y - p.y) <= 6 && Math.abs(player.x - padCx) <= padHalfW - 3;
          if (hitPadFromAbove || steppedOntoPad) {
            if (!bestSpringPad || padTopY < bestSpringPad.padTopY) {
              bestSpringPad = { p, padTopY };
            }
          }
        }
      }

      if ((relVy >= -20 && prevY <= prevPlatY + snapTol && player.y >= p.y - 0.5) ||
          (wasRiding && player.vy >= 0 && Math.abs(player.y - p.y) <= Math.max(10, Math.abs(p.dy || 0) + 4))) {
        if (!bestFloor || p.y < bestFloor.y) {
          bestFloor = p;
        }
      } else if (player.vy < 0 && prevY - player.h >= prevPlatBottom - 10 && player.y - player.h <= p.y + p.h) {
        if (!bestCeiling || (p.y + p.h) > (bestCeiling.y + bestCeiling.h)) {
          bestCeiling = p;
        }
      }
    }
  }

  if (bestSpringPad) {
    const p = bestSpringPad.p;
    // v1.0.79: Hold Jump or buffer Jump on trampoline contact for a +16% Super Bounce
    const superBounce = Boolean(keys.up || player.jumpBufferTimer > 0);
    player.y = bestSpringPad.padTopY;
    player.vy = (superBounce ? -915 : -790) * jumpMul;
    player.grounded = false;
    player.onPlatform = null;
    player.coyoteTimer = 0;
    player.wallCoyoteTimer = 0;
    player.wallCoyoteDir = 0;
    player.vineLaunchTimer = 0;
    player.jumpBufferTimer = 0;
    player.jumpCutAllowed = false;
    if (superBounce) player.rollCooldown = 0;
    player.onSurface = 'spring';
    if (!player.touchedSurfaces.has('spring')) {
      player.touchedSurfaces.add('spring');
      questDirty = true;
    }
    triggerSquash(superBounce ? 1.38 : 1.30, superBounce ? 2.6 : 2.2);
    addCamShake(superBounce ? 0.25 : 0.20);
    SFX.bouncePunch();
    const wx = toWX(player.x), wy = toWY(player.y, activeLevel.height);
    spawnBurst(wx, wy + 0.08, superBounce ? 0xfde047 : 0xc084fc, superBounce ? 10 : 8, 2.8, { additive: true, ring: true, grav: 0.4, scale0: 0.9, scaleEnd: superBounce ? 2.15 : 1.85, life: 0.36 });
    spawnBurst(wx, wy + 0.14, 0xf5d0fe, superBounce ? 10 : 8, 3.6, { additive: true, grav: 4.5, scale0: 0.8, scaleEnd: 0.05, life: 0.42 });
    spawnPopup(wx, wy + 1.0, superBounce ? 'SUPER BOUNCE!' : 'BOUNCE', 'spring');
    player.exciteTimer = 0.65;
    triggerHaptic(22);
    for (let ti = 0; ti < dynamicObjects.trampolines.length; ti++) {
      const tr = dynamicObjects.trampolines[ti];
      if (tr.platform === p) { tr.comp = 0.42; tr.vel = -2.4; break; }
    }
  } else if (bestFloor) {
    const p = bestFloor;
    player.y = p.y;
    player.grounded = true;
    player.onPlatform = p;
    if (p.move && !player.rodeMover) {
      player.rodeMover = true;
      questDirty = true;
    }
    if (p.crumble && p.crumbleState === 'solid') {
      p.crumbleState = 'shaking';
      p.crumbleTimer = 0.65;
      if (!player.triggeredCrumble) {
        player.triggeredCrumble = true;
        questDirty = true;
      }
      triggerHaptic(10);
    }
    player.coyoteTimer = PHYS.coyoteTime;
    player.onSurface = p.kind;
    if (!player.touchedSurfaces.has(p.kind)) {
      player.touchedSurfaces.add(p.kind);
      questDirty = true;
    }
    if (!player.wasGrounded && prevVy > 140) {
      const impact = Math.min(1, (prevVy - 140) / 560);
      triggerSquash(0.84 - impact * 0.19, -2.0 - impact * 2.5);
      player.earLagVel -= 4.0 + impact * 6.0;
      addCamShake(impact * 0.18);
      SFX.land(impact);
      if (impact > 0.35) triggerHaptic(Math.round(8 + impact * 10));
      spawnBurst(toWX(player.x), toWY(player.y, activeLevel.height) + 0.05, 0xe7d8c0, 5 + Math.round(impact * 5), 1.6 + impact * 1.4, { grav: 4.2, scale0: 0.75 + impact * 0.4, scaleEnd: 0.05, life: 0.38 });
    }
    player.vy = 0;
    player.jumpCutAllowed = false;
    // v1.1.3: Clear leftover vine/booster aero-glide timer on landing so next jump has crisp normal air control
    player.vineLaunchTimer = 0;
  } else if (bestCeiling) {
    const p = bestCeiling;
    // v34 + v1.0.83: Upward ceiling corner-nudge with neighbor-wall clearance guard
    const leftOverlap = (player.x + bodyHalfW) - p.x;
    const rightOverlap = (p.x + p.w) - (player.x - bodyHalfW);
    const cornerSnap = 14;
    let nudgeX = null;
    if (leftOverlap > 0 && leftOverlap <= cornerSnap && player.vx <= 60) {
      nudgeX = Math.max(bodyHalfW + 4, p.x - bodyHalfW - 1);
    } else if (rightOverlap > 0 && rightOverlap <= cornerSnap && player.vx >= -60) {
      nudgeX = Math.min(activeLevel.width - bodyHalfW - 4, p.x + p.w + bodyHalfW + 1);
    }
    let nudgeClear = nudgeX !== null;
    if (nudgeClear) {
      for (let ni = 0; ni < allPlatforms.length; ni++) {
        const np = allPlatforms[ni];
        if (np === p || np.collapsed || np.solid === false) continue;
        if (nudgeX + bodyHalfW > np.x && nudgeX - bodyHalfW < np.x + np.w && player.y > np.y + 4 && player.y - player.h < np.y + np.h - 4) {
          nudgeClear = false;
          break;
        }
      }
    }
    if (nudgeClear) {
      player.x = nudgeX;
    } else {
      player.y = p.y + p.h + player.h;
      player.vy = 0;
      player.jumpCutAllowed = false;
      triggerSquash(0.88, -1.2);
      addCamShake(0.06);
    }
  }

  // Consume buffered jump immediately upon landing or wall contact (v63: buffered wall-kick)
  if (player.jumpBufferTimer > 0 && (player.grounded || player.coyoteTimer > 0)) {
    player.jumpBufferTimer = 0;
    executeJumpImpulse();
  } else if (player.jumpBufferTimer > 0 && (player.wallDir !== 0 || player.wallCoyoteTimer > 0) && !player.onVine) {
    player.jumpBufferTimer = 0;
    performJump();
  }

  // v63: Track last guaranteed-solid platform ledge (fixed player.onPlatform reference)
  if (player.grounded && player.onPlatform && !player.onPlatform.crumble && !player.onPlatform.collapsed && player.onPlatform.solid !== false && player.onPlatform.kind !== 'spring') {
    const gp = player.onPlatform;
    const pad = Math.min(34, gp.w * 0.25);
    player.lastSafeX = Math.max(gp.x + pad, Math.min(gp.x + gp.w - pad, player.x));
    player.lastSafeY = gp.y;
  }

  // Fall safety respawn (uses lit checkpoint or last safe solid ledge, never spawns in mid-air!)
  if (player.y > activeLevel.height + 120) {
    const rawTarget = player.checkpoint
      || (typeof player.lastSafeX === 'number' ? { x: player.lastSafeX, y: player.lastSafeY } : activeLevel.spawn);
    const resp = findSafeRespawnPoint(rawTarget.x, rawTarget.y);
    player.x = resp.x;
    player.y = resp.y - 2;
    player.prevX = player.x;
    player.prevY = player.y;
    player.vx = 0;
    player.vy = 0;
    player.rolling = 0;
    player.rollAngle = 0;
    player.prevRollAngle = 0;
    player.onVine = null;
    player.vineGraceTimer = 0.32;
    player.vineLaunchTimer = 0;
    player.jumpBufferTimer = 0;
    player.rollBufferTimer = 0;
    player.coyoteTimer = 0;
    player.wallCoyoteTimer = 0;
    player.wallCoyoteDir = 0;
    player.jumpHoldTime = 0;
    player.jumpMeterVal = 0;
    player.boostTrailTimer = 0;
    player.camAnchorY = player.y;
    player.squashY = 0.78;
    player.squashXZ = 1.24;
    spawnBurst(toWX(player.x), toWY(player.y, activeLevel.height) + 0.2, 0xfde68a, 12, 2.8, { additive: true, grav: 2.2, scale0: 0.9, scaleEnd: 0.05, life: 0.42 });
    spawnPopup(toWX(player.x), toWY(player.y, activeLevel.height) + 1.05, 'SAFE RESPAWN', 'combo');
  }

  // v1.1.3 + v1.1.7: Zero-alloc swept segment-to-point pickup & vine-catch kinematics
  const pPrevX = (typeof player.prevX === 'number') ? player.prevX : player.x;
  const pPrevY = (typeof player.prevY === 'number') ? player.prevY : player.y;
  const pMoveDx = player.x - pPrevX;
  const pMoveDy = player.y - pPrevY;
  const pMoveLen2 = pMoveDx * pMoveDx + pMoveDy * pMoveDy;

  // v27 + v1.1.3: Check Meadow Lantern Checkpoints (swept)
  for (let ci = 0; ci < dynamicObjects.checkpoints.length; ci++) {
    const cp = dynamicObjects.checkpoints[ci];
    if (!cp.lit && sweptPointDist(pPrevX, pPrevY - 24, pMoveDx, pMoveDy, pMoveLen2, cp.data.x, cp.data.y - 24) < 58) {
      cp.lit = true;
      cp.swingVel = 4.2 * (player.vx >= 0 ? 1 : -1);
      cp.glassMat.color.set('#fef08a');
      cp.glassMat.emissive.set('#f59e0b');
      cp.glassMat.emissiveIntensity = 1.55;
      cp.glowLight.intensity = 1.85;
      player.checkpoint = { x: cp.data.x, y: cp.data.y };
      player.checkpointLit = true;
      const cx = toWX(cp.data.x), cy = toWY(cp.data.y, activeLevel.height);
      spawnBurst(cx + 0.42, cy + 1.35, 0xfbbf24, 16, 3.4, { additive: true, grav: 1.4, scale0: 0.95, scaleEnd: 0.05, life: 0.55 });
      SFX.checkpoint();
      player.happyTimer = 1.1;
      triggerHaptic([14, 28, 18]);
      registerComboCollect(cx, cy + 1.9, 2, 'CHECKPOINT');
      updateQuestUI();
    }
  }

  // v31: Collect Instanced Meadow Coins & chain combo chimes
  if (dynamicObjects.coins.length > 0 && dynamicObjects.coinsIM) {
    let anyCollected = false;
    for (let ci = 0; ci < dynamicObjects.coins.length; ci++) {
      const coin = dynamicObjects.coins[ci];
      if (coin.collected) continue;
      if (sweptPointDist(pPrevX, pPrevY - 24, pMoveDx, pMoveDy, pMoveLen2, coin.x, coin.y) < _perks.coinRadius) {
        coin.collected = true;
        anyCollected = true;
        _tmpObj3D.position.set(coin.wx, coin.wy, 0);
        _tmpObj3D.scale.setScalar(0);
        _tmpObj3D.updateMatrix();
        dynamicObjects.coinsIM.setMatrixAt(ci, _tmpObj3D.matrix);
        spawnBurst(coin.wx, coin.wy, 0xfde047, 9, 2.8, { additive: true, grav: 1.8, scale0: 0.85, scaleEnd: 0.05, life: 0.42 });
        registerComboCollect(coin.wx, coin.wy + 0.55, 1, '+1');
        triggerHaptic(10);
      }
    }
    if (anyCollected) {
      dynamicObjects.coinsIM.instanceMatrix.needsUpdate = true;
      updateQuestUI();
    }
  }

  // v52: Vine catch check using live vine angle + true 2D tangential momentum projection
  if (!player.grounded && dynamicObjects.vineAnchor && player.vy > -420 && player.vineGraceTimer <= 0) {
    const v = dynamicObjects.vineAnchor;
    const L = Math.max(90, v.length);
    const vAng = v.angle || 0;
    const handY = player.y - player.h * 0.58;
    const tipX = v.x + Math.sin(vAng) * L;
    const tipY = v.y + Math.cos(vAng) * L;
    const midX = v.x + Math.sin(vAng) * (L * 0.80);
    const midY = v.y + Math.cos(vAng) * (L * 0.80);
    const prevHandY = pPrevY - player.h * 0.58;
    const dTip = sweptPointDist(pPrevX, prevHandY, pMoveDx, pMoveDy, pMoveLen2, tipX, tipY);
    const dMid = sweptPointDist(pPrevX, prevHandY, pMoveDx, pMoveDy, pMoveLen2, midX, midY);
    if (dTip < 46 || dMid < 38) {
      player.onVine = v;
      player.vineGrabLock = Boolean(keys.up);
      player.rolling = 0;
      player.rollAngle = 0;
      player.jumpHoldTime = 0;
      player.jumpCutAllowed = false;
      player.vineAngle = Math.max(-1.22, Math.min(1.22, Math.atan2(player.x - v.x, Math.max(24, handY - v.y))));
      const tangSpeed = player.vx * Math.cos(player.vineAngle) - player.vy * Math.sin(player.vineAngle);
      player.vineVel = Math.max(-4.2, Math.min(4.2, (tangSpeed / L) * 0.94 + (v.angVel || 0) * 0.25));
      v.angle = player.vineAngle;
      v.angVel = player.vineVel;
      player.usedVine = true;
      triggerHaptic(12);
      SFX.shaman();
    }
  }

  // Check Jump Target Markers
  for (let mi = 0; mi < dynamicObjects.markers.length; mi++) {
    const m = dynamicObjects.markers[mi];
    if (player.grounded && Math.abs(player.y - m.data.y) < 12 && Math.abs(player.x - m.data.x) <= m.data.radius) {
      if (!player.landedMarkers.has(m.data.id)) {
        player.landedMarkers.add(m.data.id);
        m.mesh.material.color.set('#22c55e');
        m.mesh.material.emissive.set('#16a34a');
        const mx = toWX(m.data.x), my = toWY(m.data.y, activeLevel.height);
        spawnBurst(mx, my + 0.18, 0x4ade80, 10, 2.8, { additive: true, grav: 2.0, scale0: 0.9, scaleEnd: 0.05, life: 0.45 });
        registerComboCollect(mx, my + 0.9, 1, '+1');
        updateQuestUI();
      }
    }
  }

  // Check Farm Plots (Tutorial 04)
  for (let fi = 0; fi < dynamicObjects.farmPlots.length; fi++) {
    const fp = dynamicObjects.farmPlots[fi];
    if (!fp.planted && player.grounded && Math.abs(player.x - fp.x) < 42) {
      fp.planted = true;
      player.plantedCount++;
      player.plantTimer = 0.65;
      player.vx *= 0.25;
      triggerSquash(0.84, -1.2);
      const fx = toWX(fp.x), fy = toWY(fp.y, activeLevel.height);
      spawnBurst(fx, fy + 0.18, 0x854d0e, 9, 2.4, { grav: 5.5, scale0: 0.82, scaleEnd: 0.1, life: 0.48 });
      spawnBurst(fx, fy + 0.30, 0x86efac, 8, 2.8, { additive: true, grav: 1.8, scale0: 0.9, scaleEnd: 0.05, life: 0.52 });
      registerComboCollect(fx, fy + 0.95, 5, 'Planted +5');
      const sprout = cloneScultaModel('acorn', 0.58);
      sprout.position.set(fx, fy + 0.15, 0);
      sprout.scale.setScalar(0.05);
      worldGroup.add(sprout);
      fp.sprout = sprout;
      fp.growT = 0.01;
      updateQuestUI();
      if (player.plantedCount >= 5) triggerVictory();
    }
  }

  // Check Golden Acorn Pickup (v1.1.3: swept segment check)
  if (activeLevel.acorn && !player.hasAcorn && dynamicObjects.acornMesh) {
    if (sweptPointDist(pPrevX, pPrevY - 24, pMoveDx, pMoveDy, pMoveLen2, activeLevel.acorn.x, activeLevel.acorn.y) < 52) {
      player.hasAcorn = true; player.acornTime = levelTime; player.happyTimer = 1.3; triggerHaptic([16, 26, 22]);
      const ax = toWX(activeLevel.acorn.x), ay = toWY(activeLevel.acorn.y, activeLevel.height);
      spawnBurst(ax, ay + 0.25, 0xfbbf24, 14, 3.4, { additive: true, grav: 1.6, scale0: 1.1, scaleEnd: 0.05, life: 0.58 });
      addCamShake(0.11);
      triggerSquash(1.14, 1.0);
      const rvSplit = dynamicObjects.rival;
      const splitBehind = (rvSplit && rvSplit.hasAcorn && typeof rvSplit.acornTime === 'number')
        ? Math.max(0.1, levelTime - rvSplit.acornTime).toFixed(1)
        : null;
      registerComboCollect(ax, ay + 1.0, 10, splitBehind ? `ACORN (-${splitBehind}s)` : 'Acorn +10');
      showToast(splitBehind ? `Golden Acorn collected! (${splitBehind}s behind ${rvSplit.label || 'Rival'} — sprint home!)` : 'Golden Acorn collected! Bring it to the Burrow!');
      updateQuestUI();
    }
  }

  // Check Burrow Delivery
  const deliveryHole = activeLevel.hole || activeLevel.burrow;
  // v55: AI Rival Racer NPC physics, 2D progress, moving-platform carry, vaulting & live race track bar
  if (dynamicObjects.rival && !player.levelComplete) {
    const rv = dynamicObjects.rival;
    const acornPt = activeLevel.acorn;
    const holePt = deliveryHole || activeLevel.spawn;
    const goalTarget = rv.hasAcorn ? holePt : acornPt;
    const leg1Dist = Math.max(180, acornPt ? Math.hypot(acornPt.x - activeLevel.spawn.x, acornPt.y - activeLevel.spawn.y) : 1000);
    const leg2Dist = Math.max(180, acornPt && holePt ? Math.hypot(holePt.x - acornPt.x, holePt.y - acornPt.y) : leg1Dist);
    const pProg = player.hasAcorn
      ? 1.0 + Math.max(0, Math.min(1, 1.0 - Math.hypot(player.x - holePt.x, player.y - holePt.y) / leg2Dist))
      : Math.max(0, Math.min(1, 1.0 - (acornPt ? Math.hypot(player.x - acornPt.x, player.y - acornPt.y) / leg1Dist : 0)));
    const rProg = rv.finished ? 2.0 : (rv.hasAcorn
      ? 1.0 + Math.max(0, Math.min(1, 1.0 - Math.hypot(rv.x - holePt.x, rv.y - holePt.y) / leg2Dist))
      : Math.max(0, Math.min(1, 1.0 - (acornPt ? Math.hypot(rv.x - acornPt.x, rv.y - acornPt.y) / leg1Dist : 0))));

    if (goalTarget && !rv.finished) {
      if (rv.grounded && rv.ridingPlat) {
        if (rv.ridingPlat.dx) rv.x += rv.ridingPlat.dx;
        if (rv.ridingPlat.dy) rv.y += rv.ridingPlat.dy;
      }
      const dxGoal = goalTarget.x - rv.x;
      let dir = Math.abs(dxGoal) > 10 ? Math.sign(dxGoal) : 0;
      if (dir === 0 && goalTarget.y < rv.y - 80) {
        dir = rv.facing || 1;
      }
      if (dir !== 0) rv.facing = dir;
      if (rv.jumpCd > 0) rv.jumpCd -= dt;
      if (rv.leadCd > 0) rv.leadCd -= dt;
      if (rv.rollCd > 0) rv.rollCd -= dt;
      if (rv.wallKickCd > 0) rv.wallKickCd -= dt;
      if (rv.boostCd > 0) rv.boostCd -= dt;
      // v1.1.2: Rival coyote-time grace window (prevents unfair pit drops on fast roll-dash edges & crumble collapses)
      if (rv.grounded) {
        rv.coyoteTimer = 0.13;
      } else if ((rv.coyoteTimer || 0) > 0) {
        rv.coyoteTimer = Math.max(0, rv.coyoteTimer - dt);
      }
      if (rv.rolling > 0) {
        rv.rolling = Math.max(0, rv.rolling - dt);
        rv.rollAngle += dt * 16.5;
      } else {
        rv.rollAngle = 0;
      }

      const rubber = Math.max(0.78, Math.min(1.22, 0.92 + (pProg - rProg) * 0.46));
      const finalSprint = (rv.hasAcorn && holePt && Math.hypot(rv.x - holePt.x, rv.y - holePt.y) < 340 && Math.abs(pProg - rProg) < 0.28) ? 1.09 : 1.0;
      // v1.0.82: Surface-aware rival speed/traction (ice glide, sticky chocolate) & booster-gate arc preservation
      const surfKind = (rv.grounded && rv.ridingPlat) ? rv.ridingPlat.kind : '';
      const surfSpdMul = surfKind === 'ice' ? 1.07 : (surfKind === 'chocolate' ? 0.86 : 1.0);
      const baseSpd = rv.rolling > 0 ? (375 * (rv.speedMul || 1)) : (252 * rubber * (rv.speedMul || 1) * finalSprint * surfSpdMul);
      const targetSpd = dir * baseSpd;
      // v1.0.90: Preserve diagonal wall-kick separation arc (wallKickCd > 0.14) alongside booster/roll-jump aero glide
      const steerRate = rv.boostCd > 0.12 ? 1.4 : (rv.wallKickCd > 0.14 ? 1.8 : (rv.rolling > 0 ? 12 : (surfKind === 'ice' ? 3.8 : (surfKind === 'chocolate' ? 11.0 : 8.5))));
      rv.vx += (targetSpd - rv.vx) * Math.min(1, dt * steerRate);
      // v1.0.94: Safe tactical fast-fall dive on downhill legs when solid ground lies beneath
      let rvFastFall = false;
      if (!rv.grounded && rv.vy > 110 && rv.boostCd <= 0 && goalTarget.y > rv.y + 72) {
        for (let pi = 0; pi < cachedPlatforms.length; pi++) {
          const p = cachedPlatforms[pi];
          if (p.collapsed || p.solid === false) continue;
          if (rv.x >= p.x + 8 && rv.x <= p.x + p.w - 8 && p.y > rv.y && p.y <= rv.y + 420) {
            rvFastFall = true;
            break;
          }
        }
      }
      rv.fastFalling = rvFastFall;
      rv.vy = rvFastFall ? Math.min(920, rv.vy + 2060 * dt) : Math.min(780, rv.vy + 1520 * dt);

      for (let ui = 0; ui < dynamicObjects.updrafts.length; ui++) {
        const ud = dynamicObjects.updrafts[ui].data;
        if (rv.x >= ud.x - 8 && rv.x <= ud.x + ud.w + 8 && rv.y <= ud.y + 24 && rv.y >= ud.y - ud.h) {
          rv.vy = Math.max(-460, rv.vy - (ud.force + 350) * dt);
          rv.grounded = false;
          // v1.0.90: Updraft apex-exit horizontal kick so rival vaults cleanly onto upper ledges
          if (rv.y <= ud.y - ud.h + 52 && dir !== 0 && (rv.boostCd || 0) <= 0) {
            const rvUpdraftCrest = 315 * (rv.speedMul || 1);
            rv.vx = dir * Math.max(Math.abs(rv.vx), rvUpdraftCrest);
            rv.vy = Math.min(rv.vy, -320);
            rv.boostCd = 0.24;
            spawnBurst(toWX(rv.x), toWY(rv.y - 16, activeLevel.height), 0xbae6fd, 4, 2.0, { additive: true, grav: 0.6, scale0: 0.52, scaleEnd: 0.04, life: 0.26 });
          }
        }
      }
      // v70 + v1.0.94: Swept segment-to-circle Rival Booster-Gate collision (prevents high-speed tunneling)
      if (rv.boostCd <= 0) {
        const rvSegDx = rv.vx * dt;
        const rvSegDy = rv.vy * dt;
        const rvSegLen2 = rvSegDx * rvSegDx + rvSegDy * rvSegDy;
        const rvStartY = rv.y - 24;
        for (let bi = 0; bi < dynamicObjects.boostRings.length; bi++) {
          const bo = dynamicObjects.boostRings[bi];
          const br = bo.data;
          const rvTProj = rvSegLen2 > 1e-4
            ? Math.max(0, Math.min(1, ((br.x - rv.x) * rvSegDx + (br.y - rvStartY) * rvSegDy) / rvSegLen2))
            : 0;
          const rvClX = rv.x + rvSegDx * rvTProj;
          const rvClY = rvStartY + rvSegDy * rvTProj;
          if (Math.hypot(rvClX - br.x, rvClY - br.y) < 38) {
            rv.vx = br.vx * 0.94;
            rv.vy = br.vy * 0.94;
            rv.grounded = false;
            rv.coyoteTimer = 0;
            rv.boostCd = 0.42;
            rv.rollCd = 0;
            bo.pop = 1.0;
            spawnBurst(toWX(br.x), toWY(br.y, activeLevel.height), 0x38bdf8, 7, 2.8, { additive: true, grav: 1.2, scale0: 0.72, scaleEnd: 0.05, life: 0.34 });
            break;
          }
        }
      }
      // v58 + v1.1.2 + v1.2.0: Swept rival vine-vault with aero arc preservation & physical vine pendulum recoil
      if (!rv.grounded && dynamicObjects.vineAnchor && rv.jumpCd <= 0) {
        const v = dynamicObjects.vineAnchor;
        const tipX = v.x + Math.sin(v.angle || 0) * Math.max(90, v.length);
        const tipY = v.y + Math.cos(v.angle || 0) * Math.max(90, v.length);
        const rvVDx = rv.vx * dt;
        const rvVDy = rv.vy * dt;
        const rvVLen2 = rvVDx * rvVDx + rvVDy * rvVDy;
        if (sweptPointDist(rv.x, rv.y - 24, rvVDx, rvVDy, rvVLen2, tipX, tipY) < 58) {
          const vDir = dir || rv.facing || 1;
          rv.vx = vDir * 380;
          rv.vy = -440;
          rv.coyoteTimer = 0;
          rv.boostCd = Math.max(rv.boostCd || 0, 0.32);
          rv.jumpCd = 0.75;
          if (!player.onVine) {
            v.angVel = Math.max(-3.2, Math.min(3.2, (v.angVel || 0) + vDir * 1.45));
          }
          spawnBurst(toWX(tipX), toWY(tipY, activeLevel.height), 0x86efac, 6, 2.2, { grav: 2.0, scale0: 0.55, scaleEnd: 0.05, life: 0.34 });
        }
      }
      // v58: Player Slipstream Drafting behind AI Rival (+16% speed surge + wind streaks)
      if (!player.levelComplete && !rv.finished && player.facing === rv.facing) {
        const gapBehind = (rv.x - player.x) * player.facing;
        const dyDraft = Math.abs(rv.y - player.y);
        if (gapBehind >= 35 && gapBehind <= 170 && dyDraft <= 55 && Math.abs(player.vx) > 120) {
          player.vx += player.facing * 240 * dt;
          player.vx = Math.max(-440, Math.min(440, player.vx));
          player._draftTimer = (player._draftTimer || 0) + dt;
          if (player._draftTimer > 0.32) {
            player._draftTimer = 0;
            spawnBurst(toWX(player.x - player.facing * 12), toWY(player.y - 20, activeLevel.height), 0x38bdf8, 3, 1.8, { additive: true, grav: 0.4, scale0: 0.48, scaleEnd: 0.04, life: 0.24 });
            if ((player._draftPopupCd || 0) <= 0) {
              player._draftPopupCd = 3.6;
              spawnPopup(toWX(player.x), toWY(player.y, activeLevel.height) + 1.35, 'SLIPSTREAM!', 'combo');
            }
          }
        }
      }
      if ((player._draftPopupCd || 0) > 0) player._draftPopupCd = Math.max(0, player._draftPopupCd - dt);
      // v74: Rival Slipstream Drafting behind Player for competitive straightaway overtakes
      if (!player.levelComplete && !rv.finished && player.facing === rv.facing) {
        const gapRivalBehind = (player.x - rv.x) * rv.facing;
        const dyRivalDraft = Math.abs(player.y - rv.y);
        if (gapRivalBehind >= 36 && gapRivalBehind <= 165 && dyRivalDraft <= 55 && Math.abs(rv.vx) > 120) {
          rv.vx = Math.max(-390, Math.min(390, rv.vx + rv.facing * 165 * dt));
          rv._draftTimer = (rv._draftTimer || 0) + dt;
          if (rv._draftTimer > 0.36) {
            rv._draftTimer = 0;
            spawnBurst(toWX(rv.x - rv.facing * 12), toWY(rv.y - 20, activeLevel.height), 0xf97316, 2, 1.6, { additive: true, grav: 0.4, scale0: 0.44, scaleEnd: 0.04, life: 0.22 });
          }
        }
      }

      // Proactive multi-platform lookahead + Roll-Dash straightaways + Wall-Kick climbing
      if (dir !== 0) {
        const probeNear = rv.x + dir * 36;
        const probeFar = rv.x + dir * 115;
        let groundNear = false;
        let groundFar = false;
        let wallAhead = false;
        let higherPlatAhead = false;
        let ceilingBlocked = false;
        for (let pi = 0; pi < cachedPlatforms.length; pi++) {
          const p = cachedPlatforms[pi];
          if (p.collapsed || p.solid === false) continue;
          const crumbleUnsafe = !!(p.crumble && p.crumbleState === 'shaking' && p.crumbleTimer < 0.28);
          if (!crumbleUnsafe && probeNear >= p.x && probeNear <= p.x + p.w && Math.abs(p.y - rv.y) <= 26) groundNear = true;
          if (!crumbleUnsafe && probeFar >= p.x && probeFar <= p.x + p.w && Math.abs(p.y - rv.y) <= 26) groundFar = true;
          if (probeNear >= p.x - 6 && probeNear <= p.x + p.w + 6 && p.y < rv.y - 16 && p.y + p.h > rv.y - 46) wallAhead = true;
          if (probeFar >= p.x && probeFar <= p.x + p.w && p.y < rv.y - 34 && p.y > rv.y - 155) higherPlatAhead = true;
          if (!p.crumble && p.h >= 18 && rv.x + 14 > p.x && rv.x - 14 < p.x + p.w && p.y + p.h <= rv.y - 42 && p.y + p.h >= rv.y - 120) {
            ceilingBlocked = true;
          }
        }

        // v62: Proactive Wind-Jet Booster Gate & Updraft/Spring climb-assist targeting
        let boosterAhead = false;
        for (let bi = 0; bi < dynamicObjects.boostRings.length; bi++) {
          const br = dynamicObjects.boostRings[bi].data;
          const bdx = (br.x - rv.x) * dir;
          const bdy = (rv.y - 24) - br.y;
          if (bdx >= 32 && bdx <= 165 && bdy >= 16 && bdy <= 145 && (br.vx * dir >= -40)) {
            boosterAhead = true;
            break;
          }
        }
        // v1.0.78: Separate updraft thermal jump-in from flat spring-pad steering (run onto pad center instead of jumping over it)
        let updraftAhead = false;
        let flatSpringAhead = false;
        let elevatedSpringAhead = false;
        if (goalTarget.y < rv.y - 46) {
          for (let ui = 0; ui < dynamicObjects.updrafts.length; ui++) {
            const ud = dynamicObjects.updrafts[ui].data;
            const ucx = ud.x + ud.w * 0.5;
            const udx = (ucx - rv.x) * dir;
            if (udx >= 18 && udx <= 160 && rv.y <= ud.y + 30 && rv.y >= ud.y - ud.h) {
              updraftAhead = true;
              break;
            }
          }
          if (!updraftAhead) {
            for (let pi = 0; pi < cachedPlatforms.length; pi++) {
              const p = cachedPlatforms[pi];
              if (p.collapsed || p.kind !== 'spring') continue;
              const scx = p.x + p.w * 0.5;
              const sdx = (scx - rv.x) * dir;
              if (sdx >= 14 && sdx <= 135) {
                if (Math.abs(p.y - rv.y) <= 22) { flatSpringAhead = true; break; }
                if (p.y < rv.y - 22 && p.y >= rv.y - 125) { elevatedSpringAhead = true; break; }
              }
            }
          }
        }

        // v1.0.78: Edge ferry-timing brake when a moving platform is approaching across a gap
        let waitForFerry = false;
        if (rv.grounded && !groundNear) {
          for (let pi = 0; pi < cachedPlatforms.length; pi++) {
            const p = cachedPlatforms[pi];
            if (p.collapsed || !p.move || !p.dx) continue;
            const fcx = p.x + p.w * 0.5;
            const fdx = (fcx - rv.x) * dir;
            if (fdx > 95 && fdx < 210 && Math.abs(p.y - rv.y) <= 68 && Math.sign(p.dx) === -dir) {
              waitForFerry = true;
              break;
            }
          }
        }
        if (waitForFerry && (rv.ferryWait || 0) < 0.65) {
          rv.ferryWait = (rv.ferryWait || 0) + dt;
          rv.vx *= Math.max(0, 1 - dt * 14);
        } else {
          rv.ferryWait = 0;
        }

        // v70: Proactive vine-gap jump targeting when a vine tip is reachable ahead over a gap
        let vineAhead = false;
        if (!groundFar && dynamicObjects.vineAnchor) {
          const v = dynamicObjects.vineAnchor;
          const vTipX = v.x + Math.sin(v.angle || 0) * Math.max(90, v.length);
          const vTipY = v.y + Math.cos(v.angle || 0) * Math.max(90, v.length);
          const vdx = (vTipX - rv.x) * dir;
          if (vdx >= 28 && vdx <= 160 && vTipY >= rv.y - 175 && vTipY <= rv.y + 40) {
            vineAhead = true;
          }
        }

        const rvCanJump = rv.grounded || (rv.coyoteTimer || 0) > 0;
        if (rvCanJump && rv.jumpCd <= 0 && !(waitForFerry && rv.ferryWait < 0.65)) {
          const onShakingCrumble = !!(rv.ridingPlat && rv.ridingPlat.crumble && rv.ridingPlat.crumbleState === 'shaking');
          const onStickyChoc = !!(rv.ridingPlat && rv.ridingPlat.kind === 'chocolate' && groundFar && Math.abs(dxGoal) > 95);
          const needClimb = !flatSpringAhead && !ceilingBlocked && ((goalTarget.y < rv.y - 46 && Math.abs(dxGoal) < 280) || higherPlatAhead);
          if (!groundNear || wallAhead || needClimb || boosterAhead || updraftAhead || elevatedSpringAhead || vineAhead || onShakingCrumble || onStickyChoc) {
            // v70: Inherit 55% of horizontal moving-platform velocity on rival ferry leaps
            if (rv.ridingPlat && rv.ridingPlat.dx) {
              const rPlatVx = Math.max(-240, Math.min(240, rv.ridingPlat.dx / _lastStepDt));
              rv.vx = Math.max(-440, Math.min(440, rv.vx + rPlatVx * 0.55));
            }
            const rvWasRolling = rv.rolling > 0.04;
            rv.vy = ((needClimb || boosterAhead || vineAhead) ? -640 : (rvWasRolling ? -625 : -600)) * (rv.jumpMul || 1);
            if (rvWasRolling) {
              // v1.0.90: Preserve Roll-Jump momentum burst into the air with low-drag aero arc
              const rjDir = Math.sign(rv.vx) || dir || rv.facing || 1;
              rv.vx = rjDir * Math.max(Math.abs(rv.vx), 395 * (rv.speedMul || 1));
              rv.boostCd = Math.max(rv.boostCd || 0, 0.34);
              spawnBurst(toWX(rv.x), toWY(rv.y, activeLevel.height) + 0.14, 0x38bdf8, 5, 2.4, { additive: true, grav: 1.8, scale0: 0.58, scaleEnd: 0.04, life: 0.28 });
            }
            rv.grounded = false;
            rv.coyoteTimer = 0;
            rv.rolling = 0;
            rv.jumpCd = (boosterAhead || vineAhead) ? 0.44 : 0.38;
          } else if (rv.grounded && groundNear && groundFar && rv.rollCd <= 0 && rv.rolling <= 0 && Math.abs(dxGoal) > (finalSprint > 1 ? 110 : 150) && (pProg - rProg > -0.08)) {
            // Trigger authentic Roll-Dash speed burst on open straightaways!
            rv.rolling = 0.44;
            rv.rollCd = 3.1;
            rv.rollAngle = 0;
            spawnBurst(toWX(rv.x - dir * 14), toWY(rv.y, activeLevel.height) + 0.12, 0x38bdf8, 5, 2.0, { grav: 2.5, scale0: 0.55, scaleEnd: 0.05, life: 0.30 });
          }
        } else if (!rv.grounded && wallAhead && rv.wallKickCd <= 0 && rv.vy > -120) {
          // Authentic Rival Wall-Kick on vertical shafts & tall cliffs
          rv.vy = -575;
          rv.vx = -dir * 285;
          rv.facing = -dir;
          rv.wallKickCd = 0.36;
          spawnBurst(toWX(rv.x + dir * 16), toWY(rv.y - 22, activeLevel.height), 0xffffff, 5, 2.1, { grav: 3.5, scale0: 0.48, scaleEnd: 0.05, life: 0.28 });
        }
      }

      const prevRX = rv.x;
      const prevRY = rv.y;
      rv.x = Math.max(24, Math.min(activeLevel.width - 24, rv.x + rv.vx * dt));
      // Solid X-axis wall push-out + v1.0.98 Rival Toe-Clip Ledge Mantle
      for (let pi = 0; pi < cachedPlatforms.length; pi++) {
        const p = cachedPlatforms[pi];
        if (p.collapsed || p.solid === false) continue;
        if (rv.y - 8 > p.y && rv.y - 42 < p.y + p.h) {
          const hitL = rv.x + 15 > p.x && prevRX + 15 <= p.x + 8;
          const hitR = rv.x - 15 < p.x + p.w && prevRX - 15 >= p.x + p.w - 8;
          if (hitL || hitR) {
            const rvMantleTol = 18;
            if (!rv.grounded && rv.vy >= -90 && rv.vy <= 260 && rv.y <= p.y + rvMantleTol) {
              let rvMantleClear = true;
              for (let mi = 0; mi < cachedPlatforms.length; mi++) {
                const mp = cachedPlatforms[mi];
                if (mp === p || mp.collapsed) continue;
                if (rv.x + 15 > mp.x && rv.x - 15 < mp.x + mp.w && p.y > mp.y + 4 && p.y - 44 < mp.y + mp.h - 4) {
                  rvMantleClear = false;
                  break;
                }
              }
              if (rvMantleClear) {
                rv.y = p.y;
                rv.vy = Math.min(rv.vy, -60);
                continue;
              }
            }
            if (hitL) {
              rv.x = p.x - 15;
              rv.vx = Math.min(0, rv.vx);
            } else {
              rv.x = p.x + p.w + 15;
              rv.vx = Math.max(0, rv.vx);
            }
          }
        }
      }
      rv.y += rv.vy * dt;
      rv.grounded = false;
      rv.ridingPlat = null;
      let bestFloor = null;
      for (let pi = 0; pi < cachedPlatforms.length; pi++) {
        const p = cachedPlatforms[pi];
        if (p.collapsed || p.solid === false) continue;
        if (rv.x + 15 > p.x && rv.x - 15 < p.x + p.w) {
          const prevPlatY = p.y - (p.dy || 0);
          if (rv.vy >= 0 && prevRY <= prevPlatY + 18 && rv.y >= p.y - 0.5) {
            if (!bestFloor || p.y < bestFloor.y) bestFloor = p;
          } else if (rv.vy < 0 && !p.crumble && p.h >= 18) {
            // v1.0.78: Solid ceiling headroom collision so rival never phases upward through overhangs
            const prevPlatBot = prevPlatY + p.h;
            const curPlatBot = p.y + p.h;
            if (prevRY - 44 >= prevPlatBot - 10 && rv.y - 44 < curPlatBot) {
              // v1.0.98: Rival upward ceiling corner-nudge (12px) around overhang lips
              const rvLeftOv = (rv.x + 15) - p.x;
              const rvRightOv = (p.x + p.w) - (rv.x - 15);
              const rvCornerSnap = 12;
              let rvNudgeX = null;
              if (rvLeftOv > 0 && rvLeftOv <= rvCornerSnap && rv.vx <= 60) {
                rvNudgeX = Math.max(24, p.x - 16);
              } else if (rvRightOv > 0 && rvRightOv <= rvCornerSnap && rv.vx >= -60) {
                rvNudgeX = Math.min(activeLevel.width - 24, p.x + p.w + 16);
              }
              let rvNudgeClear = rvNudgeX !== null;
              if (rvNudgeClear) {
                for (let ni = 0; ni < cachedPlatforms.length; ni++) {
                  const np = cachedPlatforms[ni];
                  if (np === p || np.collapsed) continue;
                  if (rvNudgeX + 15 > np.x && rvNudgeX - 15 < np.x + np.w && rv.y > np.y + 4 && rv.y - 44 < np.y + np.h - 4) {
                    rvNudgeClear = false;
                    break;
                  }
                }
              }
              if (rvNudgeClear) {
                rv.x = rvNudgeX;
              } else {
                rv.y = curPlatBot + 44;
                rv.vy = 0;
              }
            }
          }
        }
      }
      if (bestFloor) {
        rv.y = bestFloor.y;
        if (bestFloor.kind === 'spring' && Math.abs(rv.x - (bestFloor.x + bestFloor.w * 0.5)) <= 26) {
          rv.vy = -760;
          // v1.0.94: Full roll-dash refresh & goal-directed horizontal vault kick on trampoline pads
          if (dir !== 0) rv.vx = dir * Math.max(Math.abs(rv.vx), 275 * (rv.speedMul || 1));
          rv.grounded = false;
          rv.rollCd = 0;
          for (let ti = 0; ti < dynamicObjects.trampolines.length; ti++) {
            const tr = dynamicObjects.trampolines[ti];
            if (tr.platform === bestFloor) { tr.comp = 0.36; tr.vel = -2.0; break; }
          }
          spawnBurst(toWX(rv.x), toWY(rv.y, activeLevel.height) + 0.12, 0xc084fc, 5, 2.4, { additive: true, grav: 3.5, scale0: 0.65, scaleEnd: 0.05, life: 0.32 });
        } else {
          rv.vy = 0;
          rv.grounded = true;
          rv.ridingPlat = bestFloor;
          if (bestFloor.crumble && bestFloor.crumbleState === 'solid') {
            bestFloor.crumbleState = 'shaking';
            bestFloor.crumbleTimer = 0.65;
            spawnBurst(toWX(rv.x), toWY(bestFloor.y, activeLevel.height) + 0.08, 0xd6b083, 4, 1.5, { grav: 4.5, scale0: 0.45, scaleEnd: 0.05, life: 0.28 });
          }
          if (!bestFloor.crumble && !bestFloor.collapsed && bestFloor.solid !== false && bestFloor.w >= 40) {
            rv.lastSafeX = Math.max(bestFloor.x + 18, Math.min(bestFloor.x + bestFloor.w - 18, rv.x));
            rv.lastSafeY = bestFloor.y;
          }
        }
      }

      // Stuck-recovery vaulting with bestY tracking so vertical shaft hops cannot deadlock
      if (typeof rv.bestY !== 'number') rv.bestY = rv.y;
      const madeHorizProg = Math.abs(rv.x - rv.lastX) >= 16;
      const madeClimbProg = goalTarget.y < rv.y - 60 && rv.y < rv.bestY - 28;
      if (!madeHorizProg && !madeClimbProg) {
        rv.stuckTimer += dt;
        if (rv.stuckTimer > 0.85 && rv.jumpCd <= 0) {
          rv.vy = -660;
          rv.vx = (dir || rv.facing || 1) * 260;
          rv.grounded = false;
          rv.jumpCd = 0.55;
        }
        if (rv.stuckTimer > 2.4) {
          const climbBoost = goalTarget.y < rv.y - 60 ? 128 : 96;
          rv.x = Math.max(40, Math.min(activeLevel.width - 40, rv.x + (dir || 1) * 84));
          rv.y = Math.max(60, rv.y - climbBoost);
          // v1.2.0: Ensure stuck-recovery vault clears any solid overhang instead of embedding inside it
          for (let pi = 0; pi < cachedPlatforms.length; pi++) {
            const p = cachedPlatforms[pi];
            if (p.collapsed || p.solid === false) continue;
            if (rv.x + 15 > p.x && rv.x - 15 < p.x + p.w && rv.y > p.y && rv.y - 44 < p.y + p.h) {
              rv.y = Math.max(60, p.y - 2);
            }
          }
          rv.vy = -290;
          rv.rolling = 0;
          rv.coyoteTimer = 0;
          rv.stuckTimer = 0;
          rv.lastX = rv.x;
          rv.lastY = rv.y;
          rv.bestY = rv.y;
        }
      } else {
        rv.stuckTimer = 0;
        rv.lastX = rv.x;
        rv.lastY = rv.y;
        if (rv.y < rv.bestY || goalTarget.y >= rv.y - 40) rv.bestY = rv.y;
      }

      // Subtle running dust puffs behind rival
      if (rv.grounded && Math.abs(rv.vx) > 95) {
        rv.dustTimer += dt;
        if (rv.dustTimer >= 0.24) {
          rv.dustTimer = 0;
          spawnBurst(toWX(rv.x - rv.facing * 12), toWY(rv.y, activeLevel.height) + 0.05, 0xfef3c7, 2, 0.9, { grav: 2.2, scale0: 0.45, scaleEnd: 0.04, life: 0.26 });
        }
      }

      if (rv.y > activeLevel.height + 120) {
        // v70: Respawn rival on its own last verified solid ledge instead of teleporting near player
        const rSafe = (typeof rv.lastSafeX === 'number' && typeof rv.lastSafeY === 'number')
          ? { x: rv.lastSafeX, y: rv.lastSafeY }
          : findSafeRespawnPoint(Math.max(60, rv.x), rv.y);
        rv.x = rSafe.x;
        rv.y = rSafe.y - 2;
        rv.vx = 0; rv.vy = 0;
        rv.rolling = 0;
        rv.stuckTimer = 0;
        rv.lastX = rv.x;
        rv.lastY = rv.y;
        rv.bestY = rv.y;
      }
      // v1.1.2 + v1.1.6: Zero-alloc swept segment-to-point Acorn & Burrow proximity
      const rvMoveDx = rv.x - prevRX;
      const rvMoveDy = rv.y - prevRY;
      const rvMoveLen2 = rvMoveDx * rvMoveDx + rvMoveDy * rvMoveDy;
      if (!rv.hasAcorn && acornPt && sweptPointDist(prevRX, prevRY - 24, rvMoveDx, rvMoveDy, rvMoveLen2, acornPt.x, acornPt.y) < 58) {
        rv.hasAcorn = true;
        rv.acornTime = levelTime;
        rv.bestY = rv.y;
        rv.stuckTimer = 0;
        rv.lastX = rv.x;
        rv.lastY = rv.y;
        // v1.0.86: Crisp Acorn Turnaround Counter-Dash onto Leg 2 instead of coasting past the acorn
        const turnDir = (holePt && Math.abs(holePt.x - rv.x) > 8) ? Math.sign(holePt.x - rv.x) : -(rv.facing || 1);
        rv.facing = turnDir;
        rv.vx = turnDir * 285 * (rv.speedMul || 1);
        if (rv.grounded) rv.vy = Math.min(rv.vy, -220);
        rv.rollCd = Math.min(rv.rollCd || 0, 0.55);
        if (rv.acornMesh) rv.acornMesh.visible = true;
        spawnBurst(toWX(rv.x), toWY(rv.y - 20, activeLevel.height), 0xfbbf24, 8, 2.6, { additive: true, grav: 1.6, scale0: 0.72, scaleEnd: 0.05, life: 0.42 });
        const leadSec = (player.hasAcorn && typeof player.acornTime === 'number')
          ? Math.max(0.1, levelTime - player.acornTime).toFixed(1)
          : null;
        spawnPopup(
          toWX(rv.x),
          toWY(rv.y, activeLevel.height) + 1.2,
          leadSec ? `${rv.label || 'RIVAL'} ACORN (+${leadSec}s LEAD!)` : `${rv.label || 'RIVAL'} GOT ACORN!`,
          'combo'
        );
      } else if (rv.hasAcorn && holePt && sweptPointDist(prevRX, prevRY, rvMoveDx, rvMoveDy, rvMoveLen2, holePt.x, holePt.y) < 64) {
        rv.finished = true;
        rv.finishTime = levelTime;
        rv.vx = 0;
        spawnPopup(toWX(rv.x), toWY(rv.y, activeLevel.height) + 1.2, `${rv.label || 'RIVAL'} FINISHED!`, 'spring');
      }
    }

    // Update 1st/2nd rank pill, overtake popups & live race mini-track bar (v1.1.6: 0.012 neck-and-neck hysteresis)
    const leadMargin = pProg - rProg;
    const isFirst = rv.finished
      ? false
      : ((!!player.hasAcorn !== !!rv.hasAcorn)
        ? (leadMargin >= 0)
        : (rv.wasFirst ? leadMargin >= -0.012 : leadMargin >= 0.012));
    if (isFirst !== rv.wasFirst) {
      rv.wasFirst = isFirst;
      if (rv.leadCd <= 0) {
        rv.leadCd = 2.4;
        spawnPopup(
          toWX(player.x),
          toWY(player.y, activeLevel.height) + 1.45,
          isFirst ? `PASSED ${rv.label || 'RIVAL'}! 1ST!` : `${rv.label || 'RIVAL'} IN 1ST!`,
          isFirst ? 'combo' : 'spring'
        );
      }
    }
    const hs = HUD_DOM._state;
    if (hs.rankFirst !== isFirst) {
      hs.rankFirst = isFirst;
      const rankPill = HUD_DOM.get('race-rank-pill');
      const rankNum = HUD_DOM.get('race-rank-num');
      if (rankPill && rankNum) {
        rankNum.textContent = isFirst ? '1st' : '2nd';
        rankPill.classList.toggle('rank-1st', isFirst);
        rankPill.classList.toggle('rank-2nd', !isFirst);
      }
    }
    const pDot = HUD_DOM.get('race-dot-player');
    const rDot = HUD_DOM.get('race-dot-rival');
    if (pDot && rDot) {
      const pStr = Math.max(0, Math.min(100, (pProg <= 1 ? pProg : 2.0 - pProg) * 100)).toFixed(1) + '%';
      const rStr = Math.max(0, Math.min(100, (rProg <= 1 ? rProg : 2.0 - rProg) * 100)).toFixed(1) + '%';
      const fStr = Math.max(0, Math.min(100, (pProg * 0.5) * 100)).toFixed(1) + '%';
      const gapM = Math.round(((pProg - rProg) * (leg1Dist + leg2Dist) * 0.5) * SCALE);
      const gapTag = rv.finished ? ' · 2ND' : (gapM > 0 ? ` · +${gapM}m` : (gapM < 0 ? ` · ${gapM}m` : ' · EVEN'));
      const legTxt = (player.hasAcorn ? 'Return!' : 'To Acorn') + gapTag;
      if (hs.pPct !== pStr) { hs.pPct = pStr; pDot.style.left = pStr; }
      if (hs.rPct !== rStr) { hs.rPct = rStr; rDot.style.left = rStr; }
      if (hs.pAcorn !== !!player.hasAcorn) { hs.pAcorn = !!player.hasAcorn; pDot.classList.toggle('has-acorn', hs.pAcorn); }
      if (hs.rAcorn !== rv.hasAcorn) { hs.rAcorn = rv.hasAcorn; rDot.classList.toggle('has-acorn', rv.hasAcorn); }
      if (hs.fPct !== fStr) {
        hs.fPct = fStr;
        const tFill = HUD_DOM.get('race-track-fill');
        if (tFill) tFill.style.width = fStr;
      }
      if (hs.legTxt !== legTxt) {
        hs.legTxt = legTxt;
        const legLbl = HUD_DOM.get('race-leg-lbl');
        if (legLbl) legLbl.textContent = legTxt;
      }
    }
  }

  if (deliveryHole && player.hasAcorn && !player.levelComplete) {
    if (sweptPointDist(pPrevX, pPrevY, pMoveDx, pMoveDy, pMoveLen2, deliveryHole.x, deliveryHole.y) < 64) {
      triggerVictory();
    }
  }
}

function executeJumpImpulse() {
  const heroSpec = getActiveHeroSpec();
  const jumpMul = (heroSpec.jumpMul || 1) * (getShopPerks().jumpMul || 1);
  let wasRollJump = false;
  if (player.rolling > 0) {
    wasRollJump = true;
    player.vx = Math.sign(player.vx || player.facing) * Math.min(420, Math.abs(player.vx) * PHYS.rollJumpCarry);
    player.rolling = 0;
    player.rollAngle = 0;
    player.prevRollAngle = 0;
  }
  // v67: Inherit 55% of horizontal moving-platform velocity for natural ferry leaps
  if (player.onPlatform && player.onPlatform.dx) {
    const platVx = Math.max(-240, Math.min(240, player.onPlatform.dx / _lastStepDt));
    player.vx = Math.max(-440, Math.min(440, player.vx + platVx * 0.55));
  }
  player.vy = PHYS.jumpVel * 0.84 * jumpMul;
  player.grounded = false;
  player.coyoteTimer = 0;
  player.jumpCutAllowed = true;
  player.jumpHoldTime = 0;
  player.jumpMeterVal = 0.14;
  triggerSquash(1.24, 1.8);
  player.earLagVel += 3.2;
  SFX.jump();
  triggerHaptic(wasRollJump ? 16 : 12);
  if (wasRollJump) {
    player.exciteTimer = Math.max(player.exciteTimer || 0, 0.45);
    spawnBurst(toWX(player.x), toWY(player.y, activeLevel.height) + 0.08, 0x38bdf8, 8, 2.8, { additive: true, grav: 2.2, scale0: 0.85, scaleEnd: 0.05, life: 0.38 });
  }
  spawnBurst(toWX(player.x), toWY(player.y, activeLevel.height), 0xfef3c7, 6, 2.2, { grav: 4.5, scale0: 0.78, scaleEnd: 0.06, life: 0.36 });
}

function performJump() {
  ensureAudio();
  if (raceCountdown.active) { tryRocketStartBoost(); return; }
  tryRocketStartBoost();
  const heroSpec = getActiveHeroSpec();
  const jumpMul = (heroSpec.jumpMul || 1) * (getShopPerks().jumpMul || 1);
  if (player.grounded || player.coyoteTimer > 0) {
    executeJumpImpulse();
  } else if (player.wallDir !== 0 || player.wallCoyoteTimer > 0) {
    const wDir = player.wallDir !== 0 ? player.wallDir : player.wallCoyoteDir;
    player.vy = -565 * jumpMul;
    player.vx = -wDir * 365;
    player.facing = -wDir;
    player.coyoteTimer = 0;
    player.wallCoyoteTimer = 0;
    player.wallCoyoteDir = 0;
    player.jumpCutAllowed = true;
    player.jumpHoldTime = 0;
    player.jumpMeterVal = 0.14;
    player.wallJumped = true;
    player.earLagVel += 3.0;
    triggerSquash(1.22, 1.5);
    triggerHaptic(14);
    SFX.jump();
    spawnBurst(toWX(player.x + wDir * (player.w * 0.45)), toWY(player.y - 24, activeLevel.height), 0xffffff, 7, 2.4);
    questDirty = true;
    updateQuestUI();
  } else {
    player.jumpBufferTimer = PHYS.jumpBufferTime;
  }
}

function releaseJump() {
  if (player.jumpCutAllowed && player.vy < PHYS.jumpCutMinVy) {
    player.vy *= PHYS.jumpCutMul;
    player.jumpCutAllowed = false;
  }
}

function performRoll() {
  ensureAudio();
  if (raceCountdown.active) { tryRocketStartBoost(); return; }
  tryRocketStartBoost();
  if (player.onVine) {
    // v1.1.3: Buffer Roll-Dash tapped right before vine release for instant mid-air follow-through
    player.rollBufferTimer = 0.14;
    return;
  }
  if (player.rollCooldown > 0 || player.rolling > 0) {
    player.rollBufferTimer = 0.14;
    return;
  }
  // v67: Honor held Left/Right thumb direction immediately & scale initial roll impulse with hero + shop speedMul
  const rollInputDir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  if (rollInputDir !== 0) player.facing = rollInputDir;
  else if (!player.grounded && player.wallDir !== 0) player.facing = -player.wallDir; // v1.0.99: Wall-pushback air-roll
  const heroSpec = getActiveHeroSpec();
  const rSpeedMul = (heroSpec.speedMul || 1) * (getShopPerks().speedMul || 1);
  player.rollBufferTimer = 0;
  player.rollDuration = 0.48;
  player.rolling = player.rollDuration;
  player.rollCooldown = 0.60;
  player.rollDir = player.facing;
  player.rollAngle = 0;
  player.prevRollAngle = 0;
  player.rollDustTimer = 0.02;
  player.vx = player.facing * 460 * rSpeedMul;
  player.squashY = 0.82;
  player.squashXZ = 1.14;
  triggerHaptic(14);
  SFX.shaman();
  spawnBurst(toWX(player.x - player.facing * 10), toWY(player.y, activeLevel.height) + 0.08, getEquippedTrailColor(), 8, 2.3);
}

// =========================================================================
// 8. SHAMAN CLICK-TO-SPAWN IN 3D MEADOW
// =========================================================================
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const zPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const _shamanHitVec = new THREE.Vector3();

canvas.addEventListener('pointerdown', (e) => {
  ensureAudio();
  if (appMode !== 'play' || !shamanMode) return;
  const rect = canvas.getBoundingClientRect();
  pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, gameCamera);
  const hit = _shamanHitVec;
  if (raycaster.ray.intersectPlane(zPlane, hit)) {
    const px = hit.x / SCALE;
    const py = activeLevel.height - hit.y / SCALE;
    if (selectedSpell === 'delete') {
      let bestIdx = -1;
      let bestDist = 99999;
      for (let si = shamanPlatforms.length - 1; si >= 0; si--) {
        const sp = shamanPlatforms[si];
        const pad = 38;
        if (px >= sp.x - pad && px <= sp.x + sp.w + pad && py >= sp.y - pad && py <= sp.y + sp.h + pad) {
          const cx = sp.x + sp.w * 0.5, cy = sp.y + sp.h * 0.5;
          const d = Math.hypot(px - cx, py - cy);
          if (d < bestDist) { bestDist = d; bestIdx = si; }
        }
      }
      if (bestIdx >= 0) {
        const removed = shamanPlatforms.splice(bestIdx, 1)[0];
        const remMesh = dynamicObjects.shamanMeshes.splice(bestIdx, 1)[0];
        if (remMesh) {
          worldGroup.remove(remMesh);
          disposeObjectTree(remMesh);
        }
        rebuildPlatformCache();
        spawnBurst(toWX(removed.x + removed.w * 0.5), toWY(removed.y + removed.h * 0.5, activeLevel.height), 0xf87171, 12, 3.0, { additive: true, grav: 2.0, scale0: 0.95, scaleEnd: 0.05, life: 0.45 });
        playTone(320, 0.14, 'triangle', 160, 0.14);
        showToast('Platform deleted!');
        updateQuestUI();
      } else {
        showToast('Tap a Shaman-placed platform to delete it');
      }
      return;
    }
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
    spawnBurst(hit.x, hit.y, 0x86efac, 8, 2.4, { additive: true, grav: 1.5, scale0: 0.85, scaleEnd: 0.05, life: 0.38 });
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

// v33: Synchronize mountain ridges, clouds, valley mist, birds & foreground reeds to active Sky Mood
function syncBackdropMood() {
  const mood = (typeof shaderState !== 'undefined' && shaderState.skyMood)
    ? shaderState.skyMood
    : ((typeof shaderState !== 'undefined' && shaderState.sunset) ? 'sunset' : 'day');
  const isSunset = mood === 'sunset';
  const isTwilight = mood === 'twilight';

  const ridgeTint = isTwilight ? '#46588a' : (isSunset ? '#eab094' : '#ffffff');
  for (let i = 0; i < dynamicObjects.ridgeMeshes.length; i++) {
    const rm = dynamicObjects.ridgeMeshes[i];
    if (rm && rm.material && rm.material.color) rm.material.color.set(ridgeTint);
  }
  if (dynamicObjects.cloudsIM && dynamicObjects.cloudsIM.material) {
    dynamicObjects.cloudsIM.material.color.set(isTwilight ? '#5c71a8' : (isSunset ? '#ffd1a9' : '#ffffff'));
    dynamicObjects.cloudsIM.material.opacity = isTwilight ? 0.42 : (isSunset ? 0.74 : 0.68);
  }
  if (dynamicObjects.mistRibbonsIM && dynamicObjects.mistRibbonsIM.material) {
    dynamicObjects.mistRibbonsIM.material.color.set(isTwilight ? '#6b84c2' : (isSunset ? '#ffd5ad' : '#eef6fc'));
    dynamicObjects.mistRibbonsIM.material.opacity = isTwilight ? 0.15 : (isSunset ? 0.22 : 0.18);
  }
  if (dynamicObjects.birdsIM && dynamicObjects.birdsIM.material) {
    dynamicObjects.birdsIM.material.color.set(isTwilight ? '#1f2b4a' : (isSunset ? '#4d2c3e' : '#3b5870'));
    dynamicObjects.birdsIM.material.opacity = isTwilight ? 0.45 : (isSunset ? 0.68 : 0.62);
  }
  if (dynamicObjects.fgReedsIM && dynamicObjects.fgReedsIM.material) {
    dynamicObjects.fgReedsIM.material.color.set(isTwilight ? '#5a6fa3' : (isSunset ? '#c99c7a' : '#ffffff'));
    dynamicObjects.fgReedsIM.material.opacity = isTwilight ? 0.92 : (isSunset ? 0.90 : 0.88);
  }
  const isSkyward = (typeof currentLevelId !== 'undefined' && currentLevelId === 'stage-08');
  const isStarlight = (typeof currentLevelId !== 'undefined' && currentLevelId === 'stage-09');
  if (!isTwilight && !isSunset) {
    skyUniforms.uTopColor.value.set(isStarlight ? '#172554' : (isSkyward ? '#1d5fa7' : '#2463a8'));
    skyUniforms.uMidColor.value.set(isStarlight ? '#4338ca' : (isSkyward ? '#6ec4ea' : '#7cb8e4'));
    skyUniforms.uBotColor.value.set(isStarlight ? '#c4b5fd' : (isSkyward ? '#e6f4fb' : '#dceaf5'));
    skyUniforms.uSunColor.value.set(isStarlight ? '#fef08a' : (isSkyward ? '#fff8e1' : '#fff5dc'));
    if (gameScene.fog) gameScene.fog.color.set(isStarlight ? '#7077b5' : (isSkyward ? '#d4ebf7' : '#c6dceb'));
  }
  if (dynamicObjects.starfieldIM) {
    dynamicObjects.starfieldIM.visible = isTwilight || isStarlight;
  }
  if (dynamicObjects.firefliesIM && isStarlight) {
    const pOn = localStorage.getItem('animalia_particles') !== '0';
    dynamicObjects.firefliesIM.visible = pOn;
  }
  sharedMushroomCapMat.emissive.set((isTwilight || isStarlight) ? '#818cf8' : (isSunset ? '#fb923c' : '#fef08a'));
  sharedMushroomCapMat.emissiveIntensity = isTwilight ? 0.42 : (isStarlight ? 0.36 : (isSunset ? 0.14 : 0.04));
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

  const mood = shaderState.skyMood || (shaderState.sunset ? 'sunset' : 'day');
  const isSunset = mood === 'sunset';
  const isTwilight = mood === 'twilight';
  shaderState.skyMood = mood;
  shaderState.sunset = isSunset;

  for (const l of [gameLights, studioLights]) {
    l.sun.position.set(sx, sy, 14);
    l.sun.color.set(isTwilight ? '#93c5fd' : (isSunset ? '#fdba74' : '#fff5db'));
    l.rim.intensity = (isTwilight ? 0.48 : 0.28) + shaderState.rim * 1.45;
    l.rim.color.set(isTwilight ? '#a78bfa' : (isSunset ? '#f472b6' : '#7dd3fc'));
  }

  if (isTwilight) {
    skyUniforms.uTopColor.value.set('#090f24');
    skyUniforms.uMidColor.value.set('#1f2a5c');
    skyUniforms.uBotColor.value.set('#48457a');
    skyUniforms.uSunColor.value.set('#dbeafe');
    for (const sm of skyDomeMaterials) sm.map = SKY_TEX_TWILIGHT;
    gameScene.fog.color.set('#1e294a');
    studioScene.fog.color.set('#273256');
    charShaderUniforms.uSkyColor.value.set('#6378b5');
    charShaderUniforms.uGroundColor.value.set('#283447');
  } else if (isSunset) {
    skyUniforms.uTopColor.value.set('#1e2248');
    skyUniforms.uMidColor.value.set('#d97736');
    skyUniforms.uBotColor.value.set('#f6cba0');
    skyUniforms.uSunColor.value.set('#ffedd5');
    for (const sm of skyDomeMaterials) sm.map = SKY_TEX_SUNSET;
    gameScene.fog.color.set('#e6b898');
    studioScene.fog.color.set('#edd0ba');
  } else {
    const isSkyward = (typeof currentLevelId !== 'undefined' && currentLevelId === 'stage-08');
    skyUniforms.uTopColor.value.set(isSkyward ? '#1d5fa7' : '#2463a8');
    skyUniforms.uMidColor.value.set(isSkyward ? '#6ec4ea' : '#7cb8e4');
    skyUniforms.uBotColor.value.set(isSkyward ? '#e6f4fb' : '#dceaf5');
    skyUniforms.uSunColor.value.set(isSkyward ? '#fff8e1' : '#fff5dc');
    for (const sm of skyDomeMaterials) sm.map = SKY_TEX_DAY;
    gameScene.fog.color.set(isSkyward ? '#d4ebf7' : '#c6dceb');
    studioScene.fog.color.set('#d6e5f0');
  }
  gameScene.fog.density = 0.002 + shaderState.fog * 0.022;
  studioScene.fog.density = 0.002 + shaderState.fog * 0.024;

  for (let i = 0; i < dynamicObjects.godRays.length; i++) {
    const ray = dynamicObjects.godRays[i];
    if (ray.material && ray.material.uniforms) {
      ray.material.uniforms.uColor.value.set(isTwilight ? '#93c5fd' : (isSunset ? '#fdba74' : '#fef08a'));
      ray.material.uniforms.uOpacity.value = (isTwilight ? 0.015 : 0.022) + shaderState.fog * 0.045;
    }
  }
  if (dynamicObjects.sunGlow && dynamicObjects.sunGlow.material) {
    const isSkyward = (typeof currentLevelId !== 'undefined' && currentLevelId === 'stage-08');
    dynamicObjects.sunGlow.material.color.set(isTwilight ? '#bfdbfe' : (isSunset ? '#ffb36b' : '#fff3c4'));
    dynamicObjects.sunGlow.material.opacity = isTwilight ? 0.20 : (isSunset ? 0.34 : (isSkyward ? 0.28 : 0.22));
  }
  sharedMushroomCapMat.emissive.set(isTwilight ? '#818cf8' : (isSunset ? '#fb923c' : '#fef08a'));
  sharedMushroomCapMat.emissiveIntensity = isTwilight ? 0.42 : (isSunset ? 0.14 : 0.04);
  if (dynamicObjects.pollenPoints && dynamicObjects.pollenPoints.material && dynamicObjects.pollenPoints.material.uniforms) {
    dynamicObjects.pollenPoints.material.uniforms.uColor.value.set(isTwilight ? '#bae6fd' : (isSunset ? '#ffd9a8' : '#fff4be'));
  }
  if (dynamicObjects.firefliesIM) {
    const pOn = localStorage.getItem('animalia_particles') !== '0';
    dynamicObjects.firefliesIM.visible = pOn && (isSunset || isTwilight);
  }
  syncBackdropMood();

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

// Touch / On-screen pad bindings (v21/v75 multi-touch pointer capture + activeIds reset safety)
const _holdBtnResetters = [];
function resetAllControls() {
  keys.left = false;
  keys.right = false;
  keys.up = false;
  keys.down = false;
  keys.shift = false;
  physicsAcc = 0;
  for (let i = 0; i < _holdBtnResetters.length; i++) _holdBtnResetters[i]();
  ['pad-left', 'pad-right', 'pad-jump', 'pad-roll'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.remove('pressed');
  });
}
window.addEventListener('blur', resetAllControls);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    resetAllControls();
    physicsAcc = 0;
    if (audioCtx && audioCtx.state === 'running') {
      audioCtx.suspend().catch(() => {});
    }
  } else {
    lastTime = performance.now();
    physicsAcc = 0;
    if (audioCtx && audioCtx.state === 'suspended' && !sfxMuted) {
      audioCtx.resume().catch(() => {});
    }
  }
});

function bindHoldBtn(id, onDown, onUp) {
  const el = document.getElementById(id);
  const activeIds = new Set();
  _holdBtnResetters.push(() => { activeIds.clear(); el.classList.remove('pressed'); });
  const start = (e) => {
    e.preventDefault();
    if (el.setPointerCapture) {
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
    }
    const wasEmpty = activeIds.size === 0;
    activeIds.add(e.pointerId);
    el.classList.add('pressed');
    if (wasEmpty) onDown();
  };
  const end = (e) => {
    e.preventDefault();
    if (!activeIds.delete(e.pointerId)) return;
    if (activeIds.size === 0) {
      el.classList.remove('pressed');
      if (onUp) onUp();
    }
  };
  el.addEventListener('pointerdown', start, { passive: false });
  el.addEventListener('pointerup', end, { passive: false });
  el.addEventListener('pointercancel', end, { passive: false });
  el.addEventListener('lostpointercapture', end, { passive: false });
}

bindHoldBtn('pad-left', () => { keys.left = true; keys.right = false; }, () => { keys.left = false; });
bindHoldBtn('pad-right', () => { keys.right = true; keys.left = false; }, () => { keys.right = false; });

// Allow smooth thumb sliding between Left and Right buttons without lifting!
(function initDpadSlide() {
  const cluster = document.getElementById('dpad-cluster');
  const btnL = document.getElementById('pad-left');
  const btnR = document.getElementById('pad-right');
  if (!cluster || !btnL || !btnR) return;
  let slideId = null;
  function clearSlideKeys() {
    slideId = null;
    keys.left = false; keys.right = false;
    btnL.classList.remove('pressed'); btnR.classList.remove('pressed');
  }
  _holdBtnResetters.push(clearSlideKeys);
  function updateDirFromX(clientX) {
    const rL = btnL.getBoundingClientRect();
    const rR = btnR.getBoundingClientRect();
    const mid = (rL.right + rR.left) * 0.5;
    const dead = 6;
    if (clientX <= mid - dead) {
      const switched = !keys.left;
      keys.left = true; keys.right = false;
      btnL.classList.add('pressed'); btnR.classList.remove('pressed');
      if (switched) triggerHaptic(8);
    } else if (clientX >= mid + dead && clientX <= rR.right + 18) {
      const switched = !keys.right;
      keys.right = true; keys.left = false;
      btnR.classList.add('pressed'); btnL.classList.remove('pressed');
      if (switched) triggerHaptic(8);
    }
  }
  cluster.addEventListener('pointerdown', (e) => {
    if (slideId === null) slideId = e.pointerId;
  }, { passive: true });
  cluster.addEventListener('pointermove', (e) => {
    if (e.buttons === 0 && e.pointerType === 'mouse') return;
    if (slideId !== null && e.pointerId !== slideId) return;
    const rR = btnR.getBoundingClientRect();
    if (e.clientX <= rR.right + 18) {
      if (slideId === null) slideId = e.pointerId;
      updateDirFromX(e.clientX);
    }
  }, { passive: true });
  const endSlide = (e) => {
    if (slideId !== null && e.pointerId === slideId) clearSlideKeys();
  };
  window.addEventListener('pointerup', endSlide);
  window.addEventListener('pointercancel', endSlide);
  window.addEventListener('blur', () => {
    clearSlideKeys();
    keys.up = false;
  });
})();

// Landscape Fullscreen button on portrait prompt
(function initLandscapeBtn() {
  const btn = document.getElementById('btn-rotate-fullscreen');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    try {
      if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape');
    } catch (_) {}
  });
})();
bindHoldBtn('pad-jump', () => { keys.up = true; performJump(); }, () => { keys.up = false; releaseJump(); });
bindHoldBtn('pad-roll', () => { performRoll(); }, null);

// Keyboard bindings
window.addEventListener('keydown', (e) => {
  if (appMode !== 'play' || gameScreen !== 'play') return;
  const k = e.key.toLowerCase();
  if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
  }
  if (k === 'a' || e.key === 'ArrowLeft') keys.left = true;
  if (k === 'd' || e.key === 'ArrowRight') keys.right = true;
  if (k === 'w' || e.key === ' ' || e.key === 'ArrowUp') {
    if (!keys.up) performJump();
    keys.up = true;
  }
  if (k === 's' || e.key === 'ArrowDown') keys.down = true;
  if (e.key === 'Shift' && !e.repeat) { performRoll(); }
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
  if (k === 'w' || e.key === ' ' || e.key === 'ArrowUp') { keys.up = false; releaseJump(); }
  if (k === 's' || e.key === 'ArrowDown') keys.down = false;
});

function handleResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w < 2 || h < 2) return; // v1.0.97: Guard transient 0x0 WebView resizes from NaN aspect
  const maxDpr = Math.min(window.devicePixelRatio || 1, isMobileViewport() ? 1.15 : 1.75);
  if (typeof _perf !== 'undefined' && _perf) {
    _perf.curDpr = Math.max(0.75, Math.min(_perf.curDpr || maxDpr, maxDpr));
    renderer.setPixelRatio(_perf.curDpr);
  }
  renderer.setSize(w, h, false);
  gameCamera.aspect = w / h;
  gameCamera.updateProjectionMatrix();
  studioCamera.aspect = w / h;
  studioCamera.updateProjectionMatrix();
}
window.addEventListener('resize', handleResize);
window.addEventListener('orientationchange', () => { setTimeout(handleResize, 120); });

// =========================================================================
// 11. MAIN ANIMATION LOOP
// =========================================================================
let lastTime = performance.now();
let uiSyncTimer = 0;
const FIXED_DT = 1 / 120;
let physicsAcc = 0;
let simTime = 0;

var _lastSunX = Infinity, _lastSunY = Infinity, _lastSunEl = -1;
var _perf = {
  emaMs: 16.6,
  sampleAcc: 0,
  curDpr: Math.min(window.devicePixelRatio || 1, isMobileViewport() ? 1.15 : 1.75)
};

function stepAdaptiveDpr(rawDtMs) {
  if (rawDtMs > 250) return; // Ignore tab-resume or OS pause spikes so DPR does not falsely dip
  _perf.emaMs = _perf.emaMs * 0.9 + Math.min(50, rawDtMs) * 0.1;
  _perf.sampleAcc += rawDtMs;
  if (_perf.sampleAcc < 1200) return;
  _perf.sampleAcc = 0;
  const maxDpr = Math.min(window.devicePixelRatio || 1, isMobileViewport() ? 1.15 : 1.75);
  let next = _perf.curDpr;
  if (_perf.emaMs > 23.5 && next > 0.75) next = Math.max(0.75, +(next - 0.15).toFixed(2));
  else if (_perf.emaMs < 15.0 && next < maxDpr) next = Math.min(maxDpr, +(next + 0.1).toFixed(2));
  if (next !== _perf.curDpr) {
    _perf.curDpr = next;
    renderer.setPixelRatio(next);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }
}

function animate(now) {
  requestAnimationFrame(animate);
  if (document.hidden || webglContextLost) {
    lastTime = now;
    physicsAcc = 0;
    return;
  }
  const rawDtMs = Math.max(0.1, now - lastTime);
  const dt = Math.min(0.05, rawDtMs / 1000);
  lastTime = now;
  stepAdaptiveDpr(rawDtMs);
  const t = now * 0.001;
  skyUniforms.uTime.value = t;

  if (appMode === 'play') {
    // Fixed-timestep 120Hz simulation (paused while on Loading or Main Menu screens)
    if (gameScreen === 'play') {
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
      if (physicsAcc > FIXED_DT * 6) physicsAcc = 0; // v1.0.97: Drop excess lag debt after slow frames
      if (steps === 6) physicsAcc = 0;
    } else {
      physicsAcc = 0;
    }
    const alpha = Math.max(0, Math.min(1, physicsAcc / FIXED_DT));
    const renderPxX = player.prevX + (player.x - player.prevX) * alpha;
    const renderPxY = player.prevY + (player.y - player.prevY) * alpha;
    const renderRollAngle = player.rolling > 0
      ? (player.prevRollAngle + (player.rollAngle - player.prevRollAngle) * alpha)
      : 0;
    const targetX = toWX(renderPxX);
    const targetY = toWY(renderPxY, activeLevel.height);

    // Dirty-gated directional sun shadow frustum (avoids redundant matrix updates when idle)
    if (gameLights && gameLights.sun) {
      if (Math.abs(targetX - _lastSunX) > 0.08 || Math.abs(targetY - _lastSunY) > 0.08 || shaderState.sunElev !== _lastSunEl) {
        _lastSunX = targetX; _lastSunY = targetY; _lastSunEl = shaderState.sunElev;
        const sunElRad = shaderState.sunElev * Math.PI / 180;
        const sx = Math.cos(sunElRad) * 18;
        const sy = Math.max(8, Math.sin(sunElRad) * 24);
        gameLights.sun.position.set(targetX + sx, targetY + sy, 14);
        gameLights.sun.target.position.set(targetX, targetY, 0);
        gameLights.sun.target.updateMatrixWorld();
      }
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

      // True ground-locked stride cadence + alternating footstep dust & SFX.step
      if (isMoving) {
        const prevSin = Math.sin(player.runPhase);
        const effectiveSpeed = Math.max(absVx, moveInput ? 150 : 0);
        player.runPhase = (player.runPhase + effectiveSpeed * dt * 0.064) % (Math.PI * 2);
        const curSin = Math.sin(player.runPhase);
        const crossedUp = prevSin < 0 && curSin >= 0;
        const crossedDown = prevSin > 0 && curSin <= 0;
        if (speedRatio > 0.32 && (crossedUp || crossedDown)) {
          const footSign = crossedUp ? 1 : -1;
          player.stepDustSign = footSign;
          const surfCol = player.onSurface === 'ice' ? 0xe0f2fe
            : (player.onSurface === 'chocolate' ? 0x7c4a2d
              : (player.onSurface === 'grass' ? 0xd9ead3
                : (player.onSurface === 'spring' ? 0xd8b4fe : 0xeadcc6)));
          spawnBurst(targetX + footSign * 0.14, targetY + 0.03, surfCol, 2, 0.95, { additive: player.onSurface === 'ice', grav: 4.5, scale0: 0.55, scaleEnd: 0.05, life: 0.32 });
          if (player.onSurface !== 'ice') SFX.step(footSign > 0 ? 1.0 : 0.92);
        }
      }
      if (isSkidding && Math.random() < Math.min(0.45, dt * 22)) {
        spawnBurst(targetX + player.facing * 0.25, targetY + 0.04, 0xf5ead8, 2, 1.25, { grav: 4.0, scale0: 0.72, scaleEnd: 0.06, life: 0.34 });
      }

      // v21 Volume-preserving underdamped squash & stretch spring + apex elongation
      const sqForce = (1.0 - player.squashY) * SQ.stiffness - player.squashYVel * SQ.damping;
      player.squashYVel += sqForce * dt;
      player.squashY = Math.max(SQ.minY, Math.min(SQ.maxY, player.squashY + player.squashYVel * dt));
      const apexStretch = (!player.grounded && Math.abs(player.vy) < PHYS.apexVyThreshold) ? 0.045 : 0;
      const effSquashY = player.squashY + apexStretch;
      player.squashXZ = 1 / Math.sqrt(Math.max(0.45, effSquashY));

      // Spring-damper secondary physics for ears (velocity + acceleration lag)
      const accelEarLag = Math.max(-0.28, Math.min(0.28, -player.accelX * 0.00018 * player.facing));
      const earTarget = isRolling
        ? -0.46
        : (!player.grounded
          ? Math.max(-0.38, Math.min(0.46, player.vy * 0.00062))
          : (isMoving ? -0.16 * speedRatio + Math.sin(player.runPhase * 2) * 0.085 + accelEarLag : Math.sin(t * 2.3) * 0.035));
      const earForce = (earTarget - player.earLag) * 74 - player.earLagVel * 10.2;
      player.earLagVel += earForce * dt;
      player.earLag += player.earLagVel * dt;

      // v30: Natural idle blink cycle + expressive reactive eye states (joy squint / bounce wide-eye)
      if (player.happyTimer > 0) player.happyTimer = Math.max(0, player.happyTimer - dt);
      if (player.exciteTimer > 0) player.exciteTimer = Math.max(0, player.exciteTimer - dt);
      player.blinkTimer -= dt;
      if (player.blinkTimer <= 0) {
        player.blinkDur = 0.125;
        player.blinkTimer = 2.5 + Math.random() * 2.6;
      }
      if (player.blinkDur > 0) player.blinkDur = Math.max(0, player.blinkDur - dt);
      let eyeOpenY = 1.0;
      if (player.blinkDur > 0) {
        eyeOpenY = 0.10;
      } else if (player.happyTimer > 0 || (player.emoteTimer > 0 && player.emoteType !== 'wow')) {
        eyeOpenY = 0.62;
      } else if (player.exciteTimer > 0 || (player.emoteTimer > 0 && player.emoteType === 'wow') || (!player.grounded && player.vy > 360)) {
        eyeOpenY = 1.16;
      }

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
        let targetRollZ = 0;
        if (player.onVine) {
          targetPitchX = Math.max(-0.24, Math.min(0.24, player.vineVel * 0.08));
          targetRollZ = player.vineAngle * 0.82;
        } else if (player.wallDir !== 0 && !player.grounded) {
          targetPitchX = -0.15;
        } else if (!player.grounded) {
          targetPitchX = Math.max(-0.18, Math.min(0.20, -player.vy * 0.00028));
        }

        player.bodyPitch += (targetPitchX - player.bodyPitch) * (1 - Math.exp(-12 * dt));
        player.bodyRoll += (targetRollZ - player.bodyRoll) * (1 - Math.exp(-14 * dt));
        rp.rotation.x = player.bodyPitch;
        rp.rotation.z = player.bodyRoll;

        let sY = player.squashY * (1 + (!isMoving && player.grounded ? breathe * 0.55 : 0));
        let sXZ = player.squashXZ * (1 - (!isMoving && player.grounded ? breathe * 0.28 : 0));
        if (player.emoteTimer > 0) {
          player.emoteTimer = Math.max(0, player.emoteTimer - dt);
          const eProg = Math.max(0, Math.min(1, 1 - (player.emoteTimer / 1.60)));
          const env = Math.sin(eProg * Math.PI);
          const smoothEnv = env * env * (3 - 2 * env);
          if (player.emoteType === 'wow') {
            const easeSpin = eProg < 0.5 ? 2 * eProg * eProg : 1 - Math.pow(-2 * eProg + 2, 2) / 2;
            rp.rotation.y = easeSpin * Math.PI * 2;
            rp.position.y += Math.sin(eProg * Math.PI) * 0.16;
            const eb = 1 + Math.sin(eProg * Math.PI * 2) * 0.08 * smoothEnv;
            sY *= eb; sXZ /= Math.sqrt(eb);
          } else if (player.emoteType === 'cheer') {
            const hop = Math.abs(Math.sin(eProg * Math.PI * 2)) * smoothEnv;
            rp.position.y += hop * 0.18;
            const eb = 1 + (hop - 0.35) * 0.11 * smoothEnv;
            sY *= eb; sXZ /= Math.sqrt(eb);
          } else if (player.emoteType === 'love') {
            rp.rotation.z += Math.sin(eProg * Math.PI * 2) * 0.14 * smoothEnv;
            const eb = 1 + Math.sin(eProg * Math.PI * 2) * 0.06 * smoothEnv;
            sY *= eb; sXZ /= Math.sqrt(eb);
          } else if (player.emoteType === 'sleep') {
            rp.position.y -= 0.07 * smoothEnv;
            rp.rotation.x += 0.20 * smoothEnv;
            const breath = Math.sin(eProg * Math.PI * 3) * 0.03 * smoothEnv;
            sY *= (1 - 0.07 * smoothEnv + breath);
            sXZ *= (1 + 0.05 * smoothEnv - breath * 0.5);
          } else {
            const hop = Math.abs(Math.sin(eProg * Math.PI * 2)) * smoothEnv;
            rp.position.y += hop * 0.12;
            const eb = 1 + Math.sin(eProg * Math.PI * 4) * 0.07 * smoothEnv;
            sY *= eb; sXZ /= Math.sqrt(eb);
          }
        } else {
          rp.rotation.y *= Math.exp(-16 * dt);
        }
        if (player.plantTimer > 0) {
          const pWave = Math.sin((1 - player.plantTimer / 0.65) * Math.PI);
          rp.position.y -= pWave * 0.12;
          rp.rotation.x += pWave * 0.44;
        }
        rp.scale.set(sXZ, sY, sXZ);
      }

      // Smooth 15-Joint Critically-Damped Spring Animation (Pelvis, Chest, Neck, Head, Ears, Shoulders, Elbows, Hips, Knees, Tail)
      const parts = player.parts;
      const J = player.joints || {};
      const A = player.anim || (player.anim = { runW: 0, airW: 0, rollW: 0, skidW: 0, landCushion: 0, s: {}, v: {} });
      if (!A.s) { A.s = {}; A.v = {}; }

      const _jCdt = Math.min(dt, 0.05);

      const runTarget = isMoving ? Math.min(1.08, Math.max(moveInput ? 0.55 : 0, speedRatio * 1.05)) : 0;
      const runRate = runTarget > A.runW ? 34 : 20;
      A.runW += (runTarget - A.runW) * (1 - Math.exp(-runRate * dt));
      A.airW += ((!player.grounded && !isRolling ? 1 : 0) - A.airW) * (1 - Math.exp(-36 * dt));
      A.rollW += ((isRolling ? 1 : 0) - A.rollW) * (1 - Math.exp(-28 * dt));
      A.skidW += ((isSkidding ? 1 : 0) - A.skidW) * (1 - Math.exp(-24 * dt));
      const isWallBrace = !player.grounded && !isRolling && player.wallDir !== 0 && player.vy > 36;
      A.wallW = (A.wallW || 0) + ((isWallBrace ? 1 : 0) - (A.wallW || 0)) * (1 - Math.exp(-26 * dt));
      const isVineHang = Boolean(player.onVine);
      A.vineW = (A.vineW || 0) + ((isVineHang ? 1 : 0) - (A.vineW || 0)) * (1 - Math.exp(-24 * dt));
      const isUpdraftSoar = Boolean(player.inUpdraft && !player.grounded && !isRolling && !player.onVine);
      A.updraftW = (A.updraftW || 0) + ((isUpdraftSoar ? 1 : 0) - (A.updraftW || 0)) * (1 - Math.exp(-18 * dt));
      const isBoostDash = Boolean((player.boostTrailTimer || 0) > 0 && !player.grounded && !isRolling && !player.onVine);
      A.boostW = (A.boostW || 0) + ((isBoostDash ? 1 : 0) - (A.boostW || 0)) * (1 - Math.exp(-22 * dt));
      // Soft knee/pelvis landing absorption driven by squash compression
      const squashCompression = Math.max(0, 1 - player.squashY);
      A.landCushion += (Math.min(1, squashCompression * 3.8) - A.landCushion) * (1 - Math.exp(-16 * dt));

      const sinP = Math.sin(player.runPhase);
      const cosP = Math.cos(player.runPhase);
      const airVelNorm = Math.max(-1, Math.min(1, -player.vy / 520)); // FIXED v21: -vy is UP (riseW)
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
      const hipDriveL = gaitCurve(pL);
      const hipDriveR = gaitCurve(pR);

      // Overlapping action phase lags (Pelvis leads -> Chest lags 0.28 -> Head lags 0.45 -> Elbows lag 0.35 -> Ears/Scarf lag 0.65)
      const sinChest = Math.sin(pL - 0.28);
      const sinHead  = Math.sin(pL - 0.45);
      const sinElbL  = Math.sin(pL - 0.35);
      const sinElbR  = Math.sin(pR - 0.35);

      // v1.0.60: Species-distinct animation profiles + race-countdown crouch anticipation
      const _sp = selectedHeroId;
      const _spEarn = (_sp === 'bunny') ? 1.48 : (_sp === 'fox') ? 1.12 : (_sp === 'cat') ? 1.05 : 1.0;
      const _spLean = (_sp === 'fox') ? 1.20 : (_sp === 'cat') ? 1.08 : (_sp === 'bunny') ? 0.94 : 1.0;
      const _spHeadBob = (_sp === 'cat') ? 0.72 : (_sp === 'hamster') ? 1.24 : 1.0;
      const _cdCrouch = (raceCountdown && raceCountdown.active && raceCountdown.timer > 0) ? Math.min(1, (3.6 - raceCountdown.timer) * 0.65) : 0;
      // v1.0.88: Curious Down-Peek crouch & downward gaze articulation synced to camPeekY
      const peekW = Math.min(1, Math.max(0, -(player.camPeekY || 0) / 1.4)) * idleW;
      // v1.0.92: Aerodynamic Fast-Fall dive tuck & Wall-Slide outward head glance
      const fastFallW = (keys.down && !player.grounded && !player.onVine && player.wallDir === 0 && player.vy > 90) ? Math.min(1, (player.vy - 90) / 220) : 0;
      const wallLookY = -(A.wallW || 0) * (player.wallDir || 0);

      // 1. Pelvis: true Contact->Down->Passing->Up vertical bounce (drops sharpest right after contact!) + turn banking
      const pelvDipY = stepJointSpring(A, _jCdt, 'pelvDipY', -Math.cos(2 * pL - 0.55) * 0.062 * A.runW * _spHeadBob - A.landCushion * 0.09 - _cdCrouch * 0.11 - peekW * 0.085 + Math.sin(t * 2.4) * 0.012 * idleW, 42);
      const pelvX = stepJointSpring(A, _jCdt, 'pelvX', A.runW * 0.22 * _spLean + _cdCrouch * 0.28 + peekW * 0.24 + fastFallW * 0.20 + A.rollW * 0.18 + A.landCushion * 0.16 - A.skidW * 0.22 - riseW * 0.10 + fallW * 0.08, 22);
      const pelvY = stepJointSpring(A, _jCdt, 'pelvY', -sinP * 0.20 * A.runW + Math.sin(t * 1.15) * 0.04 * idleW, 38);
      const pelvZ = stepJointSpring(A, _jCdt, 'pelvZ',  sinP * 0.08 * A.runW + turnBank * 0.55 - (A.wallW || 0) * player.wallDir * 0.16 + Math.sin(t * 1.15) * 0.025 * idleW, 20);
      if (J.pelvis) {
        J.pelvis.rotation.set(pelvX, pelvY, pelvZ);
        if (J.pelvis.userData.baseY !== undefined) J.pelvis.position.y = J.pelvis.userData.baseY + pelvDipY;
      }

      // 2. Chest: overlapping counter-twist (lags pelvis by 0.28 rad), rhythmic breathing, & proud jump arch
      const breath = Math.sin(t * 2.4) * 0.042 * idleW;
      const chestX = stepJointSpring(A, _jCdt, 'chestX', breath + peekW * 0.16 + fastFallW * 0.26 + A.runW * (0.12 + Math.cos(2 * pL - 0.7) * 0.045) + A.rollW * 0.22 + A.landCushion * 0.16 - A.skidW * 0.12 - riseW * 0.16 + fallW * 0.08, 21);
      const chestY = stepJointSpring(A, _jCdt, 'chestY',  sinChest * 0.26 * A.runW + Math.sin(t * 0.85) * 0.055 * idleW, 36);
      const chestZ = stepJointSpring(A, _jCdt, 'chestZ', -sinChest * 0.065 * A.runW + turnBank * 0.35 - Math.sin(t * 1.15) * 0.022 * idleW, 19);
      if (J.chest) J.chest.rotation.set(chestX, chestY, chestZ);

      // 3. Neck: leads gaze turns & counter-stabilizes torso pitch
      const neckX = stepJointSpring(A, _jCdt, 'neckX', -A.runW * 0.15 + peekW * 0.14 + fastFallW * 0.12 + A.rollW * 0.12 - A.landCushion * 0.14 + A.skidW * 0.14 + riseW * 0.10 - fallW * 0.08, 20);
      const neckY = stepJointSpring(A, _jCdt, 'neckY', Math.sin(t * 0.82 + 0.35) * 0.075 * idleW - sinHead * 0.06 * A.runW + wallLookY * 0.28, 16);
      if (J.neck) J.neck.rotation.set(neckX, neckY, 0);

      // 4. Head: overlapping follow-through (lags chest by 0.45 rad), level horizon lock, curious idle look-around
      const headX = stepJointSpring(A, _jCdt, 'headX', -A.runW * (0.13 + Math.cos(2 * pL - 1.0) * 0.04) + peekW * 0.24 + fastFallW * 0.18 + A.rollW * 0.16 - A.landCushion * 0.12 + A.skidW * 0.12 + riseW * 0.08 - fallW * 0.10 + Math.sin(t * 1.45) * 0.04 * idleW, 19);
      const headY = stepJointSpring(A, _jCdt, 'headY', Math.sin(t * 0.82) * 0.14 * idleW + wallLookY * 0.44, 14);
      const headZ = stepJointSpring(A, _jCdt, 'headZ',  sinHead * 0.045 * A.runW - turnBank * 0.30 + Math.sin(t * 1.05) * 0.05 * idleW, 15);
      if (J.head) J.head.rotation.set(headX, headY, headZ);
      if (J.heroRibbonL || J.heroRibbonR) {
        const hSpdNorm = Math.min(1.3, Math.hypot(player.vx, player.vy * 0.35) / 280);
        const hUpd = A.updraftW || 0;
        const hBoost = A.boostW || 0;
        const ribFreq = 15 + hUpd * 6 + hBoost * 9;
        const ribAmp = 0.18 + hUpd * 0.14 + hBoost * 0.12;
        const ribBase = -0.14 - hSpdNorm * 0.62 + hUpd * 0.72 - hBoost * 0.42;
        if (J.heroRibbonL) {
          J.heroRibbonL.rotation.x = ribBase + Math.sin(t * ribFreq) * ribAmp;
          J.heroRibbonL.rotation.y = turnBank * 0.85;
        }
        if (J.heroRibbonR) {
          J.heroRibbonR.rotation.x = ribBase + Math.cos(t * ribFreq + 0.8) * ribAmp;
          J.heroRibbonR.rotation.y = turnBank * 0.85;
        }
      }

      // 5 & 6. Ears: spring-damped wind drag (lags head by 0.65 rad) + playful idle ear-flick + updraft breeze lift
      const updW = A.updraftW || 0;
      const boostW = A.boostW || 0;
      const earFlick = Math.pow(Math.max(0, Math.sin(t * 0.72)), 12) * 0.28 * idleW;
      const earWindL = updW * (0.36 + Math.sin(t * 16.0) * 0.14) - boostW * 0.52 - fastFallW * 0.44 - (A.wallW || 0) * 0.20;
      const earWindR = updW * (0.34 + Math.sin(t * 16.0 + 1.2) * 0.14) - boostW * 0.52 - fastFallW * 0.44 - (A.wallW || 0) * 0.20;
      const _cdEarPin = -_cdCrouch * 0.34;
      const _bunnyIdleTilt = (_sp === 'bunny') ? Math.sin(t * 1.9) * 0.08 * idleW : 0;
      const earLRot = stepJointSpring(A, _jCdt, 'earL', (player.earLag * 1.30 + A.runW * (-0.26 + Math.cos(2 * pL - 1.2) * 0.12)) * _spEarn - earFlick + earWindL + _cdEarPin + _bunnyIdleTilt, 18);
      const earRRot = stepJointSpring(A, _jCdt, 'earR', (player.earLag * 1.22 + A.runW * (-0.26 - Math.cos(2 * pL - 1.2) * 0.12)) * _spEarn + earWindR + _cdEarPin - _bunnyIdleTilt, 17);
      if (J.earL) J.earL.rotation.x = earLRot;
      if (J.earR) J.earR.rotation.x = earRRot;

      // Flowing Explorer Scarf Tails (pure wind, updraft billow, boost slipstream & velocity secondary motion!)
      const scarfLift = A.runW * 0.58 + fallW * 0.85 + fastFallW * 0.65 - riseW * 0.35 * (1 - updW) * (1 - boostW) + updW * 1.15 + boostW * 0.95 + A.rollW * 0.40;
      const scarfFlutterL = Math.sin(t * (4.5 + A.runW * 13.0 + updW * 14.0 + boostW * 18.0)) * (0.08 + A.runW * 0.24 + A.airW * 0.20 + updW * 0.28 + boostW * 0.24);
      const scarfFlutterR = Math.sin(t * (4.8 + A.runW * 13.0 + updW * 14.0 + boostW * 18.0) + 1.1) * (0.08 + A.runW * 0.22 + A.airW * 0.18 + updW * 0.26 + boostW * 0.22);
      if (J.scarfL) {
        J.scarfL.rotation.x = stepJointSpring(A, _jCdt, 'scarfLX', scarfLift + scarfFlutterL, 16);
        J.scarfL.rotation.y = stepJointSpring(A, _jCdt, 'scarfLY', turnBank * 1.2 + scarfFlutterL * 0.6, 15);
      }
      if (J.scarfR) {
        J.scarfR.rotation.x = stepJointSpring(A, _jCdt, 'scarfRX', scarfLift * 0.92 + scarfFlutterR, 15);
        J.scarfR.rotation.y = stepJointSpring(A, _jCdt, 'scarfRY', turnBank * 1.1 - scarfFlutterR * 0.6, 14);
      }

      // 7–10. 2-Bone Arms: Snappy Zero-Lag Drive + Two-Handed Acorn Carry Pose + Emote Wave!
      const carryingAcorn = player.hasAcorn && !isRolling;
      const emoteWave = (!carryingAcorn && player.emoteTimer > 0 && (player.emoteType === 'cheer' || player.emoteType === 'happy' || player.emoteType === 'wow'));
      const wallW = A.wallW || 0;
      const vineW = A.vineW || 0;
      const airMask = (1 - wallW * 0.7) * (1 - vineW * 0.85) * (1 - updW * 0.75) * (1 - boostW * 0.85);
      const updArmWave = Math.sin(t * 11.0) * 0.24 * updW;
      let shLT =  hipDriveL * 1.02 * A.runW + ( 0.45 * riseW - 0.78 * apexW - 1.08 * fallW) * airMask + (-0.95 + updArmWave) * updW + 0.58 * boostW + 0.48 * fastFallW - 1.68 * wallW - 2.42 * vineW - 0.72 * A.rollW - 0.55 * A.skidW + (-0.22 + Math.sin(t * 2.4) * 0.05) * idleW;
      let shRT =  hipDriveR * 1.02 * A.runW + (-1.58 * riseW - 0.96 * apexW - 1.16 * fallW) * airMask + (-0.95 - updArmWave) * updW - 2.05 * boostW + 0.48 * fastFallW - 0.55 * wallW - 2.42 * vineW - 0.72 * A.rollW - 0.55 * A.skidW + (-0.22 - Math.sin(t * 2.4) * 0.05) * idleW;
      let armOutT = 0.18 * idleW + 0.20 * A.runW + (0.28 * riseW + 0.52 * apexW + 0.68 * fallW) * (1 - updW * 0.5) + 0.62 * updW + 0.45 * A.skidW + 0.35 * A.landCushion - 0.10 * A.rollW;
      let elLT = -(0.52 * idleW + (0.64 + Math.max(0, -sinElbL) * 0.80) * A.runW + (0.82 * riseW + 0.45 * apexW + 0.34 * fallW) + 1.18 * A.rollW + 0.42 * A.landCushion);
      let elRT = -(0.52 * idleW + (0.64 + Math.max(0, -sinElbR) * 0.80) * A.runW + (0.36 * riseW + 0.45 * apexW + 0.34 * fallW) + 1.18 * A.rollW + 0.42 * A.landCushion);

      if (carryingAcorn) {
        // v1.0.76: One-handed vine grip + chest cradle when swinging with the Golden Acorn!
        const carryBob = Math.sin(player.runPhase * 2) * 0.05 * A.runW + Math.sin(t * 3.0) * 0.025 * idleW;
        if (vineW > 0.15) {
          shLT = -1.06 * (1 - vineW) + (-2.42) * vineW + carryBob * (1 - vineW);
          shRT = -1.08 + carryBob * 0.5;
          armOutT = -0.34 * (1 - vineW) + (-0.12) * vineW;
          elLT = -1.16 * (1 - vineW) + (-0.34) * vineW;
          elRT = -1.18;
        } else {
          // Hold the Golden Acorn tightly cradled against chest with both front paws hugging around it!
          shLT = -1.06 + carryBob;
          shRT = -1.06 + carryBob;
          armOutT = -0.34;
          elLT = -1.16;
          elRT = -1.16;
        }
      } else if (player.plantTimer > 0) {
        // Rapid two-paw digging & patting soil animation!
        const dig = Math.sin(t * 28.0);
        shLT = -0.65 + dig * 0.48;
        shRT = -0.65 - dig * 0.48;
        armOutT = 0.05;
        elLT = -0.55 - Math.max(0, dig) * 0.35;
        elRT = -0.55 - Math.max(0, -dig) * 0.35;
      } else if (player.emoteTimer > 0 && player.emoteType === 'love') {
        // Clasped paws over heart + warm sway
        shLT = -0.95; shRT = -0.95; armOutT = -0.30; elLT = -1.15; elRT = -1.15;
      } else if (player.emoteTimer > 0 && player.emoteType === 'sleep') {
        // Cozy tucked drowsy paws
        shLT = -0.35; shRT = -0.35; armOutT = -0.10; elLT = -0.95; elRT = -0.95;
      } else if (emoteWave) {
        const waveOsc = Math.sin(t * 18.0) * 0.38;
        shLT = -1.72 + waveOsc;
        shRT = -1.72 - waveOsc;
        armOutT = 0.56;
        elLT = -0.42;
        elRT = -0.42;
      }

      const armOut = stepJointSpring(A, _jCdt, 'armOut', armOutT, 30);
      const shL = stepJointSpring(A, _jCdt, 'shL', shLT, 50);
      const shR = stepJointSpring(A, _jCdt, 'shR', shRT, 50);
      const elL = stepJointSpring(A, _jCdt, 'elL', elLT, 52);
      const elR = stepJointSpring(A, _jCdt, 'elR', elRT, 52);
      if (J.shoulderL) { J.shoulderL.rotation.x = shL; J.shoulderL.rotation.z = armOut; }
      if (J.shoulderR) { J.shoulderR.rotation.x = shR; J.shoulderR.rotation.z = -armOut; }
      if (J.elbowL) J.elbowL.rotation.x = elL;
      if (J.elbowR) J.elbowR.rotation.x = elR;

      // 11–14. 2-Bone Legs: Ground-Locked Snappy Stride (zero-delay omega=54, full reach, crisp push-off!)
      const vineSwingLag = Math.max(-0.55, Math.min(0.55, -player.vineVel * 0.16)) * (A.vineW || 0);
      const updLegFlutter = Math.sin(t * 12.0) * 0.34 * updW;
      const hipLT = -hipDriveL * 1.18 * A.runW + (-1.12 * riseW - 0.56 * apexW - 0.44 * fallW) * (1 - (A.vineW || 0) * 0.8) * (1 - updW * 0.65) + (-0.28 + updLegFlutter) * updW + vineSwingLag - 0.32 * (A.vineW || 0) - 0.36 * fastFallW - 0.88 * A.rollW - 0.62 * A.skidW - 0.62 * A.landCushion - 0.06 * idleW;
      const hipRT = -hipDriveR * 1.18 * A.runW + ( 0.52 * riseW + 0.16 * apexW + 0.20 * fallW) * (1 - (A.vineW || 0) * 0.8) * (1 - updW * 0.65) + (-0.28 - updLegFlutter) * updW + vineSwingLag - 0.18 * (A.vineW || 0) - 0.36 * fastFallW - 0.88 * A.rollW + 0.32 * A.skidW - 0.62 * A.landCushion - 0.06 * idleW;
      const hipL = stepJointSpring(A, _jCdt, 'hipL', hipLT, 54);
      const hipR = stepJointSpring(A, _jCdt, 'hipR', hipRT, 54);

      // Shaped knee curve (hoisted): crisp high bend on passing swing, soft shock-absorb on down-contact, straight on push-off!
      const kneeLT = 0.10 * idleW + (0.04 + kneeShape(pL)) * A.runW + (1.35 * riseW + 0.78 * apexW + 0.52 * fallW) + 0.55 * fastFallW + 1.25 * A.rollW + 0.28 * A.skidW + 1.15 * A.landCushion;
      const kneeRT = 0.10 * idleW + (0.04 + kneeShape(pR)) * A.runW + (0.36 * riseW + 0.58 * apexW + 0.42 * fallW) + 0.55 * fastFallW + 1.25 * A.rollW + 0.48 * A.skidW + 1.15 * A.landCushion;
      const kneeL = stepJointSpring(A, _jCdt, 'kneeL', kneeLT, 56);
      const kneeR = stepJointSpring(A, _jCdt, 'kneeR', kneeRT, 56);
      if (J.hipL) J.hipL.rotation.x = hipL;
      if (J.hipR) J.hipR.rotation.x = hipR;
      if (J.kneeL) J.kneeL.rotation.x = kneeL;
      if (J.kneeR) J.kneeR.rotation.x = kneeR;

      // v1.0.80 + v1.1.8: Expressive 2.5D Eye Blink + Joyful Squint + Wow Wide-Eye + Thrill Alertness
      const isSleepEmote = player.emoteTimer > 0 && player.emoteType === 'sleep';
      const isJoySquint = (player.happyTimer > 0) || (player.emoteTimer > 0 && (player.emoteType === 'happy' || player.emoteType === 'cheer' || player.emoteType === 'love'));
      const isWowEye = player.emoteTimer > 0 && player.emoteType === 'wow';
      let emoteEyeY = eyeOpenY;
      if (isSleepEmote) {
        emoteEyeY = Math.min(eyeOpenY, 0.28);
      } else if (isJoySquint) {
        emoteEyeY = Math.min(eyeOpenY, 0.68);
      } else if (eyeOpenY > 0.7) {
        if (isWowEye) emoteEyeY = eyeOpenY * 1.16;
        else if (player.exciteTimer > 0) emoteEyeY = eyeOpenY * 1.12;
      }
      if (J.eyeL) J.eyeL.scale.set(1, emoteEyeY, 1);
      if (J.eyeR) J.eyeR.scale.set(1, emoteEyeY, 1);

      // 15. Tail: joyful acorn-carry wag, updraft flutter lift, streamlined boost trail & mid-air counterbalance
      const acornJoy = player.hasAcorn ? 1 : 0;
      const wagFreq = 3.8 + A.runW * 9.5 + A.rollW * 12 + acornJoy * 3.5 + updW * 5.0;
      const wagAmp = 0.11 + A.runW * 0.19 + acornJoy * 0.09 + updW * 0.12 - boostW * 0.08;
      const tailY = stepJointSpring(A, _jCdt, 'tailY', Math.sin(t * wagFreq) * Math.max(0.04, wagAmp), 15);
      const tailX = stepJointSpring(A, _jCdt, 'tailX', -0.18 * A.runW + 0.28 * A.airW + 0.15 * A.landCushion + updW * 0.42 - boostW * 0.36, 14);
      if (J.tail) J.tail.rotation.set(tailX, tailY, 0);

      // Grounded contact shadow with smooth quadratic height falloff & squashXZ coupling
      if (dynamicObjects.contactShadow) {
        let floorY = activeLevel.height + 200;
        for (let i = 0; i < cachedPlatforms.length; i++) {
          const p = cachedPlatforms[i];
          if (p.collapsed || p.solid === false) continue; // v1.1.4: Never project shadow onto collapsed crumble bridges
          if (renderPxX + player.w * 0.45 > p.x && renderPxX - player.w * 0.45 < p.x + p.w && p.y >= renderPxY - 8) {
            if (p.y < floorY) floorY = p.y;
          }
        }
        if (floorY < activeLevel.height + 150) {
          const distPx = Math.max(0, floorY - renderPxY);
          const lin = Math.max(0, 1 - distPx / 300);
          const fade = lin * lin;
          dynamicObjects.contactShadow.visible = fade > 0.04;
          dynamicObjects.contactShadow.position.set(targetX, toWY(floorY, activeLevel.height) + 0.032, 0);
          const baseSc = (0.48 + 0.60 * lin) * (isRolling ? 0.86 : 1.0);
          dynamicObjects.contactShadow.scale.set(baseSc * (player.squashXZ || 1.0), baseSc * (0.94 + 0.06 * (player.squashXZ || 1.0)), 1);
          dynamicObjects.contactShadow.material.opacity = 0.68 * fade;
        } else {
          dynamicObjects.contactShadow.visible = false;
        }
      }
    }

    // Update v21 zero-allocation InstancedMesh particle pools + trampoline springs + floating popups
    updateParticlePools(dt);
    for (let i = 0; i < dynamicObjects.trampolines.length; i++) {
      const tr = dynamicObjects.trampolines[i];
      const sBase = tr.baseScale;
      if (Math.abs(tr.comp) < 0.001 && Math.abs(tr.vel) < 0.005) {
        // v1.0.84: Subtle spring-loaded elastic micro-breath at rest
        const breath = Math.sin(t * 2.8 + i * 1.3) * 0.016;
        tr.mesh.scale.set(sBase * (1 - breath * 0.5), sBase * (1 + breath), sBase * (1 - breath * 0.5));
        tr.mesh.position.y = tr.baseY;
        continue;
      }
      const force = -tr.comp * 190 - tr.vel * 12;
      tr.vel += force * dt;
      tr.comp += tr.vel * dt;
      tr.mesh.scale.set(sBase * (1 + tr.comp * 0.45), sBase * Math.max(0.55, 1 - tr.comp), sBase * (1 + tr.comp * 0.45));
      tr.mesh.position.y = tr.baseY - tr.comp * 0.14;
    }

    // Animate Golden Acorn: held snugly in both paws against chest when acquired!
    if (dynamicObjects.acornMesh) {
      const a = dynamicObjects.acornMesh;
      if (player.hasAcorn) {
        // v1.0.80: Roll-tucked Golden Acorn carry + Leg-2 sprint sparkle glint
        if (!a.userData.baseCarryScale) a.userData.baseCarryScale = a.scale.x || 1.0;
        const rollingCarry = player.rolling > 0;
        const holdScale = a.userData.baseCarryScale * (rollingCarry ? 0.48 : 0.58);
        a.scale.setScalar(holdScale);
        const rigYaw = dynamicObjects.playerMesh ? dynamicObjects.playerMesh.rotation.y : (player.facing * Math.PI * 0.42);
        const rpPitch = dynamicObjects.rollPivot ? dynamicObjects.rollPivot.rotation.x : 0;
        const rpY = dynamicObjects.rollPivot ? dynamicObjects.rollPivot.position.y : 0.58;
        const rigBaseY = dynamicObjects.playerMesh ? dynamicObjects.playerMesh.position.y : targetY;
        const fwdDist = rollingCarry ? 0.14 : 0.34;
        const fx = Math.sin(rigYaw) * fwdDist;
        const fz = Math.cos(rigYaw) * fwdDist;
        a.position.set(targetX + fx, rigBaseY + rpY - (rollingCarry ? 0.04 : 0.14) - Math.sin(rpPitch) * (rollingCarry ? 0.08 : 0.18), fz);
        a.rotation.set(0.22 + rpPitch * (rollingCarry ? 0.9 : 0.5), rigYaw, -player.facing * 0.18);
        player._acornSparkleT = (player._acornSparkleT || 0) - dt;
        if (player._acornSparkleT <= 0 && (Math.abs(player.vx) > 150 || !player.grounded)) {
          player._acornSparkleT = 0.22;
          spawnBurst(a.position.x, a.position.y + 0.05, 0xfde047, 1, 0.85, { additive: true, grav: -0.6, scale0: 0.42, scaleEnd: 0.04, life: 0.34 });
        }
      } else if (activeLevel.acorn) {
        // v1.0.96: Golden Acorn proximity anticipation beacon (elevates, spins faster, pulses & sparkles within 5.0u)
        const acWx = toWX(activeLevel.acorn.x);
        const acWy = toWY(activeLevel.acorn.y, activeLevel.height);
        const rvAc = dynamicObjects.rival;
        const dAcP = Math.hypot(targetX - acWx, targetY - acWy);
        const dAcR = (rvAc && !rvAc.hasAcorn) ? Math.hypot(toWX(rvAc.x) - acWx, toWY(rvAc.y, activeLevel.height) - acWy) : 9999;
        const acornProx = Math.max(0, Math.min(1, 1.0 - Math.min(dAcP, dAcR) / 5.0));
        a.userData.acornProx = acornProx;
        const baseAcSc = a.userData.baseCarryScale || 1.0;
        a.scale.setScalar(baseAcSc * (1.0 + acornProx * 0.10 + Math.sin(t * 7.5) * 0.04 * acornProx));
        a.position.set(acWx, acWy + 0.25 + acornProx * 0.12 + Math.sin(t * (3.2 + acornProx * 2.2)) * 0.14, 0);
        a.rotation.set(0, t * (1.8 + acornProx * 2.8), Math.sin(t * 4.2) * 0.08 * acornProx);
        if (acornProx > 0.2 && Math.random() < dt * (3.5 + acornProx * 7.5)) {
          spawnBurst(acWx + (Math.random() - 0.5) * 0.45, acWy + 0.35 + Math.random() * 0.35, 0xfde047, 1, 0.9, { additive: true, grav: -0.7, scale0: 0.42, scaleEnd: 0.04, life: 0.38 });
        }
      }
    }

    // Elastic pop-up animation for newly planted farm sprouts
    for (let fi = 0; fi < dynamicObjects.farmPlots.length; fi++) {
      const fp = dynamicObjects.farmPlots[fi];
      if (fp.sprout && fp.growT && fp.growT < 1.0) {
        fp.growT = Math.min(1.0, fp.growT + dt * 2.6);
        const s = fp.growT < 0.7 ? (fp.growT / 0.7) * 1.18 : (1.18 - ((fp.growT - 0.7) / 0.3) * 0.18);
        fp.sprout.scale.setScalar(0.58 * s);
      }
    }

    // v52: Render live free-swinging vine angle
    if (dynamicObjects.vineMesh && !player.onVine) {
      dynamicObjects.vineMesh.rotation.z = dynamicObjects.vineAnchor
        ? (dynamicObjects.vineAnchor.angle || 0)
        : Math.sin(t * 2.0) * 0.14;
    }

    // v27 + v1.0.80: Animate Meadow Lantern Checkpoints (pendulum swing + racer slipstream wake + ember pulse)
    const rvWake = dynamicObjects.rival;
    for (let ci = 0; ci < dynamicObjects.checkpoints.length; ci++) {
      const cp = dynamicObjects.checkpoints[ci];
      if (Math.abs(player.vx) > 140 && Math.hypot(player.x - cp.data.x, (player.y - 24) - (cp.data.y - 24)) < 64) {
        cp.swingVel = Math.max(-5.5, Math.min(5.5, cp.swingVel + Math.sign(player.vx) * 6.5 * dt));
      }
      if (rvWake && Math.abs(rvWake.vx) > 140 && Math.hypot(rvWake.x - cp.data.x, (rvWake.y - 24) - (cp.data.y - 24)) < 64) {
        cp.swingVel = Math.max(-5.5, Math.min(5.5, cp.swingVel + Math.sign(rvWake.vx) * 5.2 * dt));
      }
      const springAcc = -22.0 * cp.swingAngle - 3.6 * cp.swingVel;
      cp.swingVel += springAcc * dt;
      cp.swingAngle += cp.swingVel * dt;
      cp.pivot.rotation.z = cp.swingAngle + Math.sin(t * 2.1 + ci) * (cp.lit ? 0.08 : 0.035);
      if (cp.lit) {
        const pulse = 1.45 + Math.sin(t * 5.2 + ci) * 0.25;
        cp.glassMat.emissiveIntensity = pulse;
        cp.glowLight.intensity = 1.65 + Math.sin(t * 4.7 + ci) * 0.3;
        if (cp.haloRing) {
          cp.haloRing.visible = true;
          cp.haloRing.rotation.y = t * 2.4 + ci;
          cp.haloRing.rotation.x = Math.PI * 0.35 + Math.sin(t * 2.8 + ci) * 0.22;
          cp.haloRing.scale.setScalar(0.95 + Math.sin(t * 4.6 + ci) * 0.10);
        }
      }
    }

    // v31 + v1.0.80: Spin, bob & proximity-gleam pulse instanced collectible meadow coins (1 draw call)
    if (dynamicObjects.coinsIM && dynamicObjects.coins.length > 0) {
      const coinIM = dynamicObjects.coinsIM;
      const pCoinWX = toWX(player.x);
      const pCoinWY = toWY(player.y - 24, activeLevel.height);
      for (let ci = 0; ci < dynamicObjects.coins.length; ci++) {
        const coin = dynamicObjects.coins[ci];
        if (coin.collected) continue;
        const cDist = Math.hypot(pCoinWX - coin.wx, pCoinWY - coin.wy);
        const cProx = cDist < 2.6 ? (1 - cDist / 2.6) : 0;
        const cScale = 1.0 + cProx * 0.22;
        _tmpObj3D.position.set(coin.wx, coin.wy + Math.sin(t * 3.4 + coin.phase) * (0.11 + cProx * 0.05), 0);
        _tmpObj3D.rotation.set(0, t * 2.6 + coin.phase + cProx * 0.9, 0);
        _tmpObj3D.scale.setScalar(cScale);
        _tmpObj3D.updateMatrix();
        coinIM.setMatrixAt(ci, _tmpObj3D.matrix);
      }
      coinIM.instanceMatrix.needsUpdate = true;
    }

    // v28: Drift instanced meadow clouds (1 draw call, zero allocations)
    if (dynamicObjects.cloudsIM && dynamicObjects.clouds.length > 0) {
      const cIM = dynamicObjects.cloudsIM;
      const maxCX = activeLevel.width * SCALE + 10;
      for (let i = 0; i < dynamicObjects.clouds.length; i++) {
        const c = dynamicObjects.clouds[i];
        c.x += dt * 0.35;
        if (c.x > maxCX) c.x = -8;
        _tmpObj3D.position.set(c.x, c.y, c.z);
        _tmpObj3D.rotation.set(0, 0, 0);
        _tmpObj3D.scale.set(c.w, c.h, 1);
        _tmpObj3D.updateMatrix();
        cIM.setMatrixAt(i, _tmpObj3D.matrix);
      }
      cIM.instanceMatrix.needsUpdate = true;
    }

    // v29: Animate instanced meadow fireflies when visible (Sunset / Twilight)
    if (dynamicObjects.firefliesIM && dynamicObjects.firefliesIM.visible && dynamicObjects.fireflies.length > 0) {
      const fIM = dynamicObjects.firefliesIM;
      const isTw = shaderState.skyMood === 'twilight';
      for (let i = 0; i < dynamicObjects.fireflies.length; i++) {
        const ff = dynamicObjects.fireflies[i];
        const ph = t * ff.speed + ff.phase;
        const fx = ff.cx + Math.sin(ph) * ff.ampX;
        const fy = ff.cy + Math.sin(ph * 1.7 + 0.8) * ff.ampY;
        const pulse = (isTw ? 0.65 : 0.42) + Math.pow(0.5 + 0.5 * Math.sin(t * 3.1 + ff.phase * 2.0), 2.0) * (isTw ? 0.95 : 0.55);
        _tmpObj3D.position.set(fx, fy, ff.cz);
        _tmpObj3D.rotation.set(0, 0, 0);
        _tmpObj3D.scale.setScalar(pulse);
        _tmpObj3D.updateMatrix();
        fIM.setMatrixAt(i, _tmpObj3D.matrix);
      }
      fIM.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < dynamicObjects.godRays.length; i++) {
      const r = dynamicObjects.godRays[i];
      r.rotation.z = -0.34 + Math.sin(t * 0.45 + i) * 0.035;
      if (i === 0 && r.material && r.material.uniforms && r.material.uniforms.uOpacity) {
        r.material.uniforms.uOpacity.value = 0.026 + Math.sin(t * 0.6) * 0.008;
      }
    }

    // v23 + v1.1.0: Height-aware ground contact shadow over cachedPlatforms (includes Shaman bridges, skips collapsed crumble bridges)
    if (dynamicObjects.heroShadow && activeLevel) {
      let bestGroundY = -9999;
      for (let pi = 0; pi < cachedPlatforms.length; pi++) {
        const p = cachedPlatforms[pi];
        if (p.collapsed || p.solid === false) continue;
        if (player.x >= p.x - 10 && player.x <= p.x + p.w + 10) {
          if (p.y >= player.y - 14 && p.y < 99999) {
            const wy = toWY(p.y, activeLevel.height);
            if (wy <= targetY + 0.32 && wy > bestGroundY) bestGroundY = wy;
          }
        }
      }
      const hs = dynamicObjects.heroShadow;
      if (bestGroundY > -9000) {
        hs.visible = true;
        const heightAbove = Math.max(0, targetY - bestGroundY);
        const fade = Math.max(0.08, 0.54 - heightAbove * 0.095);
        const s = Math.max(0.42, 1.0 - heightAbove * 0.11);
        hs.position.set(targetX, bestGroundY + 0.03, 0);
        hs.scale.set(s * (player.rolling > 0 ? 1.1 : 1.0), s, 1);
        hs.material.opacity = fade;
      } else {
        hs.visible = false;
      }
    }

    // v23: Sync acorn contact shadow with bobbing height (hide once carried)
    if (dynamicObjects.acornShadow) {
      const aSh = dynamicObjects.acornShadow;
      if (player.hasAcorn) {
        aSh.visible = false;
      } else if (activeLevel && activeLevel.acorn && dynamicObjects.acornMesh) {
        aSh.visible = true;
        const baseAY = toWY(activeLevel.acorn.y, activeLevel.height);
        const bob = Math.max(0, dynamicObjects.acornMesh.position.y - baseAY);
        aSh.scale.setScalar(Math.max(0.65, 1.06 - bob * 0.28));
        aSh.material.opacity = Math.max(0.16, 0.40 - bob * 0.14);
      }
    }

    // v23: Gently pulse jump target rings for crisp objective readability
    for (let i = 0; i < dynamicObjects.markers.length; i++) {
      const mk = dynamicObjects.markers[i];
      if (!mk.mesh) continue;
      const done = player.landedMarkers && player.landedMarkers.has(i);
      const pulse = done ? 0.92 : (1.0 + Math.sin(t * 4.2 + i * 1.1) * 0.085);
      mk.mesh.scale.set(pulse, pulse, 1);
      mk.mesh.rotation.z = t * (done ? 0.4 : 1.1);
    }

    // v23: Animate instanced flittering meadow butterflies
    if (dynamicObjects.butterfliesIM && dynamicObjects.butterflies.length > 0) {
      const bIM = dynamicObjects.butterfliesIM;
      const dummy = _tmpObj3D;
      for (let i = 0; i < dynamicObjects.butterflies.length; i++) {
        const b = dynamicObjects.butterflies[i];
        const ph = t * b.speed + b.phase;
        const bx = b.cx + Math.sin(ph) * b.ampX;
        const by = b.cy + Math.sin(ph * 2.0 + 0.6) * b.ampY;
        const dx = Math.cos(ph) * b.ampX;
        const flap = 0.28 + Math.abs(Math.sin(t * b.flap + b.phase)) * 0.92;
        dummy.position.set(bx, by, b.cz);
        dummy.rotation.set(0.12 * Math.sin(ph), dx >= 0 ? -Math.PI * 0.35 : Math.PI * 0.35, 0);
        dummy.scale.set(b.scale * flap, b.scale, b.scale);
        dummy.updateMatrix();
        bIM.setMatrixAt(i, dummy.matrix);
      }
      bIM.instanceMatrix.needsUpdate = true;
    }

    // v23: Animate instanced horizon gliding birds
    if (dynamicObjects.birdsIM && dynamicObjects.birds.length > 0) {
      const rIM = dynamicObjects.birdsIM;
      const dummy = _tmpObj3D;
      const maxX = activeLevel.width * SCALE + 18;
      for (let i = 0; i < dynamicObjects.birds.length; i++) {
        const bd = dynamicObjects.birds[i];
        bd.x += dt * bd.speed;
        if (bd.x > maxX) bd.x = -12;
        const flapY = 0.42 + Math.abs(Math.sin(t * bd.flap + bd.phase)) * 0.78;
        dummy.position.set(bd.x, bd.y + Math.sin(t * 0.9 + bd.phase) * 0.32, bd.z);
        dummy.rotation.set(0.08, 0, Math.sin(t * 0.9 + bd.phase) * 0.06);
        dummy.scale.set(bd.scale, bd.scale * flapY, bd.scale);
        dummy.updateMatrix();
        rIM.setMatrixAt(i, dummy.matrix);
      }
      rIM.instanceMatrix.needsUpdate = true;
    }
    // Pollen motes animate per-particle in vertex shader (0 JS cost)
    if (dynamicObjects.acornLight && dynamicObjects.acornMesh) {
      dynamicObjects.acornLight.position.set(
        dynamicObjects.acornMesh.position.x,
        dynamicObjects.acornMesh.position.y + 0.55,
        1.1
      );
      dynamicObjects.acornLight.intensity = 1.2 + Math.sin(t * 4.5) * 0.25 + (!player.hasAcorn ? (dynamicObjects.acornMesh.userData.acornProx || 0) * 1.15 : 0);
    }
    if (dynamicObjects.burrowLight) {
      // v1.0.76: Energized golden-warm finish beacon when carrying the Golden Acorn home (Leg 2)
      const acornHomeReady = Boolean(player.hasAcorn && activeLevel.id !== 'home');
      dynamicObjects.burrowLight.intensity = acornHomeReady
        ? (2.65 + Math.sin(t * 8.5) * 0.45 + Math.sin(t * 17.0) * 0.18)
        : (1.75 + Math.sin(t * 6.5) * 0.26);
    }
    // Cozy rising chimney smoke wisps + v1.1.4 Leg-2 Golden Welcome Embers around the Burrow Finish Arch (0 extra draw calls)
    if (dynamicObjects.burrowMesh) {
      const bm = dynamicObjects.burrowMesh;
      const leg2Home = Boolean(player.hasAcorn && activeLevel.id !== 'home');
      player.chimneySmokeTimer -= dt;
      if (player.chimneySmokeTimer <= 0) {
        player.chimneySmokeTimer = (leg2Home ? 0.58 : 0.85) + Math.random() * 0.40;
        spawnBurst(bm.position.x + 0.64, bm.position.y + 2.02, 0xf8fafc, 1, 0.42, {
          grav: -0.95, scale0: 0.48, scaleEnd: 1.15, life: 1.35
        });
      }
      if (leg2Home) {
        const dBurrow = Math.hypot(targetX - bm.position.x, targetY - bm.position.y);
        if (dBurrow < 7.5 && Math.random() < dt * (4.0 + (1 - dBurrow / 7.5) * 6.0)) {
          spawnBurst(
            bm.position.x + (Math.random() - 0.5) * 1.9,
            bm.position.y + 0.25 + Math.random() * 1.25,
            0xfde047, 1, 0.85,
            { additive: true, grav: -0.85, scale0: 0.45, scaleEnd: 0.04, life: 0.44 }
          );
        }
      }
    }

    // Wind-swaying 3D foliage, drifting valley mist & tumbling meadow leaves
    for (let fi = 0; fi < dynamicObjects.foliage.length; fi++) {
      const f = dynamicObjects.foliage[fi];
      const _fAmp = (typeof f.amp === 'number') ? f.amp : 0.032;
      f.mesh.rotation.z = Math.sin(t * 2.0 + f.phase) * _fAmp + Math.sin(t * 4.3 + f.phase * 1.7) * (_fAmp * 0.35);
    }
    if (dynamicObjects.mistRibbonsIM && dynamicObjects.mistRibbons.length > 0) {
      const mIM = dynamicObjects.mistRibbonsIM;
      const maxMX = activeLevel.width * SCALE + 10;
      for (let i = 0; i < dynamicObjects.mistRibbons.length; i++) {
        const mr = dynamicObjects.mistRibbons[i];
        mr.x += dt * mr.speed;
        if (mr.x > maxMX) mr.x = -10;
        mr.y = mr.baseY + Math.sin(t * 0.45 + mr.phase) * 0.25;
        _tmpObj3D.position.set(mr.x, mr.y, mr.z);
        _tmpObj3D.rotation.set(0, 0, 0);
        _tmpObj3D.scale.set(1, 1, 1);
        _tmpObj3D.updateMatrix();
        mIM.setMatrixAt(i, _tmpObj3D.matrix);
      }
      mIM.instanceMatrix.needsUpdate = true;
    }
    if (dynamicObjects.windLeavesIM && dynamicObjects.windLeaves.length > 0) {
      const lIM = dynamicObjects.windLeavesIM;
      const maxLX = activeLevel.width * SCALE + 8;
      for (let i = 0; i < dynamicObjects.windLeaves.length; i++) {
        const lf = dynamicObjects.windLeaves[i];
        lf.x += dt * lf.vx;
        lf.y += dt * lf.vy + Math.sin(t * 2.2 + lf.phase) * dt * 0.35;
        lf.rx += dt * lf.spin;
        lf.rz += dt * lf.spin * 0.7;
        if (lf.x > maxLX || lf.y < -1) {
          lf.x = -5;
          lf.y = 5 + Math.random() * 9;
        }
        _tmpObj3D.position.set(lf.x, lf.y, lf.z);
        _tmpObj3D.rotation.set(lf.rx, 0, lf.rz);
        _tmpObj3D.scale.set(lf.sx || 1.4, lf.sy || 0.58, 1);
        _tmpObj3D.updateMatrix();
        lIM.setMatrixAt(i, _tmpObj3D.matrix);
      }
      lIM.instanceMatrix.needsUpdate = true;
    }
    if (dynamicObjects.fgReedsIM && dynamicObjects.fgReeds.length > 0) {
      const rIM = dynamicObjects.fgReedsIM;
      const pSpdWake = Math.min(1, Math.abs(player.vx) / 300);
      const rvRd = dynamicObjects.rival;
      const rWxRd = rvRd ? toWX(rvRd.x) : 9999;
      const rWyRd = rvRd ? toWY(rvRd.y, activeLevel.height) : 9999;
      const rSpdWake = rvRd ? Math.min(1, Math.abs(rvRd.vx) / 300) : 0;
      for (let i = 0; i < dynamicObjects.fgReeds.length; i++) {
        const rd = dynamicObjects.fgReeds[i];
        const sway = Math.sin(t * 1.65 + rd.phase) * rd.amp + Math.sin(t * 3.1 + rd.phase * 1.4) * (rd.amp * 0.3);
        // v1.1.0: Racer slipstream wake bend on foreground meadow reeds (zero allocations)
        let wakeBend = 0;
        const dxPR = rd.x - targetX;
        if (pSpdWake > 0.15 && Math.abs(dxPR) < 1.85 && Math.abs(rd.y - targetY) < 2.0) {
          wakeBend -= Math.sign(player.vx || player.facing) * (1.0 - Math.abs(dxPR) / 1.85) * pSpdWake * 0.38;
        }
        if (rSpdWake > 0.15 && Math.abs(rd.x - rWxRd) < 1.85 && Math.abs(rd.y - rWyRd) < 2.0) {
          wakeBend -= Math.sign(rvRd.vx || rvRd.facing || 1) * (1.0 - Math.abs(rd.x - rWxRd) / 1.85) * rSpdWake * 0.32;
        }
        rd._wake = (rd._wake || 0) + (wakeBend - (rd._wake || 0)) * Math.min(1, dt * 11);
        _tmpObj3D.position.set(rd.x, rd.y, rd.z);
        _tmpObj3D.rotation.set(rd.rx, rd.ry, rd.rz + sway + rd._wake);
        _tmpObj3D.scale.set(rd.sx, rd.sy, 1);
        _tmpObj3D.updateMatrix();
        rIM.setMatrixAt(i, _tmpObj3D.matrix);
      }
      rIM.instanceMatrix.needsUpdate = true;
    }
    // v54 + v1.1.0: Animate swirling air-stream wind gusts with active racer-lift surge flare
    if (dynamicObjects.updraftStreamsIM && dynamicObjects.updrafts.length > 0) {
      const sIM = dynamicObjects.updraftStreamsIM;
      const rvU = dynamicObjects.rival;
      for (let ui = 0; ui < dynamicObjects.updrafts.length; ui++) {
        const uo = dynamicObjects.updrafts[ui];
        const ud = uo.data;
        const pInU = player.x >= ud.x - 8 && player.x <= ud.x + ud.w + 8 && player.y <= ud.y + 24 && player.y >= ud.y - ud.h;
        const rInU = !!(rvU && rvU.x >= ud.x - 8 && rvU.x <= ud.x + ud.w + 8 && rvU.y <= ud.y + 24 && rvU.y >= ud.y - ud.h);
        uo._surge = (uo._surge || 0) + ((pInU || rInU ? 1.0 : 0.0) - (uo._surge || 0)) * Math.min(1, dt * 8);
        const updraftSurge = uo._surge;
        const spCount = uo.streamsPer || 10;
        for (let si = 0; si < spCount; si++) {
          const frac = (t * (0.92 + updraftSurge * 0.55 + (si % 3) * 0.16) + si / spCount) % 1.0;
          const swirlAng = (si / spCount) * Math.PI * 2 + t * (2.4 + updraftSurge * 1.6) + frac * 3.8;
          const rad = uo.uwW * (0.14 + (si % 3) * 0.13) * (0.85 + Math.sin(frac * Math.PI) * 0.30) * (1.0 + updraftSurge * 0.16);
          const fadeSc = Math.sin(frac * Math.PI);
          _tmpObj3D.position.set(
            uo.uwx + Math.cos(swirlAng) * rad,
            uo.uwy + frac * uo.uwH,
            Math.sin(swirlAng) * rad * 0.55
          );
          _tmpObj3D.rotation.set(0, swirlAng + Math.PI * 0.5, Math.sin(t * 4 + si) * 0.12);
          _tmpObj3D.scale.set((0.75 + fadeSc * 0.55) * (1.0 + updraftSurge * 0.18), (0.55 + fadeSc * 0.95) * (1.0 + updraftSurge * 0.18), 1);
          _tmpObj3D.updateMatrix();
          sIM.setMatrixAt(ui * spCount + si, _tmpObj3D.matrix);
        }
      }
      sIM.instanceMatrix.needsUpdate = true;
    }
    if (dynamicObjects.updraftRingsIM && dynamicObjects.updrafts.length > 0) {
      const rIM = dynamicObjects.updraftRingsIM;
      for (let ui = 0; ui < dynamicObjects.updrafts.length; ui++) {
        const uo = dynamicObjects.updrafts[ui];
        for (let ri = 0; ri < 3; ri++) {
          const frac = (t * 0.78 + ri / 3) % 1.0;
          const fade = Math.sin(frac * Math.PI);
          const sc = uo.uwW * (0.55 + fade * 0.42);
          _tmpObj3D.position.set(uo.uwx + Math.sin(t * 3 + ri) * 0.12, uo.uwy + frac * uo.uwH, 0);
          _tmpObj3D.rotation.set(Math.PI * 0.5 + Math.sin(t * 2 + ri) * 0.12, 0, t * 2.1 + ri);
          _tmpObj3D.scale.set(sc, sc, Math.max(0.01, fade));
          _tmpObj3D.updateMatrix();
          rIM.setMatrixAt(ui * 3 + ri, _tmpObj3D.matrix);
        }
      }
      rIM.instanceMatrix.needsUpdate = true;
    }
    // v59 + v1.0.76: Reactive 3D wind-fan rotors (2.15x RPM surge + air-thrust shimmer when player/rival rides thermal)
    if (dynamicObjects.updraftFans && dynamicObjects.updraftFans.length > 0) {
      const rvFan = dynamicObjects.rival;
      const fanLerp = 1 - Math.exp(-8 * dt);
      for (let fi = 0; fi < dynamicObjects.updraftFans.length; fi++) {
        const fan = dynamicObjects.updraftFans[fi];
        const uo = dynamicObjects.updrafts ? dynamicObjects.updrafts[fi] : null;
        let occupied = false;
        if (uo && uo.data) {
          const ud = uo.data;
          const udCenterX = ud.x + ud.w * 0.5;
          const halfW = ud.w * 0.5 + 18;
          if (player.inUpdraft && Math.abs(player.x - udCenterX) <= halfW) occupied = true;
          else if (rvFan && !rvFan.grounded && Math.abs(rvFan.x - udCenterX) <= halfW && rvFan.y <= ud.y + 12 && rvFan.y >= ud.y - ud.h - 24) occupied = true;
        }
        fan.boostSpin = (fan.boostSpin || 0) + ((occupied ? 1 : 0) - (fan.boostSpin || 0)) * fanLerp;
        fan.rotor.rotation.y += dt * (18.0 + fan.boostSpin * 20.7);
        if (fan.baseY !== undefined) {
          fan.group.position.y = fan.baseY + Math.sin(t * 36.0 + fi) * 0.018 * fan.boostSpin;
        }
      }
    }
    if (dynamicObjects.updraftParticlesIM && dynamicObjects.updrafts.length > 0) {
      const pIM = dynamicObjects.updraftParticlesIM;
      for (let ui = 0; ui < dynamicObjects.updrafts.length; ui++) {
        const uo = dynamicObjects.updrafts[ui];
        const mCount = uo.motesPer || 18;
        for (let mi = 0; mi < mCount; mi++) {
          const frac = (t * (1.25 + (mi % 4) * 0.22) + mi / mCount) % 1.0;
          const ang = mi * 2.1 + t * 3.6 + frac * 5.2;
          const rad = uo.uwW * (0.10 + (mi % 5) * 0.085) * (0.75 + frac * 0.45);
          const sc = Math.sin(frac * Math.PI) * (0.7 + (mi % 3) * 0.35);
          _tmpObj3D.position.set(
            uo.uwx + Math.cos(ang) * rad,
            uo.uwy + 0.18 + frac * uo.uwH,
            Math.sin(ang) * rad * 0.55
          );
          _tmpObj3D.rotation.set(t * 5 + mi, ang, t * 4);
          _tmpObj3D.scale.set(sc * 0.75, sc * 1.9, sc * 0.75);
          _tmpObj3D.updateMatrix();
          pIM.setMatrixAt(ui * mCount + mi, _tmpObj3D.matrix);
        }
      }
      pIM.instanceMatrix.needsUpdate = true;
    }
    // v64 + v1.0.76: Proximity-Resonant Golden Acorn Beacon & Leg-2 Victory-Gust Burrow Finish Arch
    if (dynamicObjects.acornHalo) {
      dynamicObjects.acornHalo.visible = !player.hasAcorn;
      if (!player.hasAcorn) {
        const hPos = dynamicObjects.acornHalo.position;
        const pwx = toWX(player.x);
        const pwy = toWY(player.y, activeLevel.height);
        const prox = Math.max(0, 1 - Math.hypot(pwx - hPos.x, pwy - hPos.y) / 8.0);
        const sp = (dynamicObjects.acornHalo.userData.spinPhase || 0) + dt * (1.0 + prox * 1.15);
        dynamicObjects.acornHalo.userData.spinPhase = sp;
        dynamicObjects.acornHalo.rotation.z = sp * 2.1;
        dynamicObjects.acornHalo.rotation.y = sp * 1.3;
        if (dynamicObjects.acornHalo.userData && dynamicObjects.acornHalo.userData.innerRing) {
          dynamicObjects.acornHalo.userData.innerRing.rotation.z = -sp * 3.1;
          dynamicObjects.acornHalo.userData.innerRing.rotation.x = Math.PI * 0.42 + Math.sin(sp * 2.2) * (0.18 + prox * 0.12);
        }
        const hPulse = 1.0 + prox * 0.10 + Math.sin(t * (4.2 + prox * 2.8)) * (0.08 + prox * 0.06);
        dynamicObjects.acornHalo.scale.setScalar(hPulse);
      }
    }
    if (dynamicObjects.burrowPennants && dynamicObjects.burrowPennants.length) {
      const homeSprint = Boolean(player.hasAcorn && activeLevel.id !== 'home');
      // v1.0.92: Burrow Finish-Line Arch proximity fanfare surge & warm golden beacon on Acorn return
      let burrowProx = 0;
      if (homeSprint && deliveryHole) {
        const bDistW = Math.hypot(toWX(player.x) - toWX(deliveryHole.x), toWY(player.y, activeLevel.height) - toWY(deliveryHole.y, activeLevel.height));
        burrowProx = bDistW < 5.5 ? (1.0 - bDistW / 5.5) : 0;
        if (dynamicObjects.burrowLight) {
          dynamicObjects.burrowLight.intensity = 1.6 + burrowProx * 1.45 + Math.sin(t * 7.5) * 0.22 * burrowProx;
        }
        if (burrowProx > 0.15 && Math.random() < dt * (5 + burrowProx * 11)) {
          spawnBurst(toWX(deliveryHole.x) + (Math.random() - 0.5) * 1.9, toWY(deliveryHole.y, activeLevel.height) + 0.4 + Math.random() * 1.5, 0xfde047, 1, 1.2, { additive: true, grav: -1.4, scale0: 0.44, scaleEnd: 0.04, life: 0.42 });
        }
      }
      const gustSpeed = homeSprint ? (1.60 + burrowProx * 1.15) : 1.0;
      const gustAmp = homeSprint ? (1.45 + burrowProx * 0.65) : 1.0;
      for (let pi = 0; pi < dynamicObjects.burrowPennants.length; pi++) {
        const bp = dynamicObjects.burrowPennants[pi];
        bp.wavePhase = (bp.wavePhase !== undefined ? bp.wavePhase : bp.phase) + dt * (bp.isBunting ? 4.2 : 3.6) * gustSpeed;
        if (bp.isBunting) {
          bp.pivot.rotation.x = Math.sin(bp.wavePhase) * 0.22 * gustAmp;
          bp.pivot.rotation.z = Math.cos(bp.wavePhase * 0.67) * 0.08 * gustAmp;
        } else {
          bp.pivot.rotation.y = Math.sin(bp.wavePhase) * 0.24 * gustAmp;
          bp.pivot.rotation.z = Math.sin(bp.wavePhase * 0.67) * 0.06 * gustAmp;
        }
      }
    }
    // v56: Full 15-Joint Articulated Animation for 3D AI Rival Racer NPC
    if (dynamicObjects.rival && dynamicObjects.rival.mesh) {
      const rv = dynamicObjects.rival;
      const absRv = Math.abs(rv.vx);
      const spdNorm = Math.min(1, absRv / 260);
      if (rv.grounded && absRv > 18) rv.runPhase += absRv * dt * 0.064;
      const rvBob = rv.rolling > 0 ? 0.04 : (rv.grounded && absRv > 18 ? Math.abs(Math.sin(rv.runPhase)) * 0.11 : Math.sin(t * 3.0) * 0.03);
      rv.mesh.position.set(toWX(rv.x), toWY(rv.y, activeLevel.height) + rvBob, -0.42);
      const targetYaw = rv.facing >= 0 ? Math.PI * 0.42 : -Math.PI * 0.42;
      rv.mesh.rotation.y += (targetYaw - rv.mesh.rotation.y) * Math.min(1, dt * 13);

      const rvCountdownCrouch = !!(raceCountdown && raceCountdown.active);
      if (rv.rollPivot) {
        rv.rollPivot.rotation.x = rvCountdownCrouch
          ? 0.24 + Math.sin(t * 14) * 0.03
          : (rv.rolling > 0 ? rv.rollAngle : (rv.grounded ? Math.min(0.18, absRv * 0.0005) : Math.max(-0.22, Math.min(0.22, -rv.vy * 0.0003))));
      }
      if (rv.model) {
        const stretch = rvCountdownCrouch
          ? (0.87 + Math.sin(t * 12) * 0.02)
          : (rv.rolling > 0 ? 0.92 : (rv.grounded ? (1 + Math.sin(rv.runPhase * 2) * 0.04) : (rv.vy < 0 ? 1.13 : 0.91)));
        rv.model.scale.set(0.94 / Math.sqrt(stretch), 0.94 * stretch, 0.94 / Math.sqrt(stretch));
      }
      // v72: Full 15-joint Rival articulation (head/spine lean, victory cheer, boost ribbon flutter)
      const rj = rv.joints;
      if (rj) {
        const rvCelebrate = Boolean(rv.finished);
        // v1.0.96: Rival 15-joint Fast-Fall Dive Tuck & Wall-Kick Flair articulation
        const rvFastFallW = (!rvCelebrate && !rvCountdownCrouch && rv.rolling <= 0 && rv.fastFalling) ? 1.0 : 0.0;
        const rvWallKickPose = (!rvCelebrate && !rvCountdownCrouch && rv.rolling <= 0 && rv.wallKickCd > 0.16) ? 1.0 : 0.0;
        const stride = (rvCountdownCrouch || rvCelebrate) ? 0 : (rv.grounded ? Math.sin(rv.runPhase) * 0.72 * spdNorm : 0.45);
        if (rj.spine) {
          rj.spine.rotation.x = rvCountdownCrouch ? 0.22 : (rvCelebrate ? Math.sin(t * 7.5) * 0.06 : (rvFastFallW ? 0.34 : (rvWallKickPose ? -0.14 : spdNorm * 0.16)));
        }
        if (rj.head) {
          rj.head.rotation.x = rvCountdownCrouch ? -0.18 : (rvCelebrate ? -0.12 + Math.sin(t * 9.0) * 0.10 : (rvFastFallW ? 0.24 : (rv.grounded ? -spdNorm * 0.08 : Math.max(-0.22, Math.min(0.18, rv.vy * 0.00035)))));
        }
        if (rj.hipL) rj.hipL.rotation.x = rvCountdownCrouch ? -0.42 : (rvCelebrate ? Math.sin(t * 8.0) * 0.16 : (rvFastFallW ? -0.38 : (rvWallKickPose ? -0.78 : stride)));
        if (rj.hipR) rj.hipR.rotation.x = rvCountdownCrouch ? 0.28 : (rvCelebrate ? -Math.sin(t * 8.0) * 0.16 : (rvFastFallW ? -0.38 : (rvWallKickPose ? 0.56 : -stride)));
        if (rj.kneeL) rj.kneeL.rotation.x = rvCountdownCrouch ? 0.52 : (rvFastFallW ? 0.62 : (rvWallKickPose ? 0.92 : Math.max(0, -stride * 0.85)));
        if (rj.kneeR) rj.kneeR.rotation.x = rvCountdownCrouch ? 0.45 : (rvFastFallW ? 0.62 : (rvWallKickPose ? 0.28 : Math.max(0, stride * 0.85)));
        const rvBoostFlight = !rvCelebrate && !rvCountdownCrouch && rv.rolling <= 0 && rv.boostCd > 0.12;
        if (rvCelebrate) {
          const cheer = Math.sin(t * 10.0) * 0.28;
          if (rj.shoulderL) { rj.shoulderL.rotation.x = -2.45 + cheer; rj.shoulderL.rotation.z = 0.28; }
          if (rj.shoulderR) { rj.shoulderR.rotation.x = -2.45 - cheer; rj.shoulderR.rotation.z = -0.28; }
          if (rj.elbowL) rj.elbowL.rotation.x = -0.32;
          if (rj.elbowR) rj.elbowR.rotation.x = -0.32;
        } else if (rv.rolling > 0) {
          // v1.0.84: Clean tucked limbs during rival Roll-Dash
          if (rj.shoulderL) { rj.shoulderL.rotation.x = -0.72; rj.shoulderL.rotation.z = -0.12; }
          if (rj.shoulderR) { rj.shoulderR.rotation.x = -0.72; rj.shoulderR.rotation.z = 0.12; }
          if (rj.elbowL) rj.elbowL.rotation.x = -1.18;
          if (rj.elbowR) rj.elbowR.rotation.x = -1.18;
        } else if (rv.hasAcorn) {
          const rvCarryBob = Math.sin(rv.runPhase * 2) * 0.05 * spdNorm;
          if (rj.shoulderL) { rj.shoulderL.rotation.x = -1.04 + rvCarryBob; rj.shoulderL.rotation.z = -0.32; }
          if (rj.shoulderR) { rj.shoulderR.rotation.x = -1.04 + rvCarryBob; rj.shoulderR.rotation.z = 0.32; }
          if (rj.elbowL) rj.elbowL.rotation.x = -1.12;
          if (rj.elbowR) rj.elbowR.rotation.x = -1.12;
        } else if (rvBoostFlight) {
          // v1.0.84: Streamlined Boost-Dash flight pose through Wind-Jet Gates
          if (rj.shoulderL) { rj.shoulderL.rotation.x = 0.56; rj.shoulderL.rotation.z = 0.16; }
          if (rj.shoulderR) { rj.shoulderR.rotation.x = -1.96; rj.shoulderR.rotation.z = -0.16; }
          if (rj.elbowL) rj.elbowL.rotation.x = -0.36;
          if (rj.elbowR) rj.elbowR.rotation.x = -0.24;
        } else if (rvFastFallW) {
          // v1.0.96: Aerodynamic fast-fall dive arm sweep
          if (rj.shoulderL) { rj.shoulderL.rotation.x = 0.48; rj.shoulderL.rotation.z = 0.22; }
          if (rj.shoulderR) { rj.shoulderR.rotation.x = 0.48; rj.shoulderR.rotation.z = -0.22; }
          if (rj.elbowL) rj.elbowL.rotation.x = -0.28;
          if (rj.elbowR) rj.elbowR.rotation.x = -0.28;
        } else if (rvWallKickPose) {
          // v1.0.96: Expressive wall-kick balance arms
          if (rj.shoulderL) { rj.shoulderL.rotation.x = -1.48; rj.shoulderL.rotation.z = 0.34; }
          if (rj.shoulderR) { rj.shoulderR.rotation.x = 0.42; rj.shoulderR.rotation.z = -0.24; }
          if (rj.elbowL) rj.elbowL.rotation.x = -0.45;
          if (rj.elbowR) rj.elbowR.rotation.x = -0.45;
        } else {
          if (rj.shoulderL) { rj.shoulderL.rotation.x = -stride * 0.85; rj.shoulderL.rotation.z = 0.12; }
          if (rj.shoulderR) { rj.shoulderR.rotation.x = stride * 0.85; rj.shoulderR.rotation.z = -0.12; }
          if (rj.elbowL) rj.elbowL.rotation.x = -0.35 - Math.abs(stride) * 0.35;
          if (rj.elbowR) rj.elbowR.rotation.x = -0.35 - Math.abs(stride) * 0.35;
        }
        if (rv.acornMesh && rv.hasAcorn) {
          if (!rv.acornMesh.userData.baseCarryScale) rv.acornMesh.userData.baseCarryScale = rv.acornMesh.scale.x || 1.0;
          rv.acornMesh.scale.setScalar(rv.acornMesh.userData.baseCarryScale * (rv.rolling > 0 ? 0.52 : 1.0));
          rv.acornMesh.rotation.y = t * 1.4;
          rv._acornSparkleT = (rv._acornSparkleT || 0) - dt;
          if (rv._acornSparkleT <= 0 && (Math.abs(rv.vx) > 140 || !rv.grounded)) {
            rv._acornSparkleT = 0.28;
            spawnBurst(toWX(rv.x), toWY(rv.y - 24, activeLevel.height) + 0.12, 0xfde047, 1, 0.78, { additive: true, grav: -0.5, scale0: 0.38, scaleEnd: 0.04, life: 0.30 });
          }
        }
        const earBounce = rvCountdownCrouch ? -0.26 : ((rvBoostFlight || rvFastFallW) ? -0.44 : (rvCelebrate ? Math.abs(Math.sin(t * 9.0)) * 0.18 : (rv.grounded ? Math.sin(rv.runPhase * 2) * 0.12 * spdNorm : Math.max(-0.28, Math.min(0.28, rv.vy * 0.0005)))));
        if (rj.earL) rj.earL.rotation.x = -0.10 + earBounce;
        if (rj.earR) rj.earR.rotation.x = -0.10 + ((rvCountdownCrouch || rvBoostFlight || rvFastFallW) ? earBounce : -earBounce * 0.8);
        if (rj.tail) rj.tail.rotation.y = (rvBoostFlight || rvFastFallW) ? (Math.sin(t * 16.0) * 0.08) : (Math.sin(t * (4.5 + (rvCelebrate ? 6.5 : spdNorm * 6))) * (rvCelebrate ? 0.45 : 0.32));
        const rvTurbo = (rv.boostCd > 0 || rv.rolling > 0 || rvFastFallW) ? 1.0 : 0.0;
        const rvRibBase = -0.15 - spdNorm * 0.55 - rvTurbo * 0.38;
        const rvRibFreq = 14 + rvTurbo * 10;
        const rvRibAmp = 0.18 + rvTurbo * 0.09;
        if (rj.rivalRibbonL) rj.rivalRibbonL.rotation.x = rvRibBase + Math.sin(t * rvRibFreq) * rvRibAmp;
        if (rj.rivalRibbonR) rj.rivalRibbonR.rotation.x = rvRibBase + Math.cos(t * rvRibFreq + 0.8) * rvRibAmp;
        // v1.1.4: Expressive Rival 2.5D Eye Blink + Thrill Wide-Eye + Victory Squint
        if (rj.eyeL || rj.eyeR) {
          if (typeof rv._blinkCd !== 'number') rv._blinkCd = 2.2 + Math.random() * 2.0;
          rv._blinkCd -= dt;
          if (rv._blinkCd <= -0.13) rv._blinkCd = 2.4 + Math.random() * 2.8;
          const rvBlinkY = rv._blinkCd < 0 ? (1.0 - Math.sin((-rv._blinkCd / 0.13) * Math.PI) * 0.88) : 1.0;
          const rvEyeY = rvCelebrate
            ? Math.min(rvBlinkY, 0.68)
            : ((rvBoostFlight || rvFastFallW || rvWallKickPose) && rvBlinkY > 0.7 ? rvBlinkY * 1.12 : rvBlinkY);
          if (rj.eyeL) rj.eyeL.scale.set(1, rvEyeY, 1);
          if (rj.eyeR) rj.eyeR.scale.set(1, rvEyeY, 1);
        }
      }
      // v72 + v1.1.4: Ground-projected rival contact shadow (skips collapsed/non-solid bridges, height opacity fade & roll stretch)
      if (rv.shadowMesh) {
        let shadowFloorY = null;
        for (let pi = 0; pi < cachedPlatforms.length; pi++) {
          const p = cachedPlatforms[pi];
          if (p.collapsed || p.solid === false) continue;
          if (rv.x >= p.x - 10 && rv.x <= p.x + p.w + 10 && p.y >= rv.y - 6) {
            if (shadowFloorY === null || p.y < shadowFloorY) shadowFloorY = p.y;
          }
        }
        if (shadowFloorY !== null) {
          const hGap = Math.max(0, shadowFloorY - rv.y);
          const sScale = Math.max(0.32, 1.0 - hGap / 260);
          rv.shadowMesh.visible = true;
          rv.shadowMesh.position.set(toWX(rv.x), toWY(shadowFloorY, activeLevel.height) + 0.026, -0.42);
          rv.shadowMesh.scale.set(sScale * (rv.rolling > 0 ? 1.12 : 1.0), sScale, 1);
          if (rv.shadowMesh.material) rv.shadowMesh.material.opacity = Math.max(0.08, 0.44 - hGap * 0.0014);
        } else {
          rv.shadowMesh.visible = false;
        }
      }
      if (rv.marker) {
        rv.marker.rotation.y = t * 3.0;
        rv.marker.position.y = 1.78 + Math.sin(t * 4.5) * 0.08;
      }
    }
    // v65: Dirty-checked Jump Hold Power Bar (zero per-frame getElementById or redundant style writes)
    const jPct = Math.round(Math.max(0, Math.min(1, player.jumpMeterVal || 0)) * 100);
    if (HUD_DOM._state.jPct !== jPct) {
      HUD_DOM._state.jPct = jPct;
      const jFill = HUD_DOM.get('jump-meter-fill');
      if (jFill) jFill.style.height = jPct + '%';
      const jMax = jPct >= 95;
      if (HUD_DOM._state.jMax !== jMax) {
        HUD_DOM._state.jMax = jMax;
        const jMeter = HUD_DOM.get('jump-meter');
        if (jMeter) jMeter.classList.toggle('max-charge', jMax);
      }
    }
    if (dynamicObjects.boostRings.length > 0) {
      const pWxB = toWX(player.x), pWyB = toWY(player.y - 24, activeLevel.height);
      const rvB = dynamicObjects.rival;
      const rWxB = rvB ? toWX(rvB.x) : 9999, rWyB = rvB ? toWY(rvB.y - 24, activeLevel.height) : 9999;
      for (let bi = 0; bi < dynamicObjects.boostRings.length; bi++) {
        const bo = dynamicObjects.boostRings[bi];
        if (!bo.mesh) continue;
        // v1.0.84: Proximity readiness spool-up when either racer approaches within 4.2 world units
        const dBoost = Math.min(Math.hypot(pWxB - bo.wx, pWyB - bo.wy), Math.hypot(rWxB - bo.wx, rWyB - bo.wy));
        const bProx = Math.max(0, Math.min(1, 1.0 - dBoost / 4.2));
        const hoverY = bo.wy + Math.sin(t * 2.5 + bo.phase) * 0.10;
        const sc = 1.0 + bProx * 0.07 + Math.sin(bo.pop * Math.PI) * 0.32;
        bo.mesh.position.set(bo.wx, hoverY, 0);
        bo.mesh.scale.setScalar(sc);
        if (bo.innerMesh) bo.innerMesh.rotation.x = t * (2.2 + bProx * 3.2 + bo.pop * 5.0) + bo.phase;
        if (bo.chevrons) {
          const chevRate = 1.8 + bProx * 1.4 + bo.pop * 1.8;
          for (let ci = 0; ci < bo.chevrons.length; ci++) {
            const p = ((t * chevRate + bo.phase + ci * 0.5) % 1.0);
            bo.chevrons[ci].position.x = -0.34 + p * 0.72;
            const cSc = (0.65 + Math.sin(p * Math.PI) * 0.45) * (1.0 + bProx * 0.14 + bo.pop * 0.25);
            bo.chevrons[ci].scale.setScalar(cSc);
          }
        }
        // v1.1.8: Proximity cyan-cobalt wind-jet intake shimmer when a racer closes within 2.7u
        if (bProx > 0.35 && Math.random() < dt * (2.5 + bProx * 5.0)) {
          const angI = Math.random() * Math.PI * 2;
          spawnBurst(
            bo.wx + Math.cos(angI) * 0.46,
            hoverY + Math.sin(angI) * 0.46,
            Math.random() < 0.65 ? 0x38bdf8 : 0xe0f2fe,
            1, 1.05, { additive: true, grav: -0.4, scale0: 0.42, scaleEnd: 0.04, life: 0.30 }
          );
        }
      }
    }
    if (dynamicObjects.starfieldIM && dynamicObjects.starfieldIM.visible && dynamicObjects.stars.length > 0) {
      const sIM = dynamicObjects.starfieldIM;
      for (let si = 0; si < dynamicObjects.stars.length; si++) {
        const st = dynamicObjects.stars[si];
        const tw = 0.55 + 0.55 * (0.5 + 0.5 * Math.sin(t * st.speed + st.phase));
        _tmpObj3D.position.set(st.x, st.y, st.z);
        _tmpObj3D.rotation.set(0, 0, Math.PI * 0.25 + t * 0.25);
        _tmpObj3D.scale.setScalar(st.baseSc * tw);
        _tmpObj3D.updateMatrix();
        sIM.setMatrixAt(si, _tmpObj3D.matrix);
      }
      sIM.instanceMatrix.needsUpdate = true;
    }
    if (dynamicObjects.dandelionIM && dynamicObjects.dandelions.length > 0) {
      const dIM = dynamicObjects.dandelionIM;
      const maxDX = activeLevel.width * SCALE + 5;
      for (let i = 0; i < dynamicObjects.dandelions.length; i++) {
        const dn = dynamicObjects.dandelions[i];
        dn.x += dt * dn.vx;
        if (dn.x > maxDX) dn.x = -3;
        const bobY = dn.baseY + Math.sin(t * 1.15 + dn.phase) * 0.34 + Math.cos(t * 0.65 + dn.phase * 1.7) * 0.16;
        _tmpObj3D.position.set(dn.x, bobY, dn.z);
        _tmpObj3D.rotation.set(t * 0.45 + dn.phase, t * 0.6 + dn.phase, 0);
        _tmpObj3D.scale.setScalar(dn.sc);
        _tmpObj3D.updateMatrix();
        dIM.setMatrixAt(i, _tmpObj3D.matrix);
      }
      dIM.instanceMatrix.needsUpdate = true;
    }

    // v21 Smooth cinema camera with directional look-ahead, tall-mobile vertical deadzone & dual-axis micro-shake
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const isTallMobile = aspect < 0.85;
    const vxNorm = Math.min(1.25, Math.abs(player.vx) / 315);
    const lookScale = isTallMobile ? 0.72 : 1.0;
    const boostCamBonus = (player.boostTrailTimer || 0) > 0 ? 0.55 : 0;
    const lookTarget = player.facing * (0.70 + vxNorm * 1.45 + boostCamBonus) * lookScale;
    player.camLookX += (lookTarget - player.camLookX) * (1 - Math.exp(-4.6 * dt));
    // v1.0.87: Grounded Down-Peek camera pan for previewing lower ledges & pits
    const peekTargetY = (!raceCountdown.active && keys.down && player.grounded && Math.abs(player.vx) < 25) ? -1.65 : 0;
    player.camPeekY = (player.camPeekY || 0) + (peekTargetY - (player.camPeekY || 0)) * (1 - Math.exp(-5.5 * dt));

    player.camShake *= Math.exp(-16 * dt);
    const shakeAmp = player.camShake > 0.003 ? player.camShake : 0;
    const shakeX = shakeAmp ? (Math.sin(t * 63.7) * 0.65 + Math.cos(t * 91.3) * 0.35) * shakeAmp * 0.55 : 0;
    const shakeY = shakeAmp ? (Math.cos(t * 54.1) * 0.70 + Math.sin(t * 87.9) * 0.30) * shakeAmp : 0;

    const deadzoneY = isTallMobile ? 82 : 64;
    if (player.grounded) {
      player.camAnchorY += (renderPxY - player.camAnchorY) * (1 - Math.exp(-8.5 * dt));
    } else if (Math.abs(renderPxY - player.camAnchorY) > deadzoneY) {
      const over = renderPxY - player.camAnchorY - Math.sign(renderPxY - player.camAnchorY) * deadzoneY;
      player.camAnchorY += over * (1 - Math.exp(-6.5 * dt));
    }

    const isMenuView = gameScreen === 'menu';
    const menuPanX = isMenuView ? (Math.sin(t * 0.24) * 5.2 + 3.2) : 0;
    const menuPanY = isMenuView ? (Math.cos(t * 0.18) * 0.45 + 0.55) : 0;
    const camTargetX = isMenuView ? (targetX + menuPanX) : (targetX + player.camLookX + shakeX);
    const camTargetY = (toWY(player.camAnchorY, activeLevel.height) + (isTallMobile ? 2.55 : 2.25)) + (isMenuView ? menuPanY : (shakeY + player.camPeekY));
    const desiredZ = isMenuView ? (isTallMobile ? 22.0 : 17.5) : (isTallMobile ? 21.2 : (aspect < 1.15 ? 18.2 : 16.2));
    const desiredFov = isMenuView ? 44.0 : ((player.boostTrailTimer || 0) > 0 ? 48.6 : (player.rolling > 0 ? 47.4 : (43.6 + vxNorm * 1.8)));
    if (Math.abs(gameCamera.fov - desiredFov) > 0.03) {
      gameCamera.fov += (desiredFov - gameCamera.fov) * (1 - Math.exp(-7.5 * dt));
      gameCamera.updateProjectionMatrix();
    }
    gameCamera.position.x = smoothDamp(gameCamera.position.x, camTargetX, player, 'camVelX', isMenuView ? 0.55 : 0.16, dt);
    gameCamera.position.y = smoothDamp(gameCamera.position.y, camTargetY, player, 'camVelY', isMenuView ? 0.55 : 0.22, dt);
    gameCamera.position.z = smoothDamp(gameCamera.position.z, desiredZ, player, 'camVelZ', isMenuView ? 0.55 : 0.22, dt);
    gameCamera.lookAt(gameCamera.position.x - (isMenuView ? 0 : shakeX * 0.4), gameCamera.position.y - 0.62, 0);

    // Update projected 3D->2D floating combo popups + HUD timer + dirty-gated quest UI
    updatePopups(dt);
    uiSyncTimer += dt;
    if (uiSyncTimer > 0.10) {
      uiSyncTimer = 0;
      const tStr = formatTime(levelTime);
      if (tStr !== lastTimerStr) {
        lastTimerStr = tStr;
        const tEl = HUD_DOM.get('timer-num');
        if (tEl) tEl.textContent = tStr;
      }
      if (questDirty) {
        questDirty = false;
        updateQuestUI();
      }
    }

    if (!webglContextLost) renderer.render(gameScene, gameCamera);
  } else {
    studioPivot.rotation.y += dt * 0.7 * shaderState.spin;
    orbitControls.update();
    if (!webglContextLost) renderer.render(studioScene, studioCamera);
  }
}

// =========================================================================
// 12. BOOTSTRAP
// =========================================================================
function updateLoadingProgress(pct, statusText) {
  const bar = document.getElementById('loading-bar-fill');
  const pctEl = document.getElementById('loading-pct');
  const stEl = document.getElementById('loading-status');
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  if (bar) bar.style.width = clamped + '%';
  if (pctEl) pctEl.textContent = clamped + '%';
  if (stEl && statusText) stEl.textContent = statusText;
}

function renderMainMenuStages() {
  const grid = document.getElementById('mm-stage-grid');
  const totalEl = document.getElementById('mm-total-stars');
  const playLbl = document.getElementById('mm-play-label');
  if (!grid) return;
  const recs = loadRecords();
  let totalStars = 0;
  let maxStars = 0;
  let hasAnyRecord = false;
  const starSvgFilled = '<svg viewBox="0 0 24 24" fill="#f59e0b" stroke="#b45309" stroke-width="1.6"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';
  const starSvgEmpty = '<svg viewBox="0 0 24 24" fill="none" stroke="#cbd5e1" stroke-width="1.8"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>';

  grid.innerHTML = '';
  const levelList = Object.values(LEVELS);
  for (let i = 0; i < levelList.length; i++) {
    const lvl = levelList[i];
    const rec = recs[lvl.id];
    const stars = rec ? (rec.stars || 0) : 0;
    if (lvl.id !== 'home') {
      totalStars += stars;
      maxStars += 3;
    }
    if (rec) hasAnyRecord = true;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mm-stage-card' + (lvl.id === currentLevelId ? ' active' : '');
    btn.dataset.lvl = lvl.id;
    const starsHtml = lvl.id === 'home'
      ? '<span class="mm-stage-best">Sandbox</span>'
      : `<span class="mm-stage-stars">${starSvgFilled.repeat(stars)}${starSvgEmpty.repeat(Math.max(0, 3 - stars))}</span>`;
    const bestHtml = rec && typeof rec.bestTime === 'number'
      ? `Best ${formatTime(rec.bestTime)}`
      : (lvl.id === 'home' ? 'Practice Meadow' : 'Not Cleared');
    btn.innerHTML = `
      <div class="mm-stage-top">
        <span class="mm-stage-num">${lvl.name}</span>
        ${starsHtml}
      </div>
      <div class="mm-stage-name">${lvl.theme}</div>
      <div class="mm-stage-best">${bestHtml}</div>
    `;
    btn.addEventListener('click', () => {
      ensureAudio();
      startRaceFromMenu(lvl.id);
    });
    grid.appendChild(btn);
  }
  if (totalEl) totalEl.textContent = `${totalStars} / ${maxStars} Stars`;
  if (playLbl) playLbl.textContent = hasAnyRecord ? 'Continue Race' : 'Play Race';
}

function setGameScreen(screen) {
  gameScreen = screen;
  document.body.dataset.screen = screen;
  keys.left = false;
  keys.right = false;
  keys.up = false;
  keys.down = false;
  if (screen === 'menu') {
    resetRaceCountdown();
    if (appMode !== 'play') setAppMode('play');
    const vm = document.getElementById('victory-modal');
    if (vm) { vm.classList.remove('open'); vm.classList.remove('show'); }
    renderMainMenuStages();
    const heroBtns = document.querySelectorAll('#mm-hero-grid .mm-hero-btn');
    heroBtns.forEach((b) => b.classList.toggle('active', b.dataset.hero === selectedHeroId));
  }
}

function startRaceFromMenu(levelId) {
  const targetId = levelId || currentLevelId || 'tutorial-01';
  const sel = document.getElementById('level-select');
  if (sel) sel.value = targetId;
  setGameScreen('play');
  loadLevel(targetId);
  localStorage.setItem('animalia_last_stage', targetId);
}

function initMainMenuControls() {
  const heroBtns = Array.from(document.querySelectorAll('#mm-hero-grid .mm-hero-btn'));
  heroBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const heroId = btn.dataset.hero;
      if (!heroId || heroId === selectedHeroId) return;
      selectedHeroId = heroId;
      localStorage.setItem('animalia_hero', heroId);
      heroBtns.forEach((b) => b.classList.toggle('active', b.dataset.hero === heroId));
      loadLevel(currentLevelId);
    });
  });

  const playBtn = document.getElementById('btn-mm-play');
  if (playBtn) {
    playBtn.addEventListener('click', () => {
      ensureAudio();
      startRaceFromMenu(currentLevelId);
    });
  }

  const settingsBtn = document.getElementById('btn-mm-settings');
  if (settingsBtn) {
    settingsBtn.addEventListener('click', () => {
      const openBtn = document.getElementById('btn-game-menu');
      if (openBtn) openBtn.click();
    });
  }

  // v59: Meadow Shop UI Controller
  const shopModal = document.getElementById('shop-modal');
  const shopGrid = document.getElementById('shop-items-grid');
  const shopBalEl = document.getElementById('shop-coin-balance');
  const shopTabs = Array.from(document.querySelectorAll('#shop-tabs .shop-tab'));
  let activeShopCat = 'bands';

  function renderShopItems() {
    if (!shopGrid) return;
    if (shopBalEl) shopBalEl.textContent = String(acornCoins);
    const items = SHOP_CATALOG.filter((it) => it.cat === activeShopCat);
    shopGrid.innerHTML = '';
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const owned = shopState.owned.includes(it.id);
      const equipped = (it.cat === 'bands' && shopState.equippedBand === it.id)
        || (it.cat === 'trails' && shopState.equippedTrail === it.id)
        || (it.cat === 'gear' && owned);
      const swatchBg = it.primary ? `linear-gradient(135deg, ${it.primary} 55%, ${it.accent} 100%)` : (it.hex || '#f59e0b');
      const card = document.createElement('div');
      card.className = 'shop-item-card' + (equipped ? ' equipped' : '');
      const btnText = equipped ? (it.cat === 'gear' ? 'Active' : 'Equipped') : (owned ? 'Equip' : `Buy (${it.price} Coins)`);
      const btnCls = 'shop-buy-btn' + (equipped ? ' equipped' : (owned ? ' owned' : ''));
      const canAfford = owned || acornCoins >= it.price;
      card.innerHTML = `
        <div>
          <div class="shop-item-top">
            <span class="shop-swatch" style="background:${swatchBg}"></span>
            <span class="shop-item-name">${it.name}</span>
          </div>
          <div class="shop-item-desc">${it.desc}</div>
        </div>
        <button type="button" class="${btnCls}" ${!canAfford && !equipped ? 'disabled' : ''}>${btnText}</button>
      `;
      const btn = card.querySelector('button');
      btn.addEventListener('click', () => {
        ensureAudio();
        if (!owned) {
          if (acornCoins < it.price) return;
          acornCoins -= it.price;
          shopState.owned.push(it.id);
          playTone(587, 0.10, 'triangle', 880, 0.20);
        } else {
          playTone(520, 0.08, 'sine', 660, 0.14);
        }
        if (it.cat === 'bands') {
          shopState.equippedBand = it.id;
          mountPlayerHero();
        } else if (it.cat === 'trails') {
          shopState.equippedTrail = it.id;
        }
        saveShopState();
        updateQuestUI();
        renderShopItems();
      });
      shopGrid.appendChild(card);
    }
  }

  function openShopModal() {
    if (!shopModal) return;
    renderShopItems();
    shopModal.classList.add('open');
  }
  function closeShopModal() {
    if (shopModal) shopModal.classList.remove('open');
  }

  shopTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      activeShopCat = tab.dataset.cat || 'bands';
      shopTabs.forEach((t) => t.classList.toggle('active', t === tab));
      renderShopItems();
    });
  });

  const mmShopBtn = document.getElementById('btn-mm-shop');
  const menuShopBtn = document.getElementById('btn-menu-shop');
  const coinPill = document.getElementById('coin-pill');
  const closeShopBtn = document.getElementById('btn-shop-close');
  if (mmShopBtn) mmShopBtn.addEventListener('click', openShopModal);
  if (menuShopBtn) menuShopBtn.addEventListener('click', () => {
    const gm = document.getElementById('game-menu-modal');
    if (gm) gm.classList.remove('open');
    openShopModal();
  });
  if (coinPill) coinPill.addEventListener('click', () => { if (gameScreen === 'play') openShopModal(); });
  if (closeShopBtn) closeShopBtn.addEventListener('click', closeShopModal);
  if (shopModal) shopModal.addEventListener('click', (e) => { if (e.target === shopModal) closeShopModal(); });
}

window.onload = async () => {
  handleResize();
  setGameScreen('loading');
  const savedHero = localStorage.getItem('animalia_hero');
  if (savedHero && ['hamster', 'fox', 'bunny', 'cat'].includes(savedHero)) {
    selectedHeroId = savedHero;
  }
  const savedStage = localStorage.getItem('animalia_last_stage');
  const initialStage = (savedStage && LEVELS[savedStage]) ? savedStage : 'tutorial-01';

  await loadAllScultaModels(updateLoadingProgress);
  updateLoadingProgress(88, 'Building live 3D meadow...');
  buildStudioCardDeck();
  renderContextBar();
  initMainMenuControls();
  loadLevel(initialStage);
  updateLoadingProgress(96, 'Warming up cel-shaded shaders...');
  if (!webglContextLost) renderer.render(gameScene, gameCamera);
  updateLoadingProgress(100, 'Ready to race!');
  requestAnimationFrame(animate);

  setTimeout(() => {
    const ld = document.getElementById('loading-screen');
    setGameScreen('menu');
    if (ld) {
      ld.classList.add('fade-out');
      setTimeout(() => { ld.style.display = 'none'; }, 480);
    }
  }, 260);
};



// v24: Real-Game Menu Modal + Graphics Resolution Scale + Live Options
(function initGameMenu() {
  const modal = document.getElementById('game-menu-modal');
  const openBtn = document.getElementById('btn-game-menu');
  const closeBtn = document.getElementById('btn-menu-close');
  const resumeBtn = document.getElementById('btn-menu-resume');
  const mainMenuBtn = document.getElementById('btn-menu-main');
  const restartBtn = document.getElementById('btn-menu-restart');
  const resValEl = document.getElementById('menu-res-val');
  const resBtns = Array.from(document.querySelectorAll('.menu-seg-btn'));
  const optParticles = document.getElementById('menu-opt-particles');
  const optSfx = document.getElementById('menu-opt-sfx');
  const optSky = document.getElementById('menu-opt-sky');
  const optShaman = document.getElementById('menu-opt-shaman');
  const stageBtns = Array.from(document.querySelectorAll('.menu-stage-btn'));
  if (!modal || !openBtn) return;

  const RES_LABELS = { '0.65': 'Low 0.65×', '1': 'Med 1.0×', '1.0': 'Med 1.0×', '1.25': 'High 1.25×', '1.5': 'Ultra 1.5×' };
  let particlesOn = localStorage.getItem('animalia_particles') !== '0';

  function applyResScale(scale) {
    const num = Math.max(0.5, Math.min(2.0, parseFloat(scale) || 1.0));
    if (typeof renderer !== 'undefined' && renderer.setPixelRatio) {
      renderer.setPixelRatio(num);
      renderer.setSize(window.innerWidth, window.innerHeight);
    }
    localStorage.setItem('animalia_res_scale', String(num));
    if (resValEl) resValEl.textContent = RES_LABELS[String(num)] || (num.toFixed(2) + '×');
    for (const b of resBtns) {
      b.classList.toggle('active', Math.abs(parseFloat(b.dataset.res) - num) < 0.05);
    }
  }

  function applyParticlesVisibility() {
    if (typeof dynamicObjects !== 'undefined') {
      if (dynamicObjects.pollenPoints) dynamicObjects.pollenPoints.visible = particlesOn;
      if (dynamicObjects.butterfliesIM) dynamicObjects.butterfliesIM.visible = particlesOn;
      if (dynamicObjects.firefliesIM) {
        const m = (typeof shaderState !== 'undefined' && shaderState.skyMood) || 'day';
        dynamicObjects.firefliesIM.visible = particlesOn && (m === 'sunset' || m === 'twilight');
      }
    }
    if (optParticles) {
      optParticles.classList.toggle('active', particlesOn);
      const st = optParticles.querySelector('.menu-t-state');
      if (st) st.textContent = particlesOn ? 'On' : 'Off';
    }
  }

  function syncMenuState() {
    if (optSfx && typeof sfxMuted !== 'undefined') {
      optSfx.classList.toggle('active', !sfxMuted);
      const st = optSfx.querySelector('.menu-t-state');
      if (st) st.textContent = sfxMuted ? 'Off' : 'On';
    }
    if (optSky && typeof shaderState !== 'undefined') {
      const m = shaderState.skyMood || (shaderState.sunset ? 'sunset' : 'day');
      optSky.classList.toggle('active', m !== 'day');
      const st = optSky.querySelector('.menu-t-state');
      if (st) st.textContent = m === 'twilight' ? 'Twilight' : (m === 'sunset' ? 'Sunset' : 'Day');
    }
    if (optShaman && typeof shamanMode !== 'undefined') {
      optShaman.classList.toggle('active', !!shamanMode);
      const st = optShaman.querySelector('.menu-t-state');
      if (st) st.textContent = shamanMode ? 'On' : 'Off';
    }
    if (typeof activeLevel !== 'undefined' && activeLevel) {
      for (const sb of stageBtns) sb.classList.toggle('active', sb.dataset.lvl === activeLevel.id);
    }
    applyParticlesVisibility();
  }

  function openMenu() {
    syncMenuState();
    modal.classList.add('open');
  }
  function closeMenu() {
    modal.classList.remove('open');
  }

  openBtn.addEventListener('click', openMenu);
  if (closeBtn) closeBtn.addEventListener('click', closeMenu);
  if (resumeBtn) resumeBtn.addEventListener('click', closeMenu);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeMenu(); });

  for (const b of resBtns) {
    b.addEventListener('click', () => applyResScale(b.dataset.res));
  }

  if (optParticles) optParticles.addEventListener('click', () => {
    particlesOn = !particlesOn;
    localStorage.setItem('animalia_particles', particlesOn ? '1' : '0');
    applyParticlesVisibility();
  });

  if (optSfx) optSfx.addEventListener('click', () => {
    const muteBtn = document.getElementById('btn-mute');
    if (muteBtn) muteBtn.click();
    syncMenuState();
  });

  if (optSky) optSky.addEventListener('click', () => {
    const moods = ['day', 'sunset', 'twilight'];
    const cur = (typeof shaderState !== 'undefined' && shaderState.skyMood) || 'day';
    const next = moods[(moods.indexOf(cur) + 1) % moods.length];
    if (typeof shaderState !== 'undefined') {
      shaderState.skyMood = next;
      shaderState.sunset = (next === 'sunset');
      localStorage.setItem('animalia_sky_mood', next);
      applyNodeGraphParams();
    }
    syncMenuState();
  });

  if (optShaman) optShaman.addEventListener('click', () => {
    const shBtn = document.getElementById('btn-shaman');
    if (shBtn) shBtn.click();
    syncMenuState();
  });

  for (const sb of stageBtns) {
    sb.addEventListener('click', () => {
      const sel = document.getElementById('level-select');
      if (sel) sel.value = sb.dataset.lvl;
      loadLevel(sb.dataset.lvl);
      closeMenu();
    });
  }

  if (mainMenuBtn) mainMenuBtn.addEventListener('click', () => {
    closeMenu();
    setGameScreen('menu');
  });

  if (restartBtn) restartBtn.addEventListener('click', () => {
    const r = document.getElementById('btn-restart');
    if (r) r.click();
    closeMenu();
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (gameScreen === 'loading') return;
      if (modal.classList.contains('open')) closeMenu();
      else if (gameScreen === 'play') openMenu();
    }
  });

  const savedRes = localStorage.getItem('animalia_res_scale');
  if (savedRes) applyResScale(savedRes);
  else applyResScale(isMobileViewport() ? '1.0' : '1.25');
  setTimeout(applyParticlesVisibility, 200);
})();

// v1.0.61: Read-only WebGL & level telemetry helper (call window.__animaliaStats() in DevTools)
window.__animaliaStats = function () {
  const info = (typeof renderer !== 'undefined' && renderer.info) ? renderer.info : null;
  return {
    version: '1.2.0',
    level: activeLevelId,
    hero: selectedHeroId,
    drawCalls: info ? info.render.calls : 0,
    triangles: info ? info.render.triangles : 0,
    geometries: info ? info.memory.geometries : 0,
    textures: info ? info.memory.textures : 0,
    sharedGeos: SHARED_GEOS.size,
    vines: dynamicObjects.vines ? dynamicObjects.vines.length : 0,
    updrafts: dynamicObjects.updrafts ? dynamicObjects.updrafts.length : 0,
    updraftFans: dynamicObjects.updraftFans ? dynamicObjects.updraftFans.length : 0,
    coins: dynamicObjects.coins ? dynamicObjects.coins.length : 0,
    platforms: cachedPlatforms ? cachedPlatforms.length : 0
  };
};
