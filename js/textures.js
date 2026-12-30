'use strict';

// =========================================================================
// 0. CORE WEBGL RENDERER & SCENES (Initialized before procedural textures & lights)
// =========================================================================
const isMobileViewport = () => window.innerWidth <= 780;
const _isMobInit = isMobileViewport();

const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, _isMobInit ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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
        const macro = fbm2D(u, v, 4, 4, 11);
        const patch = fbm2D(u, v, 9, 3, 17);
        const fine = fbm2D(u, v, 28, 3, 23);
        const clover = Math.max(0, patch - 0.60) * 1.3;
        const dryTip = Math.max(0, fine - 0.68) * 1.1;
        h = macro * 0.35 + patch * 0.25 + fine * 0.40;
        r = 62 + macro * 30 + dryTip * 46 + clover * 12;
        g = 104 + macro * 36 + fine * 26 + clover * 22 + dryTip * 20;
        b = 42 + macro * 16 + fine * 10;
        rough = 0.88 - dryTip * 0.10;
      } else if (kind === 'dirt') {
        // Seamless multi-scale photographic loamy earth + smooth river pebbles (zero horizontal tile seams!)
        const loam = fbm2D(u, v, 5, 4, 41);
        const clod = fbm2D(u, v, 12, 3, 47);
        const fine = fbm2D(u, v, 28, 3, 59);
        const pebble = voronoi2D(u, v, 11, 53);
        const isStone = pebble < 0.18 ? (0.18 - pebble) / 0.18 : 0;
        h = loam * 0.36 + clod * 0.26 + fine * 0.20 + isStone * 0.18;
        r = 86 + loam * 28 + clod * 16 + fine * 12 + isStone * 42;
        g = 62 + loam * 20 + clod * 12 + fine * 9 + isStone * 38;
        b = 42 + loam * 14 + clod * 8 + fine * 7 + isStone * 34;
        rough = isStone > 0.2 ? 0.66 : 0.94 - fine * 0.06;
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

function createSkyDome() {
  const geo = new THREE.SphereGeometry(150, 48, 32);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uBotColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uTime;
      varying vec3 vWorldPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p = rot * p * 2.02;
          a *= 0.5;
        }
        return v;
      }
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = dir.y;
        // Smooth Rayleigh zenith-to-horizon scattering + natural green-tinted valley haze below horizon
        vec3 col = mix(uBotColor, uMidColor, smoothstep(-0.02, 0.24, h));
        col = mix(col, uTopColor, pow(clamp(h, 0.0, 1.0), 0.68));
        vec3 valleyGround = mix(vec3(0.36, 0.49, 0.34), uBotColor, 0.38);
        col = mix(col, valleyGround, smoothstep(0.02, -0.18, h));

        vec3 sunD = normalize(uSunDir);
        float sunAmt = max(dot(dir, sunD), 0.0);
        // Gentle Mie scattering glow + solar disc
        col += uSunColor * pow(sunAmt, 5.0) * 0.22;
        col += uSunColor * pow(sunAmt, 48.0) * 0.36;
        col += uSunColor * smoothstep(0.9968, 0.9993, sunAmt) * 0.95;

        // Soft, realistic high-altitude cirrus & volumetric cumulus clouds (no sharp edges)
        if (h > 0.02) {
          float proj = 1.0 / (h + 0.34);
          vec2 cirrusUv = dir.xz * proj * vec2(0.65, 1.85) + vec2(uTime * 0.003, -uTime * 0.001);
          float cirrusN = fbm(cirrusUv * 1.3);
          float cirrusMask = smoothstep(0.56, 0.86, cirrusN) * smoothstep(0.08, 0.28, h) * smoothstep(0.95, 0.46, h);
          vec3 cirrusCol = mix(vec3(0.96, 0.98, 1.0), uSunColor, 0.25 + pow(sunAmt, 3.0) * 0.35);
          col = mix(col, cirrusCol, cirrusMask * 0.26);

          vec2 uv = dir.xz * proj * 1.25 + vec2(uTime * 0.008, uTime * 0.002);
          vec2 warp = vec2(fbm(uv * 0.75 + 2.3), fbm(uv * 0.75 + 7.9)) - 0.5;
          float baseC = fbm(uv + warp * 0.55);
          float billow = fbm(uv * 2.4 - vec2(uTime * 0.004, 0.0));
          float shape = baseC * 0.74 + billow * 0.26;
          float density = smoothstep(0.47, 0.76, shape);
          float horizonFade = smoothstep(0.03, 0.20, h) * smoothstep(0.94, 0.40, h);
          float mask = density * horizonFade;

          float sunSample = fbm(uv + warp * 0.55 + sunD.xz * 0.16);
          float lit = clamp((baseC - sunSample) * 2.6 + 0.66, 0.22, 1.0);
          vec3 shadowCol = mix(uMidColor * 0.78, vec3(0.58, 0.68, 0.79), 0.52);
          vec3 brightCol = mix(vec3(1.0, 0.996, 0.985), uSunColor, pow(sunAmt, 2.2) * 0.46);
          vec3 cloudCol = mix(shadowCol, brightCol, smoothstep(0.12, 0.90, lit));
          cloudCol += uSunColor * pow(sunAmt, 10.0) * (1.0 - density * 0.5) * 0.35;
          col = mix(col, cloudCol, mask * 0.88);
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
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
  const smSize = isMobileViewport() ? 1024 : 2048;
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
