// geo.js — geometry helpers: merge many small parts into one draw call, paint vertex colours,
// and lay out UVs in world units so textures keep the same scale on every surface.
import * as THREE from 'three';

export const flat = (g) => (g.index ? g.toNonIndexed() : g);

// Fill a constant colour attribute (THREE.Color or CSS string).
export function paint(geo, color) {
  const c = color.isColor ? color : new THREE.Color(color);
  const n = geo.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

// Vertical colour ramp between two colours, handy for grass blades and tree crowns.
export function paintRamp(geo, low, high, y0, y1) {
  const a = new THREE.Color(low), b = new THREE.Color(high), c = new THREE.Color();
  const p = geo.attributes.position;
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0)));
    c.copy(a).lerp(b, t).toArray(out, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return geo;
}

export function mergeGeometries(list) {
  const parts = list.map(flat);
  let total = 0;
  for (const g of parts) total += g.attributes.position.count;
  const layout = { position: 3, normal: 3, uv: 2 };
  if (parts.some((g) => g.attributes.color)) layout.color = 3;
  const out = new THREE.BufferGeometry();
  for (const [name, size] of Object.entries(layout)) {
    const data = new Float32Array(total * size);
    if (name === 'color') data.fill(1);
    let offset = 0;
    for (const g of parts) {
      if (name === 'normal' && !g.attributes.normal) g.computeVertexNormals();
      const src = g.attributes[name];
      if (src) data.set(src.array.subarray(0, src.count * size), offset * size);
      offset += g.attributes.position.count;
    }
    out.setAttribute(name, new THREE.BufferAttribute(data, size));
  }
  return out;
}

// Box-project UVs in metres: each triangle uses the two axes its normal faces least.
export function worldUVs(geo, metresPerTile = 2.5) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay > ax && ay > az) { u = p.getX(i); v = p.getZ(i); }
    else if (ax > az) { u = p.getZ(i); v = p.getY(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, u / metresPerTile, v / metresPerTile);
  }
  return geo;
}
