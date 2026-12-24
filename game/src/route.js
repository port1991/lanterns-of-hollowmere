// route.js — road-graph pathfinding for live route guidance: shortest path along
// the road network from the player to the active target, plus off-road lead-ins.
import { ROADS, landmarkById, LANDMARKS, roadDistance } from './terrain.js';

// Build a graph whose nodes are road polyline points; shared landmarks join roads.
const nodes = [];
const edges = [];
const keyIndex = new Map();
function nodeAt(x, z) {
  const k = x.toFixed(1) + ',' + z.toFixed(1);
  if (keyIndex.has(k)) return keyIndex.get(k);
  const i = nodes.length;
  nodes.push({ x, z });
  edges.push([]);
  keyIndex.set(k, i);
  return i;
}
for (const road of ROADS) {
  let prev = -1;
  for (const p of road.pts) {
    const i = nodeAt(p.x, p.z);
    if (prev >= 0 && prev !== i) {
      const d = Math.hypot(nodes[prev].x - nodes[i].x, nodes[prev].z - nodes[i].z);
      edges[prev].push([i, d]);
      edges[i].push([prev, d]);
    }
    prev = i;
  }
}

function nearestNode(x, z) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const d = (nodes[i].x - x) ** 2 + (nodes[i].z - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

function dijkstra(start, goal) {
  const dist = new Float64Array(nodes.length).fill(Infinity);
  const prev = new Int32Array(nodes.length).fill(-1);
  const done = new Uint8Array(nodes.length);
  dist[start] = 0;
  for (;;) {
    let u = -1, bd = Infinity;
    for (let i = 0; i < nodes.length; i++) if (!done[i] && dist[i] < bd) { bd = dist[i]; u = i; }
    if (u < 0 || u === goal) break;
    done[u] = 1;
    for (const [v, w] of edges[u]) if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; }
  }
  if (dist[goal] === Infinity) return null;
  const path = [];
  for (let u = goal; u !== -1; u = prev[u]) path.push(u);
  return path.reverse();
}

// Returns { points: [{x,z}], length } from (sx,sz) to target landmark (or point).
export function findRoute(sx, sz, tx, tz) {
  const direct = Math.hypot(tx - sx, tz - sz);
  const a = nearestNode(sx, sz);
  const b = nearestNode(tx, tz);
  const idx = dijkstra(a, b);
  const points = [{ x: sx, z: sz }];
  if (idx && direct > 60) {
    for (const i of idx) points.push({ x: nodes[i].x, z: nodes[i].z });
  }
  points.push({ x: tx, z: tz });
  // drop near-duplicates
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const p = points[i], q = out[out.length - 1];
    if (Math.hypot(p.x - q.x, p.z - q.z) > 2) out.push(p);
  }
  let length = 0;
  for (let i = 1; i < out.length; i++) length += Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z);
  return { points: out, length };
}

// Point at distance d along the route, and heading there.
export function pointAlong(route, d) {
  const pts = route.points;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    if (d <= seg) {
      const t = seg > 0 ? d / seg : 0;
      return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, z: pts[i - 1].z + (pts[i].z - pts[i - 1].z) * t,
        dx: (pts[i].x - pts[i - 1].x) / (seg || 1), dz: (pts[i].z - pts[i - 1].z) / (seg || 1) };
    }
    d -= seg;
  }
  const last = pts[pts.length - 1];
  return { x: last.x, z: last.z, dx: 0, dz: 1 };
}

// Remaining distance along route from the closest point to (x,z).
export function remainingDistance(route, x, z) {
  const pts = route.points;
  let best = Infinity, bestAlong = 0, acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1].x, az = pts[i - 1].z, bx = pts[i].x, bz = pts[i].z;
    const vx = bx - ax, vz = bz - az;
    const seg = Math.hypot(vx, vz) || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (seg * seg)));
    const px = ax + vx * t, pz = az + vz * t;
    const d = Math.hypot(px - x, pz - z);
    if (d < best) { best = d; bestAlong = acc + seg * t; }
    acc += seg;
  }
  return Math.max(0, route.length - bestAlong);
}

export { LANDMARKS, landmarkById, roadDistance };
