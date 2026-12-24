// map.js — top-down world map baked from the terrain, the rotating HUD minimap,
// and the full-screen interactive map (M) with route, icons and click waypoints.
import * as THREE from 'three';
import { mapColor, LANDMARKS, WORLD_HALF, ROADS } from './terrain.js';

export const MAP_EXTENT = 560; // world units from centre to map edge

export const LANDMARK_GLYPH = {
  harbor: '⚓', lighthouse: '🗼', arch: '◠', windmill: '✚', relay: '📡', bridge: '⌒', stones: '◆',
};

export function bakeWorldMap(size = 768) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const col = new THREE.Color();
  for (let j = 0; j < size; j++) {
    const z = ((j + 0.5) / size * 2 - 1) * MAP_EXTENT;
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) / size * 2 - 1) * MAP_EXTENT;
      mapColor(x, z, col);
      const k = (j * size + i) * 4;
      img.data[k] = Math.min(255, col.r * 255);
      img.data[k + 1] = Math.min(255, col.g * 255);
      img.data[k + 2] = Math.min(255, col.b * 255);
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export const worldToMap = (x, z, size) => [((x / MAP_EXTENT + 1) / 2) * size, ((z / MAP_EXTENT + 1) / 2) * size];
export const mapToWorld = (px, py, size) => [((px / size) * 2 - 1) * MAP_EXTENT, ((py / size) * 2 - 1) * MAP_EXTENT];

function drawIcon(ctx, x, y, glyph, opts = {}) {
  const r = opts.r || 11;
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = opts.fill || 'rgba(20,24,30,0.85)';
  ctx.fill();
  ctx.lineWidth = opts.lw || 2;
  ctx.strokeStyle = opts.stroke || '#f3d27a';
  ctx.stroke();
  ctx.fillStyle = opts.color || '#fff4d6';
  ctx.font = `bold ${Math.round(r * 1.15)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(glyph, x, y + 1);
  ctx.restore();
}

function drawArrow(ctx, x, y, heading, color, size = 9) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  ctx.beginPath();
  ctx.moveTo(0, -size * 1.3);
  ctx.lineTo(size * 0.85, size);
  ctx.lineTo(0, size * 0.5);
  ctx.lineTo(-size * 0.85, size);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#10141a';
  ctx.stroke();
  ctx.restore();
}

export class GameMap {
  constructor(baked, miniCanvas, fullCanvas) {
    this.baked = baked;
    this.mini = miniCanvas;
    this.full = fullCanvas;
    this.dash = 0;
  }

  drawRoute(ctx, route, size, width, time) {
    if (!route || route.points.length < 2) return;
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    route.points.forEach((p, i) => {
      const [x, y] = worldToMap(p.x, p.z, size);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = 'rgba(20, 16, 10, 0.55)';
    ctx.lineWidth = width + 3;
    ctx.stroke();
    ctx.strokeStyle = '#ffcf4a';
    ctx.lineWidth = width;
    ctx.setLineDash([width * 2.2, width * 1.6]);
    ctx.lineDashOffset = -time * 30;
    ctx.stroke();
    ctx.restore();
  }

  drawLandmarks(ctx, size, state, iconR, labels) {
    for (const l of LANDMARKS) {
      const [x, y] = worldToMap(l.x, l.z, size);
      const done = state.completed.has(l.id);
      const known = state.discovered.has(l.id);
      const active = state.targetId === l.id;
      drawIcon(ctx, x, y, done ? '✓' : LANDMARK_GLYPH[l.kind], {
        r: active ? iconR * 1.25 : iconR,
        stroke: active ? '#ff7a3d' : done ? '#7fe08a' : known ? '#f3d27a' : 'rgba(243,210,122,0.55)',
        fill: known || done ? 'rgba(20,24,30,0.88)' : 'rgba(20,24,30,0.6)',
        lw: active ? 3 : 2,
      });
      if (labels) {
        ctx.save();
        ctx.font = '600 14px "Trebuchet MS", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(10,12,16,0.85)';
        ctx.strokeText(known || done ? l.name : 'Uncharted', x, y + iconR + 17);
        ctx.fillStyle = known || done ? '#fff6e0' : '#cfc6b0';
        ctx.fillText(known || done ? l.name : 'Uncharted', x, y + iconR + 17);
        ctx.restore();
      }
    }
  }

  // Minimap: rotates so the camera heading points up.
  drawMinimap(s, time) {
    const ctx = this.mini.getContext('2d');
    const W = this.mini.width;
    ctx.clearRect(0, 0, W, W);
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, W / 2, W / 2 - 3, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#14384f';
    ctx.fillRect(0, 0, W, W);
    ctx.translate(W / 2, W / 2);
    ctx.rotate(s.camYaw + Math.PI);
    const scale = W / (s.range * 2) ; // pixels per world unit? range = world radius shown
    const pxPerWorld = W / (s.range * 2);
    const bakedSize = this.baked.width;
    const srcScale = bakedSize / (MAP_EXTENT * 2);
    ctx.scale(pxPerWorld / srcScale, pxPerWorld / srcScale);
    ctx.drawImage(this.baked, -(s.px + MAP_EXTENT) * srcScale, -(s.pz + MAP_EXTENT) * srcScale);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // redraw in rotated frame with world->mini transform
    ctx.translate(W / 2, W / 2);
    ctx.rotate(s.camYaw + Math.PI);
    ctx.scale(pxPerWorld, pxPerWorld);
    ctx.translate(-s.px, -s.pz);
    if (s.route) {
      ctx.save();
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath();
      s.route.points.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.z); else ctx.lineTo(p.x, p.z); });
      ctx.strokeStyle = 'rgba(20,16,10,0.5)'; ctx.lineWidth = 7 / pxPerWorld; ctx.stroke();
      ctx.strokeStyle = '#ffcf4a'; ctx.lineWidth = 4 / pxPerWorld;
      ctx.setLineDash([9 / pxPerWorld, 6 / pxPerWorld]);
      ctx.lineDashOffset = -time * 12 / pxPerWorld;
      ctx.stroke();
      ctx.restore();
    }
    for (const l of LANDMARKS) {
      const done = s.completed.has(l.id);
      ctx.save();
      ctx.translate(l.x, l.z);
      ctx.rotate(-(s.camYaw + Math.PI));
      drawIcon(ctx, 0, 0, done ? '✓' : LANDMARK_GLYPH[l.kind], {
        r: (s.targetId === l.id ? 10 : 8) / pxPerWorld * 1.0,
        stroke: s.targetId === l.id ? '#ff7a3d' : done ? '#7fe08a' : '#f3d27a',
      });
      ctx.restore();
    }
    if (s.waypoint) {
      ctx.save(); ctx.translate(s.waypoint.x, s.waypoint.z); ctx.rotate(-(s.camYaw + Math.PI));
      drawIcon(ctx, 0, 0, '⚑', { r: 8 / pxPerWorld, stroke: '#6fd3ff' });
      ctx.restore();
    }
    if (!s.driving) {
      ctx.save(); ctx.translate(s.vx, s.vz); ctx.rotate(-(s.camYaw + Math.PI));
      drawIcon(ctx, 0, 0, '▣', { r: 7 / pxPerWorld, stroke: '#ffd24a', color: '#ffd24a' });
      ctx.restore();
    }
    ctx.restore();

    // player arrow fixed at centre
    drawArrow(ctx, W / 2, W / 2, Math.PI + (s.heading - s.camYaw) * -1 + 0, '#ffffff', 8);
    // frame + compass
    ctx.beginPath();
    ctx.arc(W / 2, W / 2, W / 2 - 3, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(243, 210, 122, 0.9)';
    ctx.stroke();
    ctx.save();
    ctx.translate(W / 2, W / 2);
    ctx.rotate(s.camYaw + Math.PI);
    ctx.fillStyle = '#ff6a4a';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', 0, -(W / 2) + 18);
    ctx.restore();
  }

  drawFull(s, time) {
    const ctx = this.full.getContext('2d');
    const W = this.full.width, H = this.full.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(8, 12, 18, 0.82)';
    ctx.fillRect(0, 0, W, H);
    const size = Math.min(H - 90, W - 380);
    const ox = (W - size) / 2 - 120, oy = (H - size) / 2 + 14;
    this.layout = { size, ox, oy };
    ctx.save();
    ctx.translate(ox, oy);
    ctx.drawImage(this.baked, 0, 0, size, size);
    // faint road overlay for readability
    ctx.strokeStyle = 'rgba(255, 236, 200, 0.0)';
    this.drawRoute(ctx, s.route, size, 4, time);
    this.drawLandmarks(ctx, size, s, 13, true);
    if (s.waypoint) {
      const [x, y] = worldToMap(s.waypoint.x, s.waypoint.z, size);
      drawIcon(ctx, x, y, '⚑', { r: 12, stroke: '#6fd3ff' });
    }
    {
      const [x, y] = worldToMap(s.vx, s.vz, size);
      drawIcon(ctx, x, y, '▣', { r: 10, stroke: '#ffd24a', color: '#ffd24a' });
    }
    {
      const [x, y] = worldToMap(s.px, s.pz, size);
      // heading: world +z is map down; arrow default points up (-y). heading angle
      drawArrow(ctx, x, y, Math.atan2(Math.sin(s.heading), -Math.cos(s.heading)) + Math.PI, '#ffffff', 10);
      ctx.beginPath(); ctx.arc(x, y, 18, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    // grid
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 8; i++) {
      ctx.beginPath(); ctx.moveTo((i / 8) * size, 0); ctx.lineTo((i / 8) * size, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, (i / 8) * size); ctx.lineTo(size, (i / 8) * size); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(243,210,122,0.9)';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, size, size);
    ctx.fillStyle = '#ff6a4a';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', size / 2, 22);
    ctx.restore();
    return this.layout;
  }

  // Convert a click on the full map canvas to world coords (or null if outside).
  pick(cx, cy) {
    if (!this.layout) return null;
    const { size, ox, oy } = this.layout;
    const px = cx - ox, py = cy - oy;
    if (px < 0 || py < 0 || px > size || py > size) return null;
    const [x, z] = mapToWorld(px, py, size);
    return { x, z };
  }
}
