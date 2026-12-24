// lanterns.js — the light that comes back to Hollowmere: roadside lantern posts that kindle as
// nearby relays are lit, paper lanterns adrift on the mere, and the wandering bonus lanterns.
import * as THREE from 'three';
import { Builder, lantern } from './kit.js';
import { mergeGeometries, paint } from './geo.js';
import { damp } from './noise.js';
import { addCircle } from './colliders.js';
import { BRIDGE, groundHeight, heightAt, inCanyonGap, landmarkById, LANDMARKS, MERE, ROADS } from './terrain.js';

export const BONUS_SPOTS = [[-150, 300], [-262, 18], [-190, -262], [90, -320], [300, -130], [205, 190], [-24, 150], [122, 60]];

// Geometry of one model per material, taken from the construction kit for instancing.
function model(library, make) {
  const b = new Builder(library, new THREE.Vector3(), 3);
  make(b);
  return [...b.buckets].map(([material, parts]) => ({ material, geometry: mergeGeometries(parts) }));
}

export class RoadLanterns {
  constructor(scene, library, glow) {
    this.posts = [];
    const spacing = 38;
    for (const road of ROADS) {
      if (road.deck) continue;
      let travelled = spacing * 0.6, side = 1;
      for (let i = 1; i < road.pts.length; i++) {
        const p = road.pts[i - 1], q = road.pts[i];
        const len = Math.hypot(q.x - p.x, q.z - p.z);
        travelled += len;
        if (travelled < spacing) continue;
        travelled = 0; side = -side;
        const dx = (q.x - p.x) / len, dz = (q.z - p.z) / len;
        const x = q.x - dz * side * 5.0, z = q.z + dx * side * 5.0;
        const y = heightAt(x, z);
        const crowded = LANDMARKS.some((l) => Math.hypot(x - l.x, z - l.z) < l.r * (l.id === 'stones' ? 0.6 : 0.85))
          || this.posts.some((o) => Math.hypot(o.x - x, o.z - z) < 14)
          || Math.hypot(x - BRIDGE.x, z - 20) < 54;
        if (crowded || y < 1 || (inCanyonGap(x, z) && y < 12)) continue;
        // the relay that governs this post is whichever end of the road is nearer
        const owner = i < road.pts.length / 2 ? road.a : road.b;
        this.posts.push({ x, y, z, yaw: Math.atan2(dz * side, -dx * side), owner, level: 0 });
      }
    }
    const parts = model(library, (b) => {
      b.cyl('stone', 0.24, 0.34, 0.5, 0, 0.1, 0, 7);
      b.cyl('timber', 0.08, 0.12, 3.5, 0, 1.75, 0, 7);
      b.strut('timber', [0, 3.3, 0], [0, 3.35, 0.95], 0.055, 6);
      b.strut('timber', [0, 2.6, 0], [0, 3.28, 0.6], 0.045, 6);
      b.cyl('iron', 0.012, 0.012, 0.25, 0, 3.22, 0.85, 4);
      lantern(b, 0, 2.8, 0.85, 1.15);
    });
    const m = new THREE.Matrix4();
    // the window material glows everywhere at once, so lantern panes get their own tinted copy
    this.pane = library.get('window').clone();
    this.pane.emissiveIntensity = 0;
    for (const { material, geometry } of parts) {
      const mesh = new THREE.InstancedMesh(geometry, material === 'window' ? this.pane : library.get(material), this.posts.length);
      this.posts.forEach((p, i) => mesh.setMatrixAt(i, m.makeRotationY(p.yaw).setPosition(p.x, p.y, p.z)));
      mesh.castShadow = material !== 'window';
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
    for (const p of this.posts) {
      p.glow = glow.add(p.x + Math.sin(p.yaw) * 0.85, p.y + 2.8, p.z + Math.cos(p.yaw) * 0.85, '#ffb14a', { size: 3.4, strength: 0.95, light: 1 });
      p.glow.level = 0;
      addCircle(p.x, p.z, 0.22, p.y + 3);
    }
  }
  update(dt, completed) {
    for (const p of this.posts) {
      const l = landmarkById(p.owner);
      const goal = completed.has(p.owner) ? 1 : 0;
      if (p.level === goal) continue;
      // light runs outwards along the road from the relay that was just lit
      if (goal && p.delay === undefined) p.delay = Math.hypot(p.x - l.x, p.z - l.z) / 55;
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.level = damp(p.level, goal, 2.2, dt);
      if (Math.abs(p.level - goal) < 0.01) p.level = goal;
      p.glow.level = p.level;
    }
    this.pane.emissiveIntensity = completed.size ? 0.8 : 0;
  }
  settle(completed) {
    for (const p of this.posts) { p.level = completed.has(p.owner) ? 1 : 0; p.glow.level = p.level; p.delay = 0; }
  }
}

// Paper lanterns floating on the lake. One more flotilla is released with every relay.
export class LakeLanterns {
  constructor(scene, glow, count = 56) {
    const paper = new THREE.CylinderGeometry(0.34, 0.26, 0.62, 6);
    paper.translate(0, 0.36, 0);
    const raft = new THREE.CylinderGeometry(0.5, 0.42, 0.1, 6);
    this.mesh = new THREE.InstancedMesh(
      mergeGeometries([paint(paper.toNonIndexed(), '#ffffff'), paint(raft.toNonIndexed(), '#5c4027')]),
      new THREE.MeshStandardMaterial({ vertexColors: true, color: '#ffd9a0', emissive: '#ff9238', emissiveIntensity: 0.75, roughness: 0.8, flatShading: true }), count);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.items = Array.from({ length: count }, (_, i) => ({
      a: i * 2.399, r: MERE.r * (0.42 + ((i * 0.618) % 1) * 0.36), wave: i * 1.3, level: 0,
      glow: glow.add(MERE.x, MERE.level + 0.5, MERE.z, i % 5 === 0 ? '#ff8f6a' : '#ffba5c', { size: 2.6, strength: 0.8 }),
    }));
    this.m = new THREE.Matrix4();
  }
  update(time, dt, completed, instant = false) {
    const wanted = (completed.size / LANDMARKS.length) * this.items.length;
    this.items.forEach((it, i) => {
      it.level = instant ? (i < wanted ? 1 : 0) : damp(it.level, i < wanted ? 1 : 0, 0.8, dt);
      const a = it.a + time * 0.004, r = it.r + Math.sin(time * 0.11 + it.wave) * 2;
      const x = MERE.x + Math.cos(a) * r, z = MERE.z + Math.sin(a) * r;
      // stay hidden wherever a causeway occupies the water
      const afloat = heightAt(x, z) < MERE.level - 0.25;
      const s = afloat ? it.level : 0;
      const y = MERE.level + Math.sin(time * 1.3 + it.wave) * 0.04;
      this.m.makeRotationY(it.wave + time * 0.05).scale(LakeLanterns.scale.setScalar(Math.max(s, 0.0001))).setPosition(x, y, z);
      this.mesh.setMatrixAt(i, this.m);
      it.glow.x = x; it.glow.y = y + 0.45; it.glow.z = z; it.glow.level = s;
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
LakeLanterns.scale = new THREE.Vector3();

// Eight wandering lanterns hidden near the roads, each circled by its own moths of light.
export class BonusLanterns {
  constructor(scene, library, glow) {
    this.items = BONUS_SPOTS.map(([x, z], i) => {
      const b = new Builder(library, new THREE.Vector3(), i + 1);
      lantern(b, 0, 0, 0, 1.9);
      b.torus('brass', 0.16, 0.03, 0, 0.68, 0, 0, 0, 0, 12);
      const group = b.build('bonus-lantern');
      const y = groundHeight(x, z) + 1.35;
      group.position.set(x, y, z);
      scene.add(group);
      return {
        x, z, y, group, taken: false, phase: i * 1.9,
        glow: glow.add(x, y, z, '#ffd06a', { size: 6, strength: 0.95, light: 1.3 }),
        moths: [0, 1, 2].map((k) => ({ k, glow: glow.add(x, y, z, k ? '#ffe9a8' : '#8ff5d2', { size: 0.6, strength: 1, flicker: 0.3 }) })),
      };
    });
  }
  get count() { return this.items.length; }
  // Returns the lantern picked up at this position, if any.
  collect(x, z) {
    for (const it of this.items) {
      if (it.taken || Math.hypot(it.x - x, it.z - z) > 3.4) continue;
      it.taken = true;
      it.group.visible = false;
      it.glow.level = 0;
      for (const m of it.moths) m.glow.level = 0;
      return it;
    }
    return null;
  }
  update(time) {
    for (const it of this.items) {
      if (it.taken) continue;
      const y = it.y + Math.sin(time * 1.6 + it.phase) * 0.16;
      it.group.position.y = it.glow.y = y;
      it.group.rotation.y = time * 0.7 + it.phase;
      for (const { k, glow } of it.moths) {
        const a = time * (1.5 + k * 0.4) + k * 2.1 + it.phase, r = 0.9 + k * 0.25;
        glow.x = it.x + Math.cos(a) * r; glow.z = it.z + Math.sin(a) * r; glow.y = y + Math.sin(a * 1.7) * 0.5;
      }
    }
  }
}
