// guidance.js — in-world route guidance: a stream of light motes flowing along the active route,
// and a soft beacon with rippling ground rings over the objective.
import * as THREE from 'three';
import { groundHeight, waterLevelAt } from './terrain.js';
import { pointAlong } from './route.js';
import { beamMaterial } from './fx.js';

const GOLD = '#ffc65a', BLUE = '#66ccff';

export class RouteGuidance {
  constructor(scene, glow) {
    this.motes = Array.from({ length: 64 }, (_, i) => {
      const lead = i % 4 === 0;
      const item = glow.add(0, 0, 0, GOLD, { size: lead ? 1.7 : 0.7, strength: lead ? 0.95 : 0.8, flicker: 0.1 });
      item.level = 0;
      return { item, lead, seed: i * 1.7 };
    });
    this.group = new THREE.Group();
    this.group.name = 'route-guidance';
    this.group.visible = false;
    scene.add(this.group);
    this.beamMaterial = beamMaterial(GOLD, 0.5);
    const shaft = new THREE.CylinderGeometry(2.6, 1.7, 110, 24, 1, true).translate(0, 55, 0);
    const core = new THREE.CylinderGeometry(0.8, 0.5, 130, 16, 1, true).translate(0, 65, 0);
    for (const geometry of [shaft, core]) {
      const m = new THREE.Mesh(geometry, this.beamMaterial);
      m.renderOrder = 7;
      this.group.add(m);
    }
    this.rings = [0, 1, 2].map(() => {
      const material = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
      const m = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 56).rotateX(-Math.PI / 2), material);
      m.renderOrder = 7;
      this.group.add(m);
      return m;
    });
    this.fade = 0;
  }

  setTarget(target) {
    this.group.visible = !!target;
    if (!target) return;
    this.group.position.set(target.x, Math.max(groundHeight(target.x, target.z), waterLevelAt(target.x, target.z)) + 0.35, target.z);
    const hue = target.custom ? BLUE : GOLD;
    this.beamMaterial.uniforms.uColor.value.setStyle(hue, THREE.LinearSRGBColorSpace);
    for (const r of this.rings) r.material.color.set(hue);
    for (const m of this.motes) m.item.color.setStyle(hue, THREE.LinearSRGBColorSpace);
  }

  update(route, time, player, dusk) {
    const away = Math.hypot(this.group.position.x - player.x, this.group.position.z - player.z);
    this.beamMaterial.uniforms.uTime.value = time;
    // the shaft thins out close by so it never washes over the landmark itself
    this.beamMaterial.uniforms.uStrength.value = (0.42 + 0.06 * Math.sin(time * 1.6) - dusk * 0.12) * Math.min(1, 0.25 + away / 90);
    this.rings.forEach((r, i) => {
      const k = (time * 0.35 + i / 3) % 1;
      r.scale.setScalar(1.5 + k * 5.5);
      r.material.opacity = (1 - k) * 0.65;
    });
    for (let i = 0; i < this.motes.length; i++) {
      const { item, lead, seed } = this.motes[i];
      if (!route) { item.level = 0; continue; }
      const span = 180;
      const d = 3 + ((i / this.motes.length) * span + time * 5.5) % span;
      if (d > route.length - 4) { item.level = 0; continue; }
      const p = pointAlong(route, d);
      // smaller sparks braid around the leading motes
      const weave = lead ? Math.sin(d * 0.12) * 0.4 : Math.sin(time * 1.9 + seed + d * 0.25) * 1.1;
      item.x = p.x - p.dz * weave;
      item.z = p.z + p.dx * weave;
      item.y = Math.max(groundHeight(item.x, item.z), waterLevelAt(item.x, item.z)) + 0.85 + Math.sin(time * 2.2 + seed) * (lead ? 0.12 : 0.45);
      item.level = Math.min(1, (d - 3) / 6) * Math.min(1, (span - d) / 70);
    }
  }
}
