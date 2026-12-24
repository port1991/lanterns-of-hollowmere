// landmarks.js — seven distinct landmarks of Hollowmere, each built from
// primitives with its own silhouette, palette and animated detail.
import * as THREE from 'three';
import { LANDMARKS, landmarkById, heightAt, BRIDGE, padHeights } from './terrain.js';
import { mulberry32 } from './noise.js';

const mat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.05, ...opts });

function box(w, h, d, m, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
function cyl(rt, rb, h, m, x = 0, y = 0, z = 0, seg = 16) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
function cone(r, h, m, x = 0, y = 0, z = 0, seg = 12) {
  const mesh = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

function roof(w, d, h, m) {
  // gable roof as a triangular prism
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(0, h); shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  const mesh = new THREE.Mesh(g, m);
  mesh.castShadow = true;
  return mesh;
}

function house(w, h, d, wallColor, roofColor, x, z, ry = 0) {
  const g = new THREE.Group();
  g.add(box(w, h, d, mat(wallColor), 0, h / 2, 0));
  const r = roof(w + 0.8, d + 0.8, h * 0.55, mat(roofColor));
  r.position.y = h;
  g.add(r);
  g.add(box(0.9, 1.7, 0.1, mat('#3b2a1c'), 0, 0.85, d / 2 + 0.05));
  const win = mat('#ffd98a', { emissive: '#ffb347', emissiveIntensity: 0.6 });
  g.add(box(0.8, 0.8, 0.1, win, -w / 3, h * 0.6, d / 2 + 0.05));
  g.add(box(0.8, 0.8, 0.1, win, w / 3, h * 0.6, d / 2 + 0.05));
  g.position.set(x, 0, z);
  g.rotation.y = ry;
  return g;
}

// ---------- Harbor Outpost ----------
function buildHarbor(base) {
  const g = new THREE.Group();
  g.add(house(9, 4.5, 7, '#d9c7a3', '#8e3b2f', -12, -6, 0.3));
  g.add(house(7, 4, 6, '#c9b48e', '#3f5d73', -2, -12, -0.2));
  g.add(house(6, 3.6, 5.5, '#e2d3b0', '#6b4a2c', 12, -8, 0.6));
  g.add(house(5, 3.2, 5, '#bfa77f', '#8e3b2f', 18, 2, 1.2));
  // warehouse
  const wh = house(12, 5, 8, '#9a8464', '#4b3b2a', -18, 6, 1.4);
  g.add(wh);
  // dock planks running south into the sea
  const plank = mat('#7a5a38');
  const dockZ0 = 14;
  for (let i = 0; i < 16; i++) g.add(box(5, 0.3, 1.6, plank, 2, 1.6 - base, dockZ0 + i * 1.7));
  for (let i = 0; i < 6; i++) {
    g.add(cyl(0.25, 0.3, 4, plank, -0.3, -0.2 - base, dockZ0 + i * 4.5, 6));
    g.add(cyl(0.25, 0.3, 4, plank, 4.3, -0.2 - base, dockZ0 + i * 4.5, 6));
  }
  // crane
  const iron = mat('#3a3f45', { metalness: 0.6, roughness: 0.5 });
  g.add(box(1, 12, 1, iron, 9, 6, 14));
  const arm = box(11, 0.7, 0.7, iron, 13, 11.6, 14);
  arm.rotation.z = 0.15;
  g.add(arm);
  g.add(cyl(0.05, 0.05, 5, iron, 17.5, 8.8, 14, 4));
  g.add(box(1.4, 1.2, 1.4, mat('#b5763a'), 17.5, 5.8, 14));
  // boats
  const hull = (color, x, z, ry) => {
    const b = new THREE.Group();
    b.add(box(2.2, 1, 6, mat(color), 0, 0.2, 0));
    const bow = cone(1.1, 2, mat(color), 0, 0.2, 3.6, 4);
    bow.rotation.x = Math.PI / 2; bow.rotation.y = Math.PI / 4;
    b.add(bow);
    b.add(cyl(0.08, 0.1, 6, mat('#5a3d26'), 0, 3.2, -0.5, 6));
    const sail = new THREE.Mesh(new THREE.ConeGeometry(1.8, 4.5, 3), mat('#f2ead8', { side: THREE.DoubleSide }));
    sail.position.set(0.6, 3.4, -0.5); sail.rotation.z = Math.PI; sail.scale.z = 0.1;
    b.add(sail);
    b.position.set(x, -base + 0.2, z);
    b.rotation.y = ry;
    b.userData.bob = Math.random() * 6;
    return b;
  };
  const boats = [hull('#b5432f', -4, 30, 0.2), hull('#2f5f8a', 8, 34, -0.3), hull('#d9a441', -9, 38, 0.5)];
  boats.forEach((b) => g.add(b));
  // barrels and crates
  const rnd = mulberry32(5);
  for (let i = 0; i < 10; i++) {
    const x = -6 + rnd() * 14, z = 4 + rnd() * 8;
    if (rnd() > 0.5) g.add(cyl(0.55, 0.6, 1.2, mat('#7d5530'), x, 0.6, z, 10));
    else g.add(box(1.1, 1.1, 1.1, mat('#a07a4a'), x, 0.55, z));
  }
  // signal brazier
  g.add(cyl(0.7, 0.9, 1.2, iron, 6, 0.6, 8, 8));
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.4, 8), new THREE.MeshBasicMaterial({ color: '#ffb347' }));
  flame.position.set(6, 1.9, 8);
  g.add(flame);
  g.userData.animate = (t) => {
    boats.forEach((b, i) => { b.position.y = -base + 0.2 + Math.sin(t * 1.3 + i) * 0.15; b.rotation.z = Math.sin(t + i) * 0.04; });
    flame.scale.setScalar(1 + Math.sin(t * 9) * 0.12);
  };
  return g;
}

// ---------- Tidewatch Lighthouse ----------
function buildLighthouse() {
  const g = new THREE.Group();
  const white = mat('#f1ece2'), red = mat('#b5372c');
  g.add(cyl(6.5, 7.5, 2, mat('#8d867c'), 0, 1, 0, 20));
  const bands = 7, bh = 3.6;
  for (let i = 0; i < bands; i++) {
    const rb = 4.2 - i * 0.22, rt = 4.2 - (i + 1) * 0.22;
    g.add(cyl(rt, rb, bh, i % 2 ? red : white, 0, 2 + bh * i + bh / 2, 0, 24));
  }
  const top = 2 + bh * bands;
  g.add(cyl(4.2, 3.6, 0.6, mat('#3a3f45'), 0, top + 0.3, 0, 24));
  // gallery railing
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    g.add(cyl(0.05, 0.05, 1.1, mat('#3a3f45'), Math.cos(a) * 4.0, top + 1.1, Math.sin(a) * 4.0, 4));
  }
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 3.4, 16), mat('#ffe9b0', { emissive: '#ffcf70', emissiveIntensity: 1.4, transparent: true, opacity: 0.85 }));
  glass.position.y = top + 2.3;
  g.add(glass);
  g.add(cone(3.0, 2.6, red, 0, top + 5.3, 0, 16));
  g.add(cyl(0.08, 0.08, 1.6, mat('#3a3f45'), 0, top + 7.2, 0, 6));
  // keeper cottage
  g.add(house(6, 3.2, 5, '#e6dcc6', '#7a3b2e', 11, 4, -0.4));
  // rotating light beam
  const beamMat = new THREE.MeshBasicMaterial({ color: '#fff1c0', transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const beamGeo = new THREE.ConeGeometry(7, 90, 20, 1, true);
  beamGeo.translate(0, -45, 0);
  beamGeo.rotateX(Math.PI / 2);
  const beam = new THREE.Mesh(beamGeo, beamMat);
  const pivot = new THREE.Group();
  pivot.position.y = top + 2.3;
  pivot.add(beam);
  const beam2 = beam.clone(); beam2.rotation.y = Math.PI;
  pivot.add(beam2);
  g.add(pivot);
  const lamp = new THREE.PointLight(0xffd58a, 40, 60, 1.6);
  lamp.position.y = top + 2.3;
  g.add(lamp);
  g.userData.animate = (t) => { pivot.rotation.y = t * 0.6; };
  return g;
}

// ---------- Sunken Stone Arch ----------
function buildArch(base) {
  const g = new THREE.Group();
  const stone = mat('#9b9186', { flatShading: true, roughness: 0.95 });
  const stoneDark = mat('#7d746a', { flatShading: true });
  const R = 17;
  const arch = new THREE.Mesh(new THREE.TorusGeometry(R, 3.4, 7, 28, Math.PI), stone);
  arch.position.y = -2;
  arch.castShadow = true; arch.receiveShadow = true;
  g.add(arch);
  // chunky blocks along the arch
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12) * Math.PI;
    const b = box(4.2, 3.2, 7.4, i % 2 ? stone : stoneDark, Math.cos(a) * R, -2 + Math.sin(a) * R, 0);
    b.rotation.z = a - Math.PI / 2;
    g.add(b);
  }
  // legs in the water
  g.add(box(8, 10, 9, stoneDark, -R, -6, 0));
  g.add(box(8, 10, 9, stoneDark, R, -6, 0));
  // fallen blocks
  const rnd = mulberry32(9);
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2, d = 10 + rnd() * 16;
    const b = box(2 + rnd() * 3, 1.5 + rnd() * 2, 2 + rnd() * 3, i % 2 ? stone : stoneDark, Math.cos(a) * d, -base + 0.2, Math.sin(a) * d * 0.7 + 6);
    b.rotation.set(rnd(), rnd() * 3, rnd());
    g.add(b);
  }
  // rune glow at the keystone
  const rune = new THREE.Mesh(new THREE.OctahedronGeometry(1.2), new THREE.MeshStandardMaterial({ color: '#7fffd4', emissive: '#3fe0b0', emissiveIntensity: 2 }));
  rune.position.set(0, R + 1.5, 0);
  g.add(rune);
  g.rotation.y = 0.5;
  g.userData.animate = (t) => { rune.rotation.y = t; rune.position.y = R + 1.5 + Math.sin(t * 1.5) * 0.4; };
  return g;
}

// ---------- Windmill Ridge ----------
function buildWindmill() {
  const g = new THREE.Group();
  const tower = cyl(3.2, 5.0, 14, mat('#e8dcc2'), 0, 7, 0, 18);
  g.add(tower);
  g.add(cyl(5.2, 5.4, 0.8, mat('#8d867c'), 0, 0.4, 0, 18));
  g.add(cone(4.2, 4.5, mat('#6b3e2a'), 0, 16.2, 0, 18));
  g.add(box(1.2, 2.2, 0.2, mat('#4a3322'), 0, 1.1, 5.0));
  const win = mat('#ffd98a', { emissive: '#ffb347', emissiveIntensity: 0.5 });
  g.add(box(0.9, 1.1, 0.2, win, 0, 7, 4.1));
  g.add(box(0.9, 1.1, 0.2, win, 0, 11, 3.6));
  // sails
  const hub = new THREE.Group();
  hub.position.set(0, 13.2, 4.2);
  const wood = mat('#5a3d26'), cloth = mat('#f3ead6', { side: THREE.DoubleSide });
  for (let i = 0; i < 4; i++) {
    const sail = new THREE.Group();
    sail.add(box(0.35, 11, 0.25, wood, 0, 5.5, 0));
    sail.add(box(2.2, 8.2, 0.08, cloth, 1.25, 6.2, 0.1));
    for (let k = 0; k < 6; k++) sail.add(box(2.2, 0.12, 0.12, wood, 1.25, 2.6 + k * 1.45, 0.12));
    sail.rotation.z = (i / 4) * Math.PI * 2;
    hub.add(sail);
  }
  hub.add(cyl(0.6, 0.6, 1.2, wood, 0, 0, 0.2, 10).rotateX(Math.PI / 2));
  g.add(hub);
  // smaller second mill and hay bales
  const hay = mat('#d8b85a');
  for (let i = 0; i < 6; i++) {
    const b = cyl(1.1, 1.1, 1.6, hay, -12 + i * 2.4, 1.1, 12 + (i % 2) * 2, 12);
    b.rotation.z = Math.PI / 2;
    g.add(b);
  }
  g.add(house(5, 3, 4.5, '#d6c4a0', '#6b3e2a', 12, 8, -0.6));
  // fence
  const post = mat('#6b4a2c');
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    g.add(box(0.2, 1.2, 0.2, post, Math.cos(a) * 22, 0.6, Math.sin(a) * 22));
  }
  g.userData.animate = (t) => { hub.rotation.z = t * 0.5; };
  return g;
}

// ---------- Solar Relay Tower ----------
function buildRelay() {
  const g = new THREE.Group();
  const steel = mat('#b9c2c9', { metalness: 0.7, roughness: 0.35 });
  const dark = mat('#39424a', { metalness: 0.5, roughness: 0.5 });
  const H = 34;
  // lattice legs
  for (let i = 0; i < 4; i++) {
    const sx = i < 2 ? -1 : 1, sz = i % 2 ? -1 : 1;
    const leg = box(0.5, H, 0.5, steel, sx * 3.2, H / 2, sz * 3.2);
    leg.rotation.z = -sx * 0.06; leg.rotation.x = sz * 0.06;
    g.add(leg);
  }
  for (let k = 1; k <= 8; k++) {
    const y = (k / 9) * H;
    const w = 7.2 - y * 0.1;
    g.add(box(w, 0.25, 0.25, steel, 0, y, w / 2));
    g.add(box(w, 0.25, 0.25, steel, 0, y, -w / 2));
    g.add(box(0.25, 0.25, w, steel, w / 2, y, 0));
    g.add(box(0.25, 0.25, w, steel, -w / 2, y, 0));
  }
  // dish
  const dish = new THREE.Mesh(new THREE.SphereGeometry(4.2, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.32), mat('#e8edf0', { metalness: 0.4, roughness: 0.3, side: THREE.DoubleSide }));
  dish.rotation.x = Math.PI * 0.62;
  const dishPivot = new THREE.Group();
  dishPivot.position.y = H + 2;
  dish.position.set(0, 0, 0);
  dishPivot.add(dish);
  g.add(dishPivot);
  g.add(cyl(0.8, 1.2, 3, dark, 0, H + 1, 0, 10));
  // blinking beacon
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 8), new THREE.MeshStandardMaterial({ color: '#ff4040', emissive: '#ff2020', emissiveIntensity: 2 }));
  beacon.position.y = H + 6.2;
  g.add(beacon);
  g.add(cyl(0.15, 0.15, 4, steel, 0, H + 4, 0, 6));
  // solar panel arrays
  const panel = mat('#1d3d6e', { metalness: 0.6, roughness: 0.25 });
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
    const p = box(4.2, 0.15, 2.6, panel, -12 + c * 4.8, 2.2, 10 + r * 4.2);
    p.rotation.x = -0.55;
    g.add(p);
    g.add(box(0.2, 2, 0.2, dark, -12 + c * 4.8, 1, 10 + r * 4.2));
  }
  // control hut
  g.add(box(5, 3, 4, mat('#cfd6da'), -10, 1.5, -8));
  g.add(box(5.4, 0.3, 4.4, dark, -10, 3.1, -8));
  // energy ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(5.5, 0.18, 8, 48), new THREE.MeshBasicMaterial({ color: '#6fe3ff', transparent: true, opacity: 0.8 }));
  ring.position.y = H * 0.62;
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  g.userData.animate = (t) => {
    dishPivot.rotation.y = Math.sin(t * 0.2) * 0.8;
    beacon.material.emissiveIntensity = (Math.sin(t * 4) > 0.2) ? 3 : 0.2;
    ring.rotation.z = t * 0.7;
  };
  return g;
}

// ---------- Canyon Suspension Bridge ----------
function buildBridge() {
  const g = new THREE.Group();
  const wood = mat('#8a6239'), rope = mat('#3b3026'), stone = mat('#8d8278');
  const x0 = BRIDGE.x0, x1 = BRIDGE.x1, len = x1 - x0;
  const y = BRIDGE.y;
  // deck planks
  for (let i = 0; i <= len / 1.2; i++) g.add(box(1.0, 0.35, BRIDGE.halfWidth * 2, wood, x0 + i * 1.2, y - 0.18, BRIDGE.z));
  // towers at each end
  const towerH = 16;
  for (const tx of [x0 + 2, x1 - 2]) {
    for (const s of [-1, 1]) {
      g.add(box(1.6, towerH, 1.6, stone, tx, y + towerH / 2 - 1, BRIDGE.z + s * (BRIDGE.halfWidth + 0.6)));
    }
    g.add(box(2.2, 1.4, BRIDGE.halfWidth * 2 + 3, stone, tx, y + towerH - 1, BRIDGE.z));
  }
  // main cables as catenary curves + suspenders + railings
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const sag = Math.cosh((t - 0.5) * 3) - 1;
      const cy = y + towerH - 2 - (Math.cosh(1.5) - 1 - sag) * 2.4;
      pts.push(new THREE.Vector3(x0 + 2 + t * (len - 4), cy, BRIDGE.z + s * (BRIDGE.halfWidth + 0.4)));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.18, 6), rope);
    cable.castShadow = true;
    g.add(cable);
    for (let i = 2; i < 40; i += 2) {
      const p = pts[i];
      const hgt = p.y - y;
      g.add(cyl(0.05, 0.05, hgt, rope, p.x, y + hgt / 2, p.z, 4));
    }
    // handrail rope
    const rail = box(len, 0.12, 0.12, rope, (x0 + x1) / 2, y + 1.2, BRIDGE.z + s * (BRIDGE.halfWidth + 0.2));
    g.add(rail);
    for (let i = 0; i <= len / 4; i++) g.add(box(0.18, 1.3, 0.18, wood, x0 + i * 4, y + 0.6, BRIDGE.z + s * (BRIDGE.halfWidth + 0.2)));
  }
  // anchor blocks
  for (const tx of [x0 - 4, x1 + 4]) for (const s of [-1, 1]) g.add(box(3, 2.2, 2.4, stone, tx, y - 0.4, BRIDGE.z + s * (BRIDGE.halfWidth + 0.8)));
  // banners on towers
  const flagMat = mat('#d9532b', { side: THREE.DoubleSide });
  for (const tx of [x0 + 2, x1 - 2]) {
    const f = box(0.05, 1.4, 2.6, flagMat, tx, y + towerH + 0.4, BRIDGE.z + 1.4);
    g.add(f);
    g.add(cyl(0.08, 0.08, 2.4, rope, tx, y + towerH + 0.6, BRIDGE.z, 5));
  }
  g.userData.animate = () => {};
  return g;
}

// ---------- Hollowmere Standing Stones (on an islet in the mere) ----------
function buildStones() {
  const g = new THREE.Group();
  const stone = mat('#8f8a80', { flatShading: true, roughness: 0.95 });
  const moss = mat('#5f7a45', { flatShading: true });
  // islet
  const islet = cyl(13, 16, 3.2, moss, 0, -0.6 + 0.0, 0, 18);
  g.add(islet);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const h = 5 + (i % 3) * 1.2;
    const s = box(1.8, h, 1.2, stone, Math.cos(a) * 9, 1.0 + h / 2, Math.sin(a) * 9);
    s.rotation.y = -a;
    s.rotation.z = Math.sin(i * 2.3) * 0.06;
    g.add(s);
    if (i % 3 === 0) {
      const j = (i + 1) % 9, b = (j / 9) * Math.PI * 2;
      const mx = (Math.cos(a) + Math.cos(b)) * 4.5, mz = (Math.sin(a) + Math.sin(b)) * 4.5;
      const lintel = box(6.4, 1.2, 1.6, stone, mx, 1.0 + h + 0.5, mz);
      lintel.rotation.y = -(a + b) / 2 + Math.PI / 2;
      g.add(lintel);
    }
  }
  // central monolith and floating crystal
  g.add(box(2.4, 8, 2.0, stone, 0, 5, 0));
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.6, 0), new THREE.MeshStandardMaterial({ color: '#b48cff', emissive: '#8a5cff', emissiveIntensity: 1.8, roughness: 0.2 }));
  crystal.position.y = 11.5;
  g.add(crystal);
  const glow = new THREE.PointLight(0xa98cff, 30, 40, 1.5);
  glow.position.y = 11.5;
  g.add(glow);
  // causeway from the south shore to the islet
  const plank = mat('#7a5a38');
  g.userData.animate = (t) => { crystal.rotation.y = t * 0.8; crystal.position.y = 11.5 + Math.sin(t * 1.2) * 0.5; };
  g.userData.causeway = plank;
  return g;
}

export function buildLandmarks(scene) {
  const built = {};
  const animated = [];
  for (const l of LANDMARKS) {
    const base = l.id === 'bridge' ? 0 : heightAt(l.x, l.z);
    let g;
    switch (l.kind) {
      case 'harbor': g = buildHarbor(base); break;
      case 'lighthouse': g = buildLighthouse(); break;
      case 'arch': g = buildArch(base); break;
      case 'windmill': g = buildWindmill(); break;
      case 'relay': g = buildRelay(); break;
      case 'bridge': g = buildBridge(); break;
      case 'stones': g = buildStones(); break;
      default: g = new THREE.Group();
    }
    if (l.id === 'bridge') g.position.set(0, 0, 0);
    else if (l.id === 'stones') g.position.set(l.x, 0.6, l.z);
    else g.position.set(l.x, base, l.z);
    g.name = 'landmark-' + l.id;
    scene.add(g);
    built[l.id] = g;
    if (g.userData.animate) animated.push(g.userData.animate);
  }
  // causeway planks to the standing stones islet (south side)
  const st = landmarkById('stones');
  const plank = mat('#7a5a38');
  for (let i = 0; i < 22; i++) {
    const z = st.z + 12 + i * 2.0;
    if (z > st.z + 54) break;
    const p = box(3.2, 0.3, 1.8, plank, st.x, 1.0, z);
    scene.add(p);
  }
  return { built, update(t) { for (const fn of animated) fn(t); } };
}

// Walkable causeway check for the standing stones.
export function onCauseway(x, z) {
  const st = landmarkById('stones');
  return Math.abs(x - st.x) < 1.8 && z > st.z + 10 && z < st.z + 56;
}
export function onIslet(x, z) {
  const st = landmarkById('stones');
  return Math.hypot(x - st.x, z - st.z) < 14;
}
