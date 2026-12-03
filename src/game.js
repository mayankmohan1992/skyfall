/* ============================================================
   Game — ring course, race state, chase/cockpit camera,
   storm weather, rain and crash handling.
   ============================================================ */
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { COURSE, START, WORLD } from './config.js';
import { clamp, lerp, smoothstep, damp } from './util.js';

let _glowTex = null;
function makeGlowTexture() {
  if (_glowTex) return _glowTex;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.12, 'rgba(255,232,190,0.9)');
  g.addColorStop(0.35, 'rgba(255,190,120,0.28)');
  g.addColorStop(1.0, 'rgba(255,170,90,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  _glowTex = new THREE.CanvasTexture(c);
  return _glowTex;
}

export class Game {
  constructor(scene, camera, terrain, sky, flight, aircraft, audio, hud) {
    this.scene = scene;
    this.camera = camera;
    this.terrain = terrain;
    this.sky = sky;
    this.flight = flight;
    this.aircraft = aircraft;
    this.audio = audio;
    this.hud = hud;

    this.state = 'menu';
    this.time = 0;
    this.raceTime = 0;
    this.raceStarted = false;
    this.nextRing = 0;
    this.crashes = 0;
    this.cameraMode = 'chase';
    this.storm = 0;
    this.stormTarget = 0;
    this.elevation = WORLD.sunElevation;
    this.azimuth = WORLD.sunAzimuth;
    this.shake = 0;
    this.flash = 0;
    this.lightningTimer = 6;
    this.bestTime = parseFloat(localStorage.getItem('skyfall.best') || '0') || 0;

    this.lookTarget = new THREE.Vector3();
    this.camPos = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._desired = new THREE.Vector3();
    this._lookDesired = new THREE.Vector3();
    this._cockpitLocal = new THREE.Vector3();
    this._cockpitLook = new THREE.Vector3();
    this._q = new THREE.Quaternion();

    this.rings = [];
    this._buildRings();
    this._buildRain();
    this._buildBeacon();

    this.flight.reset(START.x, START.y, START.z, START.heading);
    this.aircraft.group.position.copy(this.flight.pos);
    this.aircraft.group.quaternion.copy(this.flight.quat);
    this.camPos.copy(this.flight.pos).add(new THREE.Vector3(0, 6, 22));
    this.lookTarget.copy(this.flight.pos);

    this.hud.setGame(this);
  }

  _buildRings() {
    const geo = new THREE.TorusGeometry(19, 1.35, 10, 64);
    const glowGeo = new THREE.CircleGeometry(18.2, 48);
    // 8 navigation bulbs around the gate, merged once and shared by every ring
    const bulbParts = [];
    const bulbGeo = new THREE.SphereGeometry(0.42, 8, 6);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const b = bulbGeo.clone();
      b.translate(Math.cos(a) * 19, Math.sin(a) * 19, 0);
      bulbParts.push(b);
    }
    bulbGeo.dispose();
    const bulbsGeo = BufferGeometryUtils.mergeGeometries(bulbParts, false);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xbff4ff, toneMapped: false });
    for (const i of bulbParts) i.dispose();

    for (let i = 0; i < COURSE.length; i++) {
      // course rows are [x, z, altitude]
      const [x, z, y0] = COURSE[i];
      const y = Math.max(y0, this.terrain.heightAt(x, z) + 75);
      const g = new THREE.Group();
      g.position.set(x, y, z);

      const mat = new THREE.MeshBasicMaterial({
        color: 0x4fd8ff, transparent: true, opacity: 0.85, toneMapped: false,
      });
      const torus = new THREE.Mesh(geo, mat);
      g.add(torus);

      const glowMat = new THREE.MeshBasicMaterial({
        color: 0x2ec8ff, transparent: true, opacity: 0.055, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      });
      const glow = new THREE.Mesh(glowGeo, glowMat);
      g.add(glow);

      // all eight bulbs in one mesh: 1 draw call instead of 8
      const bulbs = new THREE.Mesh(bulbsGeo, bulbMat);
      g.add(bulbs);

      // orient the gate perpendicular to the course
      const prev = COURSE[Math.max(0, i - 1)];
      const next = COURSE[Math.min(COURSE.length - 1, i + 1)];
      const dir = new THREE.Vector3(next[0] - prev[0], 0, next[2] - prev[2]);
      if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1); else dir.normalize();
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), dir, new THREE.Vector3(0, 1, 0));
      g.quaternion.setFromRotationMatrix(m);

      this.scene.add(g);
      this.rings.push({ group: g, torus, glow, bulbs, mat, glowMat, pos: g.position.clone(), dir, state: 'idle', fade: 0, baseY: y });
    }
  }

  _buildBeacon() {
    // a soft vertical shaft + glow marking the live gate, visible for miles
    const geo = new THREE.CylinderGeometry(2.2, 6.0, 320, 10, 1, true);
    this.beaconMat = new THREE.MeshBasicMaterial({
      color: 0xffb24a, transparent: true, opacity: 0.055, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    });
    this.beacon = new THREE.Mesh(geo, this.beaconMat);
    this.beacon.frustumCulled = false;
    this.scene.add(this.beacon);

    const tex = makeGlowTexture();
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color: 0xffb24a, transparent: true, opacity: 0.5,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false,
    }));
    this.halo.scale.setScalar(110);
    this.scene.add(this.halo);
  }

  _updateBeacon() {
    const r = this.rings[this.nextRing];
    if (!r || this.state === 'finished') {
      this.beacon.visible = false;
      this.halo.visible = false;
      return;
    }
    this.beacon.visible = true;
    this.halo.visible = true;
    this.beacon.position.set(r.pos.x, r.pos.y + 120, r.pos.z);
    this.halo.position.copy(r.pos);
    const pulse = 0.5 + Math.sin(this.time * 2.4) * 0.12;
    const d = this.flight.pos.distanceTo(r.pos);
    this.halo.material.opacity = pulse * smoothstep(90, 420, d);
    this.halo.scale.setScalar(104 + Math.sin(this.time * 2.4) * 8);
  }

  _buildRain() {
    const COUNT = 2400;
    const pos = new Float32Array(COUNT * 2 * 3);
    for (let i = 0; i < COUNT; i++) {
      const x = (Math.random() * 2 - 1) * 280;
      const y = Math.random() * 300;
      const z = (Math.random() * 2 - 1) * 280;
      const k = i * 6;
      pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
      pos[k + 3] = x + 0.35; pos[k + 4] = y + 2.4; pos[k + 5] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rainMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uCam: { value: new THREE.Vector3() },
        uOpacity: { value: 0 },
      },
      vertexShader: /* glsl */`
        uniform float uTime;
        uniform vec3 uCam;
        varying float vA;
        void main() {
          vec3 p = position;
          p.y = mod(p.y - uTime * 55.0, 300.0);
          p.xz = mod(p.xz - uCam.xz + 280.0, 560.0) - 280.0 + uCam.xz;
          p.y += uCam.y - 110.0;
          vA = 1.0 - length(p.xz - uCam.xz) / 300.0;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uOpacity;
        varying float vA;
        void main() {
          gl_FragColor = vec4(0.72, 0.80, 0.88, uOpacity * clamp(vA, 0.0, 1.0) * 0.55);
        }
      `,
      transparent: true, depthWrite: false,
    });
    this.rain = new THREE.LineSegments(geo, this.rainMat);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.scene.add(this.rain);

    // splash ring for water crashes
    const splashGeo = new THREE.RingGeometry(1, 2.2, 32);
    this.splashMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
    });
    this.splash = new THREE.Mesh(splashGeo, this.splashMat);
    this.splash.rotation.x = -Math.PI / 2;
    this.splash.visible = false;
    this.scene.add(this.splash);
  }

  start() {
    this.state = 'flying';
    this.time = 0;
    this.raceTime = 0;
    this.raceStarted = true;
    this.nextRing = 0;
    this.crashes = 0;
    this.shake = 0;
    this.flash = 0;
    this.splash.visible = false;
    this.splashMat.opacity = 0;
    this.flight.reset(START.x, START.y, START.z, START.heading);
    this._resetRings();
    this.hud.showHud(true);
    this.hud.toast('FOLLOW THE GATES', 2600);
    if (this.audio) this.audio.startEngine();
  }

  _resetRings() {
    for (const r of this.rings) {
      r.state = 'idle';
      r.fade = 0;
      r.group.visible = true;
      r.group.scale.setScalar(1);
      r.mat.opacity = 0.85;
      r.glowMat.opacity = 0.055;
      r.torus.material.color.setHex(0x4fd8ff);
      r.glowMat.color.setHex(0x2ec8ff);
    }
    this._highlightRing(0);
  }

  restart() {
    this.start();
  }

  toMenu() {
    this.state = 'menu';
    this.raceTime = 0;
    this.raceStarted = false;
    this.nextRing = 0;
    this.crashes = 0;
    this.shake = 0;
    this.flash = 0;
    this.flight.reset(START.x, START.y, START.z, START.heading);
    this.aircraft.group.position.copy(this.flight.pos);
    this.aircraft.group.quaternion.copy(this.flight.quat);
    this.camPos.copy(this.flight.pos).add(new THREE.Vector3(0, 6, 22));
    this.lookTarget.copy(this.flight.pos);
    this._resetRings();
    this.splash.visible = false;
    this.splashMat.opacity = 0;
    this.hud.showHud(false);
    this.hud.showPause(false);
    if (this.audio) this.audio.setPaused(false);
  }

  pause() {
    if (this.state !== 'flying') return;
    this.state = 'paused';
    this.hud.showPause(true);
    if (this.audio) this.audio.setPaused(true);
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'flying';
    this.hud.showPause(false);
    if (this.audio) this.audio.setPaused(false);
  }

  _highlightRing(i) {
    this.rings.forEach((r, k) => {
      if (r.state !== 'idle') return;
      const active = k === i;
      r.torus.material.color.setHex(active ? 0xffb24a : 0x4fd8ff);
      r.glowMat.color.setHex(active ? 0xff9a2e : 0x2ec8ff);
      r.mat.opacity = active ? 1.0 : 0.55;
      r.glowMat.opacity = active ? 0.10 : 0.035;
    });
  }

  setTimeOfDay(elev, refreshEnv = true) {
    this.elevation = elev;
    this.sky.setSun(elev, this.azimuth, this.storm, refreshEnv);
    this._applySkyToScene();
  }

  setStorm(on) {
    this.stormTarget = on ? 1 : 0;
    if (on) this.lightningTimer = 4 + Math.random() * 4;
  }

  _applySkyToScene() {
    const sky = this.sky;
    this.terrain.updateUniforms({
      sunDir: sky.sunDir, sunColor: sky.sunColor,
      ambSky: sky.ambSky, ambGround: sky.ambGround,
      fogColor: sky.fogColor,
      fogDensity: this.fogDensity(),
    });
    this.scene.fog.color.copy(sky.fogColor);
    this.scene.fog.density = this.fogDensity();
  }

  fogDensity() {
    return lerp(WORLD.fogDensity, 0.00021, this.storm);
  }

  updateCamera(dt) {
    const f = this.flight;
    const fwd = f.forward(this._tmp);
    this.aircraft.group.visible = this.cameraMode !== 'cockpit';
    if (this.cameraMode === 'cockpit') {
      this._cockpitLocal.set(0, 1.3, 0.4).applyQuaternion(f.quat).add(f.pos);
      this.camera.position.copy(this._cockpitLocal);
      this._cockpitLook.set(0, 0.6, -40).applyQuaternion(f.quat).add(f.pos);
      this.camera.up.set(0, 1, 0).applyQuaternion(f.quat);
      this.camera.lookAt(this._cockpitLook);
      this.camera.fov = lerp(this.camera.fov, 74, 1 - Math.exp(-4 * dt));
    } else {
      const up = this._up.set(0, 1, 0).applyQuaternion(f.quat);
      const desired = this._desired.copy(f.pos)
        .addScaledVector(fwd, -13.5)
        .addScaledVector(up, 4.2);
      const k = 1 - Math.exp(-5.2 * dt);
      this.camPos.lerp(desired, k);
      // keep the chase camera above the sea and out of the terrain
      const g = this.terrain.heightAt(this.camPos.x, this.camPos.z);
      this.camPos.y = Math.max(this.camPos.y, Math.max(3.5, g + 2.5));

      const lookDesired = this._lookDesired.copy(f.pos).addScaledVector(fwd, 32).addScaledVector(up, 1.6);
      this.lookTarget.lerp(lookDesired, 1 - Math.exp(-9 * dt));
      this.camera.position.copy(this.camPos);
      this.camera.up.set(0, 1, 0).lerp(up, 0.35).normalize();
      this.camera.lookAt(this.lookTarget);
      const targetFov = clamp(58 + f.speed * 0.105, 58, 80);
      this.camera.fov = damp(this.camera.fov, targetFov, 4, dt);
    }

    // shake: speed buffet, g-load and storm turbulence
    const t = this.time;
    const amp = 0.06 + f.speed * 0.0016 + Math.abs(f.gLoad - 1) * 0.10 + this.storm * 0.16 + this.shake;
    this.camera.rotateX(Math.sin(t * 23.1) * 0.0016 * amp * 10);
    this.camera.rotateY(Math.sin(t * 19.7 + 1.2) * 0.0014 * amp * 10);
    this.camera.rotateZ(Math.sin(t * 27.3 + 2.4) * 0.0018 * amp * 10);
    this.camera.updateProjectionMatrix();
  }

  _collect(i) {
    const r = this.rings[i];
    r.state = 'collected';
    r.fade = 0;
    r.mat.opacity = 1;
    this.audio && this.audio.chime(i, this.rings.length);
    this.nextRing = i + 1;
    this.hud.ringCollected(i + 1, this.rings.length);
    if (i + 1 >= this.rings.length) {
      this._finish();
    } else {
      this._highlightRing(i + 1);
    }
  }

  _finish() {
    this.state = 'finished';
    const t = this.raceTime;
    const best = this.bestTime === 0 || t < this.bestTime;
    if (best) {
      this.bestTime = t;
      localStorage.setItem('skyfall.best', String(t));
    }
    this.hud.showFinish(t, this.bestTime, best, this.crashes);
    this.audio && this.audio.finish();
    this.hud.showHud(false);
  }

  _crash(kind) {
    if (this.state !== 'flying') return;
    this.flight.alive = false;
    this.state = 'crashed';
    this.crashTimer = 0;
    this.crashes++;
    this.shake = 0.6;
    this.audio && this.audio.splash(kind === 'water');
    if (kind === 'water') {
      this.splash.position.set(this.flight.pos.x, 0.4, this.flight.pos.z);
      this.splash.visible = true;
      this.splash.scale.setScalar(1);
      this.splashMat.opacity = 0.65;
    }
    this.hud.toast(kind === 'water' ? 'SPLASHDOWN' : 'IMPACT', 2000);
    this.hud.flashDamage();
  }

  _respawn() {
    const i = Math.max(0, this.nextRing - 1);
    const r = this.rings[Math.max(0, Math.min(i, this.rings.length - 1))];
    const back = r.dir.clone().multiplyScalar(-120);
    const p = r.pos.clone().add(back);
    const heading = Math.atan2(r.dir.x, r.dir.z);
    this.flight.reset(p.x, Math.max(p.y, this.terrain.heightAt(p.x, p.z) + 90), p.z, heading);
    this.flight.alive = true;
    this.camPos.copy(this.flight.pos).add(new THREE.Vector3(0, 6, 22));
    this.lookTarget.copy(this.flight.pos);
    this.state = 'flying';
    this.shake = 0;
    this.hud.toast(`RESUME AT GATE ${Math.min(this.nextRing, this.rings.length)}`, 2200);
  }

  update(dt, input) {
    this.time += dt;
    const sky = this.sky;

    // weather blend
    if (Math.abs(this.storm - this.stormTarget) > 0.001) {
      this.storm = damp(this.storm, this.stormTarget, 0.8, dt);
      sky.setSun(this.elevation, this.azimuth, this.storm, false);
      this._applySkyToScene();
      this.rainMat.uniforms.uOpacity.value = this.storm;
      this.rain.visible = this.storm > 0.02;
    }

    // lightning
    if (this.storm > 0.5 && this.state === 'flying') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 7 + Math.random() * 12;
        this.flash = 1;
        this.audio && this.audio.thunder();
      }
    }
    this.flash = Math.max(0, this.flash - dt * 2.6);
    this.hud.setFlash(this.flash * 0.5);

    this.rainMat.uniforms.uTime.value = this.time;
    this.rainMat.uniforms.uCam.value.copy(this.camera.position);

    // ring animation
    this._updateBeacon();
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (r.state === 'collected') {
        r.fade += dt;
        const k = r.fade / 0.7;
        r.group.scale.setScalar(1 + k * 0.9);
        r.mat.opacity = Math.max(0, 0.9 * (1 - k));
        r.glowMat.opacity = Math.max(0, 0.1 * (1 - k));
        if (k >= 1) { r.group.visible = false; r.state = 'done'; }
      } else if (r.state === 'idle') {
        const active = i === this.nextRing;
        const pulse = 1 + Math.sin(this.time * (active ? 3.2 : 1.4) + i) * (active ? 0.025 : 0.012);
        r.group.scale.setScalar(pulse);
        if (active) r.glowMat.opacity = 0.08 + Math.sin(this.time * 3.2) * 0.03;
      }
    }

    if (this.state === 'crashed') {
      this.crashTimer += dt;
      if (this.splash.visible) {
        this.splash.scale.setScalar(1 + this.crashTimer * 26);
        this.splashMat.opacity = Math.max(0, 0.65 - this.crashTimer * 0.5);
        if (this.splashMat.opacity <= 0.01) this.splash.visible = false;
      }
      this.shake = Math.max(0, this.shake - dt * 1.4);
      if (this.crashTimer > 1.5) this._respawn();
      this.aircraft.group.position.copy(this.flight.pos);
      this.updateCamera(dt);
      return;
    }

    if (this.state === 'menu') {
      // slow orbit above the start for the title screen
      const a = this.time * 0.055;
      const cx = this.flight.pos.x + Math.sin(a) * 260;
      const cz = this.flight.pos.z + Math.cos(a) * 260;
      this.camera.position.set(cx, this.flight.pos.y + 45 + Math.sin(this.time * 0.2) * 10, cz);
      this.camera.lookAt(this.flight.pos.x, this.flight.pos.y + 15, this.flight.pos.z);
      this.camera.fov = 55;
      this.camera.updateProjectionMatrix();
      this.aircraft.group.position.copy(this.flight.pos);
      this.aircraft.group.quaternion.copy(this.flight.quat);
      this.aircraft.setControlSurfaces(0, 0, 0, this.time);
      return;
    }

    if (this.state === 'flying' || this.state === 'finished') {
      if (this.state === 'flying') {
        if (this.raceStarted) this.raceTime += dt;
        const res = this.flight.update(dt, input, { storm: this.storm });
        this.aircraft.group.position.copy(this.flight.pos);
        this.aircraft.group.quaternion.copy(this.flight.quat);
        this.aircraft.controls.throttle = this.flight.throttle;
        this.aircraft.setControlSurfaces(this.flight.ctrl.pitch, this.flight.ctrl.roll, this.flight.ctrl.yaw, this.time);

        if (res.crash) this._crash(res.crash);

        // gate detection
        if (this.nextRing < this.rings.length) {
          const r = this.rings[this.nextRing];
          if (this.flight.pos.distanceTo(r.pos) < 23) this._collect(this.nextRing);
        }
        // instruments at ~20 Hz; the 3D scene still runs at full rate
        this._hudTick = (this._hudTick || 0) + 1;
        if (this._hudTick % 3 === 0 && this.nextRing < this.rings.length) {
          this.hud.updateFlight(res, this.rings[this.nextRing], this.raceTime);
        }

        if (this.flight.throttle !== undefined) this.audio && this.audio.updatePlane(this.flight, this.storm);
      } else {
        // glide on after the finish
        this.flight.update(dt, { pitch: 0, roll: 0, yaw: 0, boost: false, brake: false }, { storm: this.storm });
        this.aircraft.group.position.copy(this.flight.pos);
        this.aircraft.group.quaternion.copy(this.flight.quat);
        if (this.flight.checkCollision()) {
          this.flight.reset(this.flight.pos.x, this.flight.pos.y + 40, this.flight.pos.z, 0);
        }
      }
      // trail effect
      this.updateCamera(dt);
    }
  }
}
