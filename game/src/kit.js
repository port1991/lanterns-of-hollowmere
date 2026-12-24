// kit.js — a small construction kit for the landmarks. Parts are added through a transform stack,
// tinted slightly at random, UV-mapped in metres and finally merged into one mesh per material,
// so a harbour of several hundred pieces costs about twenty draw calls.
import * as THREE from 'three';
import { flat, mergeGeometries, worldUVs } from './geo.js';
import { mulberry32 } from './noise.js';
import { addBox, addCircle } from './colliders.js';

const UP = new THREE.Vector3(0, 1, 0);

export class Builder {
  // origin: world position that local (0, 0, 0) maps to, used for colliders and glows
  constructor(library, origin, seed = 1) {
    this.lib = library;
    this.origin = origin;
    this.rnd = mulberry32(seed);
    this.buckets = new Map();
    this.stack = [new THREE.Matrix4()];
    this.jitter = 0.1;
  }
  get top() { return this.stack[this.stack.length - 1]; }

  // Run `fn` with a nested transform.
  at(x, y, z, yaw, fn) {
    const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
    this.stack.push(this.top.clone().multiply(m));
    fn();
    this.stack.pop();
  }
  // Local point to world point.
  world(x, y, z) { return new THREE.Vector3(x, y, z).applyMatrix4(this.top).add(this.origin); }
  get yaw() { const e = this.top.elements; return Math.atan2(e[8], e[0]); }

  add(material, geometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const g = flat(geometry);
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
    g.applyMatrix4(m.premultiply(this.top));
    const n = g.attributes.position.count;
    if (!g.attributes.color) {
      const shade = 1 + (this.rnd() - 0.5) * 2 * this.jitter;
      const warm = (this.rnd() - 0.5) * this.jitter * 0.4;
      const c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { c[i * 3] = shade + warm; c[i * 3 + 1] = shade; c[i * 3 + 2] = shade - warm; }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    if (!this.buckets.has(material)) this.buckets.set(material, []);
    this.buckets.get(material).push(g);
    return this;
  }
  box(material, w, h, d, x, y, z, rx, ry, rz) {
    const g = worldUVs(flat(new THREE.BoxGeometry(w, h, d)));
    // random UV offset keeps neighbouring planks from showing the same knots
    const uv = g.attributes.uv, du = this.rnd(), dv = this.rnd();
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + du, uv.getY(i) + dv);
    return this.add(material, g, x, y, z, rx, ry, rz);
  }
  cyl(material, rTop, rBottom, h, x, y, z, segments = 12, rx, ry, rz) {
    const g = flat(new THREE.CylinderGeometry(rTop, rBottom, h, segments));
    const uv = g.attributes.uv, around = (Math.PI * (rTop + rBottom)) / 2.5;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * around, (uv.getY(i) * h) / 2.5);
    return this.add(material, g, x, y, z, rx, ry, rz);
  }
  sphere(material, r, x, y, z, detail = 12) {
    return this.add(material, new THREE.SphereGeometry(r, detail, Math.max(6, detail >> 1)), x, y, z);
  }
  torus(material, R, r, x, y, z, rx, ry, rz, segments = 24) {
    return this.add(material, new THREE.TorusGeometry(R, r, 6, segments), x, y, z, rx, ry, rz);
  }
  // Straight strut between two local points.
  strut(material, a, b, radius, sides = 5) {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
    const g = flat(new THREE.CylinderGeometry(radius, radius, from.distanceTo(to), sides));
    const q = new THREE.Quaternion().setFromUnitVectors(UP, to.clone().sub(from).normalize());
    g.applyQuaternion(q);
    const mid = from.lerp(to, 0.5);
    return this.add(material, g, mid.x, mid.y, mid.z);
  }
  // Rope sagging between two local points.
  rope(material, a, b, sag, radius = 0.05, segments = 12) {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), pts = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const p = from.clone().lerp(to, t);
      p.y -= sag * 4 * t * (1 - t);
      pts.push(p);
    }
    return this.add(material, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), segments, radius, 5));
  }
  // Irregular boulder. `hewn` below 1 squares it off into a slab, the way a mason would.
  rock(material, w, h, d, x, y, z, ry = 0, tilt = 0, hewn = 1) {
    const g = flat(new THREE.IcosahedronGeometry(0.5, hewn < 1 ? 3 : 1));
    const p = g.attributes.position, s = this.rnd() * 100;
    const square = (v) => Math.sign(v) * Math.abs(v * 2) ** hewn * 0.5;
    for (let i = 0; i < p.count; i++) {
      const px = square(p.getX(i)), py = square(p.getY(i)), pz = square(p.getZ(i));
      const k = 1 + 0.16 * Math.sin(px * 7 + s) * Math.sin(py * 6 + s * 2) + 0.1 * Math.sin(pz * 9 + s);
      p.setXYZ(i, px * k * w, py * k * h, pz * k * d);
    }
    g.computeVertexNormals();
    return this.add(material, worldUVs(g), x, y, z, tilt, ry, tilt * 0.6);
  }

  solidBox(x, z, halfW, halfD, yaw = 0, topY = Infinity) {
    const p = this.world(x, 0, z);
    addBox(p.x, p.z, halfW, halfD, this.yaw + yaw, topY === Infinity ? Infinity : p.y + topY);
  }
  solidCircle(x, z, r, topY = Infinity) {
    const p = this.world(x, 0, z);
    addCircle(p.x, p.z, r, topY === Infinity ? Infinity : p.y + topY);
  }

  build(name) {
    const group = new THREE.Group();
    group.name = name;
    group.position.copy(this.origin);
    for (const [material, parts] of this.buckets) {
      const mesh = new THREE.Mesh(mergeGeometries(parts), this.lib.get(material));
      mesh.castShadow = material !== 'glass' && material !== 'window';
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }
}

// ------------------------------------------------------------------ reusable props
export function barrel(b, x, z, y = 0) {
  const g = new THREE.LatheGeometry([[0, 0], [0.42, 0], [0.52, 0.3], [0.55, 0.6], [0.52, 0.9], [0.42, 1.2], [0, 1.2]].map(([r, h]) => new THREE.Vector2(r, h)), 12);
  b.add('timber', g, x, y, z);
  for (const h of [0.22, 0.98]) b.torus('iron', 0.505, 0.03, x, y + h, z, Math.PI / 2, 0, 0, 14);
  if (y === 0) b.solidCircle(x, z, 0.55, 1.2);
}

export function crate(b, x, z, size = 1.1, yaw = 0, y = 0) {
  b.at(x, y, z, yaw, () => {
    b.box('planks', size * 0.94, size * 0.94, size * 0.94, 0, size / 2, 0);
    const e = size / 2 - 0.05;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('timber', 0.1, size, 0.1, sx * e, size / 2, sz * e);
    for (const sy of [0.05, size - 0.05]) for (const s of [-1, 1]) {
      b.box('timber', size, 0.1, 0.1, 0, sy, s * e);
      b.box('timber', 0.1, 0.1, size, s * e, sy, 0);
    }
    if (y === 0) b.solidBox(0, 0, size / 2, size / 2, 0, size);
  });
}

export function fence(b, points, height = 1.05) {
  for (let i = 0; i < points.length; i++) {
    const [x, y, z] = points[i];
    b.box('timber', 0.16, height + 0.5, 0.16, x, y + height / 2 - 0.2, z, 0, b.rnd(), (b.rnd() - 0.5) * 0.08);
    if (i === 0) continue;
    const [px, py, pz] = points[i - 1];
    for (const h of [0.45, 0.85]) b.strut('planks', [px, py + h * height, pz], [x, y + h * height, z], 0.05, 4);
  }
}

// Hanging lantern: iron frame around a glowing core. Returns its world position.
export function lantern(b, x, y, z, scale = 1) {
  const s = scale;
  b.box('window', 0.22 * s, 0.32 * s, 0.22 * s, x, y, z);
  b.cyl('iron', 0.05 * s, 0.24 * s, 0.14 * s, x, y + 0.24 * s, z, 4, 0, Math.PI / 4, 0);
  b.box('iron', 0.32 * s, 0.05 * s, 0.32 * s, x, y - 0.19 * s, z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('iron', 0.035 * s, 0.4 * s, 0.035 * s, x + sx * 0.13 * s, y, z + sz * 0.13 * s);
  return b.world(x, y, z);
}

// Half-timbered cottage with pitched roof, chimney, shutters, flower boxes and a door lantern.
export function cottage(b, glow, { x, z, y = 0, yaw = 0, w = 7, h = 3.4, d = 6, wall = 'cream', roof = 'clay', chimney = true, sign = null }) {
  const out = { smoke: null };
  b.at(x, y, z, yaw, () => {
    const pitch = h * 0.72, over = 0.55;
    b.box('stone', w + 0.35, 1.6, d + 0.35, 0, -0.35, 0);
    b.box(wall, w, h, d, 0, h / 2 + 0.3, 0);
    const y0 = 0.4, y1 = h + 0.3;
    // timber frame
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('dark', 0.26, h, 0.26, sx * w / 2, y0 + h / 2, sz * d / 2);
    for (const s of [-1, 1]) {
      for (const yy of [y0 + 0.08, y1 - 0.1]) {
        b.box('dark', w, 0.2, 0.14, 0, yy, s * (d / 2 + 0.03));
        b.box('dark', 0.14, 0.2, d, s * (w / 2 + 0.03), yy, 0);
      }
      b.strut('dark', [s * w / 2, y0 + 0.1, d / 2 + 0.04], [s * (w / 2 - 1.0), y1 - 0.1, d / 2 + 0.04], 0.08, 4);
      b.strut('dark', [s * (w / 2 + 0.04), y0 + 0.1, -d / 2], [s * (w / 2 + 0.04), y1 - 0.1, -d / 2 + 1.4], 0.08, 4);
    }
    // gables
    const tri = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, pitch)]);
    const gable = flat(new THREE.ExtrudeGeometry(tri, { depth: d - 0.1, bevelEnabled: false }));
    b.add('planks', worldUVs(gable), 0, y1, -d / 2 + 0.05);
    // roof slabs, ridge and barge boards
    const run = w / 2 + over, slope = Math.atan2(pitch, w / 2), length = run / Math.cos(slope);
    for (const s of [-1, 1]) {
      const cx = s * run / 2, cy = y1 + pitch - Math.tan(slope) * run / 2 + 0.12;
      b.box(roof, length, 0.2, d + over * 2, cx, cy, 0, 0, 0, -s * slope);
      for (const e of [-1, 1]) b.box('dark', length, 0.26, 0.12, cx, cy, e * (d / 2 + over + 0.04), 0, 0, -s * slope);
    }
    b.cyl(roof, 0.2, 0.2, d + over * 2 + 0.1, 0, y1 + pitch + 0.16, 0, 8, Math.PI / 2, 0, 0);
    // door
    const front = d / 2 + 0.06;
    b.box('dark', 1.3, 2.35, 0.12, 0, y0 + 1.12, front);
    b.box('teal', 1.04, 2.1, 0.14, 0, y0 + 1.05, front + 0.03);
    b.sphere('brass', 0.06, 0.36, y0 + 1.0, front + 0.14, 8);
    b.box('stone', 1.7, 0.3, 0.8, 0, 0.12, front + 0.4);
    b.box(roof, 1.9, 0.1, 0.9, 0, y0 + 2.6, front + 0.35, 0.35);
    // windows on three sides
    const pane = (px, pz, ry) => b.at(px, y0 + h * 0.52, pz, ry, () => {
      b.box('window', 0.9, 1.0, 0.08, 0, 0, 0);
      b.box('dark', 1.1, 0.1, 0.16, 0, 0.55, 0.02); b.box('dark', 1.1, 0.1, 0.16, 0, -0.55, 0.02);
      for (const s of [-1, 0, 1]) b.box('dark', s ? 0.1 : 0.05, 1.1, 0.14, s * 0.5, 0, 0.02);
      b.box('dark', 0.9, 0.05, 0.12, 0, 0.08, 0.02);
      for (const s of [-1, 1]) b.box('teal', 0.42, 1.1, 0.07, s * 0.78, 0, 0.03, 0, s * -0.18, 0);
      b.box('timber', 1.1, 0.22, 0.28, 0, -0.74, 0.16);
      for (let i = 0; i < 6; i++) {
        b.sphere('leaf', 0.11, -0.45 + i * 0.18, -0.6, 0.18, 5);
        b.sphere(['petal', 'banner', '#f2c33c'][i % 3], 0.065, -0.45 + i * 0.18, -0.48 + (i % 2) * 0.05, 0.22, 5);
      }
    });
    pane(-w * 0.32, front - 0.02, 0); pane(w * 0.32, front - 0.02, 0);
    pane(w / 2 + 0.04, 0, Math.PI / 2); pane(-w / 2 - 0.04, 0, -Math.PI / 2);
    if (chimney) {
      const cx = w * 0.24, cz = -d * 0.2, topY = y1 + pitch + 0.9;
      b.box('stone', 0.9, pitch + 1.6, 0.9, cx, topY - (pitch + 1.6) / 2, cz);
      b.box('stone', 1.1, 0.2, 1.1, cx, topY, cz);
      for (const s of [-1, 1]) b.cyl('clay', 0.13, 0.16, 0.4, cx + s * 0.22, topY + 0.28, cz, 8);
      out.smoke = b.world(cx, topY + 0.5, cz);
    }
    if (sign) {
      b.box('iron', 0.06, 0.06, 1.1, w * 0.42, y1 - 0.2, front + 0.5);
      b.box('planks', 0.08, 0.7, 0.9, w * 0.42, y1 - 0.65, front + 0.6);
      b.box(sign, 0.1, 0.35, 0.35, w * 0.42, y1 - 0.65, front + 0.6, Math.PI / 4);
    }
    const p = lantern(b, 0.95, y0 + 2.0, front + 0.25);
    glow.add(p.x, p.y, p.z, '#ffb552', { size: 2.6, strength: 0.6, light: 0.6 });
    b.solidBox(0, 0, w / 2 + 0.15, d / 2 + 0.15);
  });
  return out;
}
