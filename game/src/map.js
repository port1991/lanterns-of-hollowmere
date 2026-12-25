// map.js — an illustrated chart of the island. The terrain is baked once into an ink-and-wash
// parchment map (hill shading, contours, coast lines, little trees and peaks); the rotating
// minimap and the full-screen chart both draw live markers on top of it.
import * as THREE from 'three';
import {
  CANYON, heightAt, inMere, LANDMARKS, MERE, moistureAt, BRIDGE, ROADS, roadDistance, terrainColor,
} from './terrain.js';
import { clamp, lerp, mulberry32, Noise2D, smoothstep } from './noise.js';

export const MAP_EXTENT = 560; // world units from the chart's centre to its edge
const INK = '#4a3220', RED = '#b23a24', GOLD = '#e2a83a', BLUE = '#2f86b5';
const SERIF = '"Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif';

export const worldToMap = (x, z, size) => [((x / MAP_EXTENT + 1) / 2) * size, ((z / MAP_EXTENT + 1) / 2) * size];
export const mapToWorld = (px, py, size) => [((px / size) * 2 - 1) * MAP_EXTENT, ((py / size) * 2 - 1) * MAP_EXTENT];

// ------------------------------------------------------------------ baking
export function bakeWorldMap(size = 1000) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size), data = img.data;
  const fibre = new Noise2D(303), wash = new THREE.Color();
  const step = (MAP_EXTENT * 2) / size;
  const h = new Float32Array(size * size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) h[j * size + i] = heightAt((i + 0.5) * step - MAP_EXTENT, (j + 0.5) * step - MAP_EXTENT);
  const level = (x, z) => (inMere(x, z, 1.12) ? MERE.level : 0);
  // land colour varies slowly, so it is sampled on a coarser lattice
  const block = 4, cols = Math.ceil(size / block) + 1, tint = new Float32Array(cols * cols * 3);
  for (let j = 0; j < cols; j++) for (let i = 0; i < cols; i++) {
    const x = i * block * step - MAP_EXTENT, z = j * block * step - MAP_EXTENT;
    terrainColor(x, z, Math.max(heightAt(x, z), 4.5), 0.05, wash).convertLinearToSRGB().toArray(tint, (j * cols + i) * 3);
  }
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const o = j * size + i, x = (i + 0.5) * step - MAP_EXTENT, z = (j + 0.5) * step - MAP_EXTENT;
    const here = h[o], right = h[o + (i < size - 1 ? 1 : 0)], down = h[o + (j < size - 1 ? size : 0)];
    const lake = level(x, z), above = here - lake;
    const grain = fibre.noise(i * 0.35, j * 0.05) * 4 + fibre.fbm(i * 0.012, j * 0.012, 3) * 16;
    let r = 236 + grain, g = 217 + grain, b = 178 + grain * 0.8;
    if (above < 0) {
      // sea: a pale wash with ripple lines that follow the shore
      const depth = smoothstep(0, 13, -above);
      r = lerp(r, 118, 0.35 + depth * 0.4); g = lerp(g, 160, 0.35 + depth * 0.4); b = lerp(b, 166, 0.4 + depth * 0.4);
      for (const line of [1.2, 3.2, 6.0, 9.5]) if ((-here - line) * (-right - line) < 0 || (-here - line) * (-down - line) < 0) { if (!lake) { r *= 0.84; g *= 0.89; b *= 0.93; } }
    } else {
      const ci = Math.min(cols - 1, Math.round(i / block)), cj = Math.min(cols - 1, Math.round(j / block)), c = (cj * cols + ci) * 3;
      const relief = clamp(1 + ((here - right) * 0.55 + (here - down) * 0.75) * -0.36, 0.62, 1.22);
      // a watered-down wash of the biome colour over the paper
      const k = 0.42;
      r = lerp(r, tint[c] * 255 * 1.2, k) * relief; g = lerp(g, tint[c + 1] * 255 * 1.08, k) * relief; b = lerp(b, tint[c + 2] * 255 * 1.2, k) * relief;
      // Topographic elevation contour lines: minor every 6m, bold index every 18m
      const maj = Math.floor(here / 18) !== Math.floor(right / 18) || Math.floor(here / 18) !== Math.floor(down / 18);
      const minC = Math.floor(here / 6) !== Math.floor(right / 6) || Math.floor(here / 6) !== Math.floor(down / 6);
      if (maj) { r *= 0.76; g *= 0.73; b *= 0.68; }
      else if (minC) { r *= 0.89; g *= 0.87; b *= 0.84; }
    }
    if (above * (right - lake) < 0 || above * (down - lake) < 0) { r = 74; g = 50; b = 34; }
    data[o * 4] = r; data[o * 4 + 1] = g; data[o * 4 + 2] = b; data[o * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  drawRoads(ctx, size);
  decorate(ctx, size);
  return canvas;
}

function drawRoads(ctx, size) {
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [width, colour, dash] of [[5.5, 'rgba(74,50,32,0.75)', []], [3, '#f0d9a4', []]]) {
    ctx.lineWidth = (width * size) / 1000; ctx.strokeStyle = colour; ctx.setLineDash(dash);
    for (const road of ROADS) {
      ctx.beginPath();
      road.pts.forEach((p, i) => { const [x, y] = worldToMap(p.x, p.z, size); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.stroke();
    }
  }
  // the bridge gets hatched planks
  ctx.lineWidth = 2; ctx.strokeStyle = INK;
  for (let z = BRIDGE.z0; z <= BRIDGE.z1; z += 7) { const [x, y] = worldToMap(BRIDGE.x, z, size); ctx.beginPath(); ctx.moveTo(x - 5, y); ctx.lineTo(x + 5, y); ctx.stroke(); }
  ctx.restore();
}

function decorate(ctx, size) {
  const rnd = mulberry32(12), k = size / 1000;
  const free = (x, z, r) => roadDistance(x, z) > r && !LANDMARKS.some((l) => Math.hypot(l.x - x, l.z + 18 - z) < 62);
  const marks = [];
  for (let tries = 0; tries < 5200 && marks.length < 400; tries++) {
    const x = (rnd() * 2 - 1) * 480, z = (rnd() * 2 - 1) * 480, h = heightAt(x, z);
    if (h < 5 || inMere(x, z, 1.4) || !free(x, z, 15) || (x > CANYON.x0 - 30 && Math.abs(z - CANYON.z) < 50)) continue;
    const kind = h > 55 ? 'peak' : z < -120 || h > 34 ? 'pine' : moistureAt(x, z) > 0.47 ? 'tree' : 'tuft';
    const room = kind === 'peak' ? 34 : kind === 'tuft' ? 26 : 17;
    if (marks.some((m) => Math.hypot(m.x - x, m.z - z) < room)) continue;
    marks.push({ x, z, kind, s: 0.85 + rnd() * 0.4 });
  }
  marks.sort((a, b) => a.z - b.z);
  ctx.save();
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(66,44,28,0.85)';
  for (const m of marks) {
    const [x, y] = worldToMap(m.x, m.z, size), s = 8.5 * m.s * k;
    ctx.lineWidth = 1.25 * k;
    ctx.beginPath();
    if (m.kind === 'peak') {
      ctx.moveTo(x - s * 1.7, y + s); ctx.lineTo(x - s * 0.2, y - s * 1.5); ctx.lineTo(x + s * 1.6, y + s);
      ctx.fillStyle = '#d9c9a4'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - s * 0.2, y - s * 1.5); ctx.lineTo(x + s * 0.1, y - s * 0.4); ctx.lineTo(x - s * 0.1, y + s * 0.2); ctx.lineTo(x + s * 0.4, y + s);
      ctx.lineTo(x + s * 1.6, y + s); ctx.closePath(); ctx.fillStyle = 'rgba(74,50,32,0.4)'; ctx.fill();
    } else if (m.kind === 'pine') {
      ctx.moveTo(x, y - s * 1.3); ctx.lineTo(x - s * 0.65, y + s * 0.5); ctx.lineTo(x + s * 0.65, y + s * 0.5); ctx.closePath();
      ctx.fillStyle = '#6f8a58'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y + s * 0.5); ctx.lineTo(x, y + s * 0.95); ctx.stroke();
    } else if (m.kind === 'tree') {
      ctx.arc(x - s * 0.35, y - s * 0.2, s * 0.5, 0, 7); ctx.arc(x + s * 0.35, y - s * 0.15, s * 0.48, 0, 7); ctx.arc(x, y - s * 0.6, s * 0.5, 0, 7);
      ctx.stroke(); ctx.fillStyle = '#93a75e'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(x, y + s * 0.25); ctx.lineTo(x, y + s * 0.85); ctx.stroke();
    } else {
      for (const d of [-0.4, 0, 0.4]) { ctx.moveTo(x + d * s, y); ctx.lineTo(x + d * s * 1.6, y - s * 0.6); }
      ctx.stroke();
    }
  }
  // waves, a sea serpent's worth of empty ocean, and region lettering
  ctx.strokeStyle = 'rgba(54,86,98,0.5)'; ctx.lineWidth = 1.4 * k;
  for (let i = 0; i < 90; i++) {
    const x = (rnd() * 2 - 1) * 545, z = (rnd() * 2 - 1) * 545;
    if (heightAt(x, z) > -11.5) continue;
    const [px, py] = worldToMap(x, z, size);
    ctx.beginPath(); ctx.arc(px - 5 * k, py, 5 * k, Math.PI * 1.1, Math.PI * 1.9); ctx.arc(px + 5 * k, py, 5 * k, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
  }
  const letter = (text, wx, wz, px, angle, colour) => {
    const [x, y] = worldToMap(wx, wz, size);
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
    ctx.font = `italic ${px * k}px ${SERIF}`; ctx.textAlign = 'center'; ctx.fillStyle = colour;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${3 * k}px`;
    ctx.lineWidth = 4 * k; ctx.strokeStyle = 'rgba(240,226,190,0.6)'; ctx.strokeText(text, 0, 0); ctx.fillText(text, 0, 0);
    ctx.restore();
  };
  letter('Northern Highlands', 90, -405, 21, 0.03, 'rgba(74,50,32,0.85)');
  letter('Whisperwood', -185, 70, 21, -0.2, 'rgba(58,72,34,0.9)');
  letter('Sunmeadow', 165, 165, 21, 0.25, 'rgba(98,76,30,0.9)');
  letter('Red Canyon', 392, 116, 17, 0, 'rgba(130,54,32,0.95)');
  letter('The Evening Sea', -400, 440, 24, 0.62, 'rgba(48,82,98,0.85)');
  letter('Lantern Sound', 420, 440, 24, -0.62, 'rgba(48,82,98,0.85)');
  ctx.restore();
}

// ------------------------------------------------------------------ icons
// Tiny engravings on a -1..1 grid, so the chart needs no font glyphs or images.
const ICONS = {
  harbor(c) { c.moveTo(0, -0.6); c.lineTo(0, 0.7); c.moveTo(-0.35, -0.25); c.lineTo(0.35, -0.25); c.moveTo(-0.65, 0.15); c.quadraticCurveTo(-0.5, 0.75, 0, 0.7); c.quadraticCurveTo(0.5, 0.75, 0.65, 0.15); c.moveTo(0.14, -0.72); c.arc(0, -0.72, 0.14, 0, 7); },
  lighthouse(c) { c.moveTo(-0.32, 0.75); c.lineTo(-0.18, -0.3); c.lineTo(0.18, -0.3); c.lineTo(0.32, 0.75); c.closePath(); c.moveTo(-0.22, -0.3); c.lineTo(0, -0.75); c.lineTo(0.22, -0.3); c.moveTo(-0.45, -0.45); c.lineTo(-0.85, -0.6); c.moveTo(0.45, -0.45); c.lineTo(0.85, -0.6); c.moveTo(-0.26, 0.2); c.lineTo(0.26, 0.2); },
  arch(c) { c.moveTo(-0.7, 0.7); c.lineTo(-0.7, 0); c.arc(0, 0, 0.7, Math.PI, 0); c.lineTo(0.7, 0.7); c.lineTo(0.35, 0.7); c.lineTo(0.35, 0); c.arc(0, 0, 0.35, 0, Math.PI, true); c.lineTo(-0.35, 0.7); c.closePath(); },
  windmill(c) { c.moveTo(-0.3, 0.8); c.lineTo(-0.16, -0.05); c.lineTo(0.16, -0.05); c.lineTo(0.3, 0.8); c.closePath(); for (const a of [0.6, 2.17, 3.74, 5.31]) { c.moveTo(0, -0.15); c.lineTo(Math.cos(a) * 0.85, -0.15 + Math.sin(a) * 0.65); } },
  relay(c) { c.moveTo(-0.35, 0.8); c.lineTo(0, -0.35); c.lineTo(0.35, 0.8); c.moveTo(-0.2, 0.35); c.lineTo(0.2, 0.35); c.moveTo(0.28, -0.2); c.arc(0, -0.45, 0.38, 0.7, 2.44); c.moveTo(-0.5, -0.8); c.arc(0, -0.45, 0.62, 3.75, 5.67); },
  bridge(c) { c.moveTo(-0.85, 0.3); c.lineTo(0.85, 0.3); c.moveTo(-0.5, 0.7); c.lineTo(-0.5, -0.6); c.moveTo(0.5, 0.7); c.lineTo(0.5, -0.6); c.moveTo(-0.85, 0.05); c.lineTo(-0.5, -0.5); c.quadraticCurveTo(0, 0.45, 0.5, -0.5); c.lineTo(0.85, 0.05); },
  stones(c) { c.rect(-0.75, -0.2, 0.3, 0.9); c.rect(-0.15, -0.55, 0.3, 1.25); c.rect(0.45, -0.2, 0.3, 0.9); c.moveTo(-0.85, -0.4); c.lineTo(-0.2, -0.4); },
  buggy(c) { c.moveTo(-0.75, 0.25); c.lineTo(-0.7, -0.15); c.lineTo(-0.25, -0.2); c.lineTo(-0.05, -0.6); c.lineTo(0.5, -0.6); c.lineTo(0.6, -0.1); c.lineTo(0.75, 0.25); c.closePath(); c.moveTo(-0.2, 0.4); c.arc(-0.42, 0.4, 0.22, 0, 7); c.moveTo(0.64, 0.4); c.arc(0.42, 0.4, 0.22, 0, 7); },
  unknown(c) { c.moveTo(-0.3, -0.3); c.bezierCurveTo(-0.3, -0.85, 0.45, -0.8, 0.35, -0.25); c.quadraticCurveTo(0.25, 0.05, 0, 0.1); c.lineTo(0, 0.3); c.moveTo(0.05, 0.62); c.arc(0, 0.62, 0.05, 0, 7); },
  check(c) { c.moveTo(-0.5, 0.05); c.lineTo(-0.12, 0.45); c.lineTo(0.55, -0.45); },
};
export function drawIcon(ctx, name, x, y, r, colour = INK, weight = 0.17) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(r, r);
  ctx.beginPath(); ICONS[name](ctx);
  ctx.lineWidth = weight; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = colour;
  ctx.stroke();
  ctx.restore();
}

function medallion(ctx, x, y, r, { icon, state, active, time }) {
  const rim = state === 'lit' ? GOLD : state === 'found' ? INK : 'rgba(74,50,32,0.6)';
  ctx.save();
  if (active) { // pulsing objective rings
    for (const o of [0, 0.5]) {
      const k = (time * 0.7 + o) % 1;
      ctx.beginPath(); ctx.arc(x, y, r * (1.1 + k * 1.1), 0, 7);
      ctx.strokeStyle = `rgba(200,62,34,${(1 - k) * 0.9})`; ctx.lineWidth = r * 0.17; ctx.stroke();
    }
  }
  if (state === 'lit') {
    const glow = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 2.1);
    glow.addColorStop(0, 'rgba(255,196,84,0.85)'); glow.addColorStop(1, 'rgba(255,196,84,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r * 2.1, 0, 7); ctx.fill();
  }
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
  ctx.fillStyle = state === 'lit' ? '#ffe9b0' : state === 'found' ? '#f7e9c6' : '#dccaa0';
  ctx.shadowColor = 'rgba(40,24,10,0.5)'; ctx.shadowBlur = r * 0.35; ctx.shadowOffsetY = r * 0.12;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = r * 0.16; ctx.strokeStyle = active ? RED : rim; ctx.stroke();
  drawIcon(ctx, icon, x, y, r * 0.66, active ? RED : state === 'unknown' ? 'rgba(74,50,32,0.65)' : INK);
  ctx.restore();
}

function playerArrow(ctx, x, y, angle, s) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(angle);
  ctx.beginPath(); ctx.moveTo(0, -s * 1.35); ctx.lineTo(s * 0.9, s); ctx.lineTo(0, s * 0.5); ctx.lineTo(-s * 0.9, s); ctx.closePath();
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#2c1c10'; ctx.lineWidth = s * 0.28; ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = s * 0.6;
  ctx.stroke(); ctx.shadowColor = 'transparent'; ctx.fill();
  ctx.restore();
}

// Waypoint pin that drops in, squashes on landing and then hovers.
function waypointPin(ctx, x, y, s, age, time) {
  const fall = clamp(age / 0.32, 0, 1), bounce = age > 0.32 ? Math.exp(-(age - 0.32) * 6) * Math.sin((age - 0.32) * 22) : 0;
  const lift = (1 - fall * fall) * s * 7 + (age > 1 ? (Math.sin(time * 3) + 1) * s * 0.16 : 0);
  ctx.save();
  const k = (time * 0.8) % 1;
  ctx.beginPath(); ctx.ellipse(x, y, s * (0.4 + k * 1.3), s * (0.2 + k * 0.6), 0, 0, 7); ctx.strokeStyle = `rgba(47,134,181,${1 - k})`; ctx.lineWidth = s * 0.16; ctx.stroke();
  ctx.translate(x, y - lift); ctx.scale(1 + bounce * 0.25, 1 - bounce * 0.3);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-s * 0.2, -s * 0.8, -s * 0.95, -s * 1.1, -s * 0.95, -s * 1.85); ctx.arc(0, -s * 1.85, s * 0.95, Math.PI, 0); ctx.bezierCurveTo(s * 0.95, -s * 1.1, s * 0.2, -s * 0.8, 0, 0);
  ctx.fillStyle = BLUE; ctx.strokeStyle = '#163a50'; ctx.lineWidth = s * 0.18; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -s * 1.85, s * 0.4, 0, 7); ctx.fillStyle = '#f4fbff'; ctx.fill();
  ctx.restore();
}

function compassRose(ctx, x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = INK; ctx.lineWidth = r * 0.025;
  for (const k of [0.62, 0.68]) { ctx.beginPath(); ctx.arc(0, 0, r * k, 0, 7); ctx.stroke(); }
  for (let i = 0; i < 16; i++) {
    const major = i % 4 === 0, len = r * (major ? 1 : i % 2 === 0 ? 0.72 : 0.5), w = r * (major ? 0.15 : 0.1);
    ctx.save(); ctx.rotate((i / 16) * Math.PI * 2);
    ctx.beginPath(); ctx.moveTo(0, -len); ctx.lineTo(w, -w); ctx.lineTo(0, 0); ctx.closePath(); ctx.fillStyle = i === 0 ? RED : INK; ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, -len); ctx.lineTo(-w, -w); ctx.lineTo(0, 0); ctx.closePath(); ctx.fillStyle = '#f3e4bf'; ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = RED; ctx.font = `bold ${r * 0.34}px ${SERIF}`; ctx.textAlign = 'center'; ctx.fillText('N', 0, -r * 1.1);
  ctx.restore();
}

// ------------------------------------------------------------------ live chart
export class GameMap {
  constructor(baked, mini, full) {
    this.baked = baked; this.mini = mini; this.full = full;
    this.layout = null;
    this.waypointKey = ''; this.waypointBorn = 0;
    this.trail = []; // breadcrumb history, drawn as a faint dotted line
  }
  remember(x, z) {
    const last = this.trail[this.trail.length - 1];
    if (last && Math.hypot(last.x - x, last.z - z) < 7) return;
    this.trail.push({ x, z });
    if (this.trail.length > 600) this.trail.shift();
  }
  waypointAge(waypoint, time) {
    const key = waypoint ? `${waypoint.x},${waypoint.z}` : '';
    if (key !== this.waypointKey) { this.waypointKey = key; this.waypointBorn = time; }
    return time - this.waypointBorn;
  }

  path(ctx, points, project) {
    ctx.beginPath();
    points.forEach((p, i) => { const [x, y] = project(p.x, p.z); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
  }
  route(ctx, s, project, width, time) {
    if (this.trail.length > 1) {
      ctx.setLineDash([width * 0.3, width * 1.6]); ctx.strokeStyle = 'rgba(74,50,32,0.55)'; ctx.lineWidth = width * 0.6;
      this.path(ctx, this.trail, project); ctx.stroke(); ctx.setLineDash([]);
    }
    if (!s.route || s.route.points.length < 2) return;
    const colour = s.waypoint ? BLUE : RED;
    this.path(ctx, s.route.points, project);
    ctx.strokeStyle = 'rgba(255,243,212,0.9)'; ctx.lineWidth = width * 1.9; ctx.stroke();
    ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.setLineDash([width * 2.4, width * 1.7]); ctx.lineDashOffset = -time * 16; ctx.stroke();
    ctx.setLineDash([]);
  }
  markerState(s, id) { return s.completed.has(id) ? 'lit' : s.discovered.has(id) ? 'found' : 'unknown'; }

  // Heading-up minimap inside a brass bezel.
  drawMinimap(s, time) {
    const ctx = this.mini.getContext('2d'), W = this.mini.width, c = W / 2, u = W / 220, inner = c - 11 * u;
    const scale = inner / s.range, turn = s.camYaw, cos = Math.cos(turn), sin = Math.sin(turn);
    const project = (x, z) => { const dx = (x - s.px) * scale, dz = (z - s.pz) * scale; return [c + dx * cos - dz * sin, c + dx * sin + dz * cos]; };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, W);
    ctx.save();
    ctx.beginPath(); ctx.arc(c, c, inner, 0, 7); ctx.clip();
    ctx.fillStyle = '#9dbab4'; ctx.fillRect(0, 0, W, W);
    ctx.save();
    ctx.translate(c, c); ctx.rotate(turn);
    const k = scale * ((MAP_EXTENT * 2) / this.baked.width);
    ctx.scale(k, k);
    ctx.drawImage(this.baked, ...worldToMap(s.px, s.pz, this.baked.width).map((v) => -v));
    ctx.restore();
    ctx.lineJoin = ctx.lineCap = 'round';
    this.route(ctx, s, project, 3.6 * u, time);
    if (!s.driving) this.token(ctx, ...project(s.vx, s.vz), 8 * u);
    for (const l of LANDMARKS) {
      const [x, y] = project(l.x, l.z), state = this.markerState(s, l.id), active = s.targetId === l.id;
      const d = Math.hypot(x - c, y - c), rim = inner - 12 * u;
      if (d > rim && !active) continue;
      // the objective sticks to the rim when it is out of range
      const f = d > rim ? rim / d : 1;
      medallion(ctx, c + (x - c) * f, c + (y - c) * f, 9.5 * u, { icon: state === 'unknown' && !active ? 'unknown' : l.kind, state, active, time });
    }
    if (s.waypoint) {
      const [x, y] = project(s.waypoint.x, s.waypoint.z), d = Math.hypot(x - c, y - c), rim = inner - 10 * u, f = d > rim ? rim / d : 1;
      waypointPin(ctx, c + (x - c) * f, c + (y - c) * f, 6 * u, this.waypointAge(s.waypoint, time), time);
    }
    // view cone and player
    const view = ctx.createRadialGradient(c, c, 0, c, c, 62 * u);
    view.addColorStop(0, 'rgba(255,250,228,0.6)'); view.addColorStop(1, 'rgba(255,250,228,0)');
    ctx.fillStyle = view; ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, 62 * u, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); ctx.fill();
    playerArrow(ctx, c, c, Math.PI - s.heading + turn, 7.5 * u);
    const shade = ctx.createRadialGradient(c, c, inner * 0.72, c, c, inner);
    shade.addColorStop(0, 'rgba(60,36,14,0)'); shade.addColorStop(1, 'rgba(60,36,14,0.42)');
    ctx.fillStyle = shade; ctx.fillRect(0, 0, W, W);
    ctx.restore();
    // bezel with degree ticks and a travelling north mark
    const brass = ctx.createLinearGradient(0, 0, W, W);
    brass.addColorStop(0, '#f6dd97'); brass.addColorStop(0.5, '#a9752c'); brass.addColorStop(1, '#efcf82');
    ctx.beginPath(); ctx.arc(c, c, c - 6.5 * u, 0, 7); ctx.lineWidth = 9 * u; ctx.strokeStyle = brass; ctx.stroke();
    ctx.lineWidth = 1.2 * u; ctx.strokeStyle = 'rgba(48,28,10,0.85)';
    for (const r of [c - 2 * u, c - 11 * u]) { ctx.beginPath(); ctx.arc(c, c, r, 0, 7); ctx.stroke(); }
    for (let i = 0; i < 24; i++) {
      const a = turn + (i / 24) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(c + Math.sin(a) * (c - 4 * u), c - Math.cos(a) * (c - 4 * u)); ctx.lineTo(c + Math.sin(a) * (c - (i % 6 ? 7 : 10) * u), c - Math.cos(a) * (c - (i % 6 ? 7 : 10) * u)); ctx.stroke();
    }
    const nx = c + Math.sin(turn) * (c - 9 * u), ny = c - Math.cos(turn) * (c - 9 * u);
    ctx.beginPath(); ctx.arc(nx, ny, 8.5 * u, 0, 7); ctx.fillStyle = RED; ctx.fill(); ctx.strokeStyle = '#ffe9b8'; ctx.lineWidth = 1.4 * u; ctx.stroke();
    ctx.fillStyle = '#fff4d8'; ctx.font = `bold ${11.5 * u}px ${SERIF}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', nx, ny + 0.5 * u);
  }

  token(ctx, x, y, r) {
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = '#d9932b'; ctx.fill(); ctx.lineWidth = r * 0.2; ctx.strokeStyle = '#3a2410'; ctx.stroke();
    drawIcon(ctx, 'buggy', x, y, r * 0.72, '#2c1a0a', 0.2);
    ctx.restore();
  }

  // Full-screen chart: a sheet of parchment on a dark desk.
  drawFull(s, time) {
    const ctx = this.full.getContext('2d'), ratio = this.full.width / this.full.clientWidth || 1;
    const W = this.full.width / ratio, H = this.full.height / ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const desk = ctx.createRadialGradient(W * 0.42, H * 0.5, H * 0.18, W * 0.42, H * 0.5, W * 0.85);
    desk.addColorStop(0, 'rgba(18, 16, 28, 0.34)'); desk.addColorStop(1, 'rgba(8, 8, 16, 0.68)');
    ctx.fillStyle = desk; ctx.fillRect(0, 0, W, H);
    const size = Math.max(240, Math.min(H - 84, W - 400)), ox = Math.max(42, (W - 330 - size) / 2), oy = (H - size) / 2;
    this.layout = { size, ox, oy };
    const m = 26;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 12;
    ctx.fillStyle = '#ead6a8'; ctx.beginPath(); // deckled sheet edge
    const rough = (i) => Math.sin(i * 1.7) * 2.2 + Math.sin(i * 0.61 + 1) * 2.6;
    const n = 40, span = size + m * 2;
    for (let i = 0; i <= n; i++) ctx.lineTo(ox - m + (i / n) * span, oy - m + rough(i));
    for (let i = 0; i <= n; i++) ctx.lineTo(ox + size + m + rough(i + 50), oy - m + (i / n) * span);
    for (let i = 0; i <= n; i++) ctx.lineTo(ox + size + m - (i / n) * span, oy + size + m + rough(i + 100));
    for (let i = 0; i <= n; i++) ctx.lineTo(ox - m + rough(i + 150), oy + size + m - (i / n) * span);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(ox, oy);
    ctx.drawImage(this.baked, 0, 0, size, size);
    // chequered neat-line border
    for (let i = 0; i < 28; i++) {
      ctx.fillStyle = i % 2 ? INK : '#f3e4bf';
      const a = (i / 28) * size, l = size / 28;
      ctx.fillRect(a, -9, l, 5); ctx.fillRect(a, size + 4, l, 5); ctx.fillRect(-9, a, 5, l); ctx.fillRect(size + 4, a, 5, l);
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.strokeRect(-10, -10, size + 20, size + 20); ctx.strokeRect(-3.5, -3.5, size + 7, size + 7);
    // grid references
    ctx.fillStyle = 'rgba(74,50,32,0.8)'; ctx.font = `italic 11px ${SERIF}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 7; i++) { const a = ((i + 0.5) / 7) * size; ctx.fillText('ABCDEFG'[i], a, -18); ctx.fillText(String(i + 1), -18, a); }
    ctx.strokeStyle = 'rgba(74,50,32,0.13)'; ctx.lineWidth = 1;
    for (let i = 1; i < 7; i++) { const a = (i / 7) * size; ctx.beginPath(); ctx.moveTo(a, 0); ctx.lineTo(a, size); ctx.moveTo(0, a); ctx.lineTo(size, a); ctx.stroke(); }
    ctx.beginPath(); ctx.rect(-3, -3, size + 6, size + 6); ctx.clip();
    compassRose(ctx, size * 0.105, size * 0.135, size * 0.062);
    this.cartouche(ctx, size);
    this.scaleBar(ctx, size);

    const project = (x, z) => worldToMap(x, z, size), r = clamp(size / 46, 11, 18);
    ctx.lineJoin = ctx.lineCap = 'round';
    this.route(ctx, s, project, 3.4, time);
    if (!s.driving) this.token(ctx, ...project(s.vx, s.vz), r * 0.75);
    for (const l of LANDMARKS) {
      const [x, y] = project(l.x, l.z), state = this.markerState(s, l.id), active = s.targetId === l.id;
      medallion(ctx, x, y, active ? r * 1.15 : r, { icon: state === 'unknown' ? 'unknown' : l.kind, state, active, time });
      const label = state === 'unknown' ? 'Uncharted' : l.name;
      ctx.font = `${state === 'unknown' ? 'italic' : 'bold'} ${clamp(size / 46, 12, 16)}px ${SERIF}`;
      ctx.textBaseline = 'alphabetic'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(245,232,200,0.92)'; ctx.fillStyle = active ? RED : INK;
      const half = ctx.measureText(label).width / 2 + 6, lx = clamp(x, half, size - half), ly = y + r + 19;
      ctx.strokeText(label, lx, ly); ctx.fillText(label, lx, ly);
    }
    if (s.waypoint) waypointPin(ctx, ...project(s.waypoint.x, s.waypoint.z), 9, this.waypointAge(s.waypoint, time), time);
    const [px, py] = project(s.px, s.pz), pulse = (time * 0.9) % 1;
    ctx.beginPath(); ctx.arc(px, py, 10 + pulse * 16, 0, 7); ctx.strokeStyle = `rgba(255,255,255,${0.9 * (1 - pulse)})`; ctx.lineWidth = 2; ctx.stroke();
    playerArrow(ctx, px, py, Math.PI - s.heading, 9);
    // aged edges
    const age = ctx.createRadialGradient(size / 2, size / 2, size * 0.42, size / 2, size / 2, size * 0.76);
    age.addColorStop(0, 'rgba(110,66,24,0)'); age.addColorStop(1, 'rgba(110,66,24,0.45)');
    ctx.fillStyle = age; ctx.fillRect(-3, -3, size + 6, size + 6);
    ctx.restore();
    return this.layout;
  }

  cartouche(ctx, size) {
    const w = size * 0.27, h = size * 0.086, x = size - w - 14, y = 14, k = size / 640;
    ctx.save();
    ctx.fillStyle = 'rgba(243,228,191,0.94)'; ctx.strokeStyle = INK; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 7); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 0.7; ctx.beginPath(); ctx.roundRect(x + 4, y + 4, w - 8, h - 8, 4); ctx.stroke();
    ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `bold ${20 * k}px ${SERIF}`; ctx.fillText('Hollowmere', x + w / 2, y + h * 0.4);
    ctx.font = `italic ${10.5 * k}px ${SERIF}`; ctx.fillText('a courier’s chart of the seven lanterns', x + w / 2, y + h * 0.73);
    ctx.restore();
  }
  scaleBar(ctx, size) {
    const unit = (100 / (MAP_EXTENT * 2)) * size, x = 18, y = size - 22;
    ctx.save();
    ctx.strokeStyle = INK; ctx.lineWidth = 1;
    for (let i = 0; i < 3; i++) { ctx.fillStyle = i % 2 ? '#f3e4bf' : INK; ctx.fillRect(x + i * unit, y, unit, 5); ctx.strokeRect(x + i * unit, y, unit, 5); }
    ctx.fillStyle = INK; ctx.font = `italic 11px ${SERIF}`; ctx.textAlign = 'center';
    for (let i = 0; i <= 3; i++) ctx.fillText(i === 3 ? '300 m' : String(i * 100), x + i * unit, y - 9);
    ctx.restore();
  }

  // Convert a click on the chart to world coordinates (or null outside the sheet).
  pick(cx, cy) {
    if (!this.layout) return null;
    const { size, ox, oy } = this.layout, px = cx - ox, py = cy - oy;
    if (px < 0 || py < 0 || px > size || py > size) return null;
    const [x, z] = mapToWorld(px, py, size);
    return { x, z };
  }
}
