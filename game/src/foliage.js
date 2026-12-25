// foliage.js — woods, boulders, reeds, and a carpet of grass and wildflowers that follows the
// player. Everything is instanced, split into culled regions, and bends in one shared wind.
import * as THREE from 'three';
import { flat, mergeGeometries, paint, paintRamp, worldUVs } from './geo.js';
import { mulberry32, Noise2D, smoothstep } from './noise.js';
import { addCircle } from './colliders.js';
import { neutralised } from './materials.js';
import {
  CANYON, heightAt, inCanyonGap, inMere, LANDMARKS, MERE, moistureAt, onBridge, onPier, roadDistance, slopeAt, terrainColor, WORLD_HALF,
} from './terrain.js';

export const wind = { uTime: { value: 0 }, uFocus: { value: new THREE.Vector3() }, uReach: { value: 56 } };
const clump = new Noise2D(5150);

// ------------------------------------------------------------------ shaders
function windy(material, strength, { carpet = false } = {}) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, wind);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform vec3 uFocus;\nuniform float uReach;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec3 root = instanceMatrix[3].xyz;
  ${carpet ? `float edge = distance(root.xz, uFocus.xz);
  transformed *= 1.0 - smoothstep(uReach * 0.62, uReach, edge + fract(root.x * 7.3) * 8.0);` : ''}
  float gust = sin(uTime * 0.7 + root.x * 0.031 + root.z * 0.022) * 0.5 + 0.5;
  float sway = sin(uTime * ${carpet ? '2.6' : '1.3'} + root.x * 0.35 + root.z * 0.27) * (0.35 + gust);
  float lean = transformed.y * transformed.y * ${strength.toFixed(5)};
  // bend in world space, whatever way the instance is turned
  vec3 push = vec3(0.8, 0.0, 0.45) * (sway + gust * 0.9) * lean;
  ${carpet ? `vec2 away = root.xz - uFocus.xz;
  float near = length(away);
  push.xz += away / max(near, 0.1) * smoothstep(1.3, 0.2, near) * transformed.y * 0.9;` : ''}
  transformed += transpose(mat3(instanceMatrix)) * push / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
}`);
    // blades are lit like the ground they grow from, whichever side faces the viewer
    if (material.side === THREE.DoubleSide) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    }
  };
  material.customProgramCacheKey = () => `windy-${strength}-${carpet}`;
  return material;
}

// ------------------------------------------------------------------ plant models
// Rounded leaf mass: a lumpy sphere whose normals point outwards, so light wraps softly round it.
function leafMass(r, x, y, z, low, high, seed, detail = r > 1.4 ? 2 : 1) {
  const g = flat(new THREE.IcosahedronGeometry(1, detail));
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
    // Layered stylized bough lobes — flatter wide painterly plates instead of round blobs
    const tiers = 0.16 * Math.sin(py * 9.5 + seed) + 0.24 * Math.sin(px * 5.2 + seed) * Math.cos(pz * 4.8 + seed * 1.7);
    const edge = 0.15 * Math.cos(Math.atan2(pz, px) * 5.0 + seed * 2.1);
    const k = 1 + tiers + edge * (1 - Math.abs(py) * 0.6);
    const ySquash = py < 0 ? 0.46 : 0.62;
    const nx = px * 0.65, ny = py * 0.55 + 0.68, nz = pz * 0.65;
    const nl = Math.hypot(nx, ny, nz) || 1;
    n.setXYZ(i, nx / nl, ny / nl, nz / nl);
    p.setXYZ(i, px * k * r * 1.12, py * k * r * ySquash, pz * k * r * 1.12);
  }
  worldUVs(g, 1.9);
  paintRamp(g, low, high, -r * 0.45, r * 0.55);
  return g.translate(x, y, z);
}

function trunk(points, colour) {
  const parts = [];
  for (const [a, b, r0, r1] of points) {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
    const g = flat(new THREE.CylinderGeometry(r1, r0, from.distanceTo(to), 7, 1, true));
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()));
    const mid = from.lerp(to, 0.5);
    parts.push(paint(g.translate(mid.x, mid.y, mid.z), colour));
  }
  return parts;
}

function oak(low, high, bark, seed) {
  const parts = trunk([
    [[0, -0.6, 0], [0.12, 2.3, 0], 0.5, 0.3], [[0.1, 2.0, 0], [1.3, 4.0, 0.5], 0.22, 0.1],
    [[0.1, 2.1, 0], [-1.2, 4.1, -0.5], 0.2, 0.1], [[0.12, 2.3, 0], [0.2, 5.0, -0.2], 0.24, 0.1],
  ], bark);
  const masses = [
    [0, 5.1, 0, 2.15], [1.85, 4.15, 0.75, 1.45], [-1.75, 4.35, -0.75, 1.55],
    [0.35, 6.55, -0.35, 1.55], [-0.65, 4.05, 1.65, 1.35], [0.8, 4.15, -1.75, 1.35],
    [1.35, 5.55, -0.95, 1.2], [-1.25, 5.65, 0.95, 1.25], [0.1, 7.3, 0.25, 1.05],
    [-1.85, 3.65, 0.65, 1.05], [1.55, 3.65, -0.85, 1.0],
  ];
  masses.forEach(([x, y, z, r], i) => parts.push(leafMass(r, x, y, z, low, high, seed + i * 2.3)));
  return mergeGeometries(parts);
}

function birch(low, high) {
  const parts = trunk([[[0, -0.6, 0], [0.2, 5.8, 0.1], 0.2, 0.09], [[0.1, 3.0, 0], [0.9, 4.6, 0.3], 0.08, 0.04]], '#c9c3b4');
  for (let i = 0; i < 6; i++) { // dark bark marks
    const g = flat(new THREE.CylinderGeometry(0.165, 0.175, 0.07, 7, 1, true));
    parts.push(paint(g.translate(0.03 * i, 0.7 + i * 0.55, 0.02 * i), '#3a342e'));
  }
  [[0.2, 5.6, 0, 1.25], [0.75, 4.7, 0.35, 0.95], [-0.5, 4.8, -0.3, 1.0], [0.25, 6.8, 0.1, 0.9]].forEach(([x, y, z, r], i) => parts.push(leafMass(r, x, y, z, low, high, 40 + i, 2)));
  return mergeGeometries(parts);
}

function pine(low, high) {
  const parts = trunk([[[0, -0.6, 0], [0, 8.8, 0], 0.36, 0.08]], '#5b4130');
  const tiers = 7;
  for (let t = 0; t < tiers; t++) {
    const k = t / (tiers - 1), r = 2.75 * (1 - k * 0.78), h = 2.3 - k * 0.5, y = 1.6 + t * 1.15, sides = 14;
    const pos = [], nrm = [], uv = [];
    for (let i = 0; i < sides; i++) {
      // every other rim point droops outwards, giving ragged bough tips
      const rim = (j) => {
        const a = (j / sides) * Math.PI * 2 + t * 0.7, out = j % 2 ? 1 : 0.7;
        return [Math.cos(a) * r * out, y - (j % 2 ? 0.45 : 0), Math.sin(a) * r * out];
      };
      const a = rim(i), b = rim((i + 1) % sides), top = [0, y + h, 0];
      for (const v of [top, b, a, a, b, [0, y + 0.35, 0]]) {
        pos.push(...v);
        const len = Math.hypot(v[0], v[2]) || 1;
        nrm.push((v[0] / len) * 0.75, 0.66, (v[2] / len) * 0.75);
        uv.push(v[0] / 1.8, (v[1] + v[2]) / 1.8);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    parts.push(paintRamp(g, low, high, y - 0.45, y + h));
  }
  return mergeGeometries(parts);
}

function boulder(seed) {
  const g = flat(new THREE.IcosahedronGeometry(1, 2));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // clipping against a few random planes gives broken, faceted faces
    let k = 1 + 0.08 * Math.sin(x * 7 + seed) * Math.sin(z * 6 + seed);
    for (let c = 0; c < 7; c++) {
      const a = seed * 3 + c * 2.4, e = Math.sin(seed + c * 1.7) * 0.8;
      const d = x * Math.cos(a) * Math.cos(e) + y * Math.sin(e) + z * Math.sin(a) * Math.cos(e);
      if (d > 0.62) k = Math.min(k, 0.66 / d);
    }
    p.setXYZ(i, x * k * 1.25, y * k * 0.85, z * k);
  }
  g.computeVertexNormals();
  worldUVs(g, 2);
  return paintRamp(g, '#8d877c', '#e8e0d2', -0.4, 0.8);
}

function bush(low, high) {
  return mergeGeometries([leafMass(0.95, 0, 0.5, 0, low, high, 3), leafMass(0.7, 0.8, 0.4, 0.3, low, high, 5), leafMass(0.65, -0.6, 0.35, 0.5, low, high, 7)]);
}

function blades(count, height, width, spread, low, high, seed) {
  const rnd = mulberry32(seed), pos = [], col = [];
  const a = new THREE.Color(low), b = new THREE.Color(high), c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const yaw = rnd() * Math.PI * 2, x = (rnd() - 0.5) * spread, z = (rnd() - 0.5) * spread;
    const h = height * (0.6 + rnd() * 0.5), lean = 0.15 + rnd() * 0.35;
    const wx = Math.cos(yaw) * width, wz = Math.sin(yaw) * width, lx = -Math.sin(yaw) * lean * h, lz = Math.cos(yaw) * lean * h;
    const base0 = [x - wx, -0.08, z - wz], base1 = [x + wx, -0.08, z + wz];
    const mid0 = [x - wx * 0.7 + lx * 0.35, h * 0.55, z - wz * 0.7 + lz * 0.35], mid1 = [x + wx * 0.7 + lx * 0.35, h * 0.55, z + wz * 0.7 + lz * 0.35];
    const tip = [x + lx, h, z + lz];
    for (const v of [base0, base1, mid1, base0, mid1, mid0, mid0, mid1, tip]) {
      pos.push(...v);
      c.copy(a).lerp(b, Math.max(0, v[1] / height)).toArray(col, col.length);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

function flower() {
  // the stem stays green through a darker vertex colour; petals take the instance tint
  const parts = [paint(blades(2, 0.5, 0.02, 0.06, '#ffffff', '#ffffff', 9), '#3e5a24')];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const petal = flat(new THREE.CircleGeometry(0.075, 5));
    petal.rotateX(-Math.PI / 2 + 0.35);
    petal.translate(0, 0.5, 0.075);
    petal.rotateY(a);
    petal.attributes.normal.array.forEach((_, k, arr) => { arr[k] = k % 3 === 1 ? 1 : 0; });
    parts.push(paint(petal, '#ffffff'));
  }
  const eye = flat(new THREE.SphereGeometry(0.045, 6, 4));
  parts.push(paint(eye.translate(0, 0.52, 0), '#c98a1c'));
  return mergeGeometries(parts);
}

// ------------------------------------------------------------------ scattering
function clearOfFeatures(x, z, extra) {
  if (roadDistance(x, z) < 6.4 + extra * 0.4) return false;
  for (const l of LANDMARKS) if (Math.hypot(x - l.x, z - l.z) < l.r + extra) return false;
  if (inMere(x, z, 1.12)) return false;
  // keep the lagoon and harbour cove views open
  if (Math.hypot(x + 400, z + 170) < 34 || Math.hypot(x - 34, z - 385) < 34) return false;
  return !(x > CANYON.x0 - 20 && Math.abs(z - CANYON.z) < CANYON.halfWidth + 9);
}

function scatter(count, seed, accept) {
  const rnd = mulberry32(seed), out = [];
  for (let tries = 0; out.length < count && tries < count * 25; tries++) {
    const x = (rnd() * 2 - 1) * (WORLD_HALF - 130), z = (rnd() * 2 - 1) * (WORLD_HALF - 130);
    const h = heightAt(x, z);
    if (h > 0.8 && accept(x, z, h, rnd)) out.push({ x, z, h, r: rnd(), s: rnd(), a: rnd() * Math.PI * 2 });
  }
  return out;
}

export class Foliage {
  constructor(scene, tex) {
    this.group = new THREE.Group();
    this.group.name = 'foliage';
    this.hash = new Map(); // coarse lookup used to clear plants away from the camera
    this.hidden = new Set();
    scene.add(this.group);

    // photos add leafy and stony grain; the vertex colours decide the hue
    const leaves = windy(new THREE.MeshStandardMaterial({ vertexColors: true, map: tex.grass, color: neutralised('grass', '#ffffff'), roughness: 0.95 }), 0.0022);
    const stone = new THREE.MeshStandardMaterial({ vertexColors: true, map: tex.rock, normalMap: tex.rockN, color: neutralised('rock', '#d6d2cc'), roughness: 0.95 });

    const wood = (x, z) => clump.fbm(x * 0.012, z * 0.012, 3); // groves and glades
    const pines = scatter(2300, 11, (x, z, h) => h > 7 && h < 72 && slopeAt(x, z) < 0.36 && clearOfFeatures(x, z, 5)
      && wood(x, z) > -0.08 && (z < -130 || h > 32 || (moistureAt(x, z) > 0.6 && wood(x, z) > 0.1)));
    const broad = scatter(2100, 23, (x, z, h) => h > 3.4 && h < 36 && slopeAt(x, z) < 0.28 && clearOfFeatures(x, z, 5)
      && z > -190 && (wood(x, z) > 0.03 || clump.noise(x * 0.5, z * 0.5) > 0.42));
    const birches = scatter(420, 31, (x, z, h) => h > 3.4 && h < 48 && slopeAt(x, z) < 0.25 && clearOfFeatures(x, z, 5)
      && Math.abs(wood(x, z)) < 0.08);
    const autumn = (it) => clump.noise(it.x * 0.02 + 40, it.z * 0.02) > 0.22 && it.s > 0.35;

    const size = { pine: (it) => 0.85 + it.r * 0.95, oak: (it) => 0.85 + it.r * 0.7, birch: (it) => 0.95 + it.r * 0.55 };
    this.plant(pine('#123224', '#4b8a52'), leaves, pines, size.pine, { trunk: 0.42, tint: 0.18 });
    this.plant(oak('#1d4b24', '#94c648', '#523927', 1), leaves, broad.filter((it) => !autumn(it) && it.s > 0.5), size.oak, { trunk: 0.5, tint: 0.18 });
    this.plant(oak('#16412d', '#73b349', '#493526', 9), leaves, broad.filter((it) => !autumn(it) && it.s <= 0.5), size.oak, { trunk: 0.5, tint: 0.18 });
    this.plant(oak('#7d2415', '#ffb43e', '#523927', 5), leaves, broad.filter(autumn), size.oak, { trunk: 0.5, tint: 0.14 });
    this.plant(birch('#8c7a1f', '#f7da59'), leaves, birches, size.birch, { trunk: 0.28, tint: 0.14 });

    const rocks = scatter(900, 37, (x, z, h) => clearOfFeatures(x, z, 1) && (slopeAt(x, z) > 0.2 || h < 2.6 || h > 46 || clump.noise(x * 0.3, z * 0.3) > 0.5));
    for (const parity of [0, 1]) {
      this.plant(boulder(parity * 4 + 1.3), stone, rocks.filter((_, i) => i % 2 === parity), (it) => 0.4 + it.r ** 3 * 2.4, { rock: true, tint: 0.1 });
    }
    const bushes = scatter(1300, 67, (x, z, h) => h > 3 && h < 50 && slopeAt(x, z) < 0.3 && clearOfFeatures(x, z, 1) && wood(x, z) > -0.12);
    this.plant(bush('#355f24', '#7da43e'), leaves, bushes, (it) => 0.55 + it.r * 0.75, { tint: 0.2 });

    // reeds in the shallows of the mere
    const rnd = mulberry32(88), reeds = [];
    for (let i = 0; i < 1500; i++) {
      const a = rnd() * Math.PI * 2, d = MERE.r * (0.68 + rnd() * 0.42);
      const x = MERE.x + Math.cos(a) * d, z = MERE.z + Math.sin(a) * d, h = heightAt(x, z);
      if (Math.abs(h - MERE.level + 0.3) > 0.8 || roadDistance(x, z) < 5 || clump.noise(x * 0.06, z * 0.06) < -0.05) continue;
      reeds.push({ x, z, h, r: rnd(), s: rnd(), a: rnd() * 6.28 });
    }
    const reedMaterial = windy(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), 0.05);
    this.plant(blades(9, 1.9, 0.035, 0.8, '#48602b', '#b7b061', 6), reedMaterial, reeds, (it) => 0.7 + it.r * 0.7, { tint: 0.15, shadow: false });

    this.carpets = this.buildCarpets(scene);
  }

  plant(geometry, material, items, scaleOf, { trunk: trunkRadius = 0, rock = false, tint = 0, shadow = true } = {}) {
    const regions = new Map();
    for (const it of items) {
      const k = `${Math.floor(it.x / 150)},${Math.floor(it.z / 150)}`;
      if (!regions.has(k)) regions.set(k, []);
      regions.get(k).push(it);
    }
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), colour = new THREE.Color();
    for (const list of regions.values()) {
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      list.forEach((it, i) => {
        const k = scaleOf(it), m = new THREE.Matrix4();
        p.set(it.x, it.h - (rock ? k * 0.25 : 0.05), it.z);
        e.set(rock ? it.s * 0.6 : 0, it.a, rock ? it.r * 0.5 : 0);
        s.set(k, k * (0.88 + it.s * 0.3), k);
        m.compose(p, q.setFromEuler(e), s);
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, colour.setRGB(1 + (it.r - 0.5) * tint * 2, 1 + (it.s - 0.5) * tint, 1 - (it.r - 0.5) * tint));
        if (trunkRadius) addCircle(it.x, it.z, trunkRadius * k, it.h + 6);
        if (rock && k > 0.75) addCircle(it.x, it.z, k * 0.9, it.h + k * 0.55);
        if (shadow) {
          const key = `${Math.floor(it.x / 24)},${Math.floor(it.z / 24)}`;
          if (!this.hash.has(key)) this.hash.set(key, []);
          this.hash.get(key).push({ mesh, i, m, x: it.x, z: it.z, top: it.h + (trunkRadius ? 8 : 1.6) * k, bulk: (trunkRadius ? 2.6 : 1.3) * k });
        }
      });
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  // Hide plants that would swallow the camera, and restore them once it moves on.
  clearAround(camera, radius) {
    const gone = Foliage.vanish;
    for (const it of this.hidden) {
      if (this.blocks(it, camera, radius)) continue;
      it.mesh.setMatrixAt(it.i, it.m);
      it.mesh.instanceMatrix.needsUpdate = true;
      this.hidden.delete(it);
    }
    const reach = Math.ceil((radius + 5) / 24);
    const ci = Math.floor(camera.x / 24), cj = Math.floor(camera.z / 24);
    for (let i = ci - reach; i <= ci + reach; i++) for (let j = cj - reach; j <= cj + reach; j++) {
      for (const it of this.hash.get(`${i},${j}`) || []) {
        if (this.hidden.has(it) || !this.blocks(it, camera, radius)) continue;
        it.mesh.setMatrixAt(it.i, gone);
        it.mesh.instanceMatrix.needsUpdate = true;
        this.hidden.add(it);
      }
    }
  }
  blocks(it, camera, radius) {
    return camera.y < it.top + 1 && Math.hypot(it.x - camera.x, it.z - camera.z) < radius + it.bulk;
  }

  buildCarpets(scene) {
    const cloth = (o) => windy(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.5, ...o }), 0.28, { carpet: true });
    const ground = new THREE.Color(), n = Math.sin;
    const grassy = (x, z, h) => h > (inMere(x, z, 1.2) ? MERE.level + 0.8 : 2.9) && h < 74 && roadDistance(x, z) > 4.3 + n(x * 1.7) * 0.7
      && slopeAt(x, z) < 0.3 && !onBridge(x, z) && !onPier(x, z) && !(inCanyonGap(x, z) && h < 20)
      && !LANDMARKS.some((l) => l.id === 'harbor' && Math.hypot(x - l.x, z - 6 - l.z) < 9);
    const grass = new Carpet(blades(7, 0.5, 0.028, 0.75, '#7d7d74', '#ffffff', 2), cloth(), 125, 1, (x, z, h, r, out) => {
      if (!grassy(x, z, h)) return 0;
      terrainColor(x, z, h, 0, ground);
      const v = 1.15 + r * 0.5;
      out.setRGB(ground.r * v * 1.06, ground.g * v * 1.12, ground.b * v * 0.8);
      return (0.55 + r * 0.6) * (0.75 + smoothstep(-0.3, 0.5, clump.noise(x * 0.06, z * 0.06)) * 0.65);
    });
    const palette = ['#fff7ea', '#ffd23e', '#ee4b34', '#9a6be0', '#ff9ec0'].map((c) => new THREE.Color(c));
    const flowers = new Carpet(flower(), cloth({ roughness: 0.8 }), 16, 2, (x, z, h, r, out) => {
      const patch = clump.noise(x * 0.05 + 30, z * 0.05);
      if (patch < 0.08 || h > 60 || !grassy(x, z, h)) return 0;
      const kind = Math.floor((clump.noise(x * 0.017, z * 0.017 + 60) * 0.5 + 0.5) * 5 + r * 1.2) % 5;
      out.copy(palette[kind]);
      return 0.55 + r * 0.45;
    });
    scene.add(grass.mesh, flowers.mesh);
    return [grass, flowers];
  }

  update(time, focus, immediate = false) {
    wind.uTime.value = time;
    wind.uFocus.value.copy(focus);
    for (const c of this.carpets) c.update(focus.x, focus.z, immediate);
  }
}
Foliage.vanish = new THREE.Matrix4().makeScale(0, 0, 0).setPosition(0, -500, 0);

// A square of cells around the player addressed like a torus: cells that fall off one side are
// refilled on the other, a few per frame, always with the same plants for the same ground.
class Carpet {
  constructor(geometry, material, perCell, seed, place) {
    this.cell = 8; this.n = 15; this.perCell = perCell; this.seed = seed; this.place = place;
    this.mesh = new THREE.InstancedMesh(geometry, material, this.n * this.n * perCell);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.mesh.count * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.owner = new Array(this.n * this.n).fill('');
  }
  update(x, z, immediate) {
    const ci = Math.floor(x / this.cell), cj = Math.floor(z / this.cell), half = this.n >> 1;
    let budget = immediate ? Infinity : 10;
    for (let i = ci - half; i <= ci + half; i++) for (let j = cj - half; j <= cj + half; j++) {
      const slot = (((i % this.n) + this.n) % this.n) * this.n + (((j % this.n) + this.n) % this.n);
      const id = i + ':' + j;
      if (this.owner[slot] === id) continue;
      if (budget-- <= 0) return;
      this.owner[slot] = id;
      this.fill(slot, i, j);
    }
  }
  fill(slot, i, j) {
    const rnd = mulberry32((i * 73856093) ^ (j * 19349663) ^ (this.seed * 83492791));
    const m = Carpet.m, colour = Carpet.colour;
    for (let k = 0; k < this.perCell; k++) {
      const x = (i + rnd()) * this.cell, z = (j + rnd()) * this.cell, r = rnd(), a = rnd() * 6.283;
      const h = heightAt(x, z), s = this.place(x, z, h, r, colour);
      const o = slot * this.perCell + k;
      if (s > 0) {
        const c = Math.cos(a) * s, d = Math.sin(a) * s;
        m.set(c, 0, d, x, 0, s, 0, h, -d, 0, c, z, 0, 0, 0, 1);
        this.mesh.setColorAt(o, colour);
        this.mesh.setMatrixAt(o, m);
      } else this.mesh.setMatrixAt(o, Foliage.vanish);
    }
    this.mesh.instanceMatrix.addUpdateRange(slot * this.perCell * 16, this.perCell * 16);
    this.mesh.instanceColor.addUpdateRange(slot * this.perCell * 3, this.perCell * 3);
    this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor.needsUpdate = true;
  }
}
Carpet.m = new THREE.Matrix4();
Carpet.colour = new THREE.Color();
