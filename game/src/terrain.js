// terrain.js — the island of Hollowmere: sculpted height field, biomes, road network,
// chunked terrain mesh and the queries (ground height, water level, biome) everything else uses.
//
// The analytic height function is evaluated once per grid node at load. Gameplay then reads the
// very same triangles the renderer draws, so boots, wheels and buildings sit exactly on the ground.
import * as THREE from 'three';
import { Noise2D, clamp, lerp, smoothstep } from './noise.js';

export const WORLD_HALF = 640;
export const SEA_LEVEL = 0;
export const ISLAND_RADIUS = 470;

const nBase = new Noise2D(1337);
const nDetail = new Noise2D(4242);
const nMoist = new Noise2D(777);
const nCoast = new Noise2D(99);

// `pad` flattens the ground around a landmark: explicit height (or null for the natural one),
// flat radius and the distance over which it blends back into the hills.
export const LANDMARKS = [
  { id: 'harbor',     name: 'Harbor Outpost',             x: 30,   z: 330,  r: 34, kind: 'harbor',     pad: { h: 4.6, r: 33, blend: 92 } },
  { id: 'lighthouse', name: 'Tidewatch Lighthouse',       x: -330, z: 210,  r: 26, kind: 'lighthouse', pad: { h: 19, r: 22, blend: 48 } },
  { id: 'arch',       name: 'Sunken Stone Arch',          x: -366, z: -170, r: 30, kind: 'arch',       pad: { h: 3.4, r: 17, blend: 92 } },
  { id: 'windmill',   name: 'Windmill Ridge',             x: -60,  z: -330, r: 30, kind: 'windmill',   pad: { h: null, r: 26, blend: 50 } },
  { id: 'relay',      name: 'Solar Relay Tower',          x: 250,  z: -270, r: 28, kind: 'relay',      pad: { h: null, r: 25, blend: 48 } },
  { id: 'bridge',     name: 'Canyon Suspension Bridge',   x: 335,  z: 20,   r: 26, kind: 'bridge',     pad: null },
  { id: 'stones',     name: 'Hollowmere Standing Stones', x: -20,  z: -20,  r: 30, kind: 'stones',     pad: { h: 13.5, r: 15, blend: 25 } },
];
export const landmarkById = (id) => LANDMARKS.find((l) => l.id === id);

// The mere is an upland lake: its surface sits well above the sea.
export const MERE = { x: -20, z: -20, r: 62, level: 12, bed: 7.2 };
// The red canyon is a sea inlet running east-west; the suspension bridge crosses it north-south.
export const CANYON = { x0: 262, x1: 408, z: 20, halfWidth: 26, floor: -5 };
export const BRIDGE = { x: 335, z0: -20, z1: 60, halfWidth: 5.4, y: 0 }; // wide enough to turn the buggy round
// Sheltered water carved into the coastline.
const COVES = [
  { x: 34, z: 412, r: 48, floor: -5 },
  { x: -408, z: -170, r: 36, floor: -4.5 },
];

// Organic multi-peninsula coastline: sweeping headlands, sheltered bays & rocky capes.
function islandMask(x, z) {
  const ang = Math.atan2(z, x);
  const lobes =
    0.13 * Math.cos(ang * 2 - 0.55) +
    0.10 * Math.sin(ang * 3 + 0.95) +
    0.07 * Math.cos(ang * 5 - 1.2) +
    0.05 * Math.sin(ang * 7 + 0.4);
  const fbmCoast =
    0.16 * nCoast.fbm(Math.cos(ang) * 2.1 + 3.1, Math.sin(ang) * 2.1 - 1.3, 4) +
    0.07 * nCoast.noise(Math.cos(ang) * 5.2, Math.sin(ang) * 5.2);
  // Carve three dramatic coastal bays between landmarks so the silhouette reads handcrafted
  const baySW = -0.15 * Math.exp(-(((ang - 2.02) / 0.28) ** 2));
  const bayW  = -0.14 * Math.exp(-(((Math.abs(ang) - Math.PI) / 0.26) ** 2));
  const baySE = -0.13 * Math.exp(-(((ang - 0.62) / 0.25) ** 2));
  const capeW =  0.11 * Math.exp(-(((ang - 2.57) / 0.22) ** 2)); // Tidewatch lighthouse cape
  const capeNW = 0.12 * Math.exp(-(((ang + 2.71) / 0.22) ** 2)); // Sunken Arch promontory
  const wobble = clamp(1.0 + lobes + fbmCoast + baySW + bayW + baySE + capeW + capeNW, 0.72, 1.32);
  const r = Math.hypot(x * 0.94, z * 1.03) / wobble;
  return 1 - smoothstep(ISLAND_RADIUS - 115, ISLAND_RADIUS + 38, r);
}

const bump = (x, z, cx, cz, sigma) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * sigma * sigma));


// Scenic offshore sea-stacks and asymmetric rocky islets framing the archipelago horizon & chart.
const ISLETS = [
  { x: -255, z: 468, rx: 46, rz: 24, rot: 0.45, h: 25 },
  { x: 205,  z: 462, rx: 28, rz: 18, rot: -0.6, h: 19 },
  { x: -468, z: 325, rx: 52, rz: 26, rot: 1.05, h: 29 },
  { x: -504, z: -62, rx: 32, rz: 54, rot: 0.25, h: 32 },
  { x: 492,  z: -95, rx: 44, rz: 22, rot: -0.85, h: 28 },
  { x: 465,  z: 198, rx: 24, rz: 36, rot: 0.55, h: 22 },
];
function isletHeight(x, z) {
  let best = -16;
  for (const s of ISLETS) {
    const dx = x - s.x, dz = z - s.z;
    const maxR = Math.max(s.rx, s.rz) * 2.3;
    if (Math.abs(dx) > maxR || Math.abs(dz) > maxR) continue;
    const c = Math.cos(s.rot), sn = Math.sin(s.rot);
    const lx = (dx * c - dz * sn) / s.rx;
    const lz = (dx * sn + dz * c) / s.rz;
    const wobble = 1 + 0.28 * nCoast.noise(x * 0.025 + s.rot, z * 0.025);
    const d2 = (lx * lx + lz * lz) / (wobble * wobble);
    if (d2 > 5.0) continue;
    const crag = 0.7 + 0.5 * nDetail.ridged(x * 0.032 + s.x * 0.01, z * 0.032, 3);
    const ih = -14 + (s.h + 14) * Math.exp(-d2 / 0.62) * crag;
    if (ih > best) best = ih;
  }
  return best;
}

function rawHeight(x, z) {
  const mask = islandMask(x, z);
  if (mask <= 0.0001) return Math.max(-14 + 2 * nBase.noise(x * 0.01, z * 0.01), isletHeight(x, z));
  const hills = nBase.fbm(x * 0.0035, z * 0.0035, 5) * 26;
  const ridges = nBase.ridged(x * 0.0042 + 11, z * 0.0042 - 7, 4) * 30;
  const detail = nDetail.fbm(x * 0.02, z * 0.02, 3) * 1.6;
  const north = smoothstep(60, -380, z) * 22;
  let h = 6 + hills + ridges * (0.45 + 0.55 * smoothstep(40, -300, z)) + north + detail;
  h += 16 * bump(x * 0.7 - 18, z, -60, -330, 120);
  h += 11 * bump(x, z, -330, 210, 70);
  h += 9 * bump(x, z, 335, 20, 85);
  // Craggy snow-capped northern peaks + high southern coastal overlook promontory
  h += 52 * bump(x, z, 95, -318, 52) * (0.82 + 0.42 * nDetail.ridged(x * 0.018, z * 0.018, 3));
  h += 42 * bump(x, z, -215, -300, 48) * (0.82 + 0.42 * nDetail.ridged(x * 0.02 + 5, z * 0.02, 3));
  h += 24 * bump(x, z, -60, -395, 55) * (0.85 + 0.35 * nDetail.ridged(x * 0.015, z * 0.015, 3));
  // Dramatic coastal overlook bluff southeast of Harbor Outpost (BotW opening vista)
  h += 29 * bump(x, z, 148, 355, 42) * (0.92 + 0.14 * nDetail.noise(x * 0.02, z * 0.02));
  h = Math.max(h * mask - 16 * (1 - mask), isletHeight(x, z));
  if (h > -1.5 && h < 3.5) h = lerp(h, 1.2 + (h - 1.2) * 0.45, 0.6);
  return h;
}

// Sandstone terraces: the canyon walls step down in strata instead of one smooth ramp.
function terrace(h, step) {
  const k = h / step;
  const f = Math.floor(k);
  return (f + smoothstep(0.45, 1.0, k - f)) * step;
}

export function canyonCenterZ(x) {
  return CANYON.z + Math.sin((x - BRIDGE.x) * 0.019) * 20 + Math.sin((x - BRIDGE.x) * 0.042) * 5.5;
}

export function mereRadiusAt(x, z) {
  const a = Math.atan2(z - MERE.z, x - MERE.x);
  return MERE.r * (1 + 0.22 * Math.sin(a * 2 - 0.6) + 0.14 * Math.cos(a * 3 + 1.1) + 0.10 * nCoast.noise(Math.cos(a) * 2.4, Math.sin(a) * 2.4));
}

function carveCanyon(x, z, h) {
  const cz = canyonCenterZ(x);
  const flare = smoothstep(BRIDGE.x + 25, BRIDGE.x + 110, x) * 14;
  const hw = CANYON.halfWidth + flare;
  if (x < CANYON.x0 - 55 || Math.abs(z - cz) > hw * 1.75) return h;
  const wobble = nDetail.noise(x * 0.028, 4.2) * 4.5;
  const dz = Math.abs(z - cz + wobble);
  const along = smoothstep(CANYON.x0 - 55, CANYON.x0 + 25, x);
  const across = 1 - smoothstep(hw * 0.45, hw * 1.18, dz);
  const cut = lerp(h, Math.min(h, CANYON.floor), along * across);
  const stepped = terrace(cut, 4.2);
  return lerp(cut, stepped, 0.75 * along * smoothstep(0, 0.1, across) * smoothstep(1, 5, cut));
}

function carveWater(x, z, h) {
  for (const c of COVES) {
    const d = Math.hypot(x - c.x, z - c.z) + nDetail.noise(x * 0.04, z * 0.04) * 7;
    if (d < c.r * 1.35) h = lerp(h, Math.min(h, c.floor), 1 - smoothstep(c.r * 0.52, c.r * 1.05, d));
  }
  const mr = mereRadiusAt(x, z);
  const dm = Math.hypot(x - MERE.x, z - MERE.z) + nDetail.noise(x * 0.03 + 9, z * 0.03) * 5;
  if (dm < mr * 1.85) {
    h = lerp(h, clamp(h, MERE.level + 0.9, MERE.level + 3.5), 1 - smoothstep(mr * 1.0, mr * 1.85, dm));
    h = lerp(h, MERE.bed, 1 - smoothstep(mr * 0.72, mr * 1.02, dm));
  }
  // Winding highland stream flowing from Hollowmere east toward Red Canyon
  if (x > MERE.x + 28 && x < CANYON.x0 + 30) {
    const t = clamp((x - (MERE.x + 28)) / (CANYON.x0 - MERE.x), 0, 1);
    const rz = lerp(MERE.z + 8, canyonCenterZ(CANYON.x0), t) + Math.sin(t * Math.PI * 2.5) * 22;
    const dr = Math.abs(z - rz);
    if (dr < 18) h = lerp(h, Math.min(h, lerp(MERE.level - 1.2, -1.8, t)), (1 - smoothstep(4.5, 16, dr)) * 0.72);
  }
  return h;
}

const padHeight = new Map();
for (const l of LANDMARKS) if (l.pad) padHeight.set(l.id, l.pad.h ?? Math.max(rawHeight(l.x, l.z), 3));
BRIDGE.y = Math.max(rawHeight(BRIDGE.x, BRIDGE.z0 - 6), rawHeight(BRIDGE.x, BRIDGE.z1 + 6)) + 0.6;
const bridgeEnds = [{ x: BRIDGE.x, z: BRIDGE.z0 - 5 }, { x: BRIDGE.x, z: BRIDGE.z1 + 5 }];

function sculpted(x, z) {
  let h = carveWater(x, z, carveCanyon(x, z, rawHeight(x, z)));
  for (const l of LANDMARKS) {
    if (!l.pad) continue;
    const d = Math.hypot(x - l.x, z - l.z);
    if (d >= l.pad.blend) continue;
    // land rises back to the hills, but a pad never fills in the water beside it
    if (h < 0.5 && l.id !== 'stones') continue;
    h = lerp(h, padHeight.get(l.id), 1 - smoothstep(l.pad.r, l.pad.blend, d));
  }
  for (const e of bridgeEnds) {
    const outward = (z - e.z) * Math.sign(e.z - CANYON.z);
    const d = Math.hypot(x - e.x, Math.max(0, Math.abs(outward) - 3));
    if (d < 24 && outward > -6) h = lerp(h, BRIDGE.y, 1 - smoothstep(6, 24, d));
  }
  return h;
}

// ------------------------------------------------------------------ roads
export const ROAD_LINKS = [
  ['harbor', 'lighthouse'], ['lighthouse', 'arch'], ['arch', 'windmill'], ['windmill', 'relay'],
  ['relay', 'bridge'], ['bridge', 'harbor'], ['harbor', 'stones'], ['stones', 'windmill'], ['stones', 'relay'],
];

// Roads reach the bridge at whichever end faces them rather than diving into the canyon.
function roadAnchor(landmark, other) {
  if (landmark.id !== 'bridge') return landmark;
  return other.z < CANYON.z ? { x: BRIDGE.x, z: BRIDGE.z0 - 4 } : { x: BRIDGE.x, z: BRIDGE.z1 + 4 };
}

function buildRoads() {
  const roads = [];
  for (const [a, b] of ROAD_LINKS) {
    const la = landmarkById(a), lb = landmarkById(b);
    const A = roadAnchor(la, lb), B = roadAnchor(lb, la);
    const pts = [];
    const steps = 56;
    const dx = B.x - A.x, dz = B.z - A.z;
    const len = Math.hypot(dx, dz);
    const nx = -dz / len, nz = dx / len;
    const bend = nDetail.noise(A.x * 0.01 + B.z * 0.003, B.x * 0.01) * Math.min(60, len * 0.18);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const envelope = Math.sin(t * Math.PI);
      const s = bend * envelope + Math.sin(t * Math.PI * 4 + A.x) * 5 * envelope;
      pts.push({ x: A.x + dx * t + nx * s, z: A.z + dz * t + nz * s });
    }
    roads.push({ a, b, pts });
  }
  const deck = [];
  for (let i = 0; i <= 8; i++) deck.push({ x: BRIDGE.x, z: lerp(BRIDGE.z0 - 4, BRIDGE.z1 + 4, i / 8) });
  roads.push({ a: 'bridge', b: 'bridge', pts: deck, deck: true });
  return roads;
}
export const ROADS = buildRoads();

const CELL = 32;
const roadGrid = new Map();
(function indexRoads() {
  for (const road of ROADS) {
    for (let i = 0; i < road.pts.length - 1; i++) {
      const p = road.pts[i], q = road.pts[i + 1];
      const seg = { ax: p.x, az: p.z, bx: q.x, bz: q.z };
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

export const inMere = (x, z, scale = 1) => Math.hypot(x - MERE.x, z - MERE.z) < mereRadiusAt(x, z) * scale;
export function inCanyonGap(x, z) {
  const cz = canyonCenterZ(x);
  return x > CANYON.x0 - 35 && Math.abs(z - cz) < CANYON.halfWidth + 12;
}

function analyticHeight(x, z) {
  let h = sculpted(x, z);
  const rd = roadDistance(x, z);
  if (rd >= 12 || inCanyonGap(x, z)) return h;
  const e = 7;
  let target = (h + sculpted(x + e, z) + sculpted(x - e, z) + sculpted(x, z + e) + sculpted(x, z - e)) / 5;
  if (inMere(x, z, 1.12)) {
    // raised causeways carry the three lake roads out to the standing stones
    target = Math.max(target, MERE.level + 1.3);
    return lerp(h, target, 1 - smoothstep(3.6, 8.5, rd));
  }
  target = Math.max(target, 1.9);
  return lerp(h, target, (1 - smoothstep(4.5, 12, rd)) * 0.92);
}

// ------------------------------------------------------------------ height grid
export const GRID_CELLS = 400;
export const GRID_STEP = (WORLD_HALF * 2) / GRID_CELLS;
const STRIDE = GRID_CELLS + 1;
export const heights = new Float32Array(STRIDE * STRIDE);
for (let j = 0; j <= GRID_CELLS; j++) {
  for (let i = 0; i <= GRID_CELLS; i++) {
    heights[j * STRIDE + i] = analyticHeight(i * GRID_STEP - WORLD_HALF, j * GRID_STEP - WORLD_HALF);
  }
}

// Height of the rendered triangle under (x, z).
export function heightAt(x, z) {
  const gx = clamp((x + WORLD_HALF) / GRID_STEP, 0, GRID_CELLS - 0.0001);
  const gz = clamp((z + WORLD_HALF) / GRID_STEP, 0, GRID_CELLS - 0.0001);
  const i = Math.floor(gx), j = Math.floor(gz);
  const fx = gx - i, fz = gz - j;
  const o = j * STRIDE + i;
  if (fx + fz <= 1) {
    const a = heights[o];
    return a + (heights[o + 1] - a) * fx + (heights[o + STRIDE] - a) * fz;
  }
  const c = heights[o + STRIDE + 1];
  return c + (heights[o + STRIDE] - c) * (1 - fx) + (heights[o + 1] - c) * (1 - fz);
}

export function normalAt(x, z, e = 1.6, out = new THREE.Vector3()) {
  return out.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)).normalize();
}
const slopeTmp = new THREE.Vector3();
export function slopeAt(x, z) { return 1 - normalAt(x, z, 1.6, slopeTmp).y; }
export function moistureAt(x, z) { return nMoist.fbm(x * 0.004 + 5, z * 0.004 - 3, 3) * 0.5 + 0.5; }

export function onBridge(x, z) {
  return Math.abs(x - BRIDGE.x) < BRIDGE.halfWidth && z > BRIDGE.z0 && z < BRIDGE.z1;
}
// The harbour pier is a second walkable deck over water.
export const PIER = { x: 34, halfWidth: 2.7, z0: 360, z1: 401, y: 2.5 };
export function onPier(x, z) {
  return Math.abs(x - PIER.x) < PIER.halfWidth && z > PIER.z0 && z < PIER.z1;
}

export function groundHeight(x, z) {
  if (onBridge(x, z)) return BRIDGE.y;
  const h = heightAt(x, z);
  return onPier(x, z) ? Math.max(h, PIER.y) : h;
}
export const isRoad = (x, z) => onBridge(x, z) || (roadDistance(x, z) < 3.8 && heightAt(x, z) > 1.0);

// Surface of whatever water could cover this point (the lake or the sea).
export function waterLevelAt(x, z) {
  return inMere(x, z, 1.15) ? MERE.level : SEA_LEVEL - 0.15;
}
// How far the walkable floor lies under water: positive means wading, above ~1 is too deep.
export function wadeDepth(x, z) { return waterLevelAt(x, z) - groundHeight(x, z); }

export function biomeName(x, z) {
  if (onBridge(x, z)) return 'Red Canyon';
  if (onPier(x, z)) return 'Harbor Cove';
  if (inMere(x, z, 1.05)) return 'Hollowmere';
  const h = heightAt(x, z);
  if (h < 0.4) return 'Open Sea';
  if (x > 225 && z > -110 && z < 150) return 'Red Canyon';
  if (h < 3.0) return 'Shore';
  if (z < -230) return 'Northern Highlands';
  if (x < -230) return 'Western Cliffs';
  if (moistureAt(x, z) > 0.55) return 'Whisperwood';
  return 'Sunmeadow';
}

// ------------------------------------------------------------------ colour
const C = {};
for (const [name, hex] of Object.entries({
  deepSand: '#a8905f', sand: '#e0c88f', wetSand: '#9c8258', seabed: '#4d6a62',
  grass: '#5f8a34', meadow: '#749a38', dry: '#a4944a', forest: '#41692f', highland: '#8b8a5a', heather: '#8a6a86',
  rock: '#8f867a', rockDark: '#655f5a', snow: '#eceae6',
  road: '#b8976a', roadEdge: '#8f7a4c',
  strataA: '#c4633a', strataB: '#a34c30', strataC: '#dc9160', canyonFloor: '#b57a50',
})) C[name] = new THREE.Color(hex);
const strata = new THREE.Color();

function canyonInfluence(x, z) {
  const across = 1 - smoothstep(CANYON.halfWidth * 1.0, CANYON.halfWidth * 2.8, Math.abs(z - canyonCenterZ(x)));
  return across * smoothstep(CANYON.x0 - 75, CANYON.x0 + 10, x);
}

export function terrainColor(x, z, h, slope, out) {
  const m = moistureAt(x, z);
  const lake = inMere(x, z, 1.15) ? MERE.level : 0;
  const above = h - lake;
  out.copy(C.grass).lerp(C.meadow, smoothstep(0.3, 0.6, m));
  out.lerp(C.dry, smoothstep(0.48, 0.24, m) * 0.75);
  out.lerp(C.forest, smoothstep(0.52, 0.76, m) * 0.8);
  out.lerp(C.highland, smoothstep(36, 58, h) * 0.8);
  out.lerp(C.heather, smoothstep(40, 56, h) * smoothstep(0.05, 0.35, nDetail.noise(x * 0.025, z * 0.025)) * 0.55);
  out.lerp(C.snow, smoothstep(58, 72, h + nDetail.noise(x * 0.06, z * 0.06) * 6));
  const canyon = canyonInfluence(x, z);
  if (canyon > 0) out.lerp(C.canyonFloor, canyon * 0.7);

  const rockAmt = smoothstep(0.24, 0.48, slope) * smoothstep(0.6, 2.6, above);
  out.lerp(h > 44 ? C.rockDark : C.rock, rockAmt * (1 - canyon));
  if (canyon > 0) {
    const band = Math.sin(h * 1.55 + nDetail.noise(x * 0.03, z * 0.03) * 2.2);
    strata.copy(C.strataA).lerp(band > 0 ? C.strataC : C.strataB, Math.abs(band) * 0.8);
    out.lerp(strata, canyon * smoothstep(0.08, 0.35, slope));
  }
  // beaches: dry sand, a wet line, then the seabed
  const beach = lake ? 1.0 : 3.4;
  out.lerp(C.sand, 1 - smoothstep(beach * 0.55, beach * 1.15, above));
  out.lerp(C.wetSand, 1 - smoothstep(0.1, 0.9, above));
  out.lerp(C.seabed, smoothstep(-0.8, -6, above) * 0.9);

  const rd = roadDistance(x, z);
  if (rd < 7 && above > 0.8 && !inCanyonGap(x, z)) {
    out.lerp(C.roadEdge, (1 - smoothstep(4.0, 6.6, rd)) * 0.7);
    out.lerp(C.road, 1 - smoothstep(2.6, 4.2, rd));
  }
  const v = nDetail.noise(x * 0.05, z * 0.05) * 0.045 + nDetail.noise(x * 0.3, z * 0.3) * 0.025;
  return out.offsetHSL(0, 0, v);
}

// Hollows read a little darker and crests lighter: cheap baked ambient occlusion.
function cavity(i, j) {
  const at = (a, b) => heights[clamp(b, 0, GRID_CELLS) * STRIDE + clamp(a, 0, GRID_CELLS)];
  const ring = (at(i - 3, j) + at(i + 3, j) + at(i, j - 3) + at(i, j + 3)) / 4;
  return clamp(1 - (ring - at(i, j)) * 0.07, 0.62, 1.14);
}

// Splat weights for the photographic detail layers: grass, dirt road, sand, rock.
function splatWeights(x, z, h, slope, out, o) {
  const above = h - (inMere(x, z, 1.15) ? MERE.level : 0);
  const sand = 1 - smoothstep(1.4, inMere(x, z, 1.15) ? 1.8 : 4.0, above);
  const canyon = canyonInfluence(x, z);
  let rock = smoothstep(0.2 - canyon * 0.12, 0.46 - canyon * 0.16, slope) * (1 - sand * 0.6);
  rock = Math.max(rock, smoothstep(66, 80, h) * 0.6);
  const rd = roadDistance(x, z);
  let dirt = rd < 7 && above > 0.8 && !inCanyonGap(x, z) ? 1 - smoothstep(3.0, 6.0, rd) : 0;
  dirt = Math.max(dirt * (1 - sand * 0.7), canyon * 0.6 * (1 - rock));
  const grass = Math.max(0, 1 - sand - rock - dirt);
  const sum = grass + dirt + sand + rock || 1;
  out[o] = grass / sum; out[o + 1] = dirt / sum; out[o + 2] = sand / sum; out[o + 3] = rock / sum;
}

// Terrain is split into frustum-culled chunks that share a single set of vertex buffers.
export function buildTerrain(material) {
  const count = STRIDE * STRIDE;
  const pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3);
  const col = new Float32Array(count * 3), splat = new Float32Array(count * 4);
  const tmp = new THREE.Color(), n = new THREE.Vector3();
  for (let j = 0; j <= GRID_CELLS; j++) for (let i = 0; i <= GRID_CELLS; i++) {
    const o = j * STRIDE + i;
    const x = i * GRID_STEP - WORLD_HALF, z = j * GRID_STEP - WORLD_HALF, h = heights[o];
    pos[o * 3] = x; pos[o * 3 + 1] = h; pos[o * 3 + 2] = z;
    normalAt(x, z, GRID_STEP, n);
    nrm[o * 3] = n.x; nrm[o * 3 + 1] = n.y; nrm[o * 3 + 2] = n.z;
    terrainColor(x, z, h, 1 - n.y, tmp).multiplyScalar(cavity(i, j));
    col[o * 3] = tmp.r; col[o * 3 + 1] = tmp.g; col[o * 3 + 2] = tmp.b;
    splatWeights(x, z, h, 1 - n.y, splat, o * 4);
  }
  const attributes = {
    position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nrm, 3),
    color: new THREE.BufferAttribute(col, 3), splat: new THREE.BufferAttribute(splat, 4),
  };
  const group = new THREE.Group();
  group.name = 'terrain';
  const chunk = 40;
  for (let cj = 0; cj < GRID_CELLS; cj += chunk) for (let ci = 0; ci < GRID_CELLS; ci += chunk) {
    const index = [];
    let lo = Infinity, hi = -Infinity;
    for (let j = cj; j < cj + chunk; j++) for (let i = ci; i < ci + chunk; i++) {
      const a = j * STRIDE + i, b = a + STRIDE, c = b + 1, d = a + 1;
      index.push(a, b, d, b, c, d);
      lo = Math.min(lo, heights[a]); hi = Math.max(hi, heights[a]);
    }
    if (hi < -9) continue; // featureless deep seabed is hidden by the water
    const geo = new THREE.BufferGeometry();
    for (const [k, v] of Object.entries(attributes)) geo.setAttribute(k, v);
    geo.setIndex(index);
    const half = (chunk * GRID_STEP) / 2;
    const centre = new THREE.Vector3((ci * GRID_STEP - WORLD_HALF) + half, (lo + hi) / 2, (cj * GRID_STEP - WORLD_HALF) + half);
    geo.boundingSphere = new THREE.Sphere(centre, Math.hypot(half, half, (hi - lo) / 2) + 3);
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true;
    mesh.castShadow = hi > 30;
    group.add(mesh);
  }
  return group;
}

// Height map as a filterable texture, used by the water shader for depth tint and shoreline foam.
export function buildHeightTexture() {
  const data = new Uint16Array(heights.length);
  for (let i = 0; i < heights.length; i++) data[i] = THREE.DataUtils.toHalfFloat(heights[i]);
  const tex = new THREE.DataTexture(data, STRIDE, STRIDE, THREE.RedFormat, THREE.HalfFloatType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
