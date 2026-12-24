// character.js — the courier on foot: a stylised explorer with procedural
// walk / run / jump animation, third-person movement, sprint, jump and swimming-safe shore limits.
import * as THREE from 'three';
import { damp, dampAngle, clamp, lerp } from './noise.js';
import { groundHeight, heightAt, SEA_LEVEL } from './terrain.js';
import { onCauseway, onIslet } from './landmarks.js';
import { landmarkById } from './terrain.js';

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...opts });

function limb(w, h, d, m, pivotY) {
  const pivot = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.y = -h / 2;
  mesh.castShadow = true;
  pivot.add(mesh);
  pivot.position.y = pivotY;
  return pivot;
}

export function buildCourierModel() {
  const root = new THREE.Group();
  const skin = mat('#d8a27a'), jacket = mat('#c8642c'), pants = mat('#3b4658'), boot = mat('#3a2a1e');
  const scarf = mat('#e8c25a'), pack = mat('#5b6b3a'), hat = mat('#7a5a36');

  const hips = new THREE.Group();
  hips.position.y = 0.92;
  root.add(hips);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.3), jacket);
  torso.position.y = 0.32; torso.castShadow = true;
  hips.add(torso);
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.32), boot);
  belt.position.y = 0.02; hips.add(belt);
  const scarfMesh = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.06, 8, 16), scarf);
  scarfMesh.rotation.x = Math.PI / 2; scarfMesh.position.y = 0.64;
  hips.add(scarfMesh);
  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.4, 0.04), scarf);
  scarfTail.position.set(0.08, 0.42, -0.19);
  hips.add(scarfTail);

  const head = new THREE.Group();
  head.position.y = 0.72;
  hips.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), skin);
  skull.position.y = 0.12; skull.castShadow = true;
  head.add(skull);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.175, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), mat('#3a2618'));
  hair.position.y = 0.14;
  head.add(hair);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 18), hat);
  brim.position.y = 0.24;
  head.add(brim);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.16, 16), hat);
  crown.position.y = 0.32;
  head.add(crown);
  const eyeM = mat('#1b1b1b');
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), eyeM);
    eye.position.set(s * 0.06, 0.13, 0.155);
    head.add(eye);
  }

  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.22), pack);
  backpack.position.set(0, 0.34, -0.26); backpack.castShadow = true;
  hips.add(backpack);
  const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.46, 10), mat('#a3462f'));
  bedroll.rotation.z = Math.PI / 2; bedroll.position.set(0, 0.64, -0.27);
  hips.add(bedroll);
  // lantern hanging from the pack
  const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.12), new THREE.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ffb347', emissiveIntensity: 1.2 }));
  lantern.position.set(0.24, 0.12, -0.28);
  hips.add(lantern);

  const armL = limb(0.14, 0.58, 0.15, jacket, 0.58); armL.position.x = -0.33;
  const armR = limb(0.14, 0.58, 0.15, jacket, 0.58); armR.position.x = 0.33;
  hips.add(armL, armR);
  for (const arm of [armL, armR]) {
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), skin);
    hand.position.y = -0.58;
    arm.add(hand);
  }
  const legL = limb(0.18, 0.86, 0.2, pants, 0.0); legL.position.x = -0.13;
  const legR = limb(0.18, 0.86, 0.2, pants, 0.0); legR.position.x = 0.13;
  hips.add(legL, legR);
  for (const leg of [legL, legR]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.3), boot);
    b.position.set(0, -0.8, 0.04); b.castShadow = true;
    leg.add(b);
  }
  return { root, hips, head, armL, armR, legL, legR, lantern };
}

export class Courier {
  constructor(scene, x, z) {
    this.model = buildCourierModel();
    this.obj = this.model.root;
    scene.add(this.obj);
    this.pos = new THREE.Vector3(x, 0, z);
    this.velY = 0;
    this.yaw = 0;
    this.speed = 0;
    this.onGround = true;
    this.phase = 0;
    this.visible = true;
    this.stepTimer = 0;
    this.snapToGround();
  }
  snapToGround() {
    this.pos.y = this.floorAt(this.pos.x, this.pos.z);
    this.obj.position.copy(this.pos);
  }
  floorAt(x, z) {
    if (onCauseway(x, z)) return 1.15;
    if (onIslet(x, z)) return 1.6;
    return groundHeight(x, z);
  }
  setVisible(v) { this.obj.visible = v; this.visible = v; }

  // input: {forward, strafe, sprint, jump}; camYaw: camera yaw
  update(dt, input, camYaw, onStep) {
    const walk = 4.6, run = 8.6;
    const target = input.sprint ? run : walk;
    let mx = 0, mz = 0;
    if (input.forward || input.strafe) {
      const f = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw));
      const r = new THREE.Vector3(-f.z, 0, f.x);
      mx = f.x * input.forward + r.x * input.strafe;
      mz = f.z * input.forward + r.z * input.strafe;
      const len = Math.hypot(mx, mz) || 1;
      mx /= len; mz /= len;
    }
    const moving = (mx !== 0 || mz !== 0);
    this.speed = damp(this.speed, moving ? target : 0, moving ? 9 : 12, dt);
    if (moving) this.yaw = dampAngle(this.yaw, Math.atan2(mx, mz), 12, dt);

    const nx = this.pos.x + mx * this.speed * dt;
    const nz = this.pos.z + mz * this.speed * dt;
    // keep out of deep water (sea and mere), allow causeway and islet
    const floorNew = this.floorAt(nx, nz);
    const special = onCauseway(nx, nz) || onIslet(nx, nz);
    if (special || (floorNew > SEA_LEVEL - 0.35 && heightAt(nx, nz) > -1.2)) {
      // slope limit
      const rise = floorNew - this.floorAt(this.pos.x, this.pos.z);
      const dist = Math.hypot(nx - this.pos.x, nz - this.pos.z);
      if (!(dist > 0 && rise / dist > 1.6 && rise > 0.3)) { this.pos.x = nx; this.pos.z = nz; }
    }

    const floor = this.floorAt(this.pos.x, this.pos.z);
    if (input.jump && this.onGround) { this.velY = 6.4; this.onGround = false; }
    this.velY -= 18 * dt;
    this.pos.y += this.velY * dt;
    if (this.pos.y <= floor) {
      this.pos.y = floor; this.velY = 0; this.onGround = true;
    } else if (this.onGround && this.pos.y - floor < 0.6 && this.velY <= 0) {
      // stick to ground on gentle descents
      this.pos.y = damp(this.pos.y, floor, 20, dt);
    } else if (this.pos.y > floor + 0.05) {
      this.onGround = false;
    }
    if (this.onGround && this.pos.y < floor) this.pos.y = floor;

    this.obj.position.copy(this.pos);
    this.obj.rotation.y = this.yaw;
    this.animate(dt, onStep);
  }

  animate(dt, onStep) {
    const m = this.model;
    const sp = this.speed;
    this.phase += dt * (4 + sp * 1.5);
    const amp = clamp(sp / 5, 0, 1.2);
    if (!this.onGround) {
      m.legL.rotation.x = damp(m.legL.rotation.x, -0.6, 10, dt);
      m.legR.rotation.x = damp(m.legR.rotation.x, 0.4, 10, dt);
      m.armL.rotation.x = damp(m.armL.rotation.x, -2.4, 8, dt);
      m.armR.rotation.x = damp(m.armR.rotation.x, -2.4, 8, dt);
      m.hips.position.y = 0.92;
    } else {
      const s = Math.sin(this.phase);
      m.legL.rotation.x = s * 0.75 * amp;
      m.legR.rotation.x = -s * 0.75 * amp;
      m.armL.rotation.x = -s * 0.6 * amp;
      m.armR.rotation.x = s * 0.6 * amp;
      m.armL.rotation.z = 0.08; m.armR.rotation.z = -0.08;
      m.hips.position.y = 0.92 + Math.abs(Math.cos(this.phase)) * 0.06 * amp;
      m.hips.rotation.x = lerp(m.hips.rotation.x, amp > 0.9 ? 0.14 : 0.03 * amp, 0.1);
      if (sp > 0.5) {
        const step = Math.floor(this.phase / Math.PI);
        if (step !== this.stepTimer) { this.stepTimer = step; if (onStep) onStep(sp > 6); }
      }
    }
    m.head.rotation.y = Math.sin(this.phase * 0.3) * 0.05;
  }
}
