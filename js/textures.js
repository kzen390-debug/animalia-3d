'use strict';

// =========================================================================
// 0. CORE WEBGL RENDERER & SCENES (Initialized before procedural textures & lights)
// =========================================================================
const isMobileViewport = () => window.innerWidth <= 780;
const _isMobInit = isMobileViewport();

const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !_isMobInit, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, _isMobInit ? 1.15 : 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = _isMobInit ? THREE.BasicShadowMap : THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;

const gameScene = new THREE.Scene();
gameScene.fog = new THREE.FogExp2('#c6dceb', 0.0135);
const studioScene = new THREE.Scene();
studioScene.fog = new THREE.FogExp2('#d6e5f0', 0.014);

// =========================================================================
// 3B. PROCEDURAL NOISE PBR TEXTURE & BUMP GENERATOR (FBM + VORONOI)
// =========================================================================
function hash2(x, y, seed) {
  let n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}
function smoothNoise(x, y, seed, period) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm2D(u, v, freq, octaves, seed) {
  let val = 0, amp = 0.5, f = freq, norm = 0;
  for (let o = 0; o < octaves; o++) {
    val += amp * smoothNoise(u * f, v * f, seed + o * 19.3, Math.max(2, Math.round(f)));
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return val / norm;
}
function voronoi2D(u, v, cells, seed) {
  const gx = u * cells, gy = v * cells;
  const ix = Math.floor(gx), iy = Math.floor(gy);
  let minD = 9;
  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      const cx = ((ix + ox) % cells + cells) % cells;
      const cy = ((iy + oy) % cells + cells) % cells;
      const px = ix + ox + hash2(cx, cy, seed);
      const py = iy + oy + hash2(cx, cy, seed + 31.7);
      const d = Math.hypot(gx - px, gy - py);
      if (d < minD) minD = d;
    }
  }
  return Math.min(1, minD);
}


function makePBRTextureSet(kind, size = 192, normalStrength = 2.6) {
  const cCol = document.createElement('canvas');
  const cNorm = document.createElement('canvas');
  const cRough = document.createElement('canvas');
  cCol.width = cNorm.width = cRough.width = size;
  cCol.height = cNorm.height = cRough.height = size;
  const ctxC = cCol.getContext('2d');
  const ctxN = cNorm.getContext('2d');
  const ctxR = cRough.getContext('2d');
  const imgC = ctxC.createImageData(size, size);
  const imgN = ctxN.createImageData(size, size);
  const imgR = ctxR.createImageData(size, size);
  const dC = imgC.data, dN = imgN.data, dR = imgR.data;
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const pIdx = y * size + x;
      const idx = pIdx * 4;
      let r = 128, g = 128, b = 128, h = 0.5, rough = 0.78;

      if (kind === 'grass') {
        // Domain-warped organic sunlit meadow turf (varied clover & moss patches, zero grid!)
        const wx = fbm2D(u + 0.19, v + 0.43, 3, 3, 13) * 0.24;
        const wy = fbm2D(u + 0.61, v + 0.29, 3, 3, 17) * 0.24;
        const macro = fbm2D(u + wx, v + wy, 3, 4, 11);
        const blades = fbm2D(u * 2.0 - wy * 0.4, v * 1.1 + wx * 0.4, 9, 3, 23);
        const patch = fbm2D(u + wy * 0.5, v - wx * 0.5, 5, 3, 37);
        h = macro * 0.48 + blades * 0.36 + patch * 0.16;
        r = 70 + macro * 46 + blades * 22 + (patch - 0.5) * 18;
        g = 144 + macro * 48 + blades * 26 + (patch - 0.5) * 20;
        b = 44 + macro * 24 + blades * 12;
        rough = 0.86 - blades * 0.14;
      } else if (kind === 'dirt') {
        // Domain-warped organic loam & irregular clay/stone strata (zero repetitive grid pattern!)
        const wx = fbm2D(u + 0.31, v + 0.17, 3, 3, 53) * 0.28;
        const wy = fbm2D(u + 0.73, v + 0.59, 3, 3, 57) * 0.28;
        const macro = fbm2D(u + wx, v + wy, 3, 4, 51);
        const loam = fbm2D(u * 1.4 - wy * 0.5, v * 1.4 + wx * 0.5, 6, 3, 67);
        const fine = fbm2D(u, v, 13, 2, 71);
        const strata = Math.sin((v * 2.5 + macro * 1.65 + wx * 2.0) * Math.PI * 2) * 0.5 + 0.5;
        // Sparse organic pebbles (only where both voronoi & macro noise agree -> irregular clusters!)
        const vor = 1 - voronoi2D(u + wx * 0.4, v + wy * 0.4, 7, 61);
        const pebble = (vor > 0.80 && loam > 0.52) ? (vor - 0.80) * 5.0 : 0;
        const rootVein = Math.max(0, 1 - Math.abs(fbm2D(u + wx, v * 1.3, 5, 3, 79) - 0.5) * 18) * (1 - v * 0.5);
        h = macro * 0.48 + loam * 0.28 + fine * 0.14 + pebble * 0.22;
        const shade = 0.84 + macro * 0.26 + (strata - 0.5) * 0.14 + (fine - 0.5) * 0.10;
        r = (116 + loam * 30 - rootVein * 28) * shade + pebble * 36;
        g = (80 + loam * 20 - rootVein * 22) * shade + pebble * 32;
        b = (50 + loam * 12 - rootVein * 14) * shade + pebble * 26;
        rough = pebble > 0.2 ? 0.82 : 0.95 - loam * 0.06;
      } else if (kind === 'wood') {
        // Natural straight-grained cedar/oak planks with subtle fiber lines and clean plank bevels
        const plankIdx = Math.floor(v * 4);
        const plankShade = (hash2(plankIdx, 3, 73) - 0.5) * 18;
        const subtleWarp = (fbm2D(u, v, 3, 3, 67) - 0.5) * 0.045;
        const fiber = fbm2D(u * 0.45, (v + subtleWarp) * 7.5, 16, 3, 71);
        const ring = Math.sin(((v + subtleWarp) * 9.0 + plankIdx * 1.7) * Math.PI * 2) * 0.5 + 0.5;
        const seamDist = Math.abs(((v * 4) % 1) - 0.5);
        const plankSeam = seamDist > 0.472 ? -0.45 : 0;
        h = Math.max(0, Math.min(1, 0.42 + fiber * 0.36 + ring * 0.16 + plankSeam));
        r = 124 + plankShade + fiber * 28 + ring * 14 + plankSeam * 85;
        g = 86 + plankShade * 0.72 + fiber * 20 + ring * 10 + plankSeam * 62;
        b = 54 + plankShade * 0.5 + fiber * 13 + ring * 6 + plankSeam * 40;
        rough = plankSeam < 0 ? 0.96 : (0.64 + (1 - fiber) * 0.22);
      } else if (kind === 'ice') {
        const vor = voronoi2D(u, v, 9, 89);
        const frost = fbm2D(u, v, 14, 3, 97);
        const crack = Math.pow(vor, 1.9);
        h = frost * 0.32 + crack * 0.68;
        r = 148 + crack * 92 + frost * 18;
        g = 198 + crack * 46 + frost * 12;
        b = 228 + crack * 24;
        rough = 0.06 + frost * 0.22;
      } else if (kind === 'chocolate') {
        const swirl = fbm2D(u + fbm2D(u, v, 4, 2, 101) * 0.28, v, 6, 4, 109);
        h = swirl;
        r = 66 + swirl * 42;
        g = 38 + swirl * 24;
        b = 24 + swirl * 16;
        rough = 0.24 + (1 - swirl) * 0.30;
      } else if (kind === 'wall') {
        const grain = fbm2D(u, v, 16, 4, 131);
        const row = Math.floor(v * 6);
        const bx = (u * 4 + (row % 2) * 0.5) % 1;
        const by = (v * 6) % 1;
        const mortar = (bx < 0.065 || by < 0.095) ? -0.48 : 0;
        const moss = (mortar < 0 && grain > 0.48) ? 0.42 : 0;
        h = Math.max(0, Math.min(1, 0.56 + grain * 0.34 + mortar));
        r = 112 + grain * 36 + mortar * 52 - moss * 34;
        g = 104 + grain * 32 + mortar * 48 + moss * 38;
        b = 96 + grain * 26 + mortar * 42 - moss * 26;
        rough = mortar < 0 ? 0.96 : (0.74 + (1 - grain) * 0.18);
      } else if (kind === 'fur') {
        const strand = fbm2D(u * 5.2, v * 1.4, 20, 3, 157);
        const fine = fbm2D(u * 11.0, v * 2.5, 22, 2, 163);
        h = strand * 0.62 + fine * 0.38;
        r = g = b = 228 + h * 27;
        rough = 0.58 + (1 - h) * 0.28;
      }

      heights[pIdx] = h;
      dC[idx] = Math.max(0, Math.min(255, r));
      dC[idx + 1] = Math.max(0, Math.min(255, g));
      dC[idx + 2] = Math.max(0, Math.min(255, b));
      dC[idx + 3] = 255;

      const rv = Math.max(0, Math.min(255, rough * 255));
      dR[idx] = dR[idx + 1] = dR[idx + 2] = rv;
      dR[idx + 3] = 255;
    }
  }

  // Derive OpenGL (+Y up) tangent-space Normal Map via 3x3 Sobel filter
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const tl = heights[ym * size + xm], tc = heights[ym * size + x], tr = heights[ym * size + xp];
      const ml = heights[y * size + xm],                               mr = heights[y * size + xp];
      const bl = heights[yp * size + xm], bc = heights[yp * size + x], br = heights[yp * size + xp];
      const dx = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const dy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
      let nx = -dx * normalStrength;
      let ny = dy * normalStrength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      const idx = (y * size + x) * 4;
      dN[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dN[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dN[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dN[idx + 3] = 255;
    }
  }

  ctxC.putImageData(imgC, 0, 0);
  ctxN.putImageData(imgN, 0, 0);
  ctxR.putImageData(imgR, 0, 0);

  const map = new THREE.CanvasTexture(cCol);
  const normalMap = new THREE.CanvasTexture(cNorm);
  const roughnessMap = new THREE.CanvasTexture(cRough);
  for (const t of [map, normalMap, roughnessMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  return { map, normalMap, roughnessMap };
}

function makeSoftCircleTex(innerRgba, outerRgba, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.55, innerRgba);
  g.addColorStop(1, outerRgba);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

function makeLeafClusterTexture(size = 256, isPine = false) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  const cx = size * 0.5, cy = size * 0.52;

  // Branching dark woody twig skeleton inside each foliage sprig
  ctx.strokeStyle = '#3d2a1a';
  ctx.lineCap = 'round';
  ctx.lineWidth = size * 0.022;
  ctx.beginPath();
  ctx.moveTo(cx, size * 0.90);
  ctx.quadraticCurveTo(cx - 5, cy + 10, cx + 2, size * 0.18);
  ctx.stroke();
  ctx.lineWidth = size * 0.013;
  for (const [bx0, by0, bx1, by1] of [
    [cx - 1, size * 0.68, cx - size * 0.28, size * 0.44],
    [cx + 1, size * 0.60, cx + size * 0.29, size * 0.38],
    [cx, size * 0.44, cx - size * 0.22, size * 0.22],
    [cx + 1, size * 0.38, cx + size * 0.22, size * 0.20]
  ]) {
    ctx.beginPath();
    ctx.moveTo(bx0, by0);
    ctx.lineTo(bx1, by1);
    ctx.stroke();
  }

  if (isPine) {
    // Rich conifer pine-needle fans radiating from woody sub-twigs
    const boughs = 22;
    for (let b = 0; b < boughs; b++) {
      const t = b / (boughs - 1);
      const ang = (b * 2.39996) + (hash2(b, 1, 91) - 0.5) * 0.35;
      const dist = size * (0.08 + Math.sqrt(t) * 0.30);
      const bx = cx + Math.cos(ang) * dist;
      const by = cy + Math.sin(ang) * dist * 0.82;
      for (let n = 0; n < 16; n++) {
        const na = ang + (hash2(b * 19 + n, 3, 93) - 0.5) * 1.25;
        const nLen = size * (0.08 + hash2(b * 19 + n, 4, 93) * 0.095);
        const sunLit = (1.0 - by / size) * 0.55 + hash2(b, n, 95) * 0.45;
        const r = Math.round(24 + sunLit * 34);
        const g = Math.round(58 + sunLit * 56);
        const bl = Math.round(26 + sunLit * 22);
        ctx.strokeStyle = `rgb(${r},${g},${bl})`;
        ctx.lineWidth = size * 0.012;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(na) * nLen, by + Math.sin(na) * nLen);
        ctx.stroke();
      }
    }
  } else {
    // 48 layered veined botanical oak leaves with deep interior shadow + sunlit tips
    const leafCount = 48;
    for (let i = 0; i < leafCount; i++) {
      const ring = i < 16 ? 0.12 : (i < 32 ? 0.25 : 0.35);
      const ang = (i * 2.39996) + (hash2(i, 1, 47) - 0.5) * 0.40;
      const rad = size * (ring + hash2(i, 2, 47) * 0.08);
      const lx = cx + Math.cos(ang) * rad;
      const ly = cy + Math.sin(ang) * rad * 0.88;
      const lLen = size * (0.105 + hash2(i, 3, 47) * 0.070);
      const lWid = lLen * (0.48 + hash2(i, 4, 47) * 0.16);
      const sunFactor = (1.0 - (ly / size)) * 0.58 + hash2(i, 5, 47) * 0.42;

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(ang + (hash2(i, 6, 47) - 0.5) * 0.55);

      ctx.strokeStyle = '#3b2d1b';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-lLen * 0.18, 0);
      ctx.lineTo(0, 0);
      ctx.stroke();

      const grad = ctx.createLinearGradient(0, -lWid, lLen, lWid);
      const r0 = Math.round(30 + sunFactor * 34);
      const g0 = Math.round(64 + sunFactor * 52);
      const b0 = Math.round(22 + sunFactor * 18);
      const r1 = Math.round(62 + sunFactor * 54);
      const g1 = Math.round(112 + sunFactor * 56);
      const b1 = Math.round(30 + sunFactor * 24);
      grad.addColorStop(0, `rgb(${r0},${g0},${b0})`);
      grad.addColorStop(1, `rgb(${r1},${g1},${b1})`);
      ctx.fillStyle = grad;

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(lLen * 0.25, -lWid, lLen * 0.72, -lWid * 0.85, lLen, 0);
      ctx.bezierCurveTo(lLen * 0.72, lWid * 0.85, lLen * 0.25, lWid, 0, 0);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = `rgba(${Math.min(255, r1 + 24)},${Math.min(255, g1 + 28)},${Math.min(255, b1 + 14)},0.48)`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.lineTo(lLen * 0.82, 0);
      ctx.stroke();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

function makeGrassBladeCardTexture(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // 34 curved individual meadow grass blades with deep shaded roots & sunlit tips
  for (let i = 0; i < 34; i++) {
    const bx = size * (0.06 + (i / 33) * 0.88 + (hash2(i, 1, 81) - 0.5) * 0.04);
    const bh = size * (0.42 + hash2(i, 2, 81) * 0.50);
    const lean = (hash2(i, 3, 81) - 0.5) * size * 0.26;
    const bw = size * (0.018 + hash2(i, 4, 81) * 0.014);
    const warm = hash2(i, 5, 81);

    const grad = ctx.createLinearGradient(bx, size, bx + lean, size - bh);
    grad.addColorStop(0, `rgb(${Math.round(32 + warm * 16)},${Math.round(64 + warm * 22)},${Math.round(24 + warm * 10)})`);
    grad.addColorStop(0.55, `rgb(${Math.round(68 + warm * 28)},${Math.round(118 + warm * 32)},${Math.round(38 + warm * 14)})`);
    grad.addColorStop(1, `rgb(${Math.round(126 + warm * 46)},${Math.round(164 + warm * 34)},${Math.round(58 + warm * 18)})`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(bx - bw, size);
    ctx.quadraticCurveTo(bx + lean * 0.38 - bw * 0.4, size - bh * 0.58, bx + lean, size - bh);
    ctx.quadraticCurveTo(bx + lean * 0.42 + bw * 0.4, size - bh * 0.55, bx + bw, size);
    ctx.closePath();
    ctx.fill();
  }

  // Delicate tiny meadow daisy & buttercup blossoms tucked between blades
  const blooms = [[0.24, 0.38, '#fffdf7'], [0.68, 0.30, '#fde047'], [0.48, 0.44, '#fef9c3']];
  for (const [fx, fy, col] of blooms) {
    const px = fx * size, py = fy * size;
    ctx.fillStyle = col;
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(px + Math.cos(a) * 5.2, py + Math.sin(a) * 5.2, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

function makeTurfOverhangTexture(w = 256, h = 128) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // Organic scalloped overhanging mossy turf fringe + tiny dangling soil roots
  for (let i = 0; i < 64; i++) {
    const x = (i / 63) * w;
    const drop = h * (0.28 + fbm2D(i / 64, 0.3, 6, 3, 211) * 0.58);
    const bw = 6 + hash2(i, 2, 211) * 7;
    const g = ctx.createLinearGradient(x, 0, x, drop);
    g.addColorStop(0, '#5a8740');
    g.addColorStop(0.55, '#43692f');
    g.addColorStop(1, '#2d4a20');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - bw, 0);
    ctx.lineTo(x + bw, 0);
    ctx.quadraticCurveTo(x + bw * 0.4, drop * 0.72, x, drop);
    ctx.quadraticCurveTo(x - bw * 0.4, drop * 0.72, x - bw, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function makeCloudPuffTexture(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const smooth = (e0, e1, x) => {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Strict radial edge mask guarantees ZERO hard rectangular quad seams in the sky
      const ex = (u - 0.5) * 2.0;
      const ey = (v - 0.52) * 2.15;
      const radial = Math.hypot(ex, ey);
      const edgeFade = smooth(0.96, 0.42, radial);
      const n = fbm2D(u, v, 4, 4, 307);
      const n2 = fbm2D(u, v, 9, 3, 313);
      const puff = 1.0 - radial * 0.92 + (n - 0.5) * 0.55 + (n2 - 0.5) * 0.18;
      const alpha = smooth(0.18, 0.62, puff) * edgeFade;
      // Soft sunlit cumulus shading: bright warm white crest -> cool sky-blue underside
      const sunLit = Math.max(0, Math.min(1, (1.0 - v) * 1.15 + (n - 0.46) * 0.45));
      const r = 198 + sunLit * 57;
      const g = 212 + sunLit * 43;
      const b = 228 + sunLit * 27;
      const idx = (y * size + x) * 4;
      d[idx] = Math.min(255, r);
      d[idx + 1] = Math.min(255, g);
      d[idx + 2] = Math.min(255, b);
      d[idx + 3] = Math.round(alpha * 225);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

const _texRes = _isMobInit ? 160 : 256;
const _furRes = _isMobInit ? 112 : 160;
const PROC_TEX = {
  grass: makePBRTextureSet('grass', _texRes, 1.5),
  dirt: makePBRTextureSet('dirt', _texRes, 1.65),
  wood: makePBRTextureSet('wood', _texRes, 1.55),
  ice: makePBRTextureSet('ice', _texRes, 1.8),
  chocolate: makePBRTextureSet('chocolate', _texRes, 1.8),
  wall: makePBRTextureSet('wall', _texRes, 2.2),
  fur: makePBRTextureSet('fur', _furRes, 1.4),
  leafOak: makeLeafClusterTexture(256, false),
  leafPine: makeLeafClusterTexture(256, true),
  grassCard: makeGrassBladeCardTexture(256),
  turfOverhang: makeTurfOverhangTexture(256, 128),
  cloudPuff: makeCloudPuffTexture(256),
  pollenDot: makeSoftCircleTex('rgba(255, 250, 210, 0.92)', 'rgba(255, 246, 190, 0.0)', 64),
  shadowDisc: makeSoftCircleTex('rgba(12, 26, 16, 0.54)', 'rgba(12, 26, 16, 0.0)', 128),
  mistRibbon: makeSoftCircleTex('rgba(224, 240, 252, 0.20)', 'rgba(224, 240, 252, 0.0)', 128)
};

// Clean Realistic Atmospheric Rayleigh-Mie Sky Dome Shader (zero hard seams, smooth valley horizon)
const skyUniforms = {
  uTopColor: { value: new THREE.Color('#2463a8') },
  uMidColor: { value: new THREE.Color('#7cb8e4') },
  uBotColor: { value: new THREE.Color('#dceaf5') },
  uSunDir: { value: new THREE.Vector3(0.45, 0.72, -0.52).normalize() },
  uSunColor: { value: new THREE.Color('#fff5dc') },
  uTime: { value: 0 }
};

function makeBakedSkyTexture(mood = 'day') {
  const mode = mood === true ? 'sunset' : (mood === false ? 'day' : mood);
  const sunset = mode === 'sunset';
  const twilight = mode === 'twilight';
  const w = 512, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  // Smooth Rayleigh atmospheric gradient (Day / Sunset / Starry Twilight)
  const g = ctx.createLinearGradient(0, 0, 0, h);
  if (twilight) {
    g.addColorStop(0.00, '#090f24');
    g.addColorStop(0.26, '#15204a');
    g.addColorStop(0.45, '#2b336b');
    g.addColorStop(0.56, '#48457a');
    g.addColorStop(1.00, '#1e2845');
  } else if (sunset) {
    g.addColorStop(0.00, '#1e2248');
    g.addColorStop(0.28, '#5a4a78');
    g.addColorStop(0.46, '#d97736');
    g.addColorStop(0.55, '#f6cba0');
    g.addColorStop(1.00, '#d8b498');
  } else {
    g.addColorStop(0.00, '#1e508c');
    g.addColorStop(0.26, '#4f8cc9');
    g.addColorStop(0.45, '#9bc9ea');
    g.addColorStop(0.54, '#d9ebf7');
    g.addColorStop(1.00, '#b8d6c2');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // v29: Crisp twinkling starfield + soft moon halo in Twilight mode
  if (twilight) {
    for (let s = 0; s < 88; s++) {
      const sx = hash2(s, 5, 61) * w;
      const sy = hash2(s, 9, 67) * (h * 0.42);
      const sr = 0.55 + hash2(s, 13, 71) * 1.15;
      const alpha = 0.35 + hash2(s, 17, 73) * 0.62;
      ctx.fillStyle = s % 5 === 0 ? `rgba(191,219,254,${alpha.toFixed(2)})` : `rgba(255,253,240,${alpha.toFixed(2)})`;
      ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
    }
    const mx = w * 0.72, my = h * 0.21;
    const mh = ctx.createRadialGradient(mx, my, 4, mx, my, 38);
    mh.addColorStop(0, 'rgba(224,242,254,0.55)');
    mh.addColorStop(0.35, 'rgba(147,197,253,0.18)');
    mh.addColorStop(1, 'rgba(147,197,253,0)');
    ctx.fillStyle = mh;
    ctx.beginPath(); ctx.arc(mx, my, 38, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath(); ctx.arc(mx, my, 8.5, 0, Math.PI * 2); ctx.fill();
  }

  // Soft cumulus cloud banks (painted once at startup -> 0ms GPU cost per frame!)
  for (let i = 0; i < 34; i++) {
    const cx = hash2(i, 3, 19) * w;
    const cy = h * (0.20 + hash2(i, 7, 23) * 0.27);
    const rx = 28 + hash2(i, 11, 29) * 58;
    const ry = 8 + hash2(i, 13, 31) * 18;
    const sh = ctx.createRadialGradient(cx, cy + ry * 0.22, rx * 0.1, cx, cy + ry * 0.22, rx);
    sh.addColorStop(0, twilight ? 'rgba(20,28,58,0.30)' : (sunset ? 'rgba(180,115,95,0.22)' : 'rgba(128,158,192,0.22)'));
    sh.addColorStop(1, 'rgba(128,158,192,0)');
    ctx.fillStyle = sh;
    ctx.beginPath(); ctx.ellipse(cx, cy + ry * 0.22, rx, ry * 0.85, 0, 0, Math.PI * 2); ctx.fill();
    for (let p = 0; p < 4; p++) {
      const px = cx + (p - 1.5) * rx * 0.34;
      const py = cy - Math.abs(p - 1.5) * ry * 0.14 + (hash2(i, p, 41) - 0.5) * ry * 0.3;
      const pr = rx * (0.34 + hash2(p, i, 47) * 0.22);
      const cg = ctx.createRadialGradient(px, py - pr * 0.15, pr * 0.08, px, py, pr);
      cg.addColorStop(0, twilight ? 'rgba(148,163,218,0.28)' : (sunset ? 'rgba(255,236,214,0.62)' : 'rgba(255,254,250,0.68)'));
      cg.addColorStop(0.55, twilight ? 'rgba(99,112,175,0.14)' : (sunset ? 'rgba(252,216,184,0.28)' : 'rgba(244,249,255,0.32)'));
      cg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.ellipse(px, py, pr, pr * 0.44, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

const SKY_TEX_DAY = makeBakedSkyTexture('day');
const SKY_TEX_SUNSET = makeBakedSkyTexture('sunset');
const SKY_TEX_TWILIGHT = makeBakedSkyTexture('twilight');
const skyDomeMaterials = [];

function createSkyDome() {
  const geo = new THREE.SphereGeometry(145, 24, 16);
  const mat = new THREE.MeshBasicMaterial({
    map: SKY_TEX_DAY,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false
  });
  skyDomeMaterials.push(mat);
  return new THREE.Mesh(geo, mat);
}

gameScene.add(createSkyDome());
studioScene.add(createSkyDome());

// Depth Lighting Rig for both scenes
function setupLights(targetScene) {
  const hemi = new THREE.HemisphereLight('#cce6ff', '#3c5230', 0.88);
  targetScene.add(hemi);
  const sun = new THREE.DirectionalLight('#ffecd0', 1.65);
  sun.position.set(15, 22, 16);
  sun.castShadow = true;
  const smSize = isMobileViewport() ? 512 : 1024;
  sun.shadow.mapSize.set(smSize, smSize);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 68;
  sun.shadow.camera.left = -12;
  sun.shadow.camera.right = 12;
  sun.shadow.camera.top = 10;
  sun.shadow.camera.bottom = -8;
  targetScene.add(sun);
  targetScene.add(sun.target);
  const rim = new THREE.DirectionalLight('#8ec5fc', 0.62);
  rim.position.set(-15, 11, -16);
  targetScene.add(rim);
  const bounce = new THREE.DirectionalLight('#c4a46b', 0.26);
  bounce.position.set(0, -10, 10);
  targetScene.add(bounce);
  return { hemi, sun, rim, bounce };
}

const gameLights = setupLights(gameScene);
const studioLights = setupLights(studioScene);

// Studio Turntable Pedestal
const studioPedestal = new THREE.Group();
const pedBase = new THREE.Mesh(
  new THREE.CylinderGeometry(1.38, 1.56, 0.22, 48),
  new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.28, metalness: 0.08 })
);
pedBase.position.y = -0.11;
pedBase.receiveShadow = true;
const pedRing = new THREE.Mesh(
  new THREE.TorusGeometry(1.42, 0.035, 16, 64),
  new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.25, metalness: 0.72 })
);
pedRing.rotation.x = Math.PI / 2;
pedRing.position.y = 0.0;
studioPedestal.add(pedBase, pedRing);
studioScene.add(studioPedestal);

const studioPivot = new THREE.Group();
studioScene.add(studioPivot);

// =========================================================================
// 4. LOAD EMBEDDED SCULTA .GLB MODELS VIA GLTFLOADER
// =========================================================================

const loadedTemplates = {};
const shaderState = { rim: 0.45, noise: 0.65, fog: 0.45, sunElev: 52, spin: 1.0, wireframe: false, sunset: false };

function base64ToArrayBuffer(b64) {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

// Shared live shader uniforms for all Sculta character & prop GLSL shaders
const charShaderUniforms = {
  uSunDir: skyUniforms.uSunDir,
  uSunColor: skyUniforms.uSunColor,
  uSkyColor: { value: new THREE.Color('#a8d2f0') },
  uGroundColor: { value: new THREE.Color('#5a7542') },
  uRimStrength: { value: 0.62 },
  uFurDetail: { value: 0.85 },
  uTime: skyUniforms.uTime
};

// 3D Object-Space Photorealistic Fur + Subsurface Scattering + Velvet Rim GLSL Shader (works natively on UV-less Sculta GLBs!)
