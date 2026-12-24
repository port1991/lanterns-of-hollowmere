// harbor.js — Harbor Outpost: a half-timbered fishing hamlet around a signal brazier, with a
// working pier, crane, net racks and boats riding at anchor in the cove.
import * as THREE from 'three';
import { barrel, cottage, crate, lantern } from '../kit.js';
import { heightAt, PIER, SEA_LEVEL } from '../terrain.js';
import { fireBowl, sailboat } from './shared.js';

export function buildHarbor(b, ctx) {
  const { glow, lib } = ctx;
  const homes = [
    { x: -17, z: -19, yaw: 0.75, w: 8.4, h: 3.8, d: 6.6, wall: 'cream', roof: 'clay', sign: 'brass' },
    { x: 11, z: -25, yaw: -0.25, w: 7.4, h: 3.4, d: 6, wall: 'sky', roof: 'slate' },
    { x: 26, z: -6, yaw: -1.35, w: 7, h: 3.2, d: 5.8, wall: 'rose', roof: 'clay' },
    { x: 25, z: 9, yaw: -1.75, w: 6.2, h: 3, d: 5.4, wall: 'ochre', roof: 'slate' },
    { x: -26, z: 3, yaw: 1.5, w: 7, h: 3.3, d: 5.8, wall: 'rose', roof: 'clay' },
    { x: -20, z: 19, yaw: 2.2, w: 10, h: 4.4, d: 7, wall: 'planks', roof: 'slate', sign: 'teal' },
  ];
  for (const home of homes) { const { smoke } = cottage(b, glow, home); if (smoke) ctx.smokes.push(smoke); }

  // cobbled square with the signal brazier on a stepped plinth
  for (let ring = 1; ring < 6; ring++) for (let i = 0; i < ring * 9; i++) {
    const a = (i / (ring * 9)) * Math.PI * 2 + ring, r = ring * 1.15 + b.rnd() * 0.3;
    b.cyl('stone', 0.42, 0.48, 0.16, Math.cos(a) * r, 0.02, 6 + Math.sin(a) * r, 6, 0, b.rnd() * 3, 0);
  }
  b.cyl('stone', 2.0, 2.2, 0.3, 0, 0.15, 6, 10);
  b.cyl('stone', 1.4, 1.6, 0.3, 0, 0.45, 6, 10);
  const signal = fireBowl(b, ctx, 0, 0.6, 6, 1.25);
  b.solidCircle(0, 6, 1.7);

  // pier
  const px = PIER.x - b.origin.x, z0 = PIER.z0 - b.origin.z, z1 = PIER.z1 - b.origin.z;
  const deck = PIER.y - b.origin.y, water = SEA_LEVEL - b.origin.y;
  // the landward end runs into the bank, where railings would poke out of the grass
  const buried = (x, z) => heightAt(b.origin.x + x, b.origin.z + z) - b.origin.y > deck + 0.15;
  for (let z = z0 + 0.4; z < z1; z += 0.62) b.box('planks', PIER.halfWidth * 2 + (b.rnd() - 0.5) * 0.3, 0.16, 0.54, px + (b.rnd() - 0.5) * 0.08, deck - 0.08, z, 0, (b.rnd() - 0.5) * 0.03);
  for (const s of [-1, 1]) {
    b.box('timber', 0.3, 0.34, z1 - z0, px + s * 2.1, deck - 0.34, (z0 + z1) / 2);
    let previous = null;
    for (let z = z0 + 3; z <= z1; z += 5.2) {
      const x = px + s * (PIER.halfWidth + 0.05);
      if (buried(x, z)) continue;
      b.cyl('timber', 0.2, 0.24, 7.4, x, deck - 2.5, z, 8);
      b.cyl('rope', 0.27, 0.27, 0.3, x, deck + 0.7, z, 8);
      if (previous) b.rope('rope', previous, [x, deck + 0.85, z], 0.35, 0.05);
      previous = [x, deck + 0.85, z];
    }
    b.solidBox(px + s * (PIER.halfWidth + 0.15), (z0 + z1) / 2 + 3, 0.12, (z1 - z0) / 2 - 3);
  }
  b.solidBox(px, z1 + 0.1, PIER.halfWidth, 0.12);
  for (const [s, z] of [[-1, z0 + 13.4], [1, z0 + 21], [-1, z0 + 29], [1, z1 - 1.4]]) {
    const x = px + s * (PIER.halfWidth - 0.1);
    b.cyl('timber', 0.08, 0.1, 3.1, x, deck + 1.5, z, 6);
    b.strut('iron', [x, deck + 2.9, z], [x - s * 0.7, deck + 2.95, z], 0.035);
    const p = lantern(b, x - s * 0.65, deck + 2.6, z, 0.95);
    glow.add(p.x, p.y, p.z, '#ffb552', { size: 3, strength: 0.75, light: 0.9 });
  }

  // treadwheel crane on the west quay, swinging a crate over the water
  b.at(-13.5, 0, 27.5, 0.4, () => {
    b.box('stone', 3.2, 0.7, 3.2, 0, 0.2, 0);
    b.cyl('timber', 0.3, 0.42, 9, 0, 4.8, 0, 8);
    b.strut('timber', [0, 8.2, -1.6], [0, 11.6, 7.6], 0.22, 6);
    b.strut('timber', [0, 4.2, 0], [0, 10, 3.2], 0.15, 6);
    b.strut('timber', [0, 9.2, 0], [0, 8.2, -1.6], 0.15, 6);
    for (const s of [-1, 1]) b.torus('planks', 1.7, 0.12, s * 0.5, 2.6, -1.4, 0, Math.PI / 2, 0, 22);
    for (let i = 0; i < 12; i++) b.box('planks', 1.05, 0.06, 0.3, 0, 2.6 + Math.sin(i * 0.5236) * 1.6, -1.4 + Math.cos(i * 0.5236) * 1.6, -i * 0.5236);
    b.cyl('rope', 0.04, 0.04, 5.4, 0, 8.7, 7.4, 5);
    b.cyl('iron', 0.2, 0.2, 0.2, 0, 11.5, 7.4, 10, 0, 0, Math.PI / 2);
    crate(b, 0, 7.4, 1.5, 0.4, 4.4);
    b.solidBox(0, -0.6, 1.7, 2.6);
  });

  // quay clutter
  for (const [x, z] of [[9.6, 24], [10.8, 24.9], [9.4, 25.5], [-8, 22.5], [-9.1, 23.2], [21, -13], [-11.5, -13]]) barrel(b, x, z);
  barrel(b, 10.1, 24.8, 1.2);
  crate(b, -7, 26, 1.3, 0.3); crate(b, -5.4, 26.6, 1.0, 0.8); crate(b, -6.8, 26, 0.9, 1.1, 1.3);
  crate(b, 19.6, 16, 1.2, 0.2); crate(b, 18.2, 17.1, 1.0, 0.7); crate(b, -13, 11, 1.2, 0.5);
  // net-drying rack with cork floats, east of the pier
  b.at(17.5, 0, 25, -0.35, () => {
    for (const s of [-1, 0, 1]) b.cyl('timber', 0.08, 0.1, 2.6, s * 3, 1.2, 0, 6);
    b.strut('timber', [-3.3, 2.3, 0], [3.3, 2.3, 0], 0.06);
    for (let i = 0; i <= 16; i++) b.rope('rope', [-3 + i * 0.375, 2.3, 0], [-2.6 + i * 0.34, 0.25, 0.9], -0.12, 0.018, 4);
    for (let i = 0; i < 6; i++) b.rope('rope', [-3, 2.1 - i * 0.33, i * 0.15], [3, 2.1 - i * 0.33, i * 0.15], 0.14, 0.018, 8);
    for (let i = 0; i < 7; i++) b.sphere('banner', 0.12, -2.6 + i * 0.85, 0.24, 0.92, 7);
    b.solidBox(0, 0.3, 3.2, 0.7);
  });
  // coiled ropes and an old anchor as the harbour's memorial
  for (const [x, z] of [[6.5, 27.5], [-3.2, 28.4]]) for (let i = 0; i < 4; i++) b.torus('rope', 0.42 - i * 0.03, 0.06, x, 0.08 + i * 0.11, z, Math.PI / 2, 0, 0, 14);
  b.at(-9, 0, 4, 0.6, () => {
    b.rock('granite', 2.4, 1.2, 1.8, 0, 0.3, 0);
    b.cyl('iron', 0.1, 0.12, 2.6, 0, 1.9, 0, 8, 0, 0, 0.25);
    b.add('iron', new THREE.TorusGeometry(0.95, 0.12, 8, 16, Math.PI), 0.28, 1.6, 0, 0, 0, Math.PI + 0.25);
    b.box('iron', 1.3, 0.14, 0.14, -0.24, 2.85, 0, 0, 0, 0.25);
    b.torus('iron', 0.22, 0.05, -0.36, 3.3, 0, 0, 0, 0, 12);
    b.solidCircle(0, 0, 1.1);
  });

  // strings of festival lanterns between the roofs and the square
  const posts = [[-7, 13], [7, 13], [8, -4], [-8, -4]];
  posts.forEach(([x, z], i) => {
    b.cyl('timber', 0.09, 0.12, 4.6, x, 2.2, z, 7);
    b.solidCircle(x, z, 0.2);
    const [nx, nz] = posts[(i + 1) % posts.length];
    b.rope('rope', [x, 4.4, z], [nx, 4.4, nz], 1.1, 0.025, 14);
    for (let k = 1; k < 7; k++) {
      const t = k / 7, lx = x + (nx - x) * t, lz = z + (nz - z) * t, ly = 4.4 - 1.1 * 4 * t * (1 - t) - 0.26;
      b.sphere(k % 2 ? 'window' : 'banner', 0.12, lx, ly, lz, 10);
      if (k % 2) { const p = b.world(lx, ly, lz); glow.add(p.x, p.y, p.z, '#ffc05e', { size: 1.7, strength: 0.6 }); }
    }
  });

  const group = b.build('landmark-harbor');
  const fleet = [
    { x: 14, z: 56, yaw: 0.5, length: 8.5, color: 'red' }, { x: -10, z: 62, yaw: -0.7, length: 7.2, color: 'teal' },
    { x: 24, z: 76, yaw: 2.4, length: 9.5, color: 'white', stripe: 'red' }, { x: -0.6, z: 50, yaw: 0.06, length: 4.4, color: 'ochre', sails: false },
    { x: -26, z: 82, yaw: 1.1, length: 7.6, color: 'ochre' },
  ].map((spec, i) => {
    const boat = sailboat(lib, { ...spec, seed: i + 3 });
    boat.position.set(spec.x, water, spec.z);
    boat.rotation.y = spec.yaw;
    group.add(boat);
    return boat;
  });
  return {
    group,
    update(time, dt, level) {
      signal.level = signal.glow.level = Math.max(0.32, level);
      fleet.forEach((boat, i) => {
        boat.position.y = water + Math.sin(time * 1.1 + i * 1.7) * 0.12;
        boat.rotation.x = Math.sin(time * 0.9 + i) * 0.035;
        boat.rotation.z = Math.sin(time * 0.7 + i * 2.1) * 0.06;
      });
    },
  };
}
