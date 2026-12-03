/* ============================================================
   Aircraft — a procedural coastal patrol seaplane. Lathe
   fuselage, extruded wings, animated control surfaces.
   ============================================================ */
import * as THREE from 'three';
import { makeRadialTexture } from './util.js';

function wingGeometry(span, rootChord, tipChord, sweep, thickness) {
  const s = new THREE.Shape();
  s.moveTo(0, rootChord * 0.5);
  s.lineTo(span, sweep + tipChord * 0.45);
  s.lineTo(span, sweep - tipChord * 0.55);
  s.lineTo(0, -rootChord * 0.5);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: thickness, bevelEnabled: true, bevelSize: thickness * 0.5,
    bevelThickness: thickness * 0.5, bevelSegments: 2, steps: 1,
  });
  g.rotateX(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

function finGeometry(height, rootChord, tipChord, sweep, thickness) {
  const s = new THREE.Shape();
  s.moveTo(0, -rootChord * 0.5);
  s.lineTo(0, rootChord * 0.5);
  s.lineTo(height, sweep + tipChord * 0.4);
  s.lineTo(height, sweep - tipChord * 0.6);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: thickness, bevelEnabled: true, bevelSize: thickness * 0.5,
    bevelThickness: thickness * 0.5, bevelSegments: 2, steps: 1,
  });
  g.rotateY(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

export class Aircraft {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'aircraft';
    this.controls = { pitch: 0, roll: 0, yaw: 0, throttle: 0.55 };

    const cream = new THREE.MeshStandardMaterial({
      color: 0xe9e4d6, roughness: 0.34, metalness: 0.22, envMapIntensity: 1.1,
    });
    const orange = new THREE.MeshStandardMaterial({
      color: 0xd55a2a, roughness: 0.38, metalness: 0.18, envMapIntensity: 1.0,
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a2b2c, roughness: 0.5, metalness: 0.5 });
    const glass = new THREE.MeshPhysicalMaterial({
      color: 0x223344, roughness: 0.05, metalness: 0.0, transparent: true, opacity: 0.62,
      envMapIntensity: 2.6, clearcoat: 1.0, clearcoatRoughness: 0.03,
    });
    this.materials = { cream, orange, dark, glass };

    // ---- fuselage ----
    const profile = [
      [0.02, 0.0], [0.28, 0.35], [0.55, 0.9], [0.72, 1.8], [0.78, 3.2],
      [0.74, 4.8], [0.58, 6.2], [0.36, 7.4], [0.16, 8.2], [0.02, 8.35],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const fusGeo = new THREE.LatheGeometry(profile, 20);
    fusGeo.rotateX(Math.PI / 2);
    fusGeo.translate(0, 0, -4.175); // centre on the model origin
    const fus = new THREE.Mesh(fusGeo, cream);
    this.group.add(fus);

    // a livery stripe down each flank so the silhouette reads against bright haze
    for (const sx of [-1, 1]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.15, 4.3), orange);
      stripe.position.set(sx * 0.615, 0.18, -0.55);
      this.group.add(stripe);
    }

    // engine cowling + spinner
    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.80, 0.66, 1.2, 18), cream);
    cowl.rotation.x = Math.PI / 2;
    cowl.position.set(0, 0.02, -3.35);
    this.group.add(cowl);
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.30, 0.75, 14), orange);
    spinner.rotation.x = -Math.PI / 2;
    spinner.position.set(0, 0.02, -4.15);
    this.group.add(spinner);

    // ---- wings ----
    const wing = new THREE.Mesh(wingGeometry(5.6, 2.1, 1.15, 0.55, 0.17), cream);
    wing.position.set(0, 0.28, -0.5);
    const wingR = wing.clone();
    wingR.rotation.y = Math.PI;
    this.group.add(wing, wingR);

    // wing tip livery
    for (const sx of [-1, 1]) {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.19, 1.1), orange);
      tip.position.set(sx * 5.3, 0.28, 0.72);
      this.group.add(tip);
      const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.55, 0.9), orange);
      winglet.position.set(sx * 5.72, 0.5, 0.62);
      this.group.add(winglet);
    }

    // ailerons
    this.ailerons = [];
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx * 3.3, 0.28, 0.62);
      const a = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.10, 0.42), orange);
      a.position.set(sx * 0.95, 0, 0.21);
      pivot.add(a);
      this.group.add(pivot);
      this.ailerons.push(pivot);
    }

    // ---- tail ----
    const fin = new THREE.Mesh(finGeometry(1.5, 1.5, 0.7, 0.55, 0.12), cream);
    fin.position.set(0, 0.35, 2.7);
    this.group.add(fin);
    const rudderPivot = new THREE.Group();
    rudderPivot.position.set(0, 0.35, 4.05);
    const rudder = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.15, 0.5), orange);
    rudder.position.set(0, 0.52, 0.22);
    rudderPivot.add(rudder);
    this.group.add(rudderPivot);
    this.rudder = rudderPivot;

    const hStab = new THREE.Mesh(wingGeometry(1.9, 1.0, 0.55, 0.25, 0.11), cream);
    hStab.position.set(0, 0.32, 3.55);
    const hStabR = hStab.clone();
    hStabR.rotation.y = Math.PI;
    this.group.add(hStab, hStabR);
    this.elevator = new THREE.Group();
    this.elevator.position.set(0, 0.32, 4.5);
    const elev = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.08, 0.34), orange);
    elev.position.z = 0.16;
    this.elevator.add(elev);
    this.group.add(this.elevator);

    // ---- canopy ----
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), glass);
    canopy.scale.set(0.78, 0.62, 1.65);
    canopy.position.set(0, 0.62, 0.5);
    this.group.add(canopy);
    const canopyFrame = new THREE.Mesh(new THREE.TorusGeometry(0.79, 0.045, 6, 24), dark);
    canopyFrame.rotation.y = Math.PI / 2;
    canopyFrame.scale.set(0.62, 1, 1);
    canopyFrame.position.set(0, 0.62, -0.95);
    this.group.add(canopyFrame);

    // ---- floats ----
    for (const sx of [-1, 1]) {
      const floatBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 2.6, 6, 10), cream);
      floatBody.rotation.x = Math.PI / 2;
      floatBody.position.set(sx * 1.35, -1.15, -0.2);
      this.group.add(floatBody);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.33, 10, 8), cream);
      nose.position.set(sx * 1.35, -1.15, -1.9);
      this.group.add(nose);
      const strutA = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.3, 0.12), dark);
      strutA.position.set(sx * 1.1, -0.5, -1.1);
      strutA.rotation.z = sx * 0.28;
      this.group.add(strutA);
      const strutB = strutA.clone();
      strutB.position.z = 0.9;
      strutB.rotation.z = sx * 0.28;
      this.group.add(strutB);
    }

    // ---- propeller ----
    this.prop = new THREE.Group();
    this.prop.position.set(0, 0.02, -4.28);
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.15, 0.03), dark);
      blade.position.y = 0.58;
      const holder = new THREE.Group();
      holder.rotation.z = (i / 3) * Math.PI * 2;
      holder.add(blade);
      this.prop.add(holder);
    }
    this.group.add(this.prop);

    // prop blur disc
    const discTex = makeRadialTexture(128, 'rgba(30,30,30,0.20)', 'rgba(30,30,30,0)');
    this.propDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.18, 24),
      new THREE.MeshBasicMaterial({ map: discTex, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide })
    );
    this.propDisc.position.set(0, 0.02, -4.3);
    this.group.add(this.propDisc);

    // ---- nav lights ----
    const bulb = (color, pos, size = 0.09) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), new THREE.MeshBasicMaterial({ color }));
      m.position.copy(pos);
      this.group.add(m);
      return m;
    };
    this.navRed = bulb(0xff2b1e, new THREE.Vector3(-5.7, 0.42, 0.55));
    this.navGreen = bulb(0x21ff5a, new THREE.Vector3(5.7, 0.42, 0.55));
    this.strobe = bulb(0xffffff, new THREE.Vector3(0, 1.9, 3.9), 0.11);

    this.group.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  }

  setControlSurfaces(pitch, roll, yaw, dtTime) {
    this.ailerons[0].rotation.z = -roll * 0.45;
    this.ailerons[1].rotation.z = -roll * 0.45;
    this.elevator.rotation.x = pitch * 0.35;
    this.rudder.rotation.y = -yaw * 0.4;
    // frame-rate independent prop spin (dtTime is elapsed seconds)
    const dt = Math.max(0, Math.min(0.1, dtTime - (this._lastTime ?? dtTime)));
    this._lastTime = dtTime;
    this.prop.rotation.z += (55 + this.controls.throttle * 150) * dt;
    this.propDisc.rotation.z = this.prop.rotation.z;
    this.propDisc.material.opacity = 0.22 + this.controls.throttle * 0.5;
    const t = dtTime % 1.4;
    this.strobe.visible = t < 0.08;
  }
}
