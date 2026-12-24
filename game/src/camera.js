// camera.js — third-person camera: orbiting on foot, chasing in the buggy, never under the ground,
// with a touch of shake on impacts and a slow establishing orbit behind the title screen.
import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp } from './noise.js';
import { groundHeight, landmarkById, waterLevelAt } from './terrain.js';

const floorAt = (x, z) => Math.max(groundHeight(x, z), waterLevelAt(x, z));

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0; this.pitch = 0.22;
    this.focus = new THREE.Vector3();
    this.distance = 6;
    this.ready = false;
    this.idle = 10;   // seconds since the player last moved the view
    this.shake = 0;
    this.orbit = 0;
    this.roll = 0;
    this.look = new THREE.Vector3();
  }
  turn(dx, dy) {
    this.yaw -= dx * 0.0032;
    this.pitch = clamp(this.pitch + dy * 0.0025, -0.35, 1.15);
    this.idle = 0;
  }
  bump(amount) { this.shake = Math.min(0.5, this.shake + amount); }
  cut() { this.ready = false; }

  update(dt, time, { pos, driving, speed, heading, steer, sprinting }) {
    this.idle += dt;
    if (driving && this.idle > 0.9 && Math.abs(speed) > 2) {
      // settle behind the buggy, or look back when reversing for long
      const behind = heading + Math.PI + (speed < -3 ? Math.PI : 0) - steer * 0.12;
      this.yaw = dampAngle(this.yaw, behind, 2.3 * clamp(Math.abs(speed) / 12, 0.25, 1), dt);
      this.pitch = damp(this.pitch, 0.2, 1.2, dt);
    }
    const goal = this.look.set(pos.x, pos.y + (driving ? 1.75 : 1.55), pos.z);
    if (!this.ready) { this.focus.copy(goal); this.distance = driving ? 8.5 : 5.2; this.ready = true; }
    // the vertical axis follows more lazily, which irons out bumps and jumps
    this.focus.x = damp(this.focus.x, goal.x, driving ? 26 : 16, dt);
    this.focus.z = damp(this.focus.z, goal.z, driving ? 26 : 16, dt);
    this.focus.y = damp(this.focus.y, goal.y, driving ? 9 : 10, dt);

    const reach = driving ? 8.2 + clamp(Math.abs(speed) / 28, 0, 1) * 2.2 : sprinting ? 5.9 : 5.2;
    const cp = Math.cos(this.pitch), dirX = Math.sin(this.yaw) * cp, dirY = Math.sin(this.pitch), dirZ = Math.cos(this.yaw) * cp;
    // walk outwards and stop where the hillside gets in the way
    let clear = reach;
    for (let d = 1; d <= reach; d += 0.5) {
      if (floorAt(this.focus.x + dirX * d, this.focus.z + dirZ * d) + 0.35 > this.focus.y + dirY * d + 0.5) { clear = Math.max(1.4, d - 0.5); break; }
    }
    this.distance = damp(this.distance, clear, clear < this.distance ? 14 : 3.5, dt);
    const lift = driving ? 0.9 : 0.35;
    const x = this.focus.x + dirX * this.distance, z = this.focus.z + dirZ * this.distance;
    const y = Math.max(this.focus.y + dirY * this.distance + lift, floorAt(x, z) + 0.55);
    this.camera.position.set(x, y, z);
    this.shake = damp(this.shake, 0, 6, dt);
    if (this.shake > 0.002) {
      this.camera.position.x += Math.sin(time * 61) * this.shake * 0.35;
      this.camera.position.y += Math.sin(time * 73 + 1) * this.shake * 0.4;
    }
    const ahead = driving ? 3 : 0.9;
    this.look.set(this.focus.x - Math.sin(this.yaw) * ahead, this.focus.y + (driving ? 0.35 : 0.3), this.focus.z - Math.cos(this.yaw) * ahead);
    this.camera.lookAt(this.look);
    this.roll = damp(this.roll, driving ? -steer * clamp(speed / 28, 0, 1) * 0.035 : 0, 4, dt);
    this.camera.rotateZ(this.roll);
    this.setFov(damp(this.camera.fov, driving ? lerp(58, 70, clamp(Math.abs(speed) / 28, 0, 1)) : sprinting ? 63 : 57, 3.5, dt));
  }

  // Slow orbit over the harbour for the title screen.
  title(dt) {
    this.orbit += dt * 0.028;
    const c = landmarkById('harbor'), a = 0.35 + Math.sin(this.orbit) * 0.55, r = 74;
    const x = c.x + 8 + Math.sin(a) * r, z = c.z + 10 + Math.cos(a) * r;
    this.camera.position.set(x, Math.max(17, floorAt(x, z) + 6), z);
    this.look.set(c.x - 14 - Math.cos(a) * 16, 10, c.z - 14);
    this.camera.lookAt(this.look);
    this.setFov(52);
  }
  // Fixed framing used by the staged screenshots.
  frame({ from, to, fov = 55 }) {
    this.camera.position.set(from[0], floorAt(from[0], from[2]) + from[1], from[2]);
    this.camera.lookAt(to[0], to[1], to[2]);
    this.setFov(fov);
  }
  setFov(fov) {
    if (Math.abs(this.camera.fov - fov) < 0.01) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }
}
