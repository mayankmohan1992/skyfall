/* ============================================================
   Terrain — analytic island heightfield, procedural PBR-ish
   splat shader, baked ambient occlusion, shoreline depth map.
   ============================================================ */
import * as THREE from 'three';
import { WORLD, ISLANDS } from './config.js';
import { Noise, clamp, lerp, smoothstep } from './util.js';

const N = 385;               // vertices per side
const SIZE = WORLD.half * 2;
const STEP = SIZE / (N - 1);

export class Terrain {
  constructor(detailTex) {
    this.noise = new Noise(90210);
    this.heights = new Float32Array(N * N);
    this.N = N;
    this.half = WORLD.half;
    this.step = STEP;
    this.maxHeight = 0;
    this.detailTex = detailTex;
    this._buildHeights();
    this.mesh = this._buildMesh();
    this.depthTex = this._buildDepthTexture();
  }

  /* raw analytic height in metres */
  heightAnalytic(x, z) {
    const n = this.noise;
    // domain warp gives coasts and ridges an eroded, non-circular silhouette
    const wx = x + 420 * n.fbm(x * 0.00027 + 13.7, z * 0.00027 - 4.2, 3);
    const wz = z + 420 * n.fbm(x * 0.00027 - 8.1, z * 0.00027 + 19.3, 3);
    let h = -62;
    for (let k = 0; k < ISLANDS.length; k++) {
      const isl = ISLANDS[k];
      const dx = (wx - isl.x) / isl.r;
      const dz = (wz - isl.z) / isl.r;
      let d = Math.sqrt(dx * dx + dz * dz);
      // two octaves of coastal noise: bays, headlands, sea stacks
      d += 0.30 * n.fbm(wx * 0.0021 + isl.seed, wz * 0.0021 - isl.seed, 3);
      d += 0.09 * n.fbm(wx * 0.0085 - isl.seed, wz * 0.0085 + isl.seed, 2);
      const fall = smoothstep(1.18, 0.02, d);
      if (fall <= 0.001) continue;
      const ridge = n.ridged(x * 0.00108 + isl.seed * 3.1, z * 0.00108 - isl.seed * 1.7, 6);
      const ridge2 = n.ridged(x * 0.0034 - isl.seed * 2.3, z * 0.0034 + isl.seed, 4);
      const hills = n.fbm(x * 0.0043 + isl.seed, z * 0.0043 + isl.seed * 2.0, 4);
      const shelf = Math.pow(fall, 0.5) * 90 - 62;
      const massif = Math.pow(fall, 1.85) * isl.peak * (0.30 + 0.80 * ridge + 0.30 * ridge2);
      const summit = Math.pow(fall, 6.0) * isl.peak * 0.22;
      const detail = fall * (hills * 18 + ridge * 14);
      const valley = smoothstep(0.52, 0.92, n.fbm(x * 0.0024 - isl.seed, z * 0.0024 + isl.seed, 3) * 0.5 + 0.5);
      const cand = shelf + massif + summit + detail - fall * valley * isl.peak * 0.16;
      if (cand > h) h = cand;
    }
    // shallow beaches: pull the 0–14 m band toward a gentle 4 m platform
    if (h > -6 && h < 16) {
      const t = smoothstep(16, -2, h) * 0.35;
      h = lerp(h, 4.2, t);
    }
    return h;
  }

  _buildHeights() {
    const { heights } = this;
    let max = -1e9;
    for (let j = 0; j < N; j++) {
      const z = -this.half + j * STEP;
      for (let i = 0; i < N; i++) {
        const x = -this.half + i * STEP;
        const h = this.heightAnalytic(x, z);
        heights[j * N + i] = h;
        if (h > max) max = h;
      }
    }
    this.maxHeight = max;
  }

  /* bilinear sample of the baked grid (matches the visible mesh) */
  heightAt(x, z) {
    const fx = clamp((x + this.half) / STEP, 0, N - 1.001);
    const fz = clamp((z + this.half) / STEP, 0, N - 1.001);
    const i = fx | 0, j = fz | 0;
    const tx = fx - i, tz = fz - j;
    const h = this.heights;
    const a = h[j * N + i], b = h[j * N + i + 1];
    const c = h[(j + 1) * N + i], d = h[(j + 1) * N + i + 1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
  }

  normalAt(x, z, out = new THREE.Vector3()) {
    const e = 14;
    const hl = this.heightAt(x - e, z), hr = this.heightAt(x + e, z);
    const hd = this.heightAt(x, z - e), hu = this.heightAt(x, z + e);
    return out.set(hl - hr, 2 * e, hd - hu).normalize();
  }

  _buildMesh() {
    const positions = new Float32Array(N * N * 3);
    const uvs = new Float32Array(N * N * 2);
    const aos = new Float32Array(N * N).fill(1);
    const h = this.heights;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const idx = j * N + i;
        positions[idx * 3] = -this.half + i * STEP;
        positions[idx * 3 + 1] = h[idx];
        positions[idx * 3 + 2] = -this.half + j * STEP;
        uvs[idx * 2] = i / (N - 1);
        uvs[idx * 2 + 1] = j / (N - 1);
      }
    }
    // cheap baked AO: compare each vertex to rings of neighbours
    // distances are constant per ring, so precompute them instead of Math.hypot
    const aoRings = [2, 5, 11].map(r => ({
      r,
      axis: r * STEP,
      diag: r * Math.SQRT2 * STEP,
    }));
    const aoOffsets = [
      [1, 0, false], [-1, 0, false], [0, 1, false], [0, -1, false],
      [1, 1, true], [-1, 1, true], [1, -1, true], [-1, -1, true],
    ];
    for (let j = 1; j < N - 1; j++) {
      for (let i = 1; i < N - 1; i++) {
        const idx = j * N + i;
        const y = h[idx];
        let occ = 0;
        for (const ring of aoRings) {
          for (const [sx, sz, diag] of aoOffsets) {
            const nx = i + sx * ring.r;
            const nz = j + sz * ring.r;
            const cx = nx < 0 ? 0 : (nx >= N ? N - 1 : nx);
            const cz = nz < 0 ? 0 : (nz >= N ? N - 1 : nz);
            const dy = h[cz * N + cx] - y;
            occ += Math.max(0, dy) / (diag ? ring.diag : ring.axis);
          }
        }
        const ao = clamp(1 - (occ / 24) * 0.55, 0.32, 1);
        aos[idx] = ao;
      }
    }
    const index = new Uint32Array((N - 1) * (N - 1) * 6);
    let p = 0;
    for (let j = 0; j < N - 1; j++) {
      for (let i = 0; i < N - 1; i++) {
        const a = j * N + i, b = a + 1, c = a + N, d = c + 1;
        index[p++] = a; index[p++] = c; index[p++] = b;
        index[p++] = b; index[p++] = c; index[p++] = d;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('aAO', new THREE.BufferAttribute(aos, 1));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uDetail: { value: this.detailTex },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color(1, 0.8, 0.6) },
        uAmbSky: { value: new THREE.Color(0.30, 0.42, 0.58) },
        uAmbGround: { value: new THREE.Color(0.16, 0.15, 0.12) },
        uAmbInt: { value: 0.55 },
        uFogColor: { value: new THREE.Color(0.62, 0.70, 0.78) },
        uFogDensity: { value: WORLD.fogDensity },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */`
        attribute float aAO;
        varying vec3 vWorld;
        varying vec3 vNormal;
        varying float vAO;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          vNormal = normalize(mat3(modelMatrix) * normal);
          vAO = aAO;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        uniform sampler2D uDetail;
        uniform vec3 uSunDir, uSunColor, uAmbSky, uAmbGround, uFogColor;
        uniform float uAmbInt, uFogDensity, uTime;
        varying vec3 vWorld;
        varying vec3 vNormal;
        varying float vAO;

        vec3 S(vec3 c){ return pow(c, vec3(2.2)); }

        void main() {
          vec3 N = normalize(vNormal);
          vec2 wp = vWorld.xz;

          float macro = texture2D(uDetail, wp * 0.00035).r;
          float mid   = texture2D(uDetail, wp * 0.0022).r;
          float micro = texture2D(uDetail, wp * 0.021).r;
          float micro2= texture2D(uDetail, wp * 0.071).b;

          // perturb the normal with two octaves of detail
          float e = 1.7;
          float hC = texture2D(uDetail, wp * 0.021).r;
          float hX = texture2D(uDetail, (wp + vec2(e, 0.0)) * 0.021).r;
          float hZ = texture2D(uDetail, (wp + vec2(0.0, e)) * 0.021).r;
          vec3 Nb = normalize(N + vec3((hC - hX) * 2.2, 0.0, (hC - hZ) * 2.2));
          float nC = texture2D(uDetail, wp * 0.075).r;
          float nX = texture2D(uDetail, (wp + vec2(0.8, 0.0)) * 0.075).r;
          float nZ = texture2D(uDetail, (wp + vec2(0.0, 0.8)) * 0.075).r;
          Nb = normalize(Nb + vec3((nC - nX) * 1.1, 0.0, (nC - nZ) * 1.1));

          float slope = 1.0 - clamp(N.y, 0.0, 1.0);
          float height = vWorld.y;

          vec3 sand     = S(vec3(0.79, 0.72, 0.55));
          vec3 wetSand  = S(vec3(0.46, 0.40, 0.31));
          vec3 grass    = S(vec3(0.34, 0.38, 0.17));
          vec3 dryGrass = S(vec3(0.49, 0.46, 0.25));
          vec3 rock     = S(vec3(0.38, 0.36, 0.32));
          vec3 darkRock = S(vec3(0.22, 0.21, 0.20));
          vec3 ash      = S(vec3(0.30, 0.27, 0.25));

          vec3 col = mix(grass, dryGrass, smoothstep(0.35, 0.78, macro + mid * 0.3));
          col = mix(col, dryGrass * 0.9, smoothstep(0.55, 0.9, mid) * 0.5);

          // rock on steep ground, banded by height for strata
          float strata = sin(height * 0.22 + macro * 6.0 + mid * 3.0) * 0.5 + 0.5;
          vec3 rockCol = mix(rock, darkRock, strata * 0.55 + smoothstep(0.5, 0.9, mid) * 0.3);
          float rockMask = smoothstep(0.26, 0.52, slope + mid * 0.10);
          col = mix(col, rockCol, rockMask);

          // ash / scree on the high volcano
          col = mix(col, ash, smoothstep(250.0, 360.0, height + macro * 60.0) * 0.75);

          // beaches: sand only near sea level on gentle ground
          float beach = (1.0 - smoothstep(2.0, 11.0, height)) * (1.0 - smoothstep(0.25, 0.55, slope));
          col = mix(col, sand, beach);
          float wet = (1.0 - smoothstep(0.4, 3.2, height)) * (1.0 - smoothstep(0.30, 0.60, slope));
          col = mix(col, wetSand, wet * 0.8);

          // micro tonal break-up
          col *= 0.90 + micro * 0.18 + micro2 * 0.05;

          float ndl = max(dot(Nb, uSunDir), 0.0);
          float wrap = ndl * 0.90 + 0.10;
          float ao = clamp(vAO, 0.0, 1.0);
          vec3 amb = mix(uAmbGround, uAmbSky, clamp(Nb.y * 0.5 + 0.5, 0.0, 1.0)) * uAmbInt;
          vec3 lit = col * (amb * ao + uSunColor * wrap * (0.55 + 0.45 * ao));

          // wet sheen at the waterline
          vec3 V = normalize(cameraPosition - vWorld);
          vec3 H = normalize(V + uSunDir);
          float sheen = pow(max(dot(Nb, H), 0.0), 80.0) * wet * 0.7;
          lit += uSunColor * sheen;

          // distance haze, warmer toward the sun
          float dist = length(cameraPosition - vWorld);
          float f = 1.0 - exp(-pow(dist * uFogDensity, 1.55));
          f = clamp(f, 0.0, 0.98);
          vec3 fogc = mix(uFogColor, uFogColor * 1.05 + uSunColor * 0.22,
                          pow(max(dot(-V, uSunDir), 0.0), 4.0));
          lit = mix(lit, fogc, f);

          gl_FragColor = vec4(lit, 1.0);
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, this.material);
    mesh.frustumCulled = false;
    mesh.name = 'terrain';
    return mesh;
  }

  _buildDepthTexture() {
    const S = 512;
    const data = new Uint8Array(S * S * 4);
    for (let j = 0; j < S; j++) {
      const z = -this.half + (j / (S - 1)) * SIZE;
      for (let i = 0; i < S; i++) {
        const x = -this.half + (i / (S - 1)) * SIZE;
        const h = this.heightAt(x, z);
        const k = (j * S + i) * 4;
        data[k] = Math.min(255, Math.max(0, (-h / 90) * 255));       // water depth 0..90 m
        data[k + 1] = Math.min(255, Math.max(0, (h / 450) * 255));   // land height 0..450 m
        data[k + 2] = 128;
        data[k + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  updateUniforms({ sunDir, sunColor, ambSky, ambGround, fogColor, fogDensity, time }) {
    const u = this.material.uniforms;
    if (sunDir) u.uSunDir.value.copy(sunDir);
    if (sunColor) u.uSunColor.value.copy(sunColor);
    if (ambSky) u.uAmbSky.value.copy(ambSky);
    if (ambGround) u.uAmbGround.value.copy(ambGround);
    if (fogColor) u.uFogColor.value.copy(fogColor);
    if (fogDensity !== undefined) u.uFogDensity.value = fogDensity;
    if (time !== undefined) u.uTime.value = time;
  }
}
