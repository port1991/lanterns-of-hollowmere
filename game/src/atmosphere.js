// atmosphere.js — living air: gulls wheeling over the coast, songbird flocks inland, pollen drifting
// through sunbeams by day and fireflies waking up at dusk.
import * as THREE from 'three';
import { landmarkById, MERE } from './terrain.js';

const FLOCKS = [
  { id: 'harbor', dx: 6, dz: 62, y: 17, radius: 26, count: 11, size: 1 },
  { id: 'lighthouse', dx: -22, dz: 10, y: 24, radius: 30, count: 10, size: 1 },
  { id: 'arch', dx: -34, dz: 0, y: 26, radius: 24, count: 9, size: 1 },
  { id: 'bridge', dx: 30, dz: 0, y: 14, radius: 30, count: 6, size: 1.3 },
  { id: 'stones', dx: 0, dz: 0, y: 26, radius: 44, count: 12, size: 0.7 },
];

function birdGeometry() {
  // two wings of two segments each plus a slim body; `flap` says how far a vertex is from the spine
  const pos = [], flap = [];
  const tri = (...v) => v.forEach(([x, y, z]) => { pos.push(x, y, z); flap.push(Math.abs(x)); });
  for (const s of [-1, 1]) {
    tri([0, 0, 0.22], [s * 0.45, 0.02, 0.2], [0, 0, -0.16]);
    tri([s * 0.45, 0.02, 0.2], [s * 0.45, 0.02, -0.1], [0, 0, -0.16]);
    tri([s * 0.45, 0.02, 0.2], [s * 1.1, 0, -0.12], [s * 0.45, 0.02, -0.1]);
    tri([0, 0.03, 0.5], [s * 0.09, 0, 0.1], [0, -0.05, -0.1]);
    tri([0, 0.03, -0.05], [s * 0.1, 0, -0.5], [0, 0, -0.42]);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('flap', new THREE.Float32BufferAttribute(flap, 1));
  return g;
}

export class Atmosphere {
  constructor(scene) {
    this.uniforms = { uTime: { value: 0 }, uDusk: { value: 0 } };
    this.buildBirds(scene);
    this.buildMotes(scene);
  }

  buildBirds(scene) {
    const geo = birdGeometry(), home = [], orbit = [];
    let i = 0;
    for (const f of FLOCKS) {
      const l = landmarkById(f.id);
      for (let k = 0; k < f.count; k++, i++) {
        const j = (n) => Math.abs(Math.sin(i * 12.9 + n * 78.2) * 43758.5) % 1;
        home.push(l.x + f.dx + (j(1) - 0.5) * 16, f.y + 8 + j(2) * 14 + (f.id === 'lighthouse' ? 16 : 0) + (f.id === 'bridge' ? 18 : 0) + (f.id === 'stones' ? MERE.level : 0), l.z + f.dz + (j(3) - 0.5) * 16);
        orbit.push(f.radius * (0.5 + j(4) * 0.8), (0.16 + j(5) * 0.12) * (k % 4 === 0 ? -1 : 1), j(6) * 6.283, f.size);
      }
    }
    geo.setAttribute('aHome', new THREE.InstancedBufferAttribute(new Float32Array(home), 3));
    geo.setAttribute('aOrbit', new THREE.InstancedBufferAttribute(new Float32Array(orbit), 4));
    geo.instanceCount = i;
    const birds = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...this.uniforms },
      vertexShader: `
        attribute float flap; attribute vec3 aHome; attribute vec4 aOrbit;
        uniform float uTime;
        varying float vLight; varying float vTip;
        #include <fog_pars_vertex>
        void main() {
          float a = aOrbit.z + uTime * aOrbit.y;
          float r = aOrbit.x * (1.0 + 0.25 * sin(uTime * 0.13 + aOrbit.z * 3.0));
          vec3 centre = aHome + vec3(cos(a) * r, sin(uTime * 0.31 + aOrbit.z * 5.0) * 3.0, sin(a) * r);
          float dir = sign(aOrbit.y);
          vec3 fwd = vec3(-sin(a), 0.0, cos(a)) * dir;
          vec3 side = vec3(fwd.z, 0.0, -fwd.x);
          // glide for a while, then a burst of wing beats
          float beat = smoothstep(-0.2, 0.5, sin(uTime * 0.6 + aOrbit.z * 7.0));
          float wing = 0.16 + sin(uTime * 9.0 + aOrbit.z * 20.0) * 0.55 * beat;
          vec3 p = position * aOrbit.w;
          p.y += flap * flap * wing * aOrbit.w - flap * 0.05;
          float bank = 0.35 * dir;
          p.y += p.x * bank;
          vec3 world = centre + side * p.x + vec3(0.0, p.y, 0.0) + fwd * p.z;
          vLight = 0.72 + 0.28 * sin(uTime * 9.0 + aOrbit.z * 20.0) * beat;
          vTip = smoothstep(0.75, 1.0, flap);
          vec4 mvPosition = viewMatrix * vec4(world, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform float uDusk;
        varying float vLight; varying float vTip;
        #include <fog_pars_fragment>
        void main() {
          vec3 col = mix(vec3(0.97, 0.95, 0.92), vec3(0.22, 0.22, 0.26), vTip) * vLight * mix(1.0, 0.4, uDusk);
          gl_FragColor = vec4(col, 1.0);
          #include <fog_fragment>
        }`,
      side: THREE.DoubleSide, fog: true, toneMapped: false,
    }));
    birds.frustumCulled = false;
    birds.name = 'birds';
    scene.add(birds);
  }

  // One cloud of points wraps around the camera forever: pale pollen by day, fireflies by night.
  buildMotes(scene) {
    const count = 520, box = 52;
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    this.motes = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uCenter: { value: new THREE.Vector3() }, uFloor: { value: 0 }, uScale: { value: 700 } },
      vertexShader: `
        attribute vec4 seed;
        uniform float uTime; uniform float uDusk; uniform vec3 uCenter; uniform float uFloor; uniform float uScale;
        varying float vAlpha; varying float vFire;
        void main() {
          float box = ${box.toFixed(1)};
          vFire = step(seed.w, uDusk * 0.62);
          vec3 drift = vec3(uTime * 0.55, 0.0, uTime * 0.3) * (1.0 - vFire);
          drift += vec3(sin(uTime * 0.7 + seed.x * 40.0), 0.0, cos(uTime * 0.6 + seed.z * 40.0)) * mix(0.6, 1.8, vFire);
          vec2 xz = seed.xz * box + drift.xz;
          xz = uCenter.xz + mod(xz - uCenter.xz + box * 0.5, box) - box * 0.5;
          float y = uFloor + mix(0.4 + seed.y * 9.0, 0.4 + seed.y * 2.6, vFire) + sin(uTime * 0.9 + seed.x * 30.0) * 0.4;
          vec4 mv = viewMatrix * vec4(xz.x, y, xz.y, 1.0);
          float d = -mv.z;
          float pulse = pow(max(sin(uTime * (1.2 + seed.y) + seed.z * 50.0), 0.0), 2.0);
          vAlpha = mix(0.34 * (1.0 - uDusk), pulse, vFire) * smoothstep(box * 0.5, box * 0.3, length(xz - uCenter.xz)) * smoothstep(0.5, 2.5, d);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(mix(0.05 + seed.w * 0.04, 0.34, vFire) * uScale / max(d, 0.1), 1.5, 60.0);
        }`,
      fragmentShader: `
        varying float vAlpha; varying float vFire;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          if (r > 1.0) discard;
          float soft = 1.0 - r;
          float a = mix(soft, soft * soft * soft + pow(soft, 10.0) * 2.0, vFire) * vAlpha;
          gl_FragColor = vec4(mix(vec3(1.0, 0.93, 0.74), vec3(0.78, 1.0, 0.36), vFire), a);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    }));
    this.motes.frustumCulled = false;
    this.motes.renderOrder = 9;
    scene.add(this.motes);
  }

  update(time, camera, focus, dusk, pixelHeight) {
    this.uniforms.uTime.value = time;
    this.uniforms.uDusk.value = dusk;
    const u = this.motes.material.uniforms;
    u.uCenter.value.copy(camera.position);
    u.uFloor.value = focus.y;
    u.uScale.value = pixelHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
  }
}
