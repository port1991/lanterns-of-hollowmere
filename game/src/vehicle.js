// vehicle.js — the Wayfarer, an all-terrain courier buggy. The chassis carries real planar velocity,
// so it can slide; four independent wheels follow the ground, and the body rides on damped springs
// that dive under braking, squat under power and lean through corners.
import * as THREE from 'three';
import { Builder, crate, lantern } from './kit.js';
import { beamMaterial } from './fx.js';
import { clamp, damp, lerp } from './noise.js';
import { groundHeight, isRoad, normalAt, onBridge, onPier, wadeDepth, WORLD_HALF } from './terrain.js';
import { resolve } from './colliders.js';

const WHEEL_RADIUS = 0.56;
const AXLE = 1.42, TRACK = 1.02;
const WHEELS = [[-1, 1], [1, 1], [-1, -1], [1, -1]];

function bodyModel(library) {
  const b = new Builder(library, new THREE.Vector3(), 21);
  b.jitter = 0.03;
  const paint = '#d9932b', trim = '#33413f';
  // tub and sculpted nose
  b.box(paint, 1.72, 0.42, 3.5, 0, 0.82, 0);
  b.box(trim, 1.5, 0.22, 3.3, 0, 0.55, 0);
  b.box(paint, 1.5, 0.34, 1.25, 0, 1.16, 1.12, 0.1); b.box(paint, 1.3, 0.24, 0.3, 0, 1.06, 1.78, 0.35);
  b.box(trim, 0.42, 0.03, 1.3, 0, 1.345, 1.1, 0.1);
  for (const s of [-1, 1]) {
    // mudguards: three facets each
    for (const z of [AXLE, -AXLE]) for (const [dz, dy, tilt] of [[0, 0.72, 0], [0.48, 0.58, 0.65], [-0.48, 0.58, -0.65]]) b.box(paint, 0.5, 0.06, 0.52, s * 1.05, 0.56 + dy, z + dz, tilt);
    b.box(trim, 0.32, 0.1, 1.5, s * 1.0, 0.52, 0);
    b.box(paint, 0.1, 0.42, 1.2, s * 0.84, 1.18, -0.35);
    // roll cage
    b.strut('steel', [s * 0.78, 1.3, 0.55], [s * 0.7, 2.35, 0.12], 0.045, 7);
    b.strut('steel', [s * 0.7, 2.35, 0.12], [s * 0.7, 2.38, -0.95], 0.045, 7);
    b.strut('steel', [s * 0.7, 2.38, -0.95], [s * 0.78, 1.0, -1.15], 0.045, 7);
    b.strut('steel', [s * 0.7, 2.36, -0.9], [s * 0.74, 1.05, -1.68], 0.035, 6);
    b.torus('steel', 0.09, 0.02, s * 0.98, 1.55, 0.5, 0, 0, 0, 10);
    b.cyl('steel', 0.06, 0.07, 0.8, s * 0.62, 0.62, -1.9, 8, Math.PI / 2 - 0.2);
  }
  b.strut('steel', [-0.7, 2.35, 0.12], [0.7, 2.35, 0.12], 0.045, 7); b.strut('steel', [-0.7, 2.38, -0.95], [0.7, 2.38, -0.95], 0.045, 7);
  // striped canvas awning
  for (let i = 0; i < 7; i++) b.box(i % 2 ? 'canvas' : 'teal', 1.52 / 7 + 0.004, 0.035, 1.24, -0.65 + i * 0.217, 2.44 + 0.05 * Math.cos((i - 3) * 0.5), -0.42, 0, 0, -(i - 3) * 0.045);
  b.box('glass', 1.36, 0.62, 0.03, 0, 1.68, 0.47, -0.39);
  b.box('steel', 1.44, 0.05, 0.05, 0, 1.4, 0.6);
  // cockpit
  b.box(trim, 1.4, 0.3, 0.2, 0, 1.3, 0.42);
  for (const s of [-1, 1]) { b.box('timber', 0.58, 0.16, 0.6, s * 0.36, 1.12, -0.32); b.box('timber', 0.58, 0.62, 0.14, s * 0.36, 1.42, -0.66, -0.16); }
  b.torus(trim, 0.19, 0.025, -0.36, 1.5, 0.2, -0.5, 0, 0, 18); b.strut(trim, [-0.36, 1.32, 0.36], [-0.36, 1.5, 0.2], 0.02);
  // cargo: crate, bedroll, jerry can, spare wheel and coil of rope
  crate(b, 0.22, -1.32, 0.66, 0.08, 1.04);
  b.cyl('banner', 0.16, 0.16, 0.95, -0.02, 1.86, -1.3, 10, 0, 0, Math.PI / 2);
  b.box('red', 0.24, 0.46, 0.36, -0.52, 1.28, -1.3);
  b.cyl('#1d1f21', 0.46, 0.46, 0.24, 0, 1.2, -1.94, 18, Math.PI / 2); b.cyl('steel', 0.22, 0.22, 0.26, 0, 1.2, -1.95, 12, Math.PI / 2);
  for (let i = 0; i < 3; i++) b.torus('rope', 0.17, 0.035, 0.89, 1.2, -0.75, 0, Math.PI / 2, 0, 12);
  // bumpers, winch, grille, headlamp rims
  for (const z of [1.95, -2.08]) b.cyl('steel', 0.07, 0.07, 1.8, 0, 0.66, z, 8, 0, 0, Math.PI / 2);
  b.cyl('rope', 0.1, 0.1, 0.5, 0, 0.8, 1.93, 10, 0, 0, Math.PI / 2);
  for (let i = 0; i < 6; i++) b.box(trim, 0.05, 0.26, 0.05, -0.3 + i * 0.12, 1.02, 1.93);
  for (const s of [-1, 1]) b.cyl('brass', 0.2, 0.17, 0.2, s * 0.56, 1.1, 1.9, 16, Math.PI / 2);
  // the courier's lantern on a hook, and a whip aerial
  b.strut('steel', [0.78, 2.35, 0.12], [0.98, 2.3, 0.4], 0.02); lantern(b, 0.98, 2.05, 0.4, 0.7);
  b.cyl('steel', 0.012, 0.02, 2.0, -0.78, 2.0, -1.62, 5);
  return b.build('buggy-body');
}


// Animated seated courier driver inside the Wayfarer cockpit (visible whenever occupied).
function buildSeatedDriver() {
  const g = new THREE.Group();
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.78, ...o });
  const coat = mat('#c0542b'), skin = mat('#d9a27b', { roughness: 0.68 }), hat = mat('#6e4e2d');
  const scarf = mat('#f3c44f'), leather = mat('#3f2b1c'), brass = mat('#d8a64e', { metalness: 0.7, roughness: 0.35 });
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0, parent = g) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.castShadow = true;
    parent.add(mesh); return mesh;
  };
  // Seated torso + shoulders + belt
  const torso = new THREE.Group(); torso.position.set(-0.36, 1.42, -0.28); g.add(torso);
  add(new THREE.CylinderGeometry(0.18, 0.22, 0.46, 12), coat, 0, 0.22, 0, 0.08, 0, 0, torso);
  add(new THREE.TorusGeometry(0.11, 0.055, 8, 16), scarf, 0, 0.47, 0.01, Math.PI / 2, 0, 0, torso);
  // Flowing scarf tail fluttering behind the driver's shoulder
  const tail = add(new THREE.BoxGeometry(0.11, 0.04, 0.42), scarf, 0.1, 0.44, -0.22, -0.15, 0.18, 0, torso);
  // Head & wide-brimmed explorer hat
  const head = new THREE.Group(); head.position.set(0, 0.56, 0.02); torso.add(head);
  add(new THREE.SphereGeometry(0.135, 12, 10), skin, 0, 0.08, 0, 0, 0, 0, head);
  add(new THREE.CylinderGeometry(0.27, 0.29, 0.03, 14), hat, 0, 0.17, 0, -0.08, 0, 0, head);
  add(new THREE.CylinderGeometry(0.13, 0.16, 0.14, 12), hat, 0, 0.24, 0, -0.08, 0, 0, head);
  add(new THREE.CylinderGeometry(0.155, 0.158, 0.035, 12), brass, 0, 0.195, 0, -0.08, 0, 0, head);
  // Arms reaching forward to grip the steering wheel
  for (const s of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.055, 0.36, 4, 8), coat, s * 0.19, 0.36, 0.22, 1.15, -s * 0.18, 0, torso);
    add(new THREE.SphereGeometry(0.048, 8, 6), leather, s * 0.14, 0.28, 0.45, 0, 0, 0, torso);
  }
  g.visible = false;
  g.userData = { torso, head, tail };
  return g;
}

function wheelModel(library) {
  const b = new Builder(library, new THREE.Vector3(), 5);
  b.jitter = 0.03;
  const rubber = '#1d1f21';
  b.cyl(rubber, WHEEL_RADIUS - 0.04, WHEEL_RADIUS - 0.04, 0.36, 0, 0, 0, 24, 0, 0, Math.PI / 2);
  for (let i = 0; i < 18; i++) { // chunky tread
    const a = (i / 18) * Math.PI * 2;
    for (const s of [-1, 1]) b.box(rubber, 0.17, 0.08, 0.11, s * 0.1, Math.cos(a + s * 0.09) * (WHEEL_RADIUS - 0.03), Math.sin(a + s * 0.09) * (WHEEL_RADIUS - 0.03), a);
  }
  for (const s of [-1, 1]) {
    b.cyl('steel', 0.29, 0.29, 0.03, s * 0.18, 0, 0, 16, 0, 0, Math.PI / 2);
    b.cyl('brass', 0.08, 0.08, 0.06, s * 0.2, 0, 0, 8, 0, 0, Math.PI / 2);
    for (let i = 0; i < 5; i++) { const a = i * 1.2566; b.box(rubber, 0.02, 0.16, 0.07, s * 0.2, Math.cos(a) * 0.18, Math.sin(a) * 0.18, a); }
  }
  return b.build('wheel');
}

export class Buggy {
  constructor(scene, library, x, z, yaw = 0) {
    this.obj = new THREE.Group();
    this.obj.name = 'wayfarer';
    this.frame = new THREE.Group(); // tilts with the ground
    this.body = new THREE.Group();  // rides on the springs
    this.body.add(bodyModel(library));
    this.frame.add(this.body);
    this.obj.add(this.frame);
    scene.add(this.obj);

    const wheel = wheelModel(library);
    this.wheels = WHEELS.map(([sx, sz]) => {
      const pivot = new THREE.Group(), spin = sx === -1 && sz === 1 ? wheel : wheel.clone();
      pivot.add(spin);
      pivot.position.set(sx * TRACK, WHEEL_RADIUS, sz * AXLE);
      this.frame.add(pivot);
      return { pivot, spin, sx, sz, drop: 0, angle: 0, contact: new THREE.Vector3() };
    });

    this.lampMaterial = new THREE.MeshBasicMaterial({ color: '#fff0c4', toneMapped: false });
    this.tailMaterial = new THREE.MeshStandardMaterial({ color: '#7d1710', emissive: '#ff2410', emissiveIntensity: 0.2, roughness: 0.4 });
    this.beamMaterial = beamMaterial('#ffe6a8', 0, { reverse: true });
    const cone = new THREE.ConeGeometry(1.9, 13, 20, 1, true).translate(0, -6.5, 0).rotateX(-Math.PI / 2 + 0.07);
    for (const s of [-1, 1]) {
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.15, 16), this.lampMaterial);
      lamp.position.set(s * 0.56, 1.1, 2.005);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.13, 0.05), this.tailMaterial);
      tail.position.set(s * 0.68, 0.98, -1.78);
      const beam = new THREE.Mesh(cone, this.beamMaterial);
      beam.position.set(s * 0.56, 1.1, 2.0);
      beam.renderOrder = 7;
      this.body.add(lamp, tail, beam);
    }
    this.flag = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.34, 8, 2).translate(-0.31, 0, 0).rotateY(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#e2542b', side: THREE.DoubleSide, roughness: 0.9 }));
    this.flag.position.set(-0.78, 2.8, -1.62);
    this.flagRest = this.flag.geometry.attributes.position.clone();
    this.body.add(this.flag);
    this.driver = buildSeatedDriver();
    this.body.add(this.driver);

    this.pos = new THREE.Vector3(x, 0, z);
    this.yaw = yaw;
    this.vx = 0; this.vz = 0; this.vy = 0;
    this.steer = 0; this.throttle = 0;
    this.slip = 0;          // sideways speed, drives skid marks and tyre noise
    this.airborne = false;
    this.occupied = false;
    this.braking = false;
    this.pitch = 0; this.roll = 0;          // ground alignment
    this.spring = { pitch: 0, roll: 0, heave: 0, vp: 0, vr: 0, vh: 0 };
    this.dustTimer = 0;
    this.landing = 0;       // impact strength of the most recent landing, consumed by the audio
    this.sync();
  }

  // Signed forward speed. Assigning it launches the buggy along its heading.
  get speed() { return this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw); }
  set speed(v) { this.vx = Math.sin(this.yaw) * v; this.vz = Math.cos(this.yaw) * v; }
  floorAt(x, z) { return groundHeight(x, z); }

  // Settle onto the ground at the current x/z without any motion.
  sync() {
    this.pos.y = this.floorAt(this.pos.x, this.pos.z);
    this.alignToGround(1);
    this.pose();
  }

  // input: { throttle: -1..1, steer: -1..1 (left positive), brake: handbrake }
  update(dt, input, effects) {
    const steps = Math.max(1, Math.ceil(dt / 0.02));
    for (let i = 0; i < steps; i++) this.step(dt / steps, input);
    this.animate(dt, input, effects);
  }

  step(dt, input) {
    const throttle = this.occupied ? input.throttle : 0;
    this.throttle = damp(this.throttle, throttle, 6, dt);
    const road = isRoad(this.pos.x, this.pos.z);
    this.onRoad = road;
    let sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    let forward = this.vx * sin + this.vz * cos;
    let side = this.vx * cos - this.vz * sin;
    const v = Math.abs(forward), top = road ? 29 : 20;
    const grounded = !this.airborne;
    const handbrake = this.occupied && input.brake;
    this.braking = this.occupied && ((throttle < 0 && forward > 0.6) || (throttle > 0 && forward < -0.6) || handbrake);

    if (grounded) {
      if (throttle > 0) forward += (forward < -0.6 ? 24 : (road ? 14.5 : 10.5) * (1 - clamp(forward / top, 0, 1) ** 2)) * dt;
      else if (throttle < 0) forward += (forward > 0.6 ? -24 : -9 * (1 - clamp(-forward / 8, 0, 1))) * dt;
      // rolling drag, stronger when parked or coasting off-road
      const drag = (road ? 0.12 : 0.3) + (throttle ? 0 : 0.45) + (this.occupied ? 0 : 3);
      forward *= Math.exp(-drag * dt);
      if (handbrake) forward -= Math.sign(forward) * Math.min(v, 11 * dt);
      if (!throttle && v < 0.12) forward = 0;
      if (this.occupied && v > 0.3) {
        // hills pull on the chassis
        const n = normalAt(this.pos.x, this.pos.z, 1.6, Buggy.tmp);
        if (!onBridge(this.pos.x, this.pos.z)) forward += (n.x * sin + n.z * cos) * 7 * dt;
      }
      // tyres scrub away sideways motion; the handbrake lets the tail step out
      const grip = handbrake ? 1.5 : (road ? 9 : 5.2) * (1 - clamp(Math.abs(side) / 26, 0, 0.55));
      side *= Math.exp(-grip * dt);
    }

    this.steer = damp(this.steer, this.occupied ? input.steer : 0, input.steer ? 6.5 : 9, dt);
    if (grounded) {
      // steering tightens at low speed and calms down as the buggy gets faster
      const response = clamp(v / 5, 0, 1) * lerp(1.85, 0.95, clamp(v / 26, 0, 1)) * (handbrake ? 1.5 : 1);
      this.yaw += this.steer * response * Math.sign(forward || 1) * dt;
    }
    // velocity stays put in the world while the chassis turns beneath it: that difference is drift
    this.vx = sin * forward + cos * side;
    this.vz = cos * forward - sin * side;
    sin = Math.sin(this.yaw); cos = Math.cos(this.yaw);
    this.slip = this.vx * cos - this.vz * sin;

    let nx = this.pos.x + this.vx * dt, nz = this.pos.z + this.vz * dt;
    const hit = resolve(nx, nz, 1.35, this.pos.y);
    if (hit) {
      const into = this.vx * hit.nx + this.vz * hit.nz;
      if (into < 0) {
        this.vx -= hit.nx * into * 1.25; this.vz -= hit.nz * into * 1.25;
        this.impact = Math.max(this.impact || 0, -into);
        this.spring.vp += clamp(-into * 0.05, 0, 0.9) * Math.sign(forward);
      }
      nx = hit.x; nz = hit.z;
      // wedged between obstacles the chassis cannot keep more speed than the ground it covers
      const speed = Math.hypot(this.vx, this.vz), covered = Math.hypot(nx - this.pos.x, nz - this.pos.z) / dt;
      if (speed > covered) { this.vx *= covered / speed; this.vz *= covered / speed; }
    }
    const climb = this.floorAt(nx, nz) - this.pos.y;
    const travel = Math.hypot(nx - this.pos.x, nz - this.pos.z);
    const blocked = wadeDepth(nx, nz) > 0.75 && wadeDepth(nx, nz) > wadeDepth(this.pos.x, this.pos.z);
    if (blocked || (climb > 0.35 && climb / Math.max(travel, 0.01) > 2.2) || Math.max(Math.abs(nx), Math.abs(nz)) > WORLD_HALF - 20) {
      this.vx *= -0.25; this.vz *= -0.25;
      nx = this.pos.x; nz = this.pos.z;
    }
    this.pos.x = nx; this.pos.z = nz;

    const floor = this.floorAt(nx, nz);
    if (this.airborne) {
      this.vy -= 19 * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= floor) {
        this.landing = Math.max(this.landing, -this.vy);
        this.spring.vh -= clamp(-this.vy * 0.32, 0, 3.2);
        this.pos.y = floor; this.vy = 0; this.airborne = false;
      }
    } else {
      const rise = (floor - this.pos.y) / dt;
      // leave the ground when it falls away faster than gravity can pull the buggy down
      if (rise < this.vy - 19 * dt - 2.2 && Math.abs(forward) > 9) { this.airborne = true; this.vy = clamp(this.vy, -2, 7); this.pos.y += this.vy * dt; }
      else { this.pos.y = floor; this.vy = clamp(rise, -14, 14); }
    }
    if (!this.airborne) this.alignToGround(1 - Math.exp(-12 * dt));

    // spring-damper chassis: targets come from acceleration, cornering load and bumps
    const s = this.spring, corner = clamp(this.steer * forward * 0.0075, -0.17, 0.17);
    const pitchGoal = clamp(-this.throttle * 0.045 + (this.braking ? 0.09 * Math.sign(forward) * clamp(v / 8, 0, 1) : 0), -0.1, 0.12);
    const rough = this.airborne ? 0 : clamp(v / 18, 0, 1) * (road ? 0.12 : 0.42);
    s.vp += ((pitchGoal - s.pitch) * 120 - s.vp * 11 + (Math.random() - 0.5) * rough * 12) * dt; s.pitch += s.vp * dt;
    s.vr += ((corner + this.slip * 0.006 - s.roll) * 110 - s.vr * 10 + (Math.random() - 0.5) * rough * 14) * dt; s.roll += s.vr * dt;
    s.vh += (((this.airborne ? 0.13 : 0) - s.heave) * 150 - s.vh * 12 + (Math.random() - 0.5) * rough * 22) * dt; s.heave = clamp(s.heave + s.vh * dt, -0.24, 0.2);
  }

  alignToGround(k) {
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    let front = 0, rear = 0, left = 0, right = 0;
    for (const w of this.wheels) {
      const x = this.pos.x + cos * w.sx * TRACK + sin * w.sz * AXLE;
      const z = this.pos.z - sin * w.sx * TRACK + cos * w.sz * AXLE;
      const h = this.floorAt(x, z);
      w.contact.set(x, h, z);
      if (w.sz > 0) front += h / 2; else rear += h / 2;
      if (w.sx > 0) right += h / 2; else left += h / 2;
    }
    this.pitch = lerp(this.pitch, clamp(-Math.atan2(front - rear, AXLE * 2), -0.75, 0.75), k);
    this.roll = lerp(this.roll, clamp(Math.atan2(right - left, TRACK * 2), -0.65, 0.65), k);
  }

  pose() {
    this.obj.position.copy(this.pos);
    this.obj.rotation.y = this.yaw;
    this.frame.rotation.set(this.pitch, 0, this.roll);
    const s = this.spring;
    this.body.position.y = s.heave;
    this.body.rotation.set(s.pitch, 0, s.roll);
  }

  animate(dt, input, effects) {
    this.pose();
    const speed = this.speed, v = Math.abs(speed), slip = Math.abs(this.slip);
    const lit = this.occupied, dusk = effects ? effects.dusk : 0;
    for (const w of this.wheels) {
      const locked = input.brake && w.sz < 0 && this.occupied;
      if (!locked) w.angle += ((speed + (w.sz < 0 && this.throttle > 0.5 && v < 6 ? 5 : 0)) / WHEEL_RADIUS) * dt;
      w.spin.rotation.x = w.angle;
      if (w.sz > 0) w.pivot.rotation.y = this.steer * 0.52;
      // each wheel hangs down to its own patch of ground
      const plane = this.pos.y - Math.sin(this.pitch) * w.sz * AXLE + Math.sin(this.roll) * w.sx * TRACK;
      const drop = this.airborne ? -0.2 : clamp(w.contact.y - plane, -0.24, 0.24);
      w.drop = damp(w.drop, drop, 18, dt);
      w.pivot.position.y = WHEEL_RADIUS + w.drop;
    }
    this.lampMaterial.color.set(lit ? '#fff4d2' : '#b9ad8c');
    if (this.driver) {
      this.driver.visible = lit;
      if (lit) {
        const d = this.driver.userData;
        d.torso.rotation.z = -this.steer * 0.16;
        d.head.rotation.y = this.steer * 0.38;
        d.tail.rotation.y = 0.15 + Math.sin(performance.now() * 0.012 + v) * (0.12 + clamp(v / 22, 0, 0.45));
      }
    }
    this.beamMaterial.uniforms.uStrength.value = damp(this.beamMaterial.uniforms.uStrength.value, lit ? 0.12 + dusk * 0.4 : 0, 5, dt);
    this.tailMaterial.emissiveIntensity = damp(this.tailMaterial.emissiveIntensity, this.braking ? 4 : lit ? 0.9 : 0.15, 18, dt);
    // pennant ripples harder with speed
    const p = this.flag.geometry.attributes.position, time = performance.now() * 0.001;
    for (let i = 0; i < p.count; i++) {
      const along = -this.flagRest.getZ(i) / 0.62;
      p.setX(i, Math.sin(time * (5 + v * 0.7) + along * 5) * along * 0.1);
      p.setY(i, this.flagRest.getY(i) - along * along * 0.22 * (1 - clamp(v / 12, 0, 1)));
    }
    p.needsUpdate = true;
    if (effects) this.kickUp(dt, effects, v, slip, input);
  }

  // Dust plumes, gravel, spray and tyre tracks.
  kickUp(dt, { puffs, tracks, colours }, v, slip, input) {
    if (this.airborne) { this.wheels.forEach((_, i) => tracks.lift(i)); return; }
    const sliding = slip > 2.4 || (input.brake && v > 5);
    this.dustTimer -= dt * (v / 9 + slip / 4 + (this.throttle > 0.6 && v < 5 ? 1 : 0));
    const wading = wadeDepth(this.pos.x, this.pos.z) > 0.05;
    const planked = onBridge(this.pos.x, this.pos.z) || onPier(this.pos.x, this.pos.z);
    while (this.dustTimer <= 0) {
      this.dustTimer += 0.05;
      if (planked) continue;
      const w = this.wheels[2 + (Math.random() > 0.5 ? 1 : 0)].contact;
      puffs.emit({
        x: w.x + (Math.random() - 0.5) * 0.4, y: w.y + 0.2, z: w.z + (Math.random() - 0.5) * 0.4,
        vx: -this.vx * 0.12 + (Math.random() - 0.5) * 1.5, vy: 0.7 + Math.random() * (wading ? 3.5 : 1.1), vz: -this.vz * 0.12 + (Math.random() - 0.5) * 1.5,
        life: wading ? 0.7 : 1.1 + Math.random() * 0.9, size: wading ? 0.5 : 0.9 + v * 0.025, grow: wading ? 1 : 2.8, alpha: (this.onRoad ? 0.6 : 0.36) + (sliding ? 0.2 : 0),
        drag: 1.1, lift: wading ? -9 : 0.25, color: wading ? colours.spray : this.onRoad ? colours.dust : colours.soil,
      });
    }
    this.wheels.forEach((w, i) => {
      if (v < 0.5 || planked || wading) tracks.lift(i);
      else tracks.lay(i, w.contact, this.vx, this.vz, sliding ? 0.6 : this.onRoad ? 0.3 : 0.24);
    });
  }
}
Buggy.tmp = new THREE.Vector3();

// Ribbons pressed into the ground behind each wheel, kept in one ring buffer that slowly fades.
export class TyreTracks {
  constructor(scene, capacity = 1400) {
    this.capacity = capacity;
    this.next = 0;
    this.last = [null, null, null, null];
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(capacity * 12), 3).setUsage(THREE.DynamicDrawUsage);
    this.ink = new THREE.BufferAttribute(new Float32Array(capacity * 8), 2).setUsage(THREE.DynamicDrawUsage); // birth time, darkness
    this.side = new THREE.BufferAttribute(new Float32Array(capacity * 8), 2).setUsage(THREE.DynamicDrawUsage); // across, along
    const index = new Uint32Array(capacity * 6);
    for (let i = 0; i < capacity; i++) index.set([0, 1, 2, 1, 3, 2].map((k) => k + i * 4), i * 6);
    geo.setAttribute('position', this.pos); geo.setAttribute('ink', this.ink); geo.setAttribute('side', this.side);
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    this.uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: { value: 0 } };
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        attribute vec2 ink; attribute vec2 side;
        uniform float uTime;
        varying float vInk; varying vec2 vSide;
        #include <fog_pars_vertex>
        void main() {
          vInk = ink.y * smoothstep(34.0, 14.0, uTime - ink.x);
          vSide = side;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_Position.z -= 0.0006 * gl_Position.w;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        varying float vInk; varying vec2 vSide;
        #include <fog_pars_fragment>
        void main() {
          float edge = smoothstep(1.0, 0.65, abs(vSide.x));
          float tread = 0.62 + 0.38 * step(0.45, fract(vSide.y * 4.0 + abs(vSide.x) * 0.9));
          gl_FragColor = vec4(0.17, 0.12, 0.075, vInk * edge * tread);
          #ifdef USE_FOG
            gl_FragColor.a *= 1.0 - fogAmount();
          #endif
        }`,
      transparent: true, depthWrite: false, fog: true, toneMapped: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }
  lift(wheel) { this.last[wheel] = null; }
  lay(wheel, at, vx, vz, ink) {
    const last = this.last[wheel];
    const len = Math.hypot(vx, vz) || 1, nx = (vz / len) * 0.17, nz = (-vx / len) * 0.17;
    if (!last) { this.last[wheel] = { x: at.x, y: at.y, z: at.z, nx, nz, d: 0 }; return; }
    const gap = Math.hypot(at.x - last.x, at.z - last.z);
    if (gap < 0.45) return;
    if (gap > 4) { this.last[wheel] = null; return; }
    const i = this.next * 4, d = last.d + gap;
    this.next = (this.next + 1) % this.capacity;
    const vertex = (k, x, z, across, along) => {
      this.pos.setXYZ(i + k, x, groundHeight(x, z) + 0.035, z);
      this.ink.setXY(i + k, this.uniforms.uTime.value, ink);
      this.side.setXY(i + k, across, along);
    };
    vertex(0, last.x - last.nx, last.z - last.nz, -1, last.d); vertex(1, last.x + last.nx, last.z + last.nz, 1, last.d);
    vertex(2, at.x - nx, at.z - nz, -1, d); vertex(3, at.x + nx, at.z + nz, 1, d);
    this.pos.needsUpdate = this.ink.needsUpdate = this.side.needsUpdate = true;
    this.last[wheel] = { x: at.x, y: at.y, z: at.z, nx, nz, d };
  }
  update(time) { this.uniforms.uTime.value = time; }
}

// The single real headlight, shared by every buggy and carried by whichever one is being driven.
export class Headlight {
  constructor(scene) {
    this.light = new THREE.SpotLight(0xffe9bd, 0, 75, 0.5, 0.65, 1.1);
    scene.add(this.light, this.light.target);
  }
  update(dt, buggy, dusk) {
    this.light.intensity = damp(this.light.intensity, buggy ? 25 + dusk * 190 : 0, 6, dt);
    if (!buggy) return;
    const sin = Math.sin(buggy.yaw), cos = Math.cos(buggy.yaw);
    this.light.position.set(buggy.pos.x + sin * 2.1, buggy.pos.y + 1.5, buggy.pos.z + cos * 2.1);
    this.light.target.position.set(buggy.pos.x + sin * 22, buggy.pos.y - Math.sin(buggy.pitch) * 20 - 0.6, buggy.pos.z + cos * 22);
  }
}
