/* ============================================================
   SKYFALL — procedural utilities (no external assets)
   Seeded noise, math helpers, canvas-baked textures.
   ============================================================ */
import * as THREE from 'three';

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---- gradient-ish value noise with a seeded permutation ---- */
export class Noise {
  constructor(seed = 1337) {
    const rand = mulberry32(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = (rand() * (i + 1)) | 0;
      const t = p[i]; p[i] = p[j]; p[j] = t;
    }
    this.p = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.p[i] = p[i & 255];
    this.g = new Float32Array(256);
    for (let i = 0; i < 256; i++) this.g[i] = rand() * 2 - 1;
  }
  hash(ix, iy) {
    const p = this.p;
    return this.g[p[(ix + p[iy & 255]) & 255]];
  }
  // 2D value noise, quintic interpolation, output -1..1
  noise2(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const a = this.hash(xi, yi), b = this.hash(xi + 1, yi);
    const c = this.hash(xi, yi + 1), d = this.hash(xi + 1, yi + 1);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }
  fbm(x, y, oct = 4, lac = 2.02, gain = 0.5) {
    let amp = 0.5, f = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += amp * this.noise2(x * f, y * f);
      norm += amp;
      amp *= gain; f *= lac;
    }
    return sum / norm;
  }
  ridged(x, y, oct = 4, lac = 2.03, gain = 0.5) {
    let amp = 0.5, f = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      const n = 1 - Math.abs(this.noise2(x * f, y * f));
      sum += amp * n * n;
      norm += amp;
      amp *= gain; f *= lac;
    }
    return sum / norm;
  }
  // tileable fbm over uv 0..1 sampled at integer period `period`
  tileable(x, y, period, oct = 4) {
    let amp = 0.5, f = 1, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) {
      const px = period * f;
      // periodic value noise by blending wrapped lattice coords
      const n = this.pnoise(x * px, y * px, px);
      sum += amp * n;
      norm += amp; amp *= 0.5;
      f *= 2;
    }
    return sum / norm;
  }
  pnoise(x, y, period) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    const wrap = (i) => ((i % period) + period) % period;
    const h = (ix, iy) => this.hash(wrap(ix), wrap(iy));
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }
}

/* ---------------- canvas-baked textures ---------------- */

export function makeDetailTexture(size = 512, seed = 91) {
  const n = new Noise(seed);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const base = n.tileable(u, v, 8, 5) * 0.5 + 0.5;
      const fine = n.tileable(u, v, 32, 3) * 0.5 + 0.5;
      const i = (y * size + x) * 4;
      d[i] = base * 255;
      d[i + 1] = fine * 255;
      d[i + 2] = n.tileable(u + 0.31, v + 0.17, 16, 4) * 127 + 128;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeFluffTexture(size = 256, seed = 7) {
  const n = new Noise(seed);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 2 - 1, v = (y / size) * 2 - 1;
      const r = Math.sqrt(u * u + v * v);
      const falloff = smoothstep(1.0, 0.15, r);
      const f = n.fbm(x * 0.035, y * 0.035, 5) * 0.5 + 0.5;
      const a = smoothstep(0.34, 0.82, f * 0.72 + falloff * 0.5) * falloff;
      const i = (y * size + x) * 4;
      d[i] = 255; d[i + 1] = 255; d[i + 2] = 255;
      d[i + 3] = a * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}

export function makeRadialTexture(size = 128, inner = '#ffffff', outer = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.25, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

export function makeFrondTexture(size = 128, seed = 3) {
  const n = new Noise(seed);
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  // leaf silhouette: pointed lanceolate blade down the middle with serrated edge
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const y = t * size;
    const w = Math.sin(Math.pow(t, 0.62) * Math.PI) * size * 0.34 * (0.85 + n.noise2(i * 0.7, 2.1) * 0.18);
    ctx.lineTo(size / 2 - w, y);
  }
  for (let i = 40; i >= 0; i--) {
    const t = i / 40;
    const y = t * size;
    const w = Math.sin(Math.pow(t, 0.62) * Math.PI) * size * 0.34 * (0.85 + n.noise2(i * 0.7, 8.4) * 0.18);
    ctx.lineTo(size / 2 + w, y);
  }
  ctx.closePath();
  ctx.fill();
  // rachis + veins in alpha-negative
  ctx.globalCompositeOperation = 'destination-out';
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 1.6;
  for (let i = 1; i < 16; i++) {
    const y = (i / 16) * size;
    const w = Math.sin(Math.pow(i / 16, 0.62) * Math.PI) * size * 0.32;
    ctx.beginPath(); ctx.moveTo(size / 2, y); ctx.lineTo(size / 2 - w, y + 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(size / 2, y); ctx.lineTo(size / 2 + w, y + 7); ctx.stroke();
  }
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(size / 2, 0); ctx.lineTo(size / 2, size); ctx.stroke();
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

export function makeSoftShadowTexture(size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.5, 'rgba(0,0,0,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(size / 2, size / 2, size * 0.48, size * 0.34, 0, 0, Math.PI * 2); ctx.fill();
  return new THREE.CanvasTexture(c);
}

/* small deterministic helpers */
export function seededShuffle(arr, rand) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = (rand() * (i + 1)) | 0;
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function sunColorForElevation(elevDeg) {
  // warm near the horizon, near-white high up (sRGB values)
  const t = smoothstep(-2, 28, elevDeg);
  const low = new THREE.Color(1.0, 0.52, 0.24);
  const mid = new THREE.Color(1.0, 0.80, 0.60);
  const high = new THREE.Color(1.0, 0.96, 0.90);
  const c = t < 0.5 ? low.clone().lerp(mid, t / 0.5) : mid.clone().lerp(high, (t - 0.5) / 0.5);
  return c;
}
