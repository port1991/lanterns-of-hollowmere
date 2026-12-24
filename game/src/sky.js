// sky.js — golden-hour sky dome with sun disc, clouds and horizon haze,
// plus the lights and fog that match it.
import * as THREE from 'three';

export const SUN_DIR = new THREE.Vector3(-0.55, 0.32, -0.77).normalize();

const skyVert = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w; // pin to far plane
}`;

const skyFrag = `
uniform vec3 uSunDir;
uniform float uTime;
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return v;
}
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, -0.1, 1.0);
  vec3 zenith = vec3(0.16, 0.36, 0.68);
  vec3 mid = vec3(0.55, 0.70, 0.86);
  vec3 horizon = vec3(0.98, 0.80, 0.60);
  vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, h));
  col = mix(col, zenith, smoothstep(0.18, 0.85, h));
  float sd = max(dot(d, uSunDir), 0.0);
  col += vec3(1.0, 0.62, 0.30) * pow(sd, 6.0) * 0.45;
  col += vec3(1.0, 0.85, 0.6) * pow(sd, 64.0) * 0.6;
  float disc = smoothstep(0.9993, 0.99975, sd);
  col = mix(col, vec3(1.0, 0.94, 0.80) * 1.6, disc);
  // clouds on a projected plane
  if (d.y > 0.01) {
    vec2 uv = d.xz / (d.y + 0.12) * 0.9 + vec2(uTime * 0.006, uTime * 0.002);
    float c = fbm(uv * 1.4);
    float cover = smoothstep(0.48, 0.72, c) * smoothstep(0.02, 0.25, d.y);
    vec3 cloudLit = mix(vec3(1.0, 0.86, 0.72), vec3(1.0, 0.97, 0.93), smoothstep(0.55, 0.8, c));
    cloudLit = mix(cloudLit, vec3(1.0, 0.72, 0.48), pow(sd, 3.0) * 0.6);
    col = mix(col, cloudLit, cover * 0.85);
  }
  if (d.y < 0.0) col = mix(horizon, vec3(0.55, 0.62, 0.68), smoothstep(0.0, -0.1, d.y));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function buildSky(scene) {
  const uniforms = { uSunDir: { value: SUN_DIR.clone() }, uTime: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: skyVert, fragmentShader: skyFrag,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), mat);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  dome.name = 'sky';
  scene.add(dome);

  const hemi = new THREE.HemisphereLight(0xbcd8ff, 0x6b5a3e, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd6a0, 3.0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = 110;
  sun.shadow.camera.left = -s; sun.shadow.camera.right = s;
  sun.shadow.camera.top = s; sun.shadow.camera.bottom = -s;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 600;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0x9fb8e0, 0.35);
  fill.position.set(200, 150, 300);
  scene.add(fill);

  scene.fog = new THREE.FogExp2(0xe6c9a8, 0.00135);
  return { dome, sun, hemi, uniforms };
}

// Keep the shadow frustum centred on the player.
export function followSun(sun, target) {
  sun.position.copy(target).addScaledVector(SUN_DIR, 260);
  sun.target.position.copy(target);
  sun.target.updateMatrixWorld();
}
