// shared.js — pieces several landmarks use: carved glowing runes, energy veils, fire bowls, boats.
import * as THREE from 'three';
import { Builder } from '../kit.js';

// Eight invented glyphs, drawn as strokes on a 0..1 grid.
const GLYPHS = [
  [[0.5, 0.1, 0.5, 0.9], [0.5, 0.3, 0.2, 0.55], [0.5, 0.3, 0.8, 0.55]],
  [[0.25, 0.1, 0.25, 0.9], [0.25, 0.15, 0.75, 0.4], [0.75, 0.4, 0.25, 0.6]],
  [[0.2, 0.15, 0.8, 0.85], [0.8, 0.15, 0.2, 0.85], [0.5, 0.05, 0.5, 0.3]],
  [[0.5, 0.1, 0.15, 0.5], [0.15, 0.5, 0.5, 0.9], [0.5, 0.9, 0.85, 0.5], [0.85, 0.5, 0.5, 0.1], [0.5, 0.35, 0.5, 0.65]],
  [[0.3, 0.1, 0.3, 0.9], [0.7, 0.1, 0.7, 0.9], [0.3, 0.35, 0.7, 0.65]],
  [[0.2, 0.9, 0.5, 0.1], [0.5, 0.1, 0.8, 0.9], [0.32, 0.6, 0.68, 0.6]],
  [[0.5, 0.1, 0.5, 0.9], [0.2, 0.25, 0.8, 0.25], [0.25, 0.75, 0.75, 0.75]],
  [[0.3, 0.1, 0.7, 0.35], [0.7, 0.35, 0.3, 0.6], [0.3, 0.6, 0.7, 0.9]],
];

let runeTexture = null;
function runeAtlas() {
  if (runeTexture) return runeTexture;
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.lineCap = 'round';
  GLYPHS.forEach((glyph, i) => {
    for (const [width, alpha, blur] of [[15, 0.5, 14], [9, 1, 4]]) {
      ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
      ctx.shadowColor = '#fff'; ctx.shadowBlur = blur; ctx.lineWidth = width;
      for (const [x0, y0, x1, y1] of glyph) {
        ctx.beginPath();
        ctx.moveTo(i * 128 + 24 + x0 * 80, 20 + y0 * 88);
        ctx.lineTo(i * 128 + 24 + x1 * 80, 20 + y1 * 88);
        ctx.stroke();
      }
    }
  });
  runeTexture = new THREE.CanvasTexture(c);
  runeTexture.colorSpace = THREE.SRGBColorSpace;
  return runeTexture;
}

// A set of runes sharing one material, so they can be faded together with `setLevel`.
export class RuneSet {
  constructor(color) {
    this.material = new THREE.MeshBasicMaterial({
      map: runeAtlas(), color, transparent: true, opacity: 0.2, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    });
    this.group = new THREE.Group();
    this.count = 0;
  }
  add(x, y, z, size, yaw = 0, roll = 0, pitch = 0) {
    const g = new THREE.PlaneGeometry(size, size);
    const uv = g.attributes.uv, glyph = this.count++ % 8;
    for (let i = 0; i < 4; i++) uv.setX(i, (uv.getX(i) + glyph) / 8);
    const m = new THREE.Mesh(g, this.material);
    m.position.set(x, y, z);
    m.rotation.set(pitch, yaw, roll, 'YXZ');
    m.renderOrder = 7;
    this.group.add(m);
  }
  setLevel(level, time) {
    this.material.opacity = 0.14 + level * (0.78 + 0.16 * Math.sin(time * 1.8));
  }
}

// Shimmering curtain of light, used inside the arch and the relay ring.
export function veilMaterial(colorA, colorB) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uLevel: { value: 0 },
      uA: { value: new THREE.Color().setStyle(colorA, THREE.LinearSRGBColorSpace) },
      uB: { value: new THREE.Color().setStyle(colorB, THREE.LinearSRGBColorSpace) },
    },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uTime; uniform float uLevel; uniform vec3 uA; uniform vec3 uB;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float swirl = sin(p.x * 9.0 + sin(p.y * 5.0 + uTime) * 2.0 + uTime * 0.7) * 0.5 + 0.5;
        float streak = sin(p.y * 14.0 - uTime * 2.2 + sin(p.x * 6.0) * 2.0) * 0.5 + 0.5;
        float a = (0.12 + 0.3 * swirl * streak + 0.35 * smoothstep(0.7, 1.0, r)) * smoothstep(1.02, 0.96, r);
        gl_FragColor = vec4(mix(uA, uB, swirl), a * uLevel);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
  });
}

// Stone-footed iron fire bowl. The returned fire can be dimmed through `level`.
export function fireBowl(b, ctx, x, y, z, scale = 1) {
  const s = scale;
  b.cyl('stone', 0.75 * s, 0.95 * s, 0.5 * s, x, y + 0.25 * s, z, 10);
  b.cyl('iron', 0.14 * s, 0.2 * s, 0.7 * s, x, y + 0.8 * s, z, 8);
  b.cyl('iron', 0.85 * s, 0.4 * s, 0.5 * s, x, y + 1.35 * s, z, 12);
  b.torus('brass', 0.85 * s, 0.05 * s, x, y + 1.6 * s, z, Math.PI / 2, 0, 0, 18);
  for (let i = 0; i < 5; i++) b.cyl('dark', 0.08 * s, 0.1 * s, 0.9 * s, x + Math.cos(i * 1.26) * 0.25 * s, y + 1.7 * s, z + Math.sin(i * 1.26) * 0.25 * s, 5, 0.5 * Math.sin(i), 0, 0.5 * Math.cos(i));
  const p = b.world(x, y + 1.9 * s, z);
  const fire = { x: p.x, y: p.y, z: p.z, scale: s, level: 0, timer: 0 };
  ctx.fires.push(fire);
  fire.glow = ctx.glow.add(p.x, p.y + 0.3, p.z, '#ff9a3c', { size: 6.5 * s, strength: 0.95, flicker: 0.22, light: 1.5 });
  fire.glow.level = 0;
  return fire;
}

// Lofted boat hull: width and sheer follow smooth curves from stern to stem.
function hullGeometry(length, width, height) {
  const rings = 14, ribs = 8, pos = [], index = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const w = width * 0.5 * Math.pow(Math.sin(Math.min(1, 0.28 + t * 0.72 * 1.0) * Math.PI), 0.62) + 0.02;
    const sheer = height * (1 + 0.55 * Math.pow(Math.abs(t - 0.42) * 1.6, 2));
    const keel = 0.35 * Math.pow(t, 5) * height;
    for (let j = 0; j <= ribs; j++) {
      const a = (j / ribs) * Math.PI - Math.PI / 2;
      const side = Math.sin(a), up = 1 - Math.pow(Math.cos(a), 1.6);
      pos.push(side * w, keel + up * (sheer - keel), (t - 0.5) * length);
    }
  }
  const row = ribs + 1;
  for (let i = 0; i < rings; i++) for (let j = 0; j < ribs; j++) {
    const a = i * row + j;
    index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function sailGeometry(foot, hoist, belly) {
  const n = 8, pos = [], uv = [], index = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
    const v = i / n, u = (j / n) * (1 - v * 0.94);
    pos.push(Math.sin(u * Math.PI) * Math.sin(v * Math.PI * 0.8 + 0.3) * belly, v * hoist, -u * foot);
    uv.push(u, v);
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const a = i * (n + 1) + j;
    index.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function sailboat(lib, { length = 7, color = 'red', stripe = 'white', sails = true, seed = 1 }) {
  const b = new Builder(lib, new THREE.Vector3(), seed);
  const width = length * 0.36, height = length * 0.17;
  const hullMaterial = lib.get(color);
  hullMaterial.side = THREE.DoubleSide;
  b.add(color, hullGeometry(length, width, height), 0, -height * 0.45, 0);
  const deckY = height * 0.32;
  // the sole and thwarts narrow with the hull so no plank pokes through the bow
  b.box('planks', width * 0.7, 0.08, length * 0.47, 0, deckY, -length * 0.135);
  b.box('planks', width * 0.48, 0.08, length * 0.16, 0, deckY, length * 0.18);
  for (const [z, w] of [[-0.28, 0.84], [0.02, 0.8], [0.24, 0.54]]) b.box('timber', width * w, 0.1, 0.34, 0, deckY + 0.28, z * length);
  for (const s of [-1, 1]) b.strut(stripe, [s * width * 0.47, height * 0.62, -length * 0.3], [s * width * 0.45, height * 0.62, length * 0.16], 0.07, 5);
  b.box('timber', 0.1, height * 1.1, 0.45, 0, height * 0.05, -length * 0.5);
  if (sails) {
    const mast = length * 1.05, mz = length * 0.1;
    b.cyl('timber', 0.07, 0.11, mast, 0, mast / 2, mz, 8);
    b.strut('timber', [0, deckY + 0.9, mz], [0.25, deckY + 1.0, mz - length * 0.55], 0.06, 6);
    b.add('canvas', sailGeometry(length * 0.54, mast * 0.76, 0.55), 0.05, deckY + 1.05, mz - 0.1);
    b.add('canvas', sailGeometry(length * 0.36, mast * 0.62, -0.35), 0, deckY + 0.7, mz + 0.15, 0, Math.PI, 0);
    b.rope('rope', [0, mast * 0.98, mz], [0, height * 0.7, length * 0.5], 0.05, 0.02, 4);
    b.rope('rope', [0, mast * 0.98, mz], [0, height * 0.5, -length * 0.48], 0.1, 0.02, 4);
    b.box('banner', 0.03, 0.28, 0.7, 0, mast + 0.05, mz - 0.38);
  } else {
    for (const s of [-1, 1]) b.strut('planks', [s * 0.3, deckY + 0.4, -length * 0.3], [s * 0.5, deckY + 0.45, length * 0.3], 0.05, 5);
  }
  return b.build('boat');
}
