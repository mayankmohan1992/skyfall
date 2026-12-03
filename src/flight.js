/* ============================================================
   Flight — arcade-realistic energy model. Bank-to-turn,
   lift-limited pitch, stall, wind, ground contact.
   ============================================================ */
import * as THREE from 'three';
import { clamp, lerp, damp, smoothstep } from './util.js';

const LOCAL_X = new THREE.Vector3(1, 0, 0);
const LOCAL_Y = new THREE.Vector3(0, 1, 0);
const LOCAL_Z = new THREE.Vector3(0, 0, 1);
const WORLD_Y = new THREE.Vector3(0, 1, 0);

export class FlightModel {
  constructor(terrain) {
    this.terrain = terrain;
    this.pos = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.speed = 62;
    this.throttle = 0.55;
    this.boost = 100;
    this.boosting = false;
    this.alive = true;
    this.stall = 0;
    this.ctrl = { pitch: 0, roll: 0, yaw: 0 };
    this.bank = 0;
    this.gLoad = 1;
    this.wind = new THREE.Vector3(4, 0, -2);
    this.time = 0;
    this.rate = new THREE.Vector3();
    this._v = new THREE.Vector3();
    this._q = new THREE.Quaternion();
  }

  reset(x, y, z, headingRad) {
    this.pos.set(x, y, z);
    const fwd = new THREE.Vector3(Math.sin(headingRad), 0, Math.cos(headingRad));
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), fwd, WORLD_Y);
    this.quat.setFromRotationMatrix(m);
    this.speed = 72;
    this.throttle = 0.6;
    this.boost = 100;
    this.alive = true;
    this.stall = 0;
    this.ctrl.pitch = this.ctrl.roll = this.ctrl.yaw = 0;
    this.rate.set(0, 0, 0);
  }

  forward(out = new THREE.Vector3()) {
    return out.set(0, 0, -1).applyQuaternion(this.quat);
  }

  update(dt, input, weather) {
    this.time += dt;
    const fwd = this.forward(this._v);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.quat);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.quat);

    // bank angle: positive = right wing down
    this.bank = Math.atan2(-right.y, up.y);
    const bankAbs = Math.abs(this.bank);

    // control smoothing
    this.ctrl.pitch = damp(this.ctrl.pitch, input.pitch, 7, dt);
    this.ctrl.roll = damp(this.ctrl.roll, input.roll, 8, dt);
    this.ctrl.yaw = damp(this.ctrl.yaw, input.yaw, 6, dt);

    const authority = clamp(smoothstep(26, 48, this.speed), 0.18, 1);
    const pitchRate = this.ctrl.pitch * 1.05 * authority;
    const rollRate = this.ctrl.roll * 2.55 * (0.35 + 0.65 * authority);
    const yawRate = this.ctrl.yaw * 0.55 * authority;

    // local body rotations
    this.quat.multiply(this._q.setFromAxisAngle(LOCAL_X, pitchRate * dt));
    this.quat.multiply(this._q.setFromAxisAngle(LOCAL_Z, -rollRate * dt));
    this.quat.multiply(this._q.setFromAxisAngle(LOCAL_Y, yawRate * dt));

    // coordinated turn from bank (world-frame yaw)
    const turn = -(9.81 / Math.max(this.speed, 26)) * Math.tan(clamp(this.bank, -1.2, 1.2)) * 0.92;
    this.quat.premultiply(this._q.setFromAxisAngle(WORLD_Y, turn * dt));

    // gentle wing-level assist when hands off
    if (Math.abs(input.roll) < 0.01) {
      this.quat.premultiply(this._q.setFromAxisAngle(WORLD_Y, 0));
      const corr = clamp(-this.bank * 0.12, -0.18, 0.18) * dt;
      this.quat.multiply(this._q.setFromAxisAngle(LOCAL_Z, -corr));
    }

    // angle of attack proxy: how much lift is demanded vs available
    const verticalDemand = Math.abs(up.y);
    const crudeAoa = clamp((1 - verticalDemand) * 0.9 + Math.abs(this.ctrl.pitch) * 0.18, 0, 1);
    this.stall = clamp((44 - this.speed) / 14, 0, 1);

    // thrust / drag / gravity along flight path
    const boosting = input.boost && this.boost > 2;
    this.boosting = boosting;
    if (boosting) this.boost = Math.max(0, this.boost - 42 * dt);
    else this.boost = Math.min(100, this.boost + 11 * dt);

    const thrust = 3.3 + this.throttle * 14.5 + (boosting ? 17 : 0);
    const airbrake = input.brake ? 0.0065 : 0;
    const drag = 0.00205 * this.speed * this.speed * (1 + bankAbs * 0.25 + crudeAoa * 0.35 + airbrake * 3);
    const gravity = 9.81 * fwd.y;
    let accel = thrust - drag - gravity;
    if (this.stall > 0.1) accel -= this.stall * 6;

    this.speed = clamp(this.speed + accel * dt, 4, 165);

    // stall: nose falls, sink increases
    if (this.stall > 0.05) {
      const drop = this.stall * 0.55 * dt;
      this.quat.multiply(this._q.setFromAxisAngle(LOCAL_X, -drop));
      this.pos.y -= this.stall * 4.5 * dt;
    }

    // wind: stronger with altitude and in a storm
    const windStrength = (0.4 + weather.storm * 1.6) * (0.5 + Math.min(this.pos.y / 900, 1));
    this.wind.set(
      Math.sin(this.time * 0.11) * 3.2 * windStrength,
      Math.sin(this.time * 0.17 + 1.4) * 0.7 * windStrength,
      Math.cos(this.time * 0.09) * 2.6 * windStrength
    );

    // integrate
    this.quat.normalize();
    this.pos.addScaledVector(fwd, this.speed * dt);
    this.pos.addScaledVector(this.wind, dt);

    // gentle g-load estimate for camera shake
    this.gLoad = clamp(1 + (turn * this.speed) / 9.81 * 0.05 + pitchRate * 0.25, 0, 4);

    return {
      crash: this.checkCollision(),
      speed: this.speed,
      altitude: this.pos.y - this.terrain.heightAt(this.pos.x, this.pos.z),
    };
  }

  checkCollision() {
    if (!this.alive) return false;
    const ground = this.terrain.heightAt(this.pos.x, this.pos.z);
    if (this.pos.y < 1.2) return 'water';
    if (this.pos.y < ground + 3.2) return 'terrain';
    return false;
  }
}
