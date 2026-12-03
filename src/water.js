/* ============================================================
   Ocean — 5-wave analytic swell, shore-depth shading, foam,
   sun glitter and atmospheric haze. Single draw call.
   ============================================================ */
import * as THREE from 'three';
import { WORLD } from './config.js';

const WAVES = /* glsl */`
  // dir.xy (xz), amplitude, wavelength, speed, phase
  const int NW = 5;
  vec4 W0 = vec4( 0.86,  0.51, 1.35, 235.0);
  vec4 W1 = vec4( 0.94, -0.34, 0.70, 121.0);
  vec4 W2 = vec4( 0.62,  0.78, 0.34,  64.0);
  vec4 W3 = vec4(-0.30,  0.95, 0.16,  31.0);
  vec4 W4 = vec4( 0.99,  0.12, 0.07,  17.0);
  #define GRAV 9.81
  float wavePhase(vec2 p, vec4 w, float t) {
    float k = 6.2831853 / w.w;
    return dot(normalize(w.xy), p) * k + t * sqrt(GRAV * k) + w.z * 6.2831;
  }
`;

export class Ocean {
  constructor(detailTex, depthTex, terrain) {
    this.terrain = terrain;
    const geo = new THREE.PlaneGeometry(16000, 16000, 300, 300);
    geo.rotateX(-Math.PI / 2);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDetail: { value: detailTex },
        uDepth: { value: depthTex },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color(1, 0.85, 0.7) },
        uFogColor: { value: new THREE.Color(0.62, 0.70, 0.78) },
        uFogDensity: { value: WORLD.fogDensity },
        uSkyTop: { value: new THREE.Color(0.16, 0.34, 0.62) },
        uStorm: { value: 0 },
        uCamY: { value: 100 },
      },
      vertexShader: /* glsl */`
        uniform float uTime;
        uniform float uStorm;
        uniform sampler2D uDepth;
        varying vec3 vWorld;
        varying vec2 vUvDepth;
        ${WAVES}
        void main() {
          vec3 p = position;
          float depth = texture2D(uDepth, (p.xz + 4000.0) / 8000.0).r * 90.0;
          float shoal = smoothstep(1.0, 12.0, depth);
          float amp = 1.0 + uStorm * 0.9;
          float y = 0.0;
          y += W0.z * sin(wavePhase(p.xz, W0, uTime)) * 0.85;
          y += W1.z * sin(wavePhase(p.xz, W1, uTime)) * 0.80;
          y += W2.z * sin(wavePhase(p.xz, W2, uTime)) * 0.78;
          y += W3.z * sin(wavePhase(p.xz, W3, uTime)) * 0.70;
          y += W4.z * sin(wavePhase(p.xz, W4, uTime)) * 0.55;
          p.y += y * amp * mix(0.35, 1.0, shoal);
          vWorld = p;
          vUvDepth = (p.xz + 4000.0) / 8000.0;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        uniform float uTime, uFogDensity, uStorm, uCamY;
        uniform sampler2D uDetail, uDepth;
        uniform vec3 uSunDir, uSunColor, uFogColor, uSkyTop;
        varying vec3 vWorld;
        varying vec2 vUvDepth;
        ${WAVES}

        vec3 S(vec3 c){ return pow(c, vec3(2.2)); }

        vec3 waveNormal(vec2 p, float t, float dist) {
          vec3 n = vec3(0.0, 1.0, 0.0);
          float fade1 = 1.0 - smoothstep(900.0, 4200.0, dist);
          float fade2 = 1.0 - smoothstep(180.0, 1400.0, dist);
          vec4 ws[5];
          ws[0] = W0; ws[1] = W1; ws[2] = W2; ws[3] = W3; ws[4] = W4;
          for (int i = 0; i < 5; i++) {
            vec4 w = ws[i];
            float k = 6.2831853 / w.w;
            vec2 d = normalize(w.xy);
            float ph = dot(d, p) * k + t * sqrt(GRAV * k) + w.z * 6.2831;
            float slope = w.z * k * cos(ph) * (i > 2 ? fade2 : fade1);
            n.x -= d.x * slope;
            n.z -= d.y * slope;
          }
          return normalize(n);
        }

        void main() {
          vec2 wp = vWorld.xz;
          float depth = texture2D(uDepth, vUvDepth).r * 90.0;
          float dist = length(cameraPosition - vWorld);

          vec3 N = waveNormal(wp, uTime, dist);

          // fine ripples from the baked noise texture, two scrolling layers
          vec2 wdir = vec2(0.86, 0.51);
          float rs = 0.0045;
          float t1 = uTime * 0.045;
          float r0 = texture2D(uDetail, wp * rs + wdir * t1).r;
          float rx = texture2D(uDetail, (wp + vec2(3.0, 0.0)) * rs + wdir * t1).r;
          float rz = texture2D(uDetail, (wp + vec2(0.0, 3.0)) * rs + wdir * t1).r;
          float r0b = texture2D(uDetail, wp * rs * 2.7 - wdir * t1 * 1.7).g;
          float rxb = texture2D(uDetail, (wp + vec2(1.4, 0.0)) * rs * 2.7 - wdir * t1 * 1.7).g;
          float rzb = texture2D(uDetail, (wp + vec2(0.0, 1.4)) * rs * 2.7 - wdir * t1 * 1.7).g;
          float rippleFade = 1.0 - smoothstep(120.0, 1600.0, dist);
          N = normalize(N + vec3((r0 - rx) * 1.35 + (r0b - rxb) * 0.7, 0.0,
                                (r0 - rz) * 1.35 + (r0b - rzb) * 0.7) * rippleFade);

          // very fine chop close to the camera (metre-scale, breaks tiling)
          float fineFade = 1.0 - smoothstep(50.0, 420.0, dist);
          if (fineFade > 0.001) {
            vec2 fp = wp * 0.075 + vec2(uTime * 0.06, uTime * 0.045);
            float f0 = texture2D(uDetail, fp).b;
            float fx = texture2D(uDetail, fp + vec2(0.012, 0.0)).b;
            float fz = texture2D(uDetail, fp + vec2(0.0, 0.012)).b;
            N = normalize(N + vec3((f0 - fx) * 6.0, 0.0, (f0 - fz) * 6.0) * fineFade);
          }

          // deep / shallow water body colour
          vec3 deep = S(vec3(0.012, 0.055, 0.085));
          vec3 mid  = S(vec3(0.020, 0.150, 0.190));
          vec3 sand = S(vec3(0.120, 0.330, 0.310));
          float shallow = 1.0 - smoothstep(0.5, 26.0, depth);
          vec3 water = mix(deep, mid, smoothstep(0.0, 30.0, depth + 6.0));
          water = mix(water, sand, shallow * 0.85);

          vec3 V = normalize(cameraPosition - vWorld);
          vec3 R = reflect(-V, N);
          float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
          fres = clamp(fres, 0.02, 0.92);

          vec3 skyRef = mix(uFogColor, uSkyTop, pow(clamp(R.y, 0.0, 1.0), 0.55));
          skyRef = mix(skyRef, uSunColor * 1.1, pow(max(dot(R, uSunDir), 0.0), 6.0) * 0.55);

          vec3 col = mix(water, skyRef, fres);

          // sun glitter — a narrow specular path, no procedural blobs
          vec3 H = normalize(V + uSunDir);
          float spec = pow(max(dot(N, H), 0.0), 620.0) * (1.0 - smoothstep(500.0, 5000.0, dist));
          col += uSunColor * spec * 1.1;

          // crest + shore foam
          float crest = 0.0;
          float ph0 = wavePhase(wp, W0, uTime);
          float ph1 = wavePhase(wp, W1, uTime);
          float ph2 = wavePhase(wp, W2, uTime);
          crest = (sin(ph0) * 0.85 + sin(ph1) * 0.8 + sin(ph2) * 0.78) / 2.43;
          float crestFoam = smoothstep(0.80, 1.0, crest) * uStorm * 0.9;
          float shoreBand = 1.0 - smoothstep(0.0, 3.0 + uStorm * 2.5, depth);
          vec2 fuv = wp * 0.035 + vec2(uTime * 0.018, uTime * 0.011);
          float fn = texture2D(uDetail, fuv).r * 0.6 + texture2D(uDetail, fuv * 2.4).g * 0.4;
          float shoreFoam = smoothstep(0.48, 0.92, shoreBand * 0.7 + fn * 0.55 - 0.10);
          float foam = clamp(crestFoam * 0.7 + shoreFoam * 0.6, 0.0, 1.0);
          vec3 foamCol = S(vec3(0.93, 0.96, 0.97)) * (uSunColor * 0.55 + 0.55);
          col = mix(col, foamCol, foam * 0.9);

          // crash whitewater fades quickly with depth
          col = mix(col, water * 0.9 + foamCol * 0.35, smoothstep(24.0, 48.0, depth) * 0.0);

          // atmospheric haze, dense toward the horizon
          float f = 1.0 - exp(-pow(dist * uFogDensity, 1.6));
          f = clamp(f, 0.0, 0.985);
          vec3 fogc = mix(uFogColor, uFogColor + uSunColor * 0.22,
                          pow(max(dot(-V, uSunDir), 0.0), 3.0));
          col = mix(col, fogc, f);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.position.y = -0.06;
    this.mesh.renderOrder = 0;
    this.mesh.name = 'ocean';
  }

  update(dt, elapsed, sunDir, sunColor, fogColor, fogDensity, storm, camY) {
    const u = this.material.uniforms;
    u.uTime.value = elapsed;
    u.uSunDir.value.copy(sunDir);
    u.uSunColor.value.copy(sunColor);
    u.uFogColor.value.copy(fogColor);
    u.uFogDensity.value = fogDensity;
    u.uStorm.value = storm;
    u.uCamY.value = camY;
    u.uSkyTop.value.setRGB(0.10, 0.24, 0.48).lerp(new THREE.Color(0.42, 0.52, 0.62), storm * 0.8);
  }
}
