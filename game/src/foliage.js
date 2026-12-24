// foliage.js — instanced trees, pines, rocks, grass tufts and bushes scattered
// by biome, keeping clear of roads, landmark pads, water and steep slopes.
import * as THREE from 'three';
import { mergeGeometries } from './geo.js';
import { mulberry32 } from './noise.js';
import {
  heightAt, slopeAt, roadDistance, moistureAt, LANDMARKS, MERE, CANYON, WORLD_HALF,
} from './terrain.js';

function clearOfFeatures(x, z, padExtra = 4) {
  if (roadDistance(x, z) < 7.5) return false;
  for (const l of LANDMARKS) if (Math.hypot(x - l.x, z - l.z) < l.r + padExtra) return false;
  if (x > CANYON.x0 - 10 && x < CANYON.x1 + 10 && Math.abs(z - CANYON.z) < CANYON.halfWidth + 8) return false;
  return true;
}

const ni = (g) => (g.index ? g.toNonIndexed() : g);

function pineGeometry() {
  const trunk = ni(new THREE.CylinderGeometry(0.22, 0.38, 2.4, 6));
  trunk.translate(0, 1.2, 0);
  const parts = [trunk];
  const colors = [];
  const trunkCol = new THREE.Color('#5a3d26');
  const leafA = new THREE.Color('#2f5d34'), leafB = new THREE.Color('#3d7040');
  const paint = (g, c) => {
    const n = g.attributes.position.count;
    for (let i = 0; i < n; i++) colors.push(c.r, c.g, c.b);
  };
  paint(trunk, trunkCol);
  const tiers = [[3.2, 3.6, 3.2], [2.5, 3.2, 5.2], [1.7, 2.8, 7.0]];
  tiers.forEach(([r, h, y], i) => {
    const c = ni(new THREE.ConeGeometry(r, h, 8));
    c.translate(0, y, 0);
    parts.push(c);
    paint(c, i % 2 ? leafB : leafA);
  });
  const geo = mergeGeometries(parts);
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

function broadleafGeometry() {
  const trunk = ni(new THREE.CylinderGeometry(0.28, 0.45, 3.4, 6));
  trunk.translate(0, 1.7, 0);
  const parts = [trunk];
  const colors = [];
  const paint = (g, c) => { for (let i = 0; i < g.attributes.position.count; i++) colors.push(c.r, c.g, c.b); };
  paint(trunk, new THREE.Color('#6b4a2c'));
  const blobs = [[0, 4.6, 0, 2.6], [1.5, 4.0, 0.6, 1.8], [-1.4, 4.2, -0.5, 1.9], [0.3, 5.8, -0.4, 1.7]];
  const greens = ['#4f8a3a', '#5d9a42', '#447c34', '#6aa64a'];
  blobs.forEach(([x, y, z, r], i) => {
    const s = ni(new THREE.IcosahedronGeometry(r, 1));
    s.scale(1, 0.85, 1);
    s.translate(x, y, z);
    parts.push(s);
    paint(s, new THREE.Color(greens[i]));
  });
  const geo = mergeGeometries(parts);
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

function rockGeometry() {
  const g = new THREE.DodecahedronGeometry(1, 0);
  g.scale(1.2, 0.8, 1);
  const colors = [];
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = 0.45 + 0.12 * Math.sin(p.getY(i) * 3 + p.getX(i));
    colors.push(t, t * 0.97, t * 0.92);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return g;
}

function grassGeometry() {
  const parts = [];
  for (let k = 0; k < 3; k++) {
    const blade = new THREE.PlaneGeometry(0.18, 0.9, 1, 2);
    blade.translate(0, 0.45, 0);
    blade.rotateY((k / 3) * Math.PI);
    blade.translate((k - 1) * 0.12, 0, 0);
    parts.push(blade);
  }
  const geo = mergeGeometries(parts);
  const colors = [];
  const p = geo.attributes.position;
  const base = new THREE.Color('#4e7a32'), tip = new THREE.Color('#a8c25a');
  for (let i = 0; i < p.count; i++) {
    const c = base.clone().lerp(tip, Math.min(1, p.getY(i) / 0.9));
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

function bushGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  g.scale(1.2, 0.8, 1.1);
  g.translate(0, 0.6, 0);
  return g;
}

function scatter(count, seed, accept) {
  const rnd = mulberry32(seed);
  const out = [];
  let tries = 0;
  while (out.length < count && tries < count * 30) {
    tries++;
    const x = (rnd() * 2 - 1) * (WORLD_HALF - 40);
    const z = (rnd() * 2 - 1) * (WORLD_HALF - 40);
    const h = heightAt(x, z);
    if (!accept(x, z, h, rnd)) continue;
    out.push({ x, z, h, r: rnd(), s: rnd(), a: rnd() * Math.PI * 2 });
  }
  return out;
}

function instance(geo, mat, items, scaleFn) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const p = new THREE.Vector3(), s = new THREE.Vector3();
  items.forEach((it, i) => {
    const sc = scaleFn(it);
    p.set(it.x, it.h - 0.15, it.z);
    e.set(0, it.a, 0);
    q.setFromEuler(e);
    s.set(sc, sc * (0.9 + it.s * 0.25), sc);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  });
  mesh.count = items.length;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

export function buildFoliage(scene) {
  const vcol = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
  const group = new THREE.Group();
  group.name = 'foliage';

  const pines = scatter(2600, 11, (x, z, h) =>
    h > 6 && h < 62 && slopeAt(x, z) < 0.35 && clearOfFeatures(x, z) &&
    (z < -120 || moistureAt(x, z) > 0.5 || h > 30));
  group.add(instance(pineGeometry(), vcol, pines, (it) => 0.8 + it.r * 0.8));

  const broad = scatter(2200, 23, (x, z, h) =>
    h > 3.2 && h < 34 && slopeAt(x, z) < 0.3 && clearOfFeatures(x, z) &&
    z > -200 && moistureAt(x, z) > 0.38 && Math.hypot(x - MERE.x, z - MERE.z) > MERE.r * 0.95);
  group.add(instance(broadleafGeometry(), vcol, broad, (it) => 0.75 + it.r * 0.7));

  const rocks = scatter(900, 37, (x, z, h) =>
    h > 1.0 && clearOfFeatures(x, z, 0) && (slopeAt(x, z) > 0.18 || h < 3 || h > 40));
  group.add(instance(rockGeometry(), vcol, rocks, (it) => 0.6 + it.r * 2.2));

  const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  const grass = scatter(9000, 51, (x, z, h) =>
    h > 2.8 && h < 40 && slopeAt(x, z) < 0.32 && roadDistance(x, z) > 4.2 &&
    !LANDMARKS.some((l) => Math.hypot(x - l.x, z - l.z) < l.r * 0.7));
  const gm = instance(grassGeometry(), grassMat, grass, (it) => 0.7 + it.r * 0.8);
  gm.castShadow = false;
  group.add(gm);

  const bushMat = new THREE.MeshStandardMaterial({ color: '#557f36', roughness: 0.95, flatShading: true });
  const bushes = scatter(1200, 67, (x, z, h) =>
    h > 3 && h < 36 && slopeAt(x, z) < 0.3 && clearOfFeatures(x, z));
  group.add(instance(bushGeometry(), bushMat, bushes, (it) => 0.6 + it.r * 0.9));

  scene.add(group);
  return { group, counts: { pines: pines.length, broad: broad.length, rocks: rocks.length, grass: grass.length, bushes: bushes.length } };
}

// Hide trees and bushes that would swallow the third-person / vista camera.
export function createCameraClearance(group, radius = 7) {
  const layers = [];
  group.children.forEach((mesh, idx) => {
    if (!mesh.isInstancedMesh || idx === 3) return; // skip grass
    const base = [];
    const m = new THREE.Matrix4();
    for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, m); base.push(m.clone()); }
    layers.push({ mesh, base, hidden: new Set() });
  });
  const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  const api = function update(camPos, radiusOverride) {
    const R = radiusOverride || radius;
    for (const L of layers) {
      let dirty = false;
      for (let i = 0; i < L.base.length; i++) {
        L.base[i].decompose(pos, q, sc);
        const d = Math.hypot(pos.x - camPos.x, pos.z - camPos.z);
        const tall = idxTall(L);
        const near = d < R + (tall ? 2 : 0) && pos.y + 9 > camPos.y - 2;
        const isHidden = L.hidden.has(i);
        if (near && !isHidden) {
          const m = L.base[i].clone();
          m.scale(new THREE.Vector3(0.0001, 0.0001, 0.0001));
          L.mesh.setMatrixAt(i, m);
          L.hidden.add(i); dirty = true;
        } else if (!near && isHidden) {
          L.mesh.setMatrixAt(i, L.base[i]);
          L.hidden.delete(i); dirty = true;
        }
      }
      if (dirty) L.mesh.instanceMatrix.needsUpdate = true;
    }
  };
  return api;
}
function idxTall() { return true; }
