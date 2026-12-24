// terrain.js — the island of Hollowmere: height field, biomes, road network,
// terrain mesh with procedural vertex colours, the sea, and top-down map colours.
import * as THREE from 'three';
import { Noise2D, clamp, lerp, smoothstep, saturate } from './noise.js';

export const WORLD_HALF = 640;
export const SEA_LEVEL = 0;
export const ISLAND_RADIUS = 470;

const nBase = new Noise2D(1337);
const nDetail = new Noise2D(4242);
const nMoist = new Noise2D(777);
const nCoast = new Noise2D(99);

export const LANDMARKS = [
  { id: 'harbor',     name: 'Harbor Outpost',            x: 30,   z: 330,  r: 34, kind: 'harbor' },
  { id: 'lighthouse', name: 'Tidewatch Lighthouse',       x: -330, z: 210,  r: 26, kind: 'lighthouse' },
  { id: 'arch',       name: 'Sunken Stone Arch',          x: -300, z: -170, r: 30, kind: 'arch' },
  { id: 'windmill',   name: 'Windmill Ridge',             x: -60,  z: -330, r: 30, kind: 'windmill' },
  { id: 'relay',      name: 'Solar Relay Tower',          x: 250,  z: -270, r: 28, kind: 'relay' },
  { id: 'bridge',     name: 'Canyon Suspension Bridge',   x: 335,  z: 20,   r: 26, kind: 'bridge' },
  { id: 'stones',     name: 'Hollowmere Standing Stones', x: -20,  z: -20,  r: 30, kind: 'stones' },
];
export const landmarkById = (id) => LANDMARKS.find((l) => l.id === id);

export const MERE = { x: -20, z: -20, r: 62 };
export const CANYON = { x0: 262, x1: 408, z: 20, halfWidth: 24 };

function islandMask(x, z) {
  const ang = Math.atan2(z, x);
  const wobble = 1 + 0.11 * nCoast.fbm(Math.cos(ang) * 1.7 + 3.1, Math.sin(ang) * 1.7 - 1.3, 3)
                   + 0.05 * nCoast.noise(Math.cos(ang) * 4.0, Math.sin(ang) * 4.0);
  const r = Math.hypot(x * 0.96, z * 1.04) / wobble;
  return 1 - smoothstep(ISLAND_RADIUS - 120, ISLAND_RADIUS + 40, r);
}

function rawHeight(x, z) {
  const mask = islandMask(x, z);
  if (mask <= 0.0001) return -14 + 2 * nBase.noise(x * 0.01, z * 0.01);
  const hills = nBase.fbm(x * 0.0035, z * 0.0035, 5) * 26;
  const ridges = nBase.ridged(x * 0.0042 + 11, z * 0.0042 - 7, 4) * 30;
  const detail = nDetail.fbm(x * 0.02, z * 0.02, 3) * 1.6;
  const north = smoothstep(60, -380, z) * 22;
  let h = 6 + hills + ridges * (0.45 + 0.55 * smoothstep(40, -300, z)) + north + detail;
  const dr = Math.hypot((x + 60) * 0.7, (z + 330));
  h += 16 * Math.exp(-(dr * dr) / (2 * 120 * 120));
  const dl = Math.hypot(x + 330, z - 210);
  h += 9 * Math.exp(-(dl * dl) / (2 * 70 * 70));
  h = h * mask - 16 * (1 - mask);
  if (h > -1.5 && h < 3.5) h = lerp(h, 1.2 + (h - 1.2) * 0.45, 0.6);
  return h;
}

export const ROAD_LINKS = [
  ['harbor', 'lighthouse'],
  ['lighthouse', 'arch'],
  ['arch', 'windmill'],
  ['windmill', 'relay'],
  ['relay', 'bridge'],
  ['bridge', 'harbor'],
  ['harbor', 'stones'],
  ['stones', 'windmill'],
  ['stones', 'relay'],
];

function buildRoads() {
  const roads = [];
  for (const [a, b] of ROAD_LINKS) {
    const A = landmarkById(a), B = landmarkById(b);
    const pts = [];
    const steps = 48;
    const dx = B.x - A.x, dz = B.z - A.z;
    const len = Math.hypot(dx, dz);
    const nx = -dz / len, nz = dx / len;
    const bend = nDetail.noise(A.x * 0.01 + B.z * 0.003, B.x * 0.01) * Math.min(60, len * 0.18);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const s = Math.sin(t * Math.PI);
      pts.push({ x: A.x + dx * t + nx * bend * s, z: A.z + dz * t + nz * bend * s });
    }
    roads.push({ a, b, pts });
  }
  return roads;
}
export const ROADS = buildRoads();

const CELL = 32;
const roadGrid = new Map();
(function indexRoads() {
  for (const road of ROADS) {
    for (let i = 0; i < road.pts.length - 1; i++) {
      const p = road.pts[i], q = road.pts[i + 1];
      const seg = { ax: p.x, az: p.z, bx: q.x, bz: q.z, road };
      const minx = Math.floor((Math.min(p.x, q.x) - 14) / CELL), maxx = Math.floor((Math.max(p.x, q.x) + 14) / CELL);
      const minz = Math.floor((Math.min(p.z, q.z) - 14) / CELL), maxz = Math.floor((Math.max(p.z, q.z) + 14) / CELL);
      for (let gx = minx; gx <= maxx; gx++) for (let gz = minz; gz <= maxz; gz++) {
        const k = gx + ',' + gz;
        if (!roadGrid.has(k)) roadGrid.set(k, []);
        roadGrid.get(k).push(seg);
      }
    }
  }
})();

function segDist(s, x, z) {
  const vx = s.bx - s.ax, vz = s.bz - s.az;
  const wx = x - s.ax, wz = z - s.az;
  const t = clamp((vx * wx + vz * wz) / (vx * vx + vz * vz || 1), 0, 1);
  return Math.hypot(wx - vx * t, wz - vz * t);
}

export function roadDistance(x, z) {
  const list = roadGrid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));
  if (!list) return 999;
  let best = 999;
  for (const s of list) { const d = segDist(s, x, z); if (d < best) best = d; }
  return best;
}

const padHeights = new Map();
for (const l of LANDMARKS) padHeights.set(l.id, Math.max(rawHeight(l.x, l.z), 3.0));

export function inCanyonGap(x, z) {
  return x > CANYON.x0 - 2 && x < CANYON.x1 + 2 && Math.abs(z - CANYON.z) < CANYON.halfWidth + 4;
}

function canyonCut(x, z, h) {
  if (x < CANYON.x0 - 40 || x > CANYON.x1 + 80) return h;
  const dz = Math.abs(z - CANYON.z);
  const along = smoothstep(CANYON.x0 - 40, CANYON.x0 + 30, x) * (1 - smoothstep(CANYON.x1 + 30, CANYON.x1 + 80, x));
  const across = 1 - smoothstep(CANYON.halfWidth * 0.55, CANYON.halfWidth * 1.35, dz);
  return lerp(h, Math.min(h, 3.0), along * across);
}

function mereCut(x, z, h) {
  const d = Math.hypot(x - MERE.x, (z - MERE.z) * 1.25);
  const t = 1 - smoothstep(MERE.r * 0.55, MERE.r * 1.15, d);
  return lerp(h, Math.min(h, -3.5), t);
}

export function heightAt(x, z) {
  let h = rawHeight(x, z);
  h = canyonCut(x, z, h);
  h = mereCut(x, z, h);
  for (const l of LANDMARKS) {
    const d = Math.hypot(x - l.x, z - l.z);
    if (d < l.r * 1.6) {
      const t = 1 - smoothstep(l.r * 0.8, l.r * 1.6, d);
      h = lerp(h, padHeights.get(l.id), t);
    }
  }
  const rd = roadDistance(x, z);
  if (rd < 11) {
    const t = 1 - smoothstep(4.5, 11, rd);
    const avg = (rawHeight(x + 6, z) + rawHeight(x - 6, z) + rawHeight(x, z + 6) + rawHeight(x, z - 6)) * 0.25;
    let target = lerp(h, avg, 0.7);
    if (target < 1.6) target = 1.6;
    if (!inCanyonGap(x, z)) h = lerp(h, target, t * 0.85);
  }
  return h;
}

export function normalAt(x, z, e = 1.0) {
  const hl = heightAt(x - e, z), hr = heightAt(x + e, z);
  const hd = heightAt(x, z - e), hu = heightAt(x, z + e);
  return new THREE.Vector3(hl - hr, 2 * e, hd - hu).normalize();
}
export function slopeAt(x, z) { return 1 - normalAt(x, z).y; }
export function moistureAt(x, z) { return nMoist.fbm(x * 0.004 + 5, z * 0.004 - 3, 3) * 0.5 + 0.5; }
export function isRoad(x, z) { return roadDistance(x, z) < 3.6 && heightAt(x, z) > 1.0; }

// Suspension bridge deck across the canyon, along z = CANYON.z.
export const BRIDGE = { x0: CANYON.x0 - 8, x1: CANYON.x1 + 8, z: CANYON.z, halfWidth: 4.2, y: 0 };
BRIDGE.y = Math.max(heightAt(BRIDGE.x0 - 4, BRIDGE.z), heightAt(BRIDGE.x1 + 4, BRIDGE.z), 9);

export function onBridge(x, z) {
  return x > BRIDGE.x0 && x < BRIDGE.x1 && Math.abs(z - BRIDGE.z) < BRIDGE.halfWidth;
}

export function groundHeight(x, z) {
  if (onBridge(x, z)) return BRIDGE.y;
  return heightAt(x, z);
}

const C = {
  deepSand: new THREE.Color('#b9a06e'),
  sand: new THREE.Color('#e2cf9c'),
  grass: new THREE.Color('#6f9a45'),
  grassDry: new THREE.Color('#a3a454'),
  meadow: new THREE.Color('#7fae4c'),
  forest: new THREE.Color('#4b7a38'),
  road: new THREE.Color('#b89b6c'),
  roadEdge: new THREE.Color('#9c8258'),
  rock: new THREE.Color('#8b8378'),
  rockDark: new THREE.Color('#6a645c'),
  highland: new THREE.Color('#9a9270'),
  snow: new THREE.Color('#e8e6df'),
  seabed: new THREE.Color('#5d6f62'),
  canyonFloor: new THREE.Color('#a8704c'),
  canyonWall: new THREE.Color('#b5653f'),
};

export function biomeName(x, z) {
  const h = heightAt(x, z);
  if (h < 0.6) return 'Open Sea';
  if (Math.hypot(x - MERE.x, z - MERE.z) < MERE.r * 0.9) return 'Hollowmere';
  if (h < 2.6) return 'Shore';
  if (x > 230 && z > -120 && z < 160) return 'Red Canyon';
  if (z < -230) return 'Northern Highlands';
  if (x < -200) return 'Western Cliffs';
  if (moistureAt(x, z) > 0.55) return 'Whisperwood';
  return 'Sunmeadow';
}

export function terrainColor(x, z, h, slope, out) {
  const m = moistureAt(x, z);
  if (h < -0.4) out.copy(C.seabed).lerp(C.deepSand, smoothstep(-6, -0.4, h));
  else if (h < 2.4) out.copy(C.deepSand).lerp(C.sand, smoothstep(-0.4, 1.6, h));
  else {
    out.copy(C.grass).lerp(C.meadow, m);
    out.lerp(C.forest, smoothstep(0.55, 0.8, m) * 0.7);
    out.lerp(C.grassDry, smoothstep(0.25, 0.5, 1 - m) * 0.6);
    out.lerp(C.highland, smoothstep(34, 58, h) * 0.8);
    out.lerp(C.snow, smoothstep(62, 76, h));
    out.lerp(C.sand, 1 - smoothstep(2.4, 4.2, h));
  }
  if (x > CANYON.x0 - 30 && x < CANYON.x1 + 60 && Math.abs(z - CANYON.z) < 60) {
    const wall = smoothstep(0.25, 0.6, slope);
    out.lerp(C.canyonWall, wall * 0.85);
    if (h < 5 && Math.abs(z - CANYON.z) < CANYON.halfWidth) out.lerp(C.canyonFloor, 0.6);
  }
  const rockAmt = smoothstep(0.28, 0.55, slope) * smoothstep(1.0, 3.0, h);
  out.lerp(h > 40 ? C.rockDark : C.rock, rockAmt);
  const rd = roadDistance(x, z);
  if (rd < 6.5 && h > 1.2 && !inCanyonGap(x, z)) {
    const core = 1 - smoothstep(2.6, 4.0, rd);
    const edge = (1 - smoothstep(4.0, 6.2, rd)) * 0.6;
    out.lerp(C.roadEdge, edge * (1 - core));
    out.lerp(C.road, core);
  }
  const v = nDetail.noise(x * 0.08, z * 0.08) * 0.05 + nDetail.noise(x * 0.3, z * 0.3) * 0.025;
  out.offsetHSL(0, 0, v);
  return out;
}

export function buildTerrainMesh() {
  const seg = 320;
  const geo = new THREE.PlaneGeometry(WORLD_HALF * 2, WORLD_HALF * 2, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = pos.getY(i);
    terrainColor(x, z, h, 1 - nrm.getY(i), tmp);
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  // Splat weights for the photographic PBR detail layers: grass, dirt road, sand, rock.
  const splat = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = pos.getY(i);
    const slope = 1 - nrm.getY(i);
    let sand = 1 - smoothstep(1.6, 4.0, h);
    if (h < -0.6) sand = 1;
    let rock = smoothstep(0.22, 0.5, slope);
    if (x > CANYON.x0 - 30 && x < CANYON.x1 + 60 && Math.abs(z - CANYON.z) < 60) rock = Math.max(rock, smoothstep(0.15, 0.45, slope));
    const rd = roadDistance(x, z);
    let dirt = (rd < 6.5 && h > 1.2 && !inCanyonGap(x, z)) ? 1 - smoothstep(3.2, 6.2, rd) : 0;
    dirt *= 1 - sand;
    rock *= 1 - sand * 0.5;
    let grass = Math.max(0, 1 - sand - rock - dirt);
    const sum = grass + dirt + sand + rock || 1;
    splat[i * 4] = grass / sum; splat[i * 4 + 1] = dirt / sum; splat[i * 4 + 2] = sand / sum; splat[i * 4 + 3] = rock / sum;
  }
  geo.setAttribute('splat', new THREE.BufferAttribute(splat, 4));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

export function buildSea() {
  const geo = new THREE.PlaneGeometry(6000, 6000, 120, 120);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1f6f8b'), roughness: 0.18, metalness: 0.05, transparent: true, opacity: 0.9,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    mat.userData.shader = shader;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; varying vec3 vWPos;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float w = sin(position.x * 0.045 + uTime * 1.1) * 0.35 + sin(position.z * 0.06 - uTime * 0.8) * 0.28
                + sin((position.x + position.z) * 0.11 + uTime * 1.7) * 0.12;
        transformed.y += w;
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; varying vec3 vWPos;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rip = sin(vWPos.x * 0.35 + uTime * 1.3) * sin(vWPos.z * 0.31 - uTime) * 0.5 + 0.5;
        float rip2 = sin(vWPos.x * 0.9 - vWPos.z * 0.7 + uTime * 2.1) * 0.5 + 0.5;
        diffuseColor.rgb *= 0.9 + 0.12 * rip + 0.05 * rip2;
        vec3 V = normalize(cameraPosition - vWPos);
        float fres = pow(1.0 - max(dot(V, vec3(0.0, 1.0, 0.0)), 0.0), 3.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.78, 0.9), fres * 0.55);
        float spark = pow(rip * rip2, 6.0) * 0.35;
        diffuseColor.rgb += spark;`);
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = SEA_LEVEL - 0.15;
  mesh.name = 'sea';
  return mesh;
}

// Lake surface for the central mere.
export function buildMere() {
  const geo = new THREE.CircleGeometry(MERE.r * 1.05, 64);
  geo.rotateX(-Math.PI / 2);
  geo.scale(1, 1, 0.8);
  const mat = new THREE.MeshStandardMaterial({ color: '#2a7f96', roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.88 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(MERE.x, 0.6, MERE.z);
  mesh.name = 'mere';
  return mesh;
}

export function mapColor(x, z, out) {
  const h = heightAt(x, z);
  if (h < SEA_LEVEL - 0.2) {
    const t = saturate((-h) / 12);
    out.setRGB(lerp(0.30, 0.10, t), lerp(0.62, 0.30, t), lerp(0.78, 0.52, t));
    return out;
  }
  terrainColor(x, z, h, slopeAt(x, z), out);
  const n = normalAt(x, z, 2);
  const shade = clamp(0.78 + 0.5 * (n.x * -0.5 + n.z * -0.5), 0.55, 1.2);
  out.multiplyScalar(shade);
  if (onBridge(x, z)) out.set('#c8a26a');
  return out;
}

export { padHeights };
