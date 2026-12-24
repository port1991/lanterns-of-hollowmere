// uplands.js — inland landmarks: Windmill Ridge, the Solar Relay Tower, the Canyon Suspension
// Bridge and the Hollowmere Standing Stones.
import * as THREE from 'three';
import { barrel, cottage, crate, fence, lantern } from '../kit.js';
import { beamMaterial } from '../fx.js';
import { BRIDGE, heightAt } from '../terrain.js';
import { fireBowl, RuneSet, veilMaterial } from './shared.js';

const groundLocal = (b, x, z) => heightAt(b.origin.x + x, b.origin.z + z) - b.origin.y;

// ------------------------------------------------------------------ Windmill Ridge
export function buildWindmill(b, ctx) {
  const { glow, lib } = ctx;
  const Z = -11, H = 13;
  const r = (y) => 5.1 - (y / H) * 1.9;
  b.cyl('stone', 5.7, 6.1, 1.5, 0, 0.5, Z, 16);
  for (let i = 0; i < 5; i++) {
    const y = i * (H / 5);
    b.cyl(i === 0 ? 'stone' : 'white', r(y + H / 5), r(y), H / 5, 0, 1.2 + y + H / 10, Z, 8);
    b.torus('dark', r(y + H / 5) + 0.02, 0.1, 0, 1.2 + y + H / 5, Z, Math.PI / 2, 0, Math.PI / 8, 8);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.strut('dark', [Math.sin(a) * r(0), 1.2, Z + Math.cos(a) * r(0)], [Math.sin(a) * r(H), 1.2 + H, Z + Math.cos(a) * r(H)], 0.13, 5);
  }
  // reefing stage half way up
  const stage = 5.4, stageR = 6.6;
  b.cyl('planks', stageR, stageR, 0.18, 0, stage, Z, 16);
  let first = null, last = null;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, x = Math.sin(a) * (stageR - 0.15), z = Z + Math.cos(a) * (stageR - 0.15);
    b.box('timber', 0.12, 1.1, 0.12, x, stage + 0.6, z);
    b.strut('timber', [Math.sin(a) * 4.5, stage - 2.2, Z + Math.cos(a) * 4.5], [x, stage - 0.1, z], 0.09, 5);
    const here = [x, stage + 1.12, z];
    if (last) b.strut('timber', last, here, 0.055, 4); else first = here;
    last = here;
  }
  b.strut('timber', last, first, 0.055, 4);
  // door, windows
  b.box('dark', 1.7, 2.9, 0.3, 0, 2.2, Z + 4.95, -0.12); b.box('teal', 1.35, 2.6, 0.34, 0, 2.1, Z + 4.99, -0.12);
  for (let i = 0; i < 3; i++) b.box('stone', 2.2, 0.28, 0.6, 0, 0.9 - i * 0.28, Z + 6.1 + i * 0.5);
  for (const [y, a] of [[8, 0.7], [8, -0.7], [11.2, 0.75], [11.2, -0.75], [3.6, 1.6], [3.6, -1.6]]) b.at(0, 1.2 + y - 0.8, Z, a, () => {
    const d = r(y) - 0.12;
    b.box('window', 0.8, 1.1, 0.2, 0, 0, d); b.box('dark', 1.05, 0.14, 0.3, 0, 0.6, d); b.box('dark', 1.05, 0.14, 0.34, 0, -0.6, d); b.box('dark', 0.08, 1.1, 0.24, 0, 0, d);
  });
  // cap with tail pole and finial
  const capY = 1.2 + H;
  b.add('clay', new THREE.SphereGeometry(3.7, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0, capY, Z);
  b.cyl('dark', 3.8, 3.6, 0.35, 0, capY, Z, 16);
  b.box('planks', 2.2, 2.0, 2.6, 0, capY + 1.3, Z + 2.8);
  b.box('clay', 2.7, 0.16, 3.0, 0, capY + 2.45, Z + 2.8);
  b.strut('timber', [0, capY + 1, Z - 3.2], [0, stage + 0.6, Z - 8.4], 0.13, 6);
  b.cyl('brass', 0.05, 0.05, 1.6, 0, capY + 4.3, Z, 5); b.sphere('brass', 0.24, 0, capY + 4.4, Z);
  b.solidCircle(0, Z, 6.2);

  // farmyard
  ctx.smokes.push(cottage(b, glow, { x: 16, z: -3, yaw: -0.85, w: 7, h: 3.2, d: 5.6, wall: 'cream', roof: 'thatch' }).smoke);
  for (const [x, z, y] of [[-14, -8, 0], [-12.2, -6.6, 0], [-15.6, -6.2, 0], [-13.6, -7.3, 1.65], [-17, -11, 0]]) {
    b.cyl('hay', 0.95, 0.95, 1.6, x, y + 0.92, z, 16, 0, 0.5, Math.PI / 2);
    for (const s of [-0.45, 0.45]) b.torus('rope', 0.97, 0.03, x + Math.cos(0.5) * s, y + 0.92, z - Math.sin(0.5) * s, 0, Math.PI / 2 + 0.5, 0, 16);
    if (!y) b.solidCircle(x, z, 1.1, 1.9);
  }
  // flour cart
  b.at(9, 0, 7, 0.5, () => {
    b.box('planks', 2.0, 0.14, 3.2, 0, 0.95, 0);
    for (const s of [-1, 1]) {
      b.box('planks', 0.1, 0.5, 3.2, s, 1.2, 0);
      b.torus('timber', 0.72, 0.08, s * 1.15, 0.72, 0, 0, Math.PI / 2, 0, 18);
      for (let i = 0; i < 4; i++) b.box('timber', 0.06, 1.4, 0.07, s * 1.15, 0.72, 0, i * 0.785);
      b.strut('timber', [s * 0.7, 0.9, 1.5], [s * 0.5, 0.25, 3.7], 0.06, 5);
    }
    for (let i = 0; i < 6; i++) b.rock('canvas', 0.95, 0.6, 0.75, (i % 2 - 0.5) * 0.95, 1.35 + (i > 3 ? 0.4 : 0), -0.9 + (i % 4 >> 1) * 0.95 + (i > 3 ? 0.4 : 0), i);
    b.solidBox(0, 0.2, 1.3, 1.8);
  });
  const rail = [];
  for (let i = 0; i <= 14; i++) { const a = 2.3 + (i / 14) * 1.85; const x = Math.sin(a) * 23, z = Math.cos(a) * 23; rail.push([x, groundLocal(b, x, z), z]); }
  fence(b, rail);
  const beaconFire = fireBowl(b, ctx, -6.5, 0, 5.5, 1.15);
  b.solidCircle(-6.5, 5.5, 1.1);

  const group = b.build('landmark-windmill');
  // sails turn, so they are assembled by a second builder
  const s = b.constructor;
  const sb = new s(lib, new THREE.Vector3(), 4);
  sb.cyl('iron', 0.5, 0.6, 1.4, 0, 0, 0, 10, Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const c = Math.cos(a), n = Math.sin(a);
    const at = (x, y, z) => [x * c - y * n, x * n + y * c, z];
    sb.strut('timber', at(0, -0.4, 0.2), at(0, 10.6, 0.2), 0.17, 6);
    for (let k = 0; k < 11; k++) sb.strut('timber', at(-0.35, 1.9 + k * 0.85, 0.28), at(2.0, 1.9 + k * 0.85, 0.46), 0.045, 4);
    for (const x of [-0.35, 0.85, 2.0]) sb.strut('timber', at(x, 1.8, 0.28 + (x + 0.35) * 0.077), at(x, 10.5, 0.28 + (x + 0.35) * 0.077), 0.045, 4);
    const cloth = new THREE.PlaneGeometry(2.15, 7.6, 4, 8);
    const p = cloth.attributes.position;
    for (let v = 0; v < p.count; v++) {
      const x = p.getX(v) + 0.88, y = p.getY(v) + 6.5;
      const [wx, wy] = at(x, y, 0);
      p.setXYZ(v, wx, wy, 0.42 + Math.sin(((x + 0.2) / 2.2) * Math.PI) * 0.2);
    }
    cloth.computeVertexNormals();
    sb.add('canvas', cloth);
  }
  const hub = sb.build('sails');
  hub.position.set(0, capY + 1.35, Z + 4.6);
  hub.rotation.x = -0.09;
  group.add(hub);
  let speed = 0.25;
  return {
    group,
    update(time, dt, level) {
      speed += (0.22 + level * 0.65 - speed) * Math.min(1, dt);
      hub.rotation.z += dt * speed;
      beaconFire.level = beaconFire.glow.level = level;
    },
  };
}

// ------------------------------------------------------------------ Solar Relay Tower
export function buildRelay(b, ctx) {
  const { glow } = ctx;
  const X = 6, Z = -11, H = 32;
  const half = (y) => 3.7 - (y / H) * 2.6;
  const corner = (i, y) => { const w = half(y), k = [[-1, -1], [1, -1], [1, 1], [-1, 1]][i % 4]; return [X + k[0] * w, y, Z + k[1] * w]; };
  for (let i = 0; i < 4; i++) {
    b.strut('steel', corner(i, 0), corner(i, H), 0.2, 6);
    const [x, , z] = corner(i, 0);
    b.box('stone', 1.6, 1.2, 1.6, x, 0.3, z);
    b.solidBox(x, z, 0.8, 0.8);
  }
  const levels = 9;
  for (let k = 0; k < levels; k++) {
    const y0 = 1 + (k / levels) * (H - 1), y1 = 1 + ((k + 1) / levels) * (H - 1);
    for (let i = 0; i < 4; i++) {
      b.strut('steel', corner(i, y1), corner(i + 1, y1), 0.09);
      b.strut('steel', corner(i, y0), corner(i + 1, y1), 0.06, 4);
      b.strut('steel', corner(i + 1, y0), corner(i, y1), 0.06, 4);
    }
  }
  // ladder and maintenance platforms
  for (let i = 0; i < 52; i++) b.box('iron', 0.5, 0.04, 0.04, X, 0.8 + i * 0.6, Z + half(0.8 + i * 0.6) + 0.12);
  for (const s of [-1, 1]) b.strut('iron', [X + s * 0.25, 0.4, Z + half(0) + 0.12], [X + s * 0.25, H, Z + half(H) + 0.12], 0.03, 4);
  for (const y of [12, 22, H]) {
    const w = half(y) + 1.1;
    b.box('iron', w * 2, 0.14, w * 2, X, y, Z);
    for (const s of [-1, 1]) for (const h of [0.55, 1.05]) {
      b.box('steel', w * 2, 0.05, 0.05, X, y + h, Z + s * w); b.box('steel', 0.05, 0.05, w * 2, X + s * w, y + h, Z);
    }
    for (let i = 0; i < 4; i++) b.box('steel', 0.07, 1.1, 0.07, X + [w, w, -w, -w][i], y + 0.55, Z + [w, -w, w, -w][i]);
  }
  for (const [y, a] of [[14, 0.4], [18, 2.4], [24.5, -0.8]]) b.at(X, y, Z, a, () => { // small relay drums
    b.cyl('enamel', 0.85, 0.85, 0.5, 0, 0, half(y) + 0.6, 18, Math.PI / 2);
    b.cyl('iron', 0.12, 0.12, 0.9, 0, 0, half(y) + 0.15, 6, Math.PI / 2);
  });

  // tracking solar rows with frames, struts and cable trenches
  for (let row = 0; row < 3; row++) for (let c = 0; c < 3; c++) {
    const x = -20 + c * 5.2, z = -19 + row * 5.6;
    const y = groundLocal(b, x, z);
    b.at(x, y, z, 0, () => {
      b.cyl('iron', 0.1, 0.14, 1.9, 0, 0.9, 0, 6);
      b.box('steel', 4.6, 0.1, 2.9, 0, 1.95, 0, 0.62);
      for (let i = 0; i < 6; i++) {
        const px = -1.5 + (i % 3) * 1.5, pz = i < 3 ? -0.7 : 0.7;
        b.box('solar', 1.42, 0.06, 1.32, px, 2.02 - Math.sin(0.62) * pz, 0.05 + Math.cos(0.62) * pz, 0.62);
      }
      b.solidBox(0, 0, 2.3, 1.2);
    });
  }
  // control hut
  b.at(17, 0, -1, -0.9, () => {
    b.box('stone', 6.4, 0.6, 5.0, 0, 0.1, 0);
    b.box('enamel', 6, 3, 4.6, 0, 1.9, 0);
    b.box('iron', 6.6, 0.22, 5.2, 0, 3.5, 0);
    b.box('teal', 1.1, 2.1, 0.12, -1.6, 1.45, 2.33); b.box('window', 2.2, 1.0, 0.1, 1.1, 2.0, 2.33); b.box('iron', 2.4, 0.1, 0.4, 1.1, 1.42, 2.4);
    for (let i = 0; i < 3; i++) b.box('iron', 1.0, 0.7, 1.0, -1.9 + i * 1.7, 3.95, -0.8);
    b.cyl('iron', 0.03, 0.04, 3.4, 2.5, 5.2, 1.4, 5);
    const p = lantern(b, -0.7, 2.7, 2.55);
    glow.add(p.x, p.y, p.z, '#ffb552', { size: 2.6, strength: 0.7, light: 0.8 });
    b.solidBox(0, 0, 3.1, 2.4);
  });
  crate(b, 12, -4.5, 1.2, 0.3); barrel(b, 11, -6.6); barrel(b, 12.2, -6.4);
  b.rope('iron', [X + 1.2, 12, Z + 2.8], [15.5, 3.6, -2], 1.6, 0.04);

  const group = b.build('landmark-relay');
  // steerable dish
  const dish = new THREE.Group();
  const bowl = new THREE.LatheGeometry(Array.from({ length: 12 }, (_, i) => new THREE.Vector2(0.01 + (i / 11) * 3.6, (i / 11) ** 2 * 1.25)), 32);
  const db = new b.constructor(ctx.lib, new THREE.Vector3(), 3);
  ctx.lib.get('enamel').side = THREE.DoubleSide;
  db.add('enamel', bowl);
  db.torus('steel', 3.6, 0.08, 0, 1.25, 0, Math.PI / 2, 0, 0, 36);
  for (let i = 0; i < 3; i++) { const a = i * 2.094; db.strut('steel', [Math.cos(a) * 3.3, 1.1, Math.sin(a) * 3.3], [0, 3.1, 0], 0.045); }
  db.sphere('brass', 0.3, 0, 3.1, 0); db.cyl('iron', 0.5, 0.7, 1.0, 0, -0.45, 0, 12);
  const dishModel = db.build('dish');
  dishModel.rotation.x = 0.85;
  dish.add(dishModel);
  dish.position.set(X, H + 1.6, Z);
  group.add(dish);

  const ringMaterial = new THREE.MeshBasicMaterial({ color: '#7fe9ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const rings = [0, 1, 2].map(() => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(5, 0.1, 6, 56), ringMaterial);
    m.rotation.x = Math.PI / 2; m.position.set(X, 0, Z); m.renderOrder = 7;
    group.add(m);
    return m;
  });
  const beam = beamMaterial('#6fe3ff', 0);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 180, 16, 1, true).translate(0, 90, 0), beam);
  column.position.set(X, H + 4, Z); column.renderOrder = 7;
  group.add(column);
  const tip = new THREE.Vector3(X, H + 4.2, Z).add(b.origin);
  const halo = glow.add(tip.x, tip.y, tip.z, '#6fe3ff', { size: 9, strength: 0.9 });
  const warning = [12, 22].map((y) => glow.add(tip.x + half(y) + 1.1, b.origin.y + y + 1.2, tip.z, '#ff4a32', { size: 2.4, strength: 0.9, flicker: 0 }));
  return {
    group,
    update(time, dt, level) {
      dish.rotation.y = Math.sin(time * 0.15) * 1.1 * (1 - level) + level * 0.9;
      warning.forEach((w, i) => { w.level = Math.max(0, Math.sin(time * 2.6 + i * Math.PI)) ** 3; });
      ringMaterial.opacity = level * 0.6;
      rings.forEach((m, i) => {
        const k = ((time * 0.16 + i / 3) % 1);
        m.visible = level > 0.02;
        m.position.y = 2 + k * (H + 2);
        m.scale.setScalar((1.15 - k * 0.75) * Math.min(1, k * 8, (1 - k) * 8));
      });
      beam.uniforms.uStrength.value = level * 0.55; beam.uniforms.uTime.value = time;
      column.visible = level > 0.01;
      halo.level = level;
    },
  };
}

// ------------------------------------------------------------------ Canyon Suspension Bridge
export function buildBridge(b, ctx) {
  const { glow } = ctx;
  const W = BRIDGE.halfWidth, z0 = BRIDGE.z0 - b.origin.z, z1 = BRIDGE.z1 - b.origin.z, towerH = 13, inset = 4;
  for (let z = z0 - 1.5; z <= z1 + 1.5; z += 0.58) {
    const worn = b.rnd();
    b.box(worn > 0.88 ? 'timber' : 'planks', W * 2 - 0.2 + (worn - 0.5) * 0.5, 0.16, 0.5, (b.rnd() - 0.5) * 0.12, -0.08, z, 0, (b.rnd() - 0.5) * 0.035);
  }
  for (const x of [-W + 0.5, 0, W - 0.5]) b.box('timber', 0.28, 0.34, z1 - z0 + 2, x, -0.36, 0);
  for (let z = z0 + 5; z < z1; z += 5) b.box('dark', W * 2 + 0.8, 0.26, 0.3, 0, -0.6, z);
  // towers: tapered stone legs, timber crossheads and pennants
  const fires = [];
  for (const end of [-1, 1]) {
    const tz = end * ((z1 - z0) / 2 - inset);
    for (const s of [-1, 1]) {
      const tx = s * (W + 1.1);
      const foot = Math.min(groundLocal(b, tx, tz), 0) - 2;
      for (let i = 0; i < 6; i++) {
        const w = 2.1 - i * 0.14, h = towerH / 6;
        b.box(i % 2 ? 'granite' : 'stone', w, h, w + 0.2, tx, i * h + h / 2 - 0.6, tz, 0, (b.rnd() - 0.5) * 0.05);
      }
      b.box('granite', 2.8, -foot, 3.0, tx, foot / 2 - 0.5, tz);
      b.solidBox(tx, tz, 1.1, 1.2);
      fires.push(fireBowl(b, ctx, tx, towerH - 0.7, tz, 0.8));
      const p = lantern(b, s * (W - 0.25), 3.0, tz + end * 1.5, 1.2);
      b.strut('iron', [tx, 3.6, tz + end * 1.0], [s * (W - 0.25), 3.5, tz + end * 1.5], 0.04);
      glow.add(p.x, p.y, p.z, '#ffb552', { size: 3, strength: 0.8, light: 1 });
      // land anchor
      b.rock('granite', 3.4, 2.6, 3.2, tx, 0.1, end * ((z1 - z0) / 2 + 9), 0.3);
      b.solidCircle(tx, end * ((z1 - z0) / 2 + 9), 1.6);
      b.rope('rope', [tx, towerH - 1.4, tz], [tx, 0.9, end * ((z1 - z0) / 2 + 9)], 0.5, 0.14);
    }
    b.box('timber', W * 2 + 4.4, 0.7, 0.8, 0, towerH - 2.6, tz); b.box('dark', W * 2 + 3.4, 0.4, 0.5, 0, towerH - 4.0, tz);
    b.box('planks', 4.6, 1.1, 0.16, 0, towerH - 3.3, tz + end * 0.45);
    for (const s of [-1, 1]) b.box('banner', 1.0, 2.8, 0.05, s * 2.4, towerH - 5.6, tz + end * 0.3, 0.06);
  }
  // cables, hangers and woven railings
  const span = (z1 - z0) / 2 - inset, cableY = (z) => 2.1 + (towerH - 3.6) * (z / span) ** 2;
  for (const s of [-1, 1]) {
    const x = s * (W + 0.55), pts = [];
    for (let i = 0; i <= 30; i++) { const z = -span + (i / 30) * span * 2; pts.push(new THREE.Vector3(x + s * 0.5 * (z / span) ** 2, cableY(z), z)); }
    b.add('rope', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.13, 6));
    let k = 0;
    for (let z = -span + 2; z <= span - 2; z += 2, k++) {
      const y = cableY(z);
      b.strut('rope', [x + s * 0.5 * (z / span) ** 2, y, z], [s * (W + 0.05), -0.4, z], 0.035, 4);
      if (k % 4 === 2) {
        const p = lantern(b, x, Math.max(y - 0.5, 1.7), z, 0.8);
        glow.add(p.x, p.y, p.z, '#ffc05e', { size: 2.3, strength: 0.7, light: 0.7 });
      }
    }
    for (const h of [0.5, 0.95, 1.35]) for (let z = z0; z < z1 - 1; z += 8) b.rope('rope', [s * (W + 0.05), h, z], [s * (W + 0.05), h, z + 8], 0.07, h > 1 ? 0.06 : 0.03, 5);
    b.solidBox(s * (W + 0.25), 0, 0.2, (z1 - z0) / 2);
  }
  return {
    group: b.build('landmark-bridge'),
    update(time, dt, level) { for (const f of fires) f.level = f.glow.level = level; },
  };
}

// ------------------------------------------------------------------ Hollowmere Standing Stones
export function buildStones(b, ctx) {
  const { glow } = ctx;
  const runes = new RuneSet('#b79bff');
  // carved floor with inlaid rings
  b.cyl('stone', 6.4, 6.8, 0.5, 0, -0.12, 0, 28);
  b.torus('granite', 5.2, 0.12, 0, 0.13, 0, Math.PI / 2, 0, 0, 40); b.torus('brass', 3.1, 0.06, 0, 0.14, 0, Math.PI / 2, 0, 0, 40);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; runes.add(Math.sin(a) * 4.15, 0.2, Math.cos(a) * 4.15, 1.5, a, 0, -Math.PI / 2); }
  // roads arrive from the south, north and north-east; leave those gaps open
  const count = 14, R = 10.6, gaps = new Set([0, 7, 5]);
  const tops = [];
  for (let i = 0; i < count; i++) {
    if (gaps.has(i)) { tops.push(null); continue; }
    const a = (i / count) * Math.PI * 2 + 0.1, h = 5.4 + b.rnd() * 1.6;
    const x = Math.sin(a) * R, z = Math.cos(a) * R;
    b.at(x, -0.6, z, a, () => {
      b.rock('stone', 2.6, h * 1.25, 1.5, 0, h / 2, 0, 0, (b.rnd() - 0.5) * 0.08, 0.45);
      b.rock('mossy', 3.2, 1.6, 2.5, 0, 0.6, 0, 1);
    });
    runes.add(Math.sin(a) * (R - 1.12), h * 0.5, Math.cos(a) * (R - 1.12), 1.8, a + Math.PI);
    b.solidCircle(x, z, 1.35);
    tops.push({ x, z, a, h });
  }
  for (const i of [2, 9, 12]) { // surviving lintels
    const p = tops[i], q = tops[(i + 1) % count];
    if (!p || !q) continue;
    const y = Math.min(p.h, q.h) + 0.55;
    b.rock('stone', 7.2, 1.3, 1.9, (p.x + q.x) / 2, y, (p.z + q.z) / 2, (p.a + q.a) / 2, 0, 0.45);
  }
  for (const [x, z, a] of [[-13.4, 5, 0.4], [9.5, 12.4, 1.2]]) b.rock('mossy', 5, 1.6, 2, x, 0.1, z, a);
  for (let i = 0; i < 4; i++) {
    const a = 0.75 + i * 1.57, x = Math.sin(a) * 6.1, z = Math.cos(a) * 6.1;
    b.cyl('granite', 0.32, 0.46, 1.1, x, 0.6, z, 6);
    const p = lantern(b, x, 1.4, z, 1.1);
    glow.add(p.x, p.y, p.z, '#ffb552', { size: 2.8, strength: 0.75, light: 0.9 });
    b.solidCircle(x, z, 0.45);
  }
  const group = b.build('landmark-stones');
  group.add(runes.group);
  // floating heart-crystal with orbiting shards
  const facet = new THREE.MeshStandardMaterial({ color: '#c9b2ff', emissive: '#8a5cff', emissiveIntensity: 1, roughness: 0.12, metalness: 0.1, flatShading: true });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.25, 0), facet);
  crystal.scale.set(0.8, 1.7, 0.8);
  crystal.castShadow = true;
  const shards = Array.from({ length: 7 }, (_, i) => { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.22 + (i % 3) * 0.09, 0), facet); m.scale.y = 1.8; group.add(m); return m; });
  group.add(crystal);
  const beam = beamMaterial('#b99cff', 0);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 1.0, 220, 20, 1, true).translate(0, 110, 0), beam);
  column.position.y = 6; column.renderOrder = 7;
  group.add(column);
  const veil = veilMaterial('#5a3fc0', '#d9c8ff');
  const pool = new THREE.Mesh(new THREE.CircleGeometry(5.1, 40), veil);
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.18; pool.renderOrder = 7;
  group.add(pool);
  const c = b.world(0, 6.4, 0);
  const halo = glow.add(c.x, c.y, c.z, '#a37dff', { size: 10, strength: 0.85, flicker: 0.04, light: 1.4 });
  return {
    group,
    update(time, dt, level) {
      crystal.position.y = 6.4 + Math.sin(time * 1.1) * 0.35;
      crystal.rotation.y = time * (0.4 + level * 0.8);
      facet.emissiveIntensity = 0.7 + level * 1.6;
      shards.forEach((m, i) => {
        const a = time * (0.5 + level * 0.7) + i * 0.9;
        m.position.set(Math.cos(a) * (2.1 + (i % 2) * 0.6), 6.2 + Math.sin(a * 1.7 + i) * 0.9, Math.sin(a) * (2.1 + (i % 2) * 0.6));
        m.rotation.set(a, a * 0.7, 0);
      });
      runes.setLevel(0.25 + level * 0.75, time);
      veil.uniforms.uTime.value = time; veil.uniforms.uLevel.value = 0.12 + level * 0.6;
      beam.uniforms.uTime.value = time; beam.uniforms.uStrength.value = level * 0.6;
      column.visible = level > 0.01;
      halo.y = b.origin.y + crystal.position.y;
      halo.level = 0.45 + level * 0.6;
    },
  };
}
