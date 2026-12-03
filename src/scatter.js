/* ============================================================
   Scatter — instanced palms, boulders, gulls, lighthouse and a
   couple of sailboats. Every mesh is generated here at runtime.
   ============================================================ */
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, mulberry32, Noise, smoothstep } from './util.js';

/* ---------- palm geometry ---------- */
function palmTrunkGeometry() {
  const geo = new THREE.CylinderGeometry(0.34, 0.62, 10, 5, 6, false);
  geo.translate(0, 5, 0);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const bend = Math.pow(y / 10, 1.7) * 2.2;
    p.setX(i, p.getX(i) + bend);
    p.setZ(i, p.getZ(i) + Math.sin(y * 0.5) * 0.12);
  }
  geo.computeVertexNormals();
  return geo;
}

function frondGeometry(len = 4.4, wid = 1.05) {
  const seg = 5;
  const g = new THREE.PlaneGeometry(wid, len, 1, seg);
  g.translate(0, len / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    // clamp: floating point can leave the first row a hair below 0, and
    // Math.pow(negative, 2.1) is NaN — which poisoned the merged crown.
    const t = clamp(y / len, 0, 1);
    // taper to a point and droop away from the crown
    p.setX(i, p.getX(i) * (1 - t * 0.9));
    p.setZ(i, -Math.pow(t, 2.1) * len * 0.42);
    p.setY(i, y * (1 - Math.pow(t, 2.4) * 0.18));
  }
  g.computeVertexNormals();
  return g;
}

function palmCrownGeometry() {
  const parts = [];
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.sin(i * 3.7) * 0.14;
    const g = frondGeometry(3.9 + (i % 3) * 0.55, 0.95);
    g.rotateX(Math.PI / 2 - 0.42 - (i % 4) * 0.10);
    g.rotateY(a);
    g.translate(Math.sin(a) * 0.25, 10.1, Math.cos(a) * 0.25);
    parts.push(g);
  }
  // a few dead fronds hanging below
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.5;
    const g = frondGeometry(2.7, 0.7);
    g.rotateX(Math.PI / 2 + 0.55);
    g.rotateY(a);
    g.translate(0, 9.7, 0);
    parts.push(g);
  }
  return BufferGeometryUtils.mergeGeometries(parts, false);
}

/* ---------- lighthouse stripe texture ---------- */
function stripeTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 512;
  const ctx = c.getContext('2d');
  const n = new Noise(5);
  for (let y = 0; y < 512; y++) {
    const band = Math.floor((y / 512) * 6);
    const isRed = band % 2 === 1;
    for (let x = 0; x < 64; x++) {
      const v = 0.88 + n.noise2(x * 0.12, y * 0.09) * 0.10;
      const col = isRed ? [196 * v, 58 * v, 44 * v] : [238 * v, 234 * v, 224 * v];
      ctx.fillStyle = `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Scatter {
  constructor(terrain, detailTex) {
    this.terrain = terrain;
    this.group = new THREE.Group();
    this.group.name = 'scatter';
    this.time = 0;
    const rand = mulberry32(424242);

    this._palms(rand);
    this._forest(rand);
    this._rocks(rand);
    this._birds(rand);
    this._lighthouse();
    this._boats();
  }

  _slopeOk(x, z, maxSlope = 0.42) {
    const n = this.terrain.normalAt(x, z);
    return 1 - n.y < maxSlope;
  }

  _palms(rand) {
    const site = [];
    let guard = 0;
    while (site.length < 2000 && guard++ < 160000) {
      const x = (rand() * 2 - 1) * 3400;
      const z = (rand() * 2 - 1) * 3400;
      const h = this.terrain.heightAt(x, z);
      if (h < 1.6 || h > 70) continue;
      if (!this._slopeOk(x, z, 0.30)) continue;
      // strongly favour the coastal belt
      if (rand() > clamp(1.25 - h / 60, 0.20, 1)) continue;
      site.push([x, h, z]);
    }

    const trunkGeo = palmTrunkGeometry();
    const crownGeo = palmCrownGeometry();
    const bark = new THREE.MeshStandardMaterial({ color: 0x6a5741, roughness: 0.95, metalness: 0 });
    // keep the vertex shader wind cheap: one material shared by every crown
    const leaf = new THREE.MeshStandardMaterial({
      color: 0x5f7a37, roughness: 0.82, metalness: 0,
      alphaTest: 0.38, side: THREE.DoubleSide,
      map: this._frondTex || (this._frondTex = makeFrond()),
    });
    this._windUniform = { value: 0 };
    leaf.onBeforeCompile = (shader) => {
      shader.uniforms.uWind = this._windUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uWind;')
        .replace('#include <begin_vertex>', /* glsl */`
          #include <begin_vertex>
          #ifdef USE_INSTANCING
            float seed = instanceMatrix[3].x * 0.021 + instanceMatrix[3].z * 0.017;
            float sway = sin(uWind * 1.15 + seed) * 0.55 + sin(uWind * 2.3 + seed * 2.0) * 0.18;
            transformed.x += sway * pow(max(position.y - 8.0, 0.0), 1.3) * 0.055;
            transformed.z += sway * pow(max(position.y - 8.0, 0.0), 1.3) * 0.035;
          #endif
        `);
    };

    const trunks = new THREE.InstancedMesh(trunkGeo, bark, site.length);
    const crowns = new THREE.InstancedMesh(crownGeo, leaf, site.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const col = new THREE.Color();
    for (let i = 0; i < site.length; i++) {
      const [x, h, z] = site[i];
      const sc = 0.6 + rand() * 0.85;
      pos.set(x, h - 0.2, z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI * 2);
      // lean with the prevailing wind
      const lean = new THREE.Quaternion().setFromEuler(new THREE.Euler((rand() - 0.5) * 0.12, 0, 0.06 + rand() * 0.08));
      q.multiply(lean);
      s.set(sc, sc * (0.9 + rand() * 0.25), sc);
      m.compose(pos, q, s);
      trunks.setMatrixAt(i, m);
      crowns.setMatrixAt(i, m);
      col.setHSL(0.20 + rand() * 0.07, 0.32 + rand() * 0.2, 0.28 + rand() * 0.13);
      crowns.setColorAt(i, col);
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    crowns.instanceColor.needsUpdate = true;
    trunks.frustumCulled = false;
    crowns.frustumCulled = false;
    this.group.add(trunks, crowns);
    this.palmCount = site.length;
  }

  _forest(rand) {
    const COUNT = 2600;
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.55, 5.2, 5);
    trunkGeo.translate(0, 2.6, 0);
    const blobs = [];
    // the two larger masses keep their round silhouette; the small fillers are
    // low-poly because flat shading hides the facets at their size
    const offs = [[0, 6.4, 0, 2.5, 1], [1.1, 5.7, 0.5, 1.7, 0], [-1.0, 5.9, -0.4, 1.5, 0], [0.2, 7.4, -0.8, 1.2, 0]];
    for (const [x, y, z, r, detail] of offs) {
      const g = new THREE.IcosahedronGeometry(r, detail);
      const p = g.attributes.position;
      const nn = new Noise(13);
      for (let i = 0; i < p.count; i++) {
        const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
        const d = 1 + nn.noise2(px * 1.4 + 3, pz * 1.4 + py) * 0.22;
        p.setXYZ(i, px * d, py * d * 0.85, pz * d);
      }
      g.computeVertexNormals();
      g.translate(x, y, z);
      blobs.push(g);
    }
    const canopyGeo = BufferGeometryUtils.mergeGeometries(blobs, false);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4c4032, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, COUNT);
    const canopy = new THREE.InstancedMesh(canopyGeo, leafMat, COUNT);

    // clustered stands rather than an even sprinkle
    const centers = [];
    let centerGuard = 0;
    while (centers.length < 210 && centerGuard++ < 20000) {
      const x = (rand() * 2 - 1) * 3500;
      const z = (rand() * 2 - 1) * 3500;
      const h = this.terrain.heightAt(x, z);
      if (h > 14 && h < 330 && this._slopeOk(x, z, 0.52)) centers.push([x, z, h]);
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const col = new THREE.Color();
    let n = 0;
    for (const [cx, cz, ch] of centers) {
      const trees = 6 + ((rand() * 12) | 0);
      for (let i = 0; i < trees && n < COUNT; i++) {
        const a = rand() * 6.283;
        const r = Math.pow(rand(), 0.7) * 75;
        const x = cx + Math.cos(a) * r;
        const z = cz + Math.sin(a) * r;
        const h = this.terrain.heightAt(x, z);
        if (h < 10 || h > 340) continue;
        if (this.terrain.normalAt(x, z).y < 0.62) continue;
        const sc = 0.75 + rand() * 1.05;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * 6.283);
        m.compose(new THREE.Vector3(x, h - 0.3, z), q, new THREE.Vector3(sc, sc * (0.85 + rand() * 0.4), sc));
        trunks.setMatrixAt(n, m);
        canopy.setMatrixAt(n, m);
        col.setHSL(0.22 + rand() * 0.06, 0.30 + rand() * 0.22, 0.20 + rand() * 0.10);
        canopy.setColorAt(n, col);
        n++;
      }
    }
    trunks.count = n; canopy.count = n;
    trunks.instanceMatrix.needsUpdate = true;
    canopy.instanceMatrix.needsUpdate = true;
    if (canopy.instanceColor) canopy.instanceColor.needsUpdate = true;
    trunks.frustumCulled = false; canopy.frustumCulled = false;
    this.group.add(trunks, canopy);
    this.treeCount = n;
  }

  _rocks(rand) {
    const base = new THREE.IcosahedronGeometry(1, 1);
    const p = base.attributes.position;
    const n = new Noise(17);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const d = 0.65 + n.noise2(x * 1.7 + 3.1, z * 1.7 + y * 1.1) * 0.45;
      p.setXYZ(i, x * d * (0.9 + n.noise2(y * 2.1, x) * 0.3), y * d * 0.75, z * d);
    }
    base.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0x5a554c, roughness: 0.95, metalness: 0.02, flatShading: true });
    const COUNT = 300;
    const mesh = new THREE.InstancedMesh(base, mat, COUNT);
    const m = new THREE.Matrix4();
    let placed = 0, guard = 0;
    while (placed < COUNT && guard++ < 20000) {
      const x = (rand() * 2 - 1) * 3600;
      const z = (rand() * 2 - 1) * 3600;
      const h = this.terrain.heightAt(x, z);
      if (h < -3 || h > 180) continue;
      const sc = 1.2 + rand() * 4.5;
      m.compose(
        new THREE.Vector3(x, h - sc * 0.25, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rand() * 0.4, rand() * 6.28, rand() * 0.4)),
        new THREE.Vector3(sc, sc * (0.6 + rand() * 0.6), sc)
      );
      mesh.setMatrixAt(placed++, m);
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  _birds(rand) {
    this.birds = [];
    this._birdPos = new THREE.Vector3();
    this._birdScale = new THREE.Vector3();
    this._birdMat = new THREE.Matrix4();
    this._birdMatL = new THREE.Matrix4();
    this._birdMatR = new THREE.Matrix4();
    this._birdQuat = new THREE.Quaternion();
    this._birdEuler = new THREE.Euler();
    const bodyGeo = new THREE.ConeGeometry(0.28, 1.5, 5);
    bodyGeo.rotateX(-Math.PI / 2);
    const wingGeo = new THREE.PlaneGeometry(1.6, 0.55, 1, 1);
    wingGeo.rotateX(-Math.PI / 2);
    wingGeo.translate(0.95, 0, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x2b2d2e, roughness: 0.8, side: THREE.DoubleSide, flatShading: true });
    const N = 54;
    this.birdBody = new THREE.InstancedMesh(bodyGeo, mat, N);
    this.birdWingL = new THREE.InstancedMesh(wingGeo, mat, N);
    this.birdWingR = new THREE.InstancedMesh(wingGeo, mat, N);
    for (const m of [this.birdBody, this.birdWingL, this.birdWingR]) {
      m.frustumCulled = false;
      this.group.add(m);
    }
    for (let i = 0; i < N; i++) {
      this.birds.push({
        cx: -500 + (rand() - 0.5) * 2400,
        cz: 300 + (rand() - 0.5) * 2200,
        r: 250 + rand() * 900,
        alt: 90 + rand() * 180,
        speed: 0.035 + rand() * 0.03,
        phase: rand() * Math.PI * 2,
        flap: 6 + rand() * 3,
        scale: 1.0 + rand() * 0.9,
      });
    }
  }

  _lighthouse() {
    const x = 1380, z = 980;
    const rockTop = 8;
    const g = new THREE.Group();
    g.position.set(x, 0, z);

    // rocky islet rising out of ~70 m of water
    const rockGeo = new THREE.CylinderGeometry(16, 40, 78, 18, 8, false);
    const rp = rockGeo.attributes.position;
    const n = new Noise(23);
    for (let i = 0; i < rp.count; i++) {
      const px = rp.getX(i), py = rp.getY(i), pz = rp.getZ(i);
      const t = (py + 39) / 78;
      const d = 1 + n.noise2(px * 0.12 + 4, pz * 0.12 + py * 0.07) * 0.28 * (1.0 - t * 0.4);
      rp.setX(i, px * d);
      rp.setZ(i, pz * d);
      rp.setY(i, py + n.noise2(px * 0.2, pz * 0.2) * 2.2);
    }
    rockGeo.computeVertexNormals();
    const stone = new THREE.MeshStandardMaterial({ color: 0x615c52, roughness: 0.97, flatShading: true });
    const islet = new THREE.Mesh(rockGeo, stone);
    islet.position.y = rockTop - 39;
    g.add(islet);

    // boulders scattered at the waterline (merged into one draw call)
    const boulderParts = [];
    const boulderMatrix = new THREE.Matrix4();
    const boulderQuat = new THREE.Quaternion();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.283 + 0.3;
      const r = 21 + (i % 3) * 5;
      const bGeo = new THREE.IcosahedronGeometry(2.4 + (i % 4) * 1.3, 1);
      boulderQuat.setFromEuler(new THREE.Euler(i, i * 2, i * 3));
      boulderMatrix.compose(
        new THREE.Vector3(Math.cos(a) * r, -1.5 + (i % 3) * 0.7, Math.sin(a) * r),
        boulderQuat,
        new THREE.Vector3(1, 0.7, 1)
      );
      bGeo.applyMatrix4(boulderMatrix);
      boulderParts.push(bGeo);
    }
    const boulders = new THREE.Mesh(BufferGeometryUtils.mergeGeometries(boulderParts, false), stone);
    g.add(boulders);

    // thin foam collar at the waterline
    const foamTex = makeRingTexture();
    const collar = new THREE.Mesh(
      new THREE.PlaneGeometry(96, 96),
      new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, depthWrite: false, opacity: 0.55 })
    );
    collar.rotation.x = -Math.PI / 2;
    collar.position.y = 0.16;
    g.add(collar);

    const towerMat = new THREE.MeshStandardMaterial({ map: stripeTexture(), roughness: 0.72, metalness: 0.05 });
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 3.9, 30, 20, 1, false), towerMat);
    tower.position.y = rockTop + 15;
    g.add(tower);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.4, 0.5), new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.8 }));
    door.position.set(0, rockTop + 1.4, 3.32);
    g.add(door);

    const galleryMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2c, roughness: 0.6, metalness: 0.5 });
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.3, 0.55, 20), galleryMat);
    gallery.position.y = rockTop + 30.2;
    g.add(gallery);
    const rail = new THREE.Mesh(new THREE.TorusGeometry(4.1, 0.08, 6, 28), galleryMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.y = rockTop + 31.4;
    g.add(rail);

    const glass = new THREE.MeshPhysicalMaterial({
      color: 0x9fd6df, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.42,
      envMapIntensity: 2.2, clearcoat: 1,
    });
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 4.2, 12), glass);
    lantern.position.y = rockTop + 32.6;
    g.add(lantern);
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(1.2, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0xffdcaa })
    );
    lamp.position.y = rockTop + 32.8;
    g.add(lamp);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.9, 2.1, 14), new THREE.MeshStandardMaterial({ color: 0x8c2f27, roughness: 0.7 }));
    roof.position.y = rockTop + 35.8;
    g.add(roof);

    // rotating beam: a long additive cone with a soft falloff
    const beamLen = 150;
    const beamGeo = new THREE.ConeGeometry(9, beamLen, 24, 1, true);
    beamGeo.translate(0, -beamLen / 2, 0);
    beamGeo.rotateX(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffe2b0, transparent: true, opacity: 0.028,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    this.beam = new THREE.Mesh(beamGeo, beamMat);
    this.beam.position.y = rockTop + 32.8;
    this.beam.rotation.z = -0.04;
    g.add(this.beam);

    this.lighthousePos = new THREE.Vector3(x, rockTop, z);
    this.group.add(g);
  }

  _boats() {
    const makeBoat = (x, z, rotY) => {
      const boat = new THREE.Group();
      const hullShape = new THREE.Shape();
      hullShape.moveTo(-4.2, 0);
      hullShape.bezierCurveTo(-4.2, 1.1, -2.2, 1.5, 0, 1.5);
      hullShape.bezierCurveTo(2.4, 1.5, 4.3, 0.9, 5.2, 0);
      hullShape.bezierCurveTo(2.6, -0.9, -2.4, -0.9, -4.2, 0);
      const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 1.6, bevelEnabled: true, bevelSize: 0.18, bevelThickness: 0.2, bevelSegments: 2 });
      hullGeo.rotateX(Math.PI / 2);
      hullGeo.translate(0, 0.8, 0);
      const hull = new THREE.Mesh(hullGeo, new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.35, metalness: 0.05 }));
      boat.add(hull);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.18, 2.2), new THREE.MeshStandardMaterial({ color: 0xc9b48a, roughness: 0.8 }));
      deck.position.y = 0.85;
      boat.add(deck);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.10, 11, 6), new THREE.MeshStandardMaterial({ color: 0xbfc4c8, metalness: 0.7, roughness: 0.35 }));
      mast.position.set(0.4, 6.2, 0);
      boat.add(mast);
      const sailShape = new THREE.Shape();
      sailShape.moveTo(0, 0); sailShape.lineTo(0, 10); sailShape.lineTo(-4.6, 0); sailShape.lineTo(0, 0);
      const sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape),
        new THREE.MeshStandardMaterial({ color: 0xf7f2e4, roughness: 0.65, side: THREE.DoubleSide }));
      sail.position.set(0.4, 1.1, 0);
      boat.add(sail);
      boat.position.set(x, 0.1, z);
      boat.rotation.y = rotY;
      this.group.add(boat);
      if (!this.boats) this.boats = [];
      this.boats.push({ mesh: boat, phase: Math.random() * 6.28 });
    };
    makeBoat(360, 2320, 0.6);
    makeBoat(-2050, 1550, -1.2);
    makeBoat(2350, 300, 2.3);
  }

  update(dt, elapsed) {
    this.time = elapsed;
    if (this._windUniform) this._windUniform.value = elapsed;
    if (this.birds) {
      const m = this._birdMat;
      const q = this._birdQuat;
      const e = this._birdEuler;
      const bp = this._birdPos;
      const bs = this._birdScale;
      for (let i = 0; i < this.birds.length; i++) {
        const b = this.birds[i];
        const a = elapsed * b.speed + b.phase;
        const x = b.cx + Math.cos(a) * b.r;
        const z = b.cz + Math.sin(a) * b.r;
        const y = b.alt + Math.sin(a * 3.0 + b.phase) * 8;
        const heading = -a + Math.PI / 2;
        const bank = Math.cos(a) * 0.25;
        e.set(0, heading, bank);
        q.setFromEuler(e);
        const s = b.scale;
        bp.set(x, y, z);
        bs.set(s, s, s);
        m.compose(bp, q, bs);
        this.birdBody.setMatrixAt(i, m);
        const flap = Math.sin(elapsed * b.flap + b.phase) * 0.55;
        e.set(0, heading, bank + flap);
        q.setFromEuler(e);
        this._birdMatL.compose(bp, q, bs);
        this.birdWingL.setMatrixAt(i, this._birdMatL);
        e.set(0, heading, bank - flap);
        e.y += Math.PI;
        q.setFromEuler(e);
        this._birdMatR.compose(bp, q, bs);
        this.birdWingR.setMatrixAt(i, this._birdMatR);
      }
      this.birdBody.instanceMatrix.needsUpdate = true;
      this.birdWingL.instanceMatrix.needsUpdate = true;
      this.birdWingR.instanceMatrix.needsUpdate = true;
    }
    if (this.beam) this.beam.rotation.y = elapsed * 0.55;
    if (this.boats) {
      for (const b of this.boats) {
        b.mesh.position.y = 0.1 + Math.sin(elapsed * 0.6 + b.phase) * 0.18;
        b.mesh.rotation.z = Math.sin(elapsed * 0.5 + b.phase) * 0.03;
        b.mesh.rotation.x = Math.cos(elapsed * 0.45 + b.phase) * 0.02;
      }
    }
  }
}

let _frondCache = null;
function makeRingTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  const n = new Noise(31);
  const img = ctx.createImageData(S, S);
  const d = img.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x / S) * 2 - 1, v = (y / S) * 2 - 1;
      const r = Math.sqrt(u * u + v * v);
      const band = smoothstep(0.30, 0.36, r) * (1 - smoothstep(0.44, 0.62, r));
      const f = n.fbm(x * 0.05, y * 0.05, 4) * 0.5 + 0.5;
      const a = band * smoothstep(0.25, 0.75, f + 0.25);
      const i = (y * S + x) * 4;
      d[i] = 235; d[i + 1] = 242; d[i + 2] = 240; d[i + 3] = a * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(c);
}

function makeFrond() {
  if (_frondCache) return _frondCache;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const n = new Noise(3);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const t = i / 40, y = t * size;
    const w = Math.sin(Math.pow(t, 0.62) * Math.PI) * size * 0.34 * (0.85 + n.noise2(i * 0.7, 2.1) * 0.18);
    ctx.lineTo(size / 2 - w, y);
  }
  for (let i = 40; i >= 0; i--) {
    const t = i / 40, y = t * size;
    const w = Math.sin(Math.pow(t, 0.62) * Math.PI) * size * 0.34 * (0.85 + n.noise2(i * 0.7, 8.4) * 0.18);
    ctx.lineTo(size / 2 + w, y);
  }
  ctx.closePath(); ctx.fill();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  for (let i = 1; i < 18; i++) {
    const y = (i / 18) * size;
    const w = Math.sin(Math.pow(i / 18, 0.62) * Math.PI) * size * 0.31;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(size / 2, y); ctx.lineTo(size / 2 - w, y + 6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(size / 2, y); ctx.lineTo(size / 2 + w, y + 6); ctx.stroke();
  }
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(size / 2, 0); ctx.lineTo(size / 2, size); ctx.stroke();
  _frondCache = new THREE.CanvasTexture(c);
  _frondCache.anisotropy = 4;
  return _frondCache;
}
