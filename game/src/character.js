// character.js — the courier on foot: a jointed explorer with a procedural gait (hips, knees,
// elbows, counter-rotation), a trailing scarf, a swinging lantern and forgiving movement.
import * as THREE from 'three';
import { clamp, damp, dampAngle, angleDelta, lerp } from './noise.js';
import { groundHeight, onBridge, onPier, wadeDepth, WORLD_HALF } from './terrain.js';
import { resolve } from './colliders.js';
import { buildParaglider } from './world_extras.js';

const cloth = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

function part(geometry, material, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}
const capsule = (r, len) => new THREE.CapsuleGeometry(r, len, 5, 10);

// Two-segment limb. Returns the upper joint; `lower` bends at the knee or elbow.
function limb(parent, x, y, upper, lower, rUpper, rLower, matUpper, matLower) {
  const joint = new THREE.Group();
  joint.position.set(x, y, 0);
  parent.add(joint);
  part(capsule(rUpper, upper - rUpper), matUpper, 0, -upper / 2, 0, joint);
  const hinge = new THREE.Group();
  hinge.position.y = -upper;
  joint.add(hinge);
  part(capsule(rLower, lower - rLower), matLower, 0, -lower / 2, 0, hinge);
  joint.lower = hinge;
  return joint;
}

function buildModel() {
  const skin = cloth('#d9a27b', { roughness: 0.7 }), coat = cloth('#b8502a'), coatDark = cloth('#8f3b20'), trousers = cloth('#3f4a5e');
  const leather = cloth('#4a3322', { roughness: 0.6 }), pack = cloth('#66753f'), felt = cloth('#7c5a34'), wool = cloth('#f0c04e', { side: THREE.DoubleSide }), brass = cloth('#d2a04a', { metalness: 0.7, roughness: 0.35 });
  const root = new THREE.Group();
  root.name = 'courier';
  const hips = new THREE.Group();
  hips.position.y = 0.94;
  root.add(hips);
  part(new THREE.CapsuleGeometry(0.165, 0.1, 4, 12).rotateZ(Math.PI / 2), trousers, 0, 0, 0, hips);

  const chest = new THREE.Group();
  hips.add(chest);
  part(new THREE.LatheGeometry([[0.0, 0], [0.235, 0], [0.2, 0.14], [0.225, 0.36], [0.205, 0.5], [0.1, 0.58], [0, 0.59]].map(([r, y]) => new THREE.Vector2(r, y)), 16).scale(1, 1, 0.72), coat, 0, 0.03, 0, chest);
  // coat skirt, belt, buttons, collar
  part(new THREE.CylinderGeometry(0.215, 0.3, 0.26, 16, 1, true).scale(1, 1, 0.76), cloth('#a84725', { side: THREE.DoubleSide }), 0, -0.07, 0, chest);
  part(new THREE.CylinderGeometry(0.232, 0.232, 0.07, 16).scale(1, 1, 0.76), leather, 0, 0.07, 0, chest);
  part(new THREE.BoxGeometry(0.09, 0.08, 0.02), brass, 0, 0.07, 0.178, chest);
  for (let i = 0; i < 3; i++) part(new THREE.SphereGeometry(0.016, 6, 5), brass, 0.045, 0.2 + i * 0.11, 0.158, chest);
  part(new THREE.TorusGeometry(0.115, 0.055, 8, 18).rotateX(Math.PI / 2), wool, 0, 0.6, 0, chest);
  for (const s of [-1, 1]) part(new THREE.TorusGeometry(0.2, 0.02, 5, 14, Math.PI * 1.1).rotateY(Math.PI / 2), leather, s * 0.12, 0.4, -0.02, chest);

  // satchel, bedroll and the lantern that swings from it
  part(new THREE.BoxGeometry(0.36, 0.42, 0.19, 2, 2, 2), pack, 0, 0.34, -0.25, chest);
  part(new THREE.BoxGeometry(0.38, 0.16, 0.21), cloth('#525f33'), 0, 0.5, -0.25, chest);
  for (const s of [-1, 1]) part(new THREE.BoxGeometry(0.035, 0.44, 0.015), leather, s * 0.1, 0.34, -0.352, chest);
  part(capsule(0.082, 0.36).rotateZ(Math.PI / 2), cloth('#4d7f86'), 0, 0.655, -0.25, chest);
  const lantern = new THREE.Group();
  lantern.position.set(0.25, 0.3, -0.26);
  chest.add(lantern);
  const flame = new THREE.MeshStandardMaterial({ color: '#ffd891', emissive: '#ff9f3a', emissiveIntensity: 1.6 });
  part(new THREE.CylinderGeometry(0.045, 0.045, 0.1, 8), flame, 0, -0.17, 0, lantern).castShadow = false;
  part(new THREE.ConeGeometry(0.07, 0.06, 8), brass, 0, -0.09, 0, lantern);
  part(new THREE.CylinderGeometry(0.06, 0.065, 0.025, 8), brass, 0, -0.23, 0, lantern);

  // head with a brimmed hat
  const head = new THREE.Group();
  head.position.y = 0.66;
  chest.add(head);
  part(new THREE.CylinderGeometry(0.055, 0.06, 0.1, 10), skin, 0, 0, 0, head);
  part(new THREE.SphereGeometry(0.145, 20, 16).scale(0.92, 1.08, 1), skin, 0, 0.15, 0, head);
  part(new THREE.SphereGeometry(0.152, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62).rotateX(-0.5), cloth('#3d291b'), 0, 0.16, -0.012, head);
  part(new THREE.SphereGeometry(0.022, 8, 6), skin, 0, 0.135, 0.15, head);
  for (const s of [-1, 1]) {
    part(new THREE.SphereGeometry(0.017, 8, 6), cloth('#201a17', { roughness: 0.2 }), s * 0.052, 0.165, 0.132, head);
    part(new THREE.BoxGeometry(0.042, 0.009, 0.012), cloth('#3d291b'), s * 0.052, 0.2, 0.137, head);
    part(new THREE.SphereGeometry(0.026, 8, 6), skin, s * 0.137, 0.14, 0, head);
  }
  const brim = new THREE.CylinderGeometry(0.29, 0.275, 0.022, 28, 1);
  const bp = brim.attributes.position;
  for (let i = 0; i < bp.count; i++) bp.setY(i, bp.getY(i) + Math.abs(bp.getX(i)) ** 2 * 0.75 - Math.max(0, bp.getZ(i)) * 0.09); // rolled sides
  part(brim, felt, 0, 0.255, 0, head);
  part(new THREE.LatheGeometry([[0.158, 0], [0.145, 0.1], [0.12, 0.155], [0.05, 0.14], [0, 0.135]].map(([r, y]) => new THREE.Vector2(r, y)), 18), felt, 0, 0.255, 0, head);
  part(new THREE.CylinderGeometry(0.159, 0.162, 0.035, 18), coatDark, 0, 0.283, 0, head);
  part(new THREE.ConeGeometry(0.018, 0.22, 5).rotateX(-0.5).rotateZ(-0.35), cloth('#e9e2d0'), 0.15, 0.37, -0.04, head);

  const armL = limb(chest, -0.255, 0.49, 0.27, 0.26, 0.062, 0.05, coat, coatDark), armR = limb(chest, 0.255, 0.49, 0.27, 0.26, 0.062, 0.05, coat, coatDark);
  for (const a of [armL, armR]) part(new THREE.SphereGeometry(0.054, 10, 8), leather, 0, -0.29, 0, a.lower);
  const legL = limb(hips, -0.1, -0.02, 0.42, 0.4, 0.084, 0.064, trousers, trousers), legR = limb(hips, 0.1, -0.02, 0.42, 0.4, 0.084, 0.064, trousers, trousers);
  for (const l of [legL, legR]) {
    part(new THREE.CylinderGeometry(0.083, 0.076, 0.24, 12), leather, 0, -0.29, 0, l.lower);
    part(capsule(0.066, 0.13).rotateX(Math.PI / 2).scale(1, 0.85, 1), leather, 0, -0.435, 0.05, l.lower);
  }

  // scarf tail: a ribbon whose spine is simulated in world space
  const ribbon = new THREE.PlaneGeometry(0.13, 0.75, 1, 7);
  const scarf = new THREE.Mesh(ribbon, wool);
  scarf.castShadow = true;
  scarf.frustumCulled = false;
  return { root, hips, chest, head, armL, armR, legL, legR, lantern, flame, scarf };
}

export class Courier {
  constructor(scene, x, z, glow) {
    this.model = buildModel();
    this.glider = buildParaglider();
    this.model.chest.add(this.glider);
    this.gliding = false;
    this.obj = this.model.root;
    scene.add(this.obj, this.model.scarf);
    this.pos = new THREE.Vector3(x, 0, z);
    this.yaw = 0; this.speed = 0; this.velY = 0;
    this.dirX = 0; this.dirZ = 1;
    this.onGround = true;
    this.coyote = 0;      // grace period for jumping just after leaving a ledge
    this.phase = 0; this.steps = 0; this.idle = 0;
    this.crouch = 0; this.lean = 0; this.bank = 0; this.swing = 0; this.swingV = 0;
    this.wave = 0;        // seconds left of the lantern-raising gesture
    this.spine = Array.from({ length: 8 }, () => new THREE.Vector3());
    this.lamp = glow ? glow.add(x, 0, z, '#ffb552', { size: 1.5, strength: 0.7, light: 0.45 }) : null;
    this.visible = true;
    this.snapToGround();
  }
  floorAt(x, z) { return groundHeight(x, z); }
  toggleGlide() {
    if (this.gliding) { this.gliding = false; return false; }
    if (this.onGround) { this.velY = 7.4; this.pos.y += 0.45; this.onGround = false; }
    this.gliding = true;
    return true;
  }
  snapToGround() {
    this.pos.y = this.floorAt(this.pos.x, this.pos.z);
    this.velY = 0;
    this.obj.position.copy(this.pos);
    this.obj.rotation.y = this.yaw;
    if (this.glider) {
      this.glider.visible = this.gliding;
      if (this.gliding) {
        this.glider.rotation.z = clamp(this.bank * 1.4, -0.32, 0.32);
        this.glider.rotation.x = 0.08 + Math.sin(this.idle * 3.5) * 0.03;
      }
    }
    this.obj.updateMatrixWorld(true);
    this.spine.forEach((p, i) => { this.neck(p); p.y -= i * 0.1; });
  }
  setVisible(v) {
    this.visible = this.obj.visible = this.model.scarf.visible = v;
    if (this.lamp) this.lamp.level = v ? 1 : 0;
  }
  raiseLantern() { this.wave = 1.8; }
  neck(out) { return this.model.chest.localToWorld(out.set(0.05, 0.6, -0.1)); }

  // input: { forward, strafe, sprint, jump }; camYaw orients movement to the camera
  update(dt, input, camYaw, onStep, onLand) {
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    let mx = fx * input.forward - fz * input.strafe, mz = fz * input.forward + fx * input.strafe;
    const len = Math.hypot(mx, mz), moving = len > 0.01;
    if (moving) {
      mx /= len; mz /= len;
      const k = 1 - Math.exp(-(this.onGround ? 14 : 4) * dt);
      this.dirX = lerp(this.dirX, mx, k); this.dirZ = lerp(this.dirZ, mz, k);
      const turn = angleDelta(this.yaw, Math.atan2(mx, mz));
      this.bank = damp(this.bank, clamp(-turn * 0.25, -0.22, 0.22) * clamp(this.speed / 6, 0, 1), 8, dt);
      this.yaw = dampAngle(this.yaw, Math.atan2(mx, mz), 11, dt);
    } else this.bank = damp(this.bank, 0, 8, dt);
    const depth = Math.max(0, wadeDepth(this.pos.x, this.pos.z));
    const top = (input.sprint ? 8.8 : 4.7) * (1 - clamp(depth, 0, 1) * 0.55);
    this.speed = damp(this.speed, moving ? top : 0, moving ? 7 : 11, dt);
    if (this.speed < 0.02) this.speed = 0;

    let nx = this.pos.x + this.dirX * this.speed * dt, nz = this.pos.z + this.dirZ * this.speed * dt;
    const hit = resolve(nx, nz, 0.34, this.pos.y);
    if (hit) { nx = hit.x; nz = hit.z; }
    const here = this.floorAt(this.pos.x, this.pos.z), next = this.floorAt(nx, nz);
    const run = Math.hypot(nx - this.pos.x, nz - this.pos.z);
    const tooDeep = wadeDepth(nx, nz) > 1.0 && next < here;
    const tooSteep = run > 0 && next - Math.max(here, this.pos.y) > 0.05 && (next - here) / run > 1.5;
    if (!tooDeep && !tooSteep && Math.max(Math.abs(nx), Math.abs(nz)) < WORLD_HALF - 5) { this.pos.x = nx; this.pos.z = nz; }
    else this.speed *= 0.6;

    const floor = this.floorAt(this.pos.x, this.pos.z);
    this.coyote = this.onGround ? 0.12 : this.coyote - dt;
    if (input.jump && this.coyote > 0 && this.velY <= 0.1) { this.velY = 6.9; this.onGround = false; this.coyote = 0; }
    else if (input.jump && !this.onGround && this.velY < -0.5 && !this.gliding && this.pos.y - floor > 1.4) { this.gliding = true; }
    if (this.onGround && this.pos.y - floor < 0.55) this.pos.y = floor; // hug gentle descents
    else {
      this.onGround = false;
      const lift = input.updraft || 0;
      if (this.gliding) {
        this.speed = damp(this.speed, moving ? 12.6 : 7.2, 4, dt);
        this.velY = damp(this.velY, lift > 0 ? Math.min(lift, 9.5) : -2.2, 5.5, dt);
      } else {
        this.velY -= (this.velY > 0 ? 17 : 24) * dt;
      }
      this.pos.y += this.velY * dt;
      if (this.pos.y <= floor && this.velY <= 0) {
        if (this.velY < -3 && !this.gliding) { this.crouch = clamp(-this.velY * 0.03, 0.08, 0.34); if (onLand) onLand(-this.velY); }
        this.pos.y = floor; this.velY = 0; this.onGround = true; this.gliding = false;
      }
    }
    this.obj.position.copy(this.pos);
    this.obj.position.y -= clamp(depth, 0, 1) * 0.08;
    this.obj.rotation.y = this.yaw;
    this.animate(dt, onStep);
  }

  animate(dt, onStep) {
    const m = this.model, v = this.speed;
    this.idle += dt;
    this.crouch = damp(this.crouch, 0, 7, dt);
    const gait = clamp(v / 4.7, 0, 1), run = clamp((v - 5) / 3.5, 0, 1);
    this.phase += dt * (v > 0.2 ? lerp(4.2, 7.4, clamp(v / 8.8, 0, 1)) * lerp(1.5, 1.85, run) : 0);
    const s = Math.sin(this.phase), c = Math.cos(this.phase);
    const pose = (joint, x, lower, rate = 22) => {
      joint.rotation.x = damp(joint.rotation.x, x, rate, dt);
      joint.lower.rotation.x = damp(joint.lower.rotation.x, lower, rate, dt);
    };
    const breathe = Math.sin(this.idle * 1.7);
    if (this.onGround) {
      const stride = lerp(0.55, 0.95, run) * gait;
      // the knee folds while its leg swings forward
      pose(m.legL, -s * stride - this.crouch, Math.max(0, c) * lerp(0.75, 1.75, run) * gait + this.crouch * 2.2);
      pose(m.legR, s * stride - this.crouch, Math.max(0, -c) * lerp(0.75, 1.75, run) * gait + this.crouch * 2.2);
      const arm = lerp(0.45, 0.95, run) * gait, bend = -lerp(0.18, 1.45, run) - gait * 0.15;
      pose(m.armL, s * arm + breathe * 0.02, bend);
      pose(m.armR, -s * arm + breathe * 0.02, bend);
      const bob = Math.abs(c) * lerp(0.035, 0.075, run) * gait;
      m.hips.position.y = damp(m.hips.position.y, 0.94 - 0.03 * gait + bob - this.crouch * 0.6, 24, dt);
      m.hips.rotation.y = s * 0.12 * gait;
      m.chest.rotation.y = -s * 0.24 * gait;
      const beat = Math.floor(this.phase / Math.PI + 0.5);
      if (v > 0.6 && beat !== this.steps) { this.steps = beat; if (onStep) onStep(run > 0.3, this.surface()); }
    } else {
      const rising = this.velY > 0;
      pose(m.legL, rising ? -0.9 : -0.35, rising ? 1.3 : 0.4, 11);
      pose(m.legR, rising ? 0.25 : -0.1, rising ? 0.7 : 0.35, 11);
      pose(m.armL, rising ? -0.7 : -0.3, -0.7, 11); pose(m.armR, rising ? -0.7 : -0.3, -0.7, 11);
    }
    const spread = this.onGround ? 0.1 : 0.75;
    m.armL.rotation.z = damp(m.armL.rotation.z, -spread, 10, dt); m.armR.rotation.z = damp(m.armR.rotation.z, spread, 10, dt);
    if (this.wave > 0) { // lift the lantern hand high
      this.wave -= dt;
      const k = clamp(Math.min(this.wave * 3, (1.8 - this.wave) * 4), 0, 1);
      m.armR.rotation.x = lerp(m.armR.rotation.x, -2.75, k); m.armR.lower.rotation.x = lerp(m.armR.lower.rotation.x, -0.25, k);
    }
    this.lean = damp(this.lean, run * 0.2 + gait * 0.05 + this.crouch * 0.6, 8, dt);
    m.chest.rotation.x = this.lean;
    m.hips.rotation.z = this.bank;
    m.chest.scale.y = 1 + breathe * 0.007 * (1 - gait);
    m.head.rotation.x = -this.lean * 0.7;
    // glance around while standing still
    const glance = Math.sin(this.idle * 0.31) * Math.sin(this.idle * 0.83);
    m.head.rotation.y = damp(m.head.rotation.y, (1 - gait) * glance * 0.6 + s * 0.08 * gait, 5, dt);
    // the lantern is a small driven pendulum
    this.swingV += (-this.swing * 60 - this.swingV * 3 + c * gait * 9 - (this.onGround ? 0 : this.velY * 1.5)) * dt;
    this.swing = clamp(this.swing + this.swingV * dt, -1, 1);
    m.lantern.rotation.x = this.swing - this.lean;
    m.flame.emissiveIntensity = 1.5 + Math.sin(this.idle * 11) * 0.25 + Math.sin(this.idle * 23) * 0.15;
    this.obj.updateMatrixWorld(true);
    if (this.lamp) { m.lantern.localToWorld(Courier.tmp.set(0, -0.17, 0)); this.lamp.x = Courier.tmp.x; this.lamp.y = Courier.tmp.y; this.lamp.z = Courier.tmp.z; }
    this.trailScarf(dt);
  }

  // Verlet-free rope: each point eases towards a wind-blown spot behind the previous one.
  trailScarf(dt) {
    const spine = this.spine, segment = 0.105, t = this.idle, side = Courier.side.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.neck(spine[0]);
    const drift = clamp(this.speed / 7, 0, 1);
    for (let i = 1; i < spine.length; i++) {
      const p = spine[i], q = spine[i - 1];
      const flutter = Math.sin(t * (4 + drift * 7) - i * 0.9) * (0.05 + drift * 0.09);
      const goal = Courier.tmp.set(
        -Math.sin(this.yaw) * (0.35 + drift) + side.x * flutter * 4 + 0.16, -1.05 + drift * 0.95 - this.velY * 0.12 + flutter, -Math.cos(this.yaw) * (0.35 + drift) + side.z * flutter * 4 + 0.09,
      ).normalize().multiplyScalar(segment).add(q);
      p.lerp(goal, 1 - Math.exp(-(20 - i) * dt));
      p.sub(q).setLength(segment).add(q);
    }
    const attr = this.model.scarf.geometry.attributes.position;
    spine.forEach((p, i) => {
      const w = 0.045 + i * 0.006;
      attr.setXYZ(i * 2, p.x - side.x * w, p.y, p.z - side.z * w);
      attr.setXYZ(i * 2 + 1, p.x + side.x * w, p.y, p.z + side.z * w);
    });
    attr.needsUpdate = true;
    this.model.scarf.geometry.computeVertexNormals();
  }

  // What the boots are touching, for footstep sounds.
  surface() {
    const { x, z } = this.pos;
    if (wadeDepth(x, z) > 0.04) return 'water';
    if (onBridge(x, z) || (onPier(x, z) && this.pos.y > 2.4)) return 'wood';
    if (this.pos.y < 3) return 'sand';
    return 'earth';
  }
}
Courier.tmp = new THREE.Vector3();
Courier.side = new THREE.Vector3();
