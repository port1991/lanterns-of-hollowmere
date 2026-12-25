// world_extras.js — Lantern Paraglider canopy, thermal updraft columns, interactive
// ancient rune-prism puzzles with volumetric relay beams, and friendly island NPCs.
import * as THREE from 'three';
import { clamp, damp, lerp } from './noise.js';
import { groundHeight, landmarkById } from './terrain.js';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.78, ...o });

// Woven brass-and-canvas Lantern Paraglider mounted above the courier's hands when gliding.
export function buildParaglider() {
  const g = new THREE.Group();
  g.name = 'paraglider';
  const frame = std('#6d4c2c', { roughness: 0.65 });
  const brass = std('#e2b154', { metalness: 0.7, roughness: 0.32 });
  const cream = std('#f6ead0', { side: THREE.DoubleSide, roughness: 0.85 });
  const teal = std('#2b7d85', { side: THREE.DoubleSide, roughness: 0.85 });
  const ember = new THREE.MeshStandardMaterial({ color: '#ffdf9a', emissive: '#ff9d3b', emissiveIntensity: 2.2 });

  // Arched 5-panel wing canopy
  for (let i = -2; i <= 2; i++) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.035, 1.32), Math.abs(i) % 2 ? teal : cream);
    panel.position.set(i * 0.64, 0.22 - Math.abs(i) * 0.075, -0.05);
    panel.rotation.z = -i * 0.14;
    panel.castShadow = true;
    g.add(panel);
  }
  // Leading wooden spar + central keel + two grip handles
  const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3.25, 8).rotateZ(Math.PI / 2), frame);
  spar.position.set(0, 0.14, 0.45); g.add(spar);
  const keel = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.4, 8).rotateX(Math.PI / 2), frame);
  keel.position.set(0, 0.16, -0.05); g.add(keel);
  for (const s of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.62, 6), brass);
    strut.position.set(s * 0.38, -0.14, 0.12); strut.rotation.z = s * 0.36; g.add(strut);
    // Glowing wingtip navigation lanterns
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), ember);
    tip.position.set(s * 1.56, 0.02, 0.25); g.add(tip);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.72, 8).rotateZ(Math.PI / 2), frame);
  bar.position.set(0, -0.4, 0.12); g.add(bar);

  g.scale.setScalar(1.22); g.position.set(0, 1.42, 0.06);
  g.visible = false;
  return g;
}

// Rising golden-cyan thermal updraft columns at cliff overlooks & landmarks.
export class UpdraftSystem {
  constructor(scene) {
    this.columns = [
      { id: 'overlook', x: 122, z: 342, r: 14, height: 44, strength: 10.5 },
      { id: 'canyon',   x: 295, z: 18,  r: 16, height: 48, strength: 11.5 },
      { id: 'lighthouse', x: -312, z: 204, r: 15, height: 46, strength: 10.0 },
      { id: 'arch',     x: -346, z: -152, r: 14, height: 44, strength: 10.5 },
      { id: 'windmill', x: -56, z: -318, r: 16, height: 48, strength: 11.0 },
    ];
    this.group = new THREE.Group();
    this.group.name = 'updrafts';
    this.ribbons = [];
    const mat = new THREE.MeshBasicMaterial({
      color: '#bfefff', transparent: true, opacity: 0.24, depthWrite: false,
    });
    for (const col of this.columns) {
      col.baseY = Math.max(groundHeight(col.x, col.z), 0.5);
      for (let k = 0; k < 4; k++) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(2.2 + k * 0.75, 0.055, 6, 28, Math.PI * 1.35),
          mat
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(col.x, col.baseY + 2 + k * 4.5, col.z);
        this.group.add(ring);
        this.ribbons.push({ mesh: ring, col, phase: k * 0.25 });
      }
    }
    scene.add(this.group);
  }
  liftAt(x, y, z) {
    for (const c of this.columns) {
      const d = Math.hypot(x - c.x, z - c.z);
      if (d < c.r && y >= c.baseY - 4 && y <= c.baseY + c.height) {
        return c.strength * (1 - d / c.r * 0.55);
      }
    }
    return 0;
  }
  update(time) {
    for (const r of this.ribbons) {
      r.mesh.rotation.z = time * 1.4 + r.phase * 6.28;
      const wave = ((time * 0.28 + r.phase) % 1);
      r.mesh.position.y = r.col.baseY + 1.5 + wave * 18;
      r.mesh.scale.setScalar(0.8 + Math.sin(wave * Math.PI) * 0.35);
    }
  }
}

// Interactive Ancient Rune-Mirror Prisms + Volumetric Twilight Relay Beams.
export class PrismPuzzleSystem {
  constructor(scene, glow) {
    this.group = new THREE.Group();
    this.group.name = 'rune-prisms';
    this.prisms = [];
    const pairs = [
      { landmark: 'arch', next: 'windmill', offsets: [[-11.5, 6.5], [-11.5, -6.5]], color: '#58f2e8' },
      { landmark: 'windmill', next: 'relay', offsets: [[-10, 8], [10, 6]], color: '#ffd573' },
      { landmark: 'stones', next: 'harbor', offsets: [[-9, 9], [9, 9]], color: '#7ee6ff' },
    ];
    const stone = std('#6a6c73', { roughness: 0.9 });
    const brass = std('#dfb158', { metalness: 0.72, roughness: 0.32 });

    for (const cfg of pairs) {
      const lm = landmarkById(cfg.landmark);
      const nxt = landmarkById(cfg.next);
      if (!lm || !nxt) continue;
      const ly = groundHeight(lm.x, lm.z);
      const ny = groundHeight(nxt.x, nxt.z);

      // Sweeping volumetric relay light beam connecting this landmark across the island to the next!
      const start = cfg.landmark === 'arch' ? new THREE.Vector3(lm.x + (-31) + 2.8, 6.8 + (14.5) + 0.5, lm.z) : new THREE.Vector3(lm.x, ly + 9.5, lm.z);
      const end = new THREE.Vector3(nxt.x, ny + 18, nxt.z);
      const dir = end.clone().sub(start);
      const dist = dir.length();
      const beamGeo = new THREE.CylinderGeometry(0.16, 0.55, dist, 12, 1, true);
      beamGeo.translate(0, dist / 2, 0);
      beamGeo.rotateX(Math.PI / 2);
      const beamMat = new THREE.MeshBasicMaterial({
        color: cfg.color, transparent: true, opacity: 0.24,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.copy(start);
      beam.lookAt(end);
      beam.visible = false;
      this.group.add(beam);

      // Vertical sky beacon halo at the landmark arch/altar
      const haloMat = new THREE.MeshBasicMaterial({
        color: cfg.color, transparent: true, opacity: 0.22,
        blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      });
      const halo = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.36, 38, 12, 1, true), haloMat);
      halo.position.set(start.x, start.y + 21, start.z);
      halo.visible = false;
      this.group.add(halo);

      for (let i = 0; i < cfg.offsets.length; i++) {
        const [ox, oz] = cfg.offsets[i];
        const px = lm.x + ox, pz = lm.z + oz, py = groundHeight(px, pz);
        const ped = new THREE.Group();
        ped.position.set(px, py, pz);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.82, 1.35, 8), stone);
        base.position.y = 0.675; base.castShadow = true; ped.add(base);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.055, 8, 16), brass);
        ring.position.y = 1.95; ped.add(ring);
        const crystalMat = new THREE.MeshStandardMaterial({
          color: cfg.color, emissive: cfg.color, emissiveIntensity: 1.8, roughness: 0.2, metalness: 0.3,
        });
        const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), crystalMat);
        crystal.position.y = 1.95; ped.add(crystal);

        // Link beam from prism to the landmark keystone
        const pStart = new THREE.Vector3(px, py + 1.95, pz);
        const pDir = start.clone().sub(pStart);
        const pLen = pDir.length();
        const linkGeo = new THREE.CylinderGeometry(0.035, 0.06, pLen, 8, 1, true);
        linkGeo.translate(0, pLen / 2, 0); linkGeo.rotateX(Math.PI / 2);
        const link = new THREE.Mesh(linkGeo, new THREE.MeshBasicMaterial({
          color: cfg.color, transparent: true, opacity: 0.34,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        link.position.copy(pStart); link.lookAt(start);
        link.visible = false;
        this.group.add(link);

        this.group.add(ped);
        if (glow) glow.add(px, py + 2.0, pz, { color: cfg.color, intensity: 2.2, range: 14 });
        this.prisms.push({
          id: cfg.landmark + '-' + i, landmark: cfg.landmark, x: px, z: pz,
          ped, ring, crystal, link, beam, halo, aligned: false, yaw: i * 1.1,
        });
      }
    }
    scene.add(this.group);
  }

  nearest(x, z, radius = 4.6) {
    let best = null, bd = radius;
    for (const p of this.prisms) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  tune(prism) {
    if (!prism) return false;
    prism.aligned = true;
    prism.link.visible = true;
    const siblings = this.prisms.filter((p) => p.landmark === prism.landmark);
    if (siblings.every((p) => p.aligned)) {
      prism.beam.visible = true;
      prism.halo.visible = true;
      return 'aligned';
    }
    return 'tuned';
  }

  activateLandmark(landmarkId) {
    for (const p of this.prisms) {
      if (p.landmark === landmarkId) {
        p.aligned = true;
        p.link.visible = true;
        p.beam.visible = true;
        p.halo.visible = true;
      }
    }
  }

  update(time, completed) {
    for (const p of this.prisms) {
      if (completed && completed.has(p.landmark) && !p.aligned) this.activateLandmark(p.landmark);
      p.crystal.rotation.y = time * (p.aligned ? 1.8 : 0.6) + p.yaw;
      p.crystal.position.y = 1.95 + Math.sin(time * 2.5 + p.yaw) * 0.08;
      p.ring.rotation.y = p.aligned ? time * 0.9 : p.yaw;
      if (p.beam.visible) {
        p.beam.material.opacity = 0.24 + Math.sin(time * 3.0) * 0.06;
        p.halo.material.opacity = 0.18 + Math.sin(time * 2.2) * 0.05;
      }
    }
  }
}

// Friendly Island NPCs (Harbor Master, Cliff Glider Scout, Ruin Scholar) with idle animation & dialogue.
export class IslandNPCs {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'npcs';
    this.list = [
      {
        name: 'Captain Maren', role: 'Harbor Keeper', x: 24, z: 338, yaw: 0.4, coat: '#2d5a7b', hat: '#3d2c1e',
        line: 'Captain Maren: "Follow the coastal road west to Tidewatch Lighthouse — or take the Wayfarer!"',
      },
      {
        name: 'Scout Orin', role: 'Cliff Glider', x: 141, z: 353, yaw: -2.4, coat: '#3c7a52', hat: '#8a5a32',
        line: 'Scout Orin: "Catch the cliff updraft! Press G or Space in mid-air to deploy your Lantern Paraglider."',
      },
      {
        name: 'Scholar Lyra', role: 'Ruin Keeper', x: -358, z: -158, yaw: -2.2, coat: '#6d3f75', hat: '#4a3525',
        line: 'Scholar Lyra: "Align the rune prisms around the Sunken Arch to send the twilight beam to Windmill Ridge."',
      },
    ];
    for (const npc of this.list) {
      const g = new THREE.Group();
      const y = groundHeight(npc.x, npc.z);
      g.position.set(npc.x, y, npc.z);
      g.rotation.y = npc.yaw;
      const coat = std(npc.coat), skin = std('#d8a07a'), hat = std(npc.hat), pants = std('#363d4a'), scarf = std('#f0c24e');
      const add = (geo, m, px, py, pz) => {
        const mesh = new THREE.Mesh(geo, m); mesh.position.set(px, py, pz); mesh.castShadow = true; g.add(mesh); return mesh;
      };
      add(new THREE.CylinderGeometry(0.11, 0.13, 0.85, 8), pants, -0.11, 0.42, 0);
      add(new THREE.CylinderGeometry(0.11, 0.13, 0.85, 8), pants, 0.11, 0.42, 0);
      const torso = add(new THREE.CylinderGeometry(0.2, 0.27, 0.72, 10), coat, 0, 1.16, 0);
      add(new THREE.TorusGeometry(0.12, 0.045, 6, 14).rotateX(Math.PI / 2), scarf, 0, 1.52, 0);
      const head = add(new THREE.SphereGeometry(0.145, 10, 8), skin, 0, 1.66, 0);
      add(new THREE.CylinderGeometry(0.26, 0.28, 0.03, 12), hat, 0, 1.77, 0);
      add(new THREE.CylinderGeometry(0.14, 0.16, 0.14, 10), hat, 0, 1.84, 0);
      const armR = add(new THREE.CapsuleGeometry(0.055, 0.42, 4, 8), coat, 0.28, 1.32, 0.06);
      armR.rotation.z = -0.35;
      npc.mesh = g; npc.torso = torso; npc.head = head; npc.armR = armR;
      this.group.add(g);
    }
    scene.add(this.group);
  }
  nearest(x, z, radius = 5.5) {
    for (const n of this.list) if (Math.hypot(n.x - x, n.z - z) < radius) return n;
    return null;
  }
  update(time) {
    for (let i = 0; i < this.list.length; i++) {
      const n = this.list[i];
      n.head.rotation.y = Math.sin(time * 0.9 + i * 2.1) * 0.28;
      n.armR.rotation.z = -0.35 + Math.sin(time * 2.2 + i) * 0.18;
    }
  }
}
