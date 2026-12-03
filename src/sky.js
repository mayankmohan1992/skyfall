/* ============================================================
   Sky — analytic Preetham atmosphere + PMREM environment +
   procedural cloud deck + sun glow. All generated at runtime.
   ============================================================ */
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { WORLD } from './config.js';
import { clamp, lerp, smoothstep, sunColorForElevation, makeRadialTexture } from './util.js';

export class SkySystem {
  constructor(scene, renderer, detailTex) {
    this.scene = scene;
    this.renderer = renderer;
    this.detailTex = detailTex;
    this.elevation = WORLD.sunElevation;
    this.azimuth = WORLD.sunAzimuth;
    this.storm = 0;
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.sunColor = new THREE.Color(1, 0.85, 0.7);
    this.fogColor = new THREE.Color(0.62, 0.70, 0.78);
    this.ambSky = new THREE.Color(0.30, 0.42, 0.58);
    this.ambGround = new THREE.Color(0.16, 0.14, 0.11);
    // scratch colours for the per-frame storm blend (avoid allocating in setSun)
    this._cStormSun = new THREE.Color(0.65, 0.68, 0.72);
    this._cHorizonWarm = new THREE.Color(0.92, 0.66, 0.46);
    this._cHorizonCool = new THREE.Color(0.60, 0.68, 0.78);
    this._cStormFog = new THREE.Color(0.42, 0.45, 0.49);
    this._cAmbLow = new THREE.Color(0.20, 0.31, 0.46);
    this._cAmbHigh = new THREE.Color(0.55, 0.62, 0.72);
    this._cStormAmb = new THREE.Color(0.30, 0.33, 0.37);
    this._cAmbGround = new THREE.Color(0.12, 0.11, 0.09);
    this._glowOffset = new THREE.Vector3();

    this.sky = new Sky();
    this.sky.scale.setScalar(14000);
    this.sky.material.depthWrite = false;
    this.sky.material.toneMapped = false;
    scene.add(this.sky);

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
    this.envRT = null;

    // separate scene so PMREM only captures the atmosphere
    this.envScene = new THREE.Scene();
    this.envSky = new THREE.Mesh(this.sky.geometry, this.sky.material);
    this.envSky.scale.setScalar(1000);
    this.envScene.add(this.envSky);

    this._buildClouds();
    this._buildSunGlow();
    this.setSun(this.elevation, this.azimuth, 0, false);
    this.refreshEnvironment();
  }

  _buildClouds() {
    const geo = new THREE.SphereGeometry(11000, 48, 24);
    this.cloudMat = new THREE.ShaderMaterial({
      uniforms: {
        uDetail: { value: this.detailTex },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color(1, 0.9, 0.8) },
        uSkyTint: { value: new THREE.Color(0.7, 0.78, 0.88) },
        uTime: { value: 0 },
        uStorm: { value: 0 },
        uCoverage: { value: 0.48 },
      },
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        uniform sampler2D uDetail;
        uniform vec3 uSunDir, uSunColor, uSkyTint;
        uniform float uTime, uStorm, uCoverage;
        varying vec3 vDir;

        float cloudAt(vec2 p, float t) {
          vec2 drift = vec2(t * 0.0028, t * 0.0011);
          float a = texture2D(uDetail, p * 0.9 + drift).r;
          float b = texture2D(uDetail, p * 2.3 - drift * 1.7).g;
          float c = texture2D(uDetail, p * 5.1 + drift * 2.3).b;
          return a * 0.55 + b * 0.30 + c * 0.15;
        }

        void main() {
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0);
          // project onto a virtual cloud plane; fade at the horizon
          vec2 uv = d.xz / (h + 0.10);
          float f1 = cloudAt(uv * 0.22, uTime);
          float f2 = cloudAt(uv * 0.55 + 11.0, uTime * 0.6);
          float dens = f1 * 0.7 + f2 * 0.42;
          dens += (uStorm - 0.5) * 0.22;
          float alpha = smoothstep(uCoverage - 0.10, uCoverage + 0.20, dens);
          alpha *= smoothstep(0.015, 0.16, h);
          alpha *= 0.86;

          // light the cloud from the sun side
          float sunAmt = pow(max(dot(d, uSunDir), 0.0), 3.0);
          vec3 base = mix(vec3(0.44, 0.47, 0.52), vec3(0.96, 0.94, 0.92), smoothstep(0.2, 0.8, dens));
          vec3 col = base * uSkyTint * 0.75 + uSunColor * sunAmt * 0.55;
          col = mix(col, vec3(0.18, 0.20, 0.23), uStorm * smoothstep(0.25, 0.9, dens) * 0.7);
          gl_FragColor = vec4(col, alpha * (1.0 - uStorm * 0.15));
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      fog: false,
    });
    this.clouds = new THREE.Mesh(geo, this.cloudMat);
    this.clouds.frustumCulled = false;
    this.clouds.renderOrder = -1;
    this.clouds.visible = false; // Sky (r187) carries its own analytic cloud deck
    this.scene.add(this.clouds);
  }

  _buildSunGlow() {
    const tex = makeRadialTexture(256, 'rgba(255,255,255,1)', 'rgba(255,255,255,0)');
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color: new THREE.Color(1.0, 0.72, 0.42),
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
      transparent: true, opacity: 0.85, fog: false,
    }));
    this.glow.scale.setScalar(760);
    this.glow.renderOrder = 2;
    this.scene.add(this.glow);

    this.glowWide = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color: new THREE.Color(1.0, 0.5, 0.25),
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
      transparent: true, opacity: 0.22, fog: false,
    }));
    this.glowWide.scale.setScalar(4200);
    this.glowWide.renderOrder = 1;
    this.scene.add(this.glowWide);
  }

  setSun(elevation, azimuth, storm = this.storm, refreshEnv = true) {
    this.elevation = elevation;
    this.azimuth = azimuth;
    this.storm = storm;
    const phi = THREE.MathUtils.degToRad(90 - elevation);
    const theta = THREE.MathUtils.degToRad(azimuth);
    this.sunDir.setFromSphericalCoords(1, phi, theta);

    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(this.sunDir);
    u.turbidity.value = lerp(5.5, 16.0, storm);
    u.rayleigh.value = lerp(2.4, 1.1, storm);
    u.mieCoefficient.value = lerp(0.0045, 0.022, storm);
    u.mieDirectionalG.value = 0.8;
    u.time.value = this.elapsed || 0;

    this.sunColor.copy(sunColorForElevation(elevation));
    if (storm > 0.01) this.sunColor.lerp(this._cStormSun, storm * 0.75);

    // fog/ambient palette keyed off elevation and weather
    const t = smoothstep(2, 22, elevation);
    this.fogColor.copy(this._cHorizonWarm).lerp(this._cHorizonCool, t);
    if (storm > 0.01) this.fogColor.lerp(this._cStormFog, storm * 0.8);
    this.ambSky.copy(this._cAmbLow).lerp(this._cAmbHigh, t);
    if (storm > 0.01) this.ambSky.lerp(this._cStormAmb, storm * 0.8);
    this.ambGround.copy(this._cAmbGround);

    // sprites live on the sun bearing; update() keeps them centred on the camera
    const p = this._glowOffset.copy(this.sunDir).multiplyScalar(9000);
    this.glow.position.copy(p);
    this.glowWide.position.copy(p).multiplyScalar(0.98);
    this.glow.material.opacity = 0.20 * (1 - storm * 0.85);
    this.glowWide.material.opacity = 0.05 * (1 - storm * 0.9);

    this.cloudMat.uniforms.uSunDir.value.copy(this.sunDir);
    this.cloudMat.uniforms.uSunColor.value.copy(this.sunColor);
    this.cloudMat.uniforms.uStorm.value = storm;
    this.cloudMat.uniforms.uCoverage.value = lerp(0.50, 0.26, storm);
    this.cloudMat.uniforms.uSkyTint.value.copy(this.ambSky).multiplyScalar(1.35).addScalar(0.12);

    // r187 Sky's built-in cloud deck
    if (u.cloudCoverage) {
      u.cloudCoverage.value = lerp(0.42, 0.72, storm);
      u.cloudDensity.value = lerp(0.68, 0.92, storm);
      u.cloudElevation.value = lerp(0.42, 0.55, storm);
      u.cloudScale.value = 0.00022;
      u.cloudSpeed.value = 0.000012;
      u.showSunDisc.value = 1;
      u.time.value = this.elapsed || 0;
    }

    if (refreshEnv) this.refreshEnvironment();
  }

  refreshEnvironment() {
    if (this.envRT) this.envRT.dispose();
    this.envRT = this.pmrem.fromScene(this.envScene, 0.03);
    this.scene.environment = this.envRT.texture;
  }

  update(dt, camera) {
    this.elapsed = (this.elapsed || 0) + dt;
    this.cloudMat.uniforms.uTime.value = this.elapsed;
    const u = this.sky.material.uniforms;
    if (u.time) u.time.value = this.elapsed;
    // keep the dome and sky centred on the viewer so they never clip
    this.clouds.position.copy(camera.position);
    this.sky.position.copy(camera.position);
    // the sun sprites must ride with the camera too, or they parallax away
    // from the analytic sun disc as the aircraft crosses the archipelago
    this._glowOffset.copy(camera.position).addScaledVector(this.sunDir, 9000);
    this.glow.position.copy(this._glowOffset);
    this.glowWide.position.copy(this._glowOffset).addScaledVector(this.sunDir, -180);
  }
}
