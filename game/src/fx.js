// fx.js — cheap light and particle effects without a post-processing chain:
//   GlowField     soft additive halos that stand in for bloom around lanterns and emissives
//   ParticlePool  soft round puffs (dust, chimney smoke, embers, spray)
//   beamMaterial  volumetric-looking light cones and pillars
import * as THREE from 'three';
import { clamp } from './noise.js';

const quad = new THREE.PlaneGeometry(1, 1);

// Instanced camera-facing quads. `aData` = size, softness, unused, unused.
class Billboards {
  constructor(capacity, additive) {
    this.capacity = capacity;
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.size = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPos', this.pos);
    geo.setAttribute('aCol', this.col);
    geo.setAttribute('aSize', this.size);
    geo.instanceCount = 0;
    const material = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      vertexShader: `
        attribute vec3 aPos; attribute vec4 aCol; attribute float aSize;
        varying vec2 vUv; varying vec4 vCol;
        #include <fog_pars_vertex>
        void main() {
          vUv = position.xy * 2.0;
          vCol = aCol;
          vec4 mvPosition = viewMatrix * vec4(aPos, 1.0);
          float d = max(-mvPosition.z, 0.01);
          // lean towards the viewer so halos wrap around the thing that glows
          mvPosition.xyz *= 1.0 - min(aSize * 0.3, d * 0.5) / d;
          mvPosition.xy += position.xy * aSize;
          vCol.a *= smoothstep(0.4, 1.8, d);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        varying vec2 vUv; varying vec4 vCol;
        #include <fog_pars_fragment>
        void main() {
          float r = length(vUv);
          if (r > 1.0) discard;
          ${additive
    ? 'float k = 1.0 - r; float a = (k * k * k * 0.75 + pow(k, 12.0) * 1.2) * vCol.a;'
    : 'float a = smoothstep(1.0, 0.15, r) * vCol.a;'}
          gl_FragColor = vec4(vCol.rgb, a);
          #ifdef USE_FOG
            ${additive ? 'gl_FragColor.a *= 1.0 - fogAmount() * 0.75;' : 'gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeTint(fogColor, vFogRay), fogAmount());'}
          #endif
        }`,
      transparent: true, depthWrite: false, fog: true, toneMapped: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 8 : 6;
  }
  set(i, x, y, z, color, alpha, size) {
    this.pos.setXYZ(i, x, y, z);
    this.col.setXYZW(i, color.r, color.g, color.b, alpha);
    this.size.setX(i, size);
  }
  commit(count) {
    this.mesh.geometry.instanceCount = count;
    this.pos.needsUpdate = this.col.needsUpdate = this.size.needsUpdate = true;
  }
}

// Persistent glowing points. Handles returned by add() may be moved or dimmed at any time.
export class GlowField {
  constructor(scene, capacity = 1024) {
    this.batch = new Billboards(capacity, true);
    this.items = [];
    scene.add(this.batch.mesh);
  }
  // options: size in metres, strength 0..1, flicker 0..1, light = also a candidate for a real light
  add(x, y, z, color, { size = 3, strength = 0.8, flicker = 0.12, light = 0 } = {}) {
    const item = {
      x, y, z, color: new THREE.Color().setStyle(color, THREE.LinearSRGBColorSpace), size, strength, flicker, light,
      lightColor: new THREE.Color(color), level: 1, seed: Math.random() * 50,
    };
    this.items.push(item);
    return item;
  }
  update(time, camera, dusk) {
    const cx = camera.position.x, cz = camera.position.z;
    const boost = 0.62 + dusk * 0.5;
    let n = 0;
    for (const it of this.items) {
      if (it.level <= 0.01 || n >= this.batch.capacity) continue;
      const far = Math.hypot(it.x - cx, it.z - cz);
      if (far > 900) continue;
      const wave = 1 + it.flicker * (Math.sin(time * 9 + it.seed) * 0.5 + Math.sin(time * 23.7 + it.seed * 3) * 0.5);
      // hold a minimum apparent size so far lanterns still read as points of light
      const size = Math.max(it.size, far * 0.011 * Math.min(it.size, 4));
      this.batch.set(n++, it.x, it.y, it.z, it.color, it.strength * it.level * wave * boost, size * (0.94 + 0.06 * wave));
    }
    this.batch.commit(n);
  }
}

// A few real point lights that hop to whichever glowing lanterns are closest to the player.
export class RovingLights {
  constructor(scene, glow, count = 3) {
    this.glow = glow;
    this.lights = Array.from({ length: count }, () => {
      const l = new THREE.PointLight(0xffb560, 0, 26, 1.7);
      scene.add(l);
      return { l, item: null };
    });
    this.timer = 0;
  }
  update(dt, focus, dusk) {
    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = 0.3;
      const near = [];
      for (const it of this.glow.items) {
        if (!it.light || it.level < 0.05) continue;
        const d = Math.hypot(it.x - focus.x, it.y - focus.y, it.z - focus.z);
        if (d < 45) near.push([d / it.light, it]);
      }
      near.sort((a, b) => a[0] - b[0]);
      const wanted = near.slice(0, this.lights.length).map((e) => e[1]);
      for (const slot of this.lights) if (slot.item && !wanted.includes(slot.item)) slot.item = null;
      for (const it of wanted) {
        if (this.lights.some((s) => s.item === it)) continue;
        const free = this.lights.find((s) => !s.item && s.l.intensity < 0.5);
        if (free) { free.item = it; free.l.color.copy(it.lightColor); }
      }
    }
    for (const { l, item } of this.lights) {
      const goal = item ? item.light * item.level * (7 + dusk * 26) : 0;
      l.intensity += (goal - l.intensity) * (1 - Math.exp(-6 * dt));
      if (item) l.position.set(item.x, item.y + 0.2, item.z);
    }
  }
}

export class ParticlePool {
  constructor(scene, capacity = 420, additive = false) {
    this.batch = new Billboards(capacity, additive);
    this.parts = Array.from({ length: capacity }, () => ({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1, grow: 1, alpha: 1, drag: 0.8, lift: 0, color: new THREE.Color() }));
    this.next = 0;
    scene.add(this.batch.mesh);
  }
  emit(o) {
    const p = this.parts[this.next];
    this.next = (this.next + 1) % this.parts.length;
    p.x = o.x; p.y = o.y; p.z = o.z;
    p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0;
    p.life = p.max = o.life || 1;
    p.size = o.size || 1; p.grow = o.grow ?? 1.5; p.alpha = o.alpha ?? 0.4;
    p.drag = o.drag ?? 0.8; p.lift = o.lift || 0;
    p.color.copy(o.color);
  }
  update(dt) {
    let n = 0;
    for (const p of this.parts) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) continue;
      const slow = Math.exp(-p.drag * dt);
      p.vx *= slow; p.vz *= slow; p.vy = p.vy * slow + p.lift * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const k = 1 - p.life / p.max;
      this.batch.set(n++, p.x, p.y, p.z, p.color, p.alpha * clamp(k * 8, 0, 1) * (1 - k) * (1 - k * 0.3), p.size * (1 + k * p.grow));
    }
    this.batch.commit(n);
  }
}

// Additive cone/pillar: brightest along the axis, fading along its length and at grazing edges.
export function beamMaterial(color, strength = 0.4, { reverse = false } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color().setStyle(color, THREE.LinearSRGBColorSpace) },
      uStrength: { value: strength }, uTime: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalMatrix * normal; vV = -mv.xyz; vP = position;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uStrength; uniform float uTime;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        float facing = abs(dot(normalize(vN), normalize(vV)));
        float along = ${reverse ? 'vUv.y' : '1.0 - vUv.y'};
        float motes = 0.88 + 0.12 * sin(vP.y * 0.7 - uTime * 2.0 + vP.x);
        float a = pow(facing, 2.2) * pow(along, 1.6) * motes * uStrength * smoothstep(0.0, 3.0, length(vV));
        gl_FragColor = vec4(uColor, a);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
  });
}
