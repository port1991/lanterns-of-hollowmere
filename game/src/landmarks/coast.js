// coast.js — the two western landmarks: Tidewatch Lighthouse on its headland, and the Sunken
// Stone Arch standing in a lagoon with the evening sea behind it.
import * as THREE from 'three';
import { barrel, cottage, crate, fence, lantern } from '../kit.js';
import { beamMaterial } from '../fx.js';
import { heightAt, SEA_LEVEL } from '../terrain.js';
import { RuneSet, sailboat, veilMaterial } from './shared.js';

export function buildLighthouse(b, ctx) {
  const { glow } = ctx;
  const X = -8, Z = 8, bands = 7, bandH = 3.7, baseY = 1.4;
  const radius = (y) => 4.5 - (y / (bands * bandH)) * 1.75;
  // rocky footing
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + b.rnd() * 0.3;
    b.rock('granite', 2 + b.rnd() * 1.8, 1.2 + b.rnd() * 1.2, 2 + b.rnd(), X + Math.cos(a) * 6, 0.1, Z + Math.sin(a) * 6, a);
  }
  b.cyl('stone', 5.4, 6.0, 1.7, X, 0.6, Z, 28);
  for (let i = 0; i < bands; i++) {
    const y = i * bandH;
    b.cyl(i % 2 ? 'red' : 'white', radius(y + bandH), radius(y), bandH, X, baseY + y + bandH / 2, Z, 32);
    b.torus('stone', radius(y) + 0.02, 0.09, X, baseY + y, Z, Math.PI / 2, 0, 0, 32);
  }
  // spiral of deep-set windows
  for (let i = 0; i < 6; i++) {
    const y = 4 + i * 3.4, a = 0.4 + i * 1.05, r = radius(y);
    b.at(X, baseY + y, Z, a, () => {
      b.box('window', 0.6, 1.1, 0.3, 0, 0, r);
      b.box('stone', 0.95, 0.18, 0.5, 0, 0.66, r); b.box('stone', 0.95, 0.18, 0.55, 0, -0.66, r);
      for (const s of [-1, 1]) b.box('stone', 0.16, 1.2, 0.45, s * 0.4, 0, r);
    });
  }
  // door and steps, facing the road
  b.at(X, 0, Z, 2.2, () => {
    b.box('stone', 2.4, 3.2, 1.4, 0, 2.6, 4.3);
    b.box('teal', 1.3, 2.4, 0.2, 0, 2.5, 5.05);
    b.cyl('stone', 0.75, 0.75, 1.42, 0, 4.1, 4.32, 14, Math.PI / 2);
    for (let i = 0; i < 5; i++) b.box('stone', 2.6, 0.28, 0.6, 0, 1.2 - i * 0.28, 5.4 + i * 0.5);
    const p = lantern(b, 1.0, 3.4, 5.3);
    glow.add(p.x, p.y, p.z, '#ffb552', { size: 2.8, strength: 0.7, light: 0.8 });
  });
  // gallery on corbels
  const top = baseY + bands * bandH;
  b.cyl('iron', 4.3, 3.0, 0.9, X, top + 0.1, Z, 32);
  b.cyl('stone', 4.4, 4.4, 0.18, X, top + 0.62, Z, 32);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    b.cyl('iron', 0.045, 0.045, 1.2, X + c * 4.2, top + 1.3, Z + s * 4.2, 5);
    b.strut('iron', [X + c * 2.9, top - 1.0, Z + s * 2.9], [X + c * 4.1, top + 0.4, Z + s * 4.1], 0.07);
  }
  for (const h of [1.05, 1.5, 1.9]) b.torus('iron', 4.2, h > 1.8 ? 0.07 : 0.035, X, top + h, Z, Math.PI / 2, 0, 0, 40);
  // lamp room
  b.cyl('white', 2.35, 2.35, 0.9, X, top + 1.1, Z, 20);
  b.cyl('glass', 2.2, 2.2, 2.8, X, top + 2.9, Z, 12);
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * Math.PI * 2;
    b.cyl('iron', 0.05, 0.05, 2.8, X + Math.cos(a) * 2.2, top + 2.9, Z + Math.sin(a) * 2.2, 5);
  }
  b.torus('iron', 2.2, 0.06, X, top + 2.9, Z, Math.PI / 2, 0, 0, 24);
  b.add('red', new THREE.SphereGeometry(2.65, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), X, top + 4.3, Z);
  b.cyl('iron', 2.75, 2.75, 0.16, X, top + 4.3, Z, 24);
  b.sphere('brass', 0.38, X, top + 7.1, Z); b.cyl('iron', 0.04, 0.05, 2.2, X, top + 8.0, Z, 5);
  b.box('brass', 0.06, 0.4, 1.3, X, top + 8.6, Z);
  b.solidCircle(X, Z, 6.0);

  // keeper's garden
  const home = cottage(b, glow, { x: 13, z: -9, yaw: -0.7, w: 7, h: 3.2, d: 5.6, wall: 'white', roof: 'slate' });
  ctx.smokes.push(home.smoke);
  const local = (x, z) => [x, heightAt(b.origin.x + x, b.origin.z + z) - b.origin.y, z];
  const rail = [];
  for (let i = 0; i <= 16; i++) { const a = 1.45 + (i / 16) * 2.7; rail.push(local(Math.cos(a) * 21, Math.sin(a) * 21)); }
  fence(b, rail);
  barrel(b, 8.4, -14); crate(b, 9.2, -5.2, 1.1, 0.4);
  b.at(11, 0, 11, 0, () => { // stacked spare buoys
    for (const [x, y] of [[-0.7, 0.6], [0.7, 0.6], [0, 1.6]]) { b.sphere('red', 0.62, x, y, 0, 12); b.torus('white', 0.62, 0.07, x, y, 0, Math.PI / 2, 0, 0, 16); }
    b.solidCircle(0, 0, 1.3);
  });

  const group = b.build('landmark-lighthouse');
  const beam = beamMaterial('#ffedb8', 0.4, { reverse: true });
  const cone = new THREE.ConeGeometry(9, 120, 28, 1, true);
  cone.translate(0, -60, 0);
  cone.rotateX(-Math.PI / 2);
  const pivot = new THREE.Group();
  pivot.position.set(X, top + 2.9, Z);
  for (const turn of [0, Math.PI]) {
    const m = new THREE.Mesh(cone, beam);
    m.rotation.y = turn;
    m.renderOrder = 7;
    pivot.add(m);
  }
  const lens = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 1), new THREE.MeshBasicMaterial({ color: '#fff3cf', toneMapped: false }));
  lens.scale.y = 1.3;
  pivot.add(lens);
  group.add(pivot);
  const world = new THREE.Vector3(X, top + 2.9, Z).add(b.origin);
  const halo = glow.add(world.x, world.y, world.z, '#ffdf94', { size: 17, strength: 1, flicker: 0.02 });
  return {
    group,
    update(time, dt, level, dusk) {
      pivot.rotation.y += dt * (0.12 + level * 0.42);
      beam.uniforms.uTime.value = time;
      beam.uniforms.uStrength.value = level * (0.26 + dusk * 0.4);
      pivot.children[0].visible = pivot.children[1].visible = level > 0.01;
      halo.level = 0.12 + level * 0.9;
    },
  };
}

export function buildArch(b, ctx) {
  const { glow, lib } = ctx;
  const X = -31, water = SEA_LEVEL - b.origin.y, R = 14.5;
  const runes = new RuneSet('#5dffd0');
  // two battered piers rising out of the lagoon
  for (const s of [-1, 1]) {
    let y = water - 6;
    for (let i = 0; i < 7; i++) {
      const w = 7.4 - i * 0.28, h = 1.9;
      b.box(i % 3 === 1 ? 'mossy' : 'granite', w + (b.rnd() - 0.5) * 0.5, h, w + (b.rnd() - 0.5) * 0.5, X + (b.rnd() - 0.5) * 0.3, y + h / 2, s * R, 0, (b.rnd() - 0.5) * 0.1);
      y += h * 0.98;
    }
    for (let i = 0; i < 7; i++) {
      const a = b.rnd() * Math.PI * 2;
      b.rock('mossy', 2.4 + b.rnd() * 2, 1.6 + b.rnd(), 2.4 + b.rnd(), X + Math.cos(a) * 5, water - 0.4, s * R + Math.sin(a) * 5, a);
    }
  }
  // voussoirs: wedge blocks following the curve, a few of them slipped with age
  const springY = water + 6.8, n = 17;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI;
    const slip = [3, 11].includes(i) ? 0.45 : 0;
    const key = i === (n - 1) / 2;
    const r = R + slip + (key ? 0.5 : 0);
    b.box(i % 4 === 2 ? 'mossy' : 'granite', 5.4 + (key ? 1 : b.rnd() * 0.5), key ? 5 : 4.2, (Math.PI * R / n) * 1.13, X, springY + Math.sin(a) * r, Math.cos(a) * r, Math.PI / 2 - a);
    if (i % 2 === 0) runes.add(X + (key ? 3.24 : 3.02), springY + Math.sin(a) * r, Math.cos(a) * r, key ? 3.1 : 2.3, Math.PI / 2, a - Math.PI / 2);
  }
  // grass and ivy crowning the arch
  for (let i = 0; i < 26; i++) {
    const a = 0.7 + b.rnd() * 1.75;
    b.rock('leaf', 1.5, 0.7, 1.5, X + (b.rnd() - 0.5) * 4, springY + Math.sin(a) * (R + 2.2), Math.cos(a) * (R + 2.2), b.rnd() * 6);
  }
  for (let i = 0; i < 9; i++) {
    const a = 0.9 + b.rnd() * 1.3, len = 1.5 + b.rnd() * 3;
    b.cyl('leaf', 0.1, 0.03, len, X + 2.6 + b.rnd() * 0.3, springY + Math.sin(a) * (R - 1.6) - len / 2, Math.cos(a) * (R - 1.6), 4);
  }
  // drowned colonnade leading to the shore
  for (const [x, z, h] of [[-16, 9, 5.2], [-16, -9, 3.1], [-22, 11, 2.2], [-21, -10.5, 6.3], [-10.5, 8.5, 6.8], [-10.5, -8.5, 6.1]]) {
    const base = Math.min(heightAt(b.origin.x + x, b.origin.z + z) - b.origin.y, 0) - 0.4;
    b.cyl('stone', 0.75, 0.9, h + 0.6, x, base + h / 2, z, 12);
    b.cyl('granite', 1.15, 1.25, 0.5, x, base + 0.4, z, 12);
    if (h > 5) b.box('stone', 2.0, 0.5, 2.0, x, base + h + 0.4, z);
    b.solidCircle(x, z, 1.1);
  }
  // offering table on the beach
  b.cyl('stone', 1.6, 1.9, 0.5, -4, 0.2, 0, 8); b.cyl('mossy', 0.7, 0.9, 1.0, -4, 0.9, 0, 8); b.cyl('granite', 1.5, 1.2, 0.35, -4, 1.55, 0, 8);
  runes.add(-4, 1.75, 0, 1.7, 0, 0, -Math.PI / 2);
  b.solidCircle(-4, 0, 1.7);
  for (const s of [-1, 1]) {
    b.cyl('stone', 0.4, 0.55, 1.8, -5.5, 0.8, s * 4.2, 6);
    const p = lantern(b, -5.5, 1.95, s * 4.2, 1.2);
    glow.add(p.x, p.y, p.z, '#ffb552', { size: 3, strength: 0.8, light: 0.9 });
    b.solidCircle(-5.5, s * 4.2, 0.55);
  }
  const group = b.build('landmark-arch');
  group.add(runes.group);
  const veil = veilMaterial('#1f8f9c', '#8dffe0');
  const curtain = new THREE.Mesh(new THREE.CircleGeometry(R - 1.9, 40), veil);
  curtain.position.set(X, springY, 0);
  curtain.rotation.y = Math.PI / 2;
  curtain.renderOrder = 7;
  group.add(curtain);
  const heart = b.origin.clone().add(new THREE.Vector3(X + 3.4, springY + R + 0.5, 0));
  const halo = glow.add(heart.x, heart.y, heart.z, '#63ffd6', { size: 13, strength: 0.8, flicker: 0.05 });
  const table = b.world(-4, 2.4, 0);
  const tableGlow = glow.add(table.x, table.y, table.z, '#63ffd6', { size: 4, strength: 0.7, light: 1 });
  const skiff = sailboat(lib, { length: 4.6, color: 'teal', sails: false, seed: 8 });
  skiff.position.set(-17, water, -1);
  skiff.rotation.y = 1.9;
  group.add(skiff);
  return {
    group,
    update(time, dt, level) {
      runes.setLevel(level, time);
      veil.uniforms.uTime.value = time;
      veil.uniforms.uLevel.value = level * 0.55;
      curtain.visible = level > 0.01;
      halo.level = level; tableGlow.level = 0.2 + level * 0.8;
      skiff.position.y = water + Math.sin(time * 1.2) * 0.07;
      skiff.rotation.z = Math.sin(time * 0.8) * 0.04;
    },
  };
}
