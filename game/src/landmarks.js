// landmarks.js — places the seven landmarks and runs their animation. Each landmark has a `level`
// from 0 (dark) to 1 (relit) that eases in when its relay is completed; runes, beams, fires and
// machinery all follow it.
import * as THREE from 'three';
import { Builder } from './kit.js';
import { damp } from './noise.js';
import { BRIDGE, heightAt, LANDMARKS } from './terrain.js';
import { buildHarbor } from './landmarks/harbor.js';
import { buildArch, buildLighthouse } from './landmarks/coast.js';
import { buildBridge, buildRelay, buildStones, buildWindmill } from './landmarks/uplands.js';

const BUILDERS = {
  harbor: buildHarbor, lighthouse: buildLighthouse, arch: buildArch, windmill: buildWindmill,
  relay: buildRelay, bridge: buildBridge, stones: buildStones,
};

const SMOKE = new THREE.Color().setStyle('#d9cfc6', THREE.LinearSRGBColorSpace);
const EMBER = new THREE.Color().setStyle('#ff8a2e', THREE.LinearSRGBColorSpace);
const FLAME = new THREE.Color().setStyle('#ffb545', THREE.LinearSRGBColorSpace);

export class Landmarks {
  constructor(scene, library, glow) {
    this.fires = [];
    this.smokes = [];
    this.items = [];
    const ctx = { lib: library, glow, fires: this.fires, smokes: this.smokes };
    LANDMARKS.forEach((l, i) => {
      const y = l.id === 'bridge' ? BRIDGE.y : heightAt(l.x, l.z);
      const builder = new Builder(library, new THREE.Vector3(l.x, y, l.z), 11 + i * 7);
      const built = BUILDERS[l.kind](builder, ctx);
      scene.add(built.group);
      this.items.push({ id: l.id, level: 0, ...built });
    });
    this.smokeTimer = 0;
  }
  // Jump straight to the final state, used by the staged screenshots.
  settle(completed) { for (const it of this.items) it.level = completed.has(it.id) ? 1 : 0; }

  update(time, dt, completed, dusk, camera, puffs, embers) {
    for (const it of this.items) {
      it.level = damp(it.level, completed.has(it.id) ? 1 : 0, 0.9, dt);
      it.update(time, dt, it.level, dusk);
    }
    const near = (p, range) => Math.hypot(p.x - camera.position.x, p.z - camera.position.z) < range;
    this.smokeTimer -= dt;
    if (this.smokeTimer <= 0) {
      this.smokeTimer = 0.28;
      for (const s of this.smokes) if (near(s, 220)) {
        puffs.emit({ x: s.x, y: s.y, z: s.z, vx: 0.5 + Math.random() * 0.4, vy: 1.5, vz: 0.2, life: 5 + Math.random() * 2, size: 0.7, grow: 4.5, alpha: 0.3 * (1 - dusk * 0.6), drag: 0.12, color: SMOKE });
      }
    }
    for (const f of this.fires) {
      if (f.level < 0.05 || !near(f, 160)) continue;
      f.timer -= dt;
      if (f.timer > 0) continue;
      f.timer = 0.035;
      const j = () => (Math.random() - 0.5) * 0.7 * f.scale;
      embers.emit({ x: f.x + j(), y: f.y - 0.2, z: f.z + j(), vx: j() * 0.4, vy: 1.6 * f.scale + Math.random(), vz: j() * 0.4, life: 0.5 + Math.random() * 0.35, size: 1.15 * f.scale, grow: -0.7, alpha: 0.75 * f.level, drag: 0.4, color: Math.random() > 0.4 ? FLAME : EMBER });
      if (Math.random() < 0.12) embers.emit({ x: f.x, y: f.y + 0.4, z: f.z, vx: j() * 2, vy: 2.4 + Math.random() * 1.6, vz: j() * 2, life: 1.6, size: 0.16, grow: 0, alpha: 1.4, drag: 0.3, color: FLAME });
    }
  }
}
