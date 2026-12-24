// colliders.js — solid things on the island. Circles and oriented boxes live in a coarse hash
// grid; bodies are circles that get pushed out along the shallowest direction.

const CELL = 16;
const grid = new Map();
const key = (i, j) => i * 4096 + j;

function insert(shape, reach) {
  const i0 = Math.floor((shape.x - reach) / CELL), i1 = Math.floor((shape.x + reach) / CELL);
  const j0 = Math.floor((shape.z - reach) / CELL), j1 = Math.floor((shape.z + reach) / CELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const k = key(i, j);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(shape);
  }
}

// `top` is the world height above which a body passes over the obstacle.
export function addCircle(x, z, r, top = Infinity) {
  insert({ x, z, r, top, box: false }, r);
}
export function addBox(x, z, halfW, halfD, yaw = 0, top = Infinity) {
  insert({ x, z, halfW, halfD, c: Math.cos(yaw), s: Math.sin(yaw), top, box: true }, Math.hypot(halfW, halfD));
}

const hit = { x: 0, z: 0, nx: 0, nz: 0, depth: 0 };

// Pushes the circle (x, z, radius) out of everything solid. Returns null when nothing was
// touched, otherwise a shared record with the corrected position and the last contact normal.
export function resolve(x, z, radius, y = 0) {
  const nearby = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
  if (!nearby) return null;
  let touched = false;
  hit.depth = 0;
  for (const s of nearby) {
    if (y > s.top) continue;
    let nx, nz, depth;
    if (s.box) {
      // rotate into the box frame (three.js yaw convention)
      const dx = x - s.x, dz = z - s.z;
      const lx = dx * s.c - dz * s.s, lz = dx * s.s + dz * s.c;
      const px = Math.max(-s.halfW, Math.min(s.halfW, lx)), pz = Math.max(-s.halfD, Math.min(s.halfD, lz));
      let ox = lx - px, oz = lz - pz;
      const d = Math.hypot(ox, oz);
      if (d > radius) continue;
      if (d > 1e-5) { ox /= d; oz /= d; depth = radius - d; }
      else {
        const ex = s.halfW - Math.abs(lx), ez = s.halfD - Math.abs(lz);
        if (ex < ez) { ox = Math.sign(lx) || 1; oz = 0; depth = ex + radius; }
        else { ox = 0; oz = Math.sign(lz) || 1; depth = ez + radius; }
      }
      nx = ox * s.c + oz * s.s; nz = -ox * s.s + oz * s.c;
    } else {
      const dx = x - s.x, dz = z - s.z;
      const d = Math.hypot(dx, dz);
      if (d >= radius + s.r) continue;
      nx = d > 1e-5 ? dx / d : 1; nz = d > 1e-5 ? dz / d : 0;
      depth = radius + s.r - d;
    }
    x += nx * depth; z += nz * depth;
    hit.nx = nx; hit.nz = nz; hit.depth = Math.max(hit.depth, depth);
    touched = true;
  }
  if (!touched) return null;
  hit.x = x; hit.z = z;
  return hit;
}
