// guidance.js — in-world route guidance: glowing breadcrumb orbs along the active
// route and a tall light beacon above the current objective.
import * as THREE from 'three';
import { groundHeight } from './terrain.js';
import { pointAlong } from './route.js';

export class RouteGuidance {
  constructor(scene, count = 26) {
    this.group = new THREE.Group();
    this.group.name = 'route-guidance';
    scene.add(this.group);
    const geo = new THREE.SphereGeometry(0.62, 12, 10);
    this.orbs = [];
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ffe27a' }));
      const halo = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffb02e', transparent: true, opacity: 0.35, depthWrite: false }));
      m.add(halo);
      this.group.add(m);
      this.orbs.push(m);
    }
    // objective beacon: tall additive beam
    const beamGeo = new THREE.CylinderGeometry(1.6, 3.2, 140, 16, 1, true);
    beamGeo.translate(0, 70, 0);
    this.beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({
      color: '#ffc24d', transparent: true, opacity: 0.38, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    this.group.add(this.beam);
    const ringGeo = new THREE.TorusGeometry(5, 0.35, 8, 40);
    ringGeo.rotateX(Math.PI / 2);
    this.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0.8 }));
    this.group.add(this.ring);
    this.spacing = 11;
  }

  setTarget(target) {
    if (!target) { this.beam.visible = false; this.ring.visible = false; return; }
    const y = groundHeight(target.x, target.z);
    this.beam.position.set(target.x, Math.max(y, 0.5), target.z);
    this.ring.position.set(target.x, Math.max(y, 0.5) + 0.4, target.z);
    this.beam.visible = true; this.ring.visible = true;
    const custom = !!target.custom;
    this.beam.material.color.set(custom ? '#6fd3ff' : '#ffc24d');
    this.ring.material.color.set(custom ? '#9fe3ff' : '#ffe08a');
  }

  update(route, time, playerPos) {
    this.ring.scale.setScalar(1 + Math.sin(time * 2.5) * 0.12);
    this.beam.material.opacity = 0.22 + Math.sin(time * 1.7) * 0.07;
    if (!route) { this.orbs.forEach((o) => (o.visible = false)); return; }
    for (let i = 0; i < this.orbs.length; i++) {
      const d = 7 + i * this.spacing + ((time * 4) % this.spacing);
      const o = this.orbs[i];
      if (d > route.length - 6) { o.visible = false; continue; }
      const p = pointAlong(route, d);
      const y = groundHeight(p.x, p.z);
      o.position.set(p.x, Math.max(y, 0.3) + 1.6 + Math.sin(time * 3 + i) * 0.25, p.z);
      o.visible = true;
      const dist = Math.hypot(p.x - playerPos.x, p.z - playerPos.z);
      o.visible = dist >= 3;
    }
  }
}
