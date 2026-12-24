// vehicle.js — the Wayfarer, an all-terrain courier buggy: arcade driving
// physics with road grip vs off-road drag, suspension tilt, wheels, headlights and dust.
import * as THREE from 'three';
import { damp, clamp, lerp } from './noise.js';
import { groundHeight, isRoad, SEA_LEVEL, heightAt } from './terrain.js';
import { onCauseway, onIslet } from './landmarks.js';

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.2, ...opts });

function buildBuggyModel() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const paint = mat('#d8a12a', { metalness: 0.35, roughness: 0.4 });
  const dark = mat('#2b2f33', { roughness: 0.7 });
  const steel = mat('#9aa3aa', { metalness: 0.7, roughness: 0.35 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.55, 3.6), paint);
  chassis.position.y = 0.85; chassis.castShadow = true;
  body.add(chassis);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.3, 1.2), paint);
  hood.position.set(0, 1.2, 1.15); hood.castShadow = true;
  body.add(hood);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.02, 3.6), dark);
  stripe.position.set(0, 1.13, 0);
  body.add(stripe);
  const bed = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.35, 1.1), dark);
  bed.position.set(0, 1.25, -1.2);
  body.add(bed);
  // cargo crate
  const crate = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.7, 0.8), mat('#8a6239'));
  crate.position.set(0, 1.75, -1.25); crate.castShadow = true;
  body.add(crate);
  const seats = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 0.6), mat('#5a3a28'));
  seats.position.set(0, 1.35, -0.2);
  body.add(seats);
  // roll cage
  for (const s of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 8), steel);
    bar.position.set(s * 0.8, 1.85, -0.75);
    body.add(bar);
    const bar2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 8), steel);
    bar2.position.set(s * 0.8, 1.95, 0.45); bar2.rotation.x = -0.35;
    body.add(bar2);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 8), steel);
    top.position.set(s * 0.8, 2.55, -0.2); top.rotation.x = Math.PI / 2;
    body.add(top);
  }
  const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 8), steel);
  cross.rotation.z = Math.PI / 2; cross.position.set(0, 2.55, -0.75);
  body.add(cross);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.06, 1.6), mat('#3d4a3a'));
  roof.position.set(0, 2.6, -0.2); roof.castShadow = true;
  body.add(roof);
  // windshield
  const glass = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.7, 0.05), new THREE.MeshStandardMaterial({ color: '#bcd8e8', transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.3 }));
  glass.position.set(0, 1.95, 0.62); glass.rotation.x = -0.35;
  body.add(glass);
  // bumpers
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.2, 0.2), steel);
  bumper.position.set(0, 0.7, 1.9);
  body.add(bumper);
  const bumperR = bumper.clone(); bumperR.position.z = -1.9;
  body.add(bumperR);
  // headlights
  const lampMat = new THREE.MeshStandardMaterial({ color: '#fff6d8', emissive: '#ffe9a8', emissiveIntensity: 0.4 });
  const lamps = [];
  for (const s of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.1, 14), lampMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(s * 0.6, 1.05, 1.82);
    body.add(lamp);
    lamps.push(lamp);
    const spot = new THREE.SpotLight(0xfff0c8, 0, 60, 0.45, 0.5, 1.2);
    spot.position.set(s * 0.6, 1.05, 1.8);
    spot.target.position.set(s * 0.8, 0, 20);
    body.add(spot, spot.target);
    lamps.push(spot);
  }
  const tailMat = new THREE.MeshStandardMaterial({ color: '#7a1a12', emissive: '#ff2a1a', emissiveIntensity: 0.3 });
  for (const s of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.06), tailMat);
    tl.position.set(s * 0.7, 1.0, -1.82);
    body.add(tl);
  }
  // spare wheel
  const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 16), dark);
  spare.rotation.x = Math.PI / 2;
  spare.position.set(0, 1.3, -1.9);
  body.add(spare);
  // antenna with flag
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.2, 5), steel);
  ant.position.set(-0.85, 2.2, -1.6);
  body.add(ant);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.35), new THREE.MeshStandardMaterial({ color: '#e8552b', side: THREE.DoubleSide }));
  flag.position.set(-0.55, 3.1, -1.6);
  body.add(flag);

  // wheels
  const wheels = [];
  const tireGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.42, 18);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.44, 10);
  rimGeo.rotateZ(Math.PI / 2);
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 1.05, 0.52, sz * 1.25);
    const spin = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, mat('#1e1f21', { roughness: 0.95 }));
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeo, steel);
    spin.add(tire, rim);
    pivot.add(spin);
    root.add(pivot);
    wheels.push({ pivot, spin, front: sz > 0 });
  }
  return { root, body, wheels, lamps, lampMat, tailMat, flag };
}

export class Buggy {
  constructor(scene, x, z, yaw = 0) {
    this.model = buildBuggyModel();
    this.obj = this.model.root;
    scene.add(this.obj);
    this.pos = new THREE.Vector3(x, groundHeight(x, z), z);
    this.yaw = yaw;
    this.speed = 0;       // signed m/s along heading
    this.steer = 0;
    this.occupied = false;
    this.headlights = true;
    this.wheelSpin = 0;
    this.pitch = 0; this.roll = 0;
    this.vy = 0;
    this.airborne = false;
    this.dustTimer = 0;
    this.sync();
  }
  sync() {
    this.obj.position.copy(this.pos);
    this.obj.rotation.set(0, this.yaw, 0);
  }
  floorAt(x, z) {
    if (onCauseway(x, z) || onIslet(x, z)) return Math.max(groundHeight(x, z), 1.15);
    return groundHeight(x, z);
  }

  // input: {throttle: -1..1, steer: -1..1, brake}
  update(dt, input, dust) {
    const onRoad = isRoad(this.pos.x, this.pos.z);
    const maxF = onRoad ? 27 : 17;
    const maxR = -8;
    const accel = onRoad ? 13 : 8.5;
    if (this.occupied) {
      if (input.throttle > 0) this.speed += accel * input.throttle * dt * (1 - clamp(this.speed / maxF, 0, 0.9));
      else if (input.throttle < 0) {
        if (this.speed > 0.5) this.speed -= 22 * dt;          // brake
        else this.speed += 9 * input.throttle * dt; // reverse
      }
      if (input.brake) this.speed = damp(this.speed, 0, 6, dt);
    }
    // drag & rolling resistance
    const drag = (onRoad ? 0.25 : 0.55) + (this.occupied && input.throttle === 0 ? 0.6 : 0) + (!this.occupied ? 2.5 : 0);
    this.speed -= this.speed * drag * dt;
    if (Math.abs(this.speed) < 0.05 && (!this.occupied || input.throttle === 0)) this.speed = 0;
    this.speed = clamp(this.speed, maxR, maxF * 1.02);

    const steerTarget = this.occupied ? input.steer : 0;
    this.steer = damp(this.steer, steerTarget, 8, dt);
    const speedFactor = clamp(Math.abs(this.speed) / 6, 0, 1) * (1 - clamp(Math.abs(this.speed) / 40, 0, 0.45));
    this.yaw += this.steer * 1.35 * speedFactor * dt * Math.sign(this.speed || 1);

    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    let nx = this.pos.x + fx * this.speed * dt;
    let nz = this.pos.z + fz * this.speed * dt;
    // water blocks the buggy
    const fl = this.floorAt(nx, nz);
    if (fl < SEA_LEVEL - 0.2 || heightAt(nx, nz) < -0.9) {
      this.speed *= -0.2;
      nx = this.pos.x; nz = this.pos.z;
    }
    // world bounds
    if (Math.abs(nx) > 620 || Math.abs(nz) > 620) { this.speed *= -0.2; nx = this.pos.x; nz = this.pos.z; }
    this.pos.x = nx; this.pos.z = nz;

    // vertical: follow ground with suspension; small air on crests
    const floor = this.floorAt(this.pos.x, this.pos.z);
    if (this.pos.y > floor + 0.05) {
      this.vy -= 20 * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= floor) { this.pos.y = floor; this.vy = 0; this.airborne = false; }
    } else {
      const prevY = this.pos.y;
      this.pos.y = damp(this.pos.y, floor, 14, dt);
      this.vy = (this.pos.y - prevY) / Math.max(dt, 1e-3);
      if (this.vy > 3 && this.speed > 12) this.airborne = true;
    }

    // tilt to terrain
    const ahead = this.floorAt(this.pos.x + fx * 1.8, this.pos.z + fz * 1.8);
    const behind = this.floorAt(this.pos.x - fx * 1.8, this.pos.z - fz * 1.8);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const right = this.floorAt(this.pos.x + rx * 1.1, this.pos.z + rz * 1.1);
    const left = this.floorAt(this.pos.x - rx * 1.1, this.pos.z - rz * 1.1);
    this.pitch = damp(this.pitch, -Math.atan2(ahead - behind, 3.6), 8, dt);
    this.roll = damp(this.roll, Math.atan2(right - left, 2.2) - this.steer * clamp(this.speed / 20, 0, 1) * 0.08, 8, dt);

    this.obj.position.copy(this.pos);
    this.obj.rotation.set(0, this.yaw, 0);
    this.model.body.rotation.x = this.pitch;
    this.model.body.rotation.z = this.roll;

    // wheels
    this.wheelSpin += (this.speed / 0.52) * dt;
    for (const w of this.model.wheels) {
      w.spin.rotation.x = this.wheelSpin;
      if (w.front) w.pivot.rotation.y = this.steer * 0.5;
    }
    // lights
    const lit = this.headlights && this.occupied;
    for (const l of this.model.lamps) if (l.isSpotLight) l.intensity = lit ? 60 : 0;
    this.model.lampMat.emissiveIntensity = lit ? 2.5 : 0.4;
    this.model.tailMat.emissiveIntensity = this.occupied && input.throttle < 0 ? 2.5 : 0.3;
    this.model.flag.rotation.y = Math.sin(performance.now() * 0.004) * 0.3;

    // dust
    if (dust && Math.abs(this.speed) > 4) {
      this.dustTimer -= dt;
      if (this.dustTimer <= 0) {
        this.dustTimer = onRoad ? 0.08 : 0.05;
        dust.emit(this.pos.x - fx * 1.8, this.pos.y + 0.3, this.pos.z - fz * 1.8, Math.abs(this.speed), onRoad);
      }
    }
    return onRoad;
  }
}

// Simple pooled dust particles.
export class DustPool {
  constructor(scene, count = 160) {
    this.count = count;
    this.parts = [];
    const geo = new THREE.SphereGeometry(0.5, 6, 5);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: '#d8c39a', transparent: true, opacity: 0.45, depthWrite: false }), count);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    for (let i = 0; i < count; i++) this.parts.push({ life: 0, max: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 1 });
    this.next = 0;
    this.m = new THREE.Matrix4();
  }
  emit(x, y, z, speed, onRoad) {
    const p = this.parts[this.next];
    this.next = (this.next + 1) % this.count;
    p.life = p.max = 0.9 + Math.random() * 0.6;
    p.p.set(x + (Math.random() - 0.5) * 1.2, y, z + (Math.random() - 0.5) * 1.2);
    p.v.set((Math.random() - 0.5) * 1.5, 0.8 + Math.random() * 1.2, (Math.random() - 0.5) * 1.5);
    p.s = 0.5 + Math.min(speed / 20, 1) * 0.8;
    p.tint = onRoad;
  }
  update(dt) {
    const q = new THREE.Quaternion();
    for (let i = 0; i < this.count; i++) {
      const p = this.parts[i];
      let s = 0;
      if (p.life > 0) {
        p.life -= dt;
        p.p.addScaledVector(p.v, dt);
        const k = 1 - p.life / p.max;
        s = p.s * (0.6 + k * 1.8) * clamp(p.life / p.max * 2, 0, 1);
      }
      this.m.compose(p.p, q, new THREE.Vector3(s, s * 0.8, s));
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
